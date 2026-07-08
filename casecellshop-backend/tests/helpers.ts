import { db } from "../src/infra/db";
import { migrate } from "../src/infra/migration";
import { getOrderById } from "../src/services/order.service";
import type { OrderStatus } from "../src/types";

export function setupDb(): void {
  migrate();
}

export function seedProduct(p: {
  id: string;
  name?: string;
  priceCents?: number;
  stock: number;
}): void {
  db.prepare(
    "INSERT OR REPLACE INTO products (id, name, price_cents, stock, image_url) VALUES (?, ?, ?, ?, NULL)",
  ).run(p.id, p.name ?? `Produto ${p.id}`, p.priceCents ?? 1000, p.stock);
}

export function getStock(productId: string): number {
  const row = db
    .prepare("SELECT stock FROM products WHERE id = ?")
    .get(productId) as { stock: number };
  return row.stock;
}

/** Faz polling do status do pedido até sair de PENDING ou estourar o timeout. */
export async function waitForFinalStatus(
  orderId: string,
  timeoutMs = 5000,
): Promise<OrderStatus> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const order = getOrderById(orderId);
    if (order && order.status !== "PENDING") return order.status;
    await new Promise((r) => setTimeout(r, 20));
  }
  throw new Error(`Pedido ${orderId} não saiu de PENDING em ${timeoutMs}ms`);
}
