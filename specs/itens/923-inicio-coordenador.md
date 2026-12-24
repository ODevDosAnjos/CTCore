# 923 — Início do Coordenador: números do mês, Previsto para o dia 1º e pendências clicáveis

Origem: issue #923 (Sprint 13; RF-INI-01, RN-INI-01 a 03, RN-INA-03; decisão do dono de 10 e 13/12/2026; comentários do dono com a nota P3 e os bloqueios vindos da #109). Branch: `item/923-inicio-coordenador`.
Tempos: especificar 4 · construir ~46 (em duas sessões: ~15 até a pausa e 16 depois; 15 em 2 rodadas de correção) · verificar 100 (regressão 92; 3 rodadas) · entregar 5

## 1. Objetivo

O Coordenador abre o sistema e vê primeiro o que pede ação, com números que levam à lista filtrada, e depois um resumo curto do dinheiro, dos alunos e do que nasce no dia 1º, somado e por unidade.

Fora do escopo: contas a pagar da semana (a issue o condiciona à Sprint 15; ver D9); checklist "Primeiros passos" (#150); resumo diário por e-mail (RN-NOT-01, nota P3: item novo); itens do "Precisa de atenção" sem lista filtrada hoje (D3); Início do Administrador (#924) e do Professor; a tela "Próximas mensalidades" (#915, só é ligada).

## 2. Requisitos

- R1: o cabeçalho é "Olá, <nome>" com a data embaixo, e o que pede ação vem antes do que é só informação (D1).
- R2: o cartão "Precisa de atenção" lista, só quando a contagem é maior que zero: cobranças em atraso, vencimentos de hoje, comprovantes em conferência, bloqueios nos próximos 5 dias, pedidos do portal, termos pendentes, cadastros incompletos e e-mails com problema, além dos pagamentos em duplicidade e sem baixa que já existem (D3).
- R3: cada número de R2 é clicável e abre a lista já filtrada, cuja quantidade é a mesma; com mais de uma unidade, há o número de cada unidade, que escolhe a unidade no menu e abre a lista.
- R4: o "Recebido no mês" é comparado com o mês anterior até o mesmo dia, no total e por unidade (D4).
- R5: "Em atraso" mostra o valor, a quantidade e o percentual sobre o previsto no mês (D5).
- R6: "Alunos ativos" mostra o total com as entradas e as saídas do mês (D6).
- R7: "Previsto para 1º de <mês>" mostra o total e a quantidade de mensalidades que vão nascer, iguais aos da tela "Próximas mensalidades", e leva a ela.
- R8: com duas ou mais unidades em "Todas as unidades", a tabela "Por unidade" mostra alunos ativos, recebido no mês (com o anterior), em atraso e pendências; ela substitui "Pendências por unidade" (D7).
- R9: pedidos de exclusão de dados abertos continuam no Início (RF-LGP-03).
- R10: os números seguem a unidade escolhida no menu (RNF-58), só as unidades ativas da organização do vínculo; só o Coordenador; só leitura, sem auditoria; quatro estados, 360 px e axe nos dois temas.

## 3. Critérios de aceite

Relógio fixo em 15/10/2026, `America/Sao_Paulo`, salvo dito o contrário.

- CA1 (R4): pagamentos confirmados em 06/10, 10/09, 15/09 e 16/09: `receivedCents` soma só o de 06/10 e `receivedPreviousCents` os de 10/09 e 15/09, no total e na unidade. Em 31/03 o corte do mês anterior é 28/02. Pagamento estornado não soma.
- CA2 (R5): `monthDueCents` soma as cobranças com vencimento no mês corrente, fora canceladas, renegociadas e estornadas; a tela mostra "N cobranças · X% do previsto no mês", com o percentual inteiro arredondado; com previsto zero, só "N cobranças"; sem atraso, "nenhuma cobrança".
- CA3 (R6): aluno matriculado em 05/10 é uma entrada; aluno cuja última modalidade terminou em 05/10 é uma saída; quem encerrou uma e continua em outra, ou trocou de modalidade ou de unidade, não é entrada nem saída no total (por unidade, a troca de unidade é saída de uma e entrada na outra); `ativos no início do mês + entradas − saídas = ativos`.
- CA4 (R2, R3): para cada grupo de R2, a contagem da unidade é igual ao total da lista de destino filtrada pela unidade: atraso (cobranças em atraso), vencem hoje (`quick=DUE_TODAY`), comprovantes (grupos por aluno e envio pendentes), bloqueios (`faixa=BLOCKING_SOON`), pedidos abertos, e `seal=TERM_PENDING|INCOMPLETE_REGISTRATION|EMAIL_PROBLEM` com `status=ACTIVE`.
- CA5 (R2): "bloqueia nos próximos 5 dias" é a cobrança em atraso, de mensalidade, parcela ou diferença de reajuste, de unidade com conta de recebimento, com data de bloqueio (`Charges.BLOCK_DATE`) entre hoje e hoje + 5; hoje + 6 e data passada ficam fora.
- CA6 (R3): quando o Coordenador clica no total de um grupo em "Todas as unidades", a lista abre em "Todas"; quando clica no número de uma unidade, o menu passa a essa unidade e a lista abre filtrada; em atraso com filtro de bloqueio há uma etiqueta que o remove.
- CA7 (R2): grupo com zero não aparece; sem nenhum grupo nem caso de pagamento, o cartão não aparece.
- CA8 (R7): o cartão usa a mesma resposta de `/billing/generation-preview` (total e quantidade), com o mês no título, e o clique abre `/cobrancas/proximas-mensalidades`.
- CA9 (R8): com duas unidades em "Todas", a tabela tem uma linha por unidade; com uma unidade escolhida ou só uma ativa, não aparece; "Pendências" é a soma dos grupos de R2 da unidade e o clique nela escolhe a unidade.
- CA10 (R10): `GET /home/coordinator` com `unitId` traz só a unidade; unidade desativada, de outra organização ou inexistente, 404; Administrador, Professor, Aluno e Responsável 403; sem sessão 401; nada de outra organização nos números (rota e RLS); nenhuma linha de auditoria.
- CA11 (R1, R9, R10): a ordem na tela é "Precisa de atenção", pedidos de exclusão, os quatro cartões e "Por unidade"; carregando, sem unidade ativa, erro (do resumo ou da prévia, com "tentar de novo") e 403 mostram o estado; a 360 px não rola para o lado; axe sem violação nos dois temas.

## 4. Plano técnico

- Dados: não muda (sem migração nem seed).
- API (`docs/openapi.yaml` e MSW junto):
  - `GET /home/coordinator`, `CoordinatorHome`: sai `receivableCents`; entram `receivedPreviousCents`, `monthDueCents`, `studentsIn`, `studentsOut`. `CoordinatorHomeUnit`: `activeStudents`, `receivedCents`, `receivedPreviousCents`, `overdueCents`, `overdueCount`, `dueTodayCount`, `pendingProofs` (passa a contar grupos, como a tela de conferência), `blockingSoonCount`, `openRequests`, `termPendingCount`, `incompleteCount`, `emailProblemCount`. Rotas, perfis e erros não mudam.
  - `GET /billing/overdue`: `faixa` ganha `BLOCKING_SOON` (CA5); valor desconhecido continua 400. `counts` segue o filtro, como hoje.
- Back-end:
  - `home/CoordinatorHome.java`, `read`: os novos agregados por unidade na transação atual, reusando `Charges.SITUATION`, `PAID_MONTH`, `BLOCK_DATE`, `today` e filtrando por `organization_id` (além do RLS); mês anterior: pagamento confirmado de cobrança `PAID`, data local entre o dia 1º do mês anterior e `hoje - interval '1 month'`; entradas e saídas: aluno distinto com linha de `enrollment_modality` cobrindo o instante (`started_at < t` e `ended_at` nulo ou `>= t`), comparando o início do mês no fuso da unidade com agora.
  - Selos: chamar `Students.list` (público) por unidade e selo, `status=ACTIVE`, página de 1, e ler `total`, fora da transação; não muda o módulo de alunos. Marcar com `// ponytail:` (3 consultas por unidade, até 10 unidades; trocar por agregação se RNF-01 reprovar).
  - `billing/OverdueCharges.java`, `list`: aceitar `BLOCKING_SOON`; o `join organization_settings`/`unit_settings` já existe no `from`.
- Interface:
  - `features/home/CoordinatorHomePage.tsx`: tipos; lista de atenção (rótulo, total como botão/ligação, números por unidade quando há mais de uma), atalho `go(unidade | ALL, endereço)` com `scope.select` e `hrefOf` (`overdue`, `overdue?faixa=BLOCKING_SOON`, `collections?quick=DUE_TODAY`, `paymentProofs`, `requests`, `students?seal=…&status=ACTIVE`); quatro `Stat` (Recebido, Em atraso, Alunos ativos, Previsto com `fetchChargePreview`/`useResource` em `/billing/generation-preview`); "Por unidade" com `DataTable`; remove "A receber", a nota `perUnit` e "Pendências por Unidade". Alvos de toque de 44 px e nome acessível em cada número, como o `shortcut` atual.
  - `features/home/PaymentCases.tsx`: prop opcional `children` renderizada no mesmo cartão "Precisa de atenção" (o cartão aparece com casos ou com filhos); o Início do Administrador não muda.
  - `features/charges/OverduePage.tsx`: com `faixa=BLOCKING_SOON`, etiqueta removível "Bloqueiam nos próximos 5 dias" (`belowBar` da `ListPage`); `useOverdue.ts` já repassa `faixa`.
  - `i18n/pt-BR.json` (`home.coordinator.*`, `charges.overdue.*`); chaves sem uso saem.
  - `mocks/handlers.ts`: `/home/coordinator` com os campos novos e `/billing/overdue` com o filtro.
- Segurança: rota só do Coordenador, alcance por `UnitScope`; só contagens e somas, sem dado pessoal novo (os nomes dos pedidos de exclusão continuam como estão).
- Arquivos: os acima; testes `home/CoordinatorHomeIT.java`, `billing/OverdueChargesIT.java`, `mocks/coordinator-home.msw.test.ts`, `features/home/CoordinatorHomePage.test.tsx`, `features/charges/OverduePage.test.tsx`, `e2e/inicio-coordenador.spec.ts`, `visual/casos.ts` (caso `inicio`, já existe); `docs/especificacao/15-inicio-atencao-e-busca.md` e `docs/auditoria/decisoes-canvas.md` (entrada 82).
- Reuso: `Stat`, `Section`, `DataTable`, `PaymentCases`, `useResource`, `useUnitScope`, `Charges.*`, `Students.list`, `GET /billing/generation-preview`.
- Riscos: números do Início divergirem das listas (coberto por CA4 no IT); `AdministratorHomePage.test.tsx` usa `PaymentCases` (rodar na construção); `CoordinatorHomeIT` monta o serviço à mão e passa a precisar do bean `Students`; #924 deve reusar os agregados (extrair lá, não antes); #109 mexe em cobranças (D10).
- Telas que este item pode mudar: Início do Coordenador (referências `inicio-*`); Atrasos, só com `faixa=BLOCKING_SOON` no endereço (nenhuma referência existente muda). Início do Administrador não muda.

## 5. Tarefas

- [x] T1: contrato, especificação (RF-INI-01) e decisões do canvas (82); `CoordinatorHome` com recebido anterior, previsto do mês, entradas e saídas, e as contagens por unidade — cobre CA1, CA2, CA3, CA4, CA10 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=CoordinatorHomeIT -Djacoco.skip=true` e `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest'`
- [x] T2: filtro `BLOCKING_SOON` em `/billing/overdue` — cobre CA4, CA5 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=OverdueChargesIT -Djacoco.skip=true`
- [x] T3: MSW das duas rotas — cobre CA10 — prova: `cd frontend && npx vitest run src/mocks/coordinator-home.msw.test.ts`
- [x] T4: Início do Coordenador (atenção, cartões, "Por unidade", ordem, estados, textos) — cobre CA2, CA6, CA7, CA8, CA9, CA11 — prova: `cd frontend && npx vitest run src/features/home/CoordinatorHomePage.test.tsx src/features/home/AdministratorHomePage.test.tsx && npm run lint && npm run typecheck`
- [x] T5: etiqueta do filtro em Atrasos — cobre CA6 — prova: `cd frontend && npx vitest run src/features/charges/OverduePage.test.tsx`
- [x] T6: e2e (cada número leva à lista filtrada, Previsto, moldura, 360 px) e referências do caso `inicio` — cobre CA6, CA8, CA11 — prova: `cd frontend && npm run e2e:full -- e2e/inicio-coordenador.spec.ts` e `npm run test:visual:docker -- --update-snapshots -g "inicio" --workers=2` (ficar só com `inicio-1440-*` e `inicio-390-*`)
- Etapas: 1 = T1–T2; 2 = T3–T5; 3 = T6.

## 6. Decisões

- D1 (muda o comportamento): "Precisa de atenção" fica no topo, acima dos números, e não ao lado como no canvas, pela regra do dono de 13/12 ("primeiro o que pede ação"). Alternativa: layout do canvas.
- D2: o nome do cartão do dia 1º segue o canvas, "Previsto para 1º de <mês>".
- D3 (muda o comportamento): entram só os grupos da especificação que têm dado e lista filtrada hoje (R2); pedidos de encerramento contam dentro de "Pedidos do portal", que já os mostra com o prazo. "Mercado Pago desconectado" e a situação da assinatura já têm faixa no topo do Início e não se repetem. Ficam fora até terem lista filtrada: convites não aceitos, alunos que fizeram 18 anos, turmas acima da capacidade, turmas sem professor ativo; e os que dependem de função não feita: experimentais e pedidos pelo link, autocadastros, cartão recusado no débito automático. Alternativa: criar os filtros em Alunos e Turmas neste item (mais dois módulos).
- D4: "até o mesmo dia" (RF-INI-01) é do dia 1º do mês anterior até a mesma data menos um mês, no fuso da unidade. A nota do cartão é "X% a mais/a menos que <mês> até o dia N"; sem recebimento anterior, "Nada recebido em <mês> até o dia N".
- D5 (muda o comportamento): percentual = todo o atraso (de qualquer mês) ÷ previsto do mês corrente, como o canvas. Pode passar de 100%. Alternativa: só o atraso com vencimento no mês.
- D6 (muda o comportamento): entrada e saída comparam quem estava ativo no início do mês com quem está agora; matrícula que entra e sai no mesmo mês não conta. Alternativa: contar cada matrícula e encerramento.
- D7 (muda o comportamento): "Por unidade" (RF-INI-01 e canvas) fica com o dinheiro e os alunos; as ações ficam em "Precisa de atenção", com o número por unidade. "A receber" sai: não está na issue nem na especificação, e "Previsto para o dia 1º" ocupa o lugar. Só aparece com duas ou mais unidades à vista (cartão repetido não agrega).
- D8: o "Previsto" reusa a rota da prévia, para os números serem os da tela de destino; o contrato do resumo não os duplica.
- D9 (muda o comportamento): "Contas a pagar da semana" não entra: a issue o deixa para quando a Sprint 15 entregar o cartão, e o "O que entregar" não o pede agora; a tela Contas a pagar já existe, então fica como sugestão de item novo. Alternativa: construir o cartão aqui (módulo financeiro a mais).
- D10: o filtro de bloqueio mexe em cobranças: a issue ganhou `módulo: cobranças`, e a construção espera a #109 (em andamento, mesmo módulo) terminar. O filtro é o menor caminho para o pedido da #109 com "lista filtrada"; alternativa descartada: número sem clique.
- D11: os selos contam só alunos ativos (`status=ACTIVE`), no número e na lista.
- Suposição: a data de bloqueio (`BLOCK_DATE`) é a que a #109 vai exibir na ficha; se a #109 mudar o cálculo, o filtro a segue por usar a mesma constante.

## Construção

- T1 — arquivos: `home/CoordinatorHome.java`, `home/CoordinatorHomeIT.java`, `docs/openapi.yaml`, `docs/especificacao/15-inicio-atencao-e-busca.md`, `docs/auditoria/decisoes-canvas.md` (82) — prova: `verify -Dit.test=CoordinatorHomeIT` e `test -Dtest='OpenApiContractTest,ContractRoutesTest'` → passaram
- T2 — arquivos: `billing/Charges.java` (`blockingSoon()`), `billing/OverdueCharges.java`, `billing/OverdueChargesIT.java` — prova: `verify -Dit.test=OverdueChargesIT` → passou
- T3 — arquivos: `mocks/handlers.ts`, `mocks/coordinator-home.msw.test.ts` — prova: `npx vitest run` do arquivo → passou
- T4 — arquivos: `features/home/CoordinatorHomePage.tsx` e `.test.tsx`, `features/home/PaymentCases.tsx`, `i18n/pt-BR.json` — prova: testes do Início do Coordenador e do Administrador, `npm run lint`, `npm run typecheck`, `npm run test:estrutura` (962) → passaram
- T5 — arquivos: `features/charges/OverduePage.tsx` e `.test.tsx` — prova: `npx vitest run` do arquivo → passou

### Pausa para troca de sessão (24/12/2026, 16h)

- Feito e commitado: etapa 1 (T1, T2) e etapa 2 (T3 a T5), com as provas acima.
- T6, em andamento: `frontend/e2e/inicio-coordenador.spec.ts` alterado (vai neste commit WIP), sem resultado de execução registrado; o teste visual do caso `inicio` (`--update-snapshots -g "inicio"`) foi interrompido no meio, e nenhuma referência mudou.
- Próximo passo: `construir 923` a partir da T6 (rodar o e2e do spec e gerar as referências `inicio-1440-*` e `inicio-390-*`), depois `verificar` e `entregar`. Sem PR aberto; a etiqueta `em andamento` continua.

### Retomada (24/12/2026)

- T6 — arquivos: `frontend/e2e/inicio-coordenador.spec.ts`, `frontend/visual/referencias/inicio-{1440,390}-{claro,escuro}.png` — prova: `npm run e2e:full -- e2e/inicio-coordenador.spec.ts` → 6 passaram; `npm run test:visual:docker -- --update-snapshots -g "inicio" --workers=2` → 28 passaram, só as 4 referências `inicio-*` mudaram
Testes do item: `npm run lint`, `npm run typecheck` → passaram; `npx vitest run` dos 4 arquivos do item → 76 passaram; `test -Dtest='OpenApiContractTest,ContractRoutesTest'` → passou; `verify -Dit.test='CoordinatorHomeIT,OverdueChargesIT'` → 19 passaram
Arquivos contáveis: 17.
Referências visuais: `inicio-1440-claro.png`, `inicio-1440-escuro.png`, `inicio-390-claro.png`, `inicio-390-escuro.png` (mostram só a primeira dobra; cartões e "Por unidade" ficam abaixo e são cobertos pelo teste da tela e pelo e2e)
Ambiente: no Windows com `core.autocrlf=true`, `frontend/scripts/visual-docker.sh` sai com CRLF nesta worktree e o `bash` recusa (`set: pipefail`); foi convertido para LF só durante a execução (pelo Git Bash; pelo PowerShell o `bash` não acha o `node`) e restaurado, sem mudança no Git.

## Verificação

### Rodada 1 — CORRIGIR_CODIGO — 24/12/2026, estado e555ad6ca3b123e599ed4b9f51a614c71f4ee194

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `CoordinatorHomeIT` 11/11 (`previousMonth`: 600 no mês anterior, corte em 28/02, estornado fora) |
| CA2 | PASSOU | IT (`monthDueCents` sem a cancelada) e `CoordinatorHomePage.test` (percentual, previsto zero, "nenhuma cobrança") |
| CA3 | PASSOU | IT `studentFlow` (total 1/1; troca de unidade é saída na origem e entrada no destino) |
| CA4 | PASSOU | por unidade: IT `attentionCounts`, `OverdueChargesIT` e leitura das consultas de destino (`Charges.quick`, `PaymentProofs.list` + `groupProofs`, `PortalRequests.list`, `Students.list`) |
| CA5 | PASSOU | `OverdueChargesIT` `blockingSoon` (hoje e hoje + 5 entram; hoje + 6, passado e unidade sem conta ficam fora) |
| CA6 | PASSOU | e2e do spec 6/6 (total em "Todas", número da unidade, etiqueta remove o filtro); a quantidade do total está em R3, abaixo |
| CA7 | PASSOU | `CoordinatorHomePage.test` (só grupos com contagem; sem nenhum, sem cartão) |
| CA8 | PASSOU | `CoordinatorHomePage.test` e e2e (prévia da geração, mês no título, abre Próximas mensalidades) |
| CA9 | PASSOU | `CoordinatorHomePage.test` (linha por unidade, some com uma unidade, "Pendências" escolhe a unidade) |
| CA10 | PASSOU | `CoordinatorHomeIT` (404, 403, RLS, sem auditoria) e MSW |
| CA11 | PASSOU | ordem e estados no teste da tela, axe nos dois temas no teste da tela, 360 px no e2e |
| R3 (total de cada grupo = lista) | NÃO PASSOU | termos, cadastro incompleto e e-mail: o total soma aluno repetido (achado 1) |

Comandos:
- `mvnw test` → passou; `verify -Dit.test='CoordinatorHomeIT,OverdueChargesIT'` → 19/19
- `npm run lint`, `typecheck`, `build` → passaram; `test:estrutura` → 962/962
- `vitest run` dos 4 arquivos do item → 76/76; `vitest related` (CoordinatorHomePage, PaymentCases, OverduePage) → 1725/1725 em 100 arquivos (15 min)
- `e2e:full -- e2e/inicio-coordenador.spec.ts` → 6/6
- `test:visual:docker -- -g "inicio" --workers=2`, sem atualizar → 28/28: `inicio`, `inicio-administrador`, `inicio-professor`, `plataforma-inicio`, `portal-inicio-responsavel`, `portal-inicio-em-dia` e `site-inicio` (1440 e 390, claro e escuro) passaram (`visual-docker.sh` em LF só durante a execução, restaurado)
- Rotas e telas: segue o padrão de rotas e telas (`test:estrutura` verde e e2e da tela dentro da moldura)
- Regras R1 a R15: R1 e R8 com achado (2 e 3); as demais sem achado ou não se aplicam

Achados:
1. obrigatório, código, `frontend/src/features/home/CoordinatorHomePage.tsx` (`total: data.units.reduce(...)`) com `backend/src/main/java/br/com/ctcore/home/CoordinatorHome.java` (`seal`) — esperado (R3): o número do total igual à quantidade da lista aberta em "Todas"; observado: o total soma as unidades, e `Students.inUnits` põe o aluno em toda unidade onde ele tem modalidade, **ativa ou encerrada**; quem tem duas unidades, ou já trocou de unidade, e tem termo pendente, cadastro incompleto ou e-mail com problema conta 2 no Início e 1 na lista; evidência: `Students.java`, `inUnits` (linhas 384-386), e a soma no front; corrigir: o servidor manda o total distinto dos três selos (uma chamada de `Students.list` com as unidades à vista, por selo), com campo no contrato, MSW e plano §4; o front usa esse total nos três grupos (os números por unidade ficam); IT com aluno encerrado numa unidade e ativo em outra.
2. obrigatório, código, `CoordinatorHomePage.tsx`, colunas `students` e `pendings` — esperado (R8): contagem no centro; observado: `numeric: true`, que alinha à direita (`DataTable.tsx`, `alignOf`); corrigir: `align: "center"` nas duas.
3. obrigatório, código, `CoordinatorHomePage.tsx`, coluna `received` — esperado (R1): uma coluna, uma informação; observado: a célula traz o recebido e, embaixo, "mês anterior: R$ ..."; corrigir: coluna própria para o mês anterior (dinheiro à direita), ajustando textos e teste.
- sugestão, código, `CoordinatorHome.java` — a lista em "Todas" inclui unidade desativada (ex.: atraso antigo) e o Início não.
- sugestão, código, `CoordinatorHomePage.tsx` — erro só da prévia derruba a tela inteira; pela R15 caberia no cartão do Previsto (o CA11 aceita como está).
- sugestão, código, `mocks/coordinator-home.msw.test.ts` — o laço sobre `items` passa mesmo com a lista vazia; exigir ao menos um item.
- sugestão, código, `PaymentCases.tsx` — reindentar o `<ul>` dentro de `items.length > 0`.

### Correção da rodada 1

Causa: produto.

- Achado 1 (total dos selos somava aluno repetido): o servidor manda o total distinto (`termPendingCount`, `incompleteCount`, `emailProblemCount` em `CoordinatorHome`, por `Students.list` com as unidades à vista) e o front o usa nos três grupos; os números por unidade ficam. Arquivos: `home/CoordinatorHome.java` e `CoordinatorHomeIT.java`, `docs/openapi.yaml`, `mocks/handlers.ts`, `CoordinatorHomePage.tsx` e `.test.tsx`, `e2e/inicio-coordenador.spec.ts` (dados) — prova: IT `sealTotalCountsStudentOnce` (encerrado numa unidade e ativo em outra: 1 e 1 por unidade, 1 no total) e teste da tela → passaram
- Achado 2 (contagem à direita): `align: "center"` em "Alunos Ativos" e "Pendências" — prova: `CoordinatorHomePage.test.tsx` → passou
- Achado 3 (duas informações numa célula): coluna própria "Mês Anterior", dinheiro à direita (`i18n/pt-BR.json`) — prova: `CoordinatorHomePage.test.tsx` → passou
Testes do item: `npm run lint`, `npm run typecheck` → passaram; `npx vitest run` dos 4 arquivos do item → 77 passaram; `test -Dtest='OpenApiContractTest,ContractRoutesTest'` → passou; `verify -Dit.test=CoordinatorHomeIT` → 12 passaram
Desvios: o plano técnico (§4) não lista os três totais novos de `CoordinatorHome`; o contrato é a referência (a construção não edita o §4). Os achados opcionais da rodada 1 não foram feitos.

### Correção da entrega

Rodada de correção 2. Causa: produto (visual); os outros dois vermelhos do CI do PR #1100 não são do item (ambiente e teste instável).

- Visual do CI: 544 passaram e 12 falharam (`gestao-faixa-aviso` 1440 claro e escuro; `assinatura-faixa-atraso` e `assinatura-faixa-suspensa` 1440 e 390, claro e escuro; `assinatura-faixa-somente-leitura` 1440 claro e escuro). São o próprio Início do Coordenador com a faixa no topo, mudança pedida pelo item; o filtro `inicio` não os pegava. Referências regeradas — prova: `npm run test:visual:docker -- --update-snapshots -g "faixa-aviso|assinatura-faixa" --workers=2` → 20 passaram, só essas 12 mudaram (uma conferida à vista). CI pegou o que o local não pegou: casos visuais do Início cujo nome não tem `inicio` (achar os casos pela rota `/` em `visual/casos.ts`).
- Telas que este item pode mudar: as referências do Início incluem também `gestao-faixa-aviso-*` e `assinatura-faixa-{atraso,somente-leitura,suspensa}-*`.
- `frontend` do CI: 1 falha em 4550, `PortalStates` "sem permissão no 403" (teste instável já aberto, #1102; fora do diff) — prova: `npx vitest run src/features/portal/PortalStates.test.tsx` → 30 passaram.
- `backend` do CI: `./mvnw -B verify` cortado aos 22 minutos, sem teste vermelho até o corte (`CoordinatorHomeIT` 12/12 em 17,6 s, `OverdueChargesIT` 8/8 em 4 s); nas runs recentes da `dev` o mesmo passo levou até 22 min. Ambiente: nada a corrigir no código, rodar o CI de novo.

### Rodada 2 — OK — 24/12/2026, estado 8dfab3c2a5e9f2b35f21a95cb7ccc0dc1b37bf12

| Critério | Status | Evidência |
|---|---|---|
| CA1, CA2, CA3, CA10 | PASSOU | `CoordinatorHomeIT` 12/12 e testes da tela |
| CA4 | PASSOU | IT `sealTotalCountsStudentOnce` (1 e 1 por unidade, 1 no total) e teste da tela (total do servidor, não a soma); os demais grupos não se repetem entre unidades (cobrança, pedido e envio de comprovante têm uma só unidade: `payableAll` recusa lote de unidades diferentes) |
| CA5 | PASSOU | `OverdueChargesIT` 8/8 |
| CA6, CA8, CA11 | PASSOU | e2e do spec 6/6, testes da tela e visual |
| CA7, CA9 | PASSOU | `CoordinatorHomePage.test` |
| R3 (total de cada grupo = lista) | PASSOU | `Students.list` com as unidades à vista, o mesmo filtro da lista (`seal` + `status=ACTIVE`) |

Achados da rodada 1: 1 (total dos selos), 2 (contagens no centro) e 3 (coluna "Mês Anterior" própria) corrigidos.

Comandos:
- `mvnw test` (inclui contrato) → passou; `verify -Dit.test=CoordinatorHomeIT,OverdueChargesIT` → 20/20
- `npm run lint`, `typecheck`, `build`, `test:estrutura` → passaram
- `vitest run` dos 4 arquivos do item → 77/77; `vitest related` (CoordinatorHomePage, PaymentCases, OverduePage), em 2 shards → 1726/1726 em 100 arquivos
- `e2e:full -- e2e/inicio-coordenador.spec.ts` → 6/6 (esperou a fila 252 s)
- `test:visual:docker -- -g "inicio|cobrancas-atrasados" --workers=2`, sem atualizar → 44/44: `inicio`, `inicio-administrador`, `inicio-professor`, `plataforma-inicio`, `portal-inicio-responsavel`, `portal-inicio-em-dia`, `site-inicio`, `cobrancas-atrasados`, `cobrancas-atrasados-faixa`, `cobrancas-atrasados-selecao` e `cobrancas-atrasados-envio` (1440 e 390, claro e escuro) passaram (`visual-docker.sh` em LF só durante a execução, restaurado)
- Rotas e telas: segue o padrão (`test:estrutura` verde e e2e da tela dentro da moldura)
- Regras R1 a R15: sem achado obrigatório

Achados: nenhum obrigatório. As 4 sugestões da rodada 1 continuam opcionais.

### Rodada 3 — OK — 24/12/2026, estado 0c50dabcf09ba02df6758d53e71663e65e551e84

Confere a "Correção da entrega". Desde o estado da rodada 2 o item só mudou as 12 referências visuais e este arquivo; o resto do diff é a `dev` trazida por merge (#1011).

| Critério | Status | Evidência |
|---|---|---|
| CA1, CA2, CA3, CA4, CA5, CA10, R3 | PASSOU | `CoordinatorHomeIT` 12/12, `OverdueChargesIT` 8/8 e 77 testes do item no front |
| CA6, CA8, CA11 | PASSOU | e2e do spec 6/6, testes da tela e visual |
| CA7, CA9 | PASSOU | `CoordinatorHomePage.test` |
| Visual do CI (12 casos) | PASSOU | referências novas batem sem atualizar; 3 abertas à vista (`somente-leitura-1440-claro`, `suspensa-390-escuro`, `gestao-faixa-aviso-1440-escuro`): o Início novo com a faixa no topo |

Comandos:
- `mvnw test` → 242/242; `verify -Dit.test=CoordinatorHomeIT,OverdueChargesIT` → 20/20
- `npm run lint`, `typecheck`, `build` → passaram; `test:estrutura` → 965/965
- `vitest run` dos 4 arquivos do item → 77/77; `vitest related` (CoordinatorHomePage, PaymentCases, OverduePage), em 2 shards → 1733 de 1734 (a falha está em "Instáveis")
- `e2e:full -- e2e/inicio-coordenador.spec.ts` → 6/6
- `test:visual:docker -- -g "inicio|faixa-aviso|assinatura-faixa|cobrancas-atrasados" --workers=2`, sem atualizar → 64/64: `inicio`, `inicio-administrador`, `inicio-professor`, `plataforma-inicio`, `portal-inicio-responsavel`, `portal-inicio-em-dia`, `gestao-faixa-aviso`, `assinatura-faixa-{atraso,somente-leitura,suspensa,administrador}`, `cobrancas-atrasados` e `cobrancas-atrasados-{faixa,selecao,envio}` (1440 e 390, claro e escuro) passaram (`visual-docker.sh` em LF só durante a execução, restaurado)
- Rotas e telas: segue o padrão (`test:estrutura` verde e e2e da tela dentro da moldura)

Instáveis:
- `NewAnnouncementPage.test.tsx` "CA25: o campo de agendamento só aparece em Agendar..." — estouro de 20 s uma vez no `vitest related`; o arquivo sozinho passou 3 de 3 (30/30, `--maxWorkers=2`). Fora do diff do item.

Achados: nenhum obrigatório. As 4 sugestões da rodada 1 continuam opcionais. Nota para a entrega: o passo `verify` do job `backend` do CI tem teto de 22 minutos e foi cortado no PR #1100; rodar de novo pode cortar outra vez.

## Entrega

**O que muda:** o Início do Coordenador (RF-INI-01, RN-INI-01 a 03, RN-INA-03). Cartão "Números do mês" com recebido, percentual e previsto; "Previsto para o dia 1º"; pendências clicáveis que abrem a lista já filtrada, com total igual ao da lista; tabela por unidade (alunos ativos, pendências, mês anterior e recebido). Back-end em `home/CoordinatorHome.java`, filtro de "bloqueio em breve" em `billing/OverdueCharges.java`, contrato em `docs/openapi.yaml`, MSW e spec e2e.

**Como foi verificado:** rodada 3 `OK` (estado `0c50dab`, depois da correção da entrega: 12 referências visuais novas). Testes do item: `CoordinatorHomeIT` 12/12, `OverdueChargesIT` 8/8, 77 unitários do front, `OpenApiContractTest` e `ContractRoutesTest`, e2e `inicio-coordenador.spec.ts` 6/6, visual 64/64 no Docker (`inicio`, `faixa-aviso`, `assinatura-faixa`, `cobrancas-atrasados` e casos vizinhos, 1440 e 390, claro e escuro, sem atualizar referências). Instável fora do diff, anotado na verificação: `NewAnnouncementPage.test.tsx` "CA25" (estouro de 20 s uma vez, passou isolado 3 de 3).

**Decisões:** as do arquivo do item, seção "Decisões". Ponto que quem revisa precisa saber: o total de cada selo (alunos com termo pendente, cadastro incompleto e e-mail com problema) vem do servidor, distinto por aluno, e não da soma das unidades (achado 1 da rodada 1).

**Limitações e sugestões não feitas:** unidade desativada aparece em "Todas" e não no Início; erro só da prévia derruba a tela inteira (o CA11 aceita); o teste MSW passa com lista vazia; reindentação do `<ul>` em `PaymentCases.tsx`. Referências visuais mostram só a primeira dobra; cartões e "Por unidade" ficam com o teste da tela e o e2e.

**Base:** `origin/dev` trazido por `git merge` nesta entrega (inclui #1011 e #1101), sem conflito. A regressão local não foi rodada de novo aqui: a da verificação vale, e o CI do PR roda sobre a branch já com a base. Atenção ao CI: o `verify` do job `backend` teve teto de 22 minutos cortado no PR #1100; se cortar de novo, é o mesmo teto (#1101), não o item.
