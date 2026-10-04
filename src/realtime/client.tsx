"use client";

// ブラウザ側の WebSocket 接続。ログイン中は 1 本だけつなぎ、各画面はイベントを購読する。

import { useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { PING, PONG, type ServerEvent } from "./events";

/** 接続できた（再接続を含む）ときにも通知する。各画面はここで取りこぼしを取り直す。 */
export type RealtimeEvent = ServerEvent | { type: "connected" };
type Listener = (event: RealtimeEvent) => void;

const PING_INTERVAL = 25_000;
const PONG_TIMEOUT = 10_000;
const MAX_RETRY_DELAY = 30_000;

type RealtimeContextValue = {
  /** WebSocket がつながっているか。つながっていない間、画面は定期取得で補う。 */
  connected: boolean;
  subscribe: (listener: Listener) => () => void;
};

const RealtimeContext = createContext<RealtimeContextValue>({
  connected: false,
  subscribe: () => () => {},
});

export function RealtimeProvider({ enabled, children }: { enabled: boolean; children: React.ReactNode }) {
  const router = useRouter();
  const [connected, setConnected] = useState(false);
  const listeners = useRef(new Set<Listener>());
  const [value] = useState(() => ({
    subscribe(listener: Listener) {
      listeners.current.add(listener);
      return () => listeners.current.delete(listener);
    },
  }));

  useEffect(() => {
    if (!enabled) return;

    let ws: WebSocket | null = null;
    let stopped = false;
    let retryDelay = 1000;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let pingTimer: ReturnType<typeof setInterval> | undefined;
    let pongTimer: ReturnType<typeof setTimeout> | undefined;

    const emit = (event: RealtimeEvent) => listeners.current.forEach((listener) => listener(event));

    function scheduleReconnect() {
      if (stopped) return;
      clearTimeout(retryTimer);
      retryTimer = setTimeout(connect, retryDelay);
      retryDelay = Math.min(retryDelay * 2, MAX_RETRY_DELAY);
    }

    function connect() {
      if (stopped || ws) return;
      const protocol = location.protocol === "https:" ? "wss:" : "ws:";
      const socket = new WebSocket(`${protocol}//${location.host}/api/ws`);
      ws = socket;

      socket.onopen = () => {
        retryDelay = 1000;
        setConnected(true);
        emit({ type: "connected" });
        // 応答がなければ切れたとみなして張り直す（スマホのスリープ復帰などで黙って切れることがある）
        pingTimer = setInterval(() => {
          socket.send(PING);
          pongTimer = setTimeout(() => socket.close(), PONG_TIMEOUT);
        }, PING_INTERVAL);
      };

      socket.onmessage = (message) => {
        if (message.data === PONG) {
          clearTimeout(pongTimer);
          return;
        }
        const event = JSON.parse(message.data) as ServerEvent;
        if (event.type === "session.revoked") {
          // アカウントが停止・削除された。ログイン画面に戻す
          stopped = true;
          router.replace("/login");
          router.refresh();
          return;
        }
        emit(event);
      };

      socket.onclose = () => {
        clearInterval(pingTimer);
        clearTimeout(pongTimer);
        if (ws === socket) ws = null;
        setConnected(false);
        scheduleReconnect();
      };
    }

    // 画面に戻ってきたら、切れていればすぐにつなぎ直す
    function onVisible() {
      if (document.visibilityState === "visible" && !ws) {
        retryDelay = 1000;
        clearTimeout(retryTimer);
        connect();
      }
    }

    connect();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", onVisible);
    return () => {
      stopped = true;
      clearTimeout(retryTimer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", onVisible);
      ws?.close();
      setConnected(false);
    };
  }, [enabled, router]);

  return (
    <RealtimeContext.Provider value={{ connected, subscribe: value.subscribe }}>{children}</RealtimeContext.Provider>
  );
}

/** イベントを購読する。listener は毎回新しい関数でもよい。 */
export function useRealtime(listener: Listener): { connected: boolean } {
  const { connected, subscribe } = useContext(RealtimeContext);
  const latest = useRef(listener);
  useEffect(() => {
    latest.current = listener;
  });
  useEffect(() => subscribe((event) => latest.current(event)), [subscribe]);
  return { connected };
}
