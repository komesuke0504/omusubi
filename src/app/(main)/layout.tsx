import TabBar from "./tab-bar";

/** 下部タブ（トーク / 友だち / 設定）を持つ画面の共通レイアウト。 */
export default function MainLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="mx-auto flex w-full max-w-lg flex-1 flex-col pb-[calc(56px+env(safe-area-inset-bottom))]">
      {children}
      <TabBar />
    </div>
  );
}
