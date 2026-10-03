"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/**
 * 画面を表示している間、一定間隔でサーバーのデータを取り直す。
 * リアルタイム配信（WebSocket）を入れるまでのつなぎ。
 */
export default function AutoRefresh({ intervalMs }: { intervalMs: number }) {
  const router = useRouter();

  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, intervalMs);
    const onVisible = () => document.visibilityState === "visible" && router.refresh();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [router, intervalMs]);

  return null;
}
