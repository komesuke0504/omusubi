import { describe, expect, it } from "vitest";
import { encryptPayload, fromBase64Url, toBase64Url, vapidAuthorization } from "./webpush";

// RFC 8291 「5. Push Message Encryption Example」と「Appendix A」の値
const RFC = {
  plaintext: "When I grow up, I want to be a watermelon",
  authSecret: "BTBZMqHH6r4Tts7J_aSIgg",
  uaPublic: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
  asPrivate: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw",
  asPublic: "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8",
  salt: "DGv6ra1nlYgDCS1FRnbzlw",
  body:
    "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27ml" +
    "mlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPT" +
    "pK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN",
};

function jwkFromRaw(privateKey: string, publicKey: string): JsonWebKey {
  const pub = fromBase64Url(publicKey);
  return {
    kty: "EC",
    crv: "P-256",
    d: privateKey,
    x: toBase64Url(pub.slice(1, 33)),
    y: toBase64Url(pub.slice(33, 65)),
  };
}

describe("Web Push の暗号化（RFC 8291）", () => {
  it("RFC の例と同じ値を入れると、RFC と同じ本文になる", async () => {
    const body = await encryptPayload(
      new TextEncoder().encode(RFC.plaintext),
      { p256dh: RFC.uaPublic, auth: RFC.authSecret },
      { salt: fromBase64Url(RFC.salt), senderPrivateJwk: jwkFromRaw(RFC.asPrivate, RFC.asPublic) },
    );
    expect(toBase64Url(body)).toBe(RFC.body);
  });

  it("通常は毎回ちがう鍵と salt で暗号化する", async () => {
    const sub = { p256dh: RFC.uaPublic, auth: RFC.authSecret };
    const payload = new TextEncoder().encode("同じ本文");
    const [a, b] = await Promise.all([encryptPayload(payload, sub), encryptPayload(payload, sub)]);
    expect(toBase64Url(a)).not.toBe(toBase64Url(b));
    expect(a.length).toBe(86 + payload.length + 1 + 16); // ヘッダー + 本文 + 区切り + 認証タグ
  });
});

describe("VAPID（RFC 8292）", () => {
  it("送信先のオリジンを aud にした JWT を、公開鍵で検証できる署名で作る", async () => {
    const pair = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"])) as CryptoKeyPair;
    const jwk = await crypto.subtle.exportKey("jwk", pair.privateKey);
    const publicKey = toBase64Url(new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey)));
    const now = Date.UTC(2026, 9, 5);

    const header = await vapidAuthorization(
      "https://fcm.googleapis.com/fcm/send/abc",
      { publicKey, privateKeyJwk: JSON.stringify(jwk), subject: "https://omusubi.example" },
      now,
    );
    const [, token, k] = header.match(/^vapid t=([^,]+), k=(.+)$/)!;
    expect(k).toBe(publicKey);

    const [h, c, s] = token.split(".");
    expect(JSON.parse(new TextDecoder().decode(fromBase64Url(c)))).toEqual({
      aud: "https://fcm.googleapis.com",
      exp: now / 1000 + 12 * 60 * 60,
      sub: "https://omusubi.example",
    });
    const valid = await crypto.subtle.verify(
      { name: "ECDSA", hash: "SHA-256" },
      pair.publicKey,
      fromBase64Url(s),
      new TextEncoder().encode(`${h}.${c}`),
    );
    expect(valid).toBe(true);
  });
});
