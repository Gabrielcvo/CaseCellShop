import type { CheckoutItem, Order, OrderItem } from "../types";
import { isUniqueConstraintError, transaction } from "../infra/db";
import { AppError } from "../domain/errors";
import { enqueue } from "../infra/queue";

import { getProductsByIds, decrementProductStock } from "./product.service";

import { createOrder, findOrderByKey } from "./order.service";

export interface CheckoutResult {
  order: Order;
  replayed: boolean;
}

/**
 * Fluxo do checkout:
 *
 * 1. Verifica idempotência.
 * 2. Inicia uma transação.
 * 3. Valida os produtos.
 * 4. Reserva o estoque.
 * 5. Cria o pedido.
 * 6. Enfileira para processamento assíncrono.
 */
export function createCheckout(
  items: CheckoutItem[],
  idempotencyKey: string,
): CheckoutResult {
  // Replay
  const existing = findOrderByKey(idempotencyKey);

  if (existing) {
    return {
      order: existing,
      replayed: true,
    };
  }

  let order: Order;

  try {
    order = transaction(() => {
      const products = getProductsByIds(items.map((item) => item.productId));

      const missing = items.filter((item) => !products.has(item.productId));

      if (missing.length > 0) {
        throw new AppError(
          400,
          "VALIDATION_ERROR",
          "Dados inválidos na requisição.",
          missing.map((item) => ({
            field: "items.productId",
            issue: `Produto '${item.productId}' não encontrado.`,
          })),
        );
      }

      // Reserva estoque
      for (const item of items) {
        const product = products.get(item.productId)!;

        decrementProductStock(product, item.quantity);
      }

      const orderItems: OrderItem[] = items.map((item) => {
        const product = products.get(item.productId)!;

        return {
          productId: product.id,
          name: product.name,
          quantity: item.quantity,
          priceCents: product.priceCents,
        };
      });

      const totalCents = orderItems.reduce(
        (sum, item) => sum + item.priceCents * item.quantity,
        0,
      );

      return createOrder(orderItems, totalCents, idempotencyKey);
    });
  } catch (err) {
    /**
     * Caso duas requisições concorrentes utilizem a mesma
     * idempotency key, a segunda perde no UNIQUE e
     * simplesmente devolvemos o pedido vencedor.
     */
    if (isUniqueConstraintError(err)) {
      const winner = findOrderByKey(idempotencyKey);

      if (winner) {
        return {
          order: winner,
          replayed: true,
        };
      }
    }

    throw err;
  }

  enqueue(order.id);

  return {
    order,
    replayed: false,
  };
}
