-- メッセージの種類。'text' は通常のメッセージ、'system' は「〇〇さんが参加しました」などのお知らせ。
ALTER TABLE messages ADD COLUMN kind TEXT NOT NULL DEFAULT 'text';
