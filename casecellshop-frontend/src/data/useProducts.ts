import { useInfiniteQuery } from '@tanstack/react-query';
import { getProducts } from '../api/client';
import { queryKeys } from './config/queryKeys';

/**
 * Catálogo paginado. O cache (staleTime alto, sem refetch por foco/reconexão)
 * vem dos defaults do QueryClient. Motivo: com useInfiniteQuery, um refetch
 * automático refaz TODAS as páginas carregadas (page 1,2,3...). O frescor de
 * estoque vem de invalidação explícita (ver useCheckoutFlow), que ignora o
 * staleTime e força o refetch quando importa.
 */
export function useProducts() {
  return useInfiniteQuery({
    queryKey: queryKeys.products,
    queryFn: ({ pageParam }) => getProducts(pageParam),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.hasNext ? last.page + 1 : undefined),
  });
}
