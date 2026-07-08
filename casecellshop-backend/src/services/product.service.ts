import * as repository from "../repositories/product.repository";
import type { Product } from "../types";
import type { ProductRow } from "../repositories/product.repository";
import { InsufficientStockError } from "../domain/errors";

function toProduct(row: ProductRow): Product {
  return {
    id: row.id,
    name: row.name,
    priceCents: row.price_cents,
    stock: row.stock,
    imageUrl: row.image_url,
  };
}

export function listProducts(page: number, limit: number) {
  const total = repository.countProducts();
  const rows = repository.findProducts(page, limit);

  return {
    items: rows.map(toProduct),
    page,
    limit,
    total,
    hasNext: page * limit < total,
  };
}

export function getProductsByIds(ids: string[]): Map<string, Product> {
  const rows = repository.findProductsByIds(ids);

  return new Map(rows.map((row) => [row.id, toProduct(row)]));
}

export function getStock(productId: string): number {
  return repository.findStock(productId);
}

/**
 * Reserva estoque de forma atômica.
 * Lança InsufficientStockError caso o estoque seja insuficiente.
 */
export function decrementProductStock(
  product: Product,
  quantity: number,
): void {
  const changes = repository.decrementStock(product.id, quantity);

  if (changes === 0) {
    throw new InsufficientStockError(
      product.name,
      product.id,
      quantity,
      repository.findStock(product.id),
    );
  }
}
