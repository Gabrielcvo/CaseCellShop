import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { queryKeys } from "./data/config/queryKeys";
import { useCheckout, useOrderPolling } from "./data";
import { BuyPanel, OrderStatus, ProductList } from "./features";
import { ApiError, type Product } from "./models";
import styles from "./App.module.css";

export default function App() {
  const queryClient = useQueryClient();
  const [selected, setSelected] = useState<Product | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [orderId, setOrderId] = useState<string | null>(null);

  const checkout = useCheckout();
  const orderQuery = useOrderPolling(orderId);
  const orderStatus = orderQuery.data?.status;
  // "Processando" desde o instante em que existe um pedido em voo até estado
  // terminal — cobre inclusive a janela entre o 202 e o primeiro polling.
  const processing =
    orderId !== null && orderStatus !== "CONFIRMED" && orderStatus !== "FAILED";

  // Coerência de estado: qualquer evento que possa ter mudado estoque no
  // servidor re-busca produtos (409, FAILED devolve estoque, CONFIRMED consome).
  useEffect(() => {
    if (orderStatus === "CONFIRMED" || orderStatus === "FAILED") {
      queryClient.invalidateQueries({ queryKey: queryKeys.products });
    }
  }, [orderStatus, queryClient]);

  useEffect(() => {
    if (
      checkout.error instanceof ApiError &&
      checkout.error.code === "INSUFFICIENT_STOCK"
    ) {
      queryClient.invalidateQueries({ queryKey: queryKeys.products });
    }
  }, [checkout.error, queryClient]);

  function selectProduct(p: Product) {
    setSelected(p);
    setQuantity(1);
    setOrderId(null);
    checkout.newIntent();
  }

  function changeQuantity(q: number) {
    setQuantity(q);
    checkout.newIntent();
  }

  function buy() {
    if (!selected) return;
    if (orderId) {
      checkout.newIntent();
      setOrderId(null);
    }
    checkout.submit([{ productId: selected.id, quantity }], {
      onSuccess: (data) => setOrderId(data.orderId),
    });
  }

  function buyAvailable(available: number) {
    if (!selected) return;
    setQuantity(available);
    checkout.newIntent();
    checkout.submit([{ productId: selected.id, quantity: available }], {
      onSuccess: (data) => setOrderId(data.orderId),
    });
  }

  function retryAfterFailure() {
    if (!selected) return;
    setOrderId(null);
    checkout.newIntent();
    checkout.submit([{ productId: selected.id, quantity }], {
      onSuccess: (data) => setOrderId(data.orderId),
    });
  }

  function closePanel() {
    if (checkout.isPending || processing) return;
    setSelected(null);
    setOrderId(null);
    setQuantity(1);
    checkout.newIntent();
  }

  function newPurchase() {
    setOrderId(null);
    setQuantity(1);
    checkout.newIntent();
  }

  return (
    <main className={styles.container}>
      <header className={styles.header}>
        <h1>CaseCellShop</h1>
        <p className="muted">
          Capinhas de celular · demo de checkout resiliente
        </p>
      </header>

      <div className={styles.layout}>
        <section aria-label="Catálogo">
          <ProductList
            selectedId={selected?.id ?? null}
            onSelect={selectProduct}
          />
        </section>

        <aside className={`${styles.sidebar} ${!selected ? styles.empty : ""}`}>
          {selected ? (
            <>
              <BuyPanel
                product={selected}
                onClose={closePanel}
                quantity={quantity}
                onQuantityChange={changeQuantity}
                onBuy={buy}
                onBuyAvailable={buyAvailable}
                submitting={checkout.isPending}
                processing={processing}
                error={
                  checkout.error instanceof ApiError ? checkout.error : null
                }
              />
              <OrderStatus
                order={orderQuery.data}
                onNewPurchase={newPurchase}
                onRetry={retryAfterFailure}
              />
            </>
          ) : (
            <div className={styles.placeholder}>
              Selecione um produto para comprar
            </div>
          )}
        </aside>
      </div>
    </main>
  );
}
