"use client";

const EMOJIS = [
  "🍙", "🐱", "🐶", "🐻", "🐼", "🦊", "🐰", "🐸",
  "🐧", "🐥", "🐢", "🐳", "🌸", "🌻", "🍀", "⭐",
  "🍓", "🍑", "🍣", "🍰", "☕", "⚽", "🎸", "🚗",
];

type Props = {
  value: string;
  onChange: (emoji: string) => void;
};

/** プロフィールの絵文字アイコンを選ぶ。 */
export default function EmojiPicker({ value, onChange }: Props) {
  return (
    <div className="grid grid-cols-8 gap-1" role="radiogroup" aria-label="アイコン">
      {EMOJIS.map((emoji) => (
        <button
          key={emoji}
          type="button"
          role="radio"
          aria-checked={value === emoji}
          onClick={() => onChange(emoji)}
          className={`flex aspect-square items-center justify-center rounded-lg text-2xl ${
            value === emoji ? "bg-brand/15 ring-2 ring-brand" : "active:bg-gray-100"
          }`}
        >
          {emoji}
        </button>
      ))}
    </div>
  );
}
