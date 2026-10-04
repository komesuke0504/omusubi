import type { Metadata, Viewport } from "next";
import { M_PLUS_Rounded_1c } from "next/font/google";
import ServiceWorker from "@/components/service-worker";
import { RealtimeProvider } from "@/realtime/client";
import { getCurrentUser } from "@/server/session";
import "./globals.css";

// 丸みのあるゴシック体。日本語の文字はページで使う分だけ分割して読み込まれる
const rounded = M_PLUS_Rounded_1c({
  weight: ["400", "700"],
  subsets: ["latin"],
  display: "swap",
  variable: "--font-rounded",
});

export const metadata: Metadata = {
  title: "お結び",
  description: "身内のためのチャット",
  // iPhone でホーム画面に追加したとき、アプリとして全画面で開く
  appleWebApp: { capable: true, title: "お結び", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: "#06C755",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  // ログイン中だけリアルタイム配信につなぐ
  const user = await getCurrentUser();

  return (
    <html lang="ja" className={`${rounded.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">
        <RealtimeProvider enabled={user !== null}>{children}</RealtimeProvider>
        {user && <ServiceWorker />}
      </body>
    </html>
  );
}
