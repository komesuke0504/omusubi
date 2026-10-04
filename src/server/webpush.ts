// Web Push の送信。Workers で動くように Web Crypto だけで実装する。
// - 本文の暗号化: RFC 8291（aes128gcm）
// - 送信者の証明: RFC 8292（VAPID）

export type PushSubscriptionKeys = {
  endpoint: string;
  /** ブラウザの公開鍵（base64url、65 バイトの非圧縮形式） */
  p256dh: string;
  /** 認証用の秘密（base64url、16 バイト） */
  auth: string;
};

export type VapidKeys = {
  /** 公開鍵（base64url、65 バイトの非圧縮形式）。ブラウザの購読時にも使う */
  publicKey: string;
  /** 秘密鍵（JWK を JSON にした文字列） */
  privateKeyJwk: string;
  /** 連絡先（mailto: か https: の URL） */
  subject: string;
};

const encoder = new TextEncoder();
const RECORD_SIZE = 4096;

export function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function fromBase64Url(text: string): Uint8Array<ArrayBuffer> {
  const binary = atob(text.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(binary, (c) => c.charCodeAt(0));
}

function concat(...parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let offset = 0;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.length;
  }
  return out;
}

async function hkdf(salt: Uint8Array<ArrayBuffer>, ikm: Uint8Array<ArrayBuffer>, info: Uint8Array<ArrayBuffer>, length: number) {
  const key = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, key, length * 8);
  return new Uint8Array(bits);
}

/** 65 バイトの非圧縮形式の公開鍵（0x04 || x || y）。 */
function rawPublicKey(jwk: JsonWebKey): Uint8Array<ArrayBuffer> {
  return concat(new Uint8Array([4]), fromBase64Url(jwk.x!), fromBase64Url(jwk.y!));
}

/** テストで値を固定するための指定。通常は毎回ランダムに作る。 */
export type EncryptOptions = { salt?: Uint8Array<ArrayBuffer>; senderPrivateJwk?: JsonWebKey };

/** RFC 8291 の aes128gcm で本文を暗号化し、送信する body を返す。 */
export async function encryptPayload(
  payload: Uint8Array<ArrayBuffer>,
  subscription: Pick<PushSubscriptionKeys, "p256dh" | "auth">,
  options: EncryptOptions = {},
): Promise<Uint8Array<ArrayBuffer>> {
  const uaPublic = fromBase64Url(subscription.p256dh);
  const authSecret = fromBase64Url(subscription.auth);
  const salt = options.salt ?? crypto.getRandomValues(new Uint8Array(16));

  // 送信側の使い捨ての鍵ペア
  const ecdh = { name: "ECDH", namedCurve: "P-256" } as const;
  let asPrivate: CryptoKey;
  let asPublicJwk: JsonWebKey;
  if (options.senderPrivateJwk) {
    asPrivate = await crypto.subtle.importKey("jwk", options.senderPrivateJwk, ecdh, false, ["deriveBits"]);
    asPublicJwk = options.senderPrivateJwk;
  } else {
    const pair = (await crypto.subtle.generateKey(ecdh, true, ["deriveBits"])) as CryptoKeyPair;
    asPrivate = pair.privateKey;
    asPublicJwk = await crypto.subtle.exportKey("jwk", pair.publicKey);
  }
  const asPublic = rawPublicKey(asPublicJwk);

  const uaKey = await crypto.subtle.importKey("raw", uaPublic, ecdh, false, []);
  const ecdhSecret = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: uaKey }, asPrivate, 256));

  const keyInfo = concat(encoder.encode("WebPush: info\0"), uaPublic, asPublic);
  const ikm = await hkdf(authSecret, ecdhSecret, keyInfo, 32);
  const cek = await hkdf(salt, ikm, encoder.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(salt, ikm, encoder.encode("Content-Encoding: nonce\0"), 12);

  // 1 レコードだけなので、末尾に区切り（0x02）を付ける
  const aesKey = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, aesKey, concat(payload, new Uint8Array([2]))),
  );

  const header = new Uint8Array(16 + 4 + 1);
  header.set(salt, 0);
  new DataView(header.buffer).setUint32(16, RECORD_SIZE);
  header[20] = asPublic.length;
  return concat(header, asPublic, ciphertext);
}

/** RFC 8292 の VAPID の Authorization ヘッダーを作る。 */
export async function vapidAuthorization(endpoint: string, vapid: VapidKeys, now = Date.now()): Promise<string> {
  const header = toBase64Url(encoder.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const claims = toBase64Url(
    encoder.encode(
      JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 60 * 60, sub: vapid.subject }),
    ),
  );
  const key = await crypto.subtle.importKey(
    "jwk",
    JSON.parse(vapid.privateKeyJwk),
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, encoder.encode(`${header}.${claims}`));
  return `vapid t=${header}.${claims}.${toBase64Url(new Uint8Array(signature))}, k=${vapid.publicKey}`;
}

export type SendPushResult = "sent" | "gone" | "failed";

/**
 * 通知を 1 件送る。
 * - gone: 購読が無効（アプリの削除・通知の解除など）。DB から消してよい
 */
export async function sendPush(subscription: PushSubscriptionKeys, payload: unknown, vapid: VapidKeys): Promise<SendPushResult> {
  const body = await encryptPayload(encoder.encode(JSON.stringify(payload)), subscription);
  const res = await fetch(subscription.endpoint, {
    method: "POST",
    headers: {
      Authorization: await vapidAuthorization(subscription.endpoint, vapid),
      "Content-Encoding": "aes128gcm",
      "Content-Type": "application/octet-stream",
      TTL: String(24 * 60 * 60),
      Urgency: "high",
    },
    body,
  });
  if (res.status === 404 || res.status === 410) return "gone";
  if (!res.ok) {
    console.error("push failed", res.status, await res.text().catch(() => ""));
    return "failed";
  }
  return "sent";
}
