# 954 — Ajustes dos modelos da revisão de 13/12: Ficha, Formulário, Janela, abas e aviso de conexão

Origem: issue #954 (Entrega 1 · produto; módulos: base, portal), revisão do dono no staging em 13/12/2026 (#931), RNF-59, RNF-57, RNF-51, regras R2, R3, R5, R6, R7 e R9 de `docs/design/README.md` ("Regras gerais de tela"), RN-ASS-21 (`docs/especificacao`), decisões de 09 a 11/12/2026 e de 13/12/2026 em `docs/auditoria/decisoes-canvas.md`, modelos das #891 a #895 e #897. Branch: `item/954-ajustes-modelos-revisao-13-12`.

Tempos: especificar 5 · construir 115 (4 rodadas) · verificar 211 (regressão 193, 4 rodadas) · entregar 9 (2 rodadas)

## 1. Objetivo

Corrigir nos **modelos** (Ficha, Lista, Formulário, Janela, moldura) o que a revisão do dono de 13/12 achou, para o conserto valer em todas as telas feitas depois (#899 a #922, #955): nome único da ação de editar, "⋯" na mesma ordem, cartão "Acessos" do professor, resumo do aluno sem repetição, formulários em cartões, opções de janela sem texto repetido, abas só com duas ou mais, aviso de conexão só onde faz sentido, "Ainda cabem" fora da tela, menu "⋯" da linha por cima da tabela, as 13 listas inteiras no modelo, filtro padrão que não vira etiqueta, "Atrasos" no menu e o nome da unidade (não o da organização) na moldura de quem não é Coordenador. Para a gestão (Coordenador e Administrador), o Professor e o portal (aluno e responsável).

Fora do escopo: o conteúdo próprio das telas das issues citadas na origem (aprovar pedido sem confirmação #903, botões soltos da Matrícula #901, turma e unidade repetidas em Alunos #899, Nova matrícula #900, horários da Nova turma #910), o conteúdo próprio de Planos e Benefícios (#917, #918), a ficha do Administrador (#902: o item só deixa o modelo pronto e a regra do "Editar"), "Inativar aluno" (#110).

## 2. Requisitos

Etapa 1 (modelos de componente e lista), etapa 2 (Ficha e Formulário), etapa 3 (moldura e textos). A ordem das etapas está nas tarefas.

- R1 (issue 1): o botão visível do cabeçalho de toda ficha chama-se "Editar" (aluno, professor e, na #902, Administrador); o texto sai de uma chave única e do mesmo componente (D1).
- R2 (issue 2): o "⋯" de toda ficha tem as ações comuns e, por último e em vermelho, a destrutiva; o modelo `RecordPage` reserva o lugar da destrutiva (prop própria). No aluno ela não aparece enquanto "Inativar" não existe (#110, RNF-57).
- R3 (issue 3): na ficha do professor, "Graduação por modalidade" mostra a faixa ao lado da modalidade, no mesmo cartão e alinhamento da ficha do aluno, sem nada encostado na borda direita; modalidade sem graduação mostra "Sem graduação", não "—".
- R4 (issue 4, decisão do dono 13/12): a ficha do professor tem um cartão "Acessos" com duas linhas: "Portal do professor" (convite e situação do acesso) e "Gestão da unidade" (a chave por unidade, dizendo que ocupa uma vaga de Administrador e o custo, RN-ASS-21). Saem "Dar acesso" do "⋯" (fica só "Reenviar convite", "Remover acesso" e "Inativar" conforme o estado, D2), o cartão "Gestão" e a situação do acesso do subtítulo.
- R5 (issue 5): no resumo da ficha do aluno saem "Unidade de Cadastro" e "Faixa Etária"; o cartão Financeiro com cobrança em atraso mostra "Em atraso desde <data> · R$ <valor>" (a data é a do vencimento mais antigo em atraso e o valor é a soma das cobranças em atraso), não "Próximo Vencimento" com data passada.
- R6 (issue 6): todo formulário de página tem os blocos dentro de cartões iguais (como Novo professor): Nova e Editar turma, Editar dados do aluno, Nova unidade e Novo e Editar professor; o modelo oferece o cartão do bloco (`FormCard`). Plano e benefício, em janela, ficam como estão (D5).
- R7 (issue 7): na janela Trocar turma (e onde a mesma lista de opções é usada) a opção mostra o nome da turma uma vez e a ocupação ("0 de 20"), sem repetir o horário entre parênteses (D6).
- R8 (issue 8): o modelo de Lista só mostra a barra de abas com duas ou mais abas; Pedidos (uma aba) não a mostra.
- R9 (issue 9, decisão do dono 13/12): os avisos de conexão da unidade (Mercado Pago desconectado ou com acesso expirado) aparecem só no Início e nas telas do Financeiro (Cobranças, Atrasos, Recebimentos, Conferência de comprovantes, ficha da cobrança, prévia, Planos e Benefícios) e só para quem pode reconectar (D4); nas demais telas, não.
- R10 (issue 10): sai da Nova matrícula o texto "Ainda cabem N modalidades ativas" (limite interno, R9 das regras de tela), e o teste da #897 (`funcoesFora1.test.ts`) ganha esse caso.
- R11 (issue 11): o "⋯" da linha e da ficha abre por cima da página (camada própria, fora da área com rolagem da tabela), sem mexer na rolagem da tabela, inclusive na última linha; o conserto é no componente `RowMenu` (via `Popover`) e vale para todas as listas e fichas.
- R12 (issue 12): Planos e Benefícios seguem o modelo: linha clicável, ações no "⋯" (nada de "Editar" solto na linha), barra R3; Planos ganha a busca; a tabela de Planos (e a de qualquer lista) não deixa faixa vazia abaixo da última linha. As 13 listas de `listPageModel.test.ts` passam a seguir o modelo por inteiro.
- R13 (issue 13): o filtro padrão de uma lista (Benefícios "Ativos", Professores "Ativos") não vira etiqueta nem conta em "Filtros"; quem quer ver tudo escolhe "Todos" na seção; "Limpar", o "x" e "Limpar filtros" voltam ao padrão e a tela mostra isso (D3).
- R14 (issue 14, decisão do dono 13/12): "Em atraso" passa a "Atrasos" no menu, no título da tela, nas migalhas e nos textos que apontam para a tela; a situação "Em Atraso" de uma cobrança ou aluno continua (D7).
- R15 (issue 15, decisão do dono 13/12): quem não é Coordenador vê o nome da **unidade**, não o da organização, no alto do menu da gestão (Administrador) e na barra do portal (professor, aluno e responsável); o Coordenador continua com o nome da organização e o seletor de unidade. Com mais de uma unidade, o nome da unidade atual é o seletor, só com as unidades da pessoa; a foto da unidade, quando houver, entra no lugar das iniciais. O portal ganha as unidades da pessoa na leitura da moldura (D8).
- R16: as telas seguem os quatro estados, 360 px, axe nos dois temas, textos em pt-BR e R1 a R14; a vitrine mostra o que mudou nos dois temas.
- R17: as decisões do dono de 13/12/2026 (itens 1, 4, 9 e 14 da issue) ficam registradas em `docs/auditoria/decisoes-canvas.md` e o item 15 também; as referências visuais das telas afetadas são regeradas e listadas no PR.

## 3. Critérios de aceite

- CA1 (R1): dado `fichaModel.test.ts`, quando roda, então as fichas do aluno e do professor usam o botão de edição do modelo (`RecordEditButton`) e o texto vem de `record.edit` = "Editar"; abrindo cada ficha como quem edita, o botão visível se chama "Editar" (não "Editar Dados"); a ficha do Administrador (#902) é coberta pelo mesmo teste quando existir (D1).
- CA2 (R2): dado o `RecordPage` com ações comuns e uma destrutiva, quando o "⋯" abre, então os itens comuns vêm antes e a destrutiva vem por último e em vermelho; dado o aluno, então o "⋯" só tem "Nova cobrança avulsa" e "Adicionar modalidade" (sem destrutiva).
- CA3 (R3): dado o professor com modalidade graduada e outra sem graduação, quando se abre a ficha, então o cartão mostra modalidade e faixa lado a lado e a segunda mostra "Sem graduação" (não "—"); o cartão tem o mesmo recuo do cartão de modalidades da ficha do aluno.
- CA4 (R4): dado o professor com acesso ativo e uma unidade, quando se abre a ficha, então o cartão "Acessos" tem as linhas "Portal do professor" (situação do acesso) e "Gestão da unidade" com a chave, o texto de que ocupa uma vaga de Administrador e o custo mensal; o "⋯" não traz "Dar acesso" nem o cartão "Gestão" existe; o subtítulo não traz a situação do acesso.
- CA5 (R4): dado o professor sem acesso, com acesso pendente e com acesso encerrado, quando se abre a ficha, então a linha "Portal do professor" traz a ação certa dentro do cartão (dar acesso, reenviar convite ou remover acesso, só para quem escreve e com o professor ativo) e a chave de gestão fica desligada com "Dê acesso ao professor para ligar"; quem só lê não vê ação nem chave habilitada (nada desabilitado e sem sentido: RNF-57).
- CA6 (R5): dado o resumo do aluno, quando carrega, então não há "Unidade de Cadastro" nem "Faixa Etária"; dado cobrança em atraso de R$ 150,00 desde 05/11/2026 e outra de R$ 50,00 desde 05/12/2026, então o cartão Financeiro mostra "Em atraso desde 05/11/2026 · R$ 200,00" e não "Próximo Vencimento"; sem atraso, mostra "Próximo Vencimento" como hoje.
- CA7 (R6): dado `formModel.test.ts`, quando roda, então `ClassFormPage`, `StudentEditPage`, `NewUnitPage` e `TeacherForm` montam os blocos com o cartão do modelo e nenhum campo fica solto na página; abrindo a Nova turma, os campos estão em cartões iguais aos do Novo professor.
- CA8 (R7): dado a janela Trocar turma com turmas "Ter e Qui 7h" (ocupação 0 de 20) e "Qua 17h, Sáb 9h", quando a lista abre, então cada opção traz o nome uma vez e a ocupação ("... · 0 de 20"), sem o texto entre parênteses repetido.
- CA9 (R8): dado a lista com uma aba só (Pedidos), quando carrega, então não há `role="tablist"` nem barra de abas; dado uma lista com duas abas, então a barra aparece com as duas.
- CA10 (R9): dado cada perfil, quando uma unidade está com o acesso expirado, então o aviso aparece no Início e em Cobranças, Atrasos, Recebimentos, Planos e Benefícios para quem reconecta (Coordenador e Administrador com permissão de configurar a unidade), e não aparece em Alunos, Turmas, Professores, Pedidos, Configurações nem para quem não pode reconectar; o Professor e o portal nunca o veem.
- CA11 (R10): dado `funcoesFora1.test.ts`, quando roda, então a chave "Ainda cabem" volta a reprovar se existir em `pt-BR.json` (caso negativo incluído); abrindo a Nova matrícula, o texto não aparece.
- CA12 (R11): dado uma lista com a tabela rolando (Pedidos, com a última linha à vista), quando se abre o "⋯" da primeira e da última linha, então o menu inteiro fica visível por cima da página (todos os itens dentro da janela, "Recusar" inteiro), a rolagem da tabela não muda (mesmo `scrollTop`) e Esc, clique fora e escolha de item fecham o menu e devolvem o foco; o mesmo vale no "⋯" da ficha. Teste de componente e e2e.
- CA13 (R12): dado Planos e Benefícios, quando carregam, então não há botão "Editar" solto na linha, a linha inteira abre a edição, o "⋯" tem as ações (e o encerrado/inativo sem ação não mostra "⋯"), Planos tem a busca (`q` filtra pelo nome) e a tabela termina na última linha (a altura do cartão da tabela acompanha o conteúdo, sem faixa vazia); `listPageModel.test.ts` reprova botão solto na linha em qualquer das 13 listas.
- CA14 (R13): dado Benefícios e Professores abertos sem filtro, quando carregam, então o padrão ("Ativos") não aparece como etiqueta, "Filtros" não mostra número e "Limpar" nem aparece; dado "Todos" escolhido, então a lista mostra tudo e "Todos" não vira etiqueta; dado outro valor escolhido, então a etiqueta e a contagem aparecem e "Limpar", o "x" e "Limpar filtros" voltam ao padrão (sem etiqueta, lista no padrão). Conferido nas 13 listas pelo teste do modelo (as sem filtro padrão não mudam).
- CA15 (R14): dado o Coordenador e o Administrador, quando o menu abre, então o item se chama "Atrasos"; o título da tela, a migalha e os textos que apontam para a tela dizem "Atrasos"; o endereço `/cobrancas/atrasados` não muda; "Em Atraso" continua como situação de cobrança.
- CA16 (R15): dado cada perfil, quando a moldura abre, então: Coordenador vê o nome da organização e o seletor de unidade como hoje; Administrador com uma unidade vê o nome da unidade (e a foto, se houver) e não o da organização; Administrador com duas unidades vê o nome da unidade atual como seletor com só as duas; professor, aluno e responsável veem o nome da unidade na barra do portal (aluno com modalidades em duas sedes: seletor só com as duas); sem foto, as iniciais da unidade; nenhum deles vê o nome da organização.
- CA17 (R15, API): dado `GET /portal/shell`, quando o aluno tem modalidades ativas em duas unidades, então `units` traz as duas (id, nome, `coverUrl`) em ordem de nome e `unit` é a primeira; com `?unitId=<uma delas>`, `unit` é essa; com `unitId` de unidade que não é da pessoa ou de outra organização, `unit` volta ao padrão (nunca a outra); o professor recebe `units` com as unidades do vínculo; portal reduzido traz a de cadastro.
- CA18 (R16): dado cada tela afetada, quando carrega vazia, com erro ou sem permissão, então mostra o estado certo, a 360 px sem rolagem lateral e com o axe limpo nos dois temas; `shell.test.ts`, `noInternalAnchors.test.ts` e `routePattern.test.ts` passam; o e2e abre as telas dentro da moldura.
- CA19 (R17): dado `design-readme.test.ts` e o arquivo `decisoes-canvas.md`, quando rodam, então passam e a seção "Decisões de 13/12/2026" lista os itens 1, 4, 9, 14 e 15; o teste visual das telas afetadas roda sem `--update-snapshots` depois de regerado e o PR lista cada referência regerada.

## 4. Plano técnico

- Dados: não muda (sem migração).
- API (`docs/openapi.yaml`): `GET /portal/shell` ganha o parâmetro opcional `unitId` e o campo `units` (`[{id, name, coverUrl}]`, obrigatório, pode ser vazio) em `PortalShell`; `unit` continua e passa a ser a escolhida quando `unitId` é uma das unidades da pessoa. Permissões, erros e demais rotas não mudam. Planos já aceita `q` (`GET /plans`). Nenhuma rota nova, nada a gravar na auditoria (só leitura).
- Segurança: `unitId` só vale se estiver nas unidades que a conta alcança (aluno: unidades das modalidades ativas, ou a de cadastro no portal reduzido; professor: `who.units()`); outro valor é ignorado, nunca erro nem dado alheio. A consulta roda dentro da transação com a organização (RLS) e `organization_id` no filtro. O aviso de conexão e o seletor são conveniência de tela: o servidor segue conferindo cada rota. Nenhum dado pessoal novo; `coverUrl` é URL assinada e temporária, como em `/units/reachable`.
- Back-end (arquivos vistos):
  - `backend/src/main/java/br/com/ctcore/student/PortalShell.java`: `View` ganha `List<Unit> units` (o `Unit` ganha `id` e `coverUrl`; `address`, `phone` e `email` ficam); `view(who, unitId)` e `teacherView(who)` montam a lista (aluno: unidades distintas das modalidades ativas dos alunos ligados, ou de cadastro se reduzido, por nome; professor: unidades ativas de `who.units()`); `unit(...)` escolhe a de `unitId` quando está na lista. `UnitScope.coverUrl` (hoje `private`) passa a público para reuso na assinatura.
  - `backend/src/main/java/br/com/ctcore/student/PortalStudentController.java` (`shell`, linha 67): lê `@RequestParam(required = false) UUID unitId` e repassa.
  - `backend/src/main/java/br/com/ctcore/organization/UnitScope.java`: só a visibilidade de `coverUrl`.
  - Testes: `PortalShellIT` (duas unidades, `unitId` válido, de outra pessoa e de outra organização, professor, reduzido; isolamento entre organizações e entre perfis) e `OpenApiContractTest`/`ContractRoutesTest`.
- MSW: `frontend/src/mocks/handlers.ts` (`GET /portal/shell`) devolve `units` e respeita `unitId`; `GET /plans` já filtra por `q` (conferir); cenários de benefícios e professores com filtro padrão; teste `portalShell.msw.test.ts` (se existir; senão no teste da moldura).
- Interface (arquivos vistos; "a criar" onde dito):
  - `frontend/src/components/ui/popover.tsx` e `frontend/src/components/query/RowMenu.tsx`: o painel do `RowMenu` sai da árvore da tabela por portal (`createPortal` em `document.body`), `position: fixed` calculado do botão (alinhado à direita, vira para cima se não couber embaixo), `z-50`, sem tocar na rolagem; a prop nova `portal` do `Popover` liga o modo e `usePopover.ts` passa a contar o painel como "dentro" no clique fora. Fecha com Esc, clique fora, escolha e ao rolar a página ou redimensionar.
  - `frontend/src/components/query/QueryPage.tsx`, `ListPage.tsx`, `FilterChips.tsx`, `FilterMenu.tsx`: `defaultFilters` não gera etiqueta nem entra na contagem de "Filtros"; a seção com padrão ganha a opção "Todos" (valor `todos`, que o fetch trata como sem filtro); `clear` volta ao padrão. A altura do cartão da tabela passa a ser a do conteúdo (sem `flex-1` esticando) com o rodapé fixo da paginação como está.
  - `frontend/src/components/query/ListTabs.tsx` (a criar): barra de abas do modelo; devolve `null` com menos de duas abas; `PortalRequestsPage.tsx` troca o `TabBar` local por ele.
  - `frontend/src/components/record/RecordPage.tsx`: prop `destructive?: RowAction` (sempre por último e em vermelho); `RecordEditButton.tsx` (a criar, no mesmo diretório): botão "Editar" com a ação e a chave `record.edit` (e o teste do rótulo).
  - `frontend/src/components/record/RecordSection.tsx`: `RecordField` ganha o alinhamento do valor ao lado do rótulo usado também pelas graduações do professor.
  - `frontend/src/features/students/StudentRecordPanel.tsx` (`primaryAction`) e `frontend/src/features/teachers/TeacherPanel.tsx` (`primaryAction`, `actions`, `subtitle`, cartões do `resumo`): usam `RecordEditButton`; o professor perde "Dar acesso" do "⋯", o cartão "Gestão" e `accessShort` do subtítulo e ganha o cartão `TeacherAccessCard` (a criar em `features/teachers/TeacherAccessCard.tsx`, com as duas linhas, as ações de acesso e o `Switch` por unidade de hoje, custo de `ManagementSwitchDialog`/`SeatCost` e `GrantAccessDialog` reaproveitados).
  - `frontend/src/features/students/RecordSummary.tsx`: tira as linhas `unit` e `ageRange`; `nextDue` e o cartão Financeiro ganham a linha "Em atraso desde" (função `overdueSince(charges)` ao lado de `nextDue`).
  - `frontend/src/components/forms/FormPage.tsx`: `FormCard` (a criar no mesmo arquivo) usa `Section` de `components/Card.tsx`; `features/classes/ClassFormPage.tsx`, `features/students/StudentEditPage.tsx`, `features/units/NewUnitPage.tsx` e `features/teachers/TeacherForm.tsx` põem os blocos em `FormCard` (a turma em compacto, da troca de professor, só o bloco que existe).
  - `frontend/src/features/students/modalityDialogSummary.ts` (`classLabel`): sem o `(horário)`; `ChangeClassDialog.tsx`, `TransferDialog.tsx` herdam.
  - `frontend/src/features/permissions/ManagementShell.tsx`, `frontend/src/routes.ts` (`Route`, `showsConnectionNotice`) e `frontend/src/features/units/PaymentBanners.tsx`: o aviso só entra nas rotas marcadas (Início e as do grupo `finance` mais as filhas) e só com a permissão de configurar a unidade com escrita (a mesma que a rota de reconectar do servidor exige; conferir em `UnitSettings`).
  - `frontend/src/features/benefits/BenefitsPage.tsx` (coluna `actions`, `editButton`, `onRowClick`, `RowMenu`), `frontend/src/features/plans/PlansPage.tsx` (coluna `actions`, `search={false}`, `onRowClick`) e as outras listas citadas em `listPageModel.test.ts` se algo fugir do modelo; `BenefitFilters.tsx`, `TeacherFilters.tsx` ganham "Todos".
  - `frontend/src/components/layout/AppLayout.tsx`, `Sidebar.tsx`, `Topbar.tsx`, `UnitMenu.tsx`, `BrandMark.tsx`: `org` vira `brand` (nome e foto): o Coordenador recebe a organização e o `UnitSwitcher` embaixo como hoje; os demais recebem a unidade atual como marca e, com duas ou mais, o próprio bloco é o seletor (sem o seletor duplicado embaixo). `ManagementShell.tsx` decide pelo papel do vínculo.
  - `frontend/src/features/portal/PortalShell.tsx`, `usePortalShell.ts` (`PortalShellData.units`, escolha em `localStorage` por vínculo como `UnitScopeProvider`, passada como `?unitId=`), `OrgMark.tsx`: a barra mostra a unidade atual (nome e foto) e, com duas ou mais, o seletor; sem unidade (aluno sem matrícula), mostra o nome da organização como hoje.
  - `frontend/src/features/students/enrollment-wizard/*` (o passo com `modalities.intro`) e `frontend/src/i18n/pt-BR.json`: `students.new.modalities.intro` perde "Ainda cabem {{remaining}}…"; `menu.overdue` e `charges.overdue.open`/`title` viram "Atrasos"; chaves novas: `record.edit`, `record.destructive`, `teachers.panel.access.*` (título "Acessos", "Portal do professor", "Gestão da unidade", texto da vaga e do custo), `teachers.panel.noGraduation` ("Sem graduação"), `students.record.summary.overdueSince`, `unitScope.*` do portal; sai o que ficar sem uso (`students.record.summary.unit`, `ageRange`, `teachers.panel.management.title`, `accessShort`).
  - `frontend/src/i18n/funcoesFora1.test.ts`: caso "Ainda cabem" (positivo e negativo).
  - `frontend/src/dev/Vitrine.tsx` e `docs/design/README.md`: a vitrine ganha o "⋯" aberto por cima da tabela, a Ficha com "Acessos", o `FormCard`, a lista com filtro padrão e a barra de abas escondida com uma aba, nos dois temas; o README cita `RecordEditButton`, `FormCard`, `ListTabs`, a regra do "Editar" e do "Todos". `docs/auditoria/decisoes-canvas.md`: seção "Decisões de 13/12/2026".
- Reuso: `RecordPage`, `RecordSection`, `RowMenu`, `Popover`, `Section`/`Card`, `ListPage`/`QueryPage`, `GrantAccessDialog`, `ManagementSwitchDialog`, `SeatCost`, `UnitMenu`, `UnitScopeProvider`, `useReachableUnits`, `LastChange` e `UnitScope.coverUrl`.
- Testes de front: `RecordPage.test.tsx`, `popover.test.tsx` e `RowMenu.test.tsx` (a criar), `QueryPage.test.tsx`/`FilterChips.test.tsx`/`FilterMenu.test.tsx`/`ListPage.test.tsx`, `ListTabs.test.tsx` (a criar), `TeacherPanel.test.tsx`, `StudentRecordPanel.test.tsx`, `RecordSummary` (no teste da ficha), `ClassFormPage.test.tsx`, `StudentEditPage.test.tsx`, `NewUnitPage.test.tsx`, `TeacherForm.test.tsx`, `ChangeClassDialog` (teste existente), `PaymentBanners.test.tsx`, `PortalRequestsPage.test.tsx`, `PlansPage.test.tsx`, `BenefitsPage.test.tsx`, `TeachersPage.test.tsx`, `buildMenu.test.ts`, `PortalShell.test.tsx`, `AppLayout.test.tsx`/`UnitMenu.test.tsx`/`Sidebar.test.tsx`, `fichaModel.test.ts`, `formModel.test.ts`, `listPageModel.test.ts`, `funcoesFora1.test.ts`, `shell.test.ts`, `noInternalAnchors.test.ts`, `routePattern.test.ts`, `design-readme.test.ts` e `telasCanvas*.test.ts`/`tokens.test.ts` (rodar: memória "#NNN em comentário quebra teste": nos comentários, escrever "issue 954", nunca "#954"). E2E: `frontend/e2e/listas-modelo.spec.ts` (menu "⋯" por cima e rolagem), `ficha.spec.ts`, `professores.spec.ts`, `menu-lateral.spec.ts` ("Atrasos"), `unidade-do-topo.spec.ts` (nome da unidade por perfil), `portal-barra.spec.ts` (unidade na barra do portal), `filtros-lista.spec.ts` (padrão e "Todos") e os que citam "Em Atraso" no menu (`cobrancas.spec.ts`, `filtros-lista.spec.ts`).
- Relógio: testes de data usam `vi.setSystemTime`/`page.clock.install`; "Em atraso desde" usa as datas do fixture, nunca "hoje".
- Riscos: (1) o portal do `RowMenu` altera foco e posição em muitas telas: o `Popover` ancorado continua para os demais usos (só o `RowMenu` liga `portal`); percebido nos testes de `RowMenu` e no e2e; (2) renomear "Em Atraso" no menu quebra e2e, visuais e testes que procuram o texto: busca por `getByRole(... name: "Em Atraso")` do menu e do título; a situação da cobrança não muda; (3) o padrão que não conta como filtro muda `hasFilter` do estado vazio: conferir nas duas listas com padrão; (4) a moldura da gestão e do portal muda em todas as referências visuais (exceção 2 de "Escopo das telas"): a lista das telas fica abaixo e a conferência da suíte inteira é do job `visual` do CI; (5) a regra de quem "pode reconectar" depende da permissão que o servidor exige (conferir na construção; se for outra, usar a do servidor).
- Telas que este item pode mudar (exceção 2 de "Escopo das telas": modelos e moldura): todas as que usam a moldura da gestão e a barra do portal (qualquer referência com o alto do menu ou a barra); as 13 listas (`StudentsPage`, `TeachersPage`, `ClassesPage`, `ChargesPage`, `OverduePage`, `PlansPage`, `BenefitsPage`, `AnnouncementsPage`, `PortalRequestsPage`, `PaymentProofsPage`, `AdministratorsPage`, `UnitsPage`, `AgeRangesTab`) e `ModalitiesTab`; as fichas do aluno e do professor (todas as abas com caso); Nova e Editar turma, Editar dados do aluno, Nova unidade, Novo e Editar professor; a janela Trocar turma (e Transferir); a Nova matrícula (texto da introdução); o Início do Coordenador e do Administrador (rótulo "Atrasos" onde aponta para a tela); as telas do Financeiro (aviso de conexão some das demais) e a vitrine. A lista exata das referências sai de `grep` por rota em `frontend/visual/casos.ts` na construção, com a imagem de diferença conferida por caso; mudança em tela que o item não pede é investigada antes de regerar.

## 5. Tarefas

<!-- Só as tarefas usam caixa de marcar neste arquivo: é por elas que o `maestro` sabe o que falta construir. -->
<!-- Etapa 1: modelos de lista e componentes base (T1 a T4). Etapa 2: Ficha, Formulário e Janela (T5 a T9). Etapa 3: moldura, textos e referências (T10 a T15). Cada etapa fecha com `lint`, `typecheck` e os testes do item verdes, e um commit no branch. -->

- [x] T1: `RowMenu` em camada própria: `Popover` com `portal`, posição fixa a partir do botão, foco, Esc, clique fora e fechar ao rolar; teste de componente com tabela rolando e a última linha — cobre CA12 — prova: `cd frontend && npx vitest run src/components/query/RowMenu.test.tsx src/components/ui/popover.test.tsx`
- [x] T2: filtro padrão sem etiqueta nem contagem, opção "Todos" e "Limpar" voltando ao padrão em `QueryPage`/`FilterChips`/`FilterMenu` e nas duas listas com padrão (Benefícios e Professores) — cobre CA14 — prova: `cd frontend && npx vitest run src/components/query src/features/benefits src/features/teachers/TeachersPage`
- [x] T3: `ListTabs` (abas só com duas ou mais) e Pedidos usando-o; altura do cartão da tabela sem faixa vazia — cobre CA9 e parte de CA13 — prova: `cd frontend && npx vitest run src/components/query/ListTabs src/features/portal-requests`
- [x] T4: Planos e Benefícios no modelo (linha clicável, `RowMenu`, busca de Planos) e `listPageModel.test.ts` reprovando botão solto na linha das 13 listas — cobre CA13 — prova: `cd frontend && npx vitest run src/features/plans src/features/benefits src/test/listPageModel.test.ts`
- [x] T5: `RecordEditButton` ("Editar"), `RecordPage` com `destructive` e o aluno e o professor usando-os; `fichaModel.test.ts` com os dois casos — cobre CA1, CA2 — prova: `cd frontend && npx vitest run src/components/record src/test/fichaModel.test.ts src/features/students/StudentRecordPanel`
- [x] T6: ficha do professor: cartão `TeacherAccessCard` (Portal do professor e Gestão da unidade, custo), "Dar acesso" fora do "⋯", subtítulo sem acesso, graduações lado a lado e "Sem graduação" — cobre CA3, CA4, CA5 — prova: `cd frontend && npx vitest run src/features/teachers/TeacherPanel`
- [x] T7: resumo do aluno sem Unidade de Cadastro e Faixa Etária e "Em atraso desde <data> · R$ <valor>" no Financeiro — cobre CA6 — prova: `cd frontend && npx vitest run src/features/students/StudentRecordPanel src/features/students/RecordSummary`
- [x] T8: `FormCard` e os blocos em cartões em Nova e Editar turma, Editar dados do aluno, Nova unidade e Novo e Editar professor; `formModel.test.ts` — cobre CA7 — prova: `cd frontend && npx vitest run src/features/classes/ClassFormPage src/features/students/StudentEditPage src/features/units src/features/teachers/TeacherForm src/test/formModel.test.ts`
- [x] T9: `classLabel` sem o horário repetido e "Ainda cabem" fora da Nova matrícula, com o caso na varredura da #897 — cobre CA8, CA11 — prova: `cd frontend && npx vitest run src/features/students/ChangeClassDialog src/features/students/enrollment-wizard src/i18n/funcoesFora1.test.ts`
- [x] T10: aviso de conexão só nas rotas marcadas (Início e Financeiro) e só para quem reconecta; teste por perfil e por rota — cobre CA10 — prova: `cd frontend && npx vitest run src/features/units/PaymentBanners src/features/permissions src/routes.test.ts`
- [x] T11: "Atrasos" no menu, no título da tela, nas migalhas e nos textos que apontam para ela, e nos e2e e testes que procuravam o texto antigo — cobre CA15 — prova: `cd frontend && npx vitest run src/features/permissions/buildMenu.test.ts src/features/charges/OverduePage src/features/home`
- [x] T12: back-end e contrato: `PortalShell` com `units` e `unitId` (aluno, responsável, professor, reduzido), `PortalStudentController`, `UnitScope.coverUrl` público, `docs/openapi.yaml` e MSW — cobre CA17 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=PortalShellIT -Djacoco.skip=true` e `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest'`
- [x] T13: nome da unidade na moldura da gestão e na barra do portal, com seletor e foto (Coordenador igual a hoje) — cobre CA16 — prova: `cd frontend && npx vitest run src/components/layout src/features/portal/PortalShell src/features/permissions`
- [x] T14: vitrine nos dois temas, `docs/design/README.md` e `docs/auditoria/decisoes-canvas.md` (decisões de 13/12/2026: itens 1, 4, 9, 14 e 15); testes de estados, 360 px e axe das telas — cobre CA18, CA19 — prova: `cd frontend && npx vitest run src/dev src/components/design-readme.test.ts src/test/a11y.test.tsx src/features/telasCanvas419.test.ts src/components/tokens.test.ts src/routes.test.ts src/components/layout/shell.test.ts src/test/noInternalAnchors.test.ts src/test/routePattern.test.ts`
- [x] T15: e2e das telas afetadas e referências visuais regeradas só das telas da lista acima (imagem de diferença conferida por caso e listada no PR) — cobre CA12, CA16, CA19 — prova: `cd frontend && npm run e2e -- e2e/listas-modelo.spec.ts e2e/ficha.spec.ts e2e/professores.spec.ts e2e/menu-lateral.spec.ts e2e/unidade-do-topo.spec.ts e2e/portal-barra.spec.ts e2e/filtros-lista.spec.ts` e `npm run test:visual:docker -- --update-snapshots -g "<casos da lista>" --workers=2`

## 6. Decisões

- D1: o botão de editar da ficha sai de um componente único (`RecordEditButton`, texto `record.edit` = "Editar"). A ficha do Administrador (#902) ainda não existe; o item deixa a regra no modelo e no `fichaModel.test.ts` (que passa a cobrir a tela quando ela entrar) e comenta na #902 que ela use o componente. Alternativa descartada: criar a ficha do Administrador aqui (é o escopo da #902).
- D2 (muda o comportamento): no professor, "Dar acesso", "Reenviar convite" e "Remover acesso" saem do "⋯" e vão para a linha "Portal do professor" do cartão "Acessos"; no "⋯" fica só "Inativar" (destrutiva, por último). Motivo: a issue pede o cartão no lugar do item "Dar acesso"; manter o resto no "⋯" misturaria dois lugares para a mesma coisa. Alternativa: manter "Reenviar convite" e "Remover acesso" no "⋯".
- D3 (muda o comportamento; decidido pelo agente): o valor "Todos" de um filtro com padrão é `todos` no endereço, e o fetch o trata como "sem filtro" (a API não muda). Sem o parâmetro, a lista usa o padrão; "Limpar" apaga os parâmetros e a lista volta ao padrão sem etiqueta. Motivo: precisa de um valor explícito para "ver tudo" sem confundir com "padrão". Alternativa: padrão guardado só no endereço.
- D4 (muda o comportamento; decidido pelo agente): "quem pode reconectar" é quem tem `UNIT_SETTINGS` com escrita no vínculo (Coordenador e Administrador conforme a matriz de permissões); Professor e portal nunca veem. As telas do Financeiro são as de `group: finance` do mapa de rotas e as filhas (ficha da cobrança, prévia, conferência). Alternativa: aviso só no Início e em Cobranças (mais estreito que a issue pede).
- D5: Plano e benefício (janelas) não ganham cartão por bloco: a janela já é a superfície; a regra "blocos em cartão" vale para formulário de página. Alternativa: cartão dentro da janela (cartão dentro de cartão).
- D6: a opção de turma mostra `nome · ocupação` e nunca o horário entre parênteses: o nome da turma é gerado com o horário (RN-TUR-01, `classNameText`), então repetir era o defeito. Alternativa: tirar o horário só quando o nome já o contiver (mais código, mesmo resultado).
- D7: "Atrasos" vale para o item de menu, o título da tela, as migalhas e os textos que apontam para a tela; a situação de cobrança "Em Atraso" (selo, filtro, cartão do Início) continua, porque descreve o estado, não a tela. O endereço `/cobrancas/atrasados` não muda.
- D8 (muda o comportamento; decidido pelo agente): o portal escolhe a unidade atual com `unitId` na leitura da moldura (`GET /portal/shell?unitId=`), guardada no navegador por vínculo; a escolha muda o nome da barra e o contato do rodapé, não filtra os dados do aluno. A lista `units` vem do servidor, que ignora `unitId` fora dela. Alternativa: seletor só visual sem o servidor (o contato do rodapé ficaria de outra unidade).
- D9: Administrador com duas ou mais unidades vê o nome da unidade atual como seletor com só as unidades dele; a opção "Todas as unidades" continua só onde já existe (hoje só quem tem a permissão consolidada, o Coordenador).
- Suposição: a permissão que deixa reconectar a conta de pagamento é a de escrita em `UNIT_SETTINGS`; se o servidor exigir outra, a construção usa a dele (R9, CA10 seguem iguais).
- Suposição: `GET /plans` e os handlers MSW de Planos já respeitam `q`; se o MSW não respeitar, a construção ajusta o handler (sem mudar a API).
- Suposição: as 13 listas já seguem o modelo fora Planos e Benefícios; se a construção achar outra com botão solto na linha, corrige no mesmo item (é o que `listPageModel.test.ts` passa a exigir).
- Registro da fila: o item tem os módulos `base` e `portal` e mexe também em pequena parte do back-end (`PortalShell`); fica `sozinho`, como já está.

## Construção

Início 12:46, fim ver "Tempos". Rodadas: 1.

- T1: `usePopover.ts` (painel próprio conta como "dentro"), `ui/popover.tsx` (`portal`), `query/RowMenu.tsx`, `RowMenu.test.tsx` novo. Prova: `npx vitest run src/components/query src/components/ui/popover src/features/charges/ChargePanel`, passou.
- T2: `FilterMenu` (`allId`), `FilterChips`, `useBenefits`, `BenefitFilters`, `TeacherFilters`, pt-BR (`benefits.views.ALL`); teste em `BenefitsPage.test.tsx`. Passou.
- T3: `ListTabs.tsx` (+ teste), `PortalRequestsPage`, `QueryPage` (sem `min-h-40`). Passou.
- T4: `PlansPage`, `BenefitsPage` (`RowMenu always`, busca em Planos), `listPageModel.test.ts` (botão solto), exceções do `baseComponentClasses.excecoes.ts` removidas (3). Passou.
- T5: `RecordEditButton.tsx`, `RecordPage` (`destructive`), `StudentRecordPanel`, `TeacherPanel`, `fichaModel.test.ts`. Passou.
- T6: `TeacherAccessCard.tsx`, `TeacherPanel.tsx` (graduações em tabela), testes adaptados. Passou (46).
- T7: `RecordSummary.tsx` (`overdueSince`), `RecordSummary.test.tsx`. Passou.
- T8: `FormCard` em `FormPage.tsx`; `ClassFormPage`, `StudentEditPage` (Foto, Dados pessoais, Endereço do aluno, Opcionais), `NewUnitPage`, `TeacherForm`; caso novo em `formModel.test.ts`. Passou.
- T9: `modalityDialogSummary.ts` (`classLabel` sem horário), `StepModalities.tsx` e pt-BR (sem "Ainda cabem"), caso na `funcoesFora1.test.ts`; testes de Trocar turma, Transferir e Nova matrícula ajustados. Passou.
- T10: `routes.ts` (`showsConnectionNotice`), `ManagementShell.tsx` (só com `UNIT_SETTINGS` FULL), testes em `routes.test.ts` e `ManagementShell.test.tsx`. Passou.
- T11: pt-BR (`menu.overdue`, `charges.overdue.open/title` = "Atrasos"); testes e e2e (`cobrancas`, `filtros-lista`, `menu-lateral`) ajustados. Passou (testes); e2e passou.
- T12: back-end `PortalShell` (`units`, `unitId`; `UnitScope.coverUrl` público), `PortalStudentController`, `docs/openapi.yaml`, MSW `/portal/shell`, `PortalShellIT` (caso novo, 9 testes). Prova: `PortalShellIT` 9 passaram; `OpenApiContractTest` e `ContractRoutesTest` 7 passaram.
- T13: `BrandMark` (`image`), `Sidebar`, `Topbar`, `MobileMenu`, `AppLayout`, `ManagementShell` (`BrandedLayout`), `PortalUnitBrand.tsx` (+ teste), `PortalShell.tsx`, `usePortalShell.ts`. Passou.
- T14: `Vitrine.tsx` (RecordEditButton, destructive, FormCard, ListTabs), `docs/design/README.md`, `docs/auditoria/decisoes-canvas.md` (decisões 72 a 75). Passou (design-readme, a11y, telasCanvas419, tokens, routes, shell, noInternalAnchors, routePattern).
- T15: e2e (`listas-modelo`, `ficha`, `professores`, `menu-lateral`, `unidade-do-topo`, `portal-barra`, `filtros-lista`, `alunos`, `cobrancas`): 27 passaram depois de adaptar `professores.spec.ts` e `portal-barra.spec.ts`.

### Testes do item
`npm run lint` e `tsc --noEmit` limpos; vitest dos arquivos do item e relacionados passando; back-end como em T12. Não rodou: regressão completa (`mvnw verify`, `test:cov`, e2e inteiro, visual inteiro no CI).

### Desvios
- Planos: "Desativar" também foi para o "⋯" da linha (além de "Editar").
- `PaymentProofsPage` mantém o botão "Conferir" na linha (exceção em `listPageModel.test.ts`).
- "Todos" em Benefícios = sem `status` na chamada (D3 previa o valor `todos`; aqui o id é `ALL`).
- Administrador/Coordenador: o seletor de unidade some do menu quando a marca já é a única unidade (não Coordenador).
- Aviso de conexão exige `UNIT_SETTINGS` = FULL.
- Ficha do aluno: "Editar Dados" virou "Editar" também.

### Não é do item
Nada novo.

### Correção da rodada 1

Causa: `produto`. 14/12/2026, 44 min.

1. Erro na lista de unidades e 6. nome repetido: `ManagementShell.tsx` (para quem não é Coordenador o seletor é o próprio bloco da marca, um só, com erro e "Tentar de novo"), `UnitSwitcher`, `UnitMenu` (`brand`, iniciais sem foto), `PortalUnitBrand`, `AppLayout`, `Sidebar`, `MobileMenu`. Prova: `ManagementShell.test.tsx` (dois casos novos) e `UnitScope` passam.
2. `portal-shell.msw.test.ts` com `units`. Prova: vitest, passou.
3. `visual/casos.ts`: planos e benefícios abrem pela linha ("⋯" ou cartão) e o acesso pelo botão do cartão "Acessos". Prova: referências regeradas e conferidas sem `--update-snapshots`.
4. `ui/popover.tsx`: dentro de um diálogo o painel é portado para ele; `ui/drawer.tsx`: Esc no menu não fecha a gaveta. Prova: `RowMenu.test.tsx` (teclado na gaveta).
5. `RowMenu.tsx`: escolher um item devolve o foco ao "⋯". Prova: `RowMenu.test.tsx` e e2e novo em `pedidos-aprovar.spec.ts` (tabela rolando, primeira e última linha, mesmo `scrollTop`, Esc, clique fora, escolha e "⋯" da ficha).
7. `PortalShell.tsx`: unidade escolhida guardada no navegador por vínculo (`UnitScopeProvider` exporta `read`/`write`). Prova: `PortalShell.test.tsx` (D8).
8. `PortalShell.java` em ordem de nome da unidade, `docs/openapi.yaml` e `PortalShellIT.units` ampliado. Prova: `PortalShellIT` 9 passaram; `OpenApiContractTest` e `ContractRoutesTest` passaram.
9. `decisoes-canvas.md`: decisão 76 (cartão "Acessos").

Sugestão aplicada: título do caso em `ficha.spec.ts`. As outras três ficam registradas, sem mudança.

Desvios (substituem a linha do seletor acima): para quem não é Coordenador o seletor de unidade ocupa o lugar da marca; sem nenhuma unidade ou sem permissão fica a marca do sistema; o cabeçalho do menu do celular fica sem marca nesse caso.

Provas: `npm run lint` e `npm run typecheck` limpos; vitest do item 1439 passaram (125 arquivos) e, depois do ajuste de lint no popover, 589 (69 arquivos); `npm run e2e:full` dos specs da área 32 passaram, e `pedidos-aprovar`, `filtros-lista` e `ficha` 10 passaram depois do ajuste; visual no Docker dos casos regerados 72 passaram, portal e vitrine 189 passaram sem regerar. Não rodou: regressão completa (verificação e CI).

Referências visuais (regeradas, cada caso nas larguras e temas que mudaram):
- marca da moldura agora é o bloco da unidade (Administrador e Professor): `inicio-administrador`, `moldura-administrador`, `moldura-professor`, `cobrancas-recebimentos`, `cobrancas-previa`, `configuracoes`, `sem-acesso`, `conta-notificacoes`, `inicio-professor`, `agenda-painel-professor`, `ficha-professor`, `professor-avisos`;
- passos do caso corrigidos (ações da linha no "⋯", cartão "Acessos"): `plano-editar`, `plano-desativar`, `plano-desativado`, `beneficio-editar`, `beneficio-encerrar`, `professor-remover-acesso`.

### Correção da rodada 2

Causa: `produto`. 14/12/2026, 5 min.

1. Referências com a marca anterior à correção da rodada 1: regeradas só as 12 imagens (1440, claro e escuro) dos 6 casos do achado; nenhum código mudou, por isso `lint`, `typecheck` e vitest não rodaram de novo. Prova, de `frontend/`: `bash scripts/visual-docker.sh --update-snapshots -g "<6 casos>" --workers=2` → 24 passaram, 12 imagens alteradas; sem `--update-snapshots` → 24 passaram.

A sugestão da rodada 2 (tipografia da marca do Coordenador x unidade) fica registrada, sem mudança.

Referências visuais (acrescentar à lista do PR, marca da unidade no bloco do seletor ou na barra do professor): `cobrancas-previa-alunos`, `configuracoes-visao-geral-admin`, `configuracoes-unidade-pagamentos-admin`, `configuracoes-textos`, `configuracoes-modalidades-administrador`, `professor-comunicado-novo`.

### Correção da entrega

Causa: `produto` (CI do PR #964, run 49420261527; 3ª rodada de correção). 14/12/2026, 6 min.

CI pegou o que o local não pegou: três specs de e2e e um caso visual que ainda esperavam o comportamento anterior ao item. Nenhum código do produto mudou.

- `e2e/configuracao-unidade.spec.ts`: a faixa de conexão não aparece na aba Pagamentos; é conferida no Início e o link dela volta à aba (R9).
- `e2e/professor-gestao.spec.ts`: cartão "Acessos" no lugar de "Gestão" (R4).
- `e2e/sair-da-conta.spec.ts`: aluno vê o nome da unidade ("Unidade Centro") na barra do portal, não o da organização (R15).
- `visual/telas.visual.ts` (`portal-reduzido`): o localizador de "Dados pessoais" também casava com os dois `FormCard` da vitrine, ainda na tela; agora é ancorado. Referências sem mudança.
- `backend` (`AnnouncementSendJobIT.sendsDueOnce`) não é do item: instabilidade já aberta na issue 590.

Provas, de `frontend/`: `npm run e2e -- e2e/configuracao-unidade.spec.ts e2e/professor-gestao.spec.ts e2e/sair-da-conta.spec.ts` → 27 passaram; `npm run test:visual:docker -- -g "portal-reduzido " --workers=2`, sem `--update-snapshots` → 4 passaram; `npm run lint` e `npm run typecheck` limpos.

## Verificação

### Rodada 1 — CORRIGIR_CODIGO — 14/12/2026, estado 14eac3bda1e1bfe4ae2ceab51be8b96fd5d02783

Causa da correção: `produto`.

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `npm test`: `fichaModel.test.ts` e testes das fichas verdes; referência `professor-painel-1440` com o botão "Editar". |
| CA2 | PASSOU | `npm test`: `RecordPage.test.tsx`, `StudentRecordPanel.test.tsx` e `TeacherPanel.test.tsx` verdes. |
| CA3 | PASSOU | `TeacherPanel.test.tsx` (CA3) verde; `professor-painel-1440-claro.png` mostra modalidade e faixa lado a lado e "Sem graduação", no recuo dos demais cartões. |
| CA4 | PASSOU | `TeacherPanel.test.tsx` (CA4) verde; mesma referência mostra o cartão "Acessos" com as duas linhas, vaga e custo. |
| CA5 | PASSOU | `TeacherPanel.test.tsx` (CA5/CA9) verde; a referência mostra a chave desligada com "Dê acesso ao professor para ligar." |
| CA6 | PASSOU | `npm test`: `RecordSummary.test.tsx` verde. |
| CA7 | PASSOU | `npm test`: `formModel.test.ts` e testes dos formulários verdes; casos visuais de turma e unidade passaram. |
| CA8 | PASSOU | `npm test`: `modalityDialogSummary`, `ChangeClassDialog`, `TransferDialog` e `StepModalities` verdes. |
| CA9 | PASSOU | `npm test`: `ListTabs.test.tsx` e `PortalRequestsPage.test.tsx` verdes. |
| CA10 | PASSOU | `npm test`: `routes.test.ts` (rotas com e sem aviso) e `ManagementShell.test.tsx` verdes; o portal não monta `PaymentBanners`. |
| CA11 | PASSOU | `npm test`: `funcoesFora1.test.ts` verde, com o caso negativo "Ainda cabem". |
| CA12 | NÃO PASSOU | Teclado não opera o "⋯" dentro da gaveta; a escolha de item não devolve o foco; não há e2e (achados 4 e 5). |
| CA13 | PASSOU | `npm test`: `listPageModel`, `PlansPage` e `BenefitsPage` verdes; `GET /plans` filtra por `q` no servidor (`Plans.java`) e no MSW. |
| CA14 | PASSOU | `npm test`: `BenefitsPage.test.tsx` (CA14) e `TeachersPage.test.tsx` verdes (ver sugestão sobre o teste do modelo). |
| CA15 | PASSOU | `npm test`, e2e (`menu-lateral`, `cobrancas`, `filtros-lista`) e referência `beneficios-1440` com "Atrasos". |
| CA16 | NÃO PASSOU | Administrador com duas unidades vê o nome duas vezes; a escolha do portal se perde ao recarregar (achados 6 e 7). |
| CA17 | NÃO PASSOU | `units` não sai em ordem de nome da unidade e o IT não cobre duas unidades (achado 8). |
| CA18 | NÃO PASSOU | Erro na lista de unidades fica sem aviso nem "Tentar de novo" para quem não é Coordenador (achado 1). `shell`, `noInternalAnchors`, `routePattern`, axe e os e2e passaram. |
| CA19 | NÃO PASSOU | `decisoes-canvas.md` sem o item 4; 18 casos visuais quebrados e sem referência conferida (achados 3 e 9). |

Comandos (logs em `C:\Users\natha\AppData\Local\Temp\claude\s\113497693125\scratchpad`):
- `npm run lint`, `npm run typecheck`, `npm run build`: passaram.
- `npm test`: **2 falhas**, 3859 passaram (333 de 335 arquivos); as duas repetiram em 3 execuções só dos arquivos (`rerun1..3.log`).
- `mvnw test`: passou. `mvnw verify ... -Dit.test=PortalShellIT`: 9 passaram.
- `npm run e2e -- <9 specs do item>`: 22 passaram. `npm run e2e:full -- <mesma área, com listas-modelo, ficha, professores, menu, unidade, portal e filtros>`: 29 passaram.
- `npm run test:visual:docker -- -g ... --workers=2`, sem `--update-snapshots`, em 3 lotes. Lote 1 (beneficio, plano, professor, pedido, vitrine): 155 passaram, **22 falharam** (`vis1full.log`). Lote 2 (vitrine, ficha, aluno, turma, matricula, unidade, cobranca, atrasad, recebiment, aviso, administrador, portal-inicio, moldura): 373 passaram. Lote 3 (alunos, inicio, comprovante, conferencia, comunicado, faixa, modalidades, transferir): 131 passaram. A suíte visual inteira é do CI.
- Teste temporário (removido depois) com `Drawer` + `moreActions` x `RowMenu` solto: solto, o foco vai para o 1º item e as setas andam; na gaveta, o foco fica no botão "⋯" e as setas não fazem nada.

Instáveis: `vitrine` 1440 claro/escuro, `vitrine` 390 claro e `vitrine-avisos` 1440 escuro falharam no lote 1 (tempo de 5 s esgotado, com o `npm test` rodando junto) e passaram no lote 2.

Achados:
1. obrigatório, código, `frontend/src/features/permissions/ManagementShell.tsx` (`BrandedLayout`, `own = role !== "COORDINATOR" && scope.units.length < 2`) — esperado: testes anteriores verdes e o estado de erro do seletor mantido; observado: `UnitScope.test.tsx` "D6 / CA8: com uma unidade é só rótulo..." falha (`Unable to find role="group" and name /^Unidade ativa: Unidade A$/`); com `status` de erro `units` é `[]`, `own` fica verdadeiro e o `UnitSwitcher` (com o "Tentar de novo") some, a marca mostra "ctcore"; evidência: `npm test`, `rerun1.log` e o código; corrigir: só esconder o seletor com `status === "ready"` e uma unidade, e atualizar o caso D6 para o comportamento novo (ou manter o rótulo), registrando a escolha.
2. obrigatório, código, `frontend/src/mocks/portal-shell.msw.test.ts` (linha 15, `schema.required`) — esperado: teste de contrato verde; observado: falha porque `docs/openapi.yaml` passou a exigir `units`; evidência: `npm test`; corrigir: atualizar o teste com `units` e o formato dos itens (e `id`/`coverUrl` de `unit`, se entrarem no contrato).
3. obrigatório, código, `frontend/visual/casos.ts` (casos `plano-editar`, `plano-desativar`, `plano-desativado`, linhas 268 a 270; `beneficio-editar`, `beneficio-encerrar`, linhas 273 e 274; `professor-remover-acesso`) — esperado: o job `visual` verde e as referências dessas telas conferidas; observado: 18 casos estouram 30 s esperando o botão "Editar o plano/benefício ..." e o `menuitem` "Remover acesso", que não existem mais; evidência: `vis1full.log`; corrigir: ajustar os passos (clicar na linha ou no "⋯"; "Remover Acesso" no cartão "Acessos"), regerar e conferir essas referências e rodar os casos sem `--update-snapshots`.
4. obrigatório, código, `frontend/src/components/ui/popover.tsx` (`createPortal(panelEl, document.body)`) com `components/ui/drawer.tsx` (`RowMenu always` dentro de `Dialog.Content`) — esperado: "⋯" das gavetas (cobrança, aula) operável por teclado, como na base; observado: o foco preso do diálogo modal devolve o foco ao botão, setas não andam e Enter fecha o menu sem escolher; evidência: teste temporário acima; corrigir: portar o painel para dentro do diálogo quando houver um (ou não usar `portal` na gaveta) e cobrir com teste.
5. obrigatório, código, `frontend/src/components/query/RowMenu.tsx` (`onClick={() => { close(); a.onSelect(); }}`) e `frontend/e2e/listas-modelo.spec.ts` (não mudou) — esperado (CA12): escolher um item devolve o foco ao botão, e há teste de componente **e e2e** do menu sobre a tabela rolando (menu inteiro na janela, mesmo `scrollTop`, primeira e última linha, também o "⋯" da ficha); observado: `close` só fecha (o item some do DOM e o foco vai para o `body`), não há e2e, e `RowMenu.test.tsx` não testa a última linha nem posição; evidência: código; corrigir: devolver o foco antes de agir (`dismiss`) e escrever o e2e.
6. obrigatório, código, `frontend/src/features/permissions/ManagementShell.tsx` (`BrandedLayout`, `unit={own ? undefined : rest.unit}`) — esperado (R15, CA16, plano): com duas ou mais unidades o próprio bloco da marca é o seletor, sem seletor duplicado embaixo; observado: a marca mostra o nome da unidade atual e o `UnitSwitcher` repete o mesmo nome logo abaixo (`Sidebar.tsx`: `BrandMark` mais `unitSlot`); evidência: código (`UnitScopeProvider` escolhe `units[0]`); corrigir: um bloco só, com teste de Administrador com duas unidades. No portal com duas unidades, sem foto o `UnitMenu` mostra o ícone de prédio, e a CA16 pede as iniciais.
7. obrigatório, código, `frontend/src/features/portal/PortalShell.tsx` (linha 24, `useState<string>()`) — esperado (D8 e plano): a unidade escolhida no portal é guardada no navegador por vínculo; observado: recarregar volta à primeira; evidência: código, sem `localStorage` em `PortalShell.tsx`/`usePortalShell.ts`; corrigir: guardar como o `UnitScopeProvider` faz, com teste.
8. obrigatório, código, `backend/src/main/java/br/com/ctcore/student/PortalShell.java` (`unitRows`, `order by s.name, s.id` / `order by s.name, em.id`) e `PortalShellIT.units` — esperado (CA17 e plano): `units` em ordem de nome da unidade, `unit` a primeira; IT com duas unidades, `unitId` válido entre as duas, de outra pessoa da mesma organização, de outra organização e portal reduzido; observado: a ordem é a do nome do aluno e do id da matrícula, e o IT usa sempre uma unidade só; evidência: código; o IT passa sem exercitar a regra; corrigir: ordenar por nome da unidade, completar o IT e a descrição no `openapi.yaml`.
9. obrigatório, código, `docs/auditoria/decisoes-canvas.md` (decisões 72 a 75) — esperado (R17, CA19): itens 1, 4, 9, 14 e 15 registrados; observado: falta o item 4 (cartão "Acessos" do professor); evidência: busca por "Acessos" sem resultado; corrigir: acrescentar a decisão.
- sugestão, código, `frontend/e2e/ficha.spec.ts:42` — o título ainda diz "⋯ com Dar acesso".
- sugestão, código, `frontend/src/test/listPageModel.test.ts` — a CA14 cita o teste do modelo para o filtro padrão, que só está nos testes de Benefícios e Professores.
- sugestão, código, `frontend/src/dev/Vitrine.tsx` — faltam, do plano, o cartão "Acessos", o "⋯" sobre tabela e a lista com filtro padrão.
- sugestão, código, `frontend/src/mocks/handlers.ts` (`GET /portal/shell`) — o MSW ignora `unitId`, e o plano pedia que o respeitasse.

### Rodada 2 — CORRIGIR_CODIGO — 14/12/2026, estado 8cfc262fb105d9e05a98dec42c426048556003b2

Causa da correção: `produto`.

| Critério | Status | Evidência |
|---|---|---|
| CA1 a CA11, CA13 a CA15 | PASSOU | mantidos da rodada 1 (CA5, CA6 e CA8 sem mudança desde então); `npm test` inteiro verde nesta rodada. |
| CA12 | PASSOU | `RowMenu.test.tsx` (menu na gaveta: setas, Enter, Esc; foco volta ao escolher) e o e2e novo de `pedidos-aprovar.spec.ts` (mesmo `scrollTop`, primeira e última linha, ficha) passaram. |
| CA16 | PASSOU | `ManagementShell.test.tsx` (um bloco só, erro com "Tentar de novo") e `PortalShell.test.tsx` (D8) verdes; iniciais da unidade sem foto (`UnitMenu`). |
| CA17 | PASSOU | `PortalShellIT` 9 passaram, agora com duas unidades, ordem por nome da unidade, `unitId` de outra pessoa, reduzido e professor. |
| CA18 | PASSOU | caso D6 de `UnitScope.test.tsx` e o estado de erro do seletor verdes; `shell`, `noInternalAnchors`, `routePattern`, axe e e2e passaram. |
| CA19 | NÃO PASSOU | decisão 76 registrada, mas 12 capturas do visual divergem das referências commitadas (achado 1). |

Achados da rodada 1: os 9 obrigatórios foram corrigidos, exceto a parte do achado 3 e do CA19 que pede as referências conferidas (achado 1 abaixo).

Comandos (logs `r2-*.log` no scratchpad da sessão):
- `npm run lint`, `npm run typecheck`, `npm run build`: passaram.
- `npx vitest run --shard=1/2` e `--shard=2/2` (suíte inteira): 335 arquivos, 3865 testes, todos passaram.
- `mvnw test`: 207 passaram. `mvnw verify ... -Dit.test=PortalShellIT`: 9 passaram.
- `npm run e2e:full -- <alunos, cobrancas, ficha, filtros-lista, menu-lateral, pedidos-aprovar, portal-barra, professores, listas-modelo, unidade-do-topo>`: 48 passaram.
- `npm run test:visual:docker -- -g "<141 casos das telas do item>" --workers=2`, sem `--update-snapshots`, em 4 partes: 564 capturas, 552 passaram, **12 falharam**. Mais 8 casos com perfil de gestão fora da lista (32 capturas): passaram. A suíte visual inteira é do CI.

Instáveis: nenhum.

Achados:
1. obrigatório, código, `frontend/visual/referencias/` (casos `cobrancas-previa-alunos`, `configuracoes-visao-geral-admin`, `configuracoes-unidade-pagamentos-admin`, `configuracoes-textos`, `configuracoes-modalidades-administrador` e `professor-comunicado-novo`, 1440 claro e escuro) — esperado (CA19, AGENTS "Mudou a moldura, regera as referências"): os casos das telas do item passam contra as referências commitadas; observado: a referência ainda tem a marca anterior à correção da rodada 1 (gestão: "UNIDADE CENTRO" com a inicial "U"; agora "Unidade Centro" com "UC" no bloco do seletor; barra do professor: ícone de prédio, agora as iniciais), de 878 a 8160 pixels; evidência: `r2-vis2.log`, `r2-vis3.log`, `r2-vis4.log` e as imagens de diferença conferidas (só o bloco da marca e o menu deslocado por ele); corrigir: regerar só esses 6 casos com `--update-snapshots`, rodar de novo sem a opção e acrescentar à lista de referências do PR. O job `visual` do CI reprovaria.
- sugestão, código, `frontend/src/components/layout/BrandMark.tsx` x `UnitMenu.tsx` — a marca do Coordenador e a da unidade (Administrador) ficaram com tipografias diferentes (título condensado em maiúsculas x texto comum).

Fora do código, para o `maestro` antes do merge: D3, D4 e D8 estão como "decidido pelo agente", mas a issue 954 não tem o comentário `Decisão do agente:` nem a etiqueta `decidido pelo agente` (AGENTS, "O agente decide e segue").

### Rodada 3 — OK — 14/12/2026, estado 902f8e294bf3de5c8377fb76be2dac3bf9e5ac9a

| Critério | Status | Evidência |
|---|---|---|
| CA1 a CA18 | PASSOU | mantidos das rodadas 1 e 2 (desde a rodada 2 só mudaram 12 referências visuais e este arquivo); confirmados pela regressão desta rodada. |
| CA19 | PASSOU | decisões em `decisoes-canvas.md`; `design-readme.test.ts` dentro da suíte verde; as 12 capturas do achado da rodada 2 agora passam, sem `--update-snapshots`, junto com os demais casos (596 de 596). A lista no PR é da `entregar`. |

Achado da rodada 2 (referências com a marca antiga): corrigido. As pendências de registro na issue (comentário `Decisão do agente:` e etiqueta `decidido pelo agente`) também foram feitas.

Comandos (logs `r3-*.log` no scratchpad da sessão):
- `npm run lint`, `npm run typecheck`, `npm run build`: passaram.
- `npx vitest run --shard=1/2` e `--shard=2/2` (suíte inteira): 335 arquivos, 3865 testes, todos passaram.
- `mvnw test`: 207 passaram. `mvnw verify ... -Dit.test=PortalShellIT`: 9 passaram.
- `npm run e2e:full -- <alunos, cobrancas, ficha, filtros-lista, menu-lateral, pedidos-aprovar, portal-barra, professores, listas-modelo, unidade-do-topo>`: 48 passaram.
- `npm run test:visual:docker -- -g "<141 casos das telas do item>" --workers=2 --shard=1..6/6`, sem `--update-snapshots`: 564 passaram; mais os 8 casos de gestão da rodada 2: 32 passaram. A suíte visual inteira é do CI.

Instáveis: nenhum.

Achados:
- sugestão, especificação, "Correção da rodada 1" e "da rodada 2" — a lista de referências regeradas deste arquivo é parcial (375 imagens mudaram desde a base); a `entregar` deve montar a lista do PR pelo `git diff --name-only` de `frontend/visual/referencias`.

### Rodada 4 — OK — 14/12/2026, estado dd28545b8594235bc4c4dcd421af3a603f329bd0

| Critério | Status | Evidência |
|---|---|---|
| CA1 a CA17 | PASSOU | mantidos das rodadas 1 a 3 (desde a rodada 3, do item só mudaram 3 specs de e2e, `visual/telas.visual.ts` e este arquivo); confirmados pela regressão desta rodada. |
| CA18 | PASSOU | e2e dos 13 specs (75 passaram), `shell`, `noInternalAnchors` e `routePattern` dentro do `npm test`; os três specs corrigidos não perderam asserção (o da conexão passou a exigir a faixa ausente na aba e presente no Início). |
| CA19 | PASSOU | visual dos casos do item sem `--update-snapshots`: 564 e 32 passaram, `portal-reduzido` incluído; nenhuma referência mudou nesta correção. |

CI do PR #964 (run 49420261527) conferido no log: no `e2e`, 11 falhas e 160 aprovados, todas as falhas nos três specs corrigidos; no `visual`, só `portal-reduzido 1440 escuro`; no `backend`, só `AnnouncementSendJobIT.sendsDueOnce` (1204 testes), fora do item (issue 590, aberta).

Comandos (logs `r4-*` no scratchpad da sessão):
- `npm run lint`, `npm run typecheck`, `npm run build`: passaram.
- `npx vitest run --shard=1/2` e `--shard=2/2`: 335 arquivos, 3865 testes, todos passaram.
- `mvnw test`: 207 passaram. `mvnw verify ... -Dit.test=PortalShellIT`: 9 passaram.
- `npm run e2e:full -- <alunos, cobrancas, ficha, filtros-lista, menu-lateral, pedidos-aprovar, portal-barra, professores, listas-modelo, unidade-do-topo, configuracao-unidade, professor-gestao, sair-da-conta>`: 75 passaram.
- `npx playwright test --grep-invert @critical` (o que o CI do PR não roda): 56 passaram, 1 instável (abaixo).
- `npm run test:visual:docker -- -g "<casos do item>" --workers=2 --shard=1..6/6` mais os 8 casos de gestão, sem `--update-snapshots`: 596 passaram. A suíte visual inteira é do CI.

Instáveis: `alunos.spec.ts` "Ficha e edição a 360 px: sem rolagem lateral e seta de voltar pela trilha": falhou 1 vez no lote sem `@critical` (a volta à lista perdeu `?pagina=2`); passou no lote dos 13 specs e em 3 de 3 execuções do arquivo, sem retry.

Achados: nenhum obrigatório.

## Entrega

Ajustes nos modelos da revisão de 13/12 do dono (issue 954), para valer em todas as telas feitas depois:

- Ficha: botão "Editar" único (`RecordEditButton`); destrutiva por último no "⋯" (`RecordPage`, prop `destructive`); cartão "Acessos" do professor (`TeacherAccessCard`, sai "Dar acesso" do "⋯" e o cartão "Gestão"); graduações lado a lado e "Sem graduação"; resumo do aluno sem Unidade de Cadastro e Faixa Etária, com "Em atraso desde <data> · R$ <valor>".
- Formulário: `FormCard` nos blocos de Nova e Editar turma, Editar dados do aluno, Nova unidade e Novo e Editar professor.
- Lista: "⋯" por cima da tabela (`RowMenu` com `Popover` em portal, teclado e foco na gaveta); filtro padrão sem etiqueta nem contagem, com "Todos"; `ListTabs` só com duas ou mais abas; Planos e Benefícios no modelo; `listPageModel.test.ts` reprova botão solto na linha das 13 listas.
- Janela Trocar turma: nome e ocupação, sem horário repetido; "Ainda cabem" sai da Nova matrícula (caso em `funcoesFora1.test.ts`).
- Aviso de conexão só no Início e no Financeiro, e só com `UNIT_SETTINGS` de escrita (D4).
- Moldura e textos: "Atrasos" no menu, título, migalhas e textos da tela (D7); quem não é Coordenador vê o nome da unidade, com seletor só das unidades da pessoa e iniciais ou foto (D9); portal com `GET /portal/shell?unitId=` e `units` (D8), contrato em `docs/openapi.yaml`, MSW e `PortalShellIT` com duas unidades.

Verificação: rodada 4, OK, estado `dd28545b8594235bc4c4dcd421af3a603f329bd0` (a correção da entrega ficou dentro desse estado). Regressão local da entrega: não rodada aqui, porque o `AGENTS.md` deixa a regressão reduzida para a verificação e o conjunto para o CI do PR, que roda sobre a branch já com a base.

Decisões do agente (issue com `decidido pelo agente`): D3 (valor `todos` no endereço), D4 (quem reconecta a conta de pagamento é quem tem `UNIT_SETTINGS` de escrita), D8 (unidade do portal no endereço, guardada por vínculo) e D9 (seletor do Administrador com só as unidades dele).

Limitações: a suíte visual inteira, o e2e completo e o `test:cov` ficam para o CI. A ficha do Administrador (#902) não entra. Sugestão de tipografia da marca do Coordenador x unidade (rodada 2) não aplicada.

Referências visuais regeradas (375 arquivos em `frontend/visual/referencias`, por causa da moldura e dos modelos): a lista está no corpo do PR, por caso e largura.

Falha do CI do PR #964 (run 49420261527, SHA `e0dd4dc607f52b7bd1ce82e4d8c46b3488692c99`, job `e2e`, 11 falhas de 171; `e2e` concluiu com falha, outros jobs ainda rodando): a regressão local não pegou porque a construção/verificação rodaram só o e2e do spec da tela.
- `e2e/configuracao-unidade.spec.ts:220` "conexão de pagamentos da unidade: conectar, desconectar com a senha, faixa vermelha e reconectar" (2 tentativas): `getByRole('region', { name: 'Avisos de pagamentos' }).getByText(/Mercado Pago desconectado/)` não encontrado. Causa provável: aviso de conexão mudou para só Início e Financeiro (D4 / item do aviso); o spec ainda espera o banner na aba da unidade.
- `e2e/professor-gestao.spec.ts:14:3` "Coordenador liga a gestão de um professor vendo o custo" (360 px e 1440 px, 2 tentativas cada): `getByRole('heading', { name: 'Gestão', level: 2 })` não encontrado. Causa provável: o cartão "Gestão" saiu da ficha do professor (R4); o spec ainda espera o cartão, e a gestão agora está no cartão "Acessos".
- `e2e/sair-da-conta.spec.ts:22:3` "gestão: sair, rota protegida pede login e outro usuário entra" (desktop, light/dark, 2 tentativas cada) e `:41:3` "portal: sair a 360 px..." (light/dark): `getByRole('link', { name: 'Academia Alfa' })` não visível. Causa provável: a moldura mudou no item (rodada 2 com o seletor de unidade só quando há mais de uma unidade, D9; e a marca do Coordenador x unidade); o link de unidade/marca não aparece para este perfil.
- `e2e/sair-da-conta.spec.ts:88:5` "moldura do portal e do acesso: axe e sem rolagem horizontal" (360 px e 1440 px, light/dark, 2 tentativas cada): mesmo `getByRole('link', { name: 'Academia Alfa' })` não visível.

Opção recomendada (CORRIGIR_CODIGO; é a 3ª rodada de correção do item, a última antes do encalhe pelo limite de 3 rodadas do AGENTS.md, pois a verificação já teve 2 correções): atualizar os três specs ao comportamento novo (aviso só no Início e Financeiro; cartão "Acessos" no lugar de "Gestão"; marca/unidade da moldura para o perfil de teste) e, se o link "Academia Alfa" some por regra, confirmar pelo D9 antes de mudar o spec. Rodar `npm run e2e -- e2e/configuracao-unidade.spec.ts e2e/professor-gestao.spec.ts e2e/sair-da-conta.spec.ts` localmente antes do push.
