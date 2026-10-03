import Link from "next/link";

type Props = {
  title: React.ReactNode;
  /** 指定すると左に戻るボタンを出す。 */
  backHref?: string;
  /** 右側に置くボタンなど。 */
  action?: React.ReactNode;
};

export default function PageHeader({ title, backHref, action }: Props) {
  return (
    <header className="sticky top-0 z-10 flex h-12 items-center gap-2 border-b border-gray-200 bg-white px-3">
      {backHref && (
        <Link href={backHref} className="-ml-1 px-1 text-3xl leading-none text-gray-600" aria-label="戻る">
          ‹
        </Link>
      )}
      <h1 className="min-w-0 flex-1 truncate font-bold">{title}</h1>
      {action}
    </header>
  );
}
