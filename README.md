# お結び（omusubi）

身内や小さなグループ向けの、LINE のようなチャットアプリ。

- 要件: [docs/requirements.md](docs/requirements.md)
- 設計: [docs/design.md](docs/design.md)

## 開発

Node.js は [mise](https://mise.jdx.dev/) で管理している（`mise.toml`）。

```sh
mise install                 # Node.js をインストール
npm ci                       # 依存パッケージをインストール
npm run db:migrate:local     # ローカルの D1 にテーブルを作成
npm run create-admin -- --login-id <ID> --name <表示名> --emoji 🍙   # ローカルに管理者を作成
npm run dev                  # http://localhost:3000
```

| コマンド | 内容 |
|---|---|
| `npm test` | 自動テスト |
| `npm run lint` | Lint |
| `npm run preview` | Cloudflare Workers と同じ環境でローカル実行（リアルタイム配信を試すときはこちら。`npm run dev` では定期取得で動く） |
| `npm run deploy` | Cloudflare にデプロイ |
| `npm run db:migrate:remote` | 本番の D1 にマイグレーションを適用 |
| `npm run create-admin -- … --remote` | 本番の D1 に管理者を作成 |
| `npm run generate-vapid` | 通知（Web Push）の鍵を作る。秘密鍵はコミットせず、ローカルは `.dev.vars`、本番は `wrangler secret put VAPID_PRIVATE_KEY` |
