"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useRealtime } from "@/realtime/client";

/**
 * 新着メッセージやトークの変更が届いたら、画面のデータを取り直す。
 * リアルタイム配信につながっていない間は、fallbackIntervalMs ごとに取り直す。
 */
export default function LiveRefresh({ fallbackIntervalMs }: { fallbackIntervalMs: number }) {
  const router = useRouter();
  const { connected } = useRealtime((event) => {
    if (event.type === "message.created" || event.type === "room.updated" || event.type === "connected") {
      router.refresh();
    }
  });

  useEffect(() => {
    if (connected) return;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, fallbackIntervalMs);
    return () => clearInterval(timer);
  }, [connected, router, fallbackIntervalMs]);

  return null;
}
