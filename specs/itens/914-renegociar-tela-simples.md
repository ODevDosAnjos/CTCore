# 914 — Renegociar numa tela simples, mantendo as parcelas

Origem: issue #914 (P27 do plano de 10/12/2026; decisão 55 de `docs/auditoria/decisoes-canvas.md`; RN-COB-09, RF-COB-02). Branch: `item/914-renegociar-tela-simples`.
Tempos: especificar 2 · construir 23 (1 rodada de correção) · verificar 112 (regressão 107; 2 rodadas) · entregar 4

<!-- Fase 2: especificação. Escrita por `especificar`, que grava só as seções 1 a 6. -->

## 1. Objetivo

A renegociação sai da janela (aberta por cima da gaveta ou da lista) e vira uma tela no modelo Formulário, para a gestão alterar valor e vencimento ou dividir em até 6 parcelas vendo as parcelas. A regra não muda.

Fora do escopo: regra de renegociação, servidor, contrato, MSW, migração e seed; renegociar várias cobranças de uma vez (decisão 13); as outras janelas da cobrança.

Telas que este item pode mudar: a tela nova Renegociar (`/cobrancas/:id/renegociar`), no lugar da janela Renegociar. A gaveta da cobrança, o "⋯" da lista e o botão de Em atraso mudam só o que a ação "Renegociar" faz, sem mudança visual.

## 2. Requisitos

- R1: "Renegociar" (gaveta da cobrança, inclusive a da ficha do aluno, "⋯" da lista e linha de Em atraso) abre a tela `/cobrancas/:id/renegociar`, dentro da moldura e com trilha; a janela deixa de existir. (D1)
- R2: a tela permite alterar valor e vencimento (1 parcela) ou dividir o mesmo total em 2 a 6 parcelas mensais, com motivo da lista; o envio, o corpo de `POST /charges/renegotiate` e a divisão dos centavos ficam como hoje (RN-COB-09, RNF-47).
- R3: o texto "(Novo Valor e Vencimento)" não aparece em lugar nenhum (issue, RN-COB-09).
- R4: com 2 parcelas ou mais, as parcelas ficam à vista (número, vencimento e valor) (RN-COB-09). (D3)
- R5: a tela segue o modelo Formulário: blocos em cartões, revelados por ordem (R11), resumo visível desde o início (R12) e rodapé fixo com Cancelar e Renegociar. (D2)
- R6: Cancelar e o envio bem-sucedido voltam ao lugar de onde a pessoa veio, com os filtros; aberta direto pelo endereço, voltam à gaveta da cobrança. (D4)
- R7: a tela tem carregando, erro com "tentar de novo", sem permissão, não encontrada e "não pode ser renegociada" (cobrança que o servidor não libera); funciona a 360 px e passa no axe nos dois temas.

## 3. Critérios de aceite

- CA1 (R1): dada uma cobrança em aberto, quando a gestão escolhe "Renegociar" na gaveta, no "⋯" da lista ou em Em atraso (linha bloqueada), então o endereço vira `/cobrancas/<id>/renegociar`, a tela abre dentro da moldura com a trilha e nenhuma janela ou gaveta fica aberta.
- CA2 (R2): dada a tela com 1 parcela, quando muda o valor, informa vencimento e motivo e envia, então vai `{chargeIds, amountCents, firstDueOn, installments: 1, reason}` (sem `amountCents` se o valor não mudou) e aparece "Cobrança renegociada.".
- CA3 (R2, R4): dado total de R$ 160,00, quando escolhe 3 parcelas e 31/01/2099, então a prévia traz R$ 53,34, R$ 53,33 e R$ 53,33 em 31/01, 28/02 e 31/03, o campo de novo valor some e o envio vai sem `amountCents`.
- CA4 (R2, R5): sem vencimento, com vencimento anterior a hoje ou com valor zero, o bloco Motivo não aparece e Renegociar fica desabilitado; o vencimento passado mostra o erro no campo; sem motivo, Renegociar fica desabilitado; 400 de campo do servidor aparece no campo e a tela continua.
- CA5 (R3): as opções de parcelas são "1 parcela" e "2 parcelas" a "6 parcelas", iguais a 390 px e no computador; "(Novo Valor e Vencimento)" não está em `pt-BR.json`.
- CA6 (R5): ao abrir, aparecem o cartão da cobrança (aluno e referência, vencimento e valor), o das parcelas, o Resumo e o rodapé; o de Motivo só depois de parcelas, vencimento e valor válidos.
- CA7 (R6): vindo de `/cobrancas?...` ou `/cobrancas/atrasados?...`, Cancelar e o envio voltam a esse endereço; aberta direto, voltam a `/cobrancas/<id>`.
- CA8 (R7): cobrança sem `actions.renegotiate` mostra que não pode ser renegociada, sem formulário; 403, 404 e erro mostram o estado correspondente; a 360 px não há rolagem lateral e o axe passa nos dois temas.

## 4. Plano técnico

- Dados: não muda.
- API: não muda (`GET /charges/{id}` e `POST /charges/renegotiate` já servem; o servidor segue como barreira de permissão e isolamento, provados em `ChargeRenegotiationIT` e `ChargeActionsIsolationIT`).
- Interface:
  - `frontend/src/routes.ts`: `sub("chargeRenegotiate", "/cobrancas/:id/renegociar", "collections", "COLLECTIONS", { trail: "charges.renegotiate.title" })`, sem `parent`. `frontend/src/App.tsx`: entrada `chargeRenegotiate` em `screens`.
  - A criar `frontend/src/features/charges/RenegotiatePage.tsx`, movendo para ela o formulário e `previewInstallments` de `RenegotiateDialog.tsx` (apagado, junto com o teste, que vira `RenegotiatePage.test.tsx`). Carrega com `useChargeDetail(id)`; estados como em `features/students/StudentEditPage.tsx`; `useScreenTrail` (lista, "aluno · referência" com link para a gaveta, "Renegociar").
  - Blocos com `FormPage`, `FormCard` e `FormBlock` (`components/forms/FormPage.tsx`): "Cobrança Escolhida" (tabela atual sem a linha Total); "Parcelas" (select de 1 a 6, primeiro vencimento, novo valor só com 1, prévia só com 2 ou mais, já visível sem data, com traço no vencimento); "Motivo" (`ReasonSelect`) dentro de `FormBlock`; `SummaryBox` sempre visível. Saem o `ChoiceCards`, o `useBelowSm` e a frase de abertura.
  - Entrada: um `useOpenRenegotiate()` exportado pela tela, que navega com `state: { from: pathname + search }`; usado em `ChargePanel.tsx` (`chargeActions`), `ChargeRowMenu.tsx` (item do menu) e `OverdueRows.tsx` (`RowActions`). `ChargeActionDialogs` fica só com registrar e cancelar.
  - `frontend/src/i18n/pt-BR.json`, `charges.renegotiate`: `single` vira "1 parcela"; saem `effect`, `totalRow`, `how`, `howSingle`, `howSplit`, `splitOption`; entram o título e o texto de "não pode ser renegociada" e o nome do cartão Motivo, se não houver chave a reutilizar.
- Segurança: rota com a permissão `COLLECTIONS`; nada novo no servidor nem dado pessoal novo.
- Arquivos: além dos acima, `frontend/src/test/formModel.test.ts` (tela nova em `TELAS`), os testes `ChargePanel.test.tsx`, `ChargeRowMenu.test.tsx`, `OverduePage.test.tsx` e `routes.test.ts`, `frontend/e2e/cobrancas.spec.ts` e `frontend/visual/referencias/cobranca-renegociar-*.png`. O caso `cobranca-renegociar` de `frontend/visual/casos.ts` continua com os mesmos passos.
- Reuso: `FormPage`/`FormCard`/`FormBlock`, `useChargeDetail`, `renegotiateCharges`, `failureOf`, `useReference`, `useListTo`/`listSearch`, `useScreenTrail`, estados de `components/states`.
- Riscos: testes que esperam o diálogo "Renegociar" (os três citados) quebram e mudam junto; a prévia sem data não pode gerar data inválida.

## 5. Tarefas

- [x] T1: rota, `App.tsx`, `RenegotiatePage.tsx` com seu teste (no lugar do diálogo), textos e `formModel.test.ts` — cobre CA2, CA3, CA4, CA5, CA6, CA7, CA8 — prova: `cd frontend && npx vitest run RenegotiatePage formModel routes`
- [x] T2: apontar gaveta, "⋯" da lista e Em atraso para a tela e ajustar os testes — cobre CA1 — prova: `cd frontend && npx vitest run ChargePanel ChargeRowMenu OverduePage`
- [x] T3: e2e `@critical` em `cobrancas.spec.ts`: abrir pela gaveta, dentro da moldura, a 360 px, sem rolagem lateral, axe nos dois temas, renegociar com 1 e com 3 parcelas — cobre CA1, CA2, CA3, CA8 — prova: `cd frontend && npm run e2e -- cobrancas`
- [x] T4: regerar as referências `cobranca-renegociar` — não cobre critério: "Pronto quando" da issue pede — prova: `cd frontend && npm run test:visual:docker -- --update-snapshots -g "cobranca-renegociar" --workers=2`

## 6. Decisões

- D1 (muda o comportamento): a tela é um endereço próprio (`/cobrancas/:id/renegociar`), também para quem vem da ficha do aluno. Motivo: a issue pede o modelo Formulário, que é tela com trilha, e RNF-59 proíbe janela sobre gaveta. Alternativa: manter a janela mais simples.
- D2 (muda o comportamento): o Motivo aparece depois das parcelas válidas (R11 do design); sem janela de confirmação extra, porque o Resumo fica à vista antes do botão (R13). Alternativa: todos os campos de uma vez, com "Não / Sim, renegociar".
- D3 (muda o comportamento): o celular passa a ter o mesmo seletor de 1 a 6 parcelas, no lugar dos cartões "Como" e das opções com valor; a prévia só aparece com 2 ou mais (com 1, repetiria os campos, R2), e sai a linha Total repetida. Alternativa: manter a variante de celular.
- D4: a volta usa o endereço de origem passado na navegação; sem ele, a gaveta da cobrança. Alternativa: voltar sempre à lista.
- D5: saem a frase "Divida em até 6 parcelas ou mude valor e vencimento." (R5 do design: texto auxiliar não fica entre título e formulário) e o diálogo antigo; o Resumo mantém os textos atuais.

## Construção

- T1 — arquivos: `frontend/src/features/charges/RenegotiatePage.tsx` e `.test.tsx` (criados), `RenegotiateDialog.tsx` e `.test.tsx` (apagados), `src/routes.ts`, `src/App.tsx`, `src/i18n/pt-BR.json`, `src/test/formModel.test.ts` — prova: `npx vitest run RenegotiatePage formModel routes ChargePanel ChargeRowMenu OverduePage` → 7 arquivos, 168 testes passando
- T2 — arquivos: `ChargePanel.tsx`, `ChargeRowMenu.tsx`, `OverdueRows.tsx`, `ChargePanel.test.tsx`, `ChargeRowMenu.test.tsx`, `OverduePage.test.tsx` — prova: a mesma execução de T1 → passando
- T3 — arquivos: `frontend/e2e/cobrancas.spec.ts` (claro com 1 parcela, escuro com 3) — prova: `npm run e2e -- cobrancas` → 4 passed
- T4 — arquivos: `frontend/visual/referencias/cobranca-renegociar-{390,1440}-{claro,escuro}.png` — prova: `npm run test:visual:docker -- --update-snapshots -g "cobranca-renegociar" --workers=2` → 4 passed
Testes do item: `npm run lint` e `npm run typecheck` → sem erros; unitários e e2e como acima.
Desvios: `routes.test.ts` não precisou mudar; saíram as chaves `charges.renegotiate.errors.firstDueOn` e `errors.reason`, sem uso porque o botão fica desabilitado e o bloco Motivo só aparece com as parcelas válidas (D2); sem data, os erros de campo que sobram são vencimento passado, valor abaixo do mínimo e os do servidor.
Referências visuais: os 4 arquivos `cobranca-renegociar-*.png`.
Arquivos contáveis: 15.

## Verificação

### Rodada 1 — CORRIGIR_CODIGO — 2026-12-23, estado dd633cfe35f26fe798c71728ec00e8563052756e

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `ChargePanel.test` (914 CA1), `ChargeRowMenu.test` (914 CA1), `OverduePage.test` (linha bloqueada); e2e pela gaveta: URL, moldura, nenhum dialog |
| CA2 | PASSOU | `RenegotiatePage.test` CA2 (corpo com `amountCents`; sem `amountCents` provado no CA3 e na condição `amount !== original`); e2e com 1 parcela e "Cobrança renegociada." |
| CA3 | PASSOU | `RenegotiatePage.test` CA3 (53,34 / 53,33 / 53,33 em 31/01, 28/02, 31/03, sem `amountCents`); e2e com 3 parcelas |
| CA4 | PASSOU | `RenegotiatePage.test`, os dois casos CA4 |
| CA5 | PASSOU | `RenegotiatePage.test` CA5; um só `Select` em toda largura; busca por "Novo Valor e Vencimento" e pelo diálogo antigo em `src`, `e2e` e `visual` sem resultado |
| CA6 | PASSOU | referências 1440 e 390 abertas (cartões, Resumo, rodapé, sem Motivo); testes CA4 e CA5 |
| CA7 | PASSOU | `RenegotiatePage.test` CA7 (Cancelar com origem) e CA2 (direto, volta a `/cobrancas/c1`); envio e Cancelar usam a mesma função de volta |
| CA8 | PASSOU | `RenegotiatePage.test` CA8 (não liberada, 404, 403, 500); e2e a 360 px sem rolagem lateral e axe claro e escuro |

Comandos (em `frontend/`):
- `npm run lint`, `npm run typecheck`, `npm run build` → sem erros
- `npm test` → 392 arquivos, 4527 testes passando (937 s). A primeira execução passou de 20 min, com outra worktree rodando Vitest ao mesmo tempo, e foi encerrada (só o processo desta fase, PID 22500)
- `npx vitest run` dos testes do item, com rotas, moldura, âncoras, telasCanvas, tokens e baseComponentClasses → 20 arquivos, 918 passando
- `npm run e2e -- cobrancas` → 4 passed
- `npm run test:visual:docker -- -g "cobranca-renegociar" --workers=2`, sem atualizar → 390 claro, 390 escuro, 1440 claro e 1440 escuro passaram

Segue o padrão de rotas e telas: `shell`, `noInternalAnchors` e `routePattern` verdes e e2e da tela abrindo dentro da moldura.

Regras de tela R1 a R15: R2 reprova (abaixo); nas demais, sem achado obrigatório (R4 e R14 não se aplicam).

Instáveis: `PortalStates.test.tsx`, "/conta?aba=meus-dados > sem permissão no 403, sem dado da resposta": 1 falha na execução encerrada (máquina carregada); passou 3 de 3 no arquivo sozinho e na suíte completa seguinte. Fora do item.

Achados:
- obrigatório, código, `frontend/src/features/charges/RenegotiatePage.tsx` (três `FormCard`) — esperado: R2, nada repetido na mesma tela (o AGENTS.md manda conferir); observado: título do cartão "Cobrança Escolhida" logo acima da coluna "Cobrança Escolhida", cartão "Parcelas" logo acima do campo "Parcelas" e cartão "Motivo" logo acima do campo "Motivo"; evidência: referências `cobranca-renegociar-*.png` (os dois primeiros) e o código do `FormCard` e do `ReasonSelect` (o terceiro); corrigir: dar texto diferente a um de cada par (ex.: coluna "Cobrança"; títulos de cartão que não repitam o rótulo do campo, mantendo os rótulos que os testes usam), textos em `pt-BR.json`, e regerar as 4 referências `cobranca-renegociar`.
- sugestão, código, `RenegotiatePage.tsx`, estado "não pode ser renegociada" — R15: um botão de volta à cobrança daria a saída ali mesmo.
- sugestão, código, `ChargeRowMenu.tsx`, comentário do menu — falta vírgula em "abre o painel as janelas".
- sugestão, código, moldura (fora do item) — a 1440 px a trilha de 4 partes aparece cortada ("Fin...", "Cob...", "Ren...") nas referências.

### Correção da rodada 1
- Títulos repetidos (regra R2 de tela; causa: produto): coluna passou a "Aluno e Referência", cartões a "Novas Condições" e "Justificativa"; rótulos dos campos mantidos — arquivos: `RenegotiatePage.tsx`, `RenegotiatePage.test.tsx`, `pt-BR.json` — prova: `npx vitest run RenegotiatePage formModel telasCanvas tokens ChargePanel ChargeRowMenu OverduePage` → 11 arquivos, 417 passando; `npm run lint` e `npm run typecheck` → sem erros; `npm run e2e -- cobrancas` → 4 passed
Referências visuais: os 4 `cobranca-renegociar-*.png` regerados (`npm run test:visual:docker -- --update-snapshots -g "cobranca-renegociar" --workers=2` → 4 passed).
Sugestões da rodada 1: não aplicadas (opcionais).

### Rodada 2 — OK — 2026-12-23, estado d5aaf26aa5d72bd53743a92a0f989369c6b8f8c1

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `ChargePanel`, `ChargeRowMenu` e `OverduePage` testes; e2e pela gaveta (mantido da rodada 1, rodados de novo) |
| CA2 | PASSOU | `RenegotiatePage.test` CA2; e2e com 1 parcela |
| CA3 | PASSOU | `RenegotiatePage.test` CA3; e2e com 3 parcelas |
| CA4 | PASSOU | `RenegotiatePage.test` CA4 |
| CA5 | PASSOU | `RenegotiatePage.test` CA5 |
| CA6 | PASSOU | teste dos cartões (com os novos títulos) e referências 1440 claro e 390 escuro abertas |
| CA7 | PASSOU | `RenegotiatePage.test` CA7 e CA2 |
| CA8 | PASSOU | `RenegotiatePage.test` CA8; e2e a 360 px e axe nos dois temas |

Achado da rodada 1 (R2, títulos repetidos): corrigido. Coluna "Aluno e Referência", cartões "Novas Condições" e "Justificativa", conferidos no código, no teste e nas referências.

Comandos (em `frontend/`):
- `npm run lint`, `npm run typecheck`, `npm run build` → sem erros
- `npx vitest run` dos testes do item, com rotas, moldura, âncoras, telasCanvas, tokens e baseComponentClasses → 22 arquivos, 925 passando
- `npm test` inteiro, em 6 partes (`npx vitest run --shard=N/6`, porque passa do limite de um comando) → 392 arquivos, 4527 testes passando. As partes 1/3 (590 s) e 4/6 (290 s) estouraram o tempo máximo com outra worktree rodando Vitest; a suíte foi refeita em 6 partes e a 4/6 passou com limite maior
- `npm run e2e -- cobrancas` → 4 passed
- `npm run test:visual:docker -- -g "cobranca-renegociar" --workers=2`, sem atualizar → 390 claro, 390 escuro, 1440 claro e 1440 escuro passaram

Segue o padrão de rotas e telas: `shell`, `noInternalAnchors` e `routePattern` verdes e e2e da tela abrindo dentro da moldura.

Achados: nenhum obrigatório. Sugestões da rodada 1 continuam (opcionais).

## Entrega

Renegociar sai da janela e vira a tela `/cobrancas/:id/renegociar`, no modelo Formulário: alterar valor e vencimento ou dividir em até 6 parcelas, vendo as parcelas antes de confirmar. A regra de renegociação não muda. A tela tem trilha (lista, "aluno · referência" com link para a gaveta, "Renegociar"), volta à origem passada na navegação (sem ela, à gaveta) e segue os quatro estados. O diálogo antigo e o `RenegotiateDialog` saem.

Verificação: rodada 2 OK (estado `d5aaf26`). Lint, typecheck e build sem erros; `npm test` inteiro (392 arquivos, 4527 testes) passando, em 6 partes; e2e `cobrancas` (4 passed); visual do item (4 casos, sem atualizar) passando. Referências `cobranca-renegociar-*` regeradas na rodada 1 para os títulos novos.

Decisões (registradas na seção 6): D1 tela com endereço próprio; D2 Motivo depois das parcelas válidas; D3 seletor de parcelas também no celular; D4 volta pela origem; D5 saem a frase auxiliar e o diálogo antigo.

Limitações: a renegociação em lote (decisão 13) e as outras janelas da cobrança ficam fora. Rodada 1 teve achado de R2 (títulos repetidos), corrigido na rodada 2.

Instável visto na rodada 1 fora do item: `PortalStates.test.tsx`, "/conta?aba=meus-dados > sem permissão no 403", passou 3 de 3 depois.
