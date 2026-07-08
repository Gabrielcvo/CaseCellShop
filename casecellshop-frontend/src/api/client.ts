import { ApiError } from '../models';
import type { CheckoutAccepted, Order, ProductsPage } from '../models';

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  // Rastreabilidade: cada chamada nasce com um requestId, enviado ao backend,
  // que o carimba em todos os logs e o ecoa de volta. Um erro na tela pode ser
  // rastreado até a linha de log exata pelo mesmo id.
  const requestId = crypto.randomUUID();

  let res: Response;
  try {
    res = await fetch(path, {
      ...init,
      headers: { ...init?.headers, 'X-Request-Id': requestId },
    });
  } catch (cause) {
    // fetch só rejeita por falha de rede — o servidor (ou o proxy) nem respondeu.
    console.error('[api] falha de rede', { path, requestId, cause });
    throw new ApiError(
      0,
      'NETWORK_ERROR',
      'Não foi possível conectar ao servidor. Verifique se o backend está no ar.',
      undefined,
      requestId,
    );
  }

  if (!res.ok) {
    let code: ApiError['code'] = 'INTERNAL_ERROR';
    // Corpo não-JSON (ex.: proxy respondendo 500 porque o backend caiu):
    // preserva o status para diagnóstico em vez de uma mensagem genérica.
    let message = `Falha na comunicação com o servidor (HTTP ${res.status}).`;
    let details;
    try {
      const body = await res.json();
      code = body?.error?.code ?? code;
      message = body?.error?.message ?? message;
      details = body?.error?.details;
    } catch {
      /* mantém a mensagem diagnóstica acima */
    }
    const rid = res.headers.get('x-request-id') ?? requestId;
    console.error('[api] erro', { path, status: res.status, code, requestId: rid });
    throw new ApiError(res.status, code, message, details, rid);
  }

  return res.json() as Promise<T>;
}

export function getProducts(page: number, limit = 12): Promise<ProductsPage> {
  return api<ProductsPage>(`/products?page=${page}&limit=${limit}`);
}

export function getOrder(orderId: string): Promise<Order> {
  return api<Order>(`/orders/${orderId}`);
}

export function postCheckout(
  items: { productId: string; quantity: number }[],
  idempotencyKey: string,
): Promise<CheckoutAccepted | Order> {
  return api<CheckoutAccepted | Order>('/checkout', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': idempotencyKey },
    body: JSON.stringify({ items }),
  });
}
