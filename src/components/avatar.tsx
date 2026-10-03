type Props = { emoji: string; size?: number; className?: string };

/** 絵文字アイコン。LINE のプロフィール画像の位置に表示する。 */
export default function Avatar({ emoji, size = 44, className = "bg-gray-100" }: Props) {
  return (
    <span
      className={`flex shrink-0 items-center justify-center rounded-full ${className}`}
      style={{ width: size, height: size, fontSize: size * 0.55 }}
      aria-hidden
    >
      {emoji}
    </span>
  );
}
