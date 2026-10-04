// 入力の制限（docs/design.md の「7. 入力の制限」）。エラーがあれば日本語のメッセージを返す。

const segmenter = new Intl.Segmenter("ja", { granularity: "grapheme" });

function length(text: string): number {
  return [...segmenter.segment(text)].length;
}

export function validateLoginId(loginId: string): string | null {
  if (!/^[a-z0-9_-]{3,20}$/.test(loginId)) {
    return "ユーザー ID は小文字の英数字と _ - で、3〜20 文字にしてください";
  }
  return null;
}

export function validatePassword(password: string): string | null {
  if (password.length < 8 || password.length > 128) {
    return "パスワードは 8〜128 文字にしてください";
  }
  return null;
}

export function validateDisplayName(name: string): string | null {
  const len = length(name.trim());
  if (len < 1 || len > 20) return "表示名は 1〜20 文字にしてください";
  return null;
}

export function validateEmoji(emoji: string): string | null {
  if (length(emoji) !== 1 || !/\p{Extended_Pictographic}/u.test(emoji)) {
    return "アイコンは絵文字を 1 つ選んでください";
  }
  return null;
}

export function validateMessageBody(body: string): string | null {
  const len = length(body.trim());
  if (len < 1) return "メッセージを入力してください";
  if (len > 2000) return "メッセージは 2000 文字までです";
  return null;
}

export function validateGroupName(name: string): string | null {
  const len = length(name.trim());
  if (len < 1 || len > 30) return "グループ名は 1〜30 文字にしてください";
  return null;
}
