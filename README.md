# CaseCellShop — Desafio Técnico (Pleno | Fullstack)

Solução em dois projetos independentes. Cada um tem README próprio com
decisões técnicas, trade-offs e limitações.

| Pasta | O quê | Testes |
|---|---|---|
| `casecellshop-backend/` | API Node/TS: catálogo paginado, estoque atômico, checkout assíncrono com fila + retry + idempotência, ERP simulado | 16 |
| `casecellshop-frontend/` | React/TS: máquina de estados da UI, polling de status, tratamento de todos os erros do contrato | 8 |

## Arquitetura

Princípio central: **nenhuma requisição do cliente toca o ERP**. A loja opera
sobre dados próprios; apenas o worker de integração fala com o ERP, de forma
assíncrona. É a fatia de 60-90 dias do plano incremental descrito na Parte 1.A.

```mermaid
flowchart LR
  C[Cliente / React] -->|"GET /products (paginado)"| API[API Express]
  C -->|"POST /checkout + Idempotency-Key"| API
  C -->|"polling GET /orders/:id"| API
  API -->|"reserva atômica + key UNIQUE (1 transação)"| DB[(SQLite<br/>loja)]
  API -->|"202 PENDING"| C
  API --> Q[Fila em memória] --> W[Worker]
  W -->|"retry + backoff (1s,2s,4s)"| ERP[ERP simulado<br/>lento + instável]
  W -->|"CONFIRMED · ou FAILED + devolve estoque"| DB
```

Cada um dos três problemas do case tem uma decisão central, e cada decisão
responde a uma pergunta da Parte 1.A:

**Performance da vitrine** *(P1, P2)* — a vitrine é servida pelo banco da loja
com paginação (`GET /products?page=&limit=`), nunca por consulta síncrona ao
ERP. A API responde em tempo praticamente constante independente do tamanho do
catálogo (testado com 1000 produtos). No front, `content-visibility` complementa
poupando paint fora da viewport.

**Consistência de estoque** *(P3)* — o overselling é eliminado por um decremento
condicional atômico: `UPDATE ... SET stock = stock - :q WHERE id = :id AND stock >= :q`.
Verificação e débito são a mesma instrução, então não há janela de corrida entre
ler e escrever. Provado por um teste de concorrência (10 requisições disputam a
última unidade; exatamente 1 vence; estoque nunca fica negativo).

**Resiliência do checkout** *(P3, P4)* — o cliente nunca espera o ERP: a API
reserva estoque, cria o pedido e responde `202` em milissegundos. Um worker
integra em background com retry, backoff e devolução de estoque na falha
definitiva. A idempotência (constraint `UNIQUE` na key, na mesma transação da
reserva) garante que retry e duplo clique não gerem pedido duplicado.

O contrato de erro *(P4)* é um envelope único `{ code, message, details, requestId }`,
com o `requestId` correlacionando cada erro exibido ao cliente à linha de log
exata no servidor — respondendo à lacuna de rastreabilidade citada no case.
Estratégia de testes e validação em *(P5)*; uso de IA no `PROMPTS.md` *(P6)*.

## Execução rápida (2 terminais)

```bash
# Terminal 1 — backend (Node >= 22.5)
cd casecellshop-backend && npm install && npm run dev

# Terminal 2 — frontend
cd casecellshop-frontend && npm install && npm run dev
# abre http://localhost:5173 (proxy para o backend já configurado)
```

Testes: `npm test` em cada pasta.

## Demo de resiliência

Suba o backend com o ERP simulado instável e observe na tela pedidos
confirmando após retries e outros falhando com devolução de estoque:

```bash
ERP_FAILURE_RATE=0.6 npm run dev
```

## Documentos da entrega

- `PARTE-1A-respostas.md` — respostas das 6 perguntas conceituais
- `PROMPTS.md` — registro do uso de IA no desenvolvimento
