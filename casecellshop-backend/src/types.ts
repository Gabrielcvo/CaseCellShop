export type OrderStatus = 'PENDING' | 'CONFIRMED' | 'FAILED';

export interface Product {
  id: string;
  name: string;
  priceCents: number;
  stock: number;
  imageUrl: string | null;
}

export interface CheckoutItem {
  productId: string;
  quantity: number;
}

/** Snapshot do item no momento da compra (nome e preço congelados). */
export interface OrderItem {
  productId: string;
  name: string;
  quantity: number;
  priceCents: number;
}

export interface Order {
  id: string;
  idempotencyKey: string;
  status: OrderStatus;
  items: OrderItem[];
  totalCents: number;
  failureReason: string | null;
  attempts: number;
  createdAt: string;
  updatedAt: string;
}
