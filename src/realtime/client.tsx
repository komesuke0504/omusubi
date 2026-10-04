"use client";

// ブラウザ側の WebSocket 接続。ログイン中は 1 本だけつなぎ、各画面はイベントを購読する。

import { useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { PING, PONG, type ClientMessage, type ServerEvent } from "./events";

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
  /** 今画面に表示しているトーク。このトークの新着は通知しないよう Hub に伝える。 */
  setViewing: (roomId: string | null) => void;
};

const RealtimeContext = createContext<RealtimeContextValue>({
  connected: false,
  subscribe: () => () => {},
  setViewing: () => {},
});

export function RealtimeProvider({ enabled, children }: { enabled: boolean; children: React.ReactNode }) {
  const router = useRouter();
  const [connected, setConnected] = useState(false);
  const listeners = useRef(new Set<Listener>());
  const socket = useRef<WebSocket | null>(null);
  const viewing = useRef<string | null>(null);
  const [value] = useState(() => {
    const sendViewing = () => {
      const message: ClientMessage = { type: "view", roomId: viewing.current };
      if (socket.current?.readyState === WebSocket.OPEN) socket.current.send(JSON.stringify(message));
    };
    return {
      sendViewing,
      subscribe(listener: Listener) {
        listeners.current.add(listener);
        return () => listeners.current.delete(listener);
      },
      setViewing(roomId: string | null) {
        if (viewing.current === roomId) return;
        viewing.current = roomId;
        sendViewing();
      },
    };
  });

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
      const current = new WebSocket(`${protocol}//${location.host}/api/ws`);
      ws = current;

      current.onopen = () => {
        retryDelay = 1000;
        socket.current = current;
        value.sendViewing();
        setConnected(true);
        emit({ type: "connected" });
        // 応答がなければ切れたとみなして張り直す（スマホのスリープ復帰などで黙って切れることがある）
        pingTimer = setInterval(() => {
          current.send(PING);
          pongTimer = setTimeout(() => current.close(), PONG_TIMEOUT);
        }, PING_INTERVAL);
      };

      current.onmessage = (message) => {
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

      current.onclose = () => {
        clearInterval(pingTimer);
        clearTimeout(pongTimer);
        if (ws === current) ws = null;
        if (socket.current === current) socket.current = null;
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
  }, [enabled, router, value]);

  return (
    <RealtimeContext.Provider value={{ connected, subscribe: value.subscribe, setViewing: value.setViewing }}>
      {children}
    </RealtimeContext.Provider>
  );
}

/** 今表示しているトークを Hub に伝える。画面が隠れている間・離れたあとは「なし」にする。 */
export function useViewingRoom(roomId: string) {
  const { setViewing } = useContext(RealtimeContext);
  useEffect(() => {
    const update = () => setViewing(document.visibilityState === "visible" ? roomId : null);
    update();
    document.addEventListener("visibilitychange", update);
    return () => {
      document.removeEventListener("visibilitychange", update);
      setViewing(null);
    };
  }, [roomId, setViewing]);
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
