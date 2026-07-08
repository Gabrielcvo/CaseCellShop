import { config } from "../config";
import { ErpUnavailableError } from "../domain/errors";
import { Order } from "../types";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Simulador do ERP legado: lento e instável, de propósito.
 * Latência e taxa de falha são configuráveis via env — isso permite
 * testes determinísticos (rate 0 ou 1) e demonstrações ao vivo (rate 0.5).
 */
export async function submitOrder(_order: Order): Promise<void> {
  const { minLatencyMs, maxLatencyMs, failureRate } = config.erp;
  const latency =
    minLatencyMs + Math.random() * Math.max(0, maxLatencyMs - minLatencyMs);
  await sleep(latency);

  if (Math.random() < failureRate) {
    throw new ErpUnavailableError(
      "ERP indisponível: timeout ao gerar faturamento.",
    );
  }
}
