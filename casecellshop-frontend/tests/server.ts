import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import type { Order, Product } from '../src/models';

export const products: Product[] = [
  { id: 'p1', name: 'Capinha Teste A', priceCents: 5000, stock: 3, imageUrl: null },
  { id: 'p2', name: 'Capinha Teste B', priceCents: 8000, stock: 0, imageUrl: null },
];

export function makeOrder(overrides: Partial<Order> = {}): Order {
  return {
    orderId: 'ord_test_1',
    status: 'PENDING',
    items: [{ productId: 'p1', name: 'Capinha Teste A', quantity: 2, priceCents: 5000 }],
    totalCents: 10000,
    attempts: 0,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    failureReason: null,
    ...overrides,
  };
}

export const defaultHandlers = [
  http.get('/products', ({ request }) => {
    const url = new URL(request.url);
    const page = Number(url.searchParams.get('page') ?? 1);
    return HttpResponse.json({
      items: page === 1 ? products : [],
      page,
      limit: 6,
      total: products.length,
      hasNext: false,
    });
  }),

  http.post('/checkout', () =>
    HttpResponse.json(
      { orderId: 'ord_test_1', status: 'PENDING', message: 'Pedido recebido e em processamento.' },
      { status: 202 },
    ),
  ),

  // padrão: 1ª consulta PENDING, depois CONFIRMED
  (() => {
    let calls = 0;
    return http.get('/orders/:id', () => {
      calls += 1;
      return HttpResponse.json(makeOrder({ status: calls > 1 ? 'CONFIRMED' : 'PENDING' }));
    });
  })(),
];

export const server = setupServer(...defaultHandlers);
