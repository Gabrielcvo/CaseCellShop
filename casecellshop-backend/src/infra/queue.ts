import { config } from "../config";
import { transaction } from "./db";
import { logger } from "./logger";
import { submitOrder } from "./erp-fake";
import {
  getOrderById,
  updateOrderStatus,
  setOrderAttempts,
} from "../services/order.service";
import { restoreStock } from "../repositories/product.repository";

interface Job {
  orderId: string;
  attempt: number;
  runAt: number;
}

/**
 * Fila em memória, deliberadamente simples (~60 linhas): demonstra o mecanismo
 * de fila + worker + retry com backoff sem dependência externa.
 * Limitação documentada: os jobs morrem com o processo. Mitigação: a
 * reconciliação no boot (src/index.ts) re-enfileira pedidos presos em PENDING.
 * Em produção: BullMQ/SQS com DLQ.
 */
const jobs: Job[] = [];
let timer: NodeJS.Timeout | null = null;
let processing = false; // worker sequencial: 1 job por vez

export function enqueue(orderId: string, attempt = 0, delayMs = 0): void {
  jobs.push({ orderId, attempt, runAt: Date.now() + delayMs });
}

export function startWorker(): void {
  if (timer) return;
  timer = setInterval(tick, config.worker.pollIntervalMs);
  logger.info(
    { pollIntervalMs: config.worker.pollIntervalMs },
    "worker iniciado",
  );
}

export function stopWorker(): void {
  if (timer) clearInterval(timer);
  timer = null;
}

async function tick(): Promise<void> {
  if (processing) return;
  const now = Date.now();
  const idx = jobs.findIndex((j) => j.runAt <= now);
  if (idx === -1) return;

  const job = jobs.splice(idx, 1)[0];
  processing = true;
  try {
    await processJob(job);
  } finally {
    processing = false;
  }
}

async function processJob(job: Job): Promise<void> {
  const order = getOrderById(job.orderId);
  // Guard de idempotência do próprio worker: job duplicado ou pedido já resolvido é ignorado.
  if (!order || order.status !== "PENDING") return;

  try {
    await submitOrder(order);
    updateOrderStatus(order.id, "CONFIRMED");
    logger.info(
      { orderId: order.id, attempt: job.attempt },
      "pedido confirmado no ERP",
    );
  } catch (err) {
    const nextAttempt = job.attempt + 1;
    setOrderAttempts(order.id, nextAttempt);

    if (nextAttempt < config.worker.maxAttempts) {
      const delay = config.worker.baseDelayMs * 2 ** job.attempt;
      logger.warn(
        {
          orderId: order.id,
          attempt: nextAttempt,
          retryInMs: delay,
          err: (err as Error).message,
        },
        "ERP falhou, reagendando com backoff",
      );
      enqueue(order.id, nextAttempt, delay);
    } else {
      // Falha definitiva: marcar FAILED e devolver estoque na MESMA transação.
      // Separadas, um crash entre as duas deixaria estoque preso (ou devolvido em dobro).
      transaction(() => {
        updateOrderStatus(order.id, "FAILED", "ERP_RETRIES_EXHAUSTED");
        restoreStock(order.items);
      });
      logger.error(
        { orderId: order.id, attempts: nextAttempt },
        "pedido falhou após esgotar tentativas; estoque devolvido",
      );
    }
  }
}
