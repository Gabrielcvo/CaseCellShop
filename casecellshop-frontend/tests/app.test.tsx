import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, test } from 'vitest';
import App from '../src/App';
import { makeOrder, server } from './server';

function renderApp() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <App />
    </QueryClientProvider>,
  );
}

async function selectFirstProduct(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByText('Capinha Teste A'));
}

describe('fluxo de checkout', () => {
  test('sucesso: botão trava, mostra processando e termina confirmado', async () => {
    const user = userEvent.setup();
    renderApp();
    await selectFirstProduct(user);

    const buyBtn = screen.getByRole('button', { name: 'Comprar' });
    await user.click(buyBtn);

    // enquanto PENDING o botão permanece desabilitado
    await screen.findByText(/em processamento/i);
    expect(screen.getByRole('button', { name: /Comprar/ })).toBeDisabled();

    await screen.findByText('Pedido confirmado');
    expect(screen.getByRole('button', { name: 'Fazer nova compra' })).toBeInTheDocument();
  });

  test('duplo clique dispara apenas uma requisição de checkout', async () => {
    let postCalls = 0;
    server.use(
      http.post('/checkout', () => {
        postCalls += 1;
        return HttpResponse.json(
          { orderId: 'ord_dbl', status: 'PENDING', message: 'ok' },
          { status: 202 },
        );
      }),
      http.get('/orders/:id', () => HttpResponse.json(makeOrder({ orderId: 'ord_dbl', status: 'CONFIRMED' }))),
    );

    const user = userEvent.setup();
    renderApp();
    await selectFirstProduct(user);

    await user.dblClick(screen.getByRole('button', { name: 'Comprar' }));

    await screen.findByText('Pedido confirmado');
    expect(postCalls).toBe(1);
  });

  test('409: mensagem com quantidade disponível, estoque re-buscado e formulário intacto', async () => {
    let productsCalls = 0;
    server.use(
      http.get('/products', () => {
        productsCalls += 1;
        return HttpResponse.json({
          items: [{ id: 'p1', name: 'Capinha Teste A', priceCents: 5000, stock: productsCalls > 1 ? 1 : 3, imageUrl: null }],
          page: 1, limit: 6, total: 1, hasNext: false,
        });
      }),
      http.post('/checkout', () =>
        HttpResponse.json(
          { error: { code: 'INSUFFICIENT_STOCK', message: "Estoque insuficiente para 'Capinha Teste A'.", details: [{ productId: 'p1', requested: 3, available: 1 }] } },
          { status: 409 },
        ),
      ),
    );

    const user = userEvent.setup();
    renderApp();
    await selectFirstProduct(user);

    const qty = screen.getByLabelText('Quantidade');
    await user.clear(qty);
    await user.type(qty, '3');
    await user.click(screen.getByRole('button', { name: 'Comprar' }));

    await screen.findByText(/Estoque insuficiente/);
    expect(screen.getByRole('button', { name: 'Comprar 1 unidade' })).toBeInTheDocument();
    expect(qty).toHaveValue(3); // formulário não foi limpo
    await waitFor(() => expect(productsCalls).toBeGreaterThan(1)); // estoque re-buscado
    await screen.findByText('1 em estoque'); // UI reflete o estoque real
  });

  test('400: mensagem inline do campo e formulário intacto', async () => {
    server.use(
      http.post('/checkout', () =>
        HttpResponse.json(
          { error: { code: 'VALIDATION_ERROR', message: 'Dados inválidos na requisição.', details: [{ field: 'items.0.quantity', issue: 'Deve ser um inteiro maior que zero.' }] } },
          { status: 400 },
        ),
      ),
    );

    const user = userEvent.setup();
    renderApp();
    await selectFirstProduct(user);
    await user.click(screen.getByRole('button', { name: 'Comprar' }));

    await screen.findByText('Deve ser um inteiro maior que zero.');
    expect(screen.getByLabelText('Quantidade')).toHaveValue(1);
    expect(screen.getByRole('button', { name: 'Comprar' })).toBeEnabled();
  });

  test('FAILED via polling: mensagem clara e nova tentativa gera Idempotency-Key diferente', async () => {
    const keys: string[] = [];
    let orderCalls = 0;
    server.use(
      http.post('/checkout', ({ request }) => {
        keys.push(request.headers.get('Idempotency-Key') ?? '');
        return HttpResponse.json(
          { orderId: `ord_f_${keys.length}`, status: 'PENDING', message: 'ok' },
          { status: 202 },
        );
      }),
      http.get('/orders/:id', ({ params }) => {
        orderCalls += 1;
        if (params.id === 'ord_f_1') {
          return HttpResponse.json(
            makeOrder({ orderId: 'ord_f_1', status: orderCalls > 1 ? 'FAILED' : 'PENDING', failureReason: orderCalls > 1 ? 'ERP_RETRIES_EXHAUSTED' : null }),
          );
        }
        return HttpResponse.json(makeOrder({ orderId: String(params.id), status: 'CONFIRMED' }));
      }),
    );

    const user = userEvent.setup();
    renderApp();
    await selectFirstProduct(user);
    await user.click(screen.getByRole('button', { name: 'Comprar' }));

    await screen.findByText('Não foi possível processar seu pedido');
    await user.click(screen.getByRole('button', { name: 'Tentar novamente' }));

    await screen.findByText('Pedido confirmado');
    expect(keys).toHaveLength(2);
    expect(keys[1]).not.toBe(keys[0]); // FAILED é terminal → nova intenção → nova key
    expect(keys.every((k) => k.length > 0)).toBe(true);
  });
});

describe('regressão: key consumida por pedido terminal', () => {
  test('comprar novamente após CONFIRMED gera nova key e novo pedido (não replay)', async () => {
    const keys: string[] = [];
    server.use(
      http.post('/checkout', ({ request }) => {
        keys.push(request.headers.get('Idempotency-Key') ?? '');
        return HttpResponse.json(
          { orderId: `ord_r_${keys.length}`, status: 'PENDING', message: 'ok' },
          { status: 202 },
        );
      }),
      http.get('/orders/:id', ({ params }) =>
        HttpResponse.json(makeOrder({ orderId: String(params.id), status: 'CONFIRMED' })),
      ),
    );

    const user = userEvent.setup();
    renderApp();
    await selectFirstProduct(user);

    await user.click(screen.getByRole('button', { name: 'Comprar' }));
    await screen.findByText('Pedido confirmado');

    // sem passar por "Fazer nova compra": clica direto em Comprar
    await user.click(screen.getByRole('button', { name: 'Comprar' }));
    await screen.findByText('Pedido confirmado');

    expect(keys).toHaveLength(2);
    expect(keys[1]).not.toBe(keys[0]); // key rotacionada: compra nova, não replay
  });
});

describe('sidebar de checkout', () => {
  test('fechar o painel volta ao placeholder e limpa a seleção', async () => {
    const user = userEvent.setup();
    renderApp();
    await selectFirstProduct(user);

    expect(screen.getByRole('button', { name: 'Comprar' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Fechar' }));

    expect(screen.queryByRole('button', { name: 'Comprar' })).not.toBeInTheDocument();
    expect(screen.getByText('Selecione um produto para comprar')).toBeInTheDocument();
  });

  test('fechar fica desabilitado enquanto o pedido está em processamento', async () => {
    server.use(
      http.get('/orders/:id', () => HttpResponse.json(makeOrder({ status: 'PENDING' }))),
    );

    const user = userEvent.setup();
    renderApp();
    await selectFirstProduct(user);
    await user.click(screen.getByRole('button', { name: 'Comprar' }));

    await screen.findByText(/em processamento/i);
    expect(screen.getByRole('button', { name: 'Fechar' })).toBeDisabled();
  });
});
