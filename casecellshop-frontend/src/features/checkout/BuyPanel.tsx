import { Alert, Button, formatBRL } from "../../common";
import { ApiError, type Product } from "../../models";
import styles from "./BuyPanel.module.css";

interface Props {
  product: Product;
  onClose: () => void;
  quantity: number;
  onQuantityChange: (q: number) => void;
  onBuy: () => void;
  onBuyAvailable: (available: number) => void;
  submitting: boolean;
  processing: boolean;
  error: ApiError | null;
}

export function BuyPanel({
  product,
  onClose,
  quantity,
  onQuantityChange,
  onBuy,
  onBuyAvailable,
  submitting,
  processing,
  error,
}: Props) {
  const outOfStock = product.stock === 0;
  const disabled = submitting || processing || outOfStock;

  const stockError = error?.code === "INSUFFICIENT_STOCK" ? error : null;
  const validationError = error?.code === "VALIDATION_ERROR" ? error : null;
  const temporaryError =
    error && (error.code === "NETWORK_ERROR" || error.code === "INTERNAL_ERROR")
      ? error
      : null;
  const available = stockError?.details?.[0]?.available ?? 0;

  console.log(temporaryError);

  return (
    <section className={styles.panel} aria-label="Finalizar compra">
      <div className={styles.head}>
        <h2>{product.name}</h2>
        <button
          type="button"
          className={styles.close}
          aria-label="Fechar"
          onClick={onClose}
          disabled={submitting || processing}
        >
          ×
        </button>
      </div>
      <p className="muted">
        {formatBRL(product.priceCents)} · total{" "}
        {formatBRL(product.priceCents * quantity)}
      </p>

      <div className={styles.controls}>
        <label htmlFor="qty">Quantidade</label>
        <input
          id="qty"
          type="number"
          min={1}
          max={Math.max(product.stock, 1)}
          value={quantity}
          onChange={(e) => onQuantityChange(Number(e.target.value))}
          disabled={submitting || processing}
        />
        <Button onClick={onBuy} disabled={disabled}>
          {submitting ? "Enviando…" : "Comprar"}
        </Button>
      </div>

      {outOfStock && !error && (
        <Alert variant="warning">Este produto está esgotado.</Alert>
      )}

      {validationError && (
        <Alert variant="danger">
          {validationError.details?.length
            ? validationError.details.map((d, i) => (
                <div key={i}>{d.issue}</div>
              ))
            : validationError.message}
        </Alert>
      )}

      {stockError && (
        <Alert variant="warning">
          <div>{stockError.message}</div>
          {available > 0 && (
            <Button variant="ghost" onClick={() => onBuyAvailable(available)}>
              Comprar {available} {available === 1 ? "unidade" : "unidades"}
            </Button>
          )}
        </Alert>
      )}

      {temporaryError && (
        <Alert variant="danger">
          <div>{temporaryError.message}</div>
          {temporaryError.requestId && (
            <div className={styles.traceRef}>
              ref: {temporaryError.requestId}
            </div>
          )}
          <Button variant="ghost" onClick={onBuy}>
            Tentar novamente
          </Button>
        </Alert>
      )}
    </section>
  );
}
