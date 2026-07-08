// Executado antes de cada arquivo de teste (vitest setupFiles).
// Banco em memória + ERP/worker rápidos para testes determinísticos.
process.env.NODE_ENV = 'test';
process.env.DB_FILE = ':memory:';
process.env.ERP_MIN_LATENCY_MS = '5';
process.env.ERP_MAX_LATENCY_MS = '15';
process.env.WORKER_POLL_INTERVAL_MS = '10';
process.env.WORKER_BASE_DELAY_MS = '20';
process.env.WORKER_MAX_ATTEMPTS = '3';
