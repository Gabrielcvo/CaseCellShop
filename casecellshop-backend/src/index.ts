import { config } from "./config";
import { createApp } from "./app";
import { listPendingOrderIds } from "./services/order.service";
import { enqueue, startWorker } from "./infra/queue";
import { migrate } from "./infra/migration";
import { seed } from "./infra/seed";
import { logger } from "./infra/logger";

migrate();
seed();

// Reconciliação de boot: a fila é em memória e morre com o processo.
// Pedidos que ficaram PENDING num restart são re-enfileirados aqui —
// o guard de status no worker garante que reprocessar é seguro.
const pending = listPendingOrderIds();
for (const orderId of pending) enqueue(orderId);
if (pending.length > 0) {
  logger.warn(
    { count: pending.length },
    "pedidos PENDING re-enfileirados na inicialização",
  );
}

startWorker();

const app = createApp();
app.listen(config.port, () => {
  logger.info({ port: config.port }, "CaseCellShop backend no ar");
});
