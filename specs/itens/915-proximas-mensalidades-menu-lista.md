# 915 — Próximas mensalidades: a Prévia da geração fica, com nome novo, no menu Financeiro e no padrão de Lista

Origem: issue #915 (Sprint 11.6, depois de #891; decisão do dono de 13/12/2026), RF-COB-03, RN-COB-02, RN-COB-04. Branch: `item/915-proximas-mensalidades-menu-lista`.
Tempos: especificar 3 · construir 113 (4 rodadas de correção) · verificar 218 (regressão 204, 5 rodadas) · entregar 5 (3 rodadas)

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

### Correção da entrega
Causa: produto (cobertura de linhas do item) e teste instável (e2e de Segurança). CI pegou o que o local não pegou: `test:cov`, 2 linhas de `ChargePreviewPage.tsx` sem teste.
- `ChargePreviewPage.test.tsx` (CA7): clique na linha do dia (fora do link) e "Limpar" na etiqueta. Prova: `vitest run src/features/charges --coverage` → 159 passaram, `ChargePreviewPage.tsx` com 100% das linhas (a única linha sem cobrir nesse recorte é de `CancelNextDialog.tsx`, coberta na suíte inteira do CI).
- `e2e/duas-etapas.spec.ts:64` (rolagem a 360 px): instável, fora do item, sem mudança. Medição logo após `setViewportSize`, antes de a moldura virar a de celular. No branch: falhou 1 vez localmente (264 px) e depois passou 8 de 8; na `origin/dev` limpa (worktree temporária): 1 falha em 8 (240 px). Vale a regra 3 de "Autonomia" (rodar de novo; repetindo, issue `técnica`).
- Conflito com a base: a `dev` trouxe a #917 (referências de Planos). Mesclada no commit `Merge origin/dev into item/915`, com as referências `plano*` regeradas sobre a tela nova (`test:visual:docker -- --update-snapshots -g "planos|plano-"` → 20 passaram); só as de 1440 px diferem da `dev`, pelo item novo no menu.
Testes do item: `vitest run` de tela, `src/test`, `src/i18n`, rotas, menu e MSW → 196 passaram; `lint` e `typecheck` sem erro; `e2e:full -- e2e/cobrancas.spec.ts` → 8 passaram. O ajuste do teste e este arquivo estão sem commit.
- Conflito com a base, segunda vez (PR #1052): a `dev` trouxe a #900 (matrícula). Mesclada no commit `Merge origin/dev into item/915`, sem conflito e sem número repetido (`numeracao.sh` passou). Depois da mesclagem: `lint` e `typecheck` sem erro; `vitest run` de `features/charges`, `buildMenu`, `src/test`, `src/i18n`, rotas e MSW do item → 34 arquivos, 333 testes passaram; `e2e:full -- e2e/cobrancas.spec.ts` → 8 passaram.

### Correção da entrega (segunda, PR #1052)
Causa: produto (cobertura de linhas do item) e conflito com a base. CI pegou o que o local não pegou: `test:cov`, linha 44 de `CancelNextDialog.tsx` (fechar a janela com Esc) sem teste em `src/features/charges/**`; a rodada 4 a dava como coberta fora da pasta, e não estava.
- `ChargePreviewPage.test.tsx` (CA9): Esc fecha a janela sem gravar de novo. Prova: `vitest run src/features/charges --coverage` → 164 passaram, 100% das linhas de `features/charges`.
- `origin/dev` (#799, #916, #795 e outras) mesclada no commit `Merge origin/dev into item/915`. Conflitos em `10-cobrancas.md` (RF-COB-01: texto da `dev` com Próximas mensalidades no menu), `buildMenu.test.ts` e `routes.redirects.test.tsx` (ordem com os dois itens novos). Menu Financeiro agora: Cobranças, Próximas mensalidades, Atrasos, Recebimentos, Contas a pagar (#795), Planos, Benefícios. `numeracao.sh` passou.
Testes do item: `lint` e `typecheck` sem erro; `vitest run` de `buildMenu`, rotas, MSW do item, `components/layout`, `src/i18n` e `src/test` → 589 passaram; `GenerationPreviewIT` e os dois testes de contrato → saída 0; `e2e:full -- e2e/cobrancas.spec.ts` → 9 passaram.
Referências visuais: conflitos nas imagens resolvidos regerando (`test:visual:docker -- --update-snapshots -g "cobranc|planos?[- ]|beneficios?[- ]|contas-a-pagar" --workers=2` → 172 passaram): as de 1440 px do grupo Financeiro, pelo item novo no menu, e as 390 px de `cobrancas-previa*`. Este arquivo e o ajuste do teste estão sem commit.

## Verificação

### Rodada 1 — CORRIGIR_CODIGO — 23/12/2026, estado b12c3ad3e6f052b0ce9e7190d64ca9636cd85bfd

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `routes.redirects.test.tsx` (ordem do grupo Financeiro, com e sem item por permissão); referências com o menu na ordem de R1 |
| CA2 | PASSOU | e2e `cobrancas.spec.ts` (endereço antigo, moldura, item marcado) e `ChargePreviewPage.test.tsx` |
| CA3 | PASSOU | `GenerationPreviewIT` 5 de 5 |
| CA4 | PASSOU | `GenerationPreviewIT` (`allUnits`; 403, 401, fora do alcance e outra organização em `rules`) |
| CA5 | PASSOU | `GenerationPreviewIT.skippedReasons`; `chargePreview.msw.test.ts` |
| CA6 | PASSOU | `ChargePreviewPage.test.tsx` e referência `cobrancas-previa-1440-claro` (ver achado de R1 na coluna Vencimento) |
| CA7 | PASSOU | testes de tela e e2e (`?dia=N`, etiqueta, ficha) |
| CA8 | PASSOU | testes de tela e referência `cobrancas-previa-nao-cobrados` |
| CA9 | PASSOU | testes de tela ("⋯", ordem das ações, recarga, só leitura) |
| CA10 | PASSOU | testes de tela (estados, 360 px, axe nos dois temas) e e2e a 360 px |
| CA11 | PASSOU | `10-cobrancas.md` (RF-COB-01, RF-COB-03, RN-COB-02) e decisão 80 lidos no diff |

Comandos:
- `./backend/mvnw -f backend/pom.xml test` (inclui o contrato) → BUILD SUCCESS.
- `verify -Dit.test=GenerationPreviewIT -Djacoco.skip=true` → 5 de 5.
- `npm run lint`, `typecheck`, `build` → sem erro.
- `npm test` (suíte rápida inteira) → **não rodou até o fim**: passou de 18 min sem resumo, com outros agentes rodando testes na máquina; encerrei só os processos desta fase (PID 5736 e filhos).
- `vitest run src/features/{charges,search,shell} src/components src/test src/i18n src/routes src/mocks/{chargePreview,billing}.msw.test.ts --maxWorkers=2` → 113 arquivos, 1141 testes passaram.
- `npm run e2e:full -- e2e/cobrancas.spec.ts` → 8 passaram.
- `npm run test:visual:docker -- -g "cobranc|planos?-|beneficios?-|contas-a-pagar" --workers=2` → 140 passaram (`cobrancas*`, `cobranca-*`, `beneficio-*`, `plano-*`, `contas-a-pagar*`, incluídas `cobrancas-previa`, `-alunos`, `-nao-cobrados`).
- `npm run test:visual:docker -- -g "(planos|beneficios) " --workers=2` → 8 passaram.

Achados:
- obrigatório, código, `frontend/src/features/charges/ChargePreviewRows.tsx` (`DayLink`) e `pt-BR.json` `charges.preview.dayLabel` — esperado: R1 ("uma coluna, uma informação") e R2 ("nada repetido"), que o AGENTS.md manda conferir; observado: a coluna Vencimento mostra "Dia 10 · gera em 01/11", duas informações, e a data de geração é sempre o dia 1º, igual em todas as linhas; evidência: referência `cobrancas-previa-1440-claro.png`; corrigir: a célula (e o título do cartão no celular) mostra só o vencimento ("Dia 10"); se a data de geração precisar aparecer, uma vez só (ex.: linha de apoio do "Total Previsto"); ajustar os testes e regerar só as referências `cobrancas-previa*` que mudarem.
- obrigatório, código, `docs/especificacao/99-de-para-codigos.md` (linha `G:RF-MEN-07`) e `99-de-para.md` (linha "14 Mensalidades") — esperado (R10): a especificação registra que a tela fica; observado: as duas ainda dizem "sem prévia; RF-COB-03 saiu em 09/12/2026"; evidência: `grep -ri prévia docs/especificacao`; corrigir: dizer que RF-COB-03 é a tela Próximas mensalidades (13/12/2026).
- sugestão, código, `MonthlyGeneration.closed` — duas linhas encerradas do mesmo aluno e modalidade no mês corrente contariam duas vezes em "Não serão cobrados" (e repetiriam a chave da linha).
- sugestão, código, `GenerationPreviewIT.allUnits` — um caso sem `unitId` com dados em outra organização.

Para a entrega: a `dev` recebeu a #955, que também numerou uma decisão 80 em `decisoes-canvas.md`; ao trazer a `dev` (dá para fazer já nesta correção), a deste item passa para o próximo número livre.

### Correção da rodada 1
Causa: produto (coluna Vencimento) e especificação (de-para desatualizado).
- Coluna Vencimento e título do cartão mostram só "Dia N" (reusa `charges.preview.dayChip`; saiu `dayLabel`). A data de geração não é repetida na tela. Arquivos: `ChargePreviewRows.tsx`, `pt-BR.json`, `ChargePreviewPage.test.tsx`. Prova: `vitest run ChargePreviewPage.test.tsx src/i18n src/test routes.test.ts routes.redirects.test.tsx chargePreview.msw.test.ts billing.msw.test.ts` → 178 passaram; `npm run lint` e `typecheck` sem erro; `npm run e2e:full -- e2e/cobrancas.spec.ts` → 8 passaram.
- `99-de-para-codigos.md` (`G:RF-MEN-07`) e `99-de-para.md` (linha 14) dizem que RF-COB-03 é a tela Próximas mensalidades.
- `origin/dev` (#955) mesclada com o commit `Merge origin/dev into item/915`; a decisão deste item em `decisoes-canvas.md` passou de 80 para **81**.
Referências visuais: `npm run test:visual:docker -- --update-snapshots -g cobrancas-previa --workers=2` → 12 passaram; mudaram só as 4 `cobrancas-previa-{1440,390}-{claro,escuro}.png`.
Sugestões opcionais da rodada 1 (duplicidade em `closed`, caso extra de isolamento): não feitas.

### Rodada 2 — CORRIGIR_CODIGO — 23/12/2026, estado 713c4a13faa1405cae62df46fb0582e0d2eb4fbe

Achados da rodada 1: os dois obrigatórios corrigidos (a coluna Vencimento mostra só "Dia N"; o de-para cita a tela). A decisão do canvas passou para 81 (a 80 é da #955).

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `routes.redirects.test.tsx` na suíte; o teste antigo de `buildMenu` não acompanhou a ordem nova (achado abaixo) |
| CA2 | PASSOU | e2e `cobrancas.spec.ts` 8 de 8 |
| CA3 | PASSOU | `GenerationPreviewIT` 5 de 5 |
| CA4 | PASSOU | `GenerationPreviewIT` 5 de 5 |
| CA5 | PASSOU | `GenerationPreviewIT` 5 de 5 |
| CA6 | PASSOU | testes de tela e casos `cobrancas-previa*` no visual |
| CA7 | PASSOU | testes de tela e e2e |
| CA8 | PASSOU | testes de tela e visual |
| CA9 | PASSOU | testes de tela |
| CA10 | PASSOU | testes de tela e e2e a 360 px |
| CA11 | PASSOU | especificação, `decisoes-canvas.md` (81) e `99-de-para*.md` conferidos |

Comandos:
- `./backend/mvnw -f backend/pom.xml test` → saída 0.
- `verify -Dit.test=GenerationPreviewIT -Djacoco.skip=true` → 5 de 5, BUILD SUCCESS.
- `npm run lint`, `typecheck`, `build` → sem erro.
- `npm test` em partes (`vitest run --shard=1/4`, `2/4`, `3/4`, `7/8`, `8/8`, que juntas são a suíte inteira; `4/4` passou do tempo máximo e foi refeito como `7/8` e `8/8`) → 394 arquivos, 1 teste falhou (`buildMenu.test.ts`), os demais passaram.
- `npx vitest run src/features/permissions/buildMenu.test.ts --maxWorkers=2`, 3 vezes → falhou nas 3 (1 de 8).
- `npm run e2e:full -- e2e/cobrancas.spec.ts` → 8 passaram.
- `npm run test:visual:docker -- -g "cobrancas-previa" --workers=2` → 12 passaram. As outras telas do grupo Financeiro não mudaram desde a rodada 1, onde passaram.

Achados:
- obrigatório, código, `frontend/src/features/permissions/buildMenu.test.ts` (caso "CA12 / CA19 / CA16 (#29)...", asserção na linha 51) — esperado: `npm test` verde; observado: o menu esperado não tem `upcomingCharges` entre `collections` e `overdue`; evidência: 3 falhas em 3 execuções, causada pelo item novo no menu (R1); corrigir: acrescentar a entrada (`upcomingCharges`, `/cobrancas/proximas-mensalidades`, `menu.items.upcomingCharges`) nessa posição no esperado do teste e rodar o arquivo.

### Correção da rodada 2
Causa: produto (teste antigo do menu não acompanhou o item novo).
- `buildMenu.test.ts`: `upcomingCharges` entre `collections` e `overdue` no menu esperado. Prova: `vitest run buildMenu.test.ts ChargePreviewPage.test.tsx src/test src/i18n routes.test.ts routes.redirects.test.tsx chargePreview.msw.test.ts billing.msw.test.ts --maxWorkers=2` → 22 arquivos, 186 testes passaram; `npm run lint` e `typecheck` sem erro. Sem mudança de tela, de referência visual ou de back-end.

### Rodada 3 — OK — 23/12/2026, estado 7e6afcb0de0a5f4804ec44bfd4cc23040190ecc5

Achado da rodada 2: corrigido (`buildMenu.test.ts` espera `upcomingCharges` entre `collections` e `overdue`; passa na suíte). Desde a rodada 2 mudaram só essa linha do teste e este arquivo.

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `buildMenu.test.ts` e `routes.redirects.test.tsx` na suíte |
| CA2 | PASSOU | e2e `cobrancas.spec.ts` 8 de 8 |
| CA3, CA4, CA5 | PASSOU | `GenerationPreviewIT` 5 de 5 |
| CA6, CA8 | PASSOU | testes de tela na suíte e visual `cobrancas-previa*` |
| CA7 | PASSOU | testes de tela e e2e |
| CA9 | PASSOU | testes de tela na suíte |
| CA10 | PASSOU | testes de tela e e2e a 360 px |
| CA11 | PASSOU | mantido da rodada 2 |

Comandos:
- `./backend/mvnw -f backend/pom.xml test` → 226 testes, BUILD SUCCESS.
- `verify -Dit.test=GenerationPreviewIT -Djacoco.skip=true` → 5 de 5, BUILD SUCCESS.
- `npm run lint`, `typecheck`, `build` → sem erro.
- `npm test` em partes (`vitest run --shard=1/8` a `8/8 --maxWorkers=2`, que juntas são a suíte inteira) → 394 arquivos, 4545 testes passaram.
- `npm run e2e:full -- e2e/cobrancas.spec.ts` → 8 passaram.
- `npm run test:visual:docker -- -g "cobrancas-previa" --workers=2` → 12 passaram (`cobrancas-previa`, `-alunos`, `-nao-cobrados`, 1440 e 390, claro e escuro). As outras telas do grupo Financeiro não mudaram desde a rodada 1.

Achados: nenhum obrigatório.
- sugestão: seguem as duas da rodada 1 (duplicidade em `MonthlyGeneration.closed`; caso de isolamento sem `unitId`).
- sugestão, código, `buildMenu.test.ts` linha 43 — falta um espaço em `it_("overdue","/cobrancas/atrasados")`.

Para a entrega: a `dev` recebeu a #920 (mexe em `pt-BR.json`, `routes.ts`, `buildMenu.test.ts`, `handlers.ts` e `openapi.yaml`); a mesclagem simulada deste estado com `origin/dev` não acusa conflito.

### Rodada 4 — OK — 23/12/2026, estado 99e684901b48bd3f46864602de05b68a0066e133

Depois da correção da entrega (CI do PR #1052). Desde a rodada 3 mudaram, do item, o teste do clique na linha e do "Limpar" (`ChargePreviewPage.test.tsx`) e este arquivo; o resto veio da `dev` (#917, #920, #900). A base do diff é a `origin/dev` atual (8cc5529b). `numeracao.sh` passou e a decisão 81 do canvas não se repete.

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `buildMenu.test.ts`, `routes.redirects.test.tsx`, `components/layout` |
| CA2 | PASSOU | e2e `cobrancas.spec.ts` 8 de 8 e `routes.test.ts` |
| CA3, CA4, CA5 | PASSOU | `GenerationPreviewIT` 5 de 5; MSW do item |
| CA6, CA8 | PASSOU | testes de tela e visual das telas |
| CA7 | PASSOU | testes de tela (inclui clique na linha e "Limpar") e e2e |
| CA9 | PASSOU | testes de tela |
| CA10 | PASSOU | testes de tela e e2e a 360 px |
| CA11 | PASSOU | mantido da rodada 2 |

Comandos:
- `npm run lint`, `typecheck`, `build`, `test:estrutura` → saída 0.
- `./backend/mvnw -f backend/pom.xml test` → 225 testes, BUILD SUCCESS.
- `verify -Dit.test=GenerationPreviewIT -Djacoco.skip=true` → 5 de 5.
- `vitest run src/features/charges --coverage` → 159 passaram; `ChargePreviewPage.tsx` e `ChargePreviewRows.tsx` com 100% das linhas (o que o CI reprovou está coberto). O limite de 100% nesse recorte acusa só a linha 44 de `CancelNextDialog.tsx`, sem mudança no item e coberta fora dessa pasta.
- `vitest run` de `buildMenu`, `routes`, `routes.redirects`, MSW do item, `components/layout` e `src/i18n` → 24 arquivos, 519 testes passaram.
- `vitest related` dos arquivos da tela passou de 10 min (saída 124), porque `App.tsx` puxa quase a suíte inteira; valem os testes próprios acima ("Como rodar teste local"), a suíte é do CI.
- `npm run e2e:full -- e2e/cobrancas.spec.ts` → 8 passaram.
- `npm run test:visual:docker -- -g "cobranc|planos?[- ]|beneficios?[- ]|contas-a-pagar" --workers=2` → 160 passaram, incluídas `cobrancas-previa`, `-alunos` e `-nao-cobrados`.

Achados: nenhum obrigatório.
- sugestão: seguem as das rodadas 1 e 3 (duplicidade em `MonthlyGeneration.closed`; caso de isolamento sem `unitId`; espaço em `buildMenu.test.ts`).
- Instáveis: nenhum nesta rodada (o `e2e/duas-etapas.spec.ts:64` da correção da entrega é de outra tela e não entra aqui).

### Rodada 5 — NAO_CONFERIDO — 23/12/2026, estado 861f823c60c65702c055fc4f24fd353a7580d5b0

Depois da 4ª rodada de correção (autorizada pelo dono na issue). Desde a rodada 4 mudaram, do item, o caso do Esc em `ChargePreviewPage.test.tsx` e este arquivo; o resto veio da `dev` (#799, #916, #795 e outras), com os conflitos conferidos (ordem do menu e RF-COB-01). `numeracao.sh` passou, a decisão 81 não se repete e a mesclagem simulada com `origin/dev` (e57e4e6b) não acusa conflito. Só não rodou parte do visual; nenhum defeito do item.

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `buildMenu.test.ts`, `routes.redirects.test.tsx`, `components/layout` |
| CA2 | PASSOU | e2e `cobrancas.spec.ts` 9 de 9 e `routes.test.ts` |
| CA3, CA4, CA5 | PASSOU | `GenerationPreviewIT` 5 de 5; MSW do item |
| CA6, CA7, CA8 | PASSOU | testes de tela (`features/charges` 164 de 164) e e2e; visual da tela: no CI do PR |
| CA9 | PASSOU | testes de tela, inclusive fechar "Cancelar Mensalidade" com Esc |
| CA10 | PASSOU | testes de tela e e2e a 360 px |
| CA11 | PASSOU | `10-cobrancas.md`, `15-*.md`, `99-de-para*.md` e decisão 81 relidos no diff |

Comandos:
- `npm run lint`, `typecheck`, `build`, `test:estrutura` → saída 0.
- `./backend/mvnw -f backend/pom.xml test` → 243 testes, BUILD SUCCESS.
- `verify -Dit.test=GenerationPreviewIT -Djacoco.skip=true` → 5 de 5.
- `vitest run src/features/charges --coverage` → 164 passaram, 100% das linhas (a linha 44 de `CancelNextDialog.tsx`, que o CI reprovou, está coberta).
- `vitest run` de `buildMenu`, `routes`, `routes.redirects`, MSW do item, `components/layout`, `src/i18n` e `features/search` → 26 arquivos, 546 testes passaram.
- `npm run e2e:full -- e2e/cobrancas.spec.ts` → 9 passaram.
- `npm run test:visual:docker -- -g "cobranc|planos?[- ]|beneficios?[- ]|contas-a-pagar" --workers=2` → **não rodou inteiro**: saída 124 (limite de 20 min da fila); 54 de 172 passaram, nenhum falhou (`contas-a-pagar*`, `cobrancas`, `cobrancas-totais*`, `cobrancas-selecao`). Não rodaram, entre outros, `cobrancas-previa*`, `planos`/`plano-*`, `beneficios`/`beneficio-*` e `cobranca-*`. Depois disso o Docker parou de responder (`docker info` com erro 500, `docker ps` sem resposta), e não repeti; não reiniciei o Docker por haver outros agentes na máquina, e não deu para conferir se sobrou container desta execução. O CI do PR é a prova (regra 2 de "Autonomia").

Achados: nenhum obrigatório.
- sugestão: seguem as das rodadas 1 e 3 (duplicidade em `MonthlyGeneration.closed`; caso de isolamento sem `unitId`; espaço em `buildMenu.test.ts`).
- Instáveis: nenhum.

## Entrega

- O que muda: a Prévia da geração vira a tela "Próximas mensalidades" (`/cobrancas/proximas-mensalidades`), no padrão de Lista: cartões de totais, três visões, dinheiro à direita, ficha com as ações, "⋯" e os quatro estados. O endereço antigo redireciona. O item aparece no menu Financeiro.
- Quem não vai ser cobrado passa a listar também o encerramento solicitado e a matrícula encerrada no mês (D2). O cartão "Não serão cobrados" filtra a lista (`?lista=nao-cobrados`).
- Verificado: `GenerationPreviewIT` 5 de 5; testes de tela e MSW; e2e `cobrancas.spec.ts` 8 de 8; visual `cobrancas-previa*` 12 de 12 (rodada 3, estado 7e6afcb0). Lint, typecheck e build sem erro.
- Base: `origin/dev` trouxe a #920 depois da rodada 3; a mesclagem não tem conflito e a regressão local não roda aqui ("Quem roda o quê"), a prova do conjunto é o CI do PR.
- Limitação: a #923 (Início que leva a esta tela) ainda não foi feita.
- Achados sugeridos e não corrigidos (rodada 3): duplicidade em `MonthlyGeneration.closed`; caso de isolamento sem `unitId`; espaço faltando em `buildMenu.test.ts` linha 43.

**Verificações do PR (#1052, SHA 8b888820, run 51341170637): falharam (`ci-gate` vermelho).**
- `frontend` (`npm run test:cov`): cobertura de linhas de `src/features/charges/**` em 99,69%, abaixo de 100%. Linhas novas do item sem teste em `ChargePreviewPage.tsx`: 157 (chip do filtro de dia na visão de linhas) e 196 (`onRowClick` da visão de dias).
- `e2e` (`npm run e2e:full`): `e2e/duas-etapas.spec.ts:64` ("contagem de códigos de reserva... a 360 px"), rolagem horizontal de 276 px em 360 px, falhou também no retry. A tela de segurança não é citada pelo item; não confirmado como linha de base (a run de `dev` 51301639638 falhou só no job `frontend`).
- Correção (entrega, depois do CI vermelho acima): o teste do clique na linha e do "Limpar" entrou em `ChargePreviewPage.test.tsx` (CA7), e a cobertura de `ChargePreviewPage.tsx` fica em 100% das linhas (rodada 4, estado 99e68490). O `e2e/duas-etapas.spec.ts:64` é a instabilidade já registrada na #1054, fora do item; o comentário com a nova ocorrência vai nessa issue.
- Terceira entrega (CI #1052 em c969d097 reprovado em `frontend`: cobertura de linhas de `src/features/charges/**` em 99,84%, a linha 44 de `CancelNextDialog.tsx`, o fechamento da janela pelo Esc): o teste do Esc entrou em `ChargePreviewPage.test.tsx` (CA9), e este commit leva esse arquivo junto com o arquivo do item, no mesmo PR #1052. Autorizado pelo maestro, com a rodada 5 contada como `NAO_CONFERIDO` (ambiente, Docker sem resposta; regra 2 de "Autonomia" e "Quem roda o quê"): o CI do PR é a prova do visual não conferido localmente e da regressão do conjunto.
- Rodada 5 registrada como `NAO_CONFERIDO` por ambiente, sem defeito do item; não é rodada de correção.
