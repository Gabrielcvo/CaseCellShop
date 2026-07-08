import { useEffect, useState } from 'react';
import { Button, formatBRL } from '../../common';
import type { Order } from '../../models';
import styles from './OrderStatus.module.css';

const STALL_AFTER_MS = 60_000;

interface Props {
  order: Order | undefined;
  onNewPurchase: () => void;
  onRetry: () => void;
}

export function OrderStatus({ order, onNewPurchase, onRetry }: Props) {
  const [stalled, setStalled] = useState(false);
  const status = order?.status;

  useEffect(() => {
    setStalled(false);
    if (status !== 'PENDING') return;
    const started = Date.now();
    const t = setInterval(() => setStalled(Date.now() - started > STALL_AFTER_MS), 5000);
    return () => clearInterval(t);
  }, [order?.orderId, status]);

  if (!order) return null;

  const stateClass =
    order.status === 'PENDING' ? styles.pending : order.status === 'CONFIRMED' ? styles.confirmed : styles.failed;

  return (
    <section className={`${styles.order} ${stateClass}`} aria-live="polite">
      {order.status === 'PENDING' && (
        <>
          <p>
            <span className={styles.spinner} aria-hidden="true" /> Pedido recebido e em processamento…
          </p>
          {stalled && (
            <p className="muted">Está demorando mais que o normal, mas seu pedido continua na fila.</p>
          )}
        </>
      )}

      {order.status === 'CONFIRMED' && (
        <>
          <p className={styles.title}>Pedido confirmado</p>
          <p className="muted">
            {order.items.map((i) => `${i.quantity}× ${i.name}`).join(', ')} · {formatBRL(order.totalCents)}
          </p>
          <Button variant="ghost" onClick={onNewPurchase}>
            Fazer nova compra
          </Button>
        </>
      )}

      {order.status === 'FAILED' && (
        <>
          <p className={styles.title}>Não foi possível processar seu pedido</p>
          <p className="muted">
            Nosso sistema de faturamento ficou indisponível. Nada foi cobrado e o estoque foi liberado.
          </p>
          <Button onClick={onRetry}>Tentar novamente</Button>
        </>
      )}
    </section>
  );
}
