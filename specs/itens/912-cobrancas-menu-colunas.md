# 912 — Cobranças: Em atraso e Recebimentos no menu, colunas Tipo, Modalidade e Mês

Origem: issue #912 (Sprint 11.6, depois de #891 e #892; faixa de totais definida pelo dono em 13/12/2026), RF-COB-01, RF-COB-06, RF-COB-08. Branch: `item/912-cobrancas-menu-colunas`.
Tempos: especificar 5 · construir 131

## 1. Objetivo

Deixar as três telas do Financeiro (Cobranças, Atrasos, Recebimentos) no padrão novo: Cobranças com as colunas Tipo, Modalidade e Mês, "Meio" sem o valor e sem os três atalhos no alto; uma faixa de totais em cartões largos e clicáveis, a mesma nas três telas; e Recebimentos com filtro de período no lugar do "dia". O menu Financeiro com Atrasos e Recebimentos já veio da #891 (e o nome "Atrasos" da #954); aqui só se confere.

Fora do escopo: a tela Prévia da geração (volta ao menu na #915); Resumo do mês (#794), Início do Coordenador (#923) e análise detalhada (#953); botão "Colunas" novo em Cobranças (RNF-57: só onde a tela já tem esse menu; ver D6); mudar as outras listas que usam `ListSummary`.

## 2. Requisitos

- R1: Cobranças não tem, no alto, os botões "Recebimentos", "Prévia da Geração" e "Ver Atrasados"; só a ação principal "Nova" (quem tem permissão).
- R2: A tabela de Cobranças tem as colunas separadas Tipo, Modalidade e Mês (MM/AAAA); a coluna "Meio" mostra só o meio, sem o valor (R1 das regras de tela). Cobrança sem modalidade ou sem mês mostra traço.
- R3: Os totais de Cobranças são cartões largos na largura da tabela: cartão Total (valor grande, "N cobranças", barra de composição Pago / Em aberto / Outras com legenda e valores), cartão "Em aberto" (valor e "R$ X em atraso") e cartão "Pago" (valor). Todos os números são do que está filtrado (unidade, período, modalidade, busca, situação), nunca do mês inteiro.
- R4: A conta fecha: Total = Pago + Em aberto + Outras; "Outras" (cancelada, renegociada, estornada) aparece nomeada e com o motivo no texto de ajuda, só quando for maior que zero; nunca como diferença sem nome.
- R5: Cada cartão de situação é um atalho de filtro: clicar em "Em aberto" aplica `status=PENDING,DUE_TODAY,OVERDUE,IN_REVIEW`; em "Pago", `status=PAID,PAID_LATE`; clicar de novo tira o filtro. O cartão com o filtro ativo fica marcado (`aria-pressed`). O endereço acompanha (`useQueryParams`, nunca `window.history`). O cartão Total não é atalho.
- R6: Atrasos usa o mesmo componente: cartão "Total em atraso" (valor, "N cobranças", barra Até 30 dias / Mais de 30 dias), cartão "Alunos" (quantos alunos distintos) e cartões "Até 30 dias" e "Mais de 30 dias" (valor e quantidade), os dois últimos atalhos de filtro (`faixa=UP_TO_30|OVER_30`), com o mesmo comportamento de clique e de marca.
- R7: Recebimentos usa o mesmo componente: cartão "Recebido no período" (valor, "N pagamentos", barra de composição por meio) e um cartão por meio recebido (valor e quantidade), cada um atalho que filtra a tela (os dois blocos "Por meio" e "Por pessoa") por esse meio, com o mesmo clique e a mesma marca.
- R8: Recebimentos tem filtro de período (Hoje, Ontem, 7, 15 e 30 dias ou datas escolhidas, no fuso da unidade), no endereço (`?from=&to=`); padrão Hoje. Só aceita datas de hoje para trás e não antes da criação da unidade; o fim não vem antes do início; intervalo de até 366 dias. O servidor recusa o que fugir (400, com o campo), e todos os totais somam o período inteiro.
- R9: Dinheiro alinhado à direita e em algarismos tabulares (R8); no celular (a partir de 360 px) os cartões ficam um embaixo do outro; quatro estados e axe nos dois temas.
- R10: O componente é uma variante nova ao lado de `ListSummary` (que fica como está para as outras listas), registrada na vitrine nos dois temas.
- R11: Isolamento: Recebimentos, Atrasos e Cobranças continuam filtrando por organização e por alcance do perfil; período e filtros novos não vazam outra organização nem unidade fora do alcance do Administrador.

## 3. Critérios de aceite

- CA1 (R1): dado o Coordenador em Cobranças (larga e estreita), quando a tela carrega, então não há links "Recebimentos", "Prévia da Geração" nem "Ver Atrasados" no alto, e há o botão "Nova".
- CA2 (R2): dado uma mensalidade (Judô, 2026-11) e uma avulsa sem modalidade, quando a lista carrega, então a primeira mostra "Mensalidade", "Judô", "11/2026" em colunas próprias e a segunda mostra "Avulsa" e traço em Modalidade e Mês; a coluna Meio de uma paga em Pix mostra "Pix" sem valor.
- CA3 (R3, R4): dado um filtro com Pago R$ 400,00, Em aberto R$ 800,00 (R$ 200,00 em atraso) e uma cancelada de R$ 300,00, quando carrega, então o cartão Total mostra R$ 1.500,00 e "N cobranças", a barra tem Pago, Em aberto e "Outras · R$ 300,00" com o motivo no texto de ajuda, e a soma dos três é igual ao total; o cartão Em aberto mostra "R$ 200,00 em atraso".
- CA4 (R4): dado um filtro sem cancelada, renegociada nem estornada, quando carrega, então "Outras" não aparece.
- CA5 (R5): dado a lista sem filtro, quando clica em "Em aberto", então a tabela mostra só abertas, o endereço traz `status=PENDING,DUE_TODAY,OVERDUE,IN_REVIEW` e o cartão fica marcado; quando clica de novo, então o filtro e o parâmetro saem e a marca some; "Pago" idem com `PAID,PAID_LATE`.
- CA6 (R3): dado trocar a unidade na moldura ou o período em Filtros, quando a lista recarrega, então os números dos cartões mudam para o novo filtro.
- CA7 (R6): dado 3 atrasadas de um aluno (10 dias, R$ 100,00 cada) e 1 de outro (40 dias, R$ 50,00), quando abre Atrasos, então Total em atraso R$ 350,00 e "4 cobranças", Alunos 2, Até 30 dias R$ 300,00 (3), Mais de 30 dias R$ 50,00 (1); clicar em "Mais de 30 dias" lista só a de 40 dias e põe `faixa=OVER_30` no endereço; clicar de novo limpa.
- CA8 (R7): dado recebimentos em Pix (R$ 100,00) e dinheiro (R$ 50,00) no período, quando abre Recebimentos, então "Recebido no período" mostra R$ 150,00 e "2 pagamentos" com barra por meio, há um cartão por meio, e clicar em "Pix" deixa os blocos só com Pix e o cartão marcado; de novo, volta tudo.
- CA9 (R8): dado Recebimentos, quando escolhe "7 dias" ou datas, então o endereço traz `from` e `to`, a lista soma o período inteiro (pagamentos de dias diferentes) e o padrão é Hoje; dado `from` posterior a `to`, `to` futuro, `from` anterior à criação da unidade ou intervalo maior que 366 dias, então o servidor responde 400 com o campo e a tela mostra o aviso sem pedir.
- CA10 (R8, R11): dado Administrador sem alcance à unidade pedida, quando chama `GET /billing/daily-receipts` com período, então a resposta é vazia sem revelar a data de criação; dado pagamento de outra organização no período, então não entra nos totais; dado Professor, então 403.
- CA11 (R6, R11): dado Administrador com alcance a uma unidade, quando chama `GET /charges/overdue?faixa=OVER_30`, então só vê atrasadas das unidades dele e os totais (`totals`) acompanham o filtro; outra organização nunca entra.
- CA12 (R9): dado 360 px, quando abre as três telas, então os cartões ficam um embaixo do outro, sem rolagem lateral; axe sem violações nos dois temas; os quatro estados (carregando, vazio, erro, sem permissão) seguem funcionando.
- CA13 (R10): dado a vitrine, quando abre `/dev/vitrine`, então a nova faixa aparece, nos dois temas, com cartão marcado e com "Outras".
- CA14 (R1, R2, R3): dado Cobranças aberta no menu, quando navega, então abre dentro da moldura (padrão de rotas e telas) e o item "Atrasos"/"Recebimentos" do menu abre as respectivas telas.

## 4. Plano técnico

- Dados: não muda (sem migração); só consultas novas.
- API (contrato em `docs/openapi.yaml`, MSW junto):
  - `GET /charges`: `totals` ganha `overdueCents` (soma das OVERDUE do filtro, inclusa em `openCents`). "Outras" = `amountCents - paidCents - openCents`, calculado na tela.
  - `GET /charges/overdue`: novo parâmetro `faixa` (`UP_TO_30` = até 30 dias de atraso; `OVER_30` = mais de 30; outro valor 400); a resposta ganha `totals`: `{count, amountCents, students, upTo30: {count, amountCents}, over30: {count, amountCents}}` sobre o filtro (unidade, busca, faixa). `totalCents` fica por compatibilidade.
  - `GET /billing/daily-receipts`: `date` sai; entram `from` e `to` (AAAA-MM-DD, padrão hoje no fuso da unidade, `to` padrão `from`); resposta troca `date` por `from` e `to`; `today` e `since` ficam. Regras de 400 em R8; unidade fora do alcance devolve vazio com `since = today`. Continua só leitura, sem CSRF nem auditoria.
- Interface:
  - Componente `TotalsCards` (a criar, variante de `ListSummary`): cartões `{id, label, value, hint?, help?, onClick?, active?}` e barra de composição `{segments: [{label, valueText, cents, tone}]}` no cartão com `composition`; botão com `aria-pressed` quando é atalho; grade que vira coluna única no celular. Cores só por tokens (sem classe solta fora do componente).
  - Cobranças: `ChargesPage.tsx` (cabeçalho só com título; colunas), `ChargeCards.tsx` (`ReferenceCell` vira células Tipo, Modalidade, Mês; `MethodCell` só o meio), `summary` com `TotalsCards`; o clique usa `useQueryParams`/`set` do `QueryPage` (passar `get`/`set` ao `summary`).
  - Atrasos: `OverduePage.tsx` com `summary`; `useOverdue.ts` passa `faixa` e devolve `totals` em `counts`.
  - Recebimentos: `DailyReceiptsPage.tsx` troca as setas e o calendário de dia por `PeriodFilter` (já tem os atalhos Hoje, Ontem, 7, 15, 30 dias e datas), estado no endereço; cartões e filtro por meio no cliente (os pagamentos do período vêm na resposta); `useDailyReceipts.ts` com `from`/`to`; `receiptRows.ts` recalcula os blocos "Por meio" e "Por pessoa" a partir dos pagamentos filtrados.
  - Vitrine: `Vitrine.tsx` com a faixa nova.
  - Textos só em `pt-BR.json` (`charges.cards.*`, `charges.overdue.cards.*`, `charges.daily.cards.*`, colunas Tipo, Modalidade, Mês); saem `charges.daily.open`, `charges.preview.open`, `charges.seeOverdue` e as chaves de data do dia se ficarem sem uso.
- Segurança: leitura, permissão `COLLECTIONS` conferida no servidor como hoje; `faixa`, `from`, `to` validados; consultas parametrizadas; sem dado novo pessoal.
- Arquivos (vistos no repositório):
  - Back-end: `billing/Charges.java` (record `Totals`, a consulta de totais), `billing/OverdueCharges.java` (`Filter`, `OverdueList`, `list`), `billing/ChargeController.java` (parâmetro `faixa` da rota de atrasos), `payment/DailyReceipts.java` (`day`, `Day`) e `payment/DailyReceiptsController.java`; `docs/openapi.yaml` (`ChargeList.totals`, `OverdueList`, `/billing/daily-receipts`, `DailyReceipts`).
  - ITs: `ChargesIsolationIT`, `OverdueChargesIT`, `DailyReceiptsIT`, `DailyReceiptsIsolationIT` (alterar); `ChargeRefundIT` usa daily-receipts (ajustar o que mudar).
  - Front: os de Interface acima, mais `features/charges/types.ts` (`ChargeList.totals`, `OverdueList`, `DailyReceipts`), `features/charges/useCharges.ts`, `mocks/handlers.ts` (`/charges`, `/charges/overdue`, `/billing/daily-receipts`), `mocks/dailyReceipts.msw.test.ts`, `mocks/cenarios-cobrancas.msw.test.ts`, testes `ChargesPage.test.tsx`, `OverduePage.test.tsx`, `DailyReceiptsPage.test.tsx`, `receiptRows.test.ts`, `TotalsCards.test.tsx` (a criar), `frontend/e2e/cobrancas.spec.ts`, `frontend/visual/casos.ts` (casos das três telas e o da vitrine).
  - Especificação: `docs/especificacao/10-cobrancas.md` (RF-COB-01, 06 e 08: faixa de totais em cartões; Prévia fora do alto), `docs/design/README.md` (linha do Modelo de Lista: variante `TotalsCards`).
- Reuso: `ListPage`/`QueryPage` (`summary` já recebe a página), `PeriodFilter`, `useQueryParams`, `formatCurrency`, `useUnitScope`, `Charges.overdue(...)` e `MultiFilter` no servidor.
- Riscos: totais de Atrasos e de Recebimentos mudam de contrato (testes antigos de `date` quebram: ajustar); `ChargesIsolationIT` e MSW precisam bater com o OpenAPI (`OpenApiContractTest`); referências visuais: só as três telas e a vitrine, sem tocar outras listas.
- Telas que este item pode mudar: Cobranças, Atrasos, Recebimentos e a vitrine (`/dev/vitrine`); nenhuma outra lista (o `ListSummary` não é alterado).

## 5. Tarefas

- [x] T1: back-end de Cobranças: `totals.overdueCents` na consulta e no OpenAPI — cobre CA3, CA6 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=ChargesIsolationIT -Djacoco.skip=true` (IT com Pago, Em aberto, Em atraso e Cancelada)
- [x] T2: back-end de Atrasos: `faixa` e `totals` (alunos, até 30 e mais de 30), com isolamento e OpenAPI — cobre CA7, CA11 — prova: mesmo comando com `-Dit.test=OverdueChargesIT`
- [x] T3: back-end de Recebimentos: `from`/`to` no lugar de `date`, validações, OpenAPI; ajustar `ChargeRefundIT` se usar `date` — cobre CA9, CA10 — prova: `-Dit.test=DailyReceiptsIT,DailyReceiptsIsolationIT` (e `ChargeRefundIT` se mexer) e `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest'`
- [x] T4: tipos, `useCharges`/`useOverdue`/`useDailyReceipts` e handlers MSW batendo com o contrato — cobre CA3, CA7, CA9 — prova: `cd frontend && npx vitest run src/mocks/dailyReceipts.msw.test.ts src/mocks/cenarios-cobrancas.msw.test.ts`
- [x] T5: componente `TotalsCards` com teste e entrada na vitrine (nos dois temas; marcado, "Outras") — cobre CA13, CA12 — prova: `cd frontend && npx vitest related src/components/query/TotalsCards.tsx src/dev/Vitrine.tsx --run`
- [x] T6: Cobranças: sem os três botões, colunas Tipo/Modalidade/Mês, Meio sem valor, cartões com atalho de filtro e endereço — cobre CA1–CA6 — prova: `cd frontend && npx vitest related src/features/charges/ChargesPage.tsx src/features/charges/ChargeCards.tsx --run`
- [x] T7: Atrasos com os cartões e a faixa no endereço — cobre CA7 — prova: `cd frontend && npx vitest related src/features/charges/OverduePage.tsx --run`
- [x] T8: Recebimentos com `PeriodFilter` no endereço, cartões e filtro por meio no cliente; recalcular blocos — cobre CA8, CA9 — prova: `cd frontend && npx vitest related src/features/charges/DailyReceiptsPage.tsx src/features/charges/receiptRows.ts --run`
- [x] T9: textos pt-BR (e remoção dos sem uso), checagem do padrão de rotas e e2e das três telas dentro da moldura e a 360 px com axe — cobre CA12, CA14 — prova: `cd frontend && npm run lint && npm run typecheck && npx playwright test e2e/cobrancas.spec.ts` (via `npm run e2e:full -- e2e/cobrancas.spec.ts`)
- [x] T10: casos visuais (Cobranças com cartões e filtro ativo, Atrasos, Recebimentos, vitrine) e regerar só as referências deles; atualizar `10-cobrancas.md` e `docs/design/README.md` — cobre CA12, CA13 — prova: `cd frontend && npm run test:visual:docker -- --update-snapshots -g "cobrancas|vitrine" --workers=2`
- Etapas: 1 = T1–T4 (servidor e contrato), 2 = T5–T6 (componente e Cobranças), 3 = T7–T10 (Atrasos, Recebimentos, prova e visual).

## 6. Decisões

- D1 (muda o comportamento): "Em aberto" e "Pago" aplicam o filtro de situação (`status` com vários valores, que o servidor já aceita) e os números seguem o filtro; com "Pago" ativo o cartão "Em aberto" mostra R$ 0,00. Alternativa descartada: cartões sempre do conjunto sem o filtro de situação (exigiria segunda consulta); a issue diz "do que está filtrado".
- D2: "Outras" = Total − Pago − Em aberto, calculado na tela (sem campo novo no servidor); "em atraso" vem de `overdueCents`, campo novo. Alternativa: servidor devolver `otherCents` (redundante).
- D3 (muda o comportamento): Atrasos tem os cartões Total em atraso, Alunos, Até 30 dias e Mais de 30 dias; só os dois últimos filtram (`faixa`, no servidor, para a lista e os totais baterem). Em "mais de 30" conta o atraso maior que 30 dias.
- D4 (muda o comportamento): Recebimentos troca `date` por `from`/`to` (quebra o contrato antigo; o único cliente é a própria tela, por isso sem período de transição). Intervalo máximo de 366 dias, como em Cobranças (a especificação não fixava limite). O filtro por meio é feito no cliente sobre `payments` (a resposta já traz a lista do período).
- D5: Prévia da Geração perde o botão em Cobranças e fica alcançável só pelo endereço `/cobrancas/previa` até a #915 devolvê-la ao menu; a issue diz que a Prévia "já está no menu", mas a #891 (D5) a deixou fora. O dono decidiu tirar o botão em 13/12/2026; segue-se a issue.
- D6: "Meio" e "Criado por" ficam como colunas visíveis (a RF-COB-01 os põe em "Colunas", mas Cobranças ainda não tem esse menu e criá-lo é item próprio, RNF-57); o menu Colunas de Alunos fica como referência para um item futuro.
- D7: o componente novo é `TotalsCards`, ao lado de `ListSummary` (que continua em Graduações, Contas a pagar e no rodapé), para as outras listas não mudarem.
- Suposição: o menu com "Atrasos" e "Recebimentos" já está na `dev` (#891 e #954 mesclados); se o nome "Atrasos" ainda não estiver no título, a #954 o entrega e este item só confere.

## Construção

- T1: `Charges.java` (`overdueCents` em Totals e na SQL), `docs/openapi.yaml`, `ChargesIT` (5 argumentos e `overdueCents == 10100`); IT `ChargesIT`, `ChargesIsolationIT`, `ChargeRefundIT`: passou.
- T2: `OverdueCharges.java` (`faixa`, `totals`, `Range`), `ChargeController`, OpenAPI (`OverdueRange`), `OverdueChargesIT.totalsAndFaixa`: passou (7 testes).
- T3: `DailyReceipts.java` e `DailyReceiptsController` com `from`/`to` (400 em data malformada, fim antes do início, futura, antes da criação da unidade e 366 dias ou mais), OpenAPI, `DailyReceiptsIT.period`, `ChargeRefundIT` (`from`): passou (8 testes; isolamento 1). `OpenApiContractTest` e `ContractRoutesTest` verdes.
- T4: `types.ts`, `useCharges`, `useOverdue`, `useDailyReceipts`, `handlers.ts` e os testes MSW (`dailyReceipts`, `cenarios-cobrancas`, `charges`, `charge-reminders`): passou.
- T5: `components/query/TotalsCards.tsx` e `TotalsCards.test.tsx` (3 testes), entrada na vitrine com `label` próprio (o axe reprovava dois grupos com o mesmo nome; o contêiner é `role="group"`, não região): `Vitrine.test` e `TotalsCards.test` passaram.
- T6: `ChargesPage.tsx`, `ChargeCards.tsx` (Tipo, Modalidade, Mês; Meio sem valor), `QueryPage` (`summary` recebe `get`/`set`); `ChargesPage.test.tsx` com testes novos de CA1, CA3–CA6: 28+ testes passaram.
- T7: `OverduePage.tsx` com cartões e `faixa` no endereço; `OverduePage.test.tsx` (novo teste de CA7): 16 testes passaram.
- T8: `DailyReceiptsPage.tsx` (PeriodFilter, `from`/`to`/`meio` no endereço, cartões por meio), `receiptRows.ts` (`onlyMethod`; `shiftDay` removido), testes reescritos: 11 testes da página e `receiptRows.test` passaram.
- T9: `npm run lint` e `npm run typecheck` limpos; textos pt-BR trocados e os sem uso removidos; `vitest run src/features/charges src/features/students src/components/query src/i18n src/dev` e os testes de padrão de rotas (`baseComponentClasses`, `noInternalAnchors`, `routePattern`, `listPageModel`, `design-readme`): 578+ passaram. E2E `e2e/cobrancas.spec.ts` reescrito (menu no lugar dos botões, período, 360 px com axe nas quatro telas): 6 passaram; `e2e/filtros-lista.spec.ts` ajustado ao grupo de totais: o teste de Cobranças passou.
- T10: casos visuais novos `cobrancas-totais-filtro` e `cobrancas-atrasados-faixa` em `visual/casos.ts`; `docs/especificacao/10-cobrancas.md` (RF-COB-01, 06 e 08) e `docs/design/README.md` atualizados; referências regeradas: ver "Referências visuais".

### Testes do item
Back-end: ITs acima (0 falhas). Front: vitest dos arquivos tocados e vizinhos, e2e `cobrancas.spec.ts`. Não rodou: regressão completa (só do CI).

### Desvios
- Os cartões usam `role="group"` com o nome "Totais da lista" (e não `section`) para não criar landmark duplicado na vitrine.
- Em Recebimentos, digitar datas muito rápido (Início e Fim em sequência sem esperar o endereço) perdeu uma alteração no e2e; o teste espera o endereço entre os passos. Não corrigido no código.

### Referências visuais
Regeradas com `npm run test:visual:docker -- --update-snapshots -g "cobrancas|vitrine"`, só as das telas do item, em 1440 e 390, claro e escuro: `cobrancas` (1440 claro e escuro, 390 escuro), `cobrancas-totais`, `cobrancas-somente-leitura`, `cobrancas-erro` (1440), `cobrancas-atrasados`, `cobrancas-recebimentos` (1440 e 390 claro), `vitrine` (4); novas: `cobrancas-totais-filtro` e `cobrancas-atrasados-faixa` (4 cada). Conferência sem `--update-snapshots` de `cobrancas*`: passou (quedas por tempo de espera sob carga repetiram e passaram com 1 worker).

### Não é do item
- `e2e/filtros-lista.spec.ts` "Alunos: busca, Filtros e a ação principal numa linha só": botão com 44 px onde o teste espera 40 (tela de Alunos, que o item não altera).
