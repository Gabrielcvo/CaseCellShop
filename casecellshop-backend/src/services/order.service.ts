import { randomUUID } from "node:crypto";
import type { Order, OrderItem, OrderStatus } from "../types";
import * as repository from "../repositories/order.repository";
import type { OrderRow } from "../repositories/order.repository";

function toOrder(row: OrderRow): Order {
  return {
    id: row.id,
    idempotencyKey: row.idempotency_key,
    status: row.status,
    items: JSON.parse(row.items_json) as OrderItem[],
    totalCents: row.total_cents,
    failureReason: row.failure_reason,
    attempts: row.attempts,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/**
 * Cria um pedido em estado PENDING.
 * A service monta o objeto de domínio e delega apenas a persistência ao repository.
 */
export function createOrder(
  items: OrderItem[],
  totalCents: number,
  idempotencyKey: string,
): Order {
  const now = new Date().toISOString();
  const id = `ord_${randomUUID()}`;

  repository.insertOrder({
    id,
    idempotencyKey,
    itemsJson: JSON.stringify(items),
    totalCents,
    createdAt: now,
    updatedAt: now,
  });

  return {
    id,
    idempotencyKey,
    status: "PENDING",
    items,
    totalCents,
    failureReason: null,
    attempts: 0,
    createdAt: now,
    updatedAt: now,
  };
}

export function getOrderById(id: string): Order | undefined {
  const row = repository.findById(id);
  return row ? toOrder(row) : undefined;
}

export function findOrderByKey(idempotencyKey: string): Order | undefined {
  const row = repository.findByIdempotencyKey(idempotencyKey);
  return row ? toOrder(row) : undefined;
}

export function updateOrderStatus(
  id: string,
  status: OrderStatus,
  failureReason?: string,
): void {
  repository.updateStatus(
    id,
    status,
    failureReason ?? null,
    new Date().toISOString(),
  );
}

export function setOrderAttempts(id: string, attempts: number): void {
  repository.updateAttempts(id, attempts, new Date().toISOString());
}

export function countOrders(): number {
  return repository.count();
}

export function listPendingOrderIds(): string[] {
  return repository.findPendingIds();
}
