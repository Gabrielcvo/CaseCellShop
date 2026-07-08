import { randomUUID } from "node:crypto";
import express from "express";
import { checkoutRouter } from "./api/routes/checkout.routes";
import { ordersRouter } from "./api/routes/orders.routes";
import { productsRouter } from "./api/routes/products.routes";
import { logger } from "./infra/logger";
import { errorHandler } from "./api/middleware/error-handler";

/** Fábrica do app (sem listen) para permitir testes com supertest. */
export function createApp() {
  const app = express();
  app.use(express.json());

  // Rastreabilidade por requisição: aceita X-Request-Id do cliente (ou gera um),
  // ecoa no header da resposta e carimba em todo log e envelope de erro.
  app.use((req, res, next) => {
    const requestId = req.header("x-request-id") ?? randomUUID();
    res.locals.requestId = requestId;
    res.setHeader("X-Request-Id", requestId);
    const start = Date.now();
    res.on("finish", () => {
      logger.info(
        {
          requestId,
          method: req.method,
          url: req.originalUrl,
          status: res.statusCode,
          ms: Date.now() - start,
        },
        "request",
      );
    });
    next();
  });

  app.get("/health", (_req, res) => {
    res.json({ status: "ok" });
  });

  app.use("/products", productsRouter);
  app.use("/checkout", checkoutRouter);
  app.use("/orders", ordersRouter);

  app.use(errorHandler);
  return app;
}
