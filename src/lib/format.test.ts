import { describe, expect, it } from "vitest";
import { dayKey, formatListTime, formatSeparator, formatTime } from "./format";

// 2026-10-03 10:00 JST
const NOW = Date.UTC(2026, 9, 3, 1, 0);
const HOUR = 60 * 60 * 1000;

describe("日時の表示（日本時間）", () => {
  it("時刻と日付の区切り", () => {
    expect(formatTime(NOW)).toBe("10:00");
    expect(formatSeparator(NOW)).toBe("2026年10月3日(土)");
  });

  it("日付の切り替わりは日本時間の 0 時", () => {
    // UTC では同じ 10/2 でも、日本時間では 10/2 23:30 と 10/3 0:30
    expect(dayKey(Date.UTC(2026, 9, 2, 14, 30))).toBe("2026-10-02");
    expect(dayKey(Date.UTC(2026, 9, 2, 15, 30))).toBe("2026-10-03");
  });

  it("トーク一覧の日時", () => {
    expect(formatListTime(NOW - HOUR, NOW)).toBe("09:00");
    expect(formatListTime(NOW - 12 * HOUR, NOW)).toBe("昨日");
    expect(formatListTime(Date.UTC(2026, 0, 5, 3), NOW)).toBe("1/5");
    expect(formatListTime(Date.UTC(2025, 11, 31, 3), NOW)).toBe("2025/12/31");
  });
});
