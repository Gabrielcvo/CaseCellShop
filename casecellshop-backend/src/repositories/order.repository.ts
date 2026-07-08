import { db } from "../infra/db";
import type { OrderStatus } from "../types";

export interface OrderRow {
  id: string;
  idempotency_key: string;
  status: OrderStatus;
  items_json: string;
  total_cents: number;
  failure_reason: string | null;
  attempts: number;
  created_at: string;
  updated_at: string;
}

export function insertOrder(row: {
  id: string;
  idempotencyKey: string;
  itemsJson: string;
  totalCents: number;
  createdAt: string;
  updatedAt: string;
}): void {
  db.prepare(
    `
    INSERT INTO orders (
      id,
      idempotency_key,
      status,
      items_json,
      total_cents,
      created_at,
      updated_at
    )
    VALUES (?, ?, 'PENDING', ?, ?, ?, ?)
  `,
  ).run(
    row.id,
    row.idempotencyKey,
    row.itemsJson,
    row.totalCents,
    row.createdAt,
    row.updatedAt,
  );
}

export function findById(id: string): OrderRow | undefined {
  return db.prepare("SELECT * FROM orders WHERE id = ?").get(id) as
    | OrderRow
    | undefined;
}

export function findByIdempotencyKey(key: string): OrderRow | undefined {
  return db
    .prepare("SELECT * FROM orders WHERE idempotency_key = ?")
    .get(key) as OrderRow | undefined;
}

export function updateStatus(
  id: string,
  status: OrderStatus,
  failureReason: string | null,
  updatedAt: string,
): void {
  db.prepare(
    `
    UPDATE orders
       SET status = ?,
           failure_reason = ?,
           updated_at = ?
     WHERE id = ?
  `,
  ).run(status, failureReason, updatedAt, id);
}

export function updateAttempts(
  id: string,
  attempts: number,
  updatedAt: string,
): void {
  db.prepare(
    `
    UPDATE orders
       SET attempts = ?,
           updated_at = ?
     WHERE id = ?
  `,
  ).run(attempts, updatedAt, id);
}

export function count(): number {
  const { c } = db.prepare("SELECT COUNT(*) AS c FROM orders").get() as {
    c: number;
  };

  return c;
}

export function findPendingIds(): string[] {
  const rows = db
    .prepare("SELECT id FROM orders WHERE status = 'PENDING'")
    .all() as { id: string }[];

  return rows.map((r) => r.id);
}
