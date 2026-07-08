# Parte 1.A — Respostas Conceituais

Desafio Técnico CaseCellShop · Nível Pleno | Fullstack

---

## Pergunta 1 — Diagnóstico e trade-offs

### Problema 1 · Performance da vitrine

**Causa provável.** Cada acesso aos produtos dispara uma consulta síncrona ao ERP, que é um monolito dimensionado para operações internas e não para milhões de acessos de e-commerce. Sem alguma camada de cache, o tempo de resposta da vitrine é refém do pior momento do ERP, e o volume da loja ainda degrada o ERP para todo o resto da empresa (faturamento, financeiro). É um acoplamento que falha nos dois sentidos.

**Impacto.** Para o cliente: segundos de espera pode gerar certa desconfiança ou frustracão no cliente. Neste pequeno espaço de tempo ele pode desistir da compra ou ir para o concorrente.
Para o negócio: queda de conversão, penalização de SEO/Core Web Vitals e, pior, a carga da loja competindo com as rotinas internas do ERP.

**Caminhos possíveis:**

1. **Cache (Redis) na frente do ERP.** Produtos e preços mudam pouco; um cache com TTL curto absorve a esmagadora maioria das leituras. _Trade-offs:_ dado potencialmente defasado dentro do TTL; cold start e estouro de cache ainda batem no ERP; invalidação precisa de estratégia. _Custo:_ baixo — dias de trabalho, risco controlado.
2. **Banco de leitura próprio da loja**, sincronizado a partir do ERP (temos acesso read-only ao MySQL). A vitrine passa a ser servida por um banco desenhado para leitura de catálogo. _Trade-offs:_ exige processo de sincronização e monitoramento de defasagem; mais infraestrutura para operar. _Custo:_ médio — semanas.
3. **Read replica do MySQL do ERP.** _Trade-offs:_ pouco esforço, mas mantém o acoplamento ao schema interno do ERP (que não controlamos e pode mudar) e não permite modelar os dados para o padrão de acesso da loja. Vejo como paliativo, não como destino.

**Prioridade.** Cache primeiro (ganho imediato com risco mínimo), banco de leitura próprio na sequência como solução estrutural. As duas se complementam: o banco vira a fonte da vitrine e o cache vira a primeira linha de defesa. Vale registrar que a otimização de front-end (paginação, lazy loading, virtualização de lista) é a terceira camada dessa defesa — relevante, mas o gargalo dominante aqui é rede/dados, não renderização.

### Problema 2 · Consistência de estoque (overselling)

**Causa provável.** O padrão _check-then-act_ sem atomicidade: o sistema lê o estoque, verifica se é suficiente e depois debita em operações separadas. Entre a leitura e a escrita existe uma janela; sob concorrência de milhões de acessos, dois clientes leem "1 disponível" ao mesmo tempo, ambos passam na verificação e o estoque vai a negativo.

**Impacto.** Venda de produto inexistente: cancelamento, estorno, custo operacional de atendimento, dano de reputação e exposição a reclamações formais (CDC). É o tipo de erro que o cliente não perdoa, porque a falha aparece depois que ele já considerava a compra feita.

**Caminhos possíveis:**

1. **Decremento condicional atômico** no banco da loja: `UPDATE products SET stock = stock - :qtd WHERE id = :id AND stock >= :qtd`. A verificação acontece dentro da própria escrita; o banco serializa e a janela deixa de existir. _Trade-offs:_ exige que a loja passe a ser dona do saldo _vendável_ (com reconciliação contra o ERP); portável para Postgres/MySQL.
2. **Redis como fonte temporária do saldo**, com `DECR` atômico. _Trade-offs:_ latência mínima e escala horizontal excelente, mas adiciona uma peça de infraestrutura, exige persistência/recuperação do saldo e reconciliação em dois níveis (Redis↔loja↔ERP).
3. **Fila serializada por produto** (todas as compras de um SKU processadas em ordem). _Trade-offs:_ correção garantida por construção, mas latência e complexidade desproporcionais para o problema.
4. Lock pessimista dentro do ERP — **descartado de partida**: não podemos alterar rotinas do ERP, e travar o monolito sob pico agravaria o problema 1.

**Prioridade.** Caminho 1. É a menor mudança que elimina a causa raiz, e o mecanismo é o mesmo se amanhã migrarmos o saldo para Redis (caminho 2 como evolução de escala, não de correção).

### Problema 3 · Resiliência do checkout

**Causa provável.** O checkout chama sincronamente a operação mais lenta do ERP (processar pedido + gerar faturamento). O timeout do cliente vence antes do ERP responder — e o pior cenário é o silencioso: o ERP _processou_, mas a resposta se perdeu; o cliente vê erro, tenta de novo e duplica o pedido, porque não há idempotência.

**Impacto.** Venda perdida no último passo do funil — o lugar mais caro para perder — e risco de duplicidade/cobrança sem confirmação, que gera estorno e desconfiança.

**Caminhos possíveis:**

1. **Checkout assíncrono**: a API valida, reserva estoque, registra o pedido e responde `202 Accepted` imediatamente; um worker integra com o ERP em background, com retry, backoff e estado consultável. _Trade-offs:_ muda a UX (o cliente acompanha o status em vez de receber confirmação instantânea) e exige idempotência + reconciliação; em troca, o cliente nunca mais espera o ERP.
2. **Aumentar timeouts e otimizar a chamada.** _Trade-offs:_ band-aid — sob pico, conexões longas esgotam o pool e derrubam a loja inteira; e não podemos otimizar o ERP por dentro.
3. **Retry síncrono com circuit breaker.** _Trade-offs:_ sem idempotência, retry automático é fábrica de pedido duplicado; com breaker, protege a loja mas não salva a venda.

**Prioridade.** Caminho 1, com idempotência como pré-requisito (detalhada na Pergunta 3). Os elementos do caminho 3 (retry com backoff, circuit breaker) entram _dentro_ do worker assíncrono, onde retry é seguro.

---

## Pergunta 2 — Arquitetura alvo incremental

Princípio norteador: **o ERP deixa de estar no caminho crítico de qualquer requisição do cliente**. Ele permanece como fonte contábil da verdade, mas a loja passa a operar sobre dados próprios, sincronizados de forma assíncrona.

```
                         ┌────────────────────────── LOJA ──────────────────────────┐
  Cliente ── CDN/cache ──►  API da loja                                             │
                         │     │  leitura: catálogo/estoque                         │
                         │     ▼                                                    │
                         │  Redis (cache) ──► Postgres da loja (catálogo + saldo    │
                         │                     vendável + pedidos)                  │
                         │     │  escrita: checkout → 202                           │
                         │     ▼                                                    │
                         │  Fila de pedidos ──► Worker de integração ── retry/DLQ ──┼──► ERP (API)
                         │                                                          │
                         │  Worker de sincronização ◄────── leitura read-only ──────┼──── MySQL do ERP
                         └──────────────────────────────────────────────────────────┘
```

**Fluxo de produtos.** Worker de sincronização lê o MySQL do ERP (acesso read-only que já temos) de forma incremental — por `updated_at`/versão, com CDC (ex.: Debezium) como evolução — e grava no Postgres da loja. A vitrine é servida do banco da loja com cache Redis na frente e HTTP cache headers (`Cache-Control`, `ETag`) para o navegador/CDN.

**Fluxo de estoque.** O saldo _vendável_ vive na loja e é debitado atomicamente no aceite do pedido. A sincronização com o ERP corrige o saldo por eventos internos (entradas de mercadoria, vendas de outros canais) e um job de reconciliação trata divergências (Pergunta 3).

**Fluxo de checkout.** API valida → reserva estoque → cria pedido `PENDING` → publica na fila → responde `202`. Worker consome, integra com o ERP com retry + backoff exponencial + circuit breaker; esgotadas as tentativas, o pedido vai para DLQ/`FAILED` e o estoque é devolvido. O cliente acompanha por `GET /orders/:id`.

**Onde cada peça entra:** cache (Redis) para catálogo e leituras quentes; fila (BullMQ num primeiro momento, SQS/RabbitMQ conforme escala) para desacoplar o ERP; banco próprio (Postgres) como fonte operacional da loja; jobs/workers para sincronização ERP→loja e integração loja→ERP; observabilidade (logs estruturados com correlação por pedido, métricas de latência e de profundidade de fila, tracing) — que ataca diretamente a lacuna de rastreabilidade citada no case.

**Plano incremental 30–90 dias:**

- **0–30 dias:** cache de catálogo + banco de leitura da loja + vitrine servida localmente. Resolve o problema 1 com risco baixo e cria a fundação (banco da loja) para o resto. Logs estruturados com `orderId`/`requestId` desde o início.
- **30–60 dias:** saldo vendável na loja com decremento atômico + idempotência no checkout. Resolve o problema 2 e o risco de duplicidade.
- **60–90 dias:** checkout assíncrono completo (fila, worker, retry, DLQ, endpoint de status) + job de reconciliação + métricas/alertas de fila. Resolve o problema 3 e fecha o ciclo operacional.

Cada fase entrega valor sozinha e nenhuma exige tocar no código do ERP.

---

## Pergunta 3 — Estoque, concorrência e idempotência

**Como a venda duplicada é evitada.** A decisão de "quem leva a última unidade" acontece em uma única operação atômica no banco: `UPDATE ... SET stock = stock - :qtd WHERE id = :id AND stock >= :qtd`. Dois clientes simultâneos geram dois UPDATEs que o banco serializa: o primeiro debita; o segundo encontra a condição falsa, afeta zero linhas e recebe `409 INSUFFICIENT_STOCK`. Não existe janela entre verificar e debitar porque verificação e débito são a mesma instrução. Como rede de segurança adicional, a coluna tem constraint `CHECK (stock >= 0)`.

**Reserva: quando nasce e quando expira.** Adotei reserva _implícita e imediata_: o estoque é debitado no aceite do pedido (antes da confirmação do ERP) e devolvido apenas se o pedido falhar definitivamente — na mesma transação que marca o pedido como `FAILED`, para que um crash entre as duas operações não deixe estoque preso nem devolvido em dobro. A alternativa — reserva com TTL ("segura por 10 minutos") — faz sentido quando existe uma etapa demorada entre intenção e confirmação (ex.: pagamento externo); ela exige job de expiração e mais estados, e para este fluxo o modelo débito-no-aceite é mais simples e igualmente correto. Deixei a versão com TTL documentada como evolução para quando houver gateway de pagamento.

**Retry, timeout e duplo clique.** Toda requisição de checkout carrega um header `Idempotency-Key` (UUID) gerado pelo cliente quando a _intenção de compra_ nasce — não a cada clique. As regras: retry da mesma tentativa (timeout, erro de rede, duplo clique) **reusa a key**; nova tentativa após falha definitiva, ou mudança de produto/quantidade, **gera key nova**, porque é uma nova intenção. Inverter essas regras quebra um dos dois lados: ou o cliente nunca consegue recomprar após uma falha, ou o duplo clique cria dois pedidos.

**Como a idempotência é garantida de verdade.** O servidor verifica a key antes de reservar, mas a garantia real é um constraint `UNIQUE(idempotency_key)` gravado **na mesma transação** da reserva de estoque e criação do pedido. Se duas requisições com a mesma key chegarem simultaneamente, a segunda perde no UNIQUE e é tratada como replay — retornando o pedido vencedor com `200`, sem novo débito. Sem o constraint, a verificação em código teria exatamente a mesma race condition do estoque. Na implementação, o front ainda tem um guard síncrono contra duplo clique, mas ele é conveniência de UX: a garantia mora no banco.

**Reconciliação loja ↔ ERP.** Papéis claros: o ERP é a fonte contábil; a loja é a fonte operacional do saldo _vendável_. Um job periódico compara os dois e trata três classes de divergência: (a) pedidos `PENDING` além do tempo esperado — re-enfileirados ou verificados contra o ERP (a versão mínima disso está na implementação: no boot, PENDINGs órfãos voltam para a fila); (b) saldo da loja ≠ saldo do ERP ajustado por pedidos em voo — corrigido a favor do número mais conservador, com log da divergência para investigação; (c) pedidos confirmados na loja sem correspondência no ERP — alerta para tratamento manual, porque envolvem faturamento. A regra geral: divergência nunca é corrigida silenciosamente; é corrigida _e_ registrada.

---

## Pergunta 4 — Contrato de API e modelo de erros

Contrato do `POST /checkout` (implementado no mini-projeto). O pilar é um envelope de erro único: `code` estável para a máquina decidir, `message` amigável para o humano ler, `details` opcional para granularidade — e `requestId` de correlação (aceito ou gerado via header `X-Request-Id`, presente em todos os logs), permitindo rastrear qualquer erro exibido ao cliente até a linha de log correspondente, o que responde à lacuna de rastreabilidade citada no case.

**Entrada** — header `Idempotency-Key: <uuid>` obrigatório; body:

```json
{ "items": [{ "productId": "prod_01", "quantity": 2 }] }
```

**Sucesso — `202 Accepted`** (não `201`: o pedido foi _aceito para processamento assíncrono_, não concluído — essa escolha de código HTTP é a resposta arquitetural ao timeout do ERP):

```json
{
  "orderId": "ord_a1b2c3",
  "status": "PENDING",
  "message": "Pedido recebido e em processamento."
}
```

**Replay idempotente — `200 OK`**: mesma key já processada retorna o pedido existente no estado atual, sem criar nada.

**Erro de validação — `400`**:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Dados inválidos na requisição.",
    "details": [
      {
        "field": "items[0].quantity",
        "issue": "Deve ser um inteiro maior que zero."
      }
    ]
  }
}
```

**Estoque insuficiente — `409 Conflict`** (a requisição é válida, mas conflita com o estado do recurso):

```json
{
  "error": {
    "code": "INSUFFICIENT_STOCK",
    "message": "Estoque insuficiente para 'Capinha iPhone 15'.",
    "details": [{ "productId": "prod_01", "requested": 2, "available": 1 }]
  }
}
```

O `available` no detail permite ao front oferecer "comprar 1 em vez de 2" — UX que nasce do contrato.

**Falha temporária — `503` com `Retry-After`** para falha síncrona rara (`ERP_UNAVAILABLE`). Observação importante: no design assíncrono, a falha do ERP quase nunca aparece aqui — ela aparece _depois_, como pedido `FAILED` no `GET /orders/:id` (`failureReason: "ERP_RETRIES_EXHAUSTED"`, estoque devolvido). O contrato de erro muda de natureza quando o processamento vira assíncrono.

**Reação do front-end a cada caso:**

| Resposta             | Reação                                                                  |
| -------------------- | ----------------------------------------------------------------------- |
| `202`                | Mostra "processando", inicia polling em `GET /orders/:id` (2s)          |
| `200` (replay)       | Renderiza o pedido retornado no estado em que estiver                   |
| `400`                | Mensagem inline por campo (via `details`), formulário intacto           |
| `409`                | Mensagem + re-fetch do estoque exibido + oferta do `available`          |
| `503` / rede         | "Tente novamente", **mesma** Idempotency-Key no retry                   |
| `FAILED` via polling | Mensagem clara, estoque re-buscado, "tentar novamente" com **nova** key |

---

## Pergunta 5 — Testes e estratégia de validação

**Testes unitários** cobrem as regras puras: transições de estado do pedido, cálculo de total, validação de schemas. São rápidos e rodam a cada save, mas sozinhos não provam nada sobre concorrência — por isso não parei neles.

**Testes de integração da API** exercitam os quatro caminhos do contrato contra a aplicação real com banco em memória: sucesso (202), validação (400 com `details` por campo), estoque insuficiente (409 com `available`), pedido inexistente (404). Incluem casos de borda que revelam a qualidade do error handling: JSON malformado, header de idempotência ausente, produto inexistente.

**Cenários de concorrência** — os testes mais valiosos do repositório, porque provam exatamente as garantias das Perguntas 1–3:

- _Concorrência de estoque:_ 10 requisições simultâneas (keys diferentes = 10 clientes) disputando a última unidade → exatamente 1 recebe `202`, 9 recebem `409`, estoque termina em 0 e nunca negativo.
- _Concorrência de idempotência:_ 10 requisições simultâneas com a **mesma** key → exatamente 1 pedido criado, estoque debitado uma única vez, todos os replays apontam para o mesmo `orderId`.
- _Fluxo do worker:_ com o ERP simulado em falha total (`ERP_FAILURE_RATE=1`), o pedido termina `FAILED` após 3 tentativas com backoff e o estoque é devolvido; com falha zero, termina `CONFIRMED`. A configurabilidade do simulador por variável de ambiente existe justamente para tornar esses testes determinísticos.

**Testes de contrato entre front e back.** No escopo atual, os schemas Zod são a fonte única: o back valida entrada/saída contra eles e os testes de integração assertam que as respostas reais obedecem ao contrato. No front, o mock de rede (MSW) responde exatamente os payloads do contrato, então qualquer divergência quebra os testes de um dos lados. Como evolução, formalizaria com OpenAPI + testes de contrato dedicados (ex.: Pact) quando houver times separados evoluindo cada lado.

**Testes de estados do front-end** (Testing Library + MSW, mockando no nível de rede para exercitar o client HTTP real): sucesso completo com botão travado durante o processamento; duplo clique dispara **uma** requisição; 409 mostra o disponível, re-busca o estoque e mantém o formulário; 400 exibe a mensagem do campo sem limpar nada; `FAILED` via polling oferece nova tentativa — e o teste asserta que a nova tentativa usa key **diferente**. Um teste de regressão adicional cobre o caso simétrico: comprar novamente após um pedido `CONFIRMED` deve rotacionar a key — sem isso, o backend faria replay do pedido antigo e o cliente pensaria ter comprado sem compra alguma. Vale registrar: o teste de duplo clique encontrou um bug real durante o desenvolvimento — o guard baseado em `isPending` não cobre cliques no mesmo tick nem a janela entre o `202` e o primeiro polling; a correção exigiu guard síncrono. É o argumento definitivo de por que esse cenário precisa ser automatizado, não inspecionado visualmente.

**O que automatizei agora vs. o que documentei como próximo passo.** Automatizados: tudo acima (24 testes entre back e front). Documentados: E2E real com navegador (Playwright) cobrindo o fluxo completo contra os dois serviços; teste de carga (k6) na vitrine e no checkout para validar os números sob pico; caos controlado (latências e falhas mais agressivas no ERP simulado) para validar circuit breaker quando ele entrar; testes de contrato formais com Pact.

---

## Pergunta 6 — Uso de IA no desenvolvimento

**Que tipo de prompt usei/usaria.** Dois tipos com propósitos opostos. Prompts de _exploração_ com contexto completo do problema ("aqui está o cenário, os três problemas e as restrições — proponha caminhos com trade-offs"), úteis para mapear o espaço de soluções. E prompts de _revisão adversarial_, que considero os mais valiosos: "reavalie este plano procurando superdimensionamento e pontos rasos", "que race conditions existem neste fluxo?". Pedir para a IA atacar a própria proposta rende mais do que pedir para ela produzir.

**O que delego e o que não delego.** Delego: geração de boilerplate, escrita de testes a partir de cenários que _eu_ defini, exploração de alternativas, documentação de decisões já tomadas, revisão de código. Não delego: a decisão final de trade-off (a IA lista os prós e contras; escolher exige o contexto do negócio e do time), a definição de quais cenários de teste importam, e a validação de correção — que nunca é "a IA disse que funciona".

**Como verifico se a resposta está correta.** Executando, não lendo. Todo código deste projeto foi validado por testes automatizados rodados de verdade, incluindo os de concorrência — e o processo provou o ponto: um teste encontrou um bug de duplo clique em código que _parecia_ correto na leitura (o guard assíncrono de estado). Para decisões de arquitetura, a verificação é confrontar a proposta com as restrições explícitas do problema (posso alterar o ERP? qual o custo operacional disto?) e com fontes primárias quando há dúvida técnica.

**Riscos de aceitar sugestão de IA sem revisão — com um caso concreto deste desafio.** Usei IA para explorar opções de tecnologia e arquitetura, mas a decisão final foi sempre minha. Um risco que vi na prática: a exploração inicial puxou para o excesso — AsyncAPI formal, tracing distribuído, ELK, DLQs e Clean Architecture completa, para um mini-projeto que o enunciado deixava resolver com dados em memória. Não era errado, era desproporcional. Esse é o viés mais sutil da IA: ela empilha boas práticas sem contar o custo de manter cada uma. Fui eu que cortei o plano ao essencial, comparando cada peça com o escopo do enunciado. Os outros riscos que levo a sério: código que parece certo mas não é (ainda mais em concorrência, onde o bug não aparece em teste manual), APIs e bibliotecas inventadas, versões desatualizadas, e a perda gradual do domínio do próprio sistema quando se aceita código que não se sabe explicar. A regra que uso é simples: nada entra sem eu saber justificar a decisão, e nada é dado como correto sem teste rodando.

**Registro.** Os prompts relevantes e o resumo do processo estão no `PROMPTS.md` do repositório.
