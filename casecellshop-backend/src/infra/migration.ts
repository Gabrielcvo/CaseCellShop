import { db } from "./db";

export function migrate(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS products (
      id          TEXT PRIMARY KEY,
      name        TEXT NOT NULL,
      price_cents INTEGER NOT NULL,
      stock       INTEGER NOT NULL CHECK (stock >= 0),
      image_url   TEXT
    );

    CREATE TABLE IF NOT EXISTS orders (
      id              TEXT PRIMARY KEY,
      idempotency_key TEXT UNIQUE NOT NULL,
      status          TEXT NOT NULL DEFAULT 'PENDING',
      items_json      TEXT NOT NULL,
      total_cents     INTEGER NOT NULL,
      failure_reason  TEXT,
      attempts        INTEGER NOT NULL DEFAULT 0,
      created_at      TEXT NOT NULL,
      updated_at      TEXT NOT NULL
    );
  `);
}
