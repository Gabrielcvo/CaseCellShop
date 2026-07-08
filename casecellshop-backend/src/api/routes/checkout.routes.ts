import { Router } from "express";
import { AppError } from "../../domain/errors";
import {
  CheckoutRequestSchema,
  IdempotencyKeySchema,
} from "../middleware/schemas";
import { createCheckout } from "../../services/checkout.service";
import { orderToResponse } from "./orders.routes";
import { logger } from "../../infra/logger";

export const checkoutRouter = Router();

checkoutRouter.post("/", (req, res, next) => {
  try {
    const keyParse = IdempotencyKeySchema.safeParse(
      req.header("Idempotency-Key"),
    );
    if (!keyParse.success) {
      throw new AppError(
        400,
        "VALIDATION_ERROR",
        "Dados inválidos na requisição.",
        [
          {
            field: "Idempotency-Key",
            issue: keyParse.error.issues[0]?.message ?? "Header inválido.",
          },
        ],
      );
    }

    const body = CheckoutRequestSchema.parse(req.body);
    const { order, replayed } = createCheckout(body.items, keyParse.data);
    // Correlação requisição ↔ pedido: daqui em diante o orderId rastreia o
    // ciclo de vida nos logs do worker; o requestId rastreia esta requisição.
    logger.info(
      { requestId: res.locals.requestId, orderId: order.id, replayed },
      "checkout processado",
    );

    if (replayed) {
      // Replay idempotente: nada foi criado; retorna o pedido existente no estado atual.
      res.status(200).json(orderToResponse(order));
      return;
    }

    // 202: pedido ACEITO para processamento assíncrono — o cliente nunca espera o ERP.
    res.status(202).json({
      orderId: order.id,
      status: order.status,
      message: "Pedido recebido e em processamento.",
    });
  } catch (err) {
    next(err);
  }
});
