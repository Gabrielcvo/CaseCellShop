# PROMPTS.md — Registro do uso de IA

O desafio encoraja o uso de IA; usei-a de forma deliberada e a registro com
transparência. Meu papel foi de **condutor técnico**: eu tomei as decisões de
arquitetura e os trade-offs, defini os critérios de aceite e validei cada saída
por execução — a IA (Claude) acelerou a redação de código, a exploração de
alternativas e a revisão. O método de prompt seguiu uma estrutura fixa —
**contexto → tarefa → restrições explícitas → critério de aceite** — sob um
princípio inegociável: _nenhuma saída entra no projeto sem eu conseguir
justificar a decisão por trás dela, e nenhuma é considerada correta sem teste
executado_. Onde a IA errou, o erro está registrado abaixo — porque foi o meu
processo de verificação que o pegou.

Os prompts a seguir são os prompts-mestres do projeto.

---

## Prompt 1 — Revisão adversarial do meu plano (antes de qualquer código)

Eu já tinha rascunhado a arquitetura; usei a IA para atacá-la antes de investir
tempo codificando.

> Você é um avaliador técnico sênior corrigindo entregas deste desafio. Anexei
> o enunciado e meus planos. Avalie com sinceridade total, sem elogio de
> cortesia: (1) aponte superdimensionamento frente ao escopo — o enunciado
> aceita dados em memória e lista limites explícitos; (2) aponte lacunas contra
> os critérios e contra a Parte 1.A; (3) para cada crítica, cite o trecho do
> enunciado que a sustenta.

**Por que desenhei assim:** persona de avaliador + proibição de cortesia +
exigência de evidência transformam a IA de geradora em crítica útil.

**Minha decisão a partir do resultado:** a crítica confirmou uma suspeita minha
— meu rascunho estava inflado (AsyncAPI, tracing distribuído, Clean
Architecture completa para um mini-projeto). **Eu cortei o plano ao essencial**,
adotando proporcionalidade ao escopo como critério de qualidade. A régua de
"nem superdimensionar nem deixar raso" foi minha e guiou todo o resto.

---

## Prompt 2 — Arquitetura sob as minhas restrições

> Defina a arquitetura com uma regra minha: cada peça precisa responder a um
> item específico do checklist da Parte 1.B — se não responde, sai. Restrições:
> execução local trivial (sem Docker, sem serviços externos), stack Node/TS +
> React/TS. Para cada decisão, apresente a alternativa descartada e o trade-off.

**Minhas decisões:** escolhi SQLite com decremento condicional atômico no lugar
de Redis (mesmo conceito de atomicidade, sem fricção de instalação para o
avaliador); fila em memória artesanal para _demonstrar_ o mecanismo de
retry/backoff em vez de esconder atrás do BullMQ; ERP simulado configurável por
env. Numa decisão pontual (paginação vs. virtualização) eu identifiquei que
resolvem custos diferentes — transferir vs. renderizar — e ajustei a prioridade
de acordo. A IA apresentou as opções; a escolha e a justificativa de negócio
foram minhas.

---

## Prompt 3 — Contrato de API antes do código

> Defina o contrato completo do checkout antes de qualquer implementação:
> payloads, códigos HTTP com justificativa, envelope de erro único com
> `errorCode` estável, e a reação do front a cada resposta. Inclua as regras da
> Idempotency-Key e trate o que muda no modelo de erros quando o processamento
> vira assíncrono.

**Resultado que adotei:** `202 Accepted` como resposta ao timeout do ERP;
envelope `{ code, message, details, requestId }`; a regra de que retry da mesma
tentativa reusa a key e nova intenção gera key nova. Fiz o contrato ser a fonte
dos schemas Zod, dos testes e da resposta da Pergunta 4 — decidido uma vez,
reaproveitado três.

---

## Prompt 4 — Geração do backend com o meu critério de aceite

> Reavalie criticamente tudo que definimos — o que ainda está
> superdimensionado ou raso? Ajuste e só então gere. Critério de aceite: testes
> executados provando (a) concorrência — N requisições disputando a última
> unidade, uma vence, estoque nunca negativo; (b) idempotência — N requisições
> com a mesma key, um pedido; (c) o ciclo do worker com ERP em falha total e
> zero. Rode e mostre a saída.

**Por que exijo aceite mensurável:** para a IA ter que _provar_, não afirmar.

**O que a verificação (minha) encontrou:** a dependência SQLite nativa falhou
ao compilar no ambiente — eu decidi migrar para `node:sqlite` nativo (zero
compilação, menos fricção para quem for avaliar). Também removi um `503` que
seria código morto no design assíncrono. Os 16 testes e o smoke test de ponta a
ponta (ERP em falha parcial: confirmação após backoff, falha com devolução de
estoque) foram a evidência que eu exigi antes de aceitar o código.

---

## Prompt 5 — Front-end como máquina de estados

> Modele a tela como máquina de estados explícita (idle → submitting → pending
> com polling → confirmed | failed) e defina o ciclo da Idempotency-Key no
> cliente. Implemente com testes que mockam a API no nível de rede (MSW), um por
> estado, incluindo: duplo clique dispara uma única requisição; 409 re-busca o
> estoque e mantém o formulário; nova tentativa após FAILED usa key diferente.

**O caso que valida o meu método:** o teste de duplo clique que **eu exigi
reprovou o código gerado** — o guard por `isPending` não cobria cliques no
mesmo tick nem a janela entre o `202` e o primeiro polling. Diagnostiquei a
race condition e a correção (guard síncrono em `ref` + derivar "processando" da
existência do pedido em voo). O código parecia correto na leitura; foi o teste
que eu insisti em ter que revelou o problema. É exatamente por isso que meu
critério é "teste passando", não "código plausível".

---

## Prompt 6 — Revisão final e evoluções

> Revise o projeto como avaliador: bugs que os testes atuais não cobrem, lacunas
> de checklist, higiene de entrega. Nas evoluções que eu pedir (catálogo grande,
> layout de loja, rastreabilidade), mantenha a régua: proporcional ao escopo,
> alternativa descartada registrada, verificada por execução.

**O que eu peguei:** um bug que os testes deixavam passar — após um pedido
`CONFIRMED`, comprar de novo reusava a mesma key e o backend fazia replay: a UI
mostrava sucesso sem compra. Reconheci que era a idempotência agindo no lugar
errado e defini a correção (rotação de key em pedido terminal + teste de
regressão). Nas evoluções, minhas escolhas: `content-visibility` nativo no
lugar de biblioteca de virtualização; sidebar sticky no lugar de drawer (pelo
custo de acessibilidade do overlay); e rastreabilidade `X-Request-Id` de ponta
a ponta, que decidi implementar ao diagnosticar um erro real em execução —
respondendo à lacuna de observabilidade citada no próprio case. Inspecionando a
saída, também identifiquei um bug aritmético no gerador de catálogo
(`(i * 7) % 7`, sempre zero) — encontrado olhando o resultado, não o código.

---

## Onde tracei a linha

Deleguei à IA: escrita de boilerplate, implementação a partir de decisões que
**eu** já havia tomado, redação de testes para cenários que **eu** defini,
exploração de alternativas e revisão adversarial. Não deleguei: a decisão final
de cada trade-off, a definição de quais cenários importam testar, e a validação
de correção — sempre por execução. Entendo a arquitetura e o racional de cada
decisão do projeto; há detalhes de implementação que eu revisaria com calma
antes de alterar, e é justamente para esses que a cobertura de testes serve como
rede de segurança.

## Síntese

Método: **prompt com restrições e critério de aceite → IA propõe → eu confronto
com o enunciado → testes que eu exijo decidem**. O maior valor veio dos prompts
adversariais (1, 4, 6), não dos generativos. Os três bugs que meu processo
pegou (race do duplo clique, replay pós-CONFIRMED, gerador sem variação) são a
evidência de que usei a IA com revisão crítica, não como piloto automático:
código plausível não é código correto.
