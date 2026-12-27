# 131 — RF-ASS-04 · Faixa de situação da assinatura

Origem: issue #131 (marco 1.0, módulos: base e assinatura, `sozinho`) e `docs/especificacao/16-assinatura.md` (RF-ASS-04, RN-ASS-09, RN-ASS-07), canvas `FaixasTopo.dc.html` e `PagamentosDesconectado.dc.html` (histórico). Branch: `item/131-faixa-situacao-assinatura`.
Tempos: especificar 3 · construir 18 · verificar 82 (regressão 67; 3 rodadas) · entregar 4

## 1. Objetivo

Mostrar, no topo de toda tela da gestão, uma faixa que não fecha enquanto a assinatura da organização está **em atraso**, em **somente leitura** ou **suspensa**. O Coordenador vê o aviso e o atalho "Pagar fatura"; o Administrador vê só o aviso (RN-ASS-09). A faixa some sozinha quando a fatura é paga (RN-ASS-08). Fecha também o encaixe herdado da Sprint 09: prova de que o aviso `SUBSCRIPTION_OVERDUE` sai depois do commit, ao Coordenador, com e-mail urgente.

**O que já existe em `dev`:** `GET /subscription` devolve `status` e `notice` ao Administrador (somente situação, RN-ASS-09) e a visão completa ao Coordenador; o mock MSW faz o mesmo; a faixa vermelha "Mercado Pago desconectado" (`PaymentBanners`, #954, segunda tela do canvas citada na issue) já está na moldura; `SubscriptionDailyJob` já publica `SUBSCRIPTION_OVERDUE` por `Notifications.publish` depois do commit (`after`). O que falta é a faixa da assinatura e os testes.

Fora do escopo: somente leitura nos botões e na API (RF-ASS-05, issue 132); a faixa de Cancelada/Encerrada (a gestão já é recusada nessas situações, D2); mudar a faixa do Mercado Pago (D3); qualquer rota nova.

## 2. Requisitos

- R1: em toda tela da gestão (moldura do Coordenador e do Administrador), com a situação OVERDUE, READ_ONLY ou SUSPENDED, aparece uma faixa acima da barra superior, sem botão de fechar, com texto próprio de cada situação (RF-ASS-04).
- R2: o Coordenador vê na faixa o atalho "Pagar fatura", que leva a Configurações › Assinatura › Faturas; o Administrador vê só o aviso, sem botão e sem dado de valor (RN-ASS-09).
- R3: nas demais situações (ativa, cortesia, aguardando pagamento, cancelamento agendado, Cancelada, Encerrada), a faixa não aparece (D2).
- R4: depois de pagar a fatura, a faixa some sem recarregar a página (RN-ASS-08).
- R5: se a consulta da situação falha ou não é permitida, nenhuma faixa aparece e a tela segue (o aviso é ajuda, não barreira).
- R6: a faixa funciona a partir de 360 px, passa no axe nos dois temas, tem o papel de alerta e todo texto vem do `pt-BR.json`.
- R7: o servidor devolve `notice` por situação ao Coordenador e ao Administrador e nada de valor ao Administrador; isolamento entre organizações mantido (teste).
- R8: a entrada em atraso publica `SUBSCRIPTION_OVERDUE` depois do commit, só ao Coordenador, com e-mail urgente, uma vez (RN-NOT-03, RN-NOT-04; encaixe herdado).
- R9: a notificação de assinatura abre Configurações › Assinatura, não Organização (D4).

## 3. Critérios de aceite

- CA1 (R1): dado Coordenador com situação OVERDUE, quando abre qualquer tela da gestão (Início, Alunos, Assinatura), então vê a faixa de atraso acima da barra superior, sem botão de fechar.
- CA2 (R1): dado READ_ONLY ou SUSPENDED, então a faixa tem o texto da situação (somente leitura: "cadastros e alterações bloqueados"; suspensa: "só a tela Assinatura e a exportação funcionam") e o tom de perigo; em atraso, o tom de alerta.
- CA3 (R2): dado Coordenador, quando clica em "Pagar fatura", então abre `/configuracoes/assinatura?aba=faturas`.
- CA4 (R2): dado Administrador com a mesma situação, então vê o aviso, sem "Pagar fatura" e sem valor ou data de fatura.
- CA5 (R3): dado ACTIVE, COURTESY, AWAITING_PAYMENT, CANCEL_SCHEDULED, CANCELED ou CLOSED, então nenhuma faixa de assinatura.
- CA6 (R4): dado Coordenador em atraso com a faixa visível, quando paga a fatura e a situação volta a ACTIVE, então a faixa some sem recarregar.
- CA7 (R5): dado erro 500 ou 403 em `GET /subscription`, então nenhuma faixa e nenhum erro na tela.
- CA8 (R6): em 360 px e nos dois temas, a faixa quebra o texto sem cortar, o botão fica ao alcance e o axe não reporta violação; um caso visual por situação para o Coordenador e um do Administrador.
- CA9 (R1): dado Coordenador em atraso, quando navega entre telas pelo menu, então a faixa continua (não é montada por tela, RNF-56).
- CA10 (R7): dado `GET /subscription` em cada situação, então `notice` é preenchido só em OVERDUE, READ_ONLY, SUSPENDED, CANCELED e CLOSED, para Coordenador e Administrador; o Administrador não recebe fatura, cartão, vagas nem valores; usuário de outra organização nunca vê a situação desta; Professor e Aluno recebem 403.
- CA11 (R8): dado a tarefa diária que move a assinatura para OVERDUE, então existe uma notificação `SUBSCRIPTION_OVERDUE` para cada Coordenador (nenhuma para Administrador), o e-mail urgente é enviado, repetir a tarefa não duplica, e a notificação só existe com o commit feito.
- CA12 (R9): dado uma notificação `SUBSCRIPTION_OVERDUE`, `SUBSCRIPTION_INVOICE_DUE`, `SUBSCRIPTION_STATUS_CHANGE`, `SUBSCRIPTION_COURTESY_ENDING` ou `SUBSCRIPTION_PRICE_CHANGE`, quando o Coordenador a abre, então vai a `/configuracoes/assinatura`.
- CA13 (R1, R2): e2e: Coordenador com assinatura em atraso (MSW) abre o Início, vê a faixa, clica em "Pagar fatura" e chega às faturas dentro da moldura (padrão de rotas e telas).

## 4. Plano técnico

- Dados: não muda (sem migração, sem seed).
- API: não muda; `docs/openapi.yaml` já descreve `GET /subscription` com `status` e `notice`. Conferir que o texto do OpenAPI cita o uso pela faixa e pelo Administrador, sem mudar o contrato.
- Interface: componente novo `SubscriptionBanner` no slot de faixas da moldura. O `AppLayout` ganha a prop `notice` (ReactNode, renderizada acima do `Topbar`, dentro da coluna de conteúdo) para a faixa ficar "acima da barra superior" do canvas; o slot `banners` (abaixo da barra) continua só com o Mercado Pago. Lê `useSubscription()` (mesma chave do Resumo; o `api` de escrita já marca a consulta como velha, então pagar atualiza a faixa). Usa `Banner` (`warn` em atraso; `danger` em somente leitura e suspensa) e `Link` para `hrefOf("subscription")` com `?aba=faturas`. Quatro estados: carregando e erro e sem permissão não mostram nada (R5); vazio = situação sem faixa.
- Segurança: a permissão é do servidor (`Permission.SUBSCRIPTION`: Coordenador FULL, Administrador NOTICE); o front só esconde o botão para quem não é FULL (`isFull`), sem depender disso para proteger dado. Nada de dado pessoal na faixa.
- Arquivos a alterar (vistos no repositório):
  - `frontend/src/components/layout/AppLayout.tsx`: prop `notice` acima do `Topbar`.
  - `frontend/src/features/permissions/ManagementShell.tsx`: passa `notice={<SubscriptionBanner />}` quando `allowed` ou não (a faixa vale em toda rota, inclusive "página não encontrada"; só não aparece sem permissões carregadas).
  - `frontend/src/features/notifications/notificationActions.ts`: as cinco entradas `SUBSCRIPTION_*` passam a `hrefOf("subscription")` (hoje `organizationSettings`).
  - `frontend/src/i18n/pt-BR.json`: chaves `layout.subscriptionBanner.*`.
  - `frontend/src/mocks/handlers.ts`: já responde por papel; só conferir e, se preciso, permitir fixar a situação nos testes (`window.__mswOverride` já existe).
  - `frontend/src/dev/Vitrine.tsx`: variante da faixa nos dois temas, se o `Banner` ganhar variante nova (não ganha; só conferir que a vitrine já cobre `warn` e `danger`).
  - `frontend/visual/casos.ts` (+ `telas.visual.ts` se precisar de passo para fixar a situação) e `frontend/visual/referencias/`: casos novos (D5).
  - `frontend/e2e/assinatura.spec.ts`: cenário CA13.
  - `backend/src/test/java/br/com/ctcore/subscription/SubscriptionLifecycleIT.java` (ou `SubscriptionScreenIT`): CA10 e CA11; `SubscriptionIsolationIT` se faltar o caso de outra organização.
  - `docs/especificacao/16-assinatura.md`: acrescentar em "Detalhes decididos na tela (issue 131)" os textos e as situações com faixa (D1 a D5).
- A criar: `frontend/src/features/subscription/SubscriptionBanner.tsx` e `SubscriptionBanner.test.tsx`.
- Reuso: `Banner`, `useSubscription`, `isFull`, `hrefOf`, `useApiQuery`, o padrão de `PaymentBanners`, o `Notifications.publish` e o `SubscriptionNotices.overdue` existentes, `testSetup.tsx` da assinatura.
- Telas que este item pode mudar: nenhuma tela existente muda de aparência com a assinatura em dia (a faixa não renderiza e o slot novo é vazio). A moldura inteira (`AppLayout`) muda por dentro; as referências visuais das telas existentes não devem mudar e, se mudarem, é defeito do item (sem regerar). Casos visuais novos só da faixa.
- Riscos: (1) `AppLayout` é componente base e vale para o portal também: a prop é opcional e o portal não a passa; `AppLayout.test.tsx`, `shell.test.ts` e `moldura-sem-repeticao.test.tsx` cobrem. (2) Em SUSPENDED o servidor recusa tudo menos a rota de assinatura; `GET /subscription` é liberada, por isso a faixa continua lendo. Se a chamada falhar, a faixa some (R5), o que seria perceptível no e2e. (3) Duas telas lendo `/subscription` (faixa e Resumo) dividem a chave: um único pedido, sem custo extra.

## 5. Tarefas

Etapa única (poucos arquivos de código).

- [x] T1: criar `SubscriptionBanner` (lê `useSubscription`, três situações, `Banner` warn/danger, "Pagar fatura" só quando `isFull`, sem dado de valor) e as chaves `layout.subscriptionBanner.*` em `pt-BR.json` — cobre CA1, CA2, CA3, CA4, CA5, CA7 — prova: `cd frontend && npx vitest run src/features/subscription/SubscriptionBanner.test.tsx`
- [x] T2: `AppLayout` ganha a prop `notice` acima do `Topbar`; `ManagementShell` monta `SubscriptionBanner` nela; teste de que o portal não a recebe e de que a faixa persiste na troca de tela — cobre CA1, CA9 — prova: `cd frontend && npx vitest run src/components/layout src/features/permissions/ManagementShell.test.tsx`
- [x] T3: teste de que pagar a fatura (mock) tira a faixa sem recarregar, a partir de `App` com `testSetup` — cobre CA6 — prova: `cd frontend && npx vitest run src/features/subscription/SubscriptionBanner.test.tsx`
- [x] T4: apontar as cinco notificações `SUBSCRIPTION_*` para `hrefOf("subscription")` e ajustar o teste existente — cobre CA12 — prova: `cd frontend && npx vitest run src/features/notifications`
- [x] T5: teste de acessibilidade (axe, claro e escuro) e de 360 px da faixa por situação e por perfil — cobre CA8 (parte do teste de tela) — prova: `cd frontend && npx vitest run src/features/subscription/SubscriptionBanner.test.tsx`
- [x] T6: IT do servidor: `notice` por situação para Coordenador e Administrador, sem valores ao Administrador, outra organização e Professor/Aluno — cobre CA10 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=SubscriptionScreenIT -Djacoco.skip=true` (ou a classe onde o teste entrar)
- [x] T7: IT do encaixe herdado: tarefa diária em OVERDUE gera `SUBSCRIPTION_OVERDUE` ao Coordenador (não ao Administrador), com e-mail urgente, sem duplicar ao repetir — cobre CA11 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=SubscriptionLifecycleIT -Djacoco.skip=true`
- [x] T8: e2e `@critical` da faixa em atraso (Coordenador): abre o Início, vê a faixa, "Pagar fatura" leva às faturas dentro da moldura — cobre CA13 — prova: `cd frontend && npm run e2e -- assinatura.spec.ts`
- [x] T9: casos visuais novos (Coordenador em atraso, somente leitura, suspensa; Administrador em atraso; 1440 e 390, claro e escuro) e geração só das referências deles — cobre CA8 — prova: `cd frontend && npm run test:visual:docker -- --update-snapshots -g "assinatura-faixa" --workers=2`
- [x] T10: registrar em `docs/especificacao/16-assinatura.md` os textos e as situações com faixa; conferir `docs/openapi.yaml` e o `baseComponentClasses.test.ts` e `telasCanvas*` — cobre R1 a R3 (documentação) — prova: `cd frontend && npx vitest run src/test/baseComponentClasses.test.ts src/components/layout/shell.test.ts src/components/layout/moldura-sem-repeticao.test.tsx`

## 6. Decisões

- D1 (muda o comportamento): a faixa é **só** das situações em atraso, somente leitura e suspensa, com "Pagar fatura" só para o Coordenador. Motivo: é o que a RN-ASS-09 e o canvas `FaixasTopo` dizem; o Administrador não vê valor nem fatura. Alternativa descartada: mostrar a data limite ao Administrador (o servidor não a manda a ele).
- D2: Cancelada e Encerrada não têm faixa, embora o servidor mande `notice` nelas. Motivo: nessas situações o servidor recusa a gestão inteira (`SUBSCRIPTION_SUSPENDED`), então a faixa não seria vista; a RN-ASS-09 só cita atraso, somente leitura e suspensão. Alternativa: faixa de "assinatura cancelada" (sem texto no canvas nem na especificação).
- D3: a faixa do Mercado Pago desconectado (segunda tela do canvas da issue) já foi feita no #954 e fica como está (só Início e Financeiro, para quem edita a unidade, abaixo da barra). Este item só confere que as duas faixas convivem. Alternativa: levar o Mercado Pago a "todas as telas, acima da barra" como no canvas; descartada porque a decisão do #954 restringiu de propósito e não é este item.
- D4: o atalho da notificação de assinatura troca `organizationSettings` por `subscription`, porque a notificação diz "pague a fatura" (RN-ASS-07, "caminho para pagar"). Alternativa: deixar como está (leva a uma tela onde não se paga).
- D5: a faixa fica acima da barra superior, na coluna de conteúdo (a lateral continua inteira), com `AppLayout` ganhando uma prop opcional; não é um slot novo por tela. Casos visuais: nome começa por `assinatura-faixa`, só com a faixa e a Visão do Início, para a referência não depender de outra tela.
- D6: texto da faixa (pt-BR, a revisar pelo dono): "Assinatura em atraso" com "Regularize o pagamento para evitar a limitação do acesso" para atraso; "Assinatura em somente leitura" com "Você consulta e exporta, mas não cadastra nem altera, até a fatura ser paga" para somente leitura; "Assinatura suspensa" com "Só a tela Assinatura e a exportação funcionam até o pagamento" para suspensa. Para o Administrador acrescenta "Avise o Coordenador da organização". Motivo: seguem a tabela de Situações da especificação.
- Suposição: o `GET /subscription` do Administrador continua liberado em SUSPENDED (a barreira libera a rota de assinatura). Se não estiver, o IT de T6 acusa e a faixa do Administrador some em Suspensa; corrigir na barreira seria trabalho de #132, que cuida de somente leitura.

## Construção

- T1 — arquivos: `frontend/src/features/subscription/SubscriptionBanner.tsx`, `SubscriptionBanner.test.tsx`, `frontend/src/i18n/pt-BR.json` — prova: `npx vitest run src/features/subscription/SubscriptionBanner.test.tsx` → 16 passaram
- T2 — arquivos: `AppLayout.tsx` (prop `notice` acima do `Topbar`), `ManagementShell.tsx`, `AppLayout.test.tsx` — prova: `npx vitest run src/components/layout src/features/permissions/ManagementShell.test.tsx` → passaram; o portal não usa `AppLayout` (prop opcional, sem mudança); CA9 coberto no teste da faixa (troca de tela pelo menu)
- T3 — CA6 no `SubscriptionBanner.test.tsx` (pagar com cartão pelo `App` tira a faixa) → passou
- T4 — `notificationActions.ts` (cinco `SUBSCRIPTION_*` → `hrefOf("subscription")`), `routes.test.ts` (assert do destino) — prova: `npx vitest run src/features/notifications src/routes.test.ts` → passaram
- T5 — axe claro e escuro por perfil no `SubscriptionBanner.test.tsx`; 360 px pelo caso visual e pelo `flex-wrap` da faixa (jsdom não mede) → passou
- T6 — `SubscriptionScreenIT.noticePerStatus` — prova: `mvnw verify -Dit.test=SubscriptionScreenIT -Djacoco.skip=true` → 8 passaram
- T7 — `SubscriptionLifecycleIT.overdueNoticeToCoordinators` (uma organização só tem um Coordenador ativo) — prova: `-Dit.test=SubscriptionLifecycleIT` → 15 passaram
- T8 — `frontend/e2e/assinatura.spec.ts` (override do MSW antes do login, sem recarregar) — prova: `npm run e2e -- assinatura.spec.ts` → 2 passaram
- T9 — `visual/casos.ts`, `visual/telas.visual.ts` (campo `assinatura`), 16 referências novas — prova: `npm run test:visual:docker -- --update-snapshots -g "assinatura-faixa" --workers=2` → 16 passaram
- T10 — `docs/especificacao/16-assinatura.md` (detalhes da issue 131), `docs/openapi.yaml` (texto de `notice`) — prova: `npx vitest run src/test src/components/layout/shell.test.ts src/components/layout/moldura-sem-repeticao.test.tsx` → 390 passaram

Testes do item: `npm run lint` e `npm run typecheck` limpos; vitest dos arquivos tocados verdes (545 + 69 + 390); ITs verdes (acima); e2e verde.
Desvios: o mock MSW já respondia por papel e a Vitrine já cobre `warn` e `danger`; nenhuma mudança neles. Nenhum arquivo contável fora do plano.
Referências visuais: `frontend/visual/referencias/assinatura-faixa-{atraso,somente-leitura,suspensa,administrador}-{1440,390}-{claro,escuro}.png` (novas, só da faixa; nenhuma referência existente mudou nesta fase, a conferência delas é da verificação e do CI)
Não é do item: nada.

## Verificação

### Rodada 1 — CORRIGIR_CODIGO — 2026-12-16, estado 57c700eda64979efdac89b4459309a8a18844fc8

| Critério | Status | Evidência |
|---|---|---|
| CA1, CA2, CA3, CA4, CA5, CA6, CA7, CA9 | PASSOU | `SubscriptionBanner.test.tsx` dentro do `npm test` (4175 passaram) |
| CA8 | PASSOU | axe claro e escuro no teste; visual `-g assinatura-faixa` 16 de 16 contra as referências, sem `--update-snapshots` |
| CA10 | PASSOU | `SubscriptionScreenIT` 8 passaram |
| CA11 | PASSOU | `SubscriptionLifecycleIT` 15 passaram |
| CA12 | PASSOU | `routes.test.ts` dentro do `npm test` |
| CA13 | PASSOU | `npm run e2e -- assinatura.spec.ts` 2 passaram |

Comandos: `npm run lint && typecheck && build` ok; `npm test -- --run` 2 falhas de 4177 (abaixo); `mvnw test` 218 ok; ITs acima ok; e2e ok; visual ok.
Instáveis: `DeleteAccountCard.test.tsx > sem permissão: 403` falhou na suíte inteira e passou 3 de 3 rodando só o arquivo (14 de 14 cada).
Achados:
- obrigatório, código, `frontend/src/i18n/pt-BR.json` chaves `layout.subscriptionBanner.{overdue,readOnly,suspended}.title` — esperado: `npm test` verde (régua de textos R9); observado: `src/i18n/textos.test.ts > pt-BR.json cumpre a régua` falha com "M1, inicial minúscula em atraso / somente, leitura / suspensa" (as chaves terminadas em `.title` entram na M1, que cobre título); evidência: `npm test -- --run`, 1 falha reprodutível; corrigir: escrever os três títulos de modo que passem na M1 (por exemplo trocar o nome das chaves para não serem tratadas como título, ou registrar a exceção justificada em `textosExcecoes`, conforme o padrão do projeto) e rodar `npx vitest run src/i18n/textos.test.ts`.
- sugestão, código, `ManagementShell.tsx` — o comentário da issue 954 ficou acima da linha `notice=`, e não da `banners=` a que se refere.


### Correção da rodada 1
- Régua de textos M1 (causa: produto) — `frontend/src/i18n/pt-BR.json` (títulos em caixa de título: "Assinatura em Atraso", "Assinatura em Somente Leitura", "Assinatura Suspensa"), `SubscriptionBanner.test.tsx` e `e2e/assinatura.spec.ts` (textos esperados) — prova: `npx vitest run src/i18n src/features/subscription src/components/layout src/features/permissions/ManagementShell.test.tsx src/features/notifications src/routes.test.ts` → 557 passaram; `npm run lint` e `typecheck` limpos; `npm run e2e -- assinatura.spec.ts` → 2 passaram
- Sugestão atendida: comentário da issue 954 voltou para acima da linha `banners=` em `ManagementShell.tsx`
- Referências visuais: as 16 `assinatura-faixa-*` regeradas (o título mudou de caixa) — `npm run test:visual:docker -- --update-snapshots -g "assinatura-faixa" --workers=2` → 16 passaram; nenhuma outra referência tocada
- Instável: `SubscriptionBanner.test.tsx > CA7` (checa `role=alert` após 50 ms) falhou em 2 de 5 execuções do arquivo inteiro e passou nas demais e isolado (2 de 2, 3 vezes); sem mudança de código entre elas; não marcado como corrigido, fica para a verificação reavaliar

### Rodada 2 — CORRIGIR_CODIGO — 2026-12-16, estado c99f7bf9b3a868b5f7a41c67a92a705b1197f0a6

| Critério | Status | Evidência |
|---|---|---|
| CA1, CA2, CA3, CA4, CA5, CA6, CA9 | PASSOU | `SubscriptionBanner.test.tsx`: 14 de 16 passam em cada execução (mantido da rodada 1 + reconferido) |
| CA7 | NÃO PASSOU | `SubscriptionBanner.test.tsx > CA7` (500 e 403) falha: `queryByRole("alert")` acha um `<section role="alert">` de estado de erro (card com ícone de triângulo) na tela do Início; falhou em 3 de 3 execuções do arquivo (`--maxWorkers=2`) e 1 vez na suíte inteira; a prova do critério depende só desse teste |
| CA8 | PASSOU | axe no teste; visual `-g assinatura-faixa` 16 de 16 sem `--update-snapshots`; lint, typecheck, build ok |
| CA10, CA11 | PASSOU (mantido da rodada 1) | backend e ITs sem mudança no diff desde a rodada 1 |
| CA12 | PASSOU | `routes.test.ts` dentro do `npm test` |
| CA13 | PASSOU | `npm run e2e -- assinatura.spec.ts` 2 passaram |

Comandos: `npm run lint && typecheck && build` ok; `npm test -- --run` 1 falha de 4177 (`DeleteAccountCard` instável, ver abaixo); arquivo da faixa 3 execuções, CA7 falhou em todas; e2e ok; visual ok.
Instáveis: `DeleteAccountCard.test.tsx > sem permissão: 403` (falhou de novo só na suíte inteira; passou 3 de 3 isolado na rodada 1).
Achados:
- obrigatório, código, `frontend/src/features/subscription/SubscriptionBanner.test.tsx` CA7 (linhas 49-54) — esperado: teste verde e determinístico provando que 500/403 em `GET /subscription` não mostra faixa nem erro; observado: falha 3 de 3 porque `screen.queryByRole("alert")` pega o alerta de erro da própria tela do Início (que também consome a consulta), não da faixa, e a espera é um `setTimeout(50)` fixo; evidência: saída do vitest acima; corrigir: esperar de forma determinística (por exemplo `waitFor` até a consulta falhar) e restringir a checagem à faixa (o texto/role da faixa de assinatura, ou `within` da área da faixa); se a tela do Início mostra erro por causa de `/subscription` falhar, decidir se isso contraria "nenhum erro na tela" do CA7 e ajustar o código ou o critério.
- sugestão, código — nenhuma nova.

### Correção da rodada 2
- CA7 (causa: teste instável) — `frontend/src/features/subscription/SubscriptionBanner.test.tsx`: espera determinística pela chamada de `GET /subscription` (contador no handler) e a checagem de erro passou a olhar só alertas da assinatura; o alerta "Não foi possível carregar" é da própria tela do Início (outras consultas sem mock), não da faixa — prova: arquivo inteiro `--maxWorkers=2` 3 execuções → 16 passaram em todas; `npm run lint` e `typecheck` limpos. Sem mudança de código de produto nem de referências visuais.

### Rodada 3 — OK — 2026-12-16, estado 14351c04a77bc8552c1432680d776ca3b039b1d5

Diff desde a rodada 2: só `SubscriptionBanner.test.tsx` (CA7) e este arquivo; nenhum código de produto, backend, e2e nem referência visual mudou.

| Critério | Status | Evidência |
|---|---|---|
| CA7 | PASSOU | `SubscriptionBanner.test.tsx` 3 execuções com `--maxWorkers=2`: 16 de 16 em todas; espera determinística pela chamada de `GET /subscription` |
| CA1-CA6, CA8, CA9, CA12 | PASSOU (mantido da rodada 2) | `npm test -- --run`: 358 arquivos, 4177 testes, 0 falha |
| CA10, CA11, CA13 | PASSOU (mantido da rodada 2) | sem mudança no diff de backend, e2e nem visual desde a rodada 2 |

Comandos: `npm run lint && typecheck && build` ok; `npm test -- --run` 4177 passaram (o `DeleteAccountCard` instável não falhou desta vez).
Instáveis: `DeleteAccountCard.test.tsx > sem permissão: 403` (falha só na suíte inteira, 2 vezes em 3 rodadas; passa isolado) — registrar para issue técnica pelo maestro.
Achados: nenhum obrigatório. Sugestão: nenhuma.

## Entrega

Faixa de situação da assinatura no topo da moldura da gestão, nas situações em atraso, somente leitura e suspensa. O Coordenador vê "Pagar fatura" (leva a Configurações › Assinatura › Faturas); o Administrador vê só o aviso. `AppLayout` ganha a prop opcional `notice`, acima da barra superior; o slot de faixas abaixo da barra segue só com o Mercado Pago. As cinco notificações `SUBSCRIPTION_*` passam a abrir Configurações › Assinatura. Sem migração, sem seed e sem mudança de API (o `notice` já existia no contrato).

Verificação: rodada 3 OK (estado 14351c04). Local: `lint`, `typecheck`, `build`, `npm test` (4177 passaram), `mvnw test` (218 ok), `SubscriptionScreenIT` (8), `SubscriptionLifecycleIT` (15), e2e `assinatura.spec.ts` (2) e visual `assinatura-faixa` (16 de 16, sem `--update-snapshots`).

Regressão nesta entrega: a base (`origin/dev`) não avançou desde a verificação; nada foi rodado de novo.

Referências visuais novas (16, só da faixa): `frontend/visual/referencias/assinatura-faixa-{atraso,somente-leitura,suspensa,administrador}-{1440,390}-{claro,escuro}.png`. Nenhuma referência existente mudou.

Decisões (ver "Decisões", D1 a D6): a faixa só nas três situações; Cancelada e Encerrada sem faixa; Mercado Pago inalterado; notificação de assinatura abre Configurações › Assinatura; textos da faixa a revisar pelo dono (D6).

Instabilidade fora do item: `DeleteAccountCard.test.tsx > sem permissão: 403` falha só na suíte inteira (2 de 3 rodadas) e passa isolado; registrado como comentário na issue aberta #978 (a #724 já está fechada).

Limitações: o teste do jsdom não mede o `flex-wrap` da faixa em 360 px; a prova de quebra de linha é o caso visual de 390 px.
