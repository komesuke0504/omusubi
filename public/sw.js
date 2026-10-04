// お結びの Service Worker。スマホなどへの通知（Web Push）を表示する。

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    // 形式が違う通知は文面なしで出す
  }
  event.waitUntil(
    self.registration.showNotification(data.title || "お結び", {
      body: data.body || "新しいメッセージがあります",
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      // 同じトークの通知は 1 つにまとめ、新しいものが来たら知らせ直す
      tag: data.tag,
      renotify: Boolean(data.tag),
      data: { url: data.url || "/" },
    }),
  );
});

// 通知をタップしたら、そのトークを開く。すでにアプリが開いていればそれを使う
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || "/", self.location.origin).href;
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const existing = windows.find((w) => new URL(w.url).origin === self.location.origin);
      if (existing) {
        await existing.focus();
        return existing.navigate(url);
      }
      return self.clients.openWindow(url);
    })(),
  );
});
