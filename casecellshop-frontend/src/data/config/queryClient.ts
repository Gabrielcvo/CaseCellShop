import { QueryClient } from '@tanstack/react-query';

/**
 * Configuração central de cache. `staleTime` alto + refetch por foco/reconexão
 * desligados evitam que o useInfiniteQuery refaça todas as páginas carregadas
 * (page 1,2,3...) a cada alt-tab. O frescor de estoque vem de invalidação
 * explícita após 409/CONFIRMED/FAILED, que ignora o staleTime.
 */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
      staleTime: 5 * 60_000,
    },
    mutations: { retry: 0 },
  },
});
