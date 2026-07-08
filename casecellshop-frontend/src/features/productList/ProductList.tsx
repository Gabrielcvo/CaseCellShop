import { Button, formatBRL } from '../../common';
import { useProducts } from '../../data';
import { ApiError, type Product } from '../../models';
import styles from './ProductList.module.css';

/** Cor de fundo determinística por produto (variedade visual sem imagens reais). */
const THUMB_TONES = ['#e8f0ec', '#eee9f2', '#f2ede4', '#e6eef4', '#f4e9e6'];
function thumbTone(id: string): string {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return THUMB_TONES[h % THUMB_TONES.length];
}

interface Props {
  selectedId: string | null;
  onSelect: (product: Product) => void;
}

export function ProductList({ selectedId, onSelect }: Props) {
  const { data, isLoading, isError, error, refetch, fetchNextPage, hasNextPage, isFetchingNextPage } =
    useProducts();

  if (isLoading) return <p className="muted">Carregando produtos…</p>;

  if (isError) {
    const apiError = error instanceof ApiError ? error : null;
    return (
      <div role="alert" className="muted">
        <div>Não foi possível carregar os produtos.</div>
        {apiError && <div>{apiError.message}</div>}
        {apiError?.requestId && <div>ref: {apiError.requestId}</div>}
        <Button variant="ghost" onClick={() => refetch()}>
          Tentar de novo
        </Button>
      </div>
    );
  }

  const products = data?.pages.flatMap((p) => p.items) ?? [];
  const total = data?.pages[0]?.total ?? 0;

  return (
    <div>
      <ul className={styles.grid}>
        {products.map((p) => (
          <li key={p.id} className={styles.cell}>
            <button
              type="button"
              className={`${styles.card} ${selectedId === p.id ? styles.selected : ''}`}
              onClick={() => onSelect(p)}
              aria-pressed={selectedId === p.id}
            >
              <span className={styles.thumb} style={{ background: thumbTone(p.id) }} aria-hidden="true">
                📱
              </span>
              <span className={styles.name}>{p.name}</span>
              <span className={styles.price}>{formatBRL(p.priceCents)}</span>
              {p.stock > 0 ? (
                <span className={styles.stock}>{p.stock} em estoque</span>
              ) : (
                <span className={`${styles.stock} ${styles.out}`}>esgotado</span>
              )}
            </button>
          </li>
        ))}
      </ul>
      <div className={styles.footer}>
        <span className="muted">
          Mostrando {products.length} de {total} produtos
        </span>
        {hasNextPage && (
          <Button variant="ghost" onClick={() => fetchNextPage()} disabled={isFetchingNextPage}>
            {isFetchingNextPage ? 'Carregando…' : 'Carregar mais'}
          </Button>
        )}
      </div>
    </div>
  );
}
