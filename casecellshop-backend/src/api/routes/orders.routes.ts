import { Router } from "express";
import { OrderNotFoundError } from "../../domain/errors";
import { getOrderById } from "../../services/order.service";
import type { Order } from "../../types";

export function orderToResponse(order: Order) {
  return {
    orderId: order.id,
    status: order.status,
    items: order.items,
    totalCents: order.totalCents,
    attempts: order.attempts,
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
    failureReason: order.failureReason,
  };
}

export const ordersRouter = Router();

ordersRouter.get("/:id", (req, res, next) => {
  try {
    const order = getOrderById(req.params.id);
    if (!order) throw new OrderNotFoundError(req.params.id);
    res.json(orderToResponse(order));
  } catch (err) {
    next(err);
  }
});
