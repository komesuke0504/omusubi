"use client";

import { useEffect, useState } from "react";
import { currentSubscription, pushSupport, subscribePush, unsubscribePush } from "@/lib/push-client";

type State = "loading" | "on" | "off" | "denied" | "needs-home-screen" | "unsupported" | "not-ready";

/** この端末で通知を受け取るかの切り替え。 */
export default function NotificationSettings({ vapidPublicKey }: { vapidPublicKey: string }) {
  const [state, setState] = useState<State>("loading");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    (async () => {
      const support = pushSupport();
      if (support !== "supported") return setState(support);
      if (!vapidPublicKey) return setState("not-ready");
      if (Notification.permission === "denied") return setState("denied");
      setState((await currentSubscription()) && Notification.permission === "granted" ? "on" : "off");
    })();
  }, [vapidPublicKey]);

  async function toggle() {
    setPending(true);
    setError("");
    try {
      if (state === "on") {
        await unsubscribePush();
        setState("off");
      } else {
        setState((await subscribePush(vapidPublicKey)) === "subscribed" ? "on" : "denied");
      }
    } catch {
      setError("設定を変更できませんでした。もう一度お試しください");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="border-y border-gray-100 px-4 py-3">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p>通知を受け取る</p>
          <p className="text-xs text-gray-500">この端末で、新しいメッセージを通知します</p>
        </div>
        {(state === "on" || state === "off") && (
          <button
            role="switch"
            aria-checked={state === "on"}
            onClick={toggle}
            disabled={pending}
            className={`relative h-7 w-12 shrink-0 rounded-full transition-colors disabled:opacity-60 ${
              state === "on" ? "bg-brand" : "bg-gray-300"
            }`}
          >
            <span
              className={`absolute top-0.5 size-6 rounded-full bg-white shadow transition-all ${
                state === "on" ? "left-[1.375rem]" : "left-0.5"
              }`}
            />
          </button>
        )}
      </div>
      {state === "needs-home-screen" && (
        <p className="mt-2 rounded-lg bg-gray-50 p-3 text-sm text-gray-700">
          iPhone で通知を受け取るには、お結びをホーム画面に追加してください。
          <br />
          Safari の共有ボタン（□↑）→「ホーム画面に追加」を押し、ホーム画面のお結びから開いてこの画面に戻ってきてください。
        </p>
      )}
      {state === "denied" && (
        <p className="mt-2 text-sm text-gray-700">
          通知がブロックされています。端末やブラウザの設定で、お結びの通知を許可してください。
        </p>
      )}
      {state === "unsupported" && <p className="mt-2 text-sm text-gray-700">このブラウザは通知に対応していません。</p>}
      {state === "not-ready" && <p className="mt-2 text-sm text-gray-700">通知は準備中です。</p>}
      {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
    </div>
  );
}
