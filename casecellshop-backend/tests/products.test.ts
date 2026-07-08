import request from 'supertest';
import { beforeAll, describe, expect, test } from 'vitest';
import { createApp } from '../src/app';
import { seedProduct, setupDb } from './helpers';

const app = createApp();

beforeAll(() => {
  setupDb();
  for (let i = 1; i <= 25; i++) {
    seedProduct({ id: `p_${String(i).padStart(2, '0')}`, stock: i });
  }
});

describe('GET /products', () => {
  test('paginação: página 1 com limite 10 indica hasNext', async () => {
    const res = await request(app).get('/products?page=1&limit=10');
    expect(res.status).toBe(200);
    expect(res.body.items).toHaveLength(10);
    expect(res.body.total).toBe(25);
    expect(res.body.hasNext).toBe(true);
  });

  test('última página não indica hasNext', async () => {
    const res = await request(app).get('/products?page=3&limit=10');
    expect(res.body.items).toHaveLength(5);
    expect(res.body.hasNext).toBe(false);
  });

  test('parâmetros inválidos → 400', async () => {
    const res = await request(app).get('/products?page=0&limit=-5');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});
