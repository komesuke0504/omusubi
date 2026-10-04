import type { Metadata, Viewport } from "next";
import { RealtimeProvider } from "@/realtime/client";
import { getCurrentUser } from "@/server/session";
import "./globals.css";

export const metadata: Metadata = {
  title: "お結び",
  description: "身内のためのチャット",
};

export const viewport: Viewport = {
  themeColor: "#06C755",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  // ログイン中だけリアルタイム配信につなぐ
  const user = await getCurrentUser();

  return (
    <html lang="ja" className="h-full antialiased">
      <body className="min-h-full flex flex-col">
        <RealtimeProvider enabled={user !== null}>{children}</RealtimeProvider>
      </body>
    </html>
  );
}
