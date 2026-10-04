"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import Avatar from "@/components/avatar";
import PageHeader from "@/components/page-header";
import { dayKey, formatSeparator, formatTime } from "@/lib/format";
import { useRealtime, useViewingRoom } from "@/realtime/client";
import type { Message, RoomDetail } from "@/server/rooms";

/** リアルタイム配信につながっていない間は、この間隔で新着を取りにいく。 */
const FALLBACK_POLL_INTERVAL = 3000;
/** 下端からこの距離以内にいれば、新着が来たときに自動で下までスクロールする。 */
const STICK_TO_BOTTOM = 120;

type Props = {
  room: RoomDetail;
  me: string;
  initialMessages: Message[];
  initialHasMore: boolean;
};

export default function ChatRoom({ room, me, initialMessages, initialHasMore }: Props) {
  const [messages, setMessages] = useState(initialMessages);
  const [hasMore, setHasMore] = useState(initialHasMore);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  const scrollRef = useRef<HTMLDivElement>(null);
  const topRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  // 次の描画後のスクロール位置の調整方法
  const scrollMode = useRef<"bottom" | { keepFrom: number } | null>("bottom");

  const isNearBottom = () => {
    const el = scrollRef.current;
    return !el || el.scrollHeight - el.scrollTop - el.clientHeight < STICK_TO_BOTTOM;
  };

  /** ID の重複を除いて、古い順に並べて追加する。 */
  const merge = useCallback((incoming: Message[]) => {
    if (incoming.length === 0) return;
    setMessages((current) => {
      const ids = new Set(current.map((m) => m.id));
      const added = incoming.filter((m) => !ids.has(m.id));
      if (added.length === 0) return current;
      return [...current, ...added].sort((a, b) => (a.id < b.id ? -1 : 1));
    });
  }, []);

  // 入力欄の高さを内容に合わせる（最大 8rem）
  useLayoutEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [text]);

  useLayoutEffect(() => {
    const el = scrollRef.current;
    const mode = scrollMode.current;
    if (!el || !mode) return;
    if (mode === "bottom") el.scrollTop = el.scrollHeight;
    else el.scrollTop = el.scrollHeight - mode.keepFrom; // 過去分を上に足しても、見ている位置を保つ
    scrollMode.current = null;
  }, [messages]);

  const receive = useCallback(
    (incoming: Message[]) => {
      if (incoming.length === 0) return;
      if (isNearBottom()) scrollMode.current = "bottom";
      merge(incoming);
    },
    [merge],
  );

  // 最後に持っているメッセージより後を取り直す（再接続時・画面に戻ったとき・未接続時の定期取得）
  const lastId = messages.at(-1)?.id;
  const lastIdRef = useRef(lastId);
  useLayoutEffect(() => {
    lastIdRef.current = lastId;
  }, [lastId]);
  const fetchNewer = useCallback(async () => {
    const query = lastIdRef.current ? `?after=${lastIdRef.current}` : "";
    const res = await fetch(`/api/rooms/${room.id}/messages${query}`).catch(() => null);
    if (!res?.ok) return;
    receive(((await res.json()) as { messages: Message[] }).messages);
  }, [room.id, receive]);

  // 新着はリアルタイム配信で受け取る
  const router = useRouter();
  useViewingRoom(room.id);
  const { connected } = useRealtime((event) => {
    if (event.type === "message.created" && event.message.roomId === room.id) receive([event.message]);
    // メンバーの増減など。ヘッダーの人数を取り直す
    if (event.type === "room.updated" && event.roomId === room.id) router.refresh();
    if (event.type === "connected") fetchNewer();
  });

  useEffect(() => {
    const onVisible = () => document.visibilityState === "visible" && fetchNewer();
    document.addEventListener("visibilitychange", onVisible);
    // つながっていない間だけ定期的に取りにいく
    const timer = connected
      ? undefined
      : setInterval(() => document.visibilityState === "visible" && fetchNewer(), FALLBACK_POLL_INTERVAL);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [connected, fetchNewer]);

  // 一番上まで来たら過去分を読み込む
  const firstId = messages[0]?.id;
  useEffect(() => {
    const target = topRef.current;
    if (!target || !hasMore || !firstId) return;
    const observer = new IntersectionObserver(async ([entry]) => {
      if (!entry.isIntersecting || loadingOlder) return;
      setLoadingOlder(true);
      try {
        const res = await fetch(`/api/rooms/${room.id}/messages?before=${firstId}`);
        if (!res.ok) return;
        const data = (await res.json()) as { messages: Message[]; hasMore: boolean };
        const el = scrollRef.current;
        if (el) scrollMode.current = { keepFrom: el.scrollHeight - el.scrollTop };
        merge(data.messages);
        setHasMore(data.hasMore);
      } finally {
        setLoadingOlder(false);
      }
    });
    observer.observe(target);
    return () => observer.disconnect();
  }, [room.id, firstId, hasMore, loadingOlder, merge]);

  async function send() {
    // スマホで送信ボタンを押してもキーボードを閉じない
    inputRef.current?.focus();
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    setError("");
    setText("");
    try {
      const res = await fetch(`/api/rooms/${room.id}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body }),
      });
      // 成功時は { message: Message }、失敗時は { error, message: エラー文 }
      const data = (await res.json().catch(() => null)) as { message?: Message | string } | null;
      if (!res.ok || typeof data?.message !== "object") {
        setText(body);
        setError(typeof data?.message === "string" ? data.message : "送信できませんでした");
        return;
      }
      scrollMode.current = "bottom";
      merge([data.message]);
    } catch {
      setText(body);
      setError("送信できませんでした。電波の良いところでもう一度お試しください");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="mx-auto flex h-dvh w-full max-w-lg flex-col">
      <PageHeader
        title={
          <>
            {room.name}
            {room.type === "group" && <span className="ml-1 font-normal text-gray-400">({room.members.length})</span>}
          </>
        }
        backHref="/"
        action={
          room.type === "group" && (
            <Link href={`/rooms/${room.id}/info`} className="px-1 text-sm font-bold text-brand-dark">
              メンバー
            </Link>
          )
        }
      />

      <div ref={scrollRef} className="flex-1 overflow-y-auto bg-[#f2f4f5] px-3 py-2">
        <div ref={topRef} className="h-px" />
        {loadingOlder && <p className="py-2 text-center text-xs text-gray-400">読み込み中…</p>}
        {messages.length === 0 && (
          <p className="py-10 text-center text-sm text-gray-500">メッセージを送ってみましょう</p>
        )}
        <MessageList messages={messages} me={me} showNames={room.type === "group"} />
      </div>

      {room.canSend ? (
        <div className="border-t border-gray-200 bg-white px-2 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))]">
          {error && <p className="px-2 pb-1 text-xs text-red-600">{error}</p>}
          <div className="flex items-end gap-2">
            <textarea
              ref={inputRef}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                // PC は Enter で送信、Shift + Enter で改行。スマホは LINE と同じく Enter で改行し、送信はボタンで行う。
                // 日本語の変換を確定する Enter では送らない（Safari は isComposing が false になるので keyCode も見る）
                if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing || e.keyCode === 229) return;
                if (window.matchMedia("(pointer: coarse)").matches) return;
                e.preventDefault();
                send();
              }}
              rows={1}
              placeholder="メッセージを入力"
              maxLength={2000}
              className="max-h-32 min-h-10 flex-1 resize-none rounded-2xl bg-gray-100 px-4 py-2 outline-none"
            />
            <button
              onClick={send}
              // ボタンにフォーカスが移ると入力欄が外れてキーボードが閉じるので、フォーカスを移さない
              onMouseDown={(e) => e.preventDefault()}
              disabled={!text.trim() || sending}
              className="h-10 shrink-0 rounded-full bg-brand px-4 font-bold text-white disabled:opacity-40"
            >
              送信
            </button>
          </div>
        </div>
      ) : (
        <p className="border-t border-gray-200 bg-white px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] text-center text-sm text-gray-500">
          このユーザーにはメッセージを送れません
        </p>
      )}
    </div>
  );
}

function MessageList({ messages, me, showNames }: { messages: Message[]; me: string; showNames: boolean }) {
  return (
    <ol className="flex flex-col">
      {messages.map((message, i) => {
        const prev = messages[i - 1];
        const newDay = !prev || dayKey(prev.createdAt) !== dayKey(message.createdAt);
        const mine = message.userId === me;
        // 同じ人が続けて送ったときは、アイコンと名前を最初の 1 回だけ出す
        const firstOfRun = newDay || prev.userId !== message.userId || prev.kind === "system";

        return (
          <li key={message.id}>
            {newDay && (
              <p className="my-3 text-center">
                <span className="rounded-full bg-black/10 px-3 py-0.5 text-xs text-gray-600">
                  {formatSeparator(message.createdAt)}
                </span>
              </p>
            )}
            {message.kind === "system" ? (
              <p className="my-3 px-6 text-center">
                <span className="inline-block rounded-2xl bg-black/10 px-3 py-1 text-xs text-gray-600">{message.body}</span>
              </p>
            ) : (
              <div className={`flex gap-2 ${firstOfRun ? "mt-3" : "mt-1"} ${mine ? "justify-end" : ""}`}>
                {!mine && (firstOfRun ? <Avatar emoji={message.sender.emoji} size={36} className="bg-white" /> : <span className="w-9 shrink-0" />)}
                <div className={`flex min-w-0 flex-col ${mine ? "items-end" : "items-start"}`}>
                  {!mine && showNames && firstOfRun && (
                    <p className="mb-0.5 text-xs text-gray-600">{message.sender.displayName}</p>
                  )}
                  <div className={`flex items-end gap-1 ${mine ? "flex-row-reverse" : ""}`}>
                    <p
                      className={`max-w-[75vw] rounded-2xl px-3 py-2 break-words whitespace-pre-wrap sm:max-w-sm ${
                        mine ? "bg-brand text-white" : "bg-white text-gray-900"
                      }`}
                    >
                      {message.body}
                    </p>
                    <time className="shrink-0 text-[10px] text-gray-400">{formatTime(message.createdAt)}</time>
                  </div>
                </div>
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}
