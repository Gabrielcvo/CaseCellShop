import { randomUUID } from "node:crypto";
import request from "supertest";
import { beforeAll, describe, expect, test } from "vitest";
import { createApp } from "../src/app";
import { countOrders } from "../src/services/order.service";
import { getStock, seedProduct, setupDb } from "./helpers";

const app = createApp();

beforeAll(() => setupDb());

describe("idempotência do checkout", () => {
  test("10 requisições simultâneas com a MESMA key criam exatamente 1 pedido", async () => {
    seedProduct({ id: "p_idem", stock: 5 });
    const key = randomUUID();

    const responses = await Promise.all(
      Array.from({ length: 10 }, () =>
        request(app)
          .post("/checkout")
          .set("Idempotency-Key", key)
          .send({ items: [{ productId: "p_idem", quantity: 1 }] }),
      ),
    );

    const created = responses.filter((r) => r.status === 202);
    const replayed = responses.filter((r) => r.status === 200);

    expect(created).toHaveLength(1);
    expect(replayed).toHaveLength(9);
    expect(countOrders()).toBe(1);
    expect(getStock("p_idem")).toBe(4); // decrementou UMA vez

    // todos os replays apontam para o mesmo pedido
    const orderId = created[0].body.orderId;
    for (const r of replayed) expect(r.body.orderId).toBe(orderId);
  });

  test("replay sequencial retorna o mesmo pedido sem novo débito", async () => {
    seedProduct({ id: "p_idem2", stock: 3 });
    const key = randomUUID();
    const payload = { items: [{ productId: "p_idem2", quantity: 2 }] };

    const first = await request(app)
      .post("/checkout")
      .set("Idempotency-Key", key)
      .send(payload);
    const second = await request(app)
      .post("/checkout")
      .set("Idempotency-Key", key)
      .send(payload);

    expect(first.status).toBe(202);
    expect(second.status).toBe(200);
    expect(second.body.orderId).toBe(first.body.orderId);
    expect(getStock("p_idem2")).toBe(1);
  });
});
