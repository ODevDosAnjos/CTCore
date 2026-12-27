# 893 — Modelo de Ficha: aluno e professor com ações no ⋯, abas que se aplicam e resumo em cartões

Origem: issue #893 (Sprint 11.5 · Moldura e modelos, item P6; módulo: base), RNF-59, regras R5, R6 e R7 de `docs/design/README.md` ("Regras gerais de tela"), RF-ALU-03 e RN-RSP-01 (`08-alunos-e-responsaveis.md`), RF-ORG-08 (`01`), RNF-57, decisões 36 e 71 de `docs/auditoria/decisoes-canvas.md`, modelo `ModeloFicha.dc.html` (histórico). Branch: `item/893-modelo-de-ficha`.

Tempos: especificar 2 · construir 44 (+6 correção) · verificar 29 (regressão 24, 2 rodadas) · entregar 3

## 1. Objetivo

Criar um componente de Ficha (`RecordPage`) e fazer as fichas do aluno (`/alunos/:id`, também pela aula do Professor) e do professor (`/professores/:id`) saírem dele: cabeçalho com foto, nome, selos e **uma** ação visível; as demais no "⋯", a destrutiva por último em vermelho; abas só com o que se aplica; resumo todo em cartões iguais; "Última alteração" no fim, depois do conteúdo. Para a gestão (Coordenador e Administrador) e, na ficha do aluno, para o Professor.

Fora do escopo: o conteúdo próprio da ficha do aluno (#901), a ficha do Administrador (#902), as abas Matrícula, Financeiro, Graduações e Histórico por dentro, a ficha da turma, as ações novas "Baixar dados" (#117, #121) e "Inativar aluno" (#110), que só entram no "⋯" quando o item que cria a função for feito (RNF-57).

## 2. Requisitos

- R1: existe um só componente de ficha (cabeçalho, ações, abas, corpo, rodapé "Última alteração"); `StudentRecordPanel` e `TeacherPanel` o usam e nenhuma monta cabeçalho, abas ou "⋯" por conta própria.
- R2 (R7 das regras de tela): o cabeçalho tem uma ação visível; as outras ficam no menu "⋯" (nome acessível "Ações de <nome>"), com a destrutiva por último e em vermelho; sem ação no "⋯", o menu não aparece. Ação sem permissão ou sem sentido para o estado não aparece (RNF-57), nunca fica desabilitada.
- R3: aluno: visível "Editar dados" (só para quem edita); no "⋯": "Nova cobrança avulsa" (só com Cobranças) e "Adicionar modalidade" (só se há vaga, como hoje na aba Matrícula). Sem edição (Professor), a ficha não tem ação visível nem "⋯".
- R4: professor: visível "Editar"; no "⋯", conforme o estado do acesso: "Dar acesso", "Reenviar convite" ou "Remover acesso", e, por último e em vermelho, "Inativar" (só com o professor ativo). O WhatsApp sai do cabeçalho e fica no cartão Contato (R7).
- R5: a aba Responsáveis e o cartão Responsáveis do Resumo só existem quando o aluno é menor (`minor`, RN-RSP-01); para adulto, a aba não está na lista e `?aba=responsaveis` cai no Resumo. As abas de cada perfil continuam as de hoje (Professor: só Resumo e, se menor, Responsáveis).
- R6 (R5 das regras de tela): o Resumo é todo em cartões iguais (`Card`): aluno com Modalidades, Contato, Dados pessoais, Financeiro (só com Cobranças) e, se menor, Responsáveis; professor com Graduações, Sobre, Contato e Acesso à gestão. Nada de bloco solto sem cartão.
- R7: o telefone e o e-mail ficam no cartão Contato; o botão WhatsApp (some sem número válido ou com o WhatsApp desligado, RNF-42) fica nesse cartão, nas duas fichas.
- R8 (R5 das regras de tela, RF-ORG-08): "Última alteração em [data] por [pessoa]" (ou "Ainda sem alterações") é a última linha da ficha, depois do conteúdo da aba, para a gestão. A API passa a devolver `lastChange` na ficha do aluno e na do professor, tirado da auditoria; o Professor (que não vê o histórico) não recebe nem vê.
- R9: as duas fichas seguem RNF-56 e as regras de tela: quatro estados, a partir de 360 px, axe nos dois temas, textos em pt-BR, abas em `?aba=`, trilha pelo mapa de rotas; a vitrine mostra o modelo nos dois temas.
- R10: as referências visuais das duas fichas (todas as abas com caso) são regeradas e listadas no PR; as de outras telas não mudam.

## 3. Critérios de aceite

- CA1 (R1): dado o código, quando `fichaModel.test.ts` roda, então `StudentRecordPanel.tsx` e `TeacherPanel.tsx` importam `RecordPage` e não importam `PageHeader`, `Tabs` nem `RowMenu` direto.
- CA2 (R2, R3): dado o aluno aberto pelo Administrador com Cobranças, quando se olha o cabeçalho, então só "Editar dados" está visível; o "⋯" "Ações de <nome>" traz "Nova cobrança avulsa" e "Adicionar modalidade" e abre a janela/rota certa; não há "Cobrar" nem WhatsApp soltos no cabeçalho.
- CA3 (R2, R3): dado o aluno aberto pelo Professor (visão da aula), quando se olha o cabeçalho, então não há ação visível nem "⋯".
- CA4 (R2, R4): dado um professor ativo com acesso ativo, quando se abre a ficha, então "Editar" é a única ação visível e o "⋯" traz "Remover acesso" e, por último e em vermelho, "Inativar"; com acesso pendente aparece "Reenviar convite"; sem acesso, "Dar acesso".
- CA5 (R2): dado um professor inativo, ou um perfil sem `TEACHERS` de escrita, quando se abre a ficha, então "Inativar" e as ações de acesso não aparecem (nada desabilitado) e, sem nenhuma ação, nem o "⋯".
- CA6 (R5): dado um aluno adulto, quando a ficha abre, então não há aba nem cartão Responsáveis e `?aba=responsaveis` mostra o Resumo; dado um menor, a aba e o cartão existem.
- CA7 (R6): dado a aba Resumo do aluno, quando carrega, então Modalidades, Contato, Dados pessoais e Financeiro (com Cobranças) são cartões com o mesmo título (h2) e a mesma moldura; dado o do professor, Graduações, Sobre, Contato e Acesso à gestão (quando há unidade) também; o cartão Financeiro traz o próximo vencimento e a situação.
- CA8 (R7): dado aluno ou professor com telefone válido, quando se olha o cartão Contato, então o WhatsApp está nele e não no cabeçalho; sem telefone válido, não aparece.
- CA9 (R8): dado a ficha de aluno ou de professor aberta pela gestão, quando carrega, então a última linha da ficha, depois do conteúdo da aba ativa, é "Última alteração em ... por ..." (ou "Ainda sem alterações"); o Professor não vê a linha.
- CA10 (R8): dado `GET /students/{id}/record` e `GET /teachers/{id}`, quando a gestão chama, então `lastChange` traz `at` e `by` da última ação de auditoria da entidade, ou nulo sem registro; o Professor recebe a ficha sem `lastChange`; de outra organização, 404 como hoje.
- CA11 (R9): dado cada ficha, quando carrega, está vazia (não encontrada), falha ou o perfil não tem permissão, então aparece o estado certo (com "Tentar de novo" no erro), a 360 px sem rolagem lateral e com o axe limpo nos dois temas.
- CA12 (R9): dado o mapa de rotas, quando `shell.test.ts`, `noInternalAnchors.test.ts` e `routePattern.test.ts` rodam, então passam; o e2e abre as duas fichas dentro da moldura, com a trilha e as abas em `?aba=`.
- CA13 (R10): dado o teste visual das fichas, quando roda sem `--update-snapshots` depois de regerar, então passa e o PR lista cada referência regerada.

## 4. Plano técnico

- Dados: não muda (sem migração). `lastChange` sai da tabela `audit_log` já existente.
- API (`docs/openapi.yaml`): `StudentRecord` e `TeacherDetail` ganham `lastChange` (`$ref LastChange`, opcional; ausente na visão do Professor). Rotas, permissões e erros não mudam. Auditoria: só leitura, nada novo a gravar. Segurança: a consulta usa `LastChange.find` dentro da transação com escopo da organização (RLS) e o filtro por `organization_id` do próprio método; nenhum dado pessoal novo (o `by` é o nome de quem alterou, como em RF-ORG-08).
- Back-end (arquivos vistos):
  - `backend/.../student/StudentRecords.java`: `RecordView` ganha `LastChange lastChange` (NON_NULL já está na classe); `record(...)` busca `LastChange.find(jdbc, org, "student", id, ações de aluno)` quando não é Professor e passa a `assemble` (que ganha o parâmetro). Ações: `student.created`, `student.updated`, `student.photo_updated`, `student.photo_removed`, `student.modality_added`, `student.modality_ended`, `student.class_changed`, `student.plan_changed`, `student.modality_transferred`, `student.guardian_linked`, `student.guardian_unlinked`, `student.guardian_financial_changed`. Conferir no teste existente `StudentRecordsTest` a assinatura de `assemble`.
  - `backend/.../teacher/Teachers.java`: `Detail` (linha 68) ganha `lastChange`; `detail(...)` (linha 216) busca `LastChange.find(..., "teacher", id, ["teacher.created","teacher.updated","teacher.deactivated","teacher.photo_updated","teacher.photo_removed","teacher.access_granted","teacher.access_removed","teacher.invite_resent","teacher.management_enabled","teacher.management_disabled"])`.
  - Testes: `StudentRecordIT` e `StudentRecordTeacherIT` (gestão recebe, Professor não), `TeacherIT` (com e sem registro) e `TeacherManagementIsolationIT` (outra organização não alcança, ou um IT novo curto de isolamento da ficha); o teste de contrato `OpenApiContractTest`.
- MSW: handlers de `GET /students/:id/record` e `GET /teachers/:id` (`frontend/src/mocks/handlers.ts` e o arquivo de dados que eles usam) devolvem `lastChange` para a gestão e omitem para o Professor, batendo com o OpenAPI; testes em `studentRecord.msw.test.ts` e `teachers.msw.test.ts`.
- Interface (arquivos vistos; "a criar" onde dito):
  - `frontend/src/components/record/RecordPage.tsx` (a criar): props `avatar`, `title`, `subtitle`, `badges`, `primaryAction`, `actions` (`RowAction[]`, reaproveita o tipo e o `RowMenu` com `always`), `tabs` (`{id, label, content}[]` já filtradas), `tab`/`onTabChange` (ou usa `useTabParam` dentro), `lastChange` (`LastChangeValue | null | undefined`: `undefined` não mostra a linha), `children` para diálogos. Junta o que hoje está em `Header` e `Tabs` de `StudentRecordPanel.tsx` (abas com setas, Home e End) e o cabeçalho do `TeacherPanel.tsx`; o `Tabs` de `components/ui/tabs.tsx` continua para quem não é ficha.
  - `frontend/src/components/record/RecordSection.tsx` (a criar, pequeno): cartão do Resumo (`Card heading="h2"`) mais `RecordField` (rótulo e valor em `dl`), no lugar do `Section` plano do professor e do `Line` do aluno.
  - `frontend/src/features/students/StudentRecordPanel.tsx`: troca `Header` e `Tabs` pelo `RecordPage`; "Editar dados" vira `primaryAction` (leva à `studentEdit` preservando a consulta, como o `onEdit` do Resumo hoje); "Nova cobrança avulsa" abre o `OneOffChargeDialog`; "Adicionar modalidade" navega como o `NewEnrollmentLink`; abas: `guardians` só com `record.minor`; passa `lastChange` só para a gestão.
  - `frontend/src/features/students/RecordSummary.tsx`: Contato, Dados pessoais, Financeiro e Responsáveis em cartões (`RecordSection`); o botão "Editar dados" do rodapé sai (agora está no cabeçalho); WhatsApp no Contato; Responsáveis só se `record.minor`; "Modalidades" continua cartão.
  - `frontend/src/features/students/RecordEnrollment.tsx`: o link "Adicionar modalidade" da aba continua onde está (é o conteúdo da aba), sem mudança de regra; reaproveitar a regra de vaga (`activeCount >= MAX_ACTIVE`) exportada para o "⋯" (hoje local: extrair a constante/função, a conferir na construção).
  - `frontend/src/features/teachers/TeacherPanel.tsx`: troca cabeçalho, `actions` e `Tabs` pelo `RecordPage`; os quatro diálogos continuam; `canWrite` falso tira as ações (não desabilita); `resumo` usa `RecordSection` (Graduações, Sobre, Contato com WhatsApp, Acesso à gestão); `lastChange` vem do detalhe; `useTeachers.ts` (`TeacherDetail`) ganha `lastChange`; `types.ts` de alunos (`StudentRecord`) ganha `lastChange?`.
  - `frontend/src/i18n/pt-BR.json`: títulos dos cartões novos (`students.record.summary.personalData`, `financial`), "Ações de {{nome}}" (reuso de `query.rowActions` se servir), "Nova cobrança avulsa", "Adicionar modalidade" no "⋯" (reuso das chaves existentes quando iguais); sai a chave do botão "Cobrar" do cabeçalho se ficar sem uso.
  - `frontend/src/dev/Vitrine.tsx` e `docs/design/README.md`: a vitrine ganha a Ficha (cabeçalho com uma ação e "⋯" aberto, abas, cartões, "Última alteração"), nos dois temas; a linha "Ficha" do modelo de tela e a tabela de componentes citam `RecordPage` e `RecordSection`.
  - `frontend/src/test/fichaModel.test.ts` (a criar): CA1, no molde de `listPageModel.test.ts`.
- Reuso: `RowMenu`/`RowAction`, `Card`, `LastChange`, `useTabParam`, `useScreenTrail`/`useListTo`, `OneOffChargeDialog`, `WhatsAppButton`, `StatusBadge`, `Avatar`/`PersonAvatar`, `LastChange.find` no servidor.
- Testes de front: `RecordPage.test.tsx` (a criar: uma ação visível, "⋯", destrutiva por último, sem ação sem "⋯", setas e Home/End nas abas, `lastChange` no fim), `StudentRecordPanel.test.tsx`, `StudentGuardiansTab.test.tsx` (aba só para menor; já tem caso de adulto na linha 234), `StudentFinancialTab.test.tsx`, `TeacherPanel.test.tsx` (ajustar o que olhava botão solto ou desabilitado), `RecordSummary` (cartões). E2E: `frontend/e2e/ficha.spec.ts` (a criar: aluno e professor abrem na moldura com trilha, uma ação, "⋯", aba em `?aba=`, adulto sem Responsáveis); `alunos.spec.ts` e `professores.spec.ts` só se quebrarem. Relógio: nenhum teste novo lê a data da máquina.
- Visual: `frontend/visual/casos.ts` — casos existentes das fichas (`ficha-aluno`, `ficha-aluno-matricula`, `-financeiro`, `-graduacoes`, `-historico`, `-responsaveis` e as de celular se houver, `ficha-professor`, `professor-painel`) regerados; um caso novo `ficha-aluno-adulto` (sem a aba Responsáveis) e `ficha-aluno-acoes` (⋯ aberto). Imagem de diferença conferida por caso; só estas telas e a vitrine mudam.
- Telas que este item pode mudar (exceção 2 do "Escopo das telas", modelo de tela): 1) ficha do aluno (`/alunos/:id`, todas as abas), 2) ficha do aluno pela aula do Professor (`/agenda/aulas/:id/alunos/:studentId`), 3) ficha do professor (`/professores/:id`, as duas abas), 4) a vitrine. Mudança de imagem em qualquer outra tela é defeito do item.
- Riscos: (1) mexer em `RecordSummary` e `StudentRecordPanel` quebra testes que olham o botão "Cobrar" ou "Editar dados" do rodapé: ajustar só o que quebrar; (2) a ficha pela aula do Professor usa o mesmo componente: conferir `STUDENT_RECORD` sem edição (sem ação, sem "⋯") e sem `lastChange`; (3) a aba Responsáveis some para adulto: testes e e2e que a abrem em adulto devem usar menor; (4) item `módulo: base`, nenhum outro item anda junto; (5) o servidor passa a fazer uma consulta a mais por ficha (`audit_log` indexada por entidade, uma linha): medir no IT que não há N+1.

## 5. Tarefas

Etapa 1: o servidor e o contrato (`lastChange`).

- [x] T1: `lastChange` em `StudentRecords.RecordView` (ausente para o Professor) e em `Teachers.Detail`, com `docs/openapi.yaml` e testes de cada regra e de isolamento — cobre CA10 — prova: `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest,StudentRecordsTest'` e, para cada IT criado ou alterado, `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=<Classe> -Djacoco.skip=true`
- [x] T2: MSW da ficha do aluno e do professor com `lastChange` (gestão) e sem ele (Professor), batendo com o contrato — cobre CA10 — prova: `npx vitest run src/mocks/studentRecord.msw.test.ts src/mocks/teachers.msw.test.ts` (de dentro de `frontend/`)

Etapa 2: o modelo (nenhuma ficha migra ainda).

- [x] T3: `components/record/RecordPage.tsx` e `RecordSection.tsx`, com teste (uma ação visível, "⋯" com destrutiva por último, sem ação sem "⋯", abas por teclado, `lastChange` no fim) — cobre CA2, CA3, CA4, CA9 — prova: `npx vitest run src/components/record`
- [x] T4: textos pt-BR, vitrine com a Ficha nos dois temas e `docs/design/README.md` — não cobre critério direto: sustenta CA11 (axe da vitrine) e a regra "peça nova entra na vitrine" — prova: `npx vitest related src/dev/Vitrine.tsx src/i18n/pt-BR.json --run` e `npm run typecheck`

Etapa 3: as duas fichas.

- [x] T5: ficha do aluno no `RecordPage`: "Editar dados" visível, "⋯" com Nova cobrança avulsa e Adicionar modalidade, Responsáveis só para menor, Resumo em cartões (Contato com WhatsApp, Dados pessoais, Financeiro), `lastChange` no fim — cobre CA2, CA3, CA6, CA7, CA8, CA9 — prova: `npx vitest related src/features/students/StudentRecordPanel.tsx src/features/students/RecordSummary.tsx --run`
- [x] T6: ficha do professor no `RecordPage`: "Editar" visível, "⋯" por estado do acesso e "Inativar" por último, sem ação desabilitada, Resumo em cartões (Contato com WhatsApp), `lastChange` no fim — cobre CA4, CA5, CA7, CA8, CA9 — prova: `npx vitest related src/features/teachers/TeacherPanel.tsx --run`
- [x] T7: `test/fichaModel.test.ts` (as duas fichas usam `RecordPage`) e limpeza do que ficou sem uso (`Header` e `Tabs` locais, botão "Editar dados" do rodapé, chaves de texto), com `grep` provando — cobre CA1 — prova: `npx vitest run src/test/fichaModel.test.ts` e `npm run lint && npm run typecheck`

Etapa 4: provas de jornada e visual.

- [x] T8: e2e `ficha.spec.ts` (aluno e professor dentro da moldura, uma ação, "⋯", `?aba=`, adulto sem Responsáveis, menor com) — cobre CA2, CA4, CA6, CA12 — prova: `npm run e2e:full -- e2e/ficha.spec.ts` (o `e2e` filtra `@critical`; sem a etiqueta, usar `e2e:full` só neste arquivo)
- [x] T9: casos visuais das fichas (existentes mais `ficha-aluno-adulto` e `ficha-aluno-acoes`) e referências regeradas só delas, imagem de diferença conferida por caso e lista dos casos regerados no arquivo do item para o PR — cobre CA11, CA13 — prova: `npm run test:visual:docker -- --update-snapshots -g "<casos das fichas>" --workers=2` e, em seguida, o mesmo comando sem `--update-snapshots`

## 6. Decisões

- D1 (muda o comportamento): "Última alteração" nas fichas vem de `lastChange` novo na API (auditoria), como em RF-ORG-08, e só a gestão vê. Motivo: a issue pede a linha no fim e hoje as fichas não têm dado nenhum para ela; a auditoria já grava as ações. Alternativa descartada: texto fixo ou data da última ficha em cache no navegador (mostraria dado falso).
- D2 (muda o comportamento): "Baixar dados" e "Inativar" do aluno, citados como exemplo na issue, não entram no "⋯" agora, porque a função não existe (issues #117, #121 e #110). Entram quando esses itens forem feitos, sem mexer no modelo. Motivo: RNF-57 (o que não funciona não aparece). No "⋯" do aluno ficam as duas ações que já existem: Nova cobrança avulsa e Adicionar modalidade. Alternativa descartada: itens desabilitados com selo (proibido pela decisão 36).
- D3 (muda o comportamento): o professor perde o "desabilitado": ação sem permissão ou fora do estado some (hoje "Dar acesso", "Remover acesso" e "Inativar" aparecem desabilitados). Motivo: RNF-57 e a issue (um só visível, o resto no "⋯"). O estado "inativo" vira "sem Inativar" e o selo "Inativo" no cabeçalho continua dizendo por quê.
- D4: o WhatsApp sai do cabeçalho e vai para o cartão Contato nas duas fichas, para o cabeçalho ter só uma ação visível. Motivo: R7 das regras de tela e a issue; é contato, e o telefone está ali. Alternativa descartada: WhatsApp como item do "⋯" (um link externo dentro de menu de ações, pior para o toque e para o leitor de tela).
- D5: o cabeçalho do aluno mantém os selos de situação e a situação financeira (Em dia/Em atraso) como hoje; o cartão Financeiro do Resumo traz o próximo vencimento, o que muda de lugar (hoje é uma linha dentro do Contato). Motivo: "Financeiro também em cartão" (issue).
- D6: o professor continua com as abas Resumo e Turmas (ambas se aplicam a qualquer professor); só a ficha do aluno tem aba condicional (Responsáveis, por `minor`). O Professor-visitante continua com Resumo e Responsáveis (só se menor). Motivo: a regra da issue é "só o que se aplica".
- D7: o `RecordPage` nasce em `components/record/` (pasta nova) e a ficha da turma (`ClassRecordPage` e semelhantes) e as fichas de #901 e #902 o adotam nos itens delas; este item não migra outras fichas. Motivo: a issue pede aluno e professor.
- Suposição: o MSW de `GET /students/:id/record` e de `/teachers/:id` fica em `frontend/src/mocks/handlers.ts` (e dados ao lado); se estiver em outro arquivo, a construção o edita lá.
- Suposição: a lista de ações de auditoria de aluno e de professor acima cobre "alteração" do registro; se faltar alguma ação gravada (o `grep` usou só `student.*` e `teacher.*` dos controladores vistos), a construção a acrescenta à lista, sem mudar o contrato.

## Construção

Início 02:06, fim 02:50 (44 min). Commit e push ficam para a `entregar`.

- T1: `StudentRecords.java`, `Teachers.java`, `openapi.yaml`, `StudentRecordIT`, `StudentRecordTeacherIT`, `StudentRecordsTest`, `TeacherIT`. `mvnw test -Dtest='OpenApiContractTest,ContractRoutesTest,StudentRecordsTest'` (8 passaram); ITs `StudentRecordIT` 7/7, `StudentRecordTeacherIT` 3/3, `TeacherIT` 16/16.
- T2: `mocks/handlers.ts`, `studentRecord.msw.test.ts`, `teachers.msw.test.ts`. `vitest run` dos dois: 30 passaram.
- T3: `components/record/RecordPage.tsx`, `RecordSection.tsx`, `RecordPage.test.tsx`. `vitest run src/components/record`: 5 passaram.
- T4: `pt-BR.json`, `dev/Vitrine.tsx` (Ficha nos dois temas), `docs/design/README.md`. `vitest run src/dev` (axe) 3 passaram; `design-readme.test.ts` 3 passaram.
- T5: `StudentRecordPanel.tsx`, `RecordSummary.tsx`, `RecordEnrollment.tsx` (`canAddModality`), `types.ts` e testes da ficha, de Responsáveis e do Financeiro. `vitest run` dos três: passaram (39 só no painel).
- T6: `TeacherPanel.tsx`, `useTeachers.ts`, `TeacherPanel.test.tsx`. `vitest run TeacherPanel.test.tsx`: 43 passaram.
- T7: `test/fichaModel.test.ts` (2 passaram); `Header`, `Tabs` locais, botão do rodapé e `Section`/`Field` locais do professor removidos. `npm run lint` e `npm run typecheck` limpos. Ajustados `scrollbar.test.ts` (a faixa de abas agora é só a do `ui/tabs`), `baseComponentClasses.excecoes.ts` (saiu a exceção do `Button` do `TeacherPanel`) e `StudentEditPage.test.tsx` ("Editar Dados"). `vitest related` dos arquivos alterados: 3756 passaram; as 16 falhas eram esses três arquivos, corrigidos e rodados de novo (239 passaram).
- T8: `e2e/ficha.spec.ts` novo; `alunos.spec.ts` e `professores.spec.ts` adaptados ao "⋯". `npm run e2e:full -- e2e/ficha.spec.ts e2e/professores.spec.ts e2e/alunos.spec.ts e2e/estado-no-endereco.spec.ts`: 28 passaram.
- T9: `visual/casos.ts`. `npm run test:visual:docker -- --update-snapshots -g "ficha-aluno|ficha-professor|professor-painel|vitrine" --workers=2`, depois sem `--update-snapshots`: 57 passaram. Imagens conferidas (`ficha-aluno-acoes` 1440 claro e `professor-painel` 390 escuro).
  Referências visuais: `ficha-aluno` (e `-matricula`, `-financeiro`, `-graduacoes`, `-historico`, `-responsaveis`), `ficha-professor`, `professor-painel` (e `-turmas`, `-gestao-ligar`), `vitrine` (Ficha nova); todas em 1440/390, claro/escuro. Novas: `ficha-aluno-acoes` e `ficha-aluno-menor`.

Desvios:
- Reaproveitei o `Tabs` de `ui` em vez de uma cópia local no `RecordPage`.
- `canAddModality` extraído de `RecordEnrollment` para a ficha decidir "Adicionar modalidade".
- Turmas do professor também em cartões; o cartão Financeiro do aluno mostra também a situação.
- `lastChange` é omitido no servidor (NON_NULL) quando não há registro, em vez de `null`.
- T9: o caso `ficha-aluno` já é adulto (Bruno), então em vez de `ficha-aluno-adulto` criei `ficha-aluno-menor` (com Responsáveis).

Não rodou (só verificação ou CI): regressão completa, suíte visual inteira, e2e inteiro, `test:cov`, `mvnw verify` completo.

## Verificação

### Rodada 1 — OK — 2026-12-13, estado f1609303894cf517698a78d8e908e70873b31625

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `fichaModel.test.ts` dentro de `npm test` (323 arquivos, 3774 testes verdes) |
| CA2, CA3 | PASSOU | `StudentRecordPanel.test.tsx` e `RecordPage.test.tsx` verdes; e2e `ficha.spec.ts` verde |
| CA4, CA5 | PASSOU | `TeacherPanel.test.tsx` (43) verde; e2e `professores.spec.ts` verde; diff: ações só com `manage`, nada desabilitado |
| CA6, CA7, CA8 | PASSOU | testes da ficha, Responsáveis e Financeiro verdes; e2e `ficha.spec.ts` (adulto sem Responsáveis, menor com) |
| CA9 | PASSOU | `RecordPage.test.tsx` e testes das duas fichas; Professor sem `lastChange` (`StudentRecordTeacherIT` 3/3) |
| CA10 | PASSOU | `StudentRecordIT` 7/7, `StudentRecordTeacherIT` 3/3, `TeacherIT` 16/16; `OpenApiContractTest` e `ContractRoutesTest` dentro de `mvnw test` (201 verdes); MSW verde |
| CA11 | PASSOU | vitrine com axe e testes de estado dentro de `npm test`; e2e 360 px de professores verde |
| CA12 | PASSOU | `shell.test.ts`, `noInternalAnchors.test.ts`, `routePattern.test.ts` em `npm test`; e2e das fichas na moldura (23 verdes) |
| CA13 | PASSOU | `test:visual:docker -g "ficha-aluno\|ficha-professor\|professor-painel\|vitrine" --workers=2` sem `--update-snapshots`: 57 passaram |

Comandos: `npm run lint && typecheck && build` ok; `npm test` 3774 ok (502 s); `npm run e2e:full -- e2e/ficha.spec.ts e2e/professores.spec.ts e2e/alunos.spec.ts` 23 ok; `mvnw test` 201 ok; os 3 ITs acima ok; visual 57 ok.
Instáveis: nenhum.
Achados:
- sugestão, código, `Teachers.java` — `lastChange` usa nomes totalmente qualificados e `@JsonInclude` inline; um import deixaria a linha legível.
- sugestão, especificação — o "Isolamento entre organizações" de `lastChange` na ficha do professor não tem IT novo; depende do 404 já existente.

## Entrega

Fichas do aluno e do professor saem de um componente único, `RecordPage` (`components/record/`). Cabeçalho com uma ação visível; as demais no "⋯", com a destrutiva por último e em vermelho; abas só com o que se aplica; resumo em cartões iguais; "Última alteração" no fim, vinda de `lastChange` novo na API (só a gestão vê).

Decisões (todas em "Decisões" acima): "Baixar dados" e "Inativar" do aluno ficam fora do "⋯" até as issues #117, #121 e #110; o WhatsApp vai para o cartão Contato; o professor perde o "desabilitado" e a ação sem permissão some.

Verificação: rodada 2 OK (estado `27df4dbbc0e918298a7c98304f1fa3674df7d802`; a rodada 1 foi `f1609303894cf517698a78d8e908e70873b31625`, antes da correção da entrega). Comandos e referências visuais estão nas rodadas. Regressão local não rodou nesta fase; o CI do PR é a prova da regressão completa, conforme "Quem roda o quê".

Referências visuais novas: `ficha-aluno-acoes` e `ficha-aluno-menor` (1440/390, claro/escuro). Regeradas: `ficha-aluno` e as demais fichas e a vitrine, conforme a rodada.

Limitações: nenhuma funcional. A suíte visual inteira e o `mvnw verify` completo ficam para o CI.

### Correção da entrega

Causa: `produto` (CI, job `visual (2/2)`): 28 casos falharam, o resto do CI verde.
- `professor-inativar` e `professor-remover-acesso` (8 imagens): o passo clicava "Inativar" e "Remover acesso" direto, mas agora estão no "⋯"; os passos abrem "Ações de <nome>" e clicam o `menuitem` — arquivos: `frontend/visual/casos.ts` — prova: mesmo `-g` sem `--update-snapshots` → passou.
- `aluno-encerrar-modalidade`, `-trocar-turma`, `-trocar-plano`, `-transferir-modalidade`, `-desligar-responsavel` (o fundo da janela é a ficha, que mudou de propósito: cabeçalho, cartões, "Última alteração"): referências regeradas, só destes casos.
- Comando: `npm run test:visual:docker -- --update-snapshots -g "professor-inativar|professor-remover-acesso|aluno-encerrar-modalidade|aluno-trocar-turma|aluno-trocar-plano|aluno-transferir-modalidade|aluno-desligar-responsavel" --workers=2` → 28 passaram; de novo sem `--update-snapshots` → 28 passaram. Imagem de `professor-inativar` 1440 claro conferida.
Referências visuais regeradas nesta correção: 25 imagens (1440/390, claro/escuro) dos 7 casos acima (`aluno-encerrar-modalidade` só 1440; `aluno-trocar-turma` sem 390 escuro).

### Rodada 2 — OK — 2026-12-13, estado 27df4dbbc0e918298a7c98304f1fa3674df7d802

Escopo: correção da entrega (diff desde a rodada 1: `visual/casos.ts` com 2 passos e 25 referências dos 7 casos de janela; nada de código de produto). CA1 a CA12 mantidos da rodada 1 (nenhum arquivo de produto ou teste mudou). A correção só toca a prova visual.

| Critério | Status | Evidência |
|---|---|---|
| CA1 a CA12 | PASSOU | mantido da rodada 1 |
| CA13 | PASSOU | `test:visual:docker -g "professor-inativar\|professor-remover-acesso\|aluno-encerrar-modalidade\|aluno-trocar-turma\|aluno-trocar-plano\|aluno-transferir-modalidade\|aluno-desligar-responsavel\|ficha-aluno\|ficha-professor\|professor-painel"` sem `--update-snapshots`: 76 passaram |

Comandos: `npm run lint` e `npm run typecheck` limpos; visual 76 ok. Só as 25 imagens dos 7 casos da correção mudaram (conferido por `git status`). Não rodou: regressão de back-end e `npm test`, sem mudança de código desde a rodada 1.
Instáveis: nenhum.
Achados: nenhum novo; as 2 sugestões da rodada 1 seguem.
