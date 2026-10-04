import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ulid } from "./crypto";
import { buildPayload, deleteSubscription, notify, recipients, saveSubscription } from "./push";
import type { Message } from "./rooms";
import { createTestDb } from "./test-db";
import { toBase64Url, type VapidKeys } from "./webpush";

const NOW = Date.UTC(2026, 9, 5);
// RFC 8291 の例のブラウザ側の鍵（暗号化できる正しい鍵として使う）
const KEYS = {
  p256dh: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
  auth: "BTBZMqHH6r4Tts7J_aSIgg",
};

let db: ReturnType<typeof createTestDb>;
let hanako: string;
let taro: string;
let vapid: VapidKeys;

function addUser(loginId: string, status = "active") {
  const id = ulid();
  db.raw
    .prepare(
      `INSERT INTO users (id, login_id, password_hash, display_name, emoji, status, created_at, updated_at)
       VALUES (?, ?, 'x', ?, '🍙', ?, ?, ?)`,
    )
    .run(id, loginId, loginId, status, NOW, NOW);
  return id;
}

function endpoints() {
  return (db.raw.prepare("SELECT endpoint, user_id FROM push_subscriptions ORDER BY endpoint").all() as {
    endpoint: string;
    user_id: string;
  }[]).map((r) => [r.endpoint, r.user_id]);
}

beforeEach(async () => {
  db = createTestDb();
  hanako = addUser("hanako");
  taro = addUser("taro");
  const pair = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign"])) as CryptoKeyPair;
  vapid = {
    publicKey: toBase64Url(new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey))),
    privateKeyJwk: JSON.stringify(await crypto.subtle.exportKey("jwk", pair.privateKey)),
    subject: "https://omusubi.example",
  };
});

afterEach(() => vi.unstubAllGlobals());

describe("購読", () => {
  it("同じ端末で別の人がログインし直したら、その人の購読になる", async () => {
    await saveSubscription(db, hanako, { endpoint: "https://push.example/a", ...KEYS }, NOW);
    await saveSubscription(db, taro, { endpoint: "https://push.example/a", ...KEYS }, NOW);
    expect(endpoints()).toEqual([["https://push.example/a", taro]]);
  });

  it("消せるのは自分の購読だけ", async () => {
    await saveSubscription(db, hanako, { endpoint: "https://push.example/a", ...KEYS }, NOW);
    await deleteSubscription(db, taro, "https://push.example/a");
    expect(endpoints()).toHaveLength(1);
    await deleteSubscription(db, hanako, "https://push.example/a");
    expect(endpoints()).toHaveLength(0);
  });
});

describe("通知の文面と相手", () => {
  const message = (overrides: Partial<Message> = {}): Message => ({
    id: "m1",
    roomId: "r1",
    userId: "u1",
    kind: "text",
    body: "今日の夕飯なににする？",
    createdAt: NOW,
    sender: { displayName: "はなこ", emoji: "🌸" },
    ...overrides,
  });

  it("1対1 は送った人の名前、グループはグループ名と送った人", () => {
    expect(buildPayload(message(), { type: "direct", name: "はなこ" })).toEqual({
      title: "はなこ",
      body: "今日の夕飯なににする？",
      url: "/rooms/r1",
      tag: "room-r1",
    });
    expect(buildPayload(message(), { type: "group", name: "家族" })).toMatchObject({
      title: "家族",
      body: "はなこ: 今日の夕飯なににする？",
    });
    expect(buildPayload(message({ kind: "system", body: "はなこさんがたろうさんを招待しました" }), { type: "group", name: "家族" }))
      .toMatchObject({ title: "家族", body: "はなこさんがたろうさんを招待しました" });
  });

  it("長いメッセージは 100 文字で切る", () => {
    const { body } = buildPayload(message({ body: "あ".repeat(150) }), { type: "direct", name: "はなこ" });
    expect(body).toBe(`${"あ".repeat(100)}…`);
  });

  it("送った本人と、トークを開いている人には送らない", () => {
    expect(recipients(["a", "b", "c", "d"], "a", ["c"])).toEqual(["b", "d"]);
  });
});

describe("notify", () => {
  it("相手の全端末に暗号化して送り、無効になった購読は消す", async () => {
    await saveSubscription(db, taro, { endpoint: "https://push.example/phone", ...KEYS }, NOW);
    await saveSubscription(db, taro, { endpoint: "https://push.example/gone", ...KEYS }, NOW);
    await saveSubscription(db, hanako, { endpoint: "https://push.example/hanako", ...KEYS }, NOW);
    const fetchMock = vi.fn(async (url: string) => new Response(null, { status: url.endsWith("/gone") ? 410 : 201 }));
    vi.stubGlobal("fetch", fetchMock);

    await notify(db, [taro], { title: "はなこ", body: "やあ", url: "/rooms/r1", tag: "room-r1" }, vapid);

    expect(fetchMock.mock.calls.map(([url]) => url).sort()).toEqual(["https://push.example/gone", "https://push.example/phone"]);
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(init.headers).toMatchObject({ "Content-Encoding": "aes128gcm", Urgency: "high" });
    expect((init.headers as Record<string, string>).Authorization).toMatch(/^vapid t=.+, k=/);
    expect(endpoints().map(([endpoint]) => endpoint)).toEqual(["https://push.example/hanako", "https://push.example/phone"]);
  });

  it("停止中のユーザーには送らない", async () => {
    db.raw.prepare("UPDATE users SET status = 'suspended' WHERE id = ?").run(taro);
    await saveSubscription(db, taro, { endpoint: "https://push.example/phone", ...KEYS }, NOW);
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await notify(db, [taro], { title: "t", body: "b", url: "/", tag: "t" }, vapid);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
