export type OrderStatus = 'PENDING' | 'CONFIRMED' | 'FAILED';

export interface OrderItem {
  productId: string;
  name: string;
  quantity: number;
  priceCents: number;
}

export interface Order {
  orderId: string;
  status: OrderStatus;
  items: OrderItem[];
  totalCents: number;
  attempts: number;
  createdAt: string;
  updatedAt: string;
  failureReason: string | null;
}

/** Resposta 202 do POST /checkout. O replay (200) devolve o Order completo. */
export interface CheckoutAccepted {
  orderId: string;
  status: OrderStatus;
  message: string;
}
