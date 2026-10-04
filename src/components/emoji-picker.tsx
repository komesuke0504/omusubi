"use client";

const CATEGORIES: { name: string; emojis: string[] }[] = [
  {
    name: "どうぶつ",
    emojis: [
      "🐱", "🐶", "🐭", "🐹", "🐰", "🦊", "🐻", "🐼", "🐨", "🐯", "🦁", "🐮", "🐷", "🐸", "🐵", "🐔",
      "🐧", "🐦", "🐥", "🦆", "🦉", "🐴", "🦄", "🐝", "🐞", "🦋", "🐢", "🐙", "🐬", "🐳", "🦭", "🦔",
    ],
  },
  {
    name: "たべもの",
    emojis: [
      "🍙", "🍘", "🍣", "🍱", "🍜", "🍛", "🍤", "🍡", "🍩", "🍪", "🍰", "🧁", "🍮", "🍦", "🍫", "🍿",
      "🍓", "🍑", "🍒", "🍎", "🍊", "🍋", "🍌", "🍇", "🍉", "🍈", "🥝", "🍅", "🥑", "🌽", "🥕", "🍄",
      "☕", "🍵", "🧃", "🥛",
    ],
  },
  {
    name: "しぜん",
    emojis: [
      "🌸", "🌷", "🌹", "🌻", "🌼", "💐", "🌿", "🍀", "🌱", "🌵", "🌴", "🍁", "🍂", "🌈", "☀️", "🌙",
      "⭐", "🌟", "✨", "❄️", "⛄", "🔥", "🌊", "🗻",
    ],
  },
  {
    name: "かお・ひと",
    emojis: [
      "😊", "😄", "😆", "🥰", "😎", "🤓", "🤗", "😴", "🤠", "🥳", "😺", "👻", "👽", "🤖", "👶", "👧",
      "🧒", "👦", "👩", "👨", "👵", "👴", "🧑‍🍳", "🧑‍🌾",
    ],
  },
  {
    name: "しゅみ・もの",
    emojis: [
      "⚽", "⚾", "🏀", "🎾", "🏓", "⛳", "🎣", "🚴", "🎸", "🎹", "🎨", "📚", "🎮", "🧩", "📷", "🎁",
      "🚗", "🚃", "✈️", "🚀", "⛵", "🏠", "⛺", "🎈", "💡", "🔑", "🧸", "🪴",
    ],
  },
];

type Props = {
  value: string;
  onChange: (emoji: string) => void;
};

/** プロフィールの絵文字アイコンを選ぶ。 */
export default function EmojiPicker({ value, onChange }: Props) {
  return (
    <div className="flex max-h-72 flex-col gap-3 overflow-y-auto rounded-lg border border-gray-200 p-2" role="radiogroup" aria-label="アイコン">
      {CATEGORIES.map((category) => (
        <section key={category.name}>
          <p className="sticky top-0 bg-white pb-1 text-xs text-gray-500">{category.name}</p>
          <div className="grid grid-cols-8 gap-1">
            {category.emojis.map((emoji) => (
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
        </section>
      ))}
    </div>
  );
}
