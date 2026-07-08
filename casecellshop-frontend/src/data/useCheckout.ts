import { useMutation, type MutateOptions } from '@tanstack/react-query';
import { useRef } from 'react';
import { postCheckout } from '../api/client';
import type { CheckoutAccepted, Order } from '../models';

type CheckoutItems = { productId: string; quantity: number }[];
type CheckoutVars = { items: CheckoutItems; key: string };
type CheckoutResponse = CheckoutAccepted | Order;

/**
 * Ciclo de vida da Idempotency-Key:
 *  - gerada quando nasce uma intenção de compra e mantida em ref;
 *  - retry de rede/5xx REUSA a key (mesma tentativa — se o 202 chegou ao
 *    servidor e a resposta se perdeu, o replay devolve o pedido em vez de duplicar);
 *  - newIntent() gera key nova: pedido terminal + nova tentativa, ou o usuário
 *    mudou produto/quantidade (a intenção mudou).
 */
export function useCheckout() {
  const keyRef = useRef<string>(crypto.randomUUID());
  // Guard SÍNCRONO contra duplo clique: isPending é estado do React e só
  // atualiza no próximo render — dois cliques no mesmo tick passariam por ele.
  const busyRef = useRef(false);

  const mutation = useMutation<CheckoutResponse, Error, CheckoutVars>({
    mutationFn: (vars) => postCheckout(vars.items, vars.key),
  });

  function submit(
    items: CheckoutItems,
    options?: MutateOptions<CheckoutResponse, Error, CheckoutVars>,
  ) {
    if (busyRef.current) return;
    busyRef.current = true;
    mutation.mutate(
      { items, key: keyRef.current },
      {
        ...options,
        onSettled: (...args) => {
          busyRef.current = false;
          options?.onSettled?.(...args);
        },
      },
    );
  }

  function newIntent() {
    keyRef.current = crypto.randomUUID();
    mutation.reset();
  }

  return { ...mutation, submit, newIntent };
}
