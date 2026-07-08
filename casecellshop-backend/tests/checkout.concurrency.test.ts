import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { beforeAll, describe, expect, test } from 'vitest';
import { createApp } from '../src/app';
import { getStock, seedProduct, setupDb } from './helpers';

const app = createApp();

beforeAll(() => setupDb());

describe('concorrência no estoque', () => {
  test('apenas 1 de 10 checkouts simultâneos vence a última unidade', async () => {
    seedProduct({ id: 'p_race', stock: 1 });

    // 10 clientes DISTINTOS (keys diferentes) disputando 1 unidade
    const responses = await Promise.all(
      Array.from({ length: 10 }, () =>
        request(app)
          .post('/checkout')
          .set('Idempotency-Key', randomUUID())
          .send({ items: [{ productId: 'p_race', quantity: 1 }] }),
      ),
    );

    const accepted = responses.filter((r) => r.status === 202);
    const rejected = responses.filter((r) => r.status === 409);

    expect(accepted).toHaveLength(1);
    expect(rejected).toHaveLength(9);
    expect(rejected[0].body.error.code).toBe('INSUFFICIENT_STOCK');
    expect(getStock('p_race')).toBe(0); // nunca negativo
  });

  test('quantidade maior que o estoque é rejeitada com available no detail', async () => {
    seedProduct({ id: 'p_partial', stock: 2 });

    const res = await request(app)
      .post('/checkout')
      .set('Idempotency-Key', randomUUID())
      .send({ items: [{ productId: 'p_partial', quantity: 5 }] });

    expect(res.status).toBe(409);
    expect(res.body.error.details[0]).toMatchObject({ requested: 5, available: 2 });
    expect(getStock('p_partial')).toBe(2); // intocado
  });
});
