import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { createApp } from "../src/app";
import { getStock, seedProduct, setupDb, waitForFinalStatus } from "./helpers";
import { startWorker, stopWorker } from "../src/infra/queue";

const app = createApp();

beforeAll(() => {
  setupDb();
  startWorker();
});

afterAll(() => stopWorker());

describe("fluxo assíncrono com o ERP simulado", () => {
  test("ERP estável: pedido termina CONFIRMED e estoque permanece debitado", async () => {
    process.env.ERP_FAILURE_RATE = "0";
    seedProduct({ id: "p_ok", stock: 4 });

    const res = await request(app)
      .post("/checkout")
      .set("Idempotency-Key", randomUUID())
      .send({ items: [{ productId: "p_ok", quantity: 1 }] });

    expect(res.status).toBe(202);
    expect(res.body.status).toBe("PENDING");

    const finalStatus = await waitForFinalStatus(res.body.orderId);
    expect(finalStatus).toBe("CONFIRMED");
    expect(getStock("p_ok")).toBe(3);

    // endpoint de status reflete o estado final
    const statusRes = await request(app).get(`/orders/${res.body.orderId}`);
    expect(statusRes.status).toBe(200);
    expect(statusRes.body.status).toBe("CONFIRMED");
  });

  test("ERP sempre falhando: retries esgotam, pedido FAILED e estoque devolvido", async () => {
    process.env.ERP_FAILURE_RATE = "1";
    seedProduct({ id: "p_fail", stock: 4 });

    const res = await request(app)
      .post("/checkout")
      .set("Idempotency-Key", randomUUID())
      .send({ items: [{ productId: "p_fail", quantity: 2 }] });

    expect(res.status).toBe(202);
    expect(getStock("p_fail")).toBe(2); // reservado imediatamente

    const finalStatus = await waitForFinalStatus(res.body.orderId);
    expect(finalStatus).toBe("FAILED");
    expect(getStock("p_fail")).toBe(4); // devolvido após falha definitiva

    const statusRes = await request(app).get(`/orders/${res.body.orderId}`);
    expect(statusRes.body.failureReason).toBe("ERP_RETRIES_EXHAUSTED");
    expect(statusRes.body.attempts).toBe(3);
  });
});
