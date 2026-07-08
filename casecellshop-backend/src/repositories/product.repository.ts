import { db } from "../infra/db";
import type { OrderItem } from "../types";

export interface ProductRow {
  id: string;
  name: string;
  price_cents: number;
  stock: number;
  image_url: string | null;
}

export function countProducts(): number {
  const { c } = db.prepare("SELECT COUNT(*) AS c FROM products").get() as {
    c: number;
  };

  return c;
}

export function findProducts(page: number, limit: number): ProductRow[] {
  return db
    .prepare("SELECT * FROM products ORDER BY name LIMIT ? OFFSET ?")
    .all(limit, (page - 1) * limit) as unknown as ProductRow[];
}

export function findProductsByIds(ids: string[]): ProductRow[] {
  if (ids.length === 0) return [];

  const placeholders = ids.map(() => "?").join(",");

  return db
    .prepare(`SELECT * FROM products WHERE id IN (${placeholders})`)
    .all(...ids) as unknown as ProductRow[];
}

export function findStock(productId: string): number {
  const row = db
    .prepare("SELECT stock FROM products WHERE id = ?")
    .get(productId) as { stock: number } | undefined;

  return row?.stock ?? 0;
}

export function decrementStock(productId: string, quantity: number): number {
  const result = db
    .prepare(
      "UPDATE products SET stock = stock - ? WHERE id = ? AND stock >= ?",
    )
    .run(quantity, productId, quantity);

  return Number(result.changes);
}

export function restoreStock(items: OrderItem[]): void {
  const stmt = db.prepare("UPDATE products SET stock = stock + ? WHERE id = ?");

  for (const item of items) {
    stmt.run(item.quantity, item.productId);
  }
}
