# CaseCellShop — Front-end

Interface do fluxo de checkout: lista produtos com paginação, permite escolher
quantidade e comprar, e trata explicitamente todos os desfechos — sucesso,
validação, estoque insuficiente, falha temporária e falha definitiva do ERP.

## Requisitos

- Node.js >= 20
- Backend rodando em `http://localhost:3001` (ver `../casecellshop-backend`)

## Como rodar

```bash
npm install
npm run dev      # http://localhost:5173 (proxy para o backend já configurado)
npm test         # 8 testes de estados da UI com MSW
npm run build    # checagem de tipos + build de produção
```

Para ver a resiliência na tela, suba o backend com falhas:
`ERP_FAILURE_RATE=0.6 npm run dev` (no diretório do backend) e faça algumas
compras — parte vai confirmar após retries, parte vai falhar e devolver estoque.

## Estrutura

```
src/
  models/            # interfaces por domínio (product, order, error) + ApiError
  api/               # client HTTP cru (fetch + tratamento de erro tipado)
  data/              # camada de acesso a dados (React Query)
    config/          #   queryClient (cache) + queryKeys (chaves centralizadas)
    useProducts · useCheckout · useOrderPolling
  common/            # reutilizáveis: Alert, Button, formatBRL (+ .module.css)
  features/checkout/ # componentes de domínio: ProductList, BuyPanel, OrderStatus
  styles/theme.css   # tokens de tema (CSS vars) + reset global
  App.tsx            # orquestra a máquina de estados
```

Direção de dependência limpa: `models → api → data → features`. Componentes de
domínio (`features/`) ficam separados dos reutilizáveis (`common/`). CSS em
**CSS Modules** (`.module.css` ao lado de cada componente, escopo automático),
com apenas os tokens de tema e o reset em global.

## Decisões técnicas

**A tela é uma máquina de estados explícita**, não flags soltas:
`idle → submitting → pending (polling) → confirmed | failed`, com erros
imediatos (400/409/rede) voltando para `idle` sem limpar o formulário.

**Ciclo de vida da Idempotency-Key** (em `useCheckout`): a key nasce com a
intenção de compra e fica em `ref`; retry de rede reusa a mesma key (se o 202
chegou ao servidor, o replay devolve o pedido em vez de duplicar); qualquer pedido em estado terminal consome a key — nova compra (após `CONFIRMED`
ou `FAILED`) ou mudança de produto/quantidade geram key nova.

**Defesa em duas camadas contra duplo clique**: guard síncrono em `ref` (o
`isPending` do React Query só atualiza no próximo render — dois cliques no
mesmo tick passariam por ele) + o estado `processing` cobre a janela entre o
202 e o primeiro resultado do polling. E se ainda assim uma segunda requisição
escapar, a idempotência no backend garante um único pedido.

**Polling condicional** (`useOrderPolling`): `refetchInterval` de 2s enquanto
`PENDING`, desligado automaticamente em estado terminal. Após 60s pendente, a
mensagem muda para indicar que o pedido continua na fila.

**Cache do catálogo calibrado.** Nos defaults do QueryClient: `staleTime` de
5 min, `refetchOnWindowFocus: false` e `refetchOnReconnect: false`. Sem isso, o
`useInfiniteQuery` refaz *todas* as páginas já carregadas (page 1, 2, 3…) a cada
retorno de foco **ou reconexão de rede** — e alt-tab/troca de aba disparam
eventos de reconexão, não só de foco, por isso os dois precisam ser desligados.
O que precisa ser fresco é o estoque, garantido por invalidação explícita
(abaixo), que ignora o `staleTime` e força o refetch quando de fato importa.
Nota: em `npm run dev`, o React StrictMode monta componentes duas vezes de
propósito, o que pode duplicar requisições no DevTools — comportamento apenas de
desenvolvimento, ausente no build de produção.

**Coerência de estado**: qualquer evento que possa ter mudado estoque no
servidor (409, pedido `CONFIRMED` ou `FAILED`) invalida o cache de produtos e a
lista re-busca — o número exibido nunca fica mentindo após um erro. O 409
oferece "Comprar N unidades" com o `available` retornado pelo contrato.

**React Query** para cache/polling/invalidação (declarativo, menos código que
`useEffect` manual); **proxy do Vite** em vez de CORS no backend (zero
configuração, caminhos relativos); **tipos espelhando o contrato** em
`api/types.ts`, com `ErrorCode` como union — o TypeScript força o tratamento de
cada código de erro.

**Grid de catálogo com renderização eficiente.** Os cards ficam em CSS Grid
responsivo (estilo loja) e cada célula usa `content-visibility: auto` +
`contain-intrinsic-size`: o navegador pula layout e paint dos cards fora da
viewport — o efeito de "windowing" nativo, sem dependência e sem quebrar
testes (virtualização real em jsdom exige mocks). A paginação continua sendo a
primeira camada de defesa: o DOM só cresce com o que o usuário carregou. Para
catálogos de dezenas de milhares de itens totalmente carregados, o próximo
passo documentado é `react-virtuoso` (DOM constante).

**Checkout em sidebar sticky.** Com catálogo grande, um painel abaixo do grid
ficaria fora da tela a cada clique. O checkout vive numa coluna lateral com
`position: sticky` — sempre visível enquanto o usuário navega e compara — e em
telas estreitas (≤820px) vira uma bottom sheet fixa. Escolhido no lugar de um
drawer sobreposto para não esconder o catálogo e não pagar o custo de
acessibilidade de overlay (focus trap, ESC); o botão de fechar fica travado
durante o processamento, coerente com o restante da tela.

### Demonstrando renderização com muitos itens

1. Suba o backend com `SEED_COUNT=1000 npm run dev` e o front normalmente.
2. Clique em "Carregar mais" algumas vezes (ou todas) — o contador mostra
   "Mostrando X de 1000 produtos".
3. DevTools → menu ⋮ → More tools → **Rendering** → "Frame Rendering Stats":
   role a página e observe o FPS estável.
4. **Performance**: grave uma rolagem e compare o tempo de Layout/Paint — os
   cards fora da tela não aparecem no custo, graças ao `content-visibility`.
5. Console: `document.querySelectorAll('.card').length` mostra o DOM crescendo
   com as páginas carregadas, enquanto a rolagem permanece fluida.

## Testes

Vitest + Testing Library + **MSW** (mock no nível de rede — o `client.ts` real
é exercitado). Cenários: sucesso completo com botão travado durante o
processamento; duplo clique dispara uma única requisição; 409 mostra o
disponível, re-busca estoque e mantém o formulário; 400 exibe a mensagem do
campo sem limpar nada; `FAILED` via polling oferece nova tentativa e o teste
asserta que a nova tentativa usa **Idempotency-Key diferente**.

**Rastreabilidade de erros.** Toda chamada do client nasce com um
`X-Request-Id` (logado estruturadamente no console em caso de falha) que o
backend carimba em seus logs e ecoa de volta. Alertas de erro na tela exibem
`ref: <id>` — o usuário reporta a ref, e a linha de log correspondente é
encontrada por grep. Falhas de rede (backend fora do ar) têm mensagem distinta
de erros da API, e respostas não-JSON do proxy preservam o status HTTP na
mensagem em vez de um erro genérico.

## Fora do escopo (próximos passos)

Carrinho multi-item (o contrato já aceita array; a UI compra um produto por
vez), roteamento, virtualização da lista (com catálogo real de milhares de
itens: scroll infinito + react-virtuoso), acessibilidade completa (aria-live e
foco visível já incluídos), i18n.
