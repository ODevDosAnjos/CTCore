# 915 — Próximas mensalidades: a Prévia da geração fica, com nome novo, no menu Financeiro e no padrão de Lista

Origem: issue #915 (Sprint 11.6, depois de #891; decisão do dono de 13/12/2026), RF-COB-03, RN-COB-02, RN-COB-04. Branch: `item/915-proximas-mensalidades-menu-lista`.
Tempos: especificar 3 · construir 58

## 1. Objetivo

A tela da Prévia da geração fica, com o nome "Próximas mensalidades", no menu Financeiro e no modelo de Lista: o Coordenador e o Administrador veem o que nasce no próximo dia 1º e quem não vai ser cobrado, e ajustam antes da geração.

Fora do escopo: a linha "Previsto para o dia 1º" no Início (#923, que liga a `hrefOf("upcomingCharges")`); bloqueio de modalidade por atraso (não existe no sistema); mudar a conta ou a tarefa de geração; mudar `ListPage`, `QueryPage`, `TotalsCards` ou o componente do menu lateral.

## 2. Requisitos

- R1: o menu Financeiro mostra, nesta ordem, Cobranças, Próximas mensalidades, Atrasos, Recebimentos, Planos, Benefícios, para quem tem `COLLECTIONS`.
- R2: a tela fica em `/cobrancas/proximas-mensalidades`, com título, migalhas, busca global e textos com o nome novo; `/cobrancas/previa` leva ao endereço novo.
- R3: a tela mostra o total e a quantidade do que nasce no próximo dia 1º, a diferença para o mês corrente e uma linha por dia de vencimento (quantidade, total, diferença).
- R4: a lista segue o seletor de unidade da moldura, inclusive "todas as unidades", sem seletor próprio na tela (D1).
- R5: clicar na linha do dia lista os alunos daquele dia; o dia vai no endereço e dá para voltar; cada aluno leva à ficha.
- R6: quem não vai ser cobrado aparece com o motivo: benefício integral, encerramento solicitado ou matrícula encerrada no mês corrente (D2).
- R7: quem tem `COLLECTIONS` completo continua podendo aplicar benefício e cancelar a mensalidade pela linha, no "⋯" (D3).
- R8: a tela segue o modelo de Lista e as regras R1 a R15: faixa de totais em cartões, dinheiro à direita, contagem no centro, quatro estados, 360 px, axe nos dois temas, sem texto de ajuda no rodapé.
- R9: a rota não grava nada e respeita organização, alcance e perfil.
- R10: a especificação e `docs/auditoria/decisoes-canvas.md` registram a decisão de 13/12/2026 (a tela fica).

## 3. Critérios de aceite

- CA1 (R1): dado o Coordenador ou o Administrador com `COLLECTIONS`, quando abre o grupo Financeiro, então vê os itens na ordem de R1; sem `COLLECTIONS`, o item não aparece.
- CA2 (R2): dado `/cobrancas/previa`, quando abre, então vai a `/cobrancas/proximas-mensalidades`, dentro da moldura, com "Próximas mensalidades" no título e no item marcado.
- CA3 (R3, R9): dado relógio fixo em 20/03/2027, unidade com dia 10, mensalidades de abril a nascer e as de março, quando chama `GET /billing/generation-preview`, então vêm mês abril, total, quantidade, o dia 10/04 com quantidade, total e o total de março; nada é gravado.
- CA4 (R4, R9): dado duas unidades com dias 5 e 10, quando o Coordenador chama sem `unitId`, então vêm dois dias em ordem de data, somados, e cada linha com o nome da unidade; dias iguais viram um só dia. O Administrador sem `unitId` só recebe as unidades dele; `unitId` fora do alcance ou de outra organização vem vazio; Professor, Aluno e Responsável 403; sem sessão 401.
- CA5 (R6): dado uma modalidade com benefício integral, uma com pedido de encerramento aberto, uma encerrada no mês corrente, uma encerrada antes dele e uma encerrada e rematriculada na mesma modalidade, quando carrega, então `skipped` traz só as três primeiras, com `FULL_BENEFIT`, `END_REQUESTED` e `MODALITY_ENDED`, e nenhuma delas entra no total.
- CA6 (R3, R8): dado a tela aberta, então há os cartões "Total previsto" (diferença para o mês corrente), "Mensalidades" e "Não serão cobrados", e a tabela por dia com as colunas Vencimento, Mensalidades, Total e Diferença.
- CA7 (R5): dado a tabela por dia, quando clica na linha do dia 10 (ou usa o link da linha pelo teclado), então o endereço traz `dia=10`, a tabela lista só os alunos do dia 10, há a etiqueta do filtro para voltar, e clicar no aluno abre `/alunos/:id`.
- CA8 (R6): dado o cartão "Não serão cobrados", quando clica, então o endereço traz `lista=nao-cobrados`, o cartão fica marcado (`aria-pressed`), a tabela mostra Aluno, Modalidade e Motivo (e Unidade em "todas"), com link à ficha; clicar de novo volta.
- CA9 (R7): dado `COLLECTIONS` completo e linha ajustável, quando abre o "⋯", então há "Aplicar benefício" e, por último em vermelho, "Cancelar mensalidade"; confirmar recarrega a tela. Só leitura ou linha não ajustável não tem o "⋯".
- CA10 (R8): dado carregando, sem nada a gerar, erro e 403, então aparece o estado correspondente; com zero mensalidades e alguém não cobrado, o cartão "Não serão cobrados" continua acessível; a 360 px não há rolagem lateral e o axe não acusa violação nos dois temas.
- CA11 (R10): dado a especificação e `decisoes-canvas.md`, quando lidas, então RF-COB-01, RF-COB-03, RN-COB-02 e a entrada nova dizem que a tela existe como "Próximas mensalidades", sem afirmar que a prévia saiu.

## 4. Plano técnico

- Dados: não muda (sem migração).
- API (`docs/openapi.yaml` e MSW junto), `GET /billing/generation-preview`:
  - `unitId` passa a opcional. Ausente: todas as unidades ativas da organização (Coordenador) ou as ativas do alcance (Administrador). Fora do alcance: vazio, como hoje.
  - `days` agrupado por `dueOn` entre unidades, em ordem de data; `previousTotalCents` do dia = soma do mês corrente das unidades daquele dia; `previousMonthTotalCents` = soma de todas as consultadas.
  - `GenerationPreviewLine` e cada `skipped` ganham `unit` (nome).
  - `skipped.reason`: `FULL_BENEFIT`, `END_REQUESTED`, `MODALITY_ENDED`; `OVERDUE_BLOCK` sai da descrição do contrato.
- Back-end, `billing/MonthlyGeneration.java`, método `preview`: laço pelas unidades reusando `plan(...)` (hoje, fuso e dia são por unidade); consulta própria para os dois motivos novos: `em.status = 'ACTIVE'` com `Charges.closing("em")` (e ponteiro nulo ou `<= ref`) e `em.status = 'ENDED'` com `ended_at` no mês corrente no fuso da unidade, sem outra `enrollment_modality` ACTIVE do mesmo aluno e modalidade. `plan`, `runUnit` e `cancelNext` não mudam. `billing/ChargeController.java`, método `preview`: `@RequestParam(required = false) UUID unitId`.
- Interface:
  - `routes.ts`: `m("upcomingCharges", "/cobrancas/proximas-mensalidades", "COLLECTIONS", "finance", "CalendarClock")` logo depois de `collections`; `chargePreview` vira `redirect` para ela. `App.tsx`: tela em `upcomingCharges`. `components/layout/icons.ts`: `CalendarClock`. `pt-BR.json`: `menu.items.upcomingCharges`, palavras da busca global (junto de `dailyReceipts`), título "Próximas Mensalidades".
  - `features/charges/ChargePreviewPage.tsx`: vira `ListPage` (modelo da `OverduePage`: `summary` com `TotalsCards`, `keepSummary`, `version` para recarregar após ação, `filterKeys=["dia","lista"]`, `onRowClick`, etiqueta em `belowBar`). `fetchPage` chama a rota uma vez, escolhe as linhas pela visão e fatia pela página no cliente; busca por nome do aluno só nas visões de alunos (no cliente); na visão por dia sem busca. A unidade vem de `useSelectedUnit`; sai o `Select`.
  - Visões: por dia (Vencimento com link para `?dia=N`, Mensalidades no centro, Total e Diferença à direita); alunos do dia (Aluno, Unidade só em "todas", Modalidade, Plano, Desconto, Valor, "⋯" com `RowMenu`); não cobrados (Aluno, Unidade só em "todas", Modalidade, Motivo). Cartões em 360 px pela prop `cards`.
  - `ChargePreviewRows.tsx`: fica só com as células, cartões e ações (saem as tabelas próprias, o expandir e a nota). `useChargePreview.ts` e `types.ts`: `unitId` opcional e campo `unit`. `CancelNextDialog` e `GrantBenefitDialog` reusados sem mudança.
  - `pt-BR.json`: `FULL_BENEFIT` vira "Benefício Integral"; saem `pickUnit`, `chooseUnit`, `viewStudents*`, `note`, `birth`, `byDay`, `OVERDUE_BLOCK` e o que mais ficar sem uso.
  - `mocks/handlers.ts` (`/billing/generation-preview`): mesmas regras.
- Segurança: permissão `COLLECTIONS` e alcance no servidor; filtro por `organization_id` em toda consulta, além do RLS; só leitura, sem CSRF nem auditoria; `dia` e `lista` só filtram no cliente (valor desconhecido mostra a visão por dia).
- Arquivos: os acima; testes `GenerationPreviewIT.java`, `routes.test.ts`, `routes.redirects.test.tsx` (ordem do menu), `ChargePreviewPage.test.tsx`, `mocks/chargePreview.msw.test.ts`, `mocks/billing.msw.test.ts`, `frontend/e2e/cobrancas.spec.ts`, `frontend/visual/casos.ts`; `docs/especificacao/10-cobrancas.md` (RF-COB-01, RF-COB-03, RN-COB-02), o `15-*.md` (RF-INI-01: a linha leva à tela) e `docs/auditoria/decisoes-canvas.md` (entrada nova, próximo número livre, substitui a 55 nesse ponto).
- Reuso: `ListPage`, `TotalsCards`, `RowMenu`, `Moved`, `useSelectedUnit`, `Charges.closing`, `MonthlyGeneration.plan`.
- Riscos: item novo no menu muda as referências desktop das telas do grupo Financeiro (o grupo aberto); #917 (Planos, em andamento) toca referências do mesmo grupo, e conflito se resolve regerando. `QueryPage` pode não mostrar o `summary` no vazio sem filtro (CA10): se for o caso, a tela trata sem mudar o modelo (ex.: total da visão por dia contando a linha, ou o vazio com o atalho). `GenerationPreviewIT` tem relógio fixo mas `ended_at = now()`: os casos novos gravam `ended_at` explícito.
- Telas que este item pode mudar: Próximas mensalidades; e, só pelo item novo no menu lateral, as referências desktop das telas do grupo Financeiro (Cobranças, Atrasos, Recebimentos, Planos, Benefícios, Contas a pagar).

## 5. Tarefas

- [x] T1: servidor e contrato: `unitId` opcional, agrupamento por dia, `unit`, motivos novos, OpenAPI; especificação e decisões do canvas — cobre CA3, CA4, CA5, CA11 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=GenerationPreviewIT -Djacoco.skip=true` e `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest'`
- [x] T2: MSW, tipos e hook conforme o contrato — cobre CA4, CA5 — prova: `cd frontend && npx vitest run src/mocks/chargePreview.msw.test.ts src/mocks/billing.msw.test.ts`
- [x] T3: rota, menu, redirecionamento, ícone e textos do nome novo — cobre CA1, CA2 — prova: `cd frontend && npx vitest run src/routes.test.ts src/routes.redirects.test.tsx src/components/layout`
- [x] T4: tela no modelo de Lista (cartões, três visões, ficha, "⋯", estados) e remoção dos textos sem uso — cobre CA6–CA10 — prova: `cd frontend && npx vitest run src/features/charges/ChargePreviewPage.test.tsx && npm run lint && npm run typecheck`
- [x] T5: e2e (menu, endereço antigo, linha do dia até a ficha, moldura, 360 px e axe) — cobre CA2, CA7, CA10 — prova: `cd frontend && npm run e2e:full -- e2e/cobrancas.spec.ts`
- [x] T6: casos visuais (`cobrancas-previa`, `cobrancas-previa-alunos` com o clique na linha, e um dos não cobrados) e regerar as referências deles e as desktop do grupo Financeiro que o menu mudou, listadas no arquivo — cobre CA6, CA8 — prova: `cd frontend && npm run test:visual:docker -- --update-snapshots -g "cobrancas|planos|beneficios|contas" --workers=2` (conferir os nomes em `visual/casos.ts`)
- Etapas: 1 = T1–T2; 2 = T3–T4; 3 = T5–T6.

## 6. Decisões

- D1 (muda o comportamento): a tela funciona com "todas as unidades" (`unitId` opcional, coluna Unidade), como as outras listas; some o seletor solto e o vazio "Escolha uma unidade". Alternativa descartada: manter o seletor na tela (fora do modelo de Lista).
- D2 (muda o comportamento): "quem não vai ser cobrado" passa a listar, além do benefício integral, o encerramento solicitado (RN-COB-04) e a matrícula encerrada no mês corrente (a issue a cita; é quem sai do total em relação a este mês). Sem o histórico inteiro de encerradas. "Bloqueada" não entra: o sistema não tem bloqueio de modalidade. Substitui, na prévia, o "encerrada não aparece" da #651 para as do mês.
- D3: "Aplicar benefício" e "Cancelar mensalidade" continuam na linha, no "⋯"; a issue pede o caminho pela ficha, que também passa a existir. Alternativa descartada: tirar as ações que já funcionam.
- D4: a linha do dia filtra a própria lista (`?dia=N`) e "Não serão cobrados" é um cartão que filtra (`?lista=nao-cobrados`), no lugar do expandir e da segunda tabela. Alternativa: abas ou rota filha.
- D5: endereço `/cobrancas/proximas-mensalidades`; o antigo redireciona. Nomes internos (arquivos, `generation-preview`) não mudam.
- D6: fica só com `módulo: cobranças`, sem `sozinho` nem `módulo: base`: é uma linha no mapa de rotas, sem mudar o componente da moldura, como na #909.
- Suposição: #923 ainda não foi feita; ela é quem liga a linha do Início a esta tela.

## Construção

- T1: arquivos: `MonthlyGeneration.java`, `ChargeController.java`, `GenerationPreviewIT.java`, `docs/openapi.yaml`, `docs/especificacao/10-cobrancas.md` e `15-inicio-atencao-e-busca.md`, `docs/auditoria/decisoes-canvas.md` (decisão 80). Prova: `mvnw verify -Dit.test=GenerationPreviewIT -Djacoco.skip=true` → 5 testes passaram; `mvnw test -Dtest='OpenApiContractTest,ContractRoutesTest'` → passou.
- T2: arquivos: `mocks/handlers.ts`, `mocks/chargePreview.msw.test.ts`, `features/charges/types.ts`, `useChargePreview.ts`. Prova: `vitest run chargePreview.msw.test.ts billing.msw.test.ts` → 14 passaram.
- T3: arquivos: `routes.ts`, `App.tsx`, `components/layout/icons.ts`, `i18n/pt-BR.json`, `routes.test.ts`, `routes.redirects.test.tsx`. Prova: `vitest run routes.test.ts routes.redirects.test.tsx components/layout` → passou (após ajustar a ordem esperada do menu).
- T4: arquivos: `ChargePreviewPage.tsx`, `ChargePreviewRows.tsx`, `useChargePreview.ts`, `ChargePreviewPage.test.tsx`. Prova: `vitest run ChargePreviewPage.test.tsx` → 11 passaram; `npm run lint` e `npm run typecheck` sem erro; `vitest run src/test src/i18n src/features/{charges,search,shell} components/layout routes mocks` → 763 passaram.
- T5: arquivos: `frontend/e2e/cobrancas.spec.ts`; `ChargePreviewPage.tsx` e `pt-BR.json` (texto "Buscar aluno" na busca). Prova: `npm run e2e:full -- e2e/cobrancas.spec.ts` → 8 passaram. Segue o padrão de rotas e telas: `shell`, `noInternalAnchors` e `routePattern` verdes (`vitest run src/test`) e e2e da tela dentro da moldura.
- T6: arquivos: `frontend/visual/casos.ts` (casos `cobrancas-previa`, `cobrancas-previa-alunos`, `cobrancas-previa-nao-cobrados`; passo de clique em link) e as referências. Prova: `npm run test:visual:docker -- --update-snapshots -g cobrancas-previa --workers=2` → 12 passaram, sem nova mudança nas imagens. O `--update-snapshots` das telas do grupo Financeiro rodou antes, na sessão interrompida; a conferência delas sem `--update-snapshots` é da verificação.
Testes do item: `npx vitest run ChargePreviewPage.test.tsx src/test src/i18n routes.test.ts routes.redirects.test.tsx chargePreview.msw.test.ts billing.msw.test.ts` → 178 passaram; `npm run lint` e `npm run typecheck` sem erro. `GenerationPreviewIT` e contrato: ver T1 (back-end sem mudança desde então).
Referências visuais (80 arquivos): 12 da própria tela (`cobrancas-previa`, `-alunos`, `-nao-cobrados`, 1440 e 390, claro e escuro) e 68 de 1440 px do grupo Financeiro, pelo item novo no menu lateral: `cobrancas` (todas as variações `cobrancas-*`), `cobranca-*`, `planos`, `plano-*`, `beneficios`, `beneficio-*`, `contas-a-pagar*`. Comparação por pixel das 68 alteradas fora da prévia: fora da barra lateral só 8 têm diferença; conferidas por amostra (`planos-1440-escuro`, `contas-a-pagar-nova-1440-escuro`, `beneficio-conceder-1440-claro`), sem diferença visível (suavização de borda).
Arquivos contáveis: 18.
