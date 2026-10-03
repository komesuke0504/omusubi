// テスト用: Node.js 組み込みの SQLite を D1 と同じ使い方で扱えるようにする。
// migrations/ の SQL をそのまま流すので、本番と同じスキーマでテストできる。

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import type { Db } from "./auth";

const MIGRATIONS_DIR = join(import.meta.dirname, "../../migrations");

class Statement {
  constructor(
    private db: DatabaseSync,
    private sql: string,
    private params: SQLInputValue[] = [],
  ) {}

  bind(...params: unknown[]) {
    return new Statement(this.db, this.sql, params as SQLInputValue[]);
  }

  async first<T>(): Promise<T | null> {
    return (this.db.prepare(this.sql).get(...this.params) as T | undefined) ?? null;
  }

  async all<T>() {
    return { results: this.db.prepare(this.sql).all(...this.params) as T[], success: true };
  }

  async run() {
    const info = this.db.prepare(this.sql).run(...this.params);
    return { success: true, meta: { changes: Number(info.changes) } };
  }
}

export function createTestDb(): Db & { raw: DatabaseSync } {
  const raw = new DatabaseSync(":memory:");
  for (const file of readdirSync(MIGRATIONS_DIR).sort()) {
    raw.exec(readFileSync(join(MIGRATIONS_DIR, file), "utf8"));
  }
  return {
    raw,
    prepare: (sql: string) => new Statement(raw, sql),
    batch: async (statements: Statement[]) => Promise.all(statements.map((s) => s.run())),
  } as unknown as Db & { raw: DatabaseSync };
}
