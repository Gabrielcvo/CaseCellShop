# CaseCellShop — Backend (Mini-projeto de Checkout Resiliente)

Fluxo fullstack de checkout que resolve, em escala reduzida, os 3 problemas do case:
vitrine servida por banco próprio da loja (não pelo ERP), **estoque com decremento
condicional atômico** (impossível vender sem saldo) e **checkout assíncrono** com fila,
retry com backoff e idempotência (o cliente nunca espera o ERP lento).

## Requisitos

- **Node.js >= 22.5** (usa o `node:sqlite` nativo — zero dependência de compilação)

## Como rodar

```bash
npm install
npm run dev        # sobe em http://localhost:3001
npm test           # 16 testes: concorrência, idempotência, fluxo do worker, validação, paginação, rastreabilidade
```

Configuração opcional via `.env` (ver `.env.example`). Para ver a resiliência em ação:

```bash
ERP_FAILURE_RATE=0.6 npm run dev   # 60% das chamadas ao ERP falham; observe os retries nos logs
```

Para demonstrar comportamento com catálogo grande (paginação mantém a API em
tempo constante independentemente do volume — offset raso ou profundo, ~2ms):

```bash
SEED_COUNT=1000 npm run dev   # catálogo determinístico de 1000 produtos
```

O seed é regerado automaticamente quando `SEED_COUNT` muda entre execuções.

## Endpoints

| Método | Rota | Descrição |
|---|---|---|
| GET | `/products?page=1&limit=20` | Lista paginada (`items`, `total`, `hasNext`) |
| POST | `/checkout` | Cria tentativa de compra. Header `Idempotency-Key: <uuid>` obrigatório. Responde **202** (aceito, assíncrono) ou **200** (replay idempotente) |
| GET | `/orders/:id` | Status do pedido: `PENDING → CONFIRMED \| FAILED` (o front faz polling) |
| GET | `/health` | Liveness |

**Envelope de erro único:** `{ "error": { "code", "message", "details?" } }` —
`VALIDATION_ERROR` (400), `INSUFFICIENT_STOCK` (409, com `available` no detail),
`ORDER_NOT_FOUND` (404), `INTERNAL_ERROR` (500). O front decide comportamento pelo
`code`, nunca parseando `message`.

## Fluxo do checkout

```mermaid
flowchart LR
  C[Cliente] -->|"POST /checkout + Idempotency-Key"| API
  API -->|"reserva atômica + key UNIQUE (1 transação)"| DB[(SQLite)]
  API -->|"202 PENDING"| C
  API --> Q[Fila em memória]
  Q --> W[Worker]
  W -->|"retry + backoff (1s, 2s, 4s)"| ERP[ERP simulado]
  W -->|"CONFIRMED ou FAILED + devolve estoque"| DB
  C -->|"polling GET /orders/:id"| API
```

## Decisões técnicas e trade-offs

**Consistência de estoque — decremento condicional atômico.**
`UPDATE products SET stock = stock - ? WHERE id = ? AND stock >= ?`. A verificação de
saldo acontece dentro do próprio UPDATE: o banco serializa escritas na linha e não
existe janela de race condition (diferente do padrão read-then-write, que é a provável
causa do overselling no ERP do case). O padrão é portável para Postgres/MySQL. Como
rede de segurança extra, o schema tem `CHECK (stock >= 0)`. Alternativa descartada:
reserva com TTL — mais adequada quando há etapa de pagamento demorada; aqui,
debitar no aceite + devolver na falha é mais simples e igualmente correto.

**Idempotência — UNIQUE constraint, não só verificação em código.**
A key é checada antes da reserva, mas a garantia real é o `UNIQUE(idempotency_key)`
gravado na mesma transação da reserva: duas requisições simultâneas com a mesma key
disputam no banco e a perdedora é tratada como replay (retorna o pedido vencedor).
Sem o constraint, o check em código teria a mesma race condition do estoque.
Regra do cliente: retry da mesma tentativa reusa a key; nova tentativa após `FAILED`
gera key nova (é uma nova intenção de compra).

**Checkout assíncrono — 202 + fila + worker.**
O endpoint reserva estoque, cria o pedido `PENDING` e responde em milissegundos; um
worker em background envia ao ERP simulado com até 3 tentativas e backoff exponencial
(1s, 2s, 4s). Esgotadas as tentativas, `FAILED` + devolução de estoque ocorrem **na
mesma transação** (separadas, um crash entre elas deixaria estoque preso ou devolvido
em dobro).

**ERP simulado configurável.** Latência (500ms–4s) e taxa de falha via env
(`ERP_FAILURE_RATE`). Permite testes determinísticos (`=0` / `=1`) e demonstração ao vivo.

**Fila em memória de propósito.** ~60 linhas que demonstram o mecanismo sem
dependência externa. Limitação: jobs morrem com o processo — mitigada pela
**reconciliação no boot** (pedidos `PENDING` são re-enfileirados; o guard de status no
worker torna o reprocessamento seguro). Em produção: BullMQ/SQS com DLQ.

**`node:sqlite` nativo.** Zero dependência nativa/compilação = instalação sem fricção.
Trade-off: API marcada como experimental no Node 22 (estável na prática para este
escopo). Em produção: Postgres com pool de conexões.

**Preços em centavos (`priceCents`)**, nunca float. Snapshot de nome/preço gravado no
pedido (o pedido não muda se o catálogo mudar).

**Coerência com o contrato da Parte 1.A:** o `503 ERP_UNAVAILABLE` previsto no
contrato cobre falha *síncrona* rara; neste design assíncrono ela não ocorre
(fila em memória não "enche"), então o código não o implementa — a falha do ERP
se manifesta como pedido `FAILED` no polling. A sincronização ERP→loja da
arquitetura alvo é representada aqui pelo seed determinístico (`SEED_COUNT`):
o banco da loja já nasce populado, e nenhuma requisição do cliente toca o ERP —
apenas o worker de integração.

## O que ficou fora (e por quê)

- **Redis** — o decremento atômico no SQL cumpre o mesmo papel aqui; em produção com
  múltiplas instâncias, Redis `DECR` ou lock otimista no Postgres.
- **Circuit breaker formal** — retry + backoff + estado terminal já demonstram o
  conceito; um breaker (ex.: opossum) seria o próximo passo para não martelar um ERP
  já degradado.
- **HTTP cache headers (`Cache-Control`/`ETag`) e CDN** — primeira camada da solução de vitrine em produção; aqui a leitura já é local e trivial.
- **Docker, autenticação, pagamento, OpenTelemetry** — fora do escopo do desafio;
  documentados como evolução.

## Testes

- **Concorrência**: 10 checkouts simultâneos disputando a última unidade → exatamente
  1 aceito (202), 9 rejeitados (409), estoque nunca negativo.
- **Idempotência**: 10 requisições simultâneas com a mesma key → exatamente 1 pedido
  criado, estoque debitado uma única vez.
- **Fluxo do worker**: com `ERP_FAILURE_RATE=1`, pedido termina `FAILED` após 3
  tentativas e o estoque é devolvido; com `=0`, termina `CONFIRMED`.
- **Contrato**: validação por campo, key ausente, produto inexistente, JSON malformado,
  404 de pedido, paginação.

## Logs estruturados e rastreabilidade

Pino em JSON. Cada requisição aceita (ou gera) um `X-Request-Id`, ecoado no
header da resposta e incluído em **todo log e todo envelope de erro**
(`error.requestId`) — um erro exibido na tela pode ser rastreado até a linha de
log exata. No checkout, o log `checkout processado` correlaciona
`requestId → orderId`, e a partir dali o `orderId` rastreia o ciclo de vida no
worker (tentativa, backoff, confirmação ou falha definitiva). Isso ataca
diretamente a lacuna do case: "pouca rastreabilidade por pedido ou por
requisição".
