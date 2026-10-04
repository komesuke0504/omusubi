import type { MetadataRoute } from "next";

// ホーム画面に追加したときのアプリの情報。iPhone で通知を受け取るにはホーム画面への追加が必要。
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "お結び",
    short_name: "お結び",
    description: "身内のためのチャット",
    start_url: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#06C755",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
