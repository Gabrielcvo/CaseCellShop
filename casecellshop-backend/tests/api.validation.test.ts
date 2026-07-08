import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { beforeAll, describe, expect, test } from 'vitest';
import { createApp } from '../src/app';
import { seedProduct, setupDb } from './helpers';

const app = createApp();

beforeAll(() => {
  setupDb();
  seedProduct({ id: 'p_val', stock: 10 });
});

describe('validação e contrato de erros', () => {
  test('quantidade inválida → 400 VALIDATION_ERROR com details por campo', async () => {
    const res = await request(app)
      .post('/checkout')
      .set('Idempotency-Key', randomUUID())
      .send({ items: [{ productId: 'p_val', quantity: 0 }] });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details[0].field).toBe('items.0.quantity');
  });

  test('Idempotency-Key ausente → 400 apontando o header', async () => {
    const res = await request(app)
      .post('/checkout')
      .send({ items: [{ productId: 'p_val', quantity: 1 }] });

    expect(res.status).toBe(400);
    expect(res.body.error.details[0].field).toBe('Idempotency-Key');
  });

  test('produto inexistente → 400 com produto identificado', async () => {
    const res = await request(app)
      .post('/checkout')
      .set('Idempotency-Key', randomUUID())
      .send({ items: [{ productId: 'p_nope', quantity: 1 }] });

    expect(res.status).toBe(400);
    expect(res.body.error.details[0].issue).toContain('p_nope');
  });

  test('JSON malformado → 400 amigável', async () => {
    const res = await request(app)
      .post('/checkout')
      .set('Idempotency-Key', randomUUID())
      .set('Content-Type', 'application/json')
      .send('{invalido');

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  test('pedido inexistente → 404 ORDER_NOT_FOUND', async () => {
    const res = await request(app).get('/orders/ord_nao_existe');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('ORDER_NOT_FOUND');
  });
});

describe('rastreabilidade', () => {
  test('erros ecoam o X-Request-Id no header e no envelope', async () => {
    const res = await request(app)
      .get('/orders/ord_nao_existe')
      .set('X-Request-Id', 'req-teste-123');

    expect(res.status).toBe(404);
    expect(res.headers['x-request-id']).toBe('req-teste-123');
    expect(res.body.error.requestId).toBe('req-teste-123');
  });

  test('sem header do cliente, o servidor gera um requestId', async () => {
    const res = await request(app).get('/orders/ord_nao_existe');
    expect(res.headers['x-request-id']).toBeTruthy();
    expect(res.body.error.requestId).toBe(res.headers['x-request-id']);
  });
});
