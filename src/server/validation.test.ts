import { describe, expect, it } from "vitest";
import { validateDisplayName, validateEmoji, validateLoginId, validatePassword } from "./validation";

describe("入力の制限", () => {
  it("ユーザー ID は小文字英数字と _ - の 3〜20 文字", () => {
    expect(validateLoginId("komesuke_01")).toBeNull();
    expect(validateLoginId("kome-suke")).toBeNull();
    expect(validateLoginId("ab")).not.toBeNull();
    expect(validateLoginId("a".repeat(21))).not.toBeNull();
    expect(validateLoginId("Komesuke")).not.toBeNull();
    expect(validateLoginId("kome.suke")).not.toBeNull();
  });

  it("パスワードは 8〜128 文字", () => {
    expect(validatePassword("12345678")).toBeNull();
    expect(validatePassword("1234567")).not.toBeNull();
    expect(validatePassword("a".repeat(129))).not.toBeNull();
  });

  it("表示名は前後の空白を除いて 1〜20 文字（絵文字も 1 文字と数える）", () => {
    expect(validateDisplayName("こめすけ")).toBeNull();
    expect(validateDisplayName("👨‍👩‍👧".repeat(20))).toBeNull();
    expect(validateDisplayName("   ")).not.toBeNull();
    expect(validateDisplayName("あ".repeat(21))).not.toBeNull();
  });

  it("アイコンは絵文字 1 つ", () => {
    expect(validateEmoji("🍙")).toBeNull();
    expect(validateEmoji("👨‍👩‍👧")).toBeNull();
    expect(validateEmoji("🍙🍙")).not.toBeNull();
    expect(validateEmoji("a")).not.toBeNull();
    expect(validateEmoji("")).not.toBeNull();
  });
});
