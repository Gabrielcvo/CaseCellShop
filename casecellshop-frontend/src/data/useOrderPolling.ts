import { useQuery } from '@tanstack/react-query';
import { getOrder } from '../api/client';
import { queryKeys } from './config/queryKeys';

const POLL_INTERVAL = Number(import.meta.env.VITE_POLL_INTERVAL ?? 2000);

/** Polling condicional: roda a cada 2s enquanto PENDING e se desliga em estado terminal. */
export function useOrderPolling(orderId: string | null) {
  return useQuery({
    queryKey: queryKeys.order(orderId ?? 'none'),
    queryFn: () => getOrder(orderId!),
    enabled: orderId !== null,
    refetchInterval: (query) => (query.state.data?.status === 'PENDING' ? POLL_INTERVAL : false),
  });
}
