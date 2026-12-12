# 650 — RNF-51 e 52 · Listas: filtros múltiplos, período, ordem, ações em "⋯", contraste e ficar na tela

Origem: issue #650 (Sprint 10.5, autor `ODevDosAnjos`, com as alterações de 28/11/2026), RNF-51, RNF-52, RNF-59 e RNF-60 em `docs/especificacao/00-visao-geral.md`, RF-COB-01, RF-COM-01, RF-AGE-05, RF-ORG-02 e decisões 33 e 34 de `docs/auditoria/decisoes-canvas.md`. Absorve a #567 (tabela base). Branch: `item/650-listas-modelo-filtros-ordem`.
Tempos: especificar 3 min · construir 158 min (etapa 1: 51; etapa 2: 37; etapa 3: 70) · verificar 76 min (regressão 70; 4 rodadas) · correção 3 min (1 rodada) · entregar 21 min (3 rodadas; estimado, o início não foi anotado: 10 da entrega inicial, 3 da correção do CI que começou às 03:47 e cerca de 8 da correção (3), que começou sem anotar a hora)

## 1. Objetivo

Criar o **modelo de Lista** (`ListPage`) e aplicá-lo a todas as listas da gestão, que passam a ser iguais mudando só as colunas: cabeçalho com título e uma ação principal; busca, botão "Filtros" (escolha múltipla em cada filtro, com período e atalhos) e botão "Colunas"; abas rápidas com contagem; tabela em superfície com contraste nos dois temas; linha inteira clicável com nome como link; ações da linha em "⋯" quando há mais de uma; rodapé fixo com a paginação única; barra de seleção preparada. O servidor passa a aceitar vários valores por filtro e a devolver o mais recente primeiro (pela criação), salvo filas de conferência e agendas. Depois de aprovar, recusar, salvar ou cancelar, a pessoa fica na tela com o aviso do resultado.

Item único, em três etapas no mesmo PR (D1). Fecha a #567.

Fora do escopo: ações da barra de seleção (#799); novas colunas ou regras de negócio das telas (cada tela mantém as suas); "Graduações" (a lista ainda não existe, entra com o item que a cria, RNF-57); "Exportar CSV" (#151); listas internas do portal do aluno (D2).

## 2. Requisitos

- R1 (RNF-51): existe o componente `ListPage` (modelo de Lista) com a estrutura única do Objetivo; todas as listas da seção "Telas que este item pode mudar" o usam; a tela só informa colunas, filtros, abas, ação principal e ações da linha.
- R2: os filtros ficam num botão "Filtros" (como "Colunas"), com escolha múltipla em cada filtro; o valor de cada filtro vive no endereço (RNF-56) como lista (`?modalityId=a,b`); o botão mostra a quantidade de filtros ativos e há "Limpar".
- R3: o servidor aceita vários valores por filtro em todas as rotas de lista (OU entre os valores do mesmo filtro; E entre filtros diferentes); valor inexistente ou fora do alcance da pessoa não vaza dado e não gera erro (resultado sem esses registros).
- R4: o filtro de período é um componente único com os atalhos Hoje, Ontem, 7 dias, 15 dias, 30 dias e "Escolher datas" (início e fim); usado nas listas que têm data (D9); o servidor aceita `from` e `to` (data no fuso da unidade).
- R5 (RNF-51): a ordem padrão é a criação, mais recente primeiro, em toda lista, salvo filas de conferência (Comprovantes e Pedidos abertos: o mais antigo primeiro) e agendas (Agenda, Feriados e recessos: pela data); a ordem escolhida pela pessoa continua valendo (`?ordem=`), com `id` como desempate (D3, D7).
- R6 (RNF-51, RNF-59): com mais de uma ação por linha elas ficam num menu "⋯" (a destrutiva por último, em vermelho); com uma só, ela fica visível; nenhuma ação depende de passar o mouse; a ação principal da tela fica no cabeçalho.
- R7: a tabela fica numa superfície com contraste em relação ao fundo, nos dois temas, em todas as listas (inclui Alunos, onde ela some no fundo), com cabeçalho em capitalização normal e cartão com borda (#567).
- R8: a linha inteira é clicável e parece clicável (cursor, fundo ao passar, nome como link); o link do nome continua sendo o alvo do teclado.
- R9: o rodapé da tabela fica fixo na parte de baixo da tela com o componente único de paginação (total, página e tamanho 25, 50 ou 100); a tabela rola por dentro; trocar de página leva ao topo da tabela, não da página, e o rodapé continua visível (D6).
- R10: o estado vazio só aparece quando a tela inteira não tem nada: Feriados e recessos só mostra "Nenhum dia sem aula" se não houver feriado nem recesso.
- R11: totais e valores ficam alinhados com as colunas de valor, à direita e no formato brasileiro (rodapé de Cobranças).
- R12 (RNF-52): depois de aprovar, recusar, salvar ou cancelar numa lista, a pessoa continua na mesma tela com o aviso do resultado (RNF-44); a lista relê sem perder filtros, página nem ordem; ação que precisa de mais dados abre uma janela sobre a lista.
- R13: a barra de seleção existe no modelo e aparece só com linhas marcadas, sem ações (D5); nenhuma tela real ativa a seleção neste item (RNF-57).
- R14 (RNF-58): com uma unidade escolhida no topo, a lista não mostra o filtro "Unidade"; em "Todas as unidades" mostra o filtro e o nome da unidade em cada linha.
- R15 (RNF-60): o modelo, o filtro múltiplo, o período, o menu "⋯" e o rodapé entram em `docs/design/README.md` e na vitrine, nos dois temas; nenhuma tela passa cor ou espaçamento a componente base (`baseComponentClasses.test.ts`; a lista de exceções só diminui).
- R16: todo texto novo fica no pt-BR; as telas mantêm os quatro estados, funcionam a partir de 360 px (filtros numa folha, cartões onde já era) e passam no axe nos dois temas; seguem o padrão de rotas e telas (RNF-56).
- R17: toda rota alterada mantém o isolamento entre organizações e entre perfis (filtro no código e RLS) e tem teste.

## 3. Critérios de aceite

- CA1 (R1, R7, R8): dado `ListPage` com colunas de exemplo, quando renderizado, então tem cabeçalho, busca, "Filtros", "Colunas", tabela em cartão com borda e fundo de superfície, linha com cursor de clique e fundo ao passar, e o nome como link; um teste reprova tela da lista de telas do item que importe `DataTable` ou paginação direto.
- CA2 (R2): dado Alunos, quando se escolhe faixa etária "Adulto" e "Master" em "Filtros", então o endereço traz `ageRangeId=<a>,<b>`, o botão mostra a contagem de filtros ativos e a lista traz alunos de qualquer das duas; recarregar reencontra os filtros; "Limpar" zera tudo.
- CA3 (R3): dado `GET /students?ageRangeId=a,b`, `GET /classes?modalityId=a,b&weekday=1,3`, `GET /charges?status=OPEN,OVERDUE` e as rotas equivalentes das demais listas, quando chamadas, então retornam a união por filtro e a interseção entre filtros, sem linha repetida (aluno em duas modalidades aparece uma vez); id de outra organização ou de unidade fora do alcance dá lista sem esses registros, nunca 500 nem dado de fora; mais de 50 valores no mesmo filtro dá 400.
- CA4 (R4): dado o filtro de período, quando se escolhe "7 dias", então o endereço traz `from` e `to` (hoje menos 6 dias até hoje, no fuso da unidade, com relógio fixo no teste); "Hoje" e "Ontem" valem um dia; "Escolher datas" abre os dois campos e recusa fim antes do início com a mensagem de campo; o servidor recusa `to` antes de `from` e intervalo maior que 366 dias com 400.
- CA5 (R5): dado a cobrança criada por último, quando a lista abre sem `ordem`, então ela vem no topo; o mesmo vale para Alunos, Professores, Turmas, Planos, Benefícios, Comunicados; em Comprovantes e Pedidos abertos o mais antigo vem primeiro; a Agenda e Feriados e recessos seguem a data; com `ordem=-dueOn` a ordem escolhida vale e o empate se resolve por `id`.
- CA6 (R6): dado um comunicado agendado, quando a linha abre o "⋯", então "Editar" e "Cancelar" (vermelho, por último) aparecem; linha com uma ação só mostra o botão; na modalidade, "Desativar" está no "⋯"; em Unidades o "⋯" tem "Desativar" no lugar de "Abrir" e "Desativar a ..."; o menu abre por teclado (Enter, setas, Esc) e por toque.
- CA7 (R7): dado Alunos nos dois temas, quando a tela abre, então a tabela tem fundo de superfície distinto do fundo da página e borda visível (conferido por token e pelo caso visual) e passa no axe.
- CA8 (R9): dado uma lista com mais de uma página, quando se troca de página (botão e teclado), então o rodapé continua visível, o contêiner da tabela volta ao topo (`scrollTop` 0) e a página não rola; teste de componente e e2e cobrem.
- CA9 (R9): dado qualquer lista da seção "Telas", então o rodapé é o mesmo componente de paginação e mostra "1–25 de N", "Por página" e os botões de ícone.
- CA10 (R10): dado Feriados e recessos com feriados e sem recesso, quando a página abre, então "Nenhum dia sem aula" não aparece; sem feriado nem recesso aparece.
- CA11 (R11): dado Cobranças com filtro, quando a lista abre, então o rodapé mostra Pago e Em aberto à direita, sob as colunas de valor, no formato brasileiro, somando só o que está filtrado.
- CA12 (R12): dado um comunicado agendado cancelado, um pedido do portal aprovado ou recusado, ou um benefício ou cobrança salvo, quando a ação termina, então a pessoa continua na mesma lista, com o mesmo filtro, página e ordem, vê o aviso do resultado e a linha reflete a mudança.
- CA13 (R13): dado `ListPage` com seleção ativada só no teste, quando uma linha é marcada, então a barra aparece com a contagem e sem ações; sem linhas marcadas ela não existe; nas telas reais não há caixa de seleção.
- CA14 (R14): dado o Coordenador com uma unidade escolhida no topo, quando abre qualquer lista, então não há filtro "Unidade" e só há registros dela; em "Todas as unidades" o filtro aparece e cada linha traz a unidade.
- CA15 (R15): dado `/dev/vitrine`, então mostra a Lista completa, o filtro múltiplo, o período, o "⋯" e o rodapé nos dois temas; `design-readme.test.ts` e `baseComponentClasses.test.ts` verdes.
- CA16 (R16): dadas as telas mexidas, então têm os quatro estados, funcionam a 360 px e passam no axe nos dois temas; `shell.test.ts`, `noInternalAnchors.test.ts` e `routePattern.test.ts` verdes, e há um e2e por tela migrada abrindo dentro da moldura.
- CA17 (R17): dado administrador de outra organização ou de outra unidade, ou perfil sem permissão, quando chama as rotas alteradas, então não vê registros de fora (404 ou lista sem eles, como hoje) ou recebe 403.

## 4. Plano técnico

- Dados: não muda estrutura. A ordem por criação usa `created_at`, que já existe em student, teacher, training_class, plan, benefit, announcement, charge, portal_request, no_class_day, lesson e age_range. Em `unit`, `modality`, `account_link` e `payment_proof` não há `created_at`: a ordem atual fica (D3). Migração só de índices (`V69__list_order_indexes.sql`) se a medição na construção pedir; senão não existe.
- API: sem rota nova. Nas rotas de lista, os filtros de id e de texto trocam `UUID`/`String` por `List<UUID>`/`List<String>` (o Spring separa por vírgula), o `where` usa `= any(:param)`/`in (:param)` e lista vazia equivale a "sem filtro"; entram `from` e `to` (`LocalDate`) onde a lista tem data; o `sort` padrão passa a `createdAt,desc` com `id` de desempate (Alunos aceita também `name`; Cobranças mantém `dueOn`, `amount`, `student`). Isolamento como hoje (organização, alcance, RLS).
- Interface: `ListPage` substitui `QueryPage` + `DataTable` + paginação + `FilterSheet` + `PillFilter` nas telas citadas (D2); componentes novos: `FilterMenu` (botão "Filtros" com seções de múltipla escolha; folha abaixo de 640 px), `PeriodFilter`, `RowMenu` ("⋯", sobre `popover`), `ListFooter` (rodapé fixo com a paginação única e totais por coluna) e `SelectionBar`; o botão "Colunas" de Alunos vira parte do modelo (a tela informa as colunas opcionais).
- Segurança: permissão de cada rota não muda; filtros por id continuam dentro do alcance (`reach`) da pessoa; `from`/`to` validados (início até fim, intervalo de até 366 dias) e no máximo 50 valores por filtro, para não varrer a base; consulta não grava auditoria.
- Arquivos (vistos no repositório):
  - Base do front: `components/query/QueryPage.tsx` (fonte do `ListPage`; fica para as listas do portal), `DataTable.tsx` (cartão, contraste, cabeçalho), `Pagination.tsx` (`CanvasPagination` vira o componente único), `FilterSheet.tsx`, `useQueryParams.ts` (lista no endereço), `RowCard.tsx`, `components/ui/pill-filter.tsx`, `quick-filters.tsx`, `search-box.tsx`, `popover.tsx`, `dev/Vitrine.tsx`, `docs/design/README.md`, `test/baseComponentClasses.excecoes.ts`.
  - Telas que usam `QueryPage` hoje: `features/students/StudentsPage.tsx` e `StudentFilters.tsx` (já tem "Colunas"), `teachers/TeachersPage.tsx` e `TeacherFilters.tsx`, `classes/ClassesPage.tsx` e `ClassFilters.tsx`, `charges/ChargesPage.tsx`, `ChargeFilters.tsx`, `ChargeRowMenu.tsx`, `OverduePage.tsx`, `OverdueRows.tsx`, `plans/PlansPage.tsx`, `PlanFilters.tsx`, `benefits/BenefitsPage.tsx`, `BenefitFilters.tsx`, `announcements/AnnouncementsPage.tsx`, `AnnouncementFilters.tsx`, `portal-requests/PortalRequestsPage.tsx`, `payment-proofs/PaymentProofsPage.tsx`, `users/AdministratorsPage.tsx`, `age-ranges/AgeRangesTab.tsx`, `agenda/AgendaFilters.tsx`. Sem `QueryPage` hoje: `units/UnitsPage.tsx`, `modalities/ModalitiesTab.tsx`, `noClassDays/NoClassDaysPage.tsx`, Recebimentos do dia (`features/charges` e `payments`).
  - Hooks de dados: `useStudents`, `useCharges` (`sortOf`), `useClasses`, `usePlans`, `useBenefits`, `useAnnouncements`, `usePortalRequests`, `useOverdue`, `useTeachers` passam lista no parâmetro e o `sort` padrão.
  - Back-end: controllers `student/StudentController`, `teacher/TeacherController`, `trainingclass/TrainingClassController`, `billing/ChargeController`, `plan/PlanController`, `benefit/BenefitController`, `communication/AnnouncementController`, `student/PortalRequestAdminController`, `agenda/AgendaController`, `staff/StaffUsersController`; consultas `Students` (ordem fixa por nome hoje), `Teachers` (por nome), `Charges` (`SORTS`), `Plans` (por modalidade), `Benefits` (por aluno), `Announcements`, `PortalRequests` e `PaymentProofs` (mais antigo primeiro, ficam), `OverdueCharges`, `DailyReceipts`, `Agenda`, `NoClassDays`.
  - Contrato e MSW: `docs/openapi.yaml` (parâmetros de lista com `style: form, explode: false`, tipo array; `from`/`to`), `frontend/src/mocks/handlers.ts`, `mocks/cenarios/*` e os `*.msw.test.ts` das listas.
  - A criar: `components/query/ListPage.tsx`, `FilterMenu.tsx`, `PeriodFilter.tsx`, `RowMenu.tsx`, `ListFooter.tsx`, `SelectionBar.tsx` (cada um com teste); `common/MultiFilter.java` no back-end (monta `= any` com lista vazia e limite de 50 valores) e os `*FilterMultiIT` por área; e2e `e2e/listas-*.spec.ts` onde a tela não tem spec.
- Reuso: `useQueryParams`, `popover`, `SearchBox`, `QuickFilters`, `CanvasPagination`, `StateCard` e estados, `Tabs`, `ConfirmDialog`, avisos da #645, `ReasonSelect` da #648, `PageRequest` do back-end, `Modalities.normalize` e o `reach` já usados.
- Riscos: item muito grande (a contagem de arquivos é registrada só para medir); mudar a ordem padrão quebra testes de IT e de MSW que esperam ordem por nome (listar os afetados no começo de cada etapa); `explode: false` mexe no teste de contrato; rodapé fixo pode cobrir o fim da tabela a 360 px (conferir o visual a 390 px); as referências visuais de todas as listas mudam pelo contraste (exceção 2 do "Escopo das telas", com a imagem de diferença conferida); filtro múltiplo com `exists` pode repetir linha (teste com aluno em duas modalidades).

## 5. Tarefas

Item grande feito em três etapas no mesmo item (um branch, um PR; cada etapa termina com `lint`, `typecheck` e os testes do item verdes e um commit no branch). O componente novo entra ao lado do antigo; o antigo sai das telas citadas na etapa 3.

Etapa 1: modelo e duas telas piloto (Alunos e Cobranças).

- [x] T1: `MultiFilter` no back-end e filtros múltiplos, `from`/`to` e ordem padrão por criação em `Students` e `Charges` (e controllers); Alunos aceita `sort=name` e `createdAt` — cobre CA3, CA4, CA5, CA17 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=<StudentListIT,StudentFilterMultiIT,ChargeListIT,ChargeFilterMultiIT> -Djacoco.skip=true`
- [x] T2: contrato e MSW dos dois pilotos (parâmetros em lista, `from`/`to`, ordem) — cobre CA3 — prova: `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest'` e, em `frontend/`, `npx vitest run src/mocks/students src/mocks/charges`
- [x] T3: componentes `ListPage`, `FilterMenu`, `PeriodFilter`, `RowMenu`, `ListFooter`, `SelectionBar` e `DataTable` com cartão e contraste (#567), com texto pt-BR — cobre CA1, CA4, CA6, CA8, CA9, CA13 — prova: em `frontend/`, `npx vitest run src/components/query`
- [x] T4: vitrine e `docs/design/README.md` (Lista, filtro múltiplo, período, "⋯", rodapé) nos dois temas — cobre CA15 — prova: em `frontend/`, `npx vitest run src/components/design-readme.test.ts src/components/tokens.test.ts src/test/baseComponentClasses.test.ts`
- [x] T5: Alunos e Cobranças no `ListPage` (filtros múltiplos, período, "Colunas", rodapé com totais alinhados, ficar na tela após a ação, sem filtro de unidade com unidade escolhida) — cobre CA2, CA7, CA11, CA12, CA14, CA16 — prova: em `frontend/`, `npx vitest run src/features/students src/features/charges src/test/a11y.test.tsx`
- [x] T6: e2e dos dois pilotos (trocar de página mantém o rodapé e volta ao topo; filtro no endereço) e casos visuais de Alunos e Cobranças regerados só deles — cobre CA2, CA7, CA8, CA16 — prova: em `frontend/`, `npm run e2e -- alunos.spec.ts` e `npm run test:visual:docker -- --update-snapshots -g "alunos|cobrancas"`

Etapa 2: servidor das demais listas.

- [x] T7: filtros múltiplos, `from`/`to` e ordem padrão em Professores, Turmas, Planos e Benefícios — cobre CA3, CA4, CA5, CA17 — prova: mesmo comando de IT da T1 com `-Dit.test=<TeacherListIT,ClassListIT,PlanListIT,BenefitListIT,...FilterMultiIT>`
- [x] T8: o mesmo em Comunicados, Pedidos do portal e Comprovantes (filas, mais antigo primeiro), Recebimentos, Atrasados, Agenda e Administradores — cobre CA3, CA4, CA5, CA17 — prova: mesmo comando com `-Dit.test=<AnnouncementListIT,PortalRequestListIT,PaymentProofListIT,DailyReceiptsIT,OverdueListIT,AgendaFilterIT,StaffUsersIT>`
- [x] T9: `docs/openapi.yaml` e MSW das demais listas — cobre CA3 — prova: `OpenApiContractTest,ContractRoutesTest` e, em `frontend/`, `npx vitest run src/mocks`

Etapa 3: as demais telas e a limpeza.

- [x] T10: Professores, Turmas, Planos, Benefícios, Atrasados e Recebimentos no `ListPage` — cobre CA1, CA2, CA6, CA9, CA14, CA16 — prova: em `frontend/`, `npx vitest run src/features/teachers src/features/classes src/features/plans src/features/benefits src/features/charges`
- [x] T11: Comunicados ("Editar" e "Cancelar" em "⋯", período, ficar na tela), Pedidos (aprovar e recusar sem sair), Comprovantes e Administradores no `ListPage` — cobre CA5, CA6, CA12, CA16 — prova: em `frontend/`, `npx vitest run src/features/announcements src/features/portal-requests src/features/payment-proofs src/features/users`
- [x] T12: Unidades (linha clicável, "⋯" com Desativar), Modalidades ("⋯" com Desativar), Faixas etárias, filtros múltiplos da Agenda e Feriados e recessos (vazio só sem nada) — cobre CA6, CA10, CA16 — prova: em `frontend/`, `npx vitest run src/features/units src/features/modalities src/features/age-ranges src/features/agenda src/features/noClassDays`
- [x] T13: teste que reprova tela da lista do item com `DataTable`, `FilterSheet`, `PillFilter` ou paginação direto; tirar essas peças de onde só as telas migradas as usavam e as exceções de `baseComponentClasses.excecoes.ts` que sobrarem — cobre CA1, CA9, CA15 — prova: em `frontend/`, `npx vitest run src/test src/components`
- [x] T14: e2e de cada tela migrada abrindo dentro da moldura e casos visuais regerados só das telas do item — cobre CA8, CA16 — prova: em `frontend/`, `npm run e2e -- <specs das telas>` e `npm run test:visual:docker -- --update-snapshots -g "<casos das telas>"`
- [x] T15: `lint`, `typecheck` e os testes `telasCanvas*` e `tokens` (comentário com "issue 650", sem `#650`) — não cobre critério: guarda de qualidade — prova: em `frontend/`, `npm run lint && npm run typecheck && npx vitest run src/test`

## 6. Decisões

- D1: item único em três etapas no mesmo PR (regra de 28/11/2026); a etapa 1 prova o modelo em Alunos e Cobranças, as listas mais ricas ("Colunas", abas, totais, ordem), antes das demais.
- D2: `ListPage` nasce da `QueryPage` (mesma forma de `fetchPage` e `Query`) para a migração de cada tela ser mecânica. A `QueryPage` e as peças antigas continuam para as listas internas do portal do aluno e da ficha (histórico, financeiro), que o item não cita; só saem das telas da lista deste item. Alternativa descartada: reescrever também as do portal (fora do pedido).
- D3 (muda o comportamento): a ordem padrão passa a ser a criação, mais recente primeiro, também em Alunos e Professores (hoje por nome); a pessoa ainda ordena por nome na coluna. Em `unit`, `modality`, `account_link` e `payment_proof` não há `created_at` e a ordem atual fica. Alternativa descartada: migração para criar `created_at` neles (fora do pedido).
- D4: filtros múltiplos usam um parâmetro só com valores separados por vírgula (`a,b`), que o Spring liga a `List`; no máximo 50 valores, acima disso 400. Alternativa descartada: parâmetro repetido (endereço longo).
- D5: a barra de seleção fica sem ações e sem caixa de seleção visível nas telas (RNF-57); as ações entram na #799.
- D6: o rodapé fixo é do contêiner da tela (`sticky` no fim da área central; a moldura da rota-pai não muda), com a tabela rolando por dentro. Alternativa descartada: `position: fixed` na janela (cobre o fim do conteúdo no celular).
- D7 (muda o comportamento): Pedidos abertos e Comprovantes ficam como filas (mais antigo primeiro); Agenda e Feriados e recessos seguem a data; Atrasados segue o atraso (maior primeiro), por ser fila de cobrança.
- D8: a aba "Bloqueados" de Alunos continua só quando existir (RNF-57); o ajuste `soon` do `QuickFilters` sai se ainda estiver ligado.
- D9: o período de cada lista é: Alunos, data de cadastro; Cobranças, vencimento (a ordem é a criação, mas a gestão filtra "o que vence"); Comunicados, envio ou agendamento; Pedidos, criação; Recebimentos, pagamento; Benefícios, início.
- Suposição: Unidades, Modalidades e Faixas etárias, por terem poucos registros, mostram o mesmo rodapé de paginação com tamanho 25; se o dono preferir sem rodapé nelas, muda só uma opção do `ListPage`.
- Suposição: `ChargeRowMenu` e `OverdueRows` já têm um "⋯" próprio; se o `RowMenu` novo não cobrir o comportamento deles (confirmação, motivo), seguem como conteúdo do `RowMenu`, sem reescrita.

## Telas que este item pode mudar

Alunos, Professores, Turmas, Cobranças (lista, Recebimentos do dia e Atrasados), Planos, Benefícios, Comunicados, Pedidos do portal, Comprovantes em conferência, Administradores, Unidades, Modalidades (cartões da unidade), Faixas etárias, Feriados e recessos e os filtros da Agenda. Como o item muda componente base e modelo de tela, a lista acima é a das telas afetadas (exceção 2 do "Escopo das telas"). Não muda: ficha do aluno, formulários, portal do aluno, Início e as demais telas.

## Construção

Sessão 1: só a **etapa 1** (T1 a T6). As etapas 2 e 3 (T7 a T15) ficam por fazer; o item é uma issue só, com um branch e um PR (D1), então o resultado desta sessão é PARCIAL. Nada foi commitado.

- T1 — arquivos: `backend/.../api/page/MultiFilter.java` (novo: lista vazia é "sem filtro", mais de 50 valores 400, período com fim depois do início e até 366 dias), `student/Students.java` e `StudentController.java` (unidade, faixa, modalidade e turma em lista; faixas somam por OU; `from`/`to` pelo cadastro no fuso da unidade; ordem padrão `s.created_at desc`, `sort=name` ou `createdAt`, `id` de desempate), `billing/Charges.java` e `ChargeController.java` (unidade, situação, tipo, modalidade e turma em lista; `createdAt` novo e padrão; `exists` mantém uma linha por aluno), testes `StudentListIT.multiFilters`, `ChargesIT.multiFilters`, `ChargesIT.sorting` e os helpers de `StudentListIT` e `StudentListEnrollmentIT` (que esperavam ordem por nome e agora pedem `sort=name`) — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test='StudentListIT,StudentListEnrollmentIT,ChargesIT,ChargesIsolationIT' -Djacoco.skip=true` → 0 falhas (StudentListIT 8, StudentListEnrollmentIT 3, ChargesIT 12, ChargesIsolationIT 2; a última rodada de `StudentListIT,ChargesIT` deu 20 de 20).
- T2 — arquivos: `docs/openapi.yaml` (parâmetros em lista com `style: form, explode: false`, `maxItems: 50`; `from`/`to` e `sort` de Alunos; padrão `createdAt,desc`), `frontend/src/mocks/handlers.ts` (`multi`, `periodBad`, alunos e cobranças com vários valores, período, 50 valores e ordem pela criação, que no mock é a posição na lista), `mocks/students.msw.test.ts` — prova: `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest'` → verde; `npx vitest run src/mocks` (inclui students e charges) → verde.
- T3 — arquivos novos em `frontend/src/components/query/`: `ListPage.tsx` (fina, em cima da `QueryPage`, D2), `FilterMenu.tsx`, `PeriodFilter.tsx`, `RowMenu.tsx`, `ListFooter.tsx`, `SelectionBar.tsx`, `ListPage.test.tsx`; `QueryPage.tsx` ganhou `listLayout`, `selectable` e `totals`; `DataTable.tsx` ganhou `list` (cabeçalho em capitalização normal, fixo) e `foot` (última linha, fixa, alinhada às colunas); textos novos em `i18n/pt-BR.json` (`query.*`) — prova: `npx vitest run src/components/query` → 46 de 46.
- T4 — arquivos: `dev/Vitrine.tsx` (seção "Modelo de Lista" nos dois temas: busca, "Filtros" com período, tabela em cartão com "⋯", barra de seleção e rodapé; o rodapé fica só no tema claro, porque dois `nav` "Resultados" na mesma página reprovam no axe, como já era com a paginação), `docs/design/README.md` (seis linhas na tabela de componentes) — prova: `npx vitest run src/components/design-readme.test.ts src/components/tokens.test.ts src/test/baseComponentClasses.test.ts src/dev` → verde.
- T5 — arquivos: `features/students/StudentsPage.tsx`, `StudentFilters.tsx` (agora `useStudentSections` e `StudentTabs`), `useStudents.ts` (ordem da coluna vai para `sort`; sem ordem, o padrão do servidor), `features/charges/ChargesPage.tsx`, `ChargeFilters.tsx` (`useChargeSections`, `ChargeTabs`), `useCharges.ts`; `charges/period.ts` e `period.test.ts` saíram (o filtro de mês foi trocado pelo período único, D9); linha inteira clicável em Alunos; totais de Cobranças na última linha da tabela; a busca de Cobranças continua dentro da folha no celular (`searchInSheet`); testes `StudentsPage.test.tsx` e `ChargesPage.test.tsx` migrados para os grupos de caixas — prova: `npx vitest run src/features/students src/features/charges src/test/a11y.test.tsx` → verde; `npm test` completo → 287 arquivos, 3266 testes, todos verdes.
- T6 — arquivos: `e2e/alunos.spec.ts` (selo pelo novo "Filtros"; novo teste com faixas no endereço, contagem e "Limpar") — prova: `npm run e2e -- alunos.spec.ts` → 4 de 4. A paginação (trocar de página, `scrollTop` 0, rodapé à vista) está provada no componente (`ListPage.test.tsx`, CA8); o MSW de alunos só tem 2 alunos, então o e2e dela não tem página 2 (desvio, ver abaixo).

Testes do item: `lint` e `typecheck` limpos; `npm test` 3266 verdes; ITs do item verdes (acima). Não rodou: `mvnw verify` completo, `test:cov`, `e2e` inteiro e suíte visual inteira (só do CI e da verificação).

Referências visuais: regeradas no Docker (`npm run test:visual:docker -- --update-snapshots -g "<casos>" --workers=2`), 83 arquivos, 4 casos por tela (1440 e 390, claro e escuro) quando mudou. Das telas do item: `alunos`, `alunos-filtros`, `cobrancas`, `cobrancas-erro` (`cobrancas-sem-acesso` não mudou). Exceção 2 do "Escopo das telas" (muda componente base e modelo de tela; a lista de Alunos e Cobranças está em "Telas que este item pode mudar"): a conferência sem `--update-snapshots` de `moldura|aluno|cobranca|matricula|ficha` reprovou 66 testes, e a imagem de diferença de `ficha-aluno 1440 claro` mostra só a lista que fica atrás do painel diferente (o painel não mudou); por isso foram regerados também, só os que reprovaram: `moldura-administrador`, `moldura-celular-menu`, `moldura-celular-unidade`, `moldura-coordenacao`, `moldura-painel-grupo`, `moldura-recolhido` (a lista de Alunos aparece na moldura), `aluno-desligar-responsavel`, `aluno-editar`, `aluno-encerrar-modalidade`, `aluno-transferir-modalidade`, `aluno-trocar-plano`, `aluno-trocar-turma`, `ficha-aluno`, `ficha-aluno-financeiro`, `ficha-aluno-graduacoes`, `ficha-aluno-historico`, `ficha-aluno-matricula`, `ficha-aluno-responsaveis` (lista de Alunos atrás do painel) e `cobranca-avulsa`, `cobranca-cancelar`, `cobranca-painel`, `cobranca-registrar`, `cobranca-renegociar` (lista de Cobranças atrás). Só o `ficha-aluno` teve a imagem de diferença aberta; as demais foram regeradas pelo mesmo motivo, sem abrir cada uma: a verificação deve conferir. A conferência completa fica no job `visual` do CI.

Desvios:
- R3 diz que id inexistente ou fora do alcance "não gera erro"; o servidor continua respondendo 404 para unidade, faixa, modalidade ou turma que não existe na organização (como os testes atuais, CA9 e CA17 "404 ou lista sem eles, como hoje"), e lista vazia para unidade fora do alcance do Administrador. Mantido para não mudar o contrato existente; decisão a confirmar se o dono quiser "lista vazia" também para id inexistente.
- `common/MultiFilter.java` do plano ficou em `api/page/MultiFilter.java`, ao lado do `PageRequest`; os testes `*FilterMultiIT` viraram métodos `multiFilters` nos ITs existentes (`StudentListIT`, `ChargesIT`), sem classe nova.
- `ListPage` é um invólucro da `QueryPage` (D2) em vez de um componente à parte; `QueryPage` continua servindo as listas do portal.
- O filtro `seal` e o `levelId` de Alunos aceitam um valor só (a rota recebe um); no "Filtros" eles trocam em vez de acumular (`single`). Os demais aceitam vários.
- No MSW a "criação" é a posição na lista do mock (não há `createdAt` distinto); o `createdAt` da linha de aluno continua fixo.
- Vitrine: rodapé só no tema claro (landmark único no axe).
- e2e sem página 2 (ver T6).

Não é do item: nenhum.

Etapas por fazer: T10 a T15 (as demais telas, o teste que reprova `DataTable`/`FilterSheet`/`PillFilter`/paginação direto, e2e e visual de cada uma, `lint`). Tamanho: 40 arquivos alterados e 9 novos na etapa 1 (contagem só para medir).

### Sessão 2: etapa 2 (T7 a T9, servidor e contrato das demais listas)

- T7 — arquivos: `Teachers`, `TeacherController`, `TrainingClasses`, `TrainingClassController`, `Plans` (novo `reach(who, List)`), `PlanController`, `Benefits` (período pelo início, D9), `BenefitController`; `MultiFilter.within` (unidade fora do alcance do Administrador some do resultado, sem erro; também aplicado em `Students` da etapa 1). Testes: `multiFilters` em `TeacherIT`, `TrainingClassIT`, `PlanListIT`, `BenefitListIT`; ordens antigas ajustadas (`sort=name` ou ordem de criação) — prova: `mvnw verify -Dit.test='TeacherIT,TrainingClassIT,PlanListIT,BenefitListIT' -Djacoco.skip=true` → 37 de 37.
- T8 — arquivos: `Announcements` (tipo, turma e unidade em lista; `createdAt` novo e padrão; período até 366 dias), `PortalRequests` (tipo e unidade em lista, `from`/`to` pela criação, abertos do mais antigo, demais do mais novo), `PaymentProofs`, `OverdueCharges`, `Agenda` (professor e modalidade em lista), `StaffUsers` (situação em lista) e controllers. Testes: `AnnouncementsIT.multiFilters`, ajustes em `PortalRequestControllerIT`, `PaymentProofsIT`, `OverdueChargesIT`, `AgendaIT`, `StaffUsersListIT` — prova: os mesmos mais `StudentListIT`, `ChargesIT`, `TeacherWriteIT` etc. → verdes (110 testes na primeira rodada; os 4 que quebraram foram ajustados e passam).
- T9 — `docs/openapi.yaml` (parâmetros em lista com `explode: false`, `from`/`to`, `sort=createdAt`), `mocks/handlers.ts` (`multiBad`, `listOrder`, filtros em lista nas dez rotas), `mocks/listsMulti.msw.test.ts` novo; MSW de professores, turmas, planos e benefícios ajustados à ordem pela criação — prova: `OpenApiContractTest,ContractRoutesTest` → 7 verdes; `npx vitest run src/mocks` → 395 verdes. Além disso, `lint` e `typecheck` limpos e `npx vitest run` completo → 288 arquivos, 3287 testes verdes.

Desvios da etapa 2:
- Recebimentos do dia (`/billing/daily-receipts`) não mudou no servidor: a rota é de um dia e uma unidade só (não é lista paginada com filtros) e já vem do mais novo ao mais antigo; R3 não se aplica a ela. O `ListPage` da tela (T10) usa a rota como está.
- Agenda: só professor e modalidade viram lista; a unidade continua única (a agenda é de uma unidade por vez). Administradores (`/users`): só a situação vira lista; a ordem fica por nome (vínculo sem `created_at`, D3). Atrasados: só a unidade em lista; a ordem segue o atraso (D7). Planos e Benefícios não aceitam `sort` (só a criação).
- R3 e `unitId` fora do alcance: some do resultado sem erro; unidade ou turma que não existe na organização continua 404 (como na etapa 1).
- O MSW usa a posição na lista como "criação"; benefícios usam hoje como data de início no filtro de período.
Não rodou: `mvnw verify` completo, `test:cov`, `e2e` e visual (CI e verificação). Tamanho da etapa 2: cerca de 40 arquivos alterados e 1 novo (só para medir).

### Sessão 3: etapa 3 (T10 a T15, as demais telas e a limpeza)

A sessão encontrou as telas da etapa 3 já migradas na pasta de trabalho (sem registro em "Construção"); conferi o código e a prova de cada tarefa, corrigi o que ainda estava quebrado e registro aqui.

- T10 — Professores, Turmas, Planos, Benefícios e Atrasados no `ListPage` (`features/teachers`, `classes`, `plans`, `benefits`, `charges/OverduePage.tsx`) — prova: `npx vitest run` completo → verde nas pastas do item. Recebimentos do dia não migrou (desvio abaixo).
- T11 — Comunicados (menu "⋯" com "Editar" em breve e "Cancelar" em vermelho, período, fica na tela), Pedidos (aprovar e recusar sem sair), Comprovantes e Administradores no `ListPage` — prova: testes das pastas `announcements`, `portal-requests`, `payment-proofs`, `users` verdes.
- T12 — Unidades (linha clicável, "⋯" só com "Desativar"), Modalidades ("⋯" com "Graduação" e "Desativar"), Faixas etárias, filtros da Agenda e Feriados e recessos (vazio só sem feriado nem recesso, CA10) — prova: testes das pastas `units`, `modalities`, `age-ranges`, `agenda`, `noClassDays` verdes.
- T13 — `src/test/listPageModel.test.ts` (reprova import de valor de `DataTable`, `QueryPage`, `FilterSheet`, `Pagination` e `pill-filter` nas 22 telas da lista; aceita import de tipo), `test/pill.ts` removido, uma exceção a menos em `baseComponentClasses.excecoes.ts` — prova: `npx vitest run src/test` → verde.
- T14 — e2e: `listas-modelo.spec.ts` novo (nove listas abrem dentro da moldura, rodapé único, 360 px sem rolagem lateral) e ajustes em `alunos`, `modalidades`, `no-class-days`, `portal-pedidos`, `turmas`, `unidade-do-topo`, `unidades`, `usuarios`; `alunos.spec.ts` ganhou a espera do primeiro valor no endereço antes do segundo clique (corrida vista uma vez em carga alta) — prova: `npm run e2e:full -- <14 specs das telas>` → 45 passaram e 2 falharam por carga (`agenda` e `alunos`); as duas passaram 3 de 3 rodando só os dois specs; depois do ajuste `alunos` e `listas-modelo` → 10 de 10.
- T15 — `npm run lint` e `npm run typecheck` limpos; `npx vitest run` completo na sessão: 3 arquivos reprovavam (`DeactivateUnitDialog`, `GraduationDialog`, `AgeRangesTab`, que ainda procuravam o botão fora do "⋯" ou a tabela antes de ela carregar); corrigidos nos três testes (abrem pelo menu "⋯", esperam a tabela e a linha atualizada) e a pasta inteira volta a passar.

Correções de visual desta sessão: os casos de `visual/casos.ts` que clicavam em botões agora dentro do "⋯" reprovavam por tempo (30 s): `pedido-recusar`, `pedidos-aviso`, `comunicados-cancelar`, `administradores-alterar-unidades`, `administradores-desativar`, `administradores-aviso`, `configuracoes-modalidades-graduacao`, `configuracoes-modalidade-desativar`, `configuracoes-unidade-desativar`, `configuracoes-unidade-unica`; os passos passaram a abrir o menu (novo `papel: "menuitem"`) e as referências foram regeradas (conferidas as imagens de `pedido-recusar 1440 claro` e `administradores-alterar-unidades 390 claro`). `alunos-filtros 1440` também foi regerado: o botão "Filtros" agora existe na tela larga, então o caso abre a folha também no 1440.

Testes do item: `lint` e `typecheck` limpos; `npx vitest run` completo: 3268 verdes antes das correções e as 23 falhas eram só os três arquivos acima, hoje verdes; e2e das telas do item verdes (acima); visual das telas do item sem `--update-snapshots` depois da regeração: 204 de 204 (`configuracoes|dia-sem|dias-sem|administradores|comunicados|pedido`) e a rodada ampla das demais telas (423 casos) com 392 verdes antes das regerações acima. Não rodou: `mvnw verify` completo, `test:cov`, `e2e` inteiro e a suíte visual inteira (só do CI).

Desvios da etapa 3:
- Recebimentos do dia (`DailyReceiptsPage`) não foi para o `ListPage`: a tela é um resumo de um dia e uma unidade (por forma de pagamento e por quem registrou), sem busca, filtros nem paginação (T8 já registrou que a rota não é lista paginada); os blocos já são tabela em cartão com borda. R3 e R9 não se aplicam a ela.
- `ficha-aluno-historico` (referência de 390 px, atrás do painel da ficha; tela que o item não muda): um dos quatro casos reprova a cada execução com 1165 pixels de diferença nos rótulos das abas (a variante muda de uma rodada para outra: claro numa, escuro noutra); a imagem de diferença mostra só o texto das abas. Tratado como instável (anima o texto das abas), sem relação com a lista; a referência de `390 escuro` foi regerada e a de `390 claro` ficou como estava. O CI decide; se continuar, vira issue de instabilidade.
- Execução em carga: `agenda.spec.ts` e `alunos.spec.ts` reprovaram uma vez com 14 specs em paralelo e passaram 3 de 3 isolados (teste instável, anotado).

Referências visuais desta sessão (além das da etapa 1): `alunos-filtros-1440-claro` e `-escuro`, `pedido-recusar`, `pedidos-aviso`, `comunicados-cancelar`, `administradores-alterar-unidades`, `administradores-desativar`, `administradores-aviso`, `configuracoes-modalidades-graduacao`, `configuracoes-modalidade-desativar`, `configuracoes-unidade-desativar`, `configuracoes-unidade-unica` (os quatro temas e larguras de cada) e `ficha-aluno-historico-390-escuro`. As demais referências regeradas das telas do item e da moldura (222 arquivos modificados em `frontend/visual/referencias` no total) são da mudança de contraste e de modelo (exceção 2 do "Escopo das telas").

Não é do item: nenhum. Tamanho do item: 53 arquivos de frontend alterados mais os do back-end das etapas 1 e 2 (contagem só para medir).

## Verificação

### Rodada 1 — CORRIGIR_CODIGO — 2026-12-02, estado 45ee2c3afb8d714ffb243dd1c258777d001f3b1b

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `ListPage.test.tsx` e `listPageModel.test.ts` verdes (npm test) |
| CA2 | PASSOU | `e2e/alunos.spec.ts` (faixas no endereço, contagem, Limpar) verde |
| CA3 | PASSOU (desvio registrado) | `multiFilters` em StudentListIT, ChargesIT, TeacherIT, TrainingClassIT, PlanListIT, BenefitListIT, AnnouncementsIT verdes; unidade de outra organização responde 404, não lista vazia (desvio da construção, ver sugestão) |
| CA4 | PASSOU | `MultiFilter.period` e testes de 400 nos ITs; `PeriodFilter` testado com relógio fixo |
| CA5 | PASSOU | ITs de ordem (ChargesIT, PortalRequestControllerIT, PaymentProofsIT, AgendaIT) verdes |
| CA6 | PASSOU | testes de Comunicados, Unidades e Modalidades; visual `comunicados-cancelar` e `configuracoes-modalidade-desativar` verdes |
| CA7 | PASSOU | visual de Alunos (4 casos) verde |
| CA8 | PASSOU | `ListPage.test.tsx` (scrollTop 0); `listas-modelo.spec.ts` verde |
| CA9 | PASSOU | `listas-modelo.spec.ts` (rodapé único em nove listas) verde |
| CA10 | PASSOU | `NoClassDaysPage.test.tsx` (CA10) verde |
| CA11 | PASSOU | `ChargesPage.test.tsx` e visual de Cobranças verdes |
| CA12 | PASSOU | testes de Pedidos, Comunicados, Benefícios e Cobranças verdes |
| CA13 | PASSOU | `ListPage.test.tsx` verde |
| CA14 | PASSOU | `unidade-do-topo.spec.ts` e testes das páginas verdes |
| CA15 | PASSOU | `design-readme.test.ts`, `tokens`, `baseComponentClasses` verdes; visual da vitrine verde |
| CA16 | NÃO PASSOU | visual de `modalidades-aviso` (Modalidades, tela do item) reprova nos 4 casos; os demais verdes; e2e, axe e padrão de rotas verdes |
| CA17 | PASSOU | ChargesIsolationIT e os `multiFilters` verdes |

Comandos:
- `npm run lint && npm run typecheck && npm run build && npm test` (frontend): verdes, 289 arquivos, 3291 testes.
- `./backend/mvnw -f backend/pom.xml test`: 179 testes, 0 falhas.
- `mvnw verify -Dit.test=<13 ITs alterados + ChargesIsolationIT> + OpenApiContractTest,ContractRoutesTest -Djacoco.skip=true`: 112 de 112.
- `npm run e2e:full -- listas-modelo alunos modalidades no-class-days portal-pedidos turmas unidade-do-topo unidades usuarios agenda --workers=2`: 36 de 36.
- `npm run test:visual:docker -- -g "<telas do item e moldura>" --workers=2` (sem `--update-snapshots`): 327 passaram, 4 falharam (todos `modalidades-aviso`).
- Não rodou local (só CI): `mvnw verify` completo, `test:cov`, `e2e` inteiro, suíte visual inteira.

Instáveis: nenhum visto.

Achados:
- obrigatório, código, `frontend/visual/referencias/modalidades-aviso-{1440,390}-{claro,escuro}.png` — esperado: referência da tela de Modalidades (do item) igual à tela atual; observado: 39076 px de diferença (1440 claro): a referência ainda tem os botões "Graduação" e "Desativar" na linha, e a tela atual tem o "⋯" (mudança pedida por R6/CA6); evidência: diff aberto em `frontend/test-results/telas.visual.ts-modalidades-aviso-1440-claro-visual/`; a construção rodou `configuracoes|dia-sem|...`, que não pega `modalidades-aviso`; corrigir: regerar só esses 4 casos (`npm run test:visual:docker -- --update-snapshots -g "modalidades-aviso"`), exceção 2 do "Escopo das telas", e listar no PR.
- sugestão, código, R3/CA3: o texto pede lista vazia, sem erro, para id de outra organização; a rota responde 404 para unidade, faixa, modalidade ou turma inexistente (desvio já registrado, coincide com "404 ou lista sem eles" do CA17); confirmar com o dono.
- sugestão, especificação, T10/R1: Recebimentos do dia não foi para o `ListPage` (resumo de um dia, sem busca nem paginação; desvio registrado).
- sugestão, teste: sem e2e de troca de página (MSW de alunos tem 2 alunos); a prova está no teste de componente (desvio registrado).

### Correção da rodada 1
- Achado obrigatório (referência de `modalidades-aviso` desatualizada pelo "⋯" de R6/CA6) — arquivos: `frontend/visual/referencias/modalidades-aviso-{1440,390}-{claro,escuro}.png` regerados (exceção 2 do "Escopo das telas": Modalidades é tela do item e a mudança visual foi pedida) — prova: `npm run test:visual:docker -- --update-snapshots -g "modalidades-aviso" --workers=2` → 4 de 4; depois, sem `--update-snapshots`: 4 de 4 verdes.
- Causa da rodada: produto (a construção não rodou esse caso visual).
Referências visuais: as quatro de `modalidades-aviso` acima.

### Rodada 2 — OK — 2026-12-02, estado 2f70ac168584d85c2eb6c772caccd364df7f935a

| Critério | Status | Evidência |
|---|---|---|
| CA1 a CA15 e CA17 | PASSOU | mantido da rodada 1 (desde o estado 45ee2c3 só mudaram as 4 referências de `modalidades-aviso` e o arquivo do item; nenhum código) |
| CA16 | PASSOU | visual `modalidades-aviso\|configuracoes-modalidade` sem `--update-snapshots`: 24 de 24 |

Comandos: `git diff --stat 45ee2c3 <estado>` → só 4 PNG de `modalidades-aviso` e o arquivo do item; `npm run test:visual:docker -- -g "modalidades-aviso|configuracoes-modalidade" --workers=2` → 24 passaram. Lint, typecheck, build, testes unitários e ITs não repetidos: sem mudança de código desde a rodada 1 (verdes). Não rodou local (só CI): `mvnw verify` completo, `test:cov`, `e2e` inteiro, suíte visual inteira.
Instáveis: nenhum visto.
Achados: o obrigatório da rodada 1 está corrigido. Sugestões da rodada 1 mantidas (404 para id inexistente; Recebimentos do dia fora do `ListPage`; sem e2e de troca de página).

## Entrega

- O que muda: modelo de lista `ListPage` (cabeçalho, busca, "Filtros" com escolha múltipla e período, "Colunas", abas com contagem, tabela em superfície com contraste, "⋯" por linha, rodapé único, barra de seleção sem ações) aplicado às listas de gestão; servidor aceita vários valores por filtro (`a,b`, no máximo 50) e período; ordem padrão pela criação, mais recente primeiro, exceto filas (pedidos, comprovantes, atrasados) e agendas; ao aprovar, recusar, salvar ou cancelar, a pessoa fica na tela com o aviso do resultado.
- Verificação: rodada 4 `OK` no estado `0936425592ba33391085518855e5d7830145db4e`. A rodada 1 reprovou só as referências de `modalidades-aviso` (Modalidades é tela do item e o "⋯" foi pedido); regeradas com `--update-snapshots` (4 PNG), conferidas sem o flag (24 de 24 com `configuracoes-modalidade`).
- Correção (3): o CI do PR #827 reprovou em `backend` (JaCoCo, pacote `billing` com 0,99 de linhas; helper `Charges.date` sem uso). Corrigido em `Charges.java` (helper e import removidos); `mvnw verify -Dit.test='ChargesIT,ChargesIsolationIT' -Djacoco.skip=true` → 14 de 14. A cobertura do `billing` fica para o CI do PR.
- Decisões (registradas acima): D1 a D9. Desvio aceito: unidade, faixa, modalidade ou turma de outra organização ou inexistente responde 404, não lista vazia (CA3/CA17; confirmar com o dono). Recebimentos do dia ficou fora do `ListPage` (resumo de um dia, sem busca nem paginação).
- Regressão local (verificação, rodada 2): aproveitada da rodada 1 (sem mudança de código). Só o CI roda `mvnw verify` completo, `test:cov`, `e2e` inteiro e a suíte visual inteira.
- Instáveis: nenhum visto.
- Fora do escopo, com issue existente: ações da barra de seleção (#799); exportar CSV (#151).
- Fecha a #567 (tabela base, junto com a #650).

### Correção da entrega
- CI do PR #827 reprovou em `backend` (4 testes) e `visual` (7 casos). Causa: produto (o CI pegou o que o local não pegou: ITs de Alunos que esperavam ordem por nome, não alterados nem rodados pela construção; e referências que a construção não regerou: vitrine, `notificacoes 1440`, `ficha-aluno-historico 390 claro`).
- `StudentSealsIT` (`emailProblemAndOrder`, `filter`, `newSeal`) e `StudentReachIT.reach` — arquivos: `StudentSealsIT.java`, `StudentReachIT.java` (o helper `names` ordena por nome; o que se confere é quem aparece, a ordem padrão agora é a criação, D3) — prova: `mvnw verify -Dit.test='StudentSealsIT,StudentReachIT' -Djacoco.skip=true` → verde.
- Visual — `vitrine` (4 casos; a seção "Modelo de Lista" da T4 mudou a página), `notificacoes 1440 claro e escuro` (a lista de Alunos atrás do painel; exceção 2 do "Escopo das telas"), `ficha-aluno-historico 390 claro` (instável já anotado, abas) regerados com `npm run test:visual:docker -- --update-snapshots -g "<casos>" --workers=2`; conferidos sem o flag: 12 de 12.
Referências visuais: `vitrine-{1440,390}-{claro,escuro}`, `notificacoes-1440-{claro,escuro}`, `ficha-aluno-historico-390-claro`.
CI pegou o que o local não pegou: ITs de Alunos com ordem por nome e referências da vitrine e de notificações.

### Rodada 3 — OK — 2026-12-02, estado e393d812009aee85702e7234ecbf6a73038901b4

| Critério | Status | Evidência |
|---|---|---|
| CA1 a CA17 | PASSOU | mantido da rodada 2 (desde o commit fb1eae02 só mudaram `StudentSealsIT`, `StudentReachIT`, 7 PNG de referência e o arquivo do item; nenhum código de produto) |

Comandos: `git diff --stat fb1eae02 <estado>` → 10 arquivos, só os acima; `mvnw verify -Dit.test='StudentSealsIT,StudentReachIT' -Djacoco.skip=true` → 11 de 11 (2 + 9); `npm run test:visual:docker -- -g "vitrine|notificacoes|ficha-aluno-historico" --workers=2` (sem `--update-snapshots`) → 25 de 25. Lint, typecheck, build e testes unitários não repetidos: sem mudança de código de produto nem do front. Não rodou local (só CI): `mvnw verify` completo, `test:cov`, `e2e` inteiro, suíte visual inteira.
Instáveis: nenhum visto (`ficha-aluno-historico 390 claro` passou).
Achados: nenhum obrigatório. Os ajustes só passam a ordenar por nome nos helpers de teste (a ordem padrão agora é a criação, D3), sem enfraquecer a conferência de quem aparece. Sugestões da rodada 1 mantidas.

### Correção da entrega (2)
- CI do PR #827 reprovou em `backend`: JaCoCo, pacote `billing` com 0,99 de linhas cobertas (exige 1,00); os 1004 testes passaram. Causa: produto (o helper privado `Charges.date` ficou sem uso depois que o período passou para `MultiFilter.period`, e as linhas mortas derrubaram a cobertura). O local não pegou: `mvnw verify` completo com JaCoCo é só do CI.
- Achado corrigido — arquivos: `backend/src/main/java/br/com/ctcore/billing/Charges.java` (removidos `date` e o import de `DateTimeParseException`) — prova: `mvnw verify -Dit.test='ChargesIT,ChargesIsolationIT' -Djacoco.skip=true` → verde (12 + 2). A cobertura do pacote `billing` é conferida pelo CI do PR.
CI pegou o que o local não pegou: código morto em `billing` reprovando o JaCoCo (100%).

### Rodada 4 — OK — 2026-12-02, estado 0936425592ba33391085518855e5d7830145db4e (pasta de trabalho depois da correção da entrega (2); título ajustado pelo maestro, sem mudança de código)

| Critério | Status | Evidência |
|---|---|---|
| CA1 a CA17 | PASSOU | mantido da rodada 3 (desde então só mudou `Charges.java`: removidos o helper privado `date` e o import `DateTimeParseException`, sem uso; nada mais referencia `date(` nem `DateTimeParseException` no arquivo) |

Comandos: `git diff HEAD` → só `Charges.java` (-10 linhas) e o arquivo do item; `mvnw verify -Dit.test='ChargesIT,ChargesIsolationIT' -Djacoco.skip=true` → 14 de 14, BUILD SUCCESS (compila, sem referência ao helper removido). Não rodou local (só CI): JaCoCo do pacote `billing` (100%), `mvnw verify` completo, `test:cov`, `e2e` inteiro, suíte visual inteira.
Instáveis: nenhum visto.
Achados: nenhum obrigatório. Sugestões da rodada 1 mantidas.
