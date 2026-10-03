-- お結び 初期スキーマ（docs/design.md の「3. データモデル」と同じ内容）

CREATE TABLE users (
  id            TEXT PRIMARY KEY,
  login_id      TEXT NOT NULL UNIQUE,          -- 小文字英数字と _、3〜20 文字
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
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_messages_room ON messages(room_id, id);
