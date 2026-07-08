import 'dotenv/config';

function num(name: string, fallback: number): number {
  const raw = process.env[name];
  const n = raw === undefined ? fallback : Number(raw);
  return Number.isFinite(n) ? n : fallback;
}

/**
 * Configuração lida de forma "lazy" (getters) para que testes possam
 * ajustar process.env em tempo de execução (ex.: ERP_FAILURE_RATE).
 */
export const config = {
  get port() { return num('PORT', 3001); },
  get dbFile() { return process.env.DB_FILE ?? 'data.sqlite'; },
  get seedCount() { return Math.min(num('SEED_COUNT', 8), 5000); },
  erp: {
    get failureRate() { return num('ERP_FAILURE_RATE', 0.3); },
    get minLatencyMs() { return num('ERP_MIN_LATENCY_MS', 500); },
    get maxLatencyMs() { return num('ERP_MAX_LATENCY_MS', 4000); },
  },
  worker: {
    get pollIntervalMs() { return num('WORKER_POLL_INTERVAL_MS', 250); },
    get maxAttempts() { return num('WORKER_MAX_ATTEMPTS', 3); },
    get baseDelayMs() { return num('WORKER_BASE_DELAY_MS', 1000); },
  },
};
