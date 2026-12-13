# 892 — Modelo de Lista nas 13 listas: barra numa linha, Filtros consertado e totais acima

Origem: issue #892 (Sprint 11.5 · Moldura e modelos, item P5; módulo: base), regras R1, R2, R3, R6, R7 e R8 de `docs/design/README.md` ("Regras gerais de tela"), decisões 33, 38, 66 e 71 de `docs/auditoria/decisoes-canvas.md`, RNF-51, RNF-56 e RNF-57, modelos `ModeloListaAlunos.dc.html` e `ModeloListaCobrancas.dc.html` (histórico). Branch: `item/892-modelo-de-lista-nas-13-listas`.

Tempos: especificar 3 · construir 84 (3 rodadas) · verificar 72 (regressão 66, 3 rodadas) · entregar 6 (1 rodada)

## 1. Objetivo

Consertar o modelo `ListPage` (e o `FilterMenu`) uma vez, para as 13 listas da gestão herdarem: título sozinho em cima; numa linha só, busca à esquerda e Colunas, Filtros e a ação principal à direita; filtros rápidos dentro de Filtros, com contagem e etiquetas que se tiram com um clique; Filtros abrindo para baixo, à direita do botão, sem passar sob o menu lateral e com rolagem própria; totais nomeados acima da tabela e nunca cortados pela paginação; números alinhados (dinheiro à direita, contagem no centro); barra de seleção só com linha marcada. Para o Coordenador e o Administrador (e as telas do Professor que usem o modelo).

Fora do escopo: conteúdo de cada lista (colunas, nomes, filtros próprios), que muda nas issues da 11.6; o botão "Colunas" novo em lista que ainda não o tem (RNF-57: só entra onde a tela já informa colunas opcionais); a ação do envio de lembrete em lote (já existe, só muda de lugar); a lista de Recebimentos do dia, a Prévia e Modalidades (não usam `ListPage`); listas internas do portal e da ficha.

## 2. Requisitos

- R1 (R3 das regras de tela): a barra da lista tem o título sozinho em cima e, numa linha só, na altura da busca: busca à esquerda; Colunas (quando a tela tem), Filtros e a ação principal à direita. A ação principal sai do cabeçalho e vai para essa linha. No celular (abaixo de 640 px) a barra quebra em duas linhas, sem rolagem lateral.
- R2: os filtros rápidos (Ativos, Em atraso, Ex-alunos…) saem das abas acima da busca e entram em Filtros como uma seção de escolha única, com a contagem ao lado de cada opção; opção sem contagem ainda (carregando) aparece sem número.
- R3: cada filtro ligado (rápido, de seção ou período) aparece como etiqueta abaixo da barra, com nome do filtro e valor; um clique na etiqueta tira só aquele filtro; "Limpar" tira todos.
- R4 (defeito 1): o painel de Filtros abre para baixo, alinhado à borda direita do botão, sem ultrapassar a área central (nunca por baixo do menu lateral), com seções que abrem e fecham (a primeira aberta, as demais fechadas quando há mais de três) e rolagem própria quando passa da altura disponível; no celular continua folha em tela cheia.
- R5 (R6 das regras de tela, defeito 7): os totais da lista ficam acima da tabela, cada um com nome claro ("Em aberto", "Pago", "Total do filtro", "N de T"), calculados sobre o filtro inteiro e não sobre a página; trocar de página ou de tamanho não os esconde nem os corta.
- R6: a paginação é única, no rodapé (já vale; não pode voltar a haver outra na barra ou nos totais).
- R7 (R7 das regras de tela): a linha inteira da tabela é clicável (cursor e foco), o nome continua sendo o alvo do teclado e as demais ações ficam no "⋯"; nenhuma lista tem "Editar", "Lembrete" ou "Registrar" soltos na linha. Com uma só ação, ela fica visível.
- R8 (R8 das regras de tela, decisão 66): dinheiro alinhado à direita e contagem, idade e quantidade no centro, no cabeçalho e nas células; valem nas 13 listas.
- R9 (defeito 6): a barra de seleção só existe com linha marcada; sem nenhuma marcada, nada dela aparece (em Em atraso, inclusive o "Selecionar todas" e o contador "0 selecionadas"; o "Selecionar todas" passa a ser a caixa do cabeçalho da coluna).
- R10 (D2): o padrão liga menos colunas opcionais: o modelo liga por padrão só as colunas que a tela marca como essenciais; quais são, a issue de cada tela da 11.6 decide.
- R11: as 13 listas seguem RNF-56 e as regras de tela (quatro estados, a partir de 360 px, axe nos dois temas, textos em pt-BR) e a vitrine mostra o modelo novo nos dois temas.
- R12: as referências visuais das 13 telas afetadas são regeradas (exceção 2 do "Escopo das telas") e listadas no PR; as de outras telas não mudam.

## 3. Critérios de aceite

- CA1 (R1): dado qualquer das 13 listas a 1440 px, quando abre, então o título está sozinho em cima e busca, Filtros e a ação principal (quando existe) estão na mesma linha (mesma altura de 40 px, mesma posição vertical), com a busca à esquerda e o resto à direita.
- CA2 (R1): dado o celular (360 px), quando a lista abre, então a barra quebra em duas linhas sem rolagem lateral e a ação principal continua à mão.
- CA3 (R2): dado Alunos, quando abre Filtros, então a seção de situação mostra Ativos, Em atraso, Ex-alunos… cada uma com a contagem ao lado e escolhe uma só; sem a primeira resposta, as opções aparecem sem número.
- CA4 (R3): dado Alunos com "Ativos" e uma modalidade ligadas, quando a lista carrega, então há duas etiquetas abaixo da barra; clicar numa tira só ela (a outra e a página vão para o endereço certo); "Limpar" tira as duas.
- CA5 (R4): dado Cobranças a 1440 px, quando abre Filtros, então o painel aparece abaixo do botão, com a borda direita na do botão, inteiro dentro da área central (borda esquerda do painel à direita da borda direita do menu lateral) e, numa lista com muitas opções (ex.: turmas), com rolagem própria sem estender a página.
- CA6 (R4): dado o painel aberto, quando uma seção é tocada, então abre ou fecha (`aria-expanded`), Esc fecha e o foco volta ao botão; a 360 px o painel é folha em tela cheia.
- CA7 (R5): dado Cobranças com dados, quando carrega, então "Total do filtro", "Em aberto" e "Pago" aparecem acima da tabela, com os valores do filtro inteiro, e continuam iguais ao ir para a página 2 (inclusive com a lista rolada); não há linha de totais dentro da tabela.
- CA8 (R6): dado qualquer lista com mais de uma página, quando abre, então existe um só controle de paginação, no rodapé.
- CA9 (R7): dado uma lista com mais de uma ação por linha, quando se olha a linha, então só há o "⋯" (nome acessível "Ações de <nome>") e clicar na linha abre o registro; nenhuma tem botão "Editar", "Lembrete" ou "Registrar" solto.
- CA10 (R8): dado Cobranças, Planos, Unidades e Conferência, quando se olham as colunas de valor e de contagem, então o valor em reais está à direita (cabeçalho e célula) e a contagem (alunos, idade, quantidade) está no centro (cabeçalho e célula).
- CA11 (R9): dado Em atraso sem linha marcada, quando abre, então não há barra de seleção, contador nem botão de envio em lote; marcando uma linha, a barra aparece com "1 selecionada" e o envio; desmarcando, some.
- CA12 (R10): dado qualquer das 13 listas, quando abre sem opção no endereço, então as colunas ligadas são só as essenciais da tela (D2) e "Colunas" liga as demais, sem perder a escolha ao trocar de página.
- CA13 (R11): dado cada lista, quando carrega, está vazia, falha ou o perfil não tem permissão, então aparece o estado certo (carregando, vazio, erro com "Tentar de novo", sem permissão), a 360 px sem rolagem lateral e com o axe limpo nos dois temas.
- CA14 (R11): dado o mapa de rotas, quando `shell.test.ts`, `noInternalAnchors.test.ts` e `routePattern.test.ts` rodam, então passam; o e2e abre uma lista dentro da moldura.
- CA15 (R12): dado o teste visual das 13 telas, quando roda sem `--update-snapshots` depois de regerar, então passa e o PR lista cada referência regerada.

## 4. Plano técnico

- Dados: não muda. API: não muda (as contagens e os totais já vêm em `counts` de cada consulta; `docs/openapi.yaml` e MSW intactos). Segurança: não muda (permissão e isolamento continuam no servidor; nenhum dado novo ao navegador; sem PII nova). Auditoria: não se aplica (só leitura).
- Interface (todos os arquivos abaixo foram vistos no repositório):
  - `frontend/src/components/query/QueryPage.tsx`: a `form` da barra passa a ter a linha única (busca à esquerda, `filters` à direita); nova prop `summary?: (page) => ReactNode` renderizada acima da tabela (substitui `totals` em linha da tabela, que sai de `QueryPage`/`DataTable` na última etapa) e nova prop `chips` (etiquetas) abaixo da barra; `selectable`/`SelectionBar` aceitam seleção controlada pela tela (`selected`, `onSelectionChange`, `bulkActions`) para a Em atraso.
  - `frontend/src/components/query/ListPage.tsx`: props `primaryAction`, `quick` (seção de filtro rápido: chave, opções, contagens) no lugar de `tabs`, `summary`, `columnsMenu`; monta a linha única e as etiquetas; `header` passa a trazer só o título (`PageHeader` sem `actions`).
  - `frontend/src/components/query/FilterMenu.tsx`: `FilterSection` ganha `count` por opção e `quick`; seções colapsáveis (botão com `aria-expanded`, primeira aberta); etiquetas (componente `FilterChips`, a criar em `components/query/FilterChips.tsx`); posicionamento: painel `sm:absolute sm:right-0 sm:top-full`, largura `min(440px, 100vw - menu)` e `max-h` pela altura que sobra, `overflow-y-auto`; se a causa do vazamento sob o menu for o `Popover`, ajuste em `components/ui/popover.tsx` (largura máxima e z-index abaixo do menu lateral).
  - `frontend/src/components/query/DataTable.tsx`: `Column` ganha `align?: "start" | "center" | "end"` (`numeric` continua e vale `end`); aplica no `th` e no `td`; `foot` e `tfoot` saem quando todas as telas migram.
  - `frontend/src/components/query/SelectionBar.tsx` e `ListFooter.tsx`: barra só com `count > 0`; rodapé fica só com a paginação.
  - `frontend/src/components/ui/quick-filters.tsx`: continua para quem não é lista (Início etc.); as listas deixam de usá-lo (conferir `grep` antes de apagar qualquer coisa).
  - As 13 telas: `features/students/StudentsPage.tsx` + `StudentFilters.tsx`; `features/teachers/TeachersPage.tsx` + `TeacherFilters.tsx`; `features/users/AdministratorsPage.tsx`; `features/classes/ClassesPage.tsx` + `ClassFilters.tsx`; `features/charges/ChargesPage.tsx` + `ChargeFilters.tsx` (totais "Total do filtro", "Em aberto", "Pago" acima; o rodapé do celular some, o resumo vira o mesmo bloco); `features/charges/OverduePage.tsx` (seleção só com marcação); `features/payment-proofs/PaymentProofsPage.tsx`; `features/plans/PlansPage.tsx` + `PlanFilters.tsx`; `features/benefits/BenefitsPage.tsx` + `BenefitFilters.tsx`; `features/portal-requests/PortalRequestsPage.tsx`; `features/announcements/AnnouncementsPage.tsx` + `AnnouncementFilters.tsx`; `features/units/UnitsPage.tsx`; `features/age-ranges/AgeRangesTab.tsx`. Em cada uma: ação principal para `primaryAction`, abas viram `quick`, alinhamento das colunas, ações da linha só no "⋯" (conferir `RowMenu` e o menu próprio de cada tela), colunas ligadas por padrão (D2).
  - Texto: `frontend/src/i18n/pt-BR.json` (`query.*`: seções, "Filtros ligados", "Remover filtro {{nome}}", totais "Total do filtro", "Em aberto", "Pago"; as chaves `charges.footer*` mudam de lugar).
  - Vitrine e design: `frontend/src/dev/Vitrine.tsx` (lista com a barra, Filtros aberto com seções e contagens, etiquetas, totais acima, seleção, nos dois temas); `docs/design/README.md` (linhas "Modelo de Lista", "Rodapé da lista" e a regra de totais).
  - Testes: `components/query/ListPage.test.tsx`, `QueryPage.test.tsx`, `DataTable.test.tsx`, `FilterSheet.test.tsx` (ou o que o substituir), novo `FilterMenu.test.tsx` e `FilterChips.test.tsx`, `test/listPageModel.test.ts` (as 13 telas usam as props novas e nenhuma monta a barra ou os totais sozinha); testes de página que dependem de abas ou do rodapé de totais (`StudentsPage`, `ChargesPage`, `OverduePage`, `TeachersPage`, `ClassesPage`, `BenefitsPage`, `PortalRequestsPage`: ajustar só o que quebrar). E2e: `frontend/e2e/listas-modelo.spec.ts` (barra numa linha, Filtros), novos `filtros-lista.spec.ts` (Filtros abre para baixo, à direita, com rolagem própria numa lista com muitas opções), `cobrancas.spec.ts` (totais acima e inteiros), e o spec de Em atraso (`cobrancas.spec.ts` ou novo `em-atraso-selecao.spec.ts`: barra só com linha marcada). Relógio: nenhum teste novo lê a data da máquina.
  - Visual: `frontend/visual/casos.ts` e `telas.visual.ts` (casos das 13 listas, mais `alunos-filtros` com o painel aberto e um caso de Cobranças com totais); referências regeradas só das 13 telas e delas só os casos de lista (`alunos`, `alunos-filtros`, `professores`, `turmas`, `planos`, `beneficios`, `cobrancas`, `cobrancas-erro`, `cobrancas-atrasados`, `cobrancas-conferencia`, `pedidos`, `comunicados`, `comunicados-celular`, `configuracoes-unidades`, `configuracoes-unidade-unica`, `configuracoes-faixas-etarias`, `administradores`, `sem-acesso` se mostrar a lista; os que abrem janela ou gaveta por cima só se a lista de trás aparecer e mudar), listadas no PR.
- Telas que este item pode mudar (exceção 2 do "Escopo das telas", componente base): as 13 listas da gestão, a vitrine e nada além: 1) Alunos, 2) Professores, 3) Administradores, 4) Turmas, 5) Cobranças, 6) Em atraso, 7) Conferência de comprovantes, 8) Planos, 9) Benefícios, 10) Pedidos, 11) Comunicados, 12) Unidades (Configurações), 13) Faixas etárias (Configurações › Organização). Mudança de imagem em qualquer outra tela é defeito do item.
- Reuso: `usePopover`/`Popover`, `SearchBox`, `RowMenu`, `CanvasPagination`, `useQueryParams`, `PageHeader`, `PeriodFilter`; `counts` que as consultas já devolvem; as chaves de filtro e os parâmetros de endereço continuam os mesmos (o endereço de hoje não muda).
- Riscos: (1) mexer em `QueryPage` atinge as listas que não usam `ListPage` (portal, ficha): a prova é `npm test` da verificação e manter as props antigas até a última etapa; (2) muitas referências visuais mudam: conferir imagem de diferença por caso e só regerar as 13 telas; (3) remover o `tfoot` de totais quebra testes de Cobranças que leem a tabela; (4) item `módulo: base`, nenhum outro item anda junto; (5) Popover é usado fora das listas (menu da conta etc.): mudar só por prop ou por classe de `FilterMenu`, não o comportamento geral.

## 5. Tarefas

Etapa 1: o modelo (nenhuma tela migra; props antigas continuam).

- [x] T1: `DataTable` com `align` por coluna (`numeric` = `end`), com teste de cabeçalho e célula — cobre CA10 — prova: `npx vitest run src/components/query/DataTable.test.tsx` (de dentro de `frontend/`)
- [x] T2: `FilterMenu`: seções colapsáveis, contagem por opção, seção de filtro rápido de escolha única, painel posicionado (abaixo, à direita, dentro da área central, rolagem própria), e `FilterChips` (etiquetas que tiram um filtro, "Limpar") — cobre CA3, CA4, CA5, CA6 — prova: `npx vitest run src/components/query/FilterMenu.test.tsx src/components/query/FilterChips.test.tsx`
- [x] T3: `QueryPage` e `ListPage`: linha única da barra com `primaryAction`, `quick`, `summary` acima da tabela, etiquetas, seleção só com linha marcada (`SelectionBar` e seleção controlada); `ListFooter` só com a paginação — cobre CA1, CA2, CA7, CA8, CA11 — prova: `npx vitest run src/components/query/ListPage.test.tsx src/components/query/QueryPage.test.tsx src/test/listPageModel.test.ts`
- [x] T4: textos pt-BR do modelo e vitrine com a lista nova (barra, Filtros aberto, etiquetas, totais, seleção) nos dois temas; `docs/design/README.md` — não cobre critério direto: sustenta CA13 (axe da vitrine) e a regra "peça nova entra na vitrine" — prova: `npx vitest run src/dev src/test/baseComponentClasses.test.ts` e `npm run typecheck`

Etapa 2: as 13 telas (um commit por grupo de telas; cada grupo termina com lint, typecheck e os testes dele verdes).

- [x] T5: Alunos, Professores, Administradores, Turmas: ação principal, abas viram `quick`, alinhamento, "⋯" só, colunas padrão (D2) — cobre CA1, CA3, CA9, CA10, CA12 — prova: `npx vitest related src/features/students/StudentsPage.tsx src/features/teachers/TeachersPage.tsx src/features/users/AdministratorsPage.tsx src/features/classes/ClassesPage.tsx --run`
- [x] T6: Cobranças, Em atraso e Conferência de comprovantes: totais acima ("Total do filtro", "Em aberto", "Pago"), Em atraso com seleção só com linha marcada e "Selecionar todas" no cabeçalho, alinhamento do dinheiro — cobre CA7, CA10, CA11 — prova: `npx vitest related src/features/charges/ChargesPage.tsx src/features/charges/OverduePage.tsx src/features/payment-proofs/PaymentProofsPage.tsx --run`
- [x] T7: Planos, Benefícios, Pedidos, Comunicados, Unidades e Faixas etárias, na mesma regra de T5 — cobre CA1, CA9, CA10, CA12 — prova: `npx vitest related src/features/plans/PlansPage.tsx src/features/benefits/BenefitsPage.tsx src/features/portal-requests/PortalRequestsPage.tsx src/features/announcements/AnnouncementsPage.tsx src/features/units/UnitsPage.tsx src/features/age-ranges/AgeRangesTab.tsx --run`
- [x] T8: retirar de `QueryPage`/`DataTable`/`ListPage` o que ficou sem uso (`tabs`, `totals` em linha, `tfoot`, estilos), depois de `grep` provar que ninguém mais usa — não cobre critério: evita dois jeitos de fazer a mesma coisa (a barra e os totais antigos) — prova: `npm run lint && npm run typecheck` e `npx vitest run src/test/listPageModel.test.ts`

Etapa 3: provas de jornada e visual.

- [x] T9: e2e: Filtros abre para baixo, à direita, dentro da área central e com rolagem própria (lista com muitas opções); Em atraso com barra de seleção só com linha marcada; totais de Cobranças acima e inteiros na página 2; `listas-modelo.spec.ts` ajustado para a barra numa linha; um e2e da lista abrindo dentro da moldura (CA14) — cobre CA1, CA5, CA6, CA7, CA11, CA14 — prova: `npm run e2e -- e2e/listas-modelo.spec.ts e2e/filtros-lista.spec.ts e2e/cobrancas.spec.ts`
- [x] T10: casos visuais das 13 listas (barra, Filtros aberto, totais, seleção) em `casos.ts`/`telas.visual.ts` e referências regeradas só delas, imagem de diferença conferida por caso e lista dos casos regerados no arquivo do item para o PR — cobre CA13, CA15 — prova: `npm run test:visual:docker -- --update-snapshots -g "<casos das 13 telas>" --workers=2` e, em seguida, o mesmo comando sem `--update-snapshots`

## 6. Decisões

- D1: o painel de Filtros fica um `Popover` ancorado ao botão (à direita, para baixo), não uma gaveta lateral. Motivo: é o que a issue pede ("abre para baixo, alinhado à direita do botão") e o `Popover` já tem a folha de tela cheia no celular. Alternativa descartada: gaveta lateral nova.
- D2: "menos colunas opcionais ligadas no padrão" vale por tela e a escolha de quais é do dono da issue de cada tela (11.6). Neste item o padrão do modelo é "só as colunas que a tela marca como essenciais"; a tela passa a lista de colunas padrão e hoje liga só as que já estão sempre visíveis. Motivo: a issue diz que cada lista escolhe as suas na issue da tela. Alternativa descartada: eu escolher colunas de produto em 13 telas.
- D3 (muda o comportamento): onde hoje as abas rápidas mostram uma contagem e filtram a lista, elas passam a viver em Filtros como escolha única, com a mesma chave de endereço (`quick`, `view`, `kind` etc.), então endereços salvos continuam funcionando. Em Cobranças, o link "Abrir conferência" da aba "Em conferência" passa a ser um link da própria opção do filtro, e abaixo de 640 px a linha de pílulas some (vai para Filtros também). Motivo: R3 das regras de tela. Alternativa descartada: manter as pílulas no celular.
- D4: as chaves de abas que são `tabKeys` (não contam como filtro) passam a contar como filtro ligado nas etiquetas, mas não mudam o "vazio sem filtro" (continuam em `tabKeys`). Motivo: o vazio da lista não pode virar "Nenhum resultado" por causa de um atalho. Alternativa descartada: esconder a etiqueta do atalho.
- D5: "Selecionar todas" em Em atraso passa a ser a caixa do cabeçalho da coluna de seleção (marca a página) e a barra de seleção, com "N selecionadas" e o envio, só aparece com seleção. No celular a barra aparece só com seleção também. Motivo: defeito 6. A regra de no máximo 25 lembretes por envio e o texto de excesso continuam.
- D6: os totais da lista vêm do mesmo `counts` da consulta (filtro inteiro, não a página), então não há rota nova nem mudança de contrato. Motivo: defeito 7 era o rodapé da tabela rolando junto com a lista e a paginação; a posição acima da tabela resolve. Alternativa descartada: nova rota de totais.
- D7: nenhuma lista ganha "Colunas" por este item (RNF-57: não aparece o que não funciona); Alunos e as telas que já têm `columnsMenu` o mantêm na linha única.
- Suposição: as 13 telas são as de `grep "<ListPage"` em `frontend/src/features` (Alunos, Professores, Administradores, Turmas, Cobranças, Em atraso, Conferência de comprovantes, Planos, Benefícios, Pedidos, Comunicados, Unidades, Faixas etárias). Se o dono contava outra (ex.: Modalidades ou Agenda), ela não usa `ListPage` hoje e fica de fora; a lista de tela afetada acima é a que vale.
- Suposição: a "linha inteira clicável" e o "⋯" já existem nas 13 telas; o item só confere e corrige onde faltar (um botão solto na linha vira item do "⋯"). Se alguma tela tiver ação sem lugar no "⋯" (ex.: renderização própria), a construção a move sem mudar o que a ação faz.

## Construção

- T1 — arquivos: `components/query/DataTable.tsx`, `DataTable.test.tsx` — prova: `npx vitest run src/components/query/DataTable.test.tsx` → 5 passaram (align no cabeçalho e na célula; `numeric` = `end`)
- T2 — arquivos: `components/query/FilterMenu.tsx`, `FilterMenu.test.tsx`, `FilterChips.tsx`, `FilterChips.test.tsx`, `ui/popover.tsx` — prova: `npx vitest run src/components/query/FilterMenu.test.tsx src/components/query/FilterChips.test.tsx` → 9 passaram; `npx vitest related src/components/ui/popover.tsx ...` → 321 arquivos, 3755 testes passaram
- T3 — arquivos: `components/query/QueryPage.tsx`, `ListPage.tsx`, `ListSummary.tsx`, `FilterChips.tsx` — prova: `npx vitest run src/components src/test` → verde (rodado junto com T5–T7)
- T4 — arquivos: `i18n/pt-BR.json`, `dev/Vitrine.tsx`, `docs/design/README.md` — prova: `npx vitest related src/dev/Vitrine.tsx src/i18n/pt-BR.json --run` → verde; `npm run lint` e `npm run typecheck` sem saída de erro
- T5 — arquivos: `students/StudentsPage.tsx`, `StudentFilters.tsx`, `teachers/*`, `users/AdministratorsPage.tsx`, `classes/*` e os testes das páginas — prova: `npx vitest run src/features/students/StudentsPage.test.tsx src/features/teachers src/features/classes ...` → 32 arquivos, 442 testes passaram
- T6 — arquivos: `charges/ChargesPage.tsx`, `ChargeFilters.tsx`, `OverduePage.tsx`, `OverdueRows.tsx`, `payment-proofs` (só conferido: ação única "Conferir", valor já `numeric`) e os testes — prova: mesma rodada de T5 (src/features/charges) → verde
- T7 — arquivos: `plans/PlansPage.tsx`, `benefits/*`, `portal-requests/PortalRequestsPage.tsx`, `announcements/AnnouncementsPage.tsx`, `units/UnitsPage.tsx`, `age-ranges/AgeRangesTab.tsx` e os testes — prova: mesma rodada → verde
- T8 — arquivos: `DataTable.tsx` (sem `foot`/`tfoot`), `QueryPage.tsx` (sem `tabs`/`totals`/`foot`), `ListFooter.tsx` (comentário), `i18n/pt-BR.json` (chaves `charges.footer*` e `charges.overdue.selectAll` fora) — prova: `grep` por `tabs=`, `totals=`, `foot=` em `src` sem uso restante nas listas; `npm run lint` e `npm run typecheck` limpos
- T9 — arquivos: `e2e/filtros-lista.spec.ts` (novo, 4 testes), `e2e/listas-modelo.spec.ts` (já servia: título, moldura, sem rolagem lateral, Filtros a 360 px), `ui/popover.tsx` (altura do painel até o fim da janela) — prova: `npm run e2e:full -- e2e/listas-modelo.spec.ts e2e/filtros-lista.spec.ts e2e/cobrancas.spec.ts` → 10 passaram (o script `e2e` filtra `@critical`; os specs do item não têm a etiqueta, por isso rodei com `e2e:full` só nesses três arquivos)
- T10 — arquivos: `visual/casos.ts` (caso novo `cobrancas-totais`, com `matricula: true` para a lista ter cobranças), 68 referências em `visual/referencias` — prova: `npm run test:visual:docker -- --update-snapshots -g "<casos>" --workers=2` → 76 passaram; mesmo comando sem `--update-snapshots` → 76 passaram (2,8 min)

### Testes do item

- Unitários: rodada única de `src/components src/features/{students,teachers,classes,charges,benefits,plans,units,users,age-ranges,announcements,portal-requests,payment-proofs} src/test src/dev` (1767 testes; 40 falhas iniciais por causa da migração, todas de teste que olhava a aba, o rodapé ou o botão solto, corrigidas) e depois `vitest related` do popover, do WhatsAppButton, do pt-BR.json e da Vitrine (321 arquivos, 3755 testes) → verdes.
- Helpers novos em `src/test/filters.ts`: `openFilters` agora abre todas as seções (com mais de três só a primeira abre) e `pickQuick` escolhe uma opção do filtro rápido dentro de Filtros.
- `npm run lint` e `npm run typecheck` → limpos no fim. `npx prettier --check src/components/ui/popover.tsx` reclama (arquivo já fora do prettier por fim de linha; não mexi).

### Desvios

- Cobranças mantém os links secundários "Recebimentos", "Prévia da Geração" e "Ver Atrasados" no cabeçalho em tela larga (o título não fica "sozinho"): são navegação, não a ação principal; o teste da issue 652 CA1 os exige ali.
- Pedidos (`PortalRequestsPage`) mantém o `TabBar` de uma aba só, sem ação, por já existir antes; só os tipos viraram `quick`.
- Seções de Filtros que nascem desabilitadas (Nível em Alunos) não abrem junto com as outras; o usuário abre depois de escolher a modalidade. Teste ajustado.
- Em atraso: ação única da linha (sem telefone ou WhatsApp desligado) fica como botão direto "Registrar"/"Renegociar", sem "⋯" (regra do `RowMenu` com uma ação só); com o Lembrete, vira "⋯".
- Nas listas do celular a ação principal fica na barra (sem botão em largura total no pé); testes antigos de `w-full` trocados por "está dentro da barra de busca".
- D2 (colunas padrão): nenhuma tela mudou as colunas padrão; fica para a issue de cada tela.
- Arquivos do trabalho em CRLF/LF: o índice é LF e a árvore CRLF; escrevi com LF e o Git normaliza (avisos "LF will be replaced by CRLF" são esperados).

### Referências visuais

17 casos regerados (68 PNG, 1440 e 390, claro e escuro), imagem conferida por amostra (`cobrancas-totais` 1440 claro, `alunos` 390 claro): administradores, alunos, alunos-filtros, beneficios, cobrancas, cobrancas-atrasados, cobrancas-erro, cobrancas-totais (novo), comunicados, comunicados-celular, configuracoes-faixas-etarias, configuracoes-unidade-unica, configuracoes-unidades, pedidos, planos, professores, turmas. `cobrancas-conferencia` e `sem-acesso` não mudaram.

### Não é do item

- nenhum

### Correção da entrega (CI do PR 946: frontend, e2e e visual vermelhos)

Causa: `produto` (a verificação rodou só os 3 specs do item e os casos visuais das telas do item; o CI rodou o `e2e` @critical inteiro, o `test:cov` e a suíte visual inteira). `CI pegou o que o local não pegou`: specs @critical de outras telas que usam Filtros, esqueleto de lista com `ul role=status`, referências de telas que renderizam as listas por trás (moldura, janelas, vitrine) e a Agenda mudando 2 px.
- `QueryPage`: esqueleto de cartões do celular era `<ul role="status">` (axe `aria-allowed-role`, 360 px em /alunos); virou `<div role="status">` com `<div>` — arquivos: `components/query/QueryPage.tsx`, `QueryPage.test.tsx` — prova: `npx vitest run src/components` → verde; `npm run e2e -- e2e/sair-da-conta.spec.ts` → passou.
- E2E que ainda usavam os filtros do modelo antigo: `alunos.spec.ts` (2 testes), `turmas.spec.ts` (seções de Filtros agora abrem só a primeira com mais de três: novo `e2e/support/filtros.ts`, `openAllSections`) e `pedidos-aprovar.spec.ts` (o tipo do pedido é o filtro rápido dentro de Filtros) — prova: `npm run e2e -- e2e/alunos.spec.ts e2e/turmas.spec.ts e2e/pedidos-aprovar.spec.ts e2e/configuracao-unidade.spec.ts e2e/matricula.spec.ts e2e/sair-da-conta.spec.ts e2e/recuperar-senha.spec.ts` → 40 passaram.
- `ChargesPage.test.tsx` "COLLECTIONS completo vê Nova cobrança; só consulta não vê": o cache da primeira montagem ainda dizia FULL quando as linhas apareciam; a asserção do "não vê" passou a esperar com `waitFor` — prova: `npx vitest run src/features/charges` → verde.
- Agenda (fora da lista de telas do item) mudava 2 px porque o botão Filtros passou de 36 para 40 px: `FilterMenu` ganhou `compact` (36 px), usado só em `AgendaFilters.tsx` — prova: casos visuais `agenda`, `agenda-*`, `aula-*`, `moldura-professor` sem `--update-snapshots` → passaram, sem mudar nenhuma referência da Agenda.
- Referências regeradas: casos que mostram as 13 listas por trás e não tinham sido regerados (moldura-* sobre /alunos, vitrine, notificacoes, janelas e painéis de administradores, benefícios, cobranças, comunicados, faixas etárias, unidades, pedidos e planos): `npm run test:visual:docker -- --update-snapshots -g "<casos>" --workers=2` → 168 passaram, 129 PNG alterados em `frontend/visual/referencias`; amostra conferida (a Agenda foi conferida pela imagem de diferença antes do ajuste: tudo abaixo da barra deslocado 2 px).
- Instável, sem relação com o item: `recuperar-senha.spec.ts` (POST do MSW sob carga, já citado no comentário do próprio teste, #683) passou no local; `configuracao-unidade.spec.ts:132` e `matricula.spec.ts:280` falharam só numa rodada completa carregada e passaram sozinhos.
Testes: `npm run lint` e `npm run typecheck` limpos; `npx vitest run src/components src/features/{agenda,charges,students} src/dev` → 118 arquivos, 1210 testes passaram; `npm run e2e` completo antes dos ajustes dos filtros: 5 falhas, todas tratadas acima e reexecutadas → passaram.

## Verificação

### Rodada 1 — OK — 2026-12-12, estado 575e120f28259f2745651a46319df2bdd11ec7cb

| Critério | Status | Evidência |
|---|---|---|
| CA1, CA2 | PASSOU | e2e `listas-modelo.spec.ts` e `filtros-lista.spec.ts` (busca, Filtros e ação numa linha; 360 px sem rolagem lateral) + visual 1440/390 |
| CA3, CA4 | PASSOU | `FilterMenu.test.tsx`, `FilterChips.test.tsx`, `StudentsPage.test.tsx` (npm test verde) |
| CA5, CA6 | PASSOU | e2e "Cobranças: Filtros abre para baixo, à direita, dentro da área central e com rolagem própria"; `FilterMenu.test.tsx` (aria-expanded) |
| CA7 | PASSOU | e2e "totais acima da tabela, inteiros na página 2"; `ChargesPage.test.tsx` |
| CA8 | PASSOU | testes de `ListPage`/`QueryPage` e `listPageModel.test.ts` |
| CA9 | PASSOU | testes das páginas; desvio aceito: Em atraso com ação única a deixa visível (R7: "com uma só ação, ela fica visível") |
| CA10 | PASSOU | `DataTable.test.tsx` (align em th e td) e testes de Cobranças |
| CA11 | PASSOU | e2e "Em atraso: a barra de seleção só aparece com linha marcada"; `OverduePage.test.tsx` |
| CA12 | PASSOU | D2: padrão de colunas inalterado, como a especificação define; testes existentes de Colunas verdes |
| CA13 | PASSOU | testes de página (quatro estados) e axe da vitrine dentro de `npm test` (321 arquivos, 3756 testes) |
| CA14 | PASSOU | `shell.test.ts`, `noInternalAnchors.test.ts`, `routePattern.test.ts` em `npm test`; e2e `listas-modelo.spec.ts` abre lista na moldura |
| CA15 | PASSOU | visual das telas do item sem `--update-snapshots`: 163 passaram |

Comandos (de `frontend/`): `npm run lint` limpo; `npm run typecheck` limpo; `npm run build` ok; `npm test` 321 arquivos / 3756 testes passaram (475 s); `npm run e2e:full -- e2e/listas-modelo.spec.ts e2e/filtros-lista.spec.ts e2e/cobrancas.spec.ts` 10 passaram; `npm run test:visual:docker -- -g "(alunos|professores|turmas|planos|beneficios|cobrancas|pedidos|comunicados|configuracoes-unid|configuracoes-faixas|administradores|sem-acesso)" --workers=2` 163 passaram (8 min).
Instáveis: nenhum.
Achados:
- sugestão, código, `components/ui/popover.tsx` — `sm:max-w-[calc(100vw-17rem)]` fixa a largura do menu lateral em 17 rem; se a moldura mudar, o valor precisa acompanhar.
- sugestão, especificação — o e2e de Em atraso ficou em `filtros-lista.spec.ts`, não em `cobrancas.spec.ts`: equivalente.

### Rodada 2 — OK — 2026-12-12, estado 24bcb379ac01fb485b02a8da10a6a2e112d0c2e4

Mudança desde a rodada 1 (estado 575e120f): correção do CI do PR 946 (esqueleto `div role=status`, `FilterMenu compact` só na Agenda, helper `openAllSections` e 3 e2e ajustados, espera em `ChargesPage.test`, 129 referências regeradas). CA1 a CA15 mantidos da rodada 1 e reconferidos pela regressão abaixo; os defeitos que o CI pegou estão corrigidos.

Comandos (de `frontend/`): `npm run lint` limpo; `npm run typecheck` limpo; `npm run build` ok; `npm test` 321 arquivos / 3756 testes passaram (464 s); `npm run e2e:full -- e2e/listas-modelo.spec.ts e2e/filtros-lista.spec.ts e2e/cobrancas.spec.ts e2e/alunos.spec.ts e2e/turmas.spec.ts e2e/pedidos-aprovar.spec.ts e2e/sair-da-conta.spec.ts` 47 passaram; `npm run test:visual:docker -- -g "(alunos|professores|turmas|planos|beneficios|cobrancas|pedidos|comunicados|configuracoes-unid|configuracoes-faixas|administradores|sem-acesso|agenda|moldura|vitrine|notificacoes)" --workers=2` 283 passaram (10,5 min), sem `--update-snapshots`, Agenda inclusa.
Instáveis: nenhum.
Achados: nenhum obrigatório. Sugestão (mantida): largura do painel em `popover.tsx` presa aos 17 rem do menu lateral.

### Rodada 3 — OK — 2026-12-12, estado 6326927be6f9608bcfc49e3fa220a23860d88d19

Mudança desde a rodada 2 (estado 24bcb379): só dois testes novos (`ChargesPage.test.tsx` "R3: a etiqueta do filtro rápido tira só ele"; `OverduePage.test.tsx` "R9: no cartão do celular a caixa marca e desmarca...") e este arquivo; nenhum código de produto mudou. CA1 a CA15 mantidos da rodada 2 (e2e e visual não rodaram de novo: nada que eles exercitam mudou). Base `origin/dev` ainda em `84cd2464`.

Comandos (de `frontend/`): `npm run lint` limpo; `npm run typecheck` limpo; `npm run build` ok; `npm test` 321 arquivos / 3758 testes passaram (433 s); `npx vitest run src/features/charges --coverage --coverage.include='src/features/charges/**'` linhas 100% (640/640), que era a falha do CI (`test:cov`).
Instáveis: nenhum.
Achados: nenhum obrigatório. Sugestão (mantida): largura do painel em `popover.tsx` presa aos 17 rem do menu lateral.

## Entrega

- O que muda: as 13 listas usam o mesmo modelo (`DataTable` com alinhamento numérico, `QueryPage`/`ListPage` com barra numa linha, `FilterMenu` com chips e painel que abre para baixo, totais acima da tabela e ação única visível quando é a só ação da linha).
- Verificação: rodada 2 `OK` no estado `24bcb379ac01fb485b02a8da10a6a2e112d0c2e4` (a rodada 1 foi o `575e120f`, antes da correção do CI do PR 946); desde então só este arquivo mudou. Lint, typecheck, build, `npm test` (3756 testes), e2e de 7 specs (47 passaram) e visual de 283 casos sem `--update-snapshots`, com a Agenda incluída.
- Correção do CI do PR 946 (commit desta entrega): a causa e as provas estão em "Construção > Correção da entrega".
- Decisões: as do arquivo do item (seção "Decisões" e "Desvios"), entre elas o desvio de Em atraso (ação única visível) e os links secundários de Cobranças.
- Limitações: colunas padrão (D2) não mudaram; a largura do painel de Filtros em `popover.tsx` acompanha a largura do menu lateral e precisa ser revista se a moldura mudar.
- Base `origin/dev` está em `84cd2464`, sem avanço desde a construção: sem merge, regressão local não repetida (vale a da verificação).

### Correção da entrega (CI do PR 946, 2ª volta: `frontend` / `test:cov`)

Causa: `produto`. `CI pegou o que o local não pegou: cobertura de src/features/charges/** em 99,21% (exige 100%)`; o `test:cov` fica só para o CI. Linhas sem teste após a migração: `toggle` do cartão de Em atraso no celular (`OverduePage.tsx` 50-53) e `onClear` do filtro rápido de Cobranças (`ChargeFilters.tsx` 35, a etiqueta que tira o filtro).
- Teste "R9: no cartão do celular a caixa marca e desmarca a linha e a barra acompanha" — arquivos: `features/charges/OverduePage.test.tsx`.
- Teste "R3: a etiqueta do filtro rápido tira só ele" — arquivos: `features/charges/ChargesPage.test.tsx`.
- Prova: `npx vitest run src/features/charges --coverage --coverage.include='src/features/charges/**'` → 150 passaram, linhas de `charges` 100%; `npm run lint` e `npm run typecheck` limpos.
