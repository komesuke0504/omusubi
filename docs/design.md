# お結び 基本設計（MVP）

要件は [requirements.md](requirements.md) を参照。

## 1. 全体構成

```
ブラウザ (Next.js / React)
   │  HTTPS: 画面・API         │  WSS: リアルタイム受信
   ▼                           ▼
Cloudflare Worker (Next.js on OpenNext)
   │  SQL                      │  イベント通知 / WebSocket 中継
   ▼                           ▼
D1 (SQLite)              Durable Object "Hub"（アプリ全体で 1 つ）
```

- **書き込みは HTTP API、受信は WebSocket** に分ける。
  - メッセージ送信は `POST /api/rooms/:id/messages`。Worker が D1 に保存したあと、Hub にイベントを通知する。
  - Hub は接続中のクライアントのうち、そのトークの参加者だけにイベントを配信する。
  - WebSocket はサーバーからの配信専用にすることで、認証・入力チェック・保存の処理を HTTP API に集約する。
- **Hub はアプリ全体で 1 つ**にする。50 人規模なら 1 つの Durable Object で十分処理でき、トーク一覧の更新（開いていないトークへの新着）も同じ接続で受け取れる。規模が大きくなったら、ユーザーごとの Durable Object に分割する。
- Hub は WebSocket Hibernation API を使い、メッセージがない間は課金対象の稼働時間を発生させない。
- データの正は D1。WebSocket が切れていた間のメッセージは、再接続時に HTTP API で取り直す。

## 2. 画面一覧

| パス | 画面 | 説明 |
|---|---|---|
| `/login` | ログイン | ユーザー ID とパスワードを入力する |
| `/signup?token=…` | 新規登録 | 招待リンクの遷移先。ID・パスワード・表示名・絵文字を設定する |
| `/reset?token=…` | パスワード再設定 | 再設定リンクの遷移先。新しいパスワードを設定する |
| `/` | トーク一覧 | 参加中のトークを最新メッセージ順に表示する。下部タブで「トーク / 友だち / 設定」を切り替える |
| `/friends` | 友だち一覧 | 全メンバーを表示する。タップで 1対1 トークを開く |
| `/groups/new` | グループ作成 | グループ名を入力し、メンバーを選ぶ |
| `/rooms/[id]` | トーク | メッセージの表示と送信。上にスクロールすると過去分を読み込む |
| `/rooms/[id]/info` | グループ情報 | メンバー一覧、メンバーの招待、退出 |
| `/settings` | 設定 | 表示名・絵文字の変更、パスワード変更、ログアウト。管理者には管理画面へのリンクを表示する |
| `/admin/users` | ユーザー管理 | ユーザー一覧、停止・再開、削除、再設定リンクの発行 |
| `/admin/invites` | 招待管理 | 招待リンクの発行、一覧、無効化 |

未ログインで `/login`・`/signup`・`/reset` 以外にアクセスした場合は `/login` へ移動する。一般ユーザーが `/admin/*` にアクセスした場合は `/` へ移動する。

### 画面デザイン

LINE に近い見た目にする。

| 要素 | 方針 |
|---|---|
| 背景 | 白を基本にする |
| テーマカラー | 緑（アイコンの背景色と合わせる） |
| 自分のメッセージ | 右寄せ、緑の吹き出し |
| 相手のメッセージ | 左寄せ、白の吹き出し（トーク画面の背景は薄いグレー）。左に絵文字アイコン、グループでは表示名も出す |
| 送信時刻 | 吹き出しの横に小さく表示する |
| 入力 | PC は Enter で送信、Shift + Enter で改行。スマホ（指で操作する端末）は LINE と同じく Enter で改行し、送信はボタン。日本語の変換を確定する Enter では送信しない。送信ボタンを押してもキーボードを閉じない |
| ナビゲーション | 画面下部のタブ（トーク / 友だち / 設定） |
| アプリアイコン | `design/icon/omusubi-icon.svg`（緑の背景に、点の目だけで左横を見ているおにぎり）。favicon とホーム画面用アイコンに使う |

## 3. データモデル（D1）

ID は時系列で並ぶ ULID（文字列）を使う。日時は UNIX ミリ秒の整数で保存する。

```sql
CREATE TABLE users (
  id            TEXT PRIMARY KEY,
  login_id      TEXT NOT NULL UNIQUE,          -- 小文字英数字と _ -、3〜20 文字
  password_hash TEXT NOT NULL,                 -- PBKDF2-SHA256（salt と反復回数を含む文字列）
  display_name  TEXT NOT NULL,                 -- 1〜20 文字
  emoji         TEXT NOT NULL,                 -- 絵文字 1 文字
  role          TEXT NOT NULL DEFAULT 'user',  -- 'user' | 'admin'
  status        TEXT NOT NULL DEFAULT 'active',-- 'active' | 'suspended' | 'deleted'
  failed_logins INTEGER NOT NULL DEFAULT 0,
  locked_until  INTEGER,
  created_at    INTEGER NOT NULL,
  updated_at    INTEGER NOT NULL
);

CREATE TABLE sessions (
  id         TEXT PRIMARY KEY,                 -- セッショントークンの SHA-256 ハッシュ
  user_id    TEXT NOT NULL REFERENCES users(id),
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_sessions_user ON sessions(user_id);

CREATE TABLE invites (
  id         TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  memo       TEXT,                             -- 誰に渡したかのメモ（管理者用）
  created_by TEXT NOT NULL REFERENCES users(id),
  expires_at INTEGER NOT NULL,
  used_by    TEXT REFERENCES users(id),
  used_at    INTEGER,
  revoked_at INTEGER,
  created_at INTEGER NOT NULL
);

CREATE TABLE password_resets (
  id         TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  user_id    TEXT NOT NULL REFERENCES users(id),
  created_by TEXT NOT NULL REFERENCES users(id),
  expires_at INTEGER NOT NULL,
  used_at    INTEGER,
  created_at INTEGER NOT NULL
);

CREATE TABLE rooms (
  id              TEXT PRIMARY KEY,
  type            TEXT NOT NULL,               -- 'direct' | 'group'
  name            TEXT,                        -- group のみ。1〜30 文字
  direct_key      TEXT UNIQUE,                 -- direct のみ。2 人の user id を昇順に ':' で連結
  created_by      TEXT NOT NULL REFERENCES users(id),
  last_message_at INTEGER,
  created_at      INTEGER NOT NULL
);

CREATE TABLE room_members (
  room_id   TEXT NOT NULL REFERENCES rooms(id),
  user_id   TEXT NOT NULL REFERENCES users(id),
  joined_at INTEGER NOT NULL,
  left_at   INTEGER,                           -- 退出したら日時を入れる。再招待で NULL に戻す
  PRIMARY KEY (room_id, user_id)
);
CREATE INDEX idx_room_members_user ON room_members(user_id);

CREATE TABLE messages (
  id         TEXT PRIMARY KEY,                 -- ULID なので id 順 = 送信順
  room_id    TEXT NOT NULL REFERENCES rooms(id),
  user_id    TEXT NOT NULL REFERENCES users(id),
  body       TEXT NOT NULL,                    -- 1〜2000 文字
  created_at INTEGER NOT NULL,
  kind       TEXT NOT NULL DEFAULT 'text'      -- 'text' | 'system'（参加・退出などのお知らせ）。0002 で追加
);
CREATE INDEX idx_messages_room ON messages(room_id, id);
```

### データの扱いの決まり

- **1対1 トーク**は `direct_key` で 2 人につき 1 つに限定する。最初のメッセージ送信時ではなく、友だち一覧から開いた時点で作成する。
- **グループの退出**は `left_at` を入れるだけで、行は消さない。退出中のメンバーにはメッセージの閲覧・送信を許可しない。
- **途中から参加した人**には、参加した後（`joined_at` 以降）のメッセージだけを見せる（LINE と同じ）。退出後に再び招待された場合は、再参加の日時から。
- グループの作成・招待・退出のときは、「〇〇さんが△△さんを招待しました」などのお知らせ（`kind = 'system'`）をトークに残し、トークの中央に小さく表示する。
- グループの人数は自分を含めて 2〜50 人。
- **アカウントの削除**は `status = 'deleted'` にする論理削除とする。過去のメッセージは残し、送信者は「退会したユーザー」と表示する。`login_id` は再利用できるよう `deleted:<id>` に置き換える。セッションも削除する。
- **アカウントの停止**ではセッションを削除し、Hub に接続中であれば切断する。
- 停止・削除されたユーザーとの **1対1 トーク**は閲覧のみ可能で、送信はできない。
- **全員が退出したグループ**は削除せずに残す（誰からも見えなくなるだけ）。
- 招待リンクと再設定リンクのトークンは、生の値を DB に保存せず SHA-256 ハッシュだけを保存する。

## 4. 認証

| 項目 | 方式 |
|---|---|
| パスワードの保存 | Web Crypto の PBKDF2-SHA256、ランダムな salt 16 バイト、反復 100,000 回（Workers の上限） |
| パスワードの条件 | 8 文字以上 |
| セッション | 32 バイトのランダムトークンを Cookie に入れる。DB にはハッシュを保存する。有効期限 30 日、利用のたびに延長する |
| Cookie | `HttpOnly; Secure; SameSite=Lax; Path=/` |
| CSRF 対策 | 変更系 API で `Origin` ヘッダーが自サイトと一致することを確認する |
| ログイン失敗 | 同じユーザー ID で 5 回連続失敗したら 15 分ロックする |
| 招待リンク | 一度きり、有効期限 7 日 |
| 再設定リンク | 一度きり、有効期限 24 時間。再設定するとその人の全セッションを削除する |
| 管理者 | 1 人のみ。デプロイ後にコマンド（`wrangler d1 execute` 用のスクリプト）で作成する。管理画面から管理者を追加する機能は作らない |

## 5. HTTP API

すべて JSON。認証が必要な API で未ログインの場合は `401`、権限がない場合は `403` を返す。

### 認証・自分

| メソッド | パス | 内容 |
|---|---|---|
| POST | `/api/auth/login` | `{ loginId, password }` でログインする |
| POST | `/api/auth/logout` | ログアウトする |
| GET | `/api/invites/:token` | 招待リンクが有効か確認する（登録画面の表示前） |
| POST | `/api/auth/signup` | `{ token, loginId, password, displayName, emoji }` で登録し、そのままログインする |
| POST | `/api/auth/reset` | `{ token, password }` でパスワードを再設定する |
| GET | `/api/me` | 自分の情報 |
| PATCH | `/api/me` | `{ displayName?, emoji? }` を変更する |
| PUT | `/api/me/password` | `{ currentPassword, newPassword }` で変更する |

### 友だち・トーク

| メソッド | パス | 内容 |
|---|---|---|
| GET | `/api/users` | 有効な全ユーザー（友だち一覧） |
| GET | `/api/rooms` | 参加中のトーク一覧（最新メッセージつき、`last_message_at` の新しい順） |
| POST | `/api/rooms/direct` | `{ userId }` との 1対1 トークを取得する。なければ作成する |
| POST | `/api/rooms/group` | `{ name, memberIds }` でグループを作成する |
| GET | `/api/rooms/:id` | トークの情報とメンバー一覧 |
| POST | `/api/rooms/:id/members` | `{ userIds }` をグループに招待する |
| DELETE | `/api/rooms/:id/members/me` | グループから退出する |
| GET | `/api/rooms/:id/messages` | メッセージ一覧。`?before=<id>` で過去分、`?after=<id>` で再接続時の差分を取得する。1 回 50 件まで |
| POST | `/api/rooms/:id/messages` | `{ body }` を送信する |

### 管理者

| メソッド | パス | 内容 |
|---|---|---|
| GET | `/api/admin/users` | 停止中を含む全ユーザー |
| PATCH | `/api/admin/users/:id` | `{ status: 'active' \| 'suspended' }` で停止・再開する |
| DELETE | `/api/admin/users/:id` | アカウントを削除する |
| POST | `/api/admin/users/:id/reset-links` | 再設定リンクを発行する（URL はこのレスポンスでのみ返す） |
| GET | `/api/admin/invites` | 招待リンクの一覧 |
| POST | `/api/admin/invites` | `{ memo? }` で招待リンクを発行する（URL はこのレスポンスでのみ返す） |
| DELETE | `/api/admin/invites/:id` | 招待リンクを無効化する |

## 6. リアルタイム配信（WebSocket）

- 接続先は `GET /api/ws`。Worker の入口（`worker.ts`）が、Next.js より先にこのパスだけを処理する（Next.js の Route Handler では WebSocket を受け付けられないため）。Origin とセッション Cookie を確認し、ユーザー ID を付けて Hub に接続を引き渡す。
- Hub の実装は `src/realtime/hub.ts`、ブラウザ側の接続管理は `src/realtime/client.tsx`。
- Hub は「ユーザー ID → 接続」の対応を保持する。各ユーザーがどのトークに参加しているかは、イベント通知時に Worker から受け取る（Hub は D1 を参照しない）。

### サーバーからクライアントへのイベント

```ts
type ServerEvent =
  | { type: "message.created"; message: Message }        // 新着メッセージ
  | { type: "room.updated"; roomId: string }             // グループ作成・招待・退出など。クライアントは一覧を取り直す
  | { type: "session.revoked" };                         // 停止・削除。クライアントはログイン画面へ移動する
```

### 再接続

- 切断されたら、1 秒から最大 30 秒まで間隔を延ばしながら再接続する。
- 再接続したら、トーク一覧を取り直し、開いているトークは `?after=<最後に受け取ったメッセージ ID>` で差分を取得する。
- 接続を保つため、ブラウザは 25 秒ごとに `ping` を送る。10 秒以内に `pong` が返らなければ切れたとみなして張り直す。`pong` は Hub を起こさずに自動で返す。
- つながっていない間は、トーク画面は 3 秒ごと、トーク一覧は 10 秒ごとに定期取得で補う（`next dev` では Durable Object を使えないため、常にこちらで動く）。

## 7. 通知（Web Push）

- 新着メッセージ（グループの作成・招待のお知らせを含む）を、トークの参加者の端末に通知する。送った本人と、そのトークを今画面に開いている人には送らない。
- 「画面に開いている」は、ブラウザが WebSocket で Hub に `{ type: "view", roomId }` を送って伝える。画面が隠れたり離れたりしたら `roomId: null` を送る。
- 通知の本文は RFC 8291（aes128gcm）で暗号化し、RFC 8292（VAPID）で送信者を証明する。Web Crypto だけで実装している（`src/server/webpush.ts`）。
- 購読は `push_subscriptions` テーブルに端末ごとに保存する（`migrations/0003`）。通知サービスが 404 / 410 を返したら、その購読を消す。ログアウトするときは、その端末の購読を先に消す。
- 鍵: 公開鍵 `VAPID_PUBLIC_KEY` と連絡先 `VAPID_SUBJECT` は `wrangler.jsonc` の vars、秘密鍵 `VAPID_PRIVATE_KEY` は Cloudflare のシークレットに置く。ローカルは `.dev.vars`。鍵は `npm run generate-vapid` で作る。
- PWA: `src/app/manifest.ts` と `public/sw.js`（通知の表示とタップ時の画面遷移）。iPhone はホーム画面に追加したときだけ通知を受け取れる。

| メソッド | パス | 内容 |
|---|---|---|
| POST | `/api/push/subscriptions` | この端末で通知を受け取る（ブラウザの PushSubscription） |
| DELETE | `/api/push/subscriptions` | `{ endpoint }` の通知をやめる |

## 8. 入力の制限

| 項目 | 制限 |
|---|---|
| ユーザー ID | 小文字英数字と `_` `-`、3〜20 文字、重複不可 |
| パスワード | 8〜128 文字 |
| 表示名 | 1〜20 文字（前後の空白は除く） |
| 絵文字アイコン | 絵文字 1 文字（書記素 1 つ） |
| グループ名 | 1〜30 文字 |
| グループの人数 | 50 人まで |
| メッセージ | 1〜2000 文字（前後の空白は除く） |

## 9. その他の方針

| 項目 | 方針 |
|---|---|
| 時刻の表示 | 日本時間。トーク画面では日付が変わるところに区切り線を入れる |
| 対応言語 | 日本語のみ |
| バックアップ | D1 の Time Travel（一定期間前の状態に戻せる機能）に任せる。定期的なエクスポートは行わない |
| 利用規約・プライバシーポリシー | 身内向けのため作らない |
| テスト | API と認証まわりは自動テストを書き、画面は手動で確認する |

## 10. 無料プランの範囲の確認

家族規模の利用（50 人が 1 日 1,000 件のメッセージを送る想定）で見積もる。

| サービス | 無料枠（1 日あたり） | 想定利用量 |
|---|---|---|
| Workers リクエスト | 10 万 | 1 万前後（画面表示・API・WebSocket 接続） |
| D1 読み取り行数 | 500 万 | 数万 |
| D1 書き込み行数 | 10 万 | 数千 |
| D1 容量 | 合計 5 GB | テキストのみなら 1 年で数十 MB |
| Durable Objects | SQLite 版は無料プランで利用可 | 接続は Hibernation で待機するため、稼働時間はわずか |

正確な無料枠は実装前に Cloudflare の最新の料金ページで確認する。

## 11. 実装の進め方

1. プロジェクト作成（Next.js ＋ OpenNext ＋ Wrangler）、D1 のスキーマ作成、`workers.dev` へのデプロイ確認
2. 認証（ログイン、セッション、最初の管理者の作成）
3. 管理者機能（招待リンク）と新規登録
4. 友だち一覧と 1対1 トーク（HTTP のみで送受信）
5. Hub によるリアルタイム配信と再接続
6. グループ（作成、招待、退出）
7. 設定（プロフィール、パスワード変更）と管理者機能の残り（停止、削除、再設定リンク）
8. スマホ表示の調整と、家族数人でのテスト運用
