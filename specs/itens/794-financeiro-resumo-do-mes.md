# 794 — RF-CPG-03 · Financeiro › Resumo do mês

Origem: issue #794 (Sprint 15 · Contas a pagar; módulo: contas a pagar) e o comentário do dono de 09/12/2026 sobre o lugar do Resumo, `docs/especificacao/23-contas-a-pagar.md` (RF-CPG-03, RN-CPG-01, RN-CPG-04, RN-CPG-05), `docs/especificacao/10-cobrancas.md` e `docs/auditoria/decisoes-canvas.md` (decisão 47, que a #781 registrou, e as de 09 a 11/12/2026). Branch: `item/794-financeiro-resumo-do-mes`.
Tempos: especificar 14 min · construir 32 min (2 rodadas) · verificar 33 min (regressão 28 min, 2 rodadas) · entregar 4 min

## 1. Objetivo

Mostrar à gestão (Coordenador e Administrador), mês a mês e por unidade (ou somado em "Todas as unidades"), o dinheiro que entrou e saiu: **Recebido** (mensalidades e cobranças pagas no mês, pela data do pagamento), **Pago** (contas pagas no mês, por categoria), **Resultado** (recebido menos pago) e **A pagar até o fim do mês**, com escolha do mês e comparação com o mês anterior. Entrega uma rota nova de leitura no servidor (`GET /api/v1/payables/summary`), o contrato, o MSW e a tela.

A tela é `/contas-a-pagar/resumo`, irmã da lista de Contas a pagar, aberta por um botão "Resumo do mês" no cabeçalho da lista, sem item próprio no menu (comentário do dono de 09/12/2026 e texto da #795). (D1)

Fora do escopo: item de menu do Resumo e a entrada de Contas a pagar no menu (#795); gráficos, exportação e comparação com mais de um mês; separar mensalidade de outras cobranças dentro do Recebido; estorno parcial dentro do Recebido (D2); conciliação bancária, fluxo de caixa futuro e projeção (`00`, fora do escopo); qualquer mudança nas rotas, regras ou telas já entregues pela #792 e #793, além do botão no cabeçalho da lista.

## 2. Requisitos

- R1 (RN-CPG-01, RF-CPG-03): só Coordenador e Administrador consultam; Professor, Aluno e Responsável recebem 403 e nenhum valor chega a eles; outra organização nunca entra na soma; o Administrador soma só as unidades ao seu alcance. (D6)
- R2 (RF-CPG-03, RNF-58): com `unitId` o resumo é da unidade; sem `unitId` ("Todas as unidades") é a soma das unidades do alcance de quem pede, e esta é rota de consulta, sem escrita.
- R3 (RF-CPG-03): **Recebido** é a soma dos pagamentos confirmados (`CONFIRMED`) de cobranças cuja data do pagamento cai dentro do mês, pelo fuso de cada unidade, e não pelo vencimento; pagamento estornado por inteiro (`REFUNDED`) não entra. (D2)
- R4 (RF-CPG-03): **Pago** é a soma das contas a pagar com situação `PAID` e data de pagamento (`paidOn`) no mês, total e por categoria (só as categorias com conta paga, da maior para a menor soma, com a quantidade); "Outro" é uma categoria só, sem o texto livre. (D3)
- R5 (RF-CPG-03): **Resultado** é Recebido menos Pago, em centavos, podendo ser negativo.
- R6 (RF-CPG-03): **A pagar até o fim do mês** é a soma das contas com vencimento até o último dia do mês que, ao fim desse dia, não estavam pagas nem canceladas (inclui as vencidas de meses anteriores ainda em aberto); a quantidade e a quantidade de contas "valor a confirmar" (variável sem valor, fora da soma) vêm junto. (D4)
- R7 (RF-CPG-03): o mês é escolhido por `month=AAAA-MM`; sem ele vale o mês corrente pela data da unidade (em "Todas as unidades", o mais adiantado entre as unidades); mês futuro, formato inválido ou anterior à criação da unidade mais antiga do alcance dão 422 em `month`. (D5)
- R8 (RF-CPG-03): a resposta traz o mês escolhido e o mês anterior com os mesmos números (`previous` é nulo quando o anterior é anterior à criação da unidade), mais `currentMonth` e `since` para a tela limitar a escolha; valores em centavos.
- R9 (RF-CPG-03, RNF-57): `/contas-a-pagar/resumo` no mapa `routes.ts` (id `payablesSummary`, permissão `COLLECTIONS`), tela na lista de `App.tsx`, trilha "Financeiro › Contas a pagar › Resumo do mês"; botão "Resumo do mês" no cabeçalho da lista de Contas a pagar; sem item de menu. (D1)
- R10 (RF-CPG-03): a tela mostra Recebido, Pago, Resultado e A pagar do mês, cada um com o valor do mês anterior ao lado; o Pago detalhado por categoria; o mês no endereço (`?mes=`) escolhido numa lista de meses da criação da unidade até o corrente; em "Todas as unidades" soma tudo, e com uma unidade segue a do topo. (D7)
- R11 (regras de tela): quatro estados (carregando, vazio quando o mês e o anterior não têm movimento, erro com "Tentar de novo", sem permissão), a partir de 360 px, axe nos dois temas, textos em `pt-BR.json`, dinheiro alinhado à direita nas listas (R8 das regras de tela), uma só ação visível.
- R12 (Pronto quando): teste do servidor com dados conhecidos, inclusive cobrança paga em mês diferente do vencimento; isolamento entre organizações, unidades e perfis; caso no teste visual; o contrato e o MSW batem.
- R13 (RN-CPG-06): a rota só lê: não grava dado nem auditoria, e a resposta não traz nome de aluno, comprovante nem outro dado pessoal, só totais.

## 3. Critérios de aceite

- CA1 (R1): dado Professor, Aluno e Responsável logados, quando chamam `GET /api/v1/payables/summary`, então 403 e nenhum valor no corpo.
- CA2 (R1): dado usuário da organização X com pagamentos e contas da organização Y no banco, quando consulta, então a soma só tem os dados de X, e `unitId` de unidade de Y dá 404.
- CA3 (R1, R2): dado Administrador da unidade A e dados nas unidades A e B da mesma organização, quando consulta sem `unitId`, então a soma é só da A; com `unitId` da B, então 403.
- CA4 (R2): dado Coordenador e dados nas duas unidades, quando consulta sem `unitId`, então os totais são a soma das duas; com `unitId` de uma, só os dela.
- CA5 (R3): dado relógio fixo em 08/12/2026, uma cobrança com vencimento em 20/11 paga em 03/12 (R$ 100,00), outra com vencimento em 05/12 paga em 02/12 (R$ 200,00) e outra com vencimento em 05/12 paga em 30/11 (R$ 50,00), quando consulta `month=2026-12`, então Recebido é R$ 300,00 (duas cobranças); `month=2026-11` traz R$ 50,00.
- CA6 (R3): dado pagamento feito às 01h30 UTC de 01/12 em unidade de fuso America/Sao_Paulo (30/11 às 22h30 na unidade), quando consulta, então ele conta em novembro e não em dezembro; pagamento `REFUNDED` não conta em mês nenhum.
- CA7 (R4, R5): dado contas pagas em dezembro (aluguel R$ 1.500,00, energia R$ 300,00 e "Outro" R$ 200,00 de dois textos diferentes), uma paga em novembro e uma cancelada em dezembro, quando consulta `month=2026-12`, então Pago é R$ 2.000,00 com as categorias `RENT`, `ENERGY` e `OTHER` (esta com 2 contas), em ordem decrescente de soma, e a conta de novembro e a cancelada ficam de fora; Resultado é Recebido menos Pago, e é negativo quando Pago é maior.
- CA8 (R6): dado relógio fixo em 08/12/2026 e as contas A (vence 25/11, R$ 10,00, em aberto), B (10/12, R$ 20,00, em aberto), C (31/12, R$ 30,00, em aberto), D (02/01/2027, R$ 40,00, em aberto), E (05/12, R$ 50,00, paga em 06/12), F (05/11, R$ 60,00, paga em 06/12), G (05/12, R$ 70,00, cancelada em 07/12), H (10/11, R$ 90,00, cancelada em 03/12) e a variável I (15/12, sem valor, em aberto), quando consulta `month=2026-12`, então A pagar soma A, B e C (R$ 60,00, 3 contas) e `toConfirmCount` é 1 (I, fora da soma), ficando de fora D (depois do fim do mês), E e F (pagas antes do fim) e G e H (canceladas antes do fim); quando consulta `month=2026-11`, então A pagar soma A, F e H (R$ 160,00, 3 contas), porque ao fim de novembro as três ainda estavam abertas.
- CA9 (R7, R8): dado relógio fixo em 08/12/2026, quando consulta sem `month`, então `month` e `currentMonth` são `2026-12` e `previous.month` é `2026-11`; `month=2026-12` e `month=2026-11` dão o mesmo `current` que o mês sem parâmetro e o anterior respectivos.
- CA10 (R7): dado `month=2027-01` (futuro), `month=2026-13`, `month=dezembro` ou `month=2025-01` com unidade criada em 2026-03, então 422 no campo `month` e nada é calculado; `month=2026-03` (mês da criação) devolve `previous` nulo.
- CA11 (R7): dado Coordenador sem `unitId` e duas unidades com fusos em que já é dia 1º de janeiro numa e 31 de dezembro na outra, com relógio fixo na virada, então o mês corrente é janeiro, o mais adiantado.
- CA12 (R13): dado qualquer consulta, então nenhum registro de auditoria nem dado novo é gravado e o corpo não traz nome de pessoa, descrição de conta nem chave de arquivo.
- CA13 (R12): dado `docs/openapi.yaml`, quando roda `OpenApiContractTest` e `ContractRoutesTest`, então a rota nova consta e passa; o handler MSW responde no formato do contrato e os mesmos 403 e 422.
- CA14 (R9): dado o mapa de rotas, quando `shell.test.ts`, `noInternalAnchors.test.ts` e `routePattern.test.ts` rodam, então passam com a rota nova; Coordenador e Administrador abrem `/contas-a-pagar/resumo` dentro da moldura (e2e) com a trilha certa; Professor vai ao Início; o item de menu não existe.
- CA15 (R9): dado a lista de Contas a pagar com Coordenador, quando clica em "Resumo do mês" no cabeçalho, então abre o resumo na rota nova, e "Voltar" pela trilha leva de volta à lista com filtros preservados; o botão aparece também em "Todas as unidades" e no celular.
- CA16 (R10): dado o cenário do MSW, quando a tela abre, então mostra o mês corrente com Recebido, Pago, Resultado e A pagar, cada um com "Mês anterior" e o valor, o Pago por categoria e o nome do mês; trocar o mês na lista muda `?mes=` no endereço e o conteúdo; o mês inválido no endereço vale o corrente.
- CA17 (R10): dado mês sem anterior (`previous` nulo), então a comparação mostra "—"; dado Resultado negativo, então o valor aparece negativo com o tom de alerta do componente (sem classe de cor solta).
- CA18 (R2, R10): dado "Todas as unidades" no topo, então a tela consulta sem `unitId` e mostra a soma; dado uma unidade, consulta com ela.
- CA19 (R11): dado carregando, mês sem movimento (texto próprio), erro (com "Tentar de novo") e 403, então cada um mostra o estado certo, sem rolagem lateral a 360 px e com axe limpo nos dois temas.
- CA20 (R11): dado o teste visual, quando roda sem `--update-snapshots` depois de gerar as referências, então os casos do resumo (com movimento e vazio, 1440 e 390, claro e escuro) passam.

## 4. Plano técnico

- Dados: não muda. Lê `payment` (status, `paid_at`, `amount_cents`, `unit_id`), `payable` (status, `paid_on`, `due_on`, `amount_cents`, `category`, `canceled_at`, `kind`) e `unit` (`timezone`, `created_at`); sem migração, sem tabela nova (as de `payment` e `payable` já têm RLS por organização, e a consulta ainda filtra pela organização no código). Sem seed novo: as contas e pagamentos fictícios existentes (`infra/seed/36-contas-a-pagar.sql` e o de cobranças) alimentam a tela.
- API: `GET /api/v1/payables/summary?unitId=&month=AAAA-MM`, a rota literal ao lado de `/{id}`. Resposta `PayableSummary`: `{ month, currentMonth, since, unitId, current: MonthTotals, previous: MonthTotals|null }`, com `MonthTotals { month, receivedCents, receivedCount, paidCents, paidCount, paidByCategory[{ category, totalCents, count }], resultCents, toPayCents, toPayCount, toConfirmCount }`. Erros: 403 (perfil sem permissão ou unidade fora do alcance do Administrador), 404 (unidade de outra organização ou inexistente), 422 `month`. Quem pode: Coordenador e Administrador, pela permissão `COLLECTIONS` (como na #792, D1). Rota nova entra em `docs/openapi.yaml` e o `ContractRoutesTest` a confere.
  - Soma do mês: o mês é um par de datas de calendário `[first, last]`; o fuso de cada unidade entra na conversão de `paid_at` (`(p.paid_at at time zone u.timezone)::date between :first and :last`), então a soma de várias unidades usa o fuso de cada uma. `paid_on` e `due_on` já são datas da unidade.
  - A pagar: `due_on <= :last and status <> 'CANCELED' ou cancelada depois do fim` na forma "não cancelada até o fim do mês" (`canceled_at` nulo ou de data da unidade posterior a `:last`) e "não paga até o fim" (`status <> 'PAID'` ou `paid_on > :last`); soma só `amount_cents` não nulo; `toConfirmCount` conta `kind = 'VARIABLE'` com valor nulo no mesmo filtro.
  - Mês corrente: `max((now at time zone u.timezone)::date)` das unidades do alcance (D5); `since`: o mês da menor `created_at` das unidades do alcance, no fuso de cada uma.
- Interface (arquivos vistos no repositório; os "a criar" ainda não existem):
  - A alterar `frontend/src/routes.ts`: `sub("payablesSummary", "/contas-a-pagar/resumo", "collections", "COLLECTIONS", { trail: "payables.summary.trail" })`, ao lado de `payables`, sem item de menu (RNF-57).
  - A alterar `frontend/src/App.tsx`: `payablesSummary: <PayablesSummaryPage />` na tabela de telas.
  - A alterar `frontend/src/features/payables/PayablesPage.tsx`: o `header` passa a `PageHeader` com `actions` = botão `outline` "Resumo do mês" (`Link` para `hrefOf("payablesSummary")`), como os atalhos do cabeçalho de `features/charges/ChargesPage.tsx`, em todas as larguras.
  - A criar em `frontend/src/features/payables/`: `PayablesSummaryPage.tsx` (tela), `useSummary.ts` (`useApiQuery` de `/payables/summary` com `unitId` e `month`, via `useSelectedUnit`; mês no endereço com `useQueryParams`), `summaryFormat.ts` (rótulo do mês, diferença contra o anterior, lista de meses de `since` a `currentMonth`) e os tipos `PayableSummary` e `MonthTotals` em `types.ts` (a alterar).
  - A tela: `PageHeader` com o título e, ao lado, a lista de meses (`Field` com `Select`); quatro `Stat` (Recebido, Pago, Resultado, A pagar até o fim do mês) com "Mês anterior: R$ …" na nota; abaixo, o cartão "Pago por categoria" com uma linha por categoria (nome à esquerda, valor à direita) e, no fim, as contas "valor a confirmar" fora da soma, quando houver. Estados com `LoadingState`, `EmptyState`, `ErrorState` e `ForbiddenState` de `@/components/states`. Estilo só por componentes base; peça ou variante nova na vitrine: não há.
  - A alterar `frontend/src/i18n/pt-BR.json`: bloco `payables.summary.*` (título, trilha, botão, rótulos, mês anterior, categorias reaproveitando `payables.category.*` da #793, vazio, erro); vocabulário de `docs/design/textos.md`.
  - `frontend/vercel.ts`: não muda (`"contas-a-pagar"` já está na lista e cobre a rota filha; conferir `src/site/publicacao.test.ts`).
  - Mocks: a alterar `frontend/src/mocks/payables.ts` (handler `GET /payables/summary`, com totais calculados das contas do cenário e valores fixos de recebido, 403 e 422 como no contrato) e o teste `payables.msw.test.ts`.
  - Visual: `frontend/visual/casos.ts` ganha `contas-a-pagar-resumo` e `contas-a-pagar-resumo-vazio` (1440 e 390, claro e escuro); referências geradas só desses casos com `npm run test:visual:docker -- --update-snapshots -g "contas-a-pagar-resumo"`.
  - E2E: `frontend/e2e/contas-a-pagar.spec.ts` (a alterar) ganha o caso que abre o resumo pelo botão da lista, troca o mês e confere a trilha, mais axe nos dois temas a 360 px.
- Segurança: permissão no servidor, `Permissions.effective(who).get(COLLECTIONS)` com `Access.NONE` → 403, e alcance do Administrador conferido pela lista de unidades da sessão; a organização vem só do vínculo da sessão, nunca do pedido; `unitId` de outra organização não existe para a sessão (404, sem revelar a existência); entrada validada (`month` com `YearMonth.parse` e limites, `unitId` como UUID); consulta parametrizada; resposta só com totais (sem dado pessoal, sem chave de arquivo). Sem escrita, sem auditoria.
- Arquivos (back-end), vistos no repositório:
  - A criar `backend/src/main/java/br/com/ctcore/payable/PayableSummaries.java` (serviço de leitura: alcance, mês, as quatro somas e a comparação) e a classe interna de resposta; a alterar `PayableController.java` (`@GetMapping("/summary")` antes de `/{id}`).
  - `backend/pom.xml`: não muda (a regra de 100% de linhas do pacote `br.com.ctcore.payable*` já cobre a classe nova).
  - A alterar `docs/openapi.yaml` (`/payables/summary`, esquemas `PayableSummary` e `MonthTotals`, respostas 403, 404 e 422).
  - A alterar `docs/especificacao/23-contas-a-pagar.md`: RF-CPG-03 passa a dizer onde fica o Resumo (tela irmã de Contas a pagar, sem item de menu) e o parágrafo "Menu" deixa de listar "Resumo" como item do grupo (D1).
  - Testes a criar em `backend/src/test/java/br/com/ctcore/payable/`: `PayableSummaryIT` (totais com dados conhecidos, fuso, mês, comparação, validação) e `PayableSummaryIsolationIT` (perfis, unidades e organizações), ambos sobre `PayableBase`, com os pagamentos inseridos por `adminJdbc()` com `BillingFixtures` (`student`, `modality`, `charge`).
- Reuso: `PayableBase` (relógio fixo em 08/12/2026 e `tenant()`, `secondUnit`, `payable(...)`), `BillingFixtures`, `Permissions`, `OrganizationTransactions`, `Payables.requireManager` como modelo do 403, `useSelectedUnit`, `useApiQuery`, `Stat`, `PageHeader`, `Select` e `Field`, os estados de `@/components/states`, `payables.category.*` do `pt-BR.json`, o desenho de `features/charges/DailyReceiptsPage.tsx` para a seleção do período e do estado vazio.
- Riscos: o 100% de linhas do pacote `payable` reprova por ramo sem teste (achado no `verify`); somar `payment` de várias unidades com fusos diferentes é onde o mês erra (teste com fuso diferente de UTC); a regra de "a pagar" histórico depende de `canceled_at` e `paid_on` e de nada mais, então mês antigo é uma reconstituição razoável, não um retrato guardado (D4); a rota literal `/summary` e `/{id}` com UUID não colidem, mas o `ContractRoutesTest` precisa ver as duas; o botão a mais no cabeçalho da lista não pode empurrar o título no celular (visual de `contas-a-pagar-celular` já existe e é regerado só se mudar por causa disso, com a imagem de diferença conferida, exceção 2 do Escopo das telas).

Telas que este item pode mudar: Financeiro › Contas a pagar (só o cabeçalho, com o botão "Resumo do mês") e Financeiro › Resumo do mês (nova). Nenhuma outra.

## 5. Tarefas

Etapa 1: servidor, contrato e MSW.

- [x] T1: `PayableSummaries` e `GET /payables/summary` (alcance por perfil e unidade, mês, Recebido, Pago por categoria, Resultado, A pagar, comparação, validação) com `PayableSummaryIT` e `PayableSummaryIsolationIT` — cobre CA1, CA2, CA3, CA4, CA5, CA6, CA7, CA8, CA9, CA10, CA11, CA12 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test='PayableSummary*IT' -Djacoco.skip=true`
- [x] T2: rota, esquemas e erros em `docs/openapi.yaml`; handler MSW e seu teste — cobre CA13 — prova: `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest'` e, de dentro de `frontend/`, `npx vitest run src/mocks/payables.msw.test.ts`

Etapa 2: tela.

- [x] T3: rota `payablesSummary` em `routes.ts`, tela em `App.tsx`, tipos, `useSummary.ts`, `summaryFormat.ts` e textos `payables.summary.*` — cobre CA14 — prova: `npx vitest run src/features/payables/summaryFormat.test.ts src/components/layout/shell.test.ts src/test/noInternalAnchors.test.ts src/test/routePattern.test.ts` (de dentro de `frontend/`)
- [x] T4: `PayablesSummaryPage` (mês no endereço, quatro números com o mês anterior, Pago por categoria, quatro estados, "Todas as unidades") e o botão "Resumo do mês" no cabeçalho de `PayablesPage` — cobre CA15, CA16, CA17, CA18, CA19 — prova: `npx vitest run src/features/payables/PayablesSummaryPage.test.tsx src/features/payables/PayablesPage.test.tsx`
- [x] T5: ajuste do texto de RF-CPG-03 e do parágrafo "Menu" em `docs/especificacao/23-contas-a-pagar.md` (D1) — não cobre critério: mantém a especificação igual ao que a tela faz — prova: leitura do arquivo e `npx vitest run src/components/design-readme.test.ts`

Etapa 3: e2e, visual e conferência.

- [x] T6: e2e do resumo (abrir pelo botão da lista dentro da moldura, trocar o mês, axe nos dois temas a 360 px) e casos visuais `contas-a-pagar-resumo` e `contas-a-pagar-resumo-vazio` com as referências geradas só deles — cobre CA14, CA15, CA19, CA20 — prova: `npm run e2e -- e2e/contas-a-pagar.spec.ts` e `npm run test:visual:docker -- --update-snapshots -g "contas-a-pagar-resumo" --workers=2`, depois o mesmo sem `--update-snapshots`
- [x] T7: conferência do item: `npm run lint`, `npm run typecheck` e os testes ligados aos arquivos alterados (`npx vitest run src/features/payables src/test src/components/layout/shell.test.ts`) — não cobre critério: portas da construção — prova: os três comandos

## 6. Decisões

- D1 (muda o comportamento): o Resumo do mês fica numa tela própria, `/contas-a-pagar/resumo`, irmã da lista de Contas a pagar e aberta por um botão no cabeçalho dela, sem item de menu; é a opção recomendada pelo dono em 09/12/2026 (a #795 já parte dela). Isso troca o texto "Resumo" como item do grupo Financeiro da especificação (parágrafo "Menu" do `23`), que a decisão de 09/12/2026 já tinha retirado do menu. Alternativas descartadas: aba dentro da lista (a lista já usa `view` e filtros no endereço, e o modelo de Lista pede o título sozinho e a barra única); item próprio no menu (contraria a decisão de 09/12/2026).
- D2 (muda o comportamento): **Recebido** é o valor pago (`amount_cents`) dos pagamentos `CONFIRMED` pela data do pagamento no fuso da unidade, como em "Recebimentos" (`DailyReceipts`, D13 da #652): estorno total (`REFUNDED`) sai, e estorno parcial **não** é descontado, porque o pagamento continua confirmado no valor original. Se o dono quiser o líquido de estornos parciais, é item à parte (precisa da data do estorno). Alternativa descartada: descontar `payment_refund.amount_cents` no mês do estorno, que muda o significado de "recebido no mês" e diverge de Recebimentos.
- D3: **Pago** usa a data de pagamento (`paid_on`) e só as contas `PAID`; contas canceladas ou em aberto não entram; categorias por código (`OTHER` é uma só), em ordem decrescente de soma, só as com conta paga.
- D4 (muda o comportamento): **A pagar até o fim do mês** = vencimento até o último dia do mês e "não paga nem cancelada até o fim desse dia", o que vale também para meses passados (reconstitui pelo `paid_on` e `canceled_at`, sem guardar retrato). Inclui as vencidas de meses anteriores ainda abertas, porque é o que falta pagar. A variável "valor a confirmar" não soma, mas é contada à parte. Alternativa descartada: só o vencimento dentro do mês (esconderia a dívida atrasada).
- D5: o mês corrente é o da data da unidade; em "Todas as unidades", o mais adiantado entre as unidades do alcance (unidades de fusos diferentes só divergem na virada); o mês mais antigo escolhível é o da criação da unidade mais antiga do alcance (como `since` de Recebimentos); mês fora disso dá 422 em `month`. `previous` é nulo quando o anterior é anterior à criação.
- D6: a permissão é a linha `COLLECTIONS` ("Cobranças e pagamentos"), a mesma das contas a pagar (D1 da #792): Coordenador em todas as unidades, Administrador nas dele, Professor sem acesso. Para o Administrador, `unitId` fora do alcance dá 403 (a leitura é um número agregado, sem 404 que esconda a conta) e a soma sem `unitId` é a do alcance; unidade de outra organização dá 404.
- D7: o mês se escolhe numa lista (`Select`) de meses, do mais novo ao mais antigo, e fica em `?mes=AAAA-MM`; não há seta de "mês anterior/seguinte" nem calendário (a lista cabe em 360 px e é acessível); a comparação é "Mês anterior: R$ …" na nota de cada número, sem percentual. "Pago por categoria" é uma lista de linhas, sem tabela, para caber em 360 px sem rolagem lateral. O nome das categorias é o da #793 (`payables.category.*`).
- D8: o botão "Resumo do mês" fica no cabeçalho da lista em qualquer largura (diferente dos atalhos de Cobranças, que somem no celular), porque o Resumo não tem outra porta (sem menu). É a única mudança em tela existente.
- Suposição: `payment.amount_cents` é o valor da cobrança paga, sem somar a taxa repassada ao aluno (`fee_passed_cents` é à parte, como em "Recebimentos"). Se a taxa entrar no que a academia recebeu, o Recebido muda na construção só nessa soma. Suposição: o Administrador sem nenhuma unidade ao alcance recebe 403 (não há o que somar). Suposição: a unidade do topo é uma só ou "todas"; o servidor ainda confere o alcance.

## Construção

- T1: `PayableSummaries.java`, `PayableController.java`, `PayableSummaryIT`, `PayableSummaryIsolationIT`, `PayableSummaryMonthEdgeIT`. `mvnw verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test='PayableSummary*IT' -Djacoco.skip=true`: 11 testes ok. Rodada intermediária: o 400 de `ApiValidationException` não serve; mês inválido usa `PayableRules.rule` (422).
- T2: `docs/openapi.yaml`, `mocks/payables.ts`, `mocks/payables.msw.test.ts`. `OpenApiContractTest,ContractRoutesTest`: 7 ok; `vitest run src/mocks/payables.msw.test.ts`: 9 ok.
- T3: `routes.ts`, `App.tsx`, `types.ts`, `useSummary.ts`, `summaryFormat.ts`, `summaryFormat.test.ts`, textos `payables.summary.*` em `pt-BR.json`. `vitest run` de `summaryFormat`, `shell`, `noInternalAnchors`, `routePattern`, `baseComponentClasses`, `site/publicacao`: ok. A trilha usa a rota com `trail` próprio; o botão da lista passa os filtros no estado da navegação para o "Voltar" da trilha.
- T4: `PayablesSummaryPage.tsx`, `PayablesSummaryPage.test.tsx`, botão no cabeçalho de `PayablesPage.tsx`. `vitest run src/features/payables`: ok (12 testes novos da tela; `PayablesPage.test.tsx` segue verde). Mês fora do aceito pelo servidor (422) cai no corrente (R10).
- T5: `docs/especificacao/23-contas-a-pagar.md` (RF-CPG-03 e parágrafo "Menu"). `vitest run src/components/design-readme.test.ts`: 3 ok.
- T6: `e2e/contas-a-pagar.spec.ts` (3 testes novos), `visual/casos.ts` (`contas-a-pagar-resumo`, `contas-a-pagar-resumo-vazio`). `npm run e2e -- e2e/contas-a-pagar.spec.ts`: 6 ok. Referências geradas com `test:visual:docker -- --update-snapshots`: 8 novas (resumo e resumo-vazio, 1440 e 390, claro e escuro). O botão "Resumo do Mês" no cabeçalho da lista é mudança visual pedida pela issue (D1): regeradas as referências da própria lista, `contas-a-pagar`, `-vazio`, `-nova` (1440), `-pagar` e `-confirmar`, com a diferença conferida (só o botão no cabeçalho). Sem `--update-snapshots`: `-g "contas-a-pagar"`: 28 ok.
- T7: `npm run lint` e `npm run typecheck` limpos; `vitest run src/features/payables src/test src/components/layout/shell.test.ts src/components/design-readme.test.ts src/site`: 25 arquivos, 513 testes ok.
- Contagem de arquivos contáveis: ~20 (código, testes e i18n), só para medir.

## Verificação

### Rodada 1 — CORRIGIR_CODIGO — 2026-12-21, estado 8cf681b414ecd53d1d7623d432fdd1d437a227cc

| Critério | Status | Evidência |
|---|---|---|
| CA1-CA12 | PASSOU | `PayableSummary*IT`: 11 testes ok (perfis, organização, unidades, fuso, mês, comparação, 422, sem auditoria) |
| CA13 | PASSOU | `mvnw test` (226 ok, inclui `OpenApiContractTest` e `ContractRoutesTest`); `payables.msw.test.ts` dentro do `npm test` |
| CA14 | PASSOU | `shell`, `noInternalAnchors`, `routePattern` verdes no `npm test`; e2e `contas-a-pagar.spec.ts`: 6 ok |
| CA15-CA18 | PASSOU | `PayablesSummaryPage.test.tsx` e e2e verdes; leitura do diff confere botão, `?mes=`, "—", tom `danger` e consulta sem `unitId` |
| CA19 | PASSOU | testes de estados e axe do e2e a 360 px; visual 28 ok |
| CA20 | PASSOU | `test:visual:docker -- -g "contas-a-pagar" --workers=2` sem `--update-snapshots`: 28 passed |

Comandos:
- `mvnw verify -Dtest=NaoExiste ... -Dit.test='PayableSummary*IT' -Djacoco.skip=true`: 11 ok
- `mvnw test`: 226 ok
- `npm run lint && npm run typecheck && npm run build`: ok
- `npm test`: 4437 ok, 1 falhou (`src/i18n/textos.test.ts`); repetido sozinho: falha de novo (determinística)
- `npm run e2e -- e2e/contas-a-pagar.spec.ts`: 6 passed
- visual dos casos `contas-a-pagar*` (inclui resumo e resumo-vazio): 28 passed
- JaCoCo/`verify` completo, `test:cov`, e2e inteiro e visual inteiro: só no CI (AGENTS.md)

Instáveis: nenhum.

Achados:
- obrigatório, código, `frontend/src/i18n/pt-BR.json` chave `payables.summary.errorText` (linha ~4287) — esperado: `npm test` verde, com `textos.test.ts` (régua de textos R9) sem violação; observado: `payables.summary.errorText: Nada foi gravado/alterado (use Nada foi salvo.)`; evidência: `npx vitest run src/i18n/textos.test.ts` falha; corrigir: trocar "Nada foi alterado nos seus dados." por "Nada foi salvo nos seus dados." (como `payables.errorText`) ou equivalente aceito pela régua, sem acrescentar exceção.
- sugestão, código, `PayablesSummaryPage.tsx` — nenhuma.

Testes da construção não incluíram `src/i18n`: `vitest related` pelo `pt-BR.json` teria pego (CI pegou/pegaria o que o local da construção não pegou: régua de textos).

## Construção (correção)

### Correção da rodada 1
- Régua de textos (R9): `payables.summary.errorText` passa a "... Nada foi salvo nos seus dados." (como `payables.errorText`), sem exceção nova — arquivos: `frontend/src/i18n/pt-BR.json` — prova: `npx vitest run src/i18n src/features/payables` → 12 arquivos, 70 testes ok (inclui `textos.test.ts`). Causa da rodada: `produto`. Obs.: `vitest related` por `pt-BR.json` varre a suíte inteira e passou de 10 min; interrompido (PID da própria fase) e trocado por `src/i18n` + `src/features/payables`.

### Rodada 2 — OK — 2026-12-21, estado 767c82d0e585a0b3e40f52bb9bb4a2d4a979ebce

| Critério | Status | Evidência |
|---|---|---|
| CA1-CA12 | PASSOU (mantido da rodada 1) | back-end sem mudança desde a rodada 1 (diff só em `pt-BR.json`); `PayableSummary*IT` 11 ok e `mvnw test` 226 ok na rodada 1 |
| CA13 | PASSOU (mantido da rodada 1) | contrato e MSW sem mudança; `payables.msw.test.ts` dentro do `npm test` desta rodada |
| CA14-CA18 | PASSOU | `npm test` verde (shell, noInternalAnchors, routePattern, `PayablesSummaryPage.test.tsx`); e2e `contas-a-pagar.spec.ts`: 6 passed |
| CA19 | PASSOU | testes de estados e axe a 360 px nos dois temas (e2e 6 passed) |
| CA20 | PASSOU (mantido da rodada 1) | visual `contas-a-pagar*`: 28 passed; mudança desta rodada é só texto do estado de erro, que não está nos casos visuais |

Comandos:
- `npm run lint && npm run typecheck && npm run build`: ok
- `npx vitest run src/i18n src/features/payables`: 70 ok (inclui `textos.test.ts`)
- `npm test`: 382 arquivos, 4438 testes ok (a falha da rodada 1 sumiu)
- `npm run e2e -- e2e/contas-a-pagar.spec.ts`: 6 passed
- Achado da rodada 1 (`payables.summary.errorText`): corrigido, "Nada foi salvo nos seus dados."
- JaCoCo/`verify` completo, `test:cov`, e2e inteiro e visual inteiro: só no CI (AGENTS.md)

Instáveis: nenhum.
Achados: nenhum obrigatório; nenhuma sugestão.

## Entrega

- O que muda: "Financeiro › Resumo do mês" (RF-CPG-03). Endereço `?mes=AAAA-MM` na lista de meses; quatro números (Recebido, Pago, Resultado, A pagar até o fim do mês) com "Mês anterior: R$ …"; "Pago por categoria" com uma linha por categoria; contas "valor a confirmar" fora da soma. Back-end: `PayableSummaries` e `PayableController` (mês inválido responde 422 pelo `PayableRules.rule`, sem auditoria por ser leitura); contrato em `docs/openapi.yaml`, MSW e textos `payables.summary.*` em `pt-BR.json`. Botão "Resumo do mês" no cabeçalho da lista.
- Verificação: rodada 2 OK (estado 767c82d0e585a0b3e40f52bb9bb4a2d4a979ebce). `PayableSummary*IT` 11 ok, `mvnw test` 226 ok, `npm test` 4438 ok, e2e `contas-a-pagar.spec.ts` 6 ok, visual `contas-a-pagar*` 28 ok sem `--update-snapshots`.
- Referências visuais regeneradas: as 8 novas de `contas-a-pagar-resumo*`, e as da própria lista (`contas-a-pagar`, `-vazio`, `-nova`, `-pagar`, `-confirmar`, 1440 e 390), por causa do botão no cabeçalho (mudança visual pedida, D1). Diferença conferida: só o botão.
- Decisões: as da seção "Decisões" acima (valores em centavos, mês fora do aceito cai no corrente, trilha com `trail` próprio).
- Limitações: `verify` completo com JaCoCo, `test:cov`, e2e inteiro e visual inteiro ficam para o CI do PR.
- Base: `origin/dev` avançou (cbb64024, #796) depois da verificação; trazida por `git merge origin/dev`. A prova do conjunto é o CI do PR.
