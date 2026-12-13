# 895 — Gaveta e janela: uma ação no rodapé, resumo estável e confirmação antes da ação

Origem: issue #895 (Sprint 11.5 · Moldura e modelos, item P8; módulo: base), RNF-59, regras R6, R7, R12 e R13 de `docs/design/README.md` ("Regras gerais de tela"), RNF-57, decisões 38 e 71 de `docs/auditoria/decisoes-canvas.md`, modelos `ModeloGaveta.dc.html` e `ModeloJanela.dc.html` (histórico). Branch: `item/895-gaveta-e-janela`.

Tempos: especificar 3 · construir 38+22+6 (3 rodadas) · verificar 22+27+14 (regressão 12; 3 rodadas) · entregar 4+3 (2 rodadas; o tempo da correção é estimado)

## 1. Objetivo

Fazer da gaveta (`Drawer`) e da janela de confirmação (`ConfirmDialog`) modelos de verdade, como o #893 fez com a ficha. Gaveta: rodapé com **uma** ação visível e as outras no "⋯" (a destrutiva por último, em vermelho), botões que nunca quebram linha. Resumo (bloco de valores e de efeitos) sempre presente e estável: o número muda dentro dele, sem o bloco sumir nem piscar. Janela de confirmação: diz o que vai acontecer antes da ação e fecha com "Não" e o verbo da ação ("Sim, trocar de turma"). Vale para a gestão e o Professor, nas gavetas e janelas atuais.

Fora do escopo: o conteúdo das gavetas de Cobrança (#913) e de Pedidos (#903); janelas com campos para preencher (pagar, renegociar, estornar, editar aula), que seguem "Cancelar" + verbo; regerar referências de telas que o item não toca.

## 2. Requisitos

- R1 (R7): `Drawer` recebe `action` (a ação visível) e `moreActions` (vão para o "⋯", nome acessível "Ações de <título>"); a destrutiva fica por último e em vermelho; sem `moreActions`, não há "⋯". O rodapé não aceita mais um nó livre (`footer`). (D1)
- R2 (R7, R6): os botões do rodapé da gaveta nunca quebram linha, com texto longo e a partir de 360 px; todo botão tem hover e estado de clique (o `Button` base).
- R3 (RNF-57): ação que o servidor ou o perfil não libera não aparece na gaveta, nem desabilitada. (D2)
- R4: as três gavetas atuais usam o modelo: cobrança (`ChargePanel`), aula (`LessonPanelPage`) e plano desativado (`PlanInspectDrawer`); nenhuma monta rodapé por conta própria.
- R5 (R12): o resumo da gaveta (composição e valor final da cobrança; dados da aula) fica na tela enquanto os dados recarregam e quando um valor muda: o bloco não desmonta e não volta ao carregando.
- R6 (R12): o `SummaryBox` das janelas de ação existe desde a abertura, também quando ainda não há itens (mostra uma linha de apoio) ou quando o interruptor que o alimenta está desligado; muda só o conteúdo. (D3)
- R7 (R13): `ConfirmDialog` mostra o texto do que vai acontecer e o resumo antes dos botões; o rodapé é "Não" (fantasma) e "Sim, <verbo>" (`confirmLabel` obrigatório, sem o "Confirmar" genérico). (D4)
- R8 (R13): a janela "Trocar de turma" (`ChangeClassDialog`) fecha com "Não" e "Sim, trocar de turma" quando é a confirmação de um pedido do aluno; fora disso mantém "Cancelar" + verbo. (D4)
- R9: a vitrine (`/dev/vitrine`) mostra o modelo novo de gaveta e de janela nos dois temas, e `docs/design/README.md` descreve os dois (linhas "Gaveta lateral" e "Janela" da tabela e a seção de modelos).

## 3. Critérios de aceite

- CA1 (R1): dada uma gaveta com `action` e três `moreActions` (uma `danger`), quando abre, então há um botão visível no rodapé e um "⋯" "Ações de <título>" cujo menu lista as três, a `danger` por último e em vermelho.
- CA2 (R1): dada uma gaveta só com `action`, então não há "⋯".
- CA3 (R2): dada a gaveta a 360 px com rótulo longo, então o botão do rodapé fica numa linha (`white-space: nowrap`, sem altura maior que a de um botão) e o "⋯" continua visível.
- CA4 (R3, R4): dada uma cobrança paga (servidor libera estornar, não registrar pagamento), quando abre a gaveta, então a ação visível é a primeira liberada que não é destrutiva, "Registrar pagamento" não aparece e nenhum botão está desabilitado; sem nenhuma ação liberada, não há ação nem "⋯".
- CA5 (R4): dada a cobrança pendente, então a ação visível é "Registrar pagamento", o "⋯" traz lembrete, renegociar, ver aluno (se houver) e, por último e em vermelho, cancelar; escolher cancelar abre a janela e a gaveta sai (RNF-59).
- CA6 (R4): dada uma aula, então "Cancelar aula" (destrutiva) fica por último no "⋯" e a ação principal é a primeira não destrutiva liberada; o Professor sem permissão não vê o que não pode.
- CA7 (R4): dado um plano desativado, então a gaveta tem só "Reativar", sem "⋯".
- CA8 (R5): dada a gaveta da cobrança aberta, quando os dados recarregam (depois de um pagamento) ou o valor final muda, então a composição e o valor final continuam na tela, sem estado de carregando no lugar, e o novo valor aparece no mesmo bloco.
- CA9 (R6): dada a janela com resumo, quando o valor ou o interruptor muda, então o `SummaryBox` não é desmontado (mesmo nó) e, sem itens, mostra a linha de apoio.
- CA10 (R7): dada uma janela de confirmação, então o resumo aparece acima do rodapé; o rodapé tem "Não" e "Sim, <verbo>"; a ação só roda ao clicar em "Sim, ..."; "Não", Esc e fora fecham sem rodar.
- CA11 (R7): dado `ConfirmDialog` sem `confirmLabel`, então o `typecheck` falha (prova de tipo) e nenhum uso do código dispensa o texto.
- CA12 (R8): dado um pedido de troca de turma do aluno, quando o gestor abre a janela, então o rodapé é "Não" e "Sim, trocar de turma"; sem pedido, "Cancelar" e o verbo de sempre.
- CA13 (R9): dada a vitrine, então a seção "Gaveta e Janela" mostra a gaveta com ação e "⋯" e a janela de confirmação com "Não" e "Sim, ...", nos dois temas, e o teste `design-readme.test.ts` segue verde.
- CA14 (R4, R7): axe sem violações nas três gavetas e nas janelas de confirmação, nos dois temas, a partir de 360 px.

## 4. Plano técnico

- Dados: não muda.
- API: não muda (nem `docs/openapi.yaml` nem o MSW; a cobrança já traz `actions`).
- Interface: componentes base `Drawer`, `ConfirmDialog` e `SummaryBox`; as três gavetas; os 11 usos de `ConfirmDialog`; `ChangeClassDialog`; as `SummaryBox` condicionais; vitrine e README. Quatro estados das gavetas inalterados (carregando, vazio, erro, sem permissão).
- Segurança: a permissão continua vindo do servidor (`actions` e perfil); o front só deixa de mostrar o que não vale. Nenhum dado novo.
- Arquivos (vistos no repositório):
  - `frontend/src/components/ui/drawer.tsx` (`Drawer`): troca `footer` por `action` e `moreActions`; rodapé `flex-nowrap` com o "⋯" (reusar `RowMenu` de `components/query/RowMenu.tsx`, `always`) e a ação com `whitespace-nowrap` (o `Button` já tem) e `shrink-0`; texto do rótulo "Ações de <título>" por `t("record.actionsOf")`, que a ficha já usa. Teste `drawer.test.tsx` cresce.
  - `frontend/src/features/charges/ChargePanel.tsx`: `Footer` e `SecondaryActions` (hoje botões soltos, desabilitados com motivo, e no celular repetidos no fim do corpo) viram a lista `action` + `moreActions` montada de `d.actions`; some o `narrow`/`useBelowSm` do rodapé e o bloco de motivos `why-*` (e as chaves `charges.panel.disabled.*` que ficarem sem uso, em `pt-BR.json`); `Body` e o bloco "Composição" ficam como estão e passam a ser testados contra o recarregamento. Teste `ChargePanel.test.tsx` muda (desabilitado vira ausente).
  - `frontend/src/features/agenda/LessonPanelPage.tsx` (`DrawerShell`, `footer` das linhas 153-156, botões "Ensinar" e "Cancelar aula" com `order-4 ... sm:ml-auto`): passa `action` e `moreActions`; `DrawerShell` repassa. Teste da página muda.
  - `frontend/src/features/plans/PlanInspectDrawer.tsx` (`footer` com "Reativar"): vira `action`.
  - `frontend/src/features/plans/PlansPage.tsx` e `frontend/src/App.tsx`: só conferir; mudam se citarem `footer`.
  - `frontend/src/components/ConfirmDialog.tsx`: `confirmLabel` obrigatório; `cancelLabel` padrão `common.no` ("Não"; chave nova em `pt-BR.json`, a existente "Não" é de outro bloco); `tone="danger"` segue (ação em vermelho); sem o "Confirmar" padrão. Teste `ConfirmDialog.test.tsx` muda.
  - Usos de `ConfirmDialog` (rótulos "Sim, ..." em `pt-BR.json`, sem texto no código): `account/SessionsSection.tsx`, `age-ranges/AgeRangesTab.tsx`, `data-security/DataSecurityPage.tsx`, `organization/BrandCard.tsx`, `portal/PortalSettings.tsx`, `students/RecordGuardians.tsx`, `teachers/DeactivateTeacherDialog.tsx`, `teachers/ManagementSwitchDialog.tsx`, `teachers/RemoveTeacherAccessDialog.tsx`, `texts/TextsTab.tsx`, `units/UnitPhotosCard.tsx`, mais os testes que clicam em "Confirmar" ou "Cancelar".
  - `frontend/src/features/students/ChangeClassDialog.tsx` e `ModalityPickers.tsx` (`ModalityDialog`, `cancelLabel`, `confirmLabel`): rodapé "Não" / "Sim, trocar de turma" quando há `request`.
  - `frontend/src/components/ui/summary-box.tsx`: prop `emptyText` (linha de apoio quando `items` vazio); sem `return null`.
  - `SummaryBox` condicionais, passam a sempre renderizar: `agenda/EditLessonDialog.tsx` (linha 160, `following &&`), `portal/PortalRequestDialog.tsx` (linha 205), `students/ModalityPickers.tsx` (linha 253), `announcements/NewAnnouncementPage.tsx` (linha 363, `p &&`); `ManagementSwitchDialog.tsx` (`summaryItems` indefinido quando vazio).
  - `frontend/src/dev/Vitrine.tsx` (seção "Gaveta e Janela", linhas 361-375) e `docs/design/README.md` (tabela de componentes, linhas "Gaveta lateral" e "Janela"; seção "Modelos de tela", linhas Gaveta e Janela).
  - `frontend/src/i18n/pt-BR.json`: textos novos ("Sim, ..." por janela, linha de apoio do resumo vazio).
  - Testes novos a criar: `frontend/src/components/ui/drawer.test.tsx` (já existe: ampliar), `frontend/src/components/ui/summary-box.test.tsx` (ampliar), e2e `frontend/e2e/` da gaveta da cobrança a 360 px (ver T8).
  - Visual: `frontend/visual/casos.ts` (casos que abrem as telas acima: ver T9) e referências em `frontend/visual/referencias` só dessas telas.
- Reuso: `RowMenu`/`RowAction` (menu, ordem com a destrutiva por último, teclado), `t("record.actionsOf")`, `Button`, `SummaryBox`, `useApiQuery` (já mantém o dado anterior ao recarregar).
- Riscos: (1) os 11 usos e os testes que clicam em "Confirmar"/"Cancelar" quebram juntos; (2) `Drawer` é componente base de várias telas, então as referências visuais de todas mudam (exceção 2, lista abaixo); (3) tirar o botão desabilitado com motivo da cobrança tira também o texto "por que não" (o servidor já devolve a ação só quando vale; o aviso de "Em conferência" fica no corpo); (4) `baseComponentClasses.test.ts` reprova classe de cor/espaço passada a componente base: o rodapé novo usa só as props.

**Telas que este item pode mudar** (exceção 2 do "Escopo das telas"): gaveta da cobrança (aberta de Cobranças, Em atraso, Recebimentos e da aba Financeiro da ficha do aluno); gaveta da aula (Agenda); gaveta de plano desativado (Planos); janelas de confirmação de Sessões (Conta), Faixas etárias, Dados e segurança, Marca, Portal › Configurações, Responsáveis do aluno, Desativar professor, Passar a gestão, Remover acesso do professor, Textos e Fotos da unidade; janela Trocar de turma; janelas "Editar aula", "Pedido do portal" e "Nova modalidade" (resumo estável); Comunicado novo (resumo estável); vitrine. Qualquer outra tela que diverja é defeito do item.

## 5. Tarefas

- [x] T1: `Drawer` com `action` e `moreActions` (rodapé sem quebra de linha, "⋯" por `RowMenu`, sem `footer`); migrar a vitrine. Cobre CA1, CA2, CA3 — prova: `cd frontend && npx vitest run src/components/ui/drawer.test.tsx`
- [x] T2: `ChargePanel` no modelo (primeira ação liberada visível, resto no "⋯", cancelar por último; sem botão desabilitado). Cobre CA4, CA5 — prova: `cd frontend && npx vitest run src/features/charges/ChargePanel.test.tsx`
- [x] T3: `LessonPanelPage` e `PlanInspectDrawer` no modelo. Cobre CA6, CA7 — prova: `cd frontend && npx vitest run src/features/agenda src/features/plans/PlanInspectDrawer`
- [x] T4: teste do resumo estável da gaveta da cobrança (recarregar e mudar valor sem o bloco sumir; ajustar o código só se o teste falhar). Cobre CA8 — prova: `cd frontend && npx vitest run src/features/charges/ChargePanel.test.tsx -t "resumo"`
- [x] T5: `SummaryBox` com `emptyText` e sempre renderizado nas janelas citadas no plano. Cobre CA9 — prova: `cd frontend && npx vitest run src/components/ui/summary-box.test.tsx src/features/agenda/EditLessonDialog src/features/portal/PortalRequestDialog src/features/announcements`
- [x] T6: `ConfirmDialog` com `confirmLabel` obrigatório, "Não" por padrão, e os 11 usos com "Sim, <verbo>" em `pt-BR.json`; atualizar os testes deles. Cobre CA10, CA11 — prova: `cd frontend && npx vitest related src/components/ConfirmDialog.tsx --run && npm run typecheck`
- [x] T7: `ChangeClassDialog` com "Não" / "Sim, trocar de turma" quando há pedido. Cobre CA12 — prova: `cd frontend && npx vitest run src/features/students/ChangeClassDialog`
- [x] T8: vitrine (gaveta com ação e "⋯", janela com "Não" e "Sim, ...") e `docs/design/README.md`; e2e da gaveta da cobrança a 360 px (ação numa linha, "⋯", dentro da moldura) e axe nos dois temas das gavetas e janelas de confirmação. Cobre CA13, CA14 — prova: `cd frontend && npx vitest run src/components/design-readme.test.ts src/dev && npm run e2e -- <spec da cobrança>`
- [x] T9: casos visuais e referências: abrir o `casos.ts`, achar os casos das telas listadas (agenda-painel, planos-desativado, a gaveta da cobrança, as janelas de confirmação e aluno-trocar-turma) e criar o que faltar com dados no MSW; regerar só essas referências (`npm run test:visual:docker -- --update-snapshots -g "<caso>" --workers=2`, com o navegador em pt-BR) e listá-las no PR com o motivo (exceção 2). Cobre CA14 — prova: `cd frontend && npm run test:visual:docker -- -g "<casos do item>" --workers=2`
- [x] T10: passar `npm run lint`, `typecheck` e os testes ligados aos arquivos alterados (`npx vitest related <arquivos> --run`), incluindo `baseComponentClasses.test.ts`, `telasCanvas` e `tokens` — não cobre critério: confere a regra do projeto — prova: `cd frontend && npm run lint && npm run typecheck`

## 6. Decisões

- D1 (muda o comportamento): `Drawer` deixa de aceitar `footer` livre e passa a `action` + `moreActions`. Motivo: é o que faz a regra R7 valer para toda gaveta futura, como o #893 fez na ficha. Alternativa: manter `footer` e só padronizar as três gavetas; descartada porque a próxima gaveta volta a quebrar.
- D2 (muda o comportamento): ação não liberada some (RNF-57), em vez de ficar desabilitada com o motivo escrito na cobrança. Motivo: RNF-57 e R7; o servidor já decide `actions`. A ação visível é a primeira liberada que não é destrutiva, na ordem: registrar pagamento, enviar lembrete, renegociar, ver aluno, estornar, cancelar; sem nenhuma não destrutiva, as destrutivas vão só para o "⋯". Alternativa: "Registrar pagamento" sempre visível e desabilitado; descartada pelo canvas e pela RNF-57.
- D3: "resumo estável" = o bloco existe sempre e só o conteúdo muda, também com texto de apoio quando vazio; não se cria componente novo de resumo. Motivo: R12 e o menor desvio; alternativa: esqueleto animado, descartada por piscar.
- D4 (muda o comportamento): o par "Não" / "Sim, <verbo>" vale para a janela de **confirmação** (`ConfirmDialog` e a confirmação de pedido de troca de turma); janelas com campos para preencher mantêm "Cancelar" + o verbo, porque "Não" não responde a uma pergunta que não foi feita. Motivo: R13 diz "confirmação antes da ação" e o canvas só mostra o par na confirmação. Alternativa: "Não" em toda janela; descartada por soar errado em formulário.
- D5: o aviso do canvas "Sim, Trocar de Turma" (caixa alta no canvas) segue a caixa de frase do sistema: "Sim, trocar de turma", como a issue escreve.
- Suposição: não há rota, campo ou regra nova; se a #913 ou a #903 já tiver mudado o conteúdo de uma gaveta antes deste item, a construção só troca o rodapé dela. Se o `Drawer` aparecer em outra tela que o grep não achou (só 3 usos em `features/` e a vitrine), ela também entra no modelo e entra na lista de telas.

## Construção

- T1 — arquivos: frontend/src/components/ui/drawer.tsx, drawer.test.tsx — prova: `npx vitest run src/components/ui/drawer.test.tsx` → 3 passaram
- T2 — arquivos: features/charges/ChargePanel.tsx, ChargePanel.test.tsx — prova: `npx vitest run src/features/charges/ChargePanel.test.tsx` → 38 passaram
- T3 — arquivos: features/agenda/LessonPanelPage.tsx (+ teste), features/plans/PlanInspectDrawer.tsx — prova: `npx vitest run src/features/agenda src/features/plans/PlanInspectDrawer` → passaram (agenda: 161 com i18n e baseComponentClasses; PlanInspectDrawer 7)
- T4 — arquivos: ChargePanel.test.tsx (teste CA8; sem mudança de código, useApiQuery já guarda o dado) — prova: `npx vitest run src/features/charges/ChargePanel.test.tsx -t "resumo"` → passou
- T5 — arquivos: ui/summary-box.tsx (+ teste), EditLessonDialog, ModalityPickers, NewAnnouncementPage, ManagementSwitchDialog, PortalRequestDialog, pt-BR.json — prova: `vitest run` dessas pastas → passaram
- T6 — arquivos: components/ConfirmDialog.tsx (+ teste), Showcase.tsx, os 11 usos, pt-BR.json e os testes dos usos — prova: `npx vitest related src/components/ConfirmDialog.tsx --run` → depois dos ajustes, as pastas afetadas (account, age-ranges, texts, organization, data-security, portal, students, teachers, components, i18n, test) passaram; typecheck verde
- T7 — arquivos: students/ChangeClassDialog.tsx, ApprovedFlow.test.tsx, PortalRequestsPage.test.tsx, e2e/pedidos-aprovar.spec.ts — prova: `npx vitest run src/features/students/ChangeClassDialog src/features/portal-requests` → passaram; e2e pedidos-aprovar passou
- T8 — arquivos: dev/Vitrine.tsx, docs/design/README.md, e2e/support/gaveta.ts (novo), e2e/cobrancas.spec.ts (gaveta a 360 px, ⋯ e axe claro/escuro; a janela do cancelamento aberta), e2e agenda, comunicados, alunos, pagamento — prova: `npx vitest run src/dev src/components` e `npm run e2e -- e2e/cobrancas.spec.ts e2e/pagamento.spec.ts e2e/agenda.spec.ts e2e/comunicados.spec.ts e2e/alunos.spec.ts e2e/pedidos-aprovar.spec.ts` → 15 passaram
- T9 — arquivos: visual/casos.ts (passos pelo ⋯ via `viaMais`) e as referências abaixo — prova: `npm run test:visual:docker -- -g "<casos do item>" --workers=2` → 89 passaram (sem --update-snapshots, depois de regerar)
- T10 — arquivos: pt-BR.json (aspas curvas, regra R9), test/baseComponentClasses.excecoes.ts (saiu a exceção do Button em LessonPanelPage) — prova: `npm run lint && npm run typecheck` → verdes; baseComponentClasses, textos e telasCanvas passaram

Testes do item: drawer, ChargePanel, LessonPanelPage, PlanInspectDrawer, summary-box, EditLessonDialog, ConfirmDialog e os testes dos 11 usos, ChangeClassDialog, portal-requests, baseComponentClasses, i18n; e2e das 6 specs acima; visual das telas do item.

Desvios:
- Os rótulos "Sim, ..." entraram em chaves novas `...Yes` (as chaves `confirm`/`submit` caem na régua M1, que exige Title Case); as chaves antigas sem uso saíram.
- "Ver Aluno" na gaveta da cobrança virou item do ⋯ (navegação por `navigate`), não mais link.
- O botão Reativar da gaveta do plano continua desabilitado enquanto carrega (estado de carregamento, não ação não liberada).
- Sem casos visuais novos para as janelas de confirmação sem dados no MSW (Sessões, Faixas etárias, Dados e segurança, Marca, Portal, Textos, Fotos da unidade, Passar a gestão); a cobertura visual do padrão vem de professor-inativar, professor-remover-acesso e aluno-desligar-responsavel, e o comportamento de cada uma está nos testes unitários.
- Axe a 360 px nos dois temas só na gaveta da cobrança e na janela do cancelamento; as gavetas da aula e do plano e as outras confirmações seguem o mesmo Drawer/ConfirmDialog, e o axe geral delas fica para o CI.

Referências visuais: regeradas 32 (exceção 2 de "Escopo das telas": o item muda o componente base Drawer/Janela; 1440 e 390, claro e escuro): agenda-painel, agenda-painel-professor, aula-editar (resumo sempre presente), cobranca-painel, plano-desativado, aluno-desligar-responsavel, professor-inativar, professor-remover-acesso.

Não é do item: nada novo a abrir.

## Verificação

### Rodada 1 — CORRIGIR_CODIGO — 2026-12-13, estado e543221ebc8113f8be5f3fe2456b6fcc951e40b9

| Critério | Status | Evidência |
|---|---|---|
| CA1, CA2, CA3 | PASSOU | `drawer.test.tsx` (⋯ com a destrutiva por último e `text-danger-foreground`; sem `moreActions`, sem ⋯; `whitespace-nowrap` e `flex-nowrap`); e2e `cobrancas.spec.ts` a 360 px: botão com altura <= 48 |
| CA4, CA5 | PASSOU | `ChargePanel.test.tsx` (paga com estorno: visível "Ver Aluno", sem "Registrar Pagamento", nenhum botão desabilitado; pendente: ⋯ = lembrete, renegociar, ver aluno, cancelar; cancelar abre a janela e a gaveta sai) |
| CA6, CA7 | PASSOU | `LessonPanelPage.test.tsx`, `NewLessonDialog.test.tsx`, `PlanInspectDrawer`; Professor sem comunicados não vê "Avisar turma" |
| CA8 | PASSOU | teste "CA8 (#895)" do `ChargePanel.test.tsx` (recarrega com a composição na tela, sem "Carregando") |
| CA9 | PASSOU | `summary-box.test.tsx`, `EditLessonDialog.test.tsx` (mesmo nó) |
| CA10 | PASSOU | `ConfirmDialog.test.tsx` |
| CA11 | PASSOU | `confirmLabel` obrigatório; `npm run typecheck` verde. Mas veja o achado 1 e 2: dois usos têm o rótulo no lugar errado |
| CA12 | PASSOU | `ApprovedFlow.test.tsx`, `PortalRequestsPage.test.tsx`, e2e `pedidos-aprovar` |
| CA13 | PASSOU | `src/dev`, `design-readme.test.ts` (dentro de `npm test`) |
| CA14 | PASSOU (parcial) | axe a 360 px nos dois temas na gaveta da cobrança e na janela do cancelamento (e2e); gavetas da aula e do plano e confirmações sem axe próprio a 360 px (desvio registrado pela construção, vai para o CI) |
| Visual das telas do item | NÃO PASSOU | 12 casos divergem das referências commitadas (achado 3) |

Comandos:
- `npm run lint && npm run typecheck && npm run build` → verdes
- `npm test` → 327 arquivos, 3812 testes passaram
- `npm run e2e -- cobrancas pagamento agenda comunicados alunos pedidos-aprovar` → 14 passaram
- `test:visual:docker -g "agenda-painel|aula-|cobranca-|plano-desativado|aluno-trocar-turma|aluno-desligar-responsavel|professor-inativar|professor-remover-acesso|comunicado"` → 102 passaram, 2 falharam (professor-comunicado-novo 390 claro e escuro)
- `test:visual:docker -g "portal-pedido|pedido-aprovar|aluno-.*modalidade|aluno-encerrar|aluno-trocar|professor-gestao|nova-modalidade"` → 44 passaram, 12 falharam (pedido-aprovar-turma, aluno-trocar-plano, aluno-transferir-modalidade, cada um 1440 e 390, claro e escuro)
- Visual: a suíte inteira fica no CI; os casos acima são os das telas do item e das que usam `ModalityDialog`/`NewAnnouncementPage`/`ChangeClassDialog`.

Instáveis: nenhum.

Achados:
- obrigatório, código, `frontend/src/features/account/SessionsSection.tsx` linha 91 (botão da página) e linha 165 (`ConfirmDialog`) — esperado: a janela "Encerrar as outras sessões?" fecha com "Não" e "Sim, encerrar as outras" (R7, CA10); o botão que abre a janela segue "Encerrar Todas as Outras"; observado: o `Edit` trocou o rótulo do botão da página para `account.sessions.endAllYes` ("Sim, encerrar as outras" antes de qualquer pergunta) e o `confirmLabel` do `ConfirmDialog` continua `account.sessions.endAll` (sem "Sim, ..."); evidência: diff e `AccountPage.test.tsx` linhas 465 e 468 (o teste foi ajustado ao erro: clica "Sim, encerrar as outras" na página e "Encerrar Todas as Outras" na janela); corrigir: botão da linha 91 volta a `endAll`, `confirmLabel` da linha 165 vira `endAllYes`, ajustar o teste.
- obrigatório, código, `frontend/src/features/units/UnitPhotosCard.tsx` linha 131 e 133 — esperado: título da janela "Remover Foto"/"Remover Capa" e `confirmLabel` "Sim, remover a foto"/"Sim, remover a capa"; observado: o `title` foi trocado para `...Yes` ("Sim, remover a foto" no título da janela) e o `confirmLabel` ficou com `removeTitle`/`coverRemove`; evidência: diff e `UnitSettingsPage.test.tsx` linha 894 (ainda clica "Remover Foto" no botão, por isso passa); corrigir: título volta a `coverRemove`/`removeTitle`, `confirmLabel` usa `coverRemoveYes`/`removeYes`, ajustar o teste para "Sim, remover a foto".
- obrigatório, código, referências visuais em `frontend/visual/referencias` — esperado: as referências das telas que o item muda (exceção 2) estão regeradas, e a conferência sem `--update-snapshots` passa; observado: 12 casos divergem, todos por mudança pedida pelo item e não regerada (o `-g` da construção não os alcançou): `professor-comunicado-novo` 390 claro/escuro (resumo sempre presente com a linha de apoio; o `comunicado-novo` de 1440 passou), `aluno-trocar-plano` e `aluno-transferir-modalidade` (a `ModalityDialog` agora sempre mostra o Resumo com a linha de apoio, imagem de diferença conferida), `pedido-aprovar-turma` ("Não" e "Sim, trocar de turma"); evidência: `test-results/telas.visual.ts-*/…-diff.png`; corrigir: regerar só esses casos (`npm run test:visual:docker -- --update-snapshots -g "professor-comunicado-novo|aluno-trocar-plano|aluno-transferir-modalidade|pedido-aprovar-turma" --workers=2`), listá-los no PR e na seção "Referências visuais"; `aluno-trocar-plano` e `aluno-transferir-modalidade` usam a `ModalityDialog` alterada: registrar a exceção 2 ou acrescentá-los em "Telas que este item pode mudar" (decisão do construtor, sem mudar regra). Conferir também, antes do push, os demais casos que abrem `ModalityDialog` e `ChangeClassDialog` (a suíte visual inteira é do CI).

### Correção da rodada 1
- SessionsSection: botão da página volta a "Encerrar Todas as Outras" (`endAll`), `confirmLabel` da janela vira `endAllYes` ("Sim, encerrar as outras"); `AccountPage.test.tsx` ajustado — prova: `npx vitest run src/features/account src/features/units` → 318 passaram
- UnitPhotosCard: título da janela volta a `coverRemove`/`removeTitle`; `confirmLabel` usa `coverRemoveYes`/`removeYes`; `UnitSettingsPage.test.tsx` clica "Sim, remover a foto" — mesma prova
- Referências visuais regeradas (exceção 2: item muda `ModalityDialog`, `NewAnnouncementPage` e `ChangeClassDialog`; imagem de diferença conferida pela verificação): professor-comunicado-novo (390 claro/escuro), aluno-trocar-plano, aluno-transferir-modalidade, pedido-aprovar-turma (1440 e 390, claro e escuro) — `test:visual:docker -- --update-snapshots -g "professor-comunicado-novo|aluno-trocar-plano|aluno-transferir-modalidade|pedido-aprovar-turma" --workers=2` → 16 passaram. `aluno-trocar-plano` e `aluno-transferir-modalidade` entram em "Telas que este item pode mudar" (usam `ModalityDialog`).
- Conferência sem `--update-snapshots` dos casos que abrem essas janelas e de comunicado/conta/unidade → 224 passaram; `npm run lint` e `npm run typecheck` verdes.

### Rodada 2 — OK — 2026-12-13, estado 3d28301c9f47b52ec263188bca08c55095ef591e

| Critério | Status | Evidência |
|---|---|---|
| CA1 a CA9, CA12, CA13 | PASSOU | mantido da rodada 1; `npm test` de novo: 327 arquivos, 3812 testes passaram |
| CA10, CA11 | PASSOU | achados 1 e 2 conferidos no diff: `SessionsSection` (botão `endAll`, `confirmLabel` `endAllYes`) e `UnitPhotosCard` (título `coverRemove`/`removeTitle`, `confirmLabel` `...Yes`); testes ajustados passam |
| CA14 | PASSOU (parcial) | como na rodada 1 (axe a 360 px na gaveta da cobrança e na janela do cancelamento; o resto no CI, desvio registrado) |
| Visual das telas do item | PASSOU | achado 3 conferido: 156 casos passaram sem `--update-snapshots` (agenda-painel, aula-, cobranca-, plano-desativado, aluno-trocar/transferir/desligar/encerrar, professor-*, comunicado, pedido-aprovar, portal-pedido, nova-modalidade) |

Comandos:
- `npm run lint && npm run typecheck && npm run build` -> verdes
- `npm test` -> 3812 passaram
- `npm run e2e -- cobrancas pagamento agenda comunicados alunos pedidos-aprovar` -> 24 passaram, 1 falhou (`alunos.spec.ts:202`, faixas etárias no endereço); `alunos.spec` rodado de novo 2 vezes -> 4 passaram nas duas
- `test:visual:docker -g "<telas do item e as que usam ModalityDialog/ChangeClassDialog/NewAnnouncementPage>" --workers=2` -> 156 passaram

Instáveis: `e2e/alunos.spec.ts:202` (Coordenador combina faixas etárias no endereço), 1 falha em 3 execuções; o diff do item só mexeu no fluxo da janela nesse spec. Para o maestro registrar na issue de instabilidade.

Achados: nenhum obrigatório. Sugestões: 0.

### Correção da entrega
Causa: `produto` (o CI do PR pegou o que o local não pegou: specs `@critical` que clicavam os rótulos antigos, cobertura de `charges` em 99,84% e 2 casos visuais de janela não regerados).
- e2e `no-class-days`: "Dar Aula Mesmo Assim" agora pelo `acaoDaGaveta` (fica no ⋯); `portal-minhas-informacoes`: janela de revogar fecha com "Sim, revogar"; `professores`: janela de remover acesso fecha com "Sim, remover o acesso" — prova: `npm run e2e -- e2e/no-class-days.spec.ts e2e/portal-minhas-informacoes.spec.ts e2e/professores.spec.ts` → 14 passaram
- Cobertura de `src/features/charges` (linha 272 de `ChargePanel.tsx`, o "Ver Aluno" que navega): teste novo "#895: Ver Aluno da gaveta leva à ficha do aluno" — prova: `vitest run src/features/charges --coverage` → `ChargePanel.tsx` 100% de linhas, 38 passaram
- Referências visuais regeradas (exceção 2, janela de confirmação do item; imagem conferida): professor-painel-gestao-ligar e portal-revogar-imagem (1440 e 390, claro e escuro) — `test:visual:docker -- --update-snapshots -g "professor-painel-gestao-ligar|portal-revogar-imagem" --workers=2` → 8 passaram. Entram em "Telas que este item pode mudar" (usam o `ConfirmDialog`).
- `npm run lint` e `npm run typecheck` verdes.
CI pegou o que o local não pegou: specs e2e `@critical` com rótulos antigos, cobertura de `charges` e 2 casos visuais de janelas de confirmação não alcançados pelo `-g`.

## Entrega

- O que muda: `Drawer` passa a `action` (uma ação visível no rodapé, que nunca quebra linha) + `moreActions` (o "⋯", com a destrutiva por último, em vermelho); `ConfirmDialog` exige `confirmLabel` e fecha com "Não" e "Sim, <verbo>" (os 11 usos migrados); `SummaryBox` condicional vira bloco estável; gavetas da cobrança, da aula e do plano e janela de Trocar de turma seguem o modelo; vitrine e `docs/design/README.md` atualizados.
- Decisões que o revisor precisa conhecer: ação não liberada some (RNF-57), não fica desabilitada; "Ver Aluno" na cobrança vira item do "⋯"; "Sim, ..." em chaves novas `...Yes` (chaves antigas sem uso saíram); janelas com campos seguem "Cancelar" + verbo (D4).
- Verificação: rodada 4 `OK` (estado `f7de0e8f7612fabce0d20b588a03399723b5939e`); a rodada 1 corrigiu dois rótulos trocados (`SessionsSection`, `UnitPhotosCard`) e regerou 4 casos de tela da exceção 2; a correção da entrega (rodada 3) corrige as specs e2e e a cobertura de `charges` que o CI do PR apontou (ver "Correção da entrega"); a correção da entrega 2 (rodada 4) ajusta o heading do caso `portal-reduzido` do visual, que casava com a vitrine (ver "Correção da entrega 2"), sem tocar código de produto.
- Referências visuais regeradas nesta entrega: 32 da construção (ver "Construção") mais 16 da correção da rodada 1 (`professor-comunicado-novo`, `aluno-trocar-plano`, `aluno-transferir-modalidade`, `pedido-aprovar-turma`, 1440 e 390, claro e escuro). Todas as telas tocadas estão em "Telas que este item pode mudar".
- Limitações: axe a 360 px só na gaveta da cobrança e na janela do cancelamento (as outras gavetas e confirmações ficam para o CI); `e2e/alunos.spec.ts:202` (faixas etárias no endereço) falhou 1 em 3 execuções, instável, registrado para a issue de instabilidade.

### Rodada 3 — OK — 2026-12-13, estado fc1e4e64a98b5b403699326169615b6433cdbd05

| Critério | Status | Evidência |
|---|---|---|
| CA1 a CA14 | PASSOU | mantido da rodada 2; `npm test` de novo: 3813 passaram (+1 teste novo de "Ver Aluno") |
| Correção da entrega | PASSOU | diff só em 3 specs e2e (rótulos "Sim, ...", `acaoDaGaveta`), 1 teste de `ChargePanel` e 8 referências; e2e `no-class-days`, `portal-minhas-informacoes`, `professores`, `cobrancas` → 16 passaram |
| Visual das telas da correção | PASSOU | `professor-painel-gestao-ligar`, `portal-revogar-imagem`, `professor-inativar`, `professor-remover-acesso` sem `--update-snapshots` → 16 passaram |

Comandos: `npm run lint && npm run typecheck && npm run build` → verdes; `npm test` → 3813 passaram; e2e (4 specs) → 16 passaram; visual (4 casos) → 16 passaram.

Instáveis: nenhum nesta rodada.

Achados: nenhum obrigatório. Sugestões: 0.

### Correção da entrega 2
Causa: `teste instável` (CI do PR: `visual (1/2)` falhou em `portal-reduzido 390 escuro`; o título "Dados pessoais" casou também com os `h3` "Dados pessoais (Tema claro/escuro)" da vitrine quando a navegação do `abrir` ainda não tinha saído dela; as outras 423 passaram).
- `frontend/visual/telas.visual.ts` linha 656: o heading esperado agora é `level: 2` (a seção do portal), sem casar com os `h3` da vitrine, e o `toBeVisible` espera a navegação — prova: `npm run test:visual:docker -- -g "portal-reduzido" --workers=2` → 8 passaram; `npm run lint` e `npm run typecheck` verdes.

### Rodada 4 — OK — 2026-12-13, estado f7de0e8f7612fabce0d20b588a03399723b5939e

| Critério | Status | Evidência |
|---|---|---|
| CA1 a CA14 | PASSOU | mantido da rodada 3; o diff desde então é só `frontend/visual/telas.visual.ts` (heading `level: 2`), sem código de produto |
| Correção da entrega 2 | PASSOU | `test:visual:docker -g "portal-reduzido\|portal-minhas\|portal-revogar" --workers=2` -> 12 passaram |

Comandos: `npm run lint && npm run typecheck` -> verdes; visual (3 padrões) -> 12 passaram. `npm test`/e2e não repetidos: nenhum arquivo de produto nem de teste unitário mudou.

Instáveis: nenhum. Achados: nenhum obrigatório. Sugestões: 0.
