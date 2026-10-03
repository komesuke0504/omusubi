// 日時の表示。表示はすべて日本時間。

const TZ = "Asia/Tokyo";

const timeFormat = new Intl.DateTimeFormat("ja-JP", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });
const dayKeyFormat = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" });
const monthDayFormat = new Intl.DateTimeFormat("ja-JP", { timeZone: TZ, month: "numeric", day: "numeric" });
const fullDateFormat = new Intl.DateTimeFormat("ja-JP", { timeZone: TZ, year: "numeric", month: "numeric", day: "numeric" });
const separatorFormat = new Intl.DateTimeFormat("ja-JP", {
  timeZone: TZ,
  year: "numeric",
  month: "long",
  day: "numeric",
  weekday: "short",
});

const DAY = 24 * 60 * 60 * 1000;

/** 日付の比較用キー（YYYY-MM-DD）。 */
export function dayKey(time: number): string {
  return dayKeyFormat.format(time);
}

/** 吹き出し横の時刻（例: 09:05）。 */
export function formatTime(time: number): string {
  return timeFormat.format(time);
}

/** トーク画面の日付の区切り（例: 2026年10月3日(土)）。 */
export function formatSeparator(time: number): string {
  return separatorFormat.format(time);
}

/** トーク一覧の日時。今日は時刻、昨日は「昨日」、今年は月/日、それより前は年/月/日。 */
export function formatListTime(time: number, now = Date.now()): string {
  const key = dayKey(time);
  if (key === dayKey(now)) return formatTime(time);
  if (key === dayKey(now - DAY)) return "昨日";
  if (key.slice(0, 4) === dayKey(now).slice(0, 4)) return monthDayFormat.format(time);
  return fullDateFormat.format(time);
}
