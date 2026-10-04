"use client";

import { useEffect } from "react";
import { registerServiceWorker } from "@/lib/push-client";

/** 通知を受け取るための Service Worker を登録する（ログイン中のみ）。更新もここで反映される。 */
export default function ServiceWorker() {
  useEffect(() => {
    registerServiceWorker().catch(() => {});
  }, []);
  return null;
}
