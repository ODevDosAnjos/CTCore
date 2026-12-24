# 923 — Início do Coordenador: números do mês, Previsto para o dia 1º e pendências clicáveis

Origem: issue #923 (Sprint 13; RF-INI-01, RN-INI-01 a 03, RN-INA-03; decisão do dono de 10 e 13/12/2026; comentários do dono com a nota P3 e os bloqueios vindos da #109). Branch: `item/923-inicio-coordenador`.
Tempos: especificar 4 · construir ~15 (interrompida pela troca de sessão)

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
- [ ] T6: e2e (cada número leva à lista filtrada, Previsto, moldura, 360 px) e referências do caso `inicio` — cobre CA6, CA8, CA11 — prova: `cd frontend && npm run e2e:full -- e2e/inicio-coordenador.spec.ts` e `npm run test:visual:docker -- --update-snapshots -g "inicio" --workers=2` (ficar só com `inicio-1440-*` e `inicio-390-*`)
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
