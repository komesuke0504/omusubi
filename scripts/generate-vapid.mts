// 通知（Web Push）の送信に使う VAPID 鍵を作る。
//
// 使い方: npm run generate-vapid
//
// 公開鍵は wrangler.jsonc の vars.VAPID_PUBLIC_KEY に、
// 秘密鍵はローカルなら .dev.vars に、本番なら `npx wrangler secret put VAPID_PRIVATE_KEY` で登録する。
// 秘密鍵はリポジトリにコミットしないこと。

const pair = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"])) as CryptoKeyPair;
const raw = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
const publicKey = Buffer.from(raw).toString("base64url");
const privateJwk = JSON.stringify(await crypto.subtle.exportKey("jwk", pair.privateKey));

console.log(`VAPID_PUBLIC_KEY=${publicKey}`);
console.log(`VAPID_PRIVATE_KEY=${privateJwk}`);
