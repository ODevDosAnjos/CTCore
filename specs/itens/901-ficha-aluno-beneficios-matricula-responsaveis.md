# 901 — Ficha do aluno: benefícios ativos, aba Matrícula com ações no ⋯ e Responsáveis só para menor

Origem: issue #901. Branch: `item/901-ficha-aluno-beneficios-matricula-responsaveis`.

Tempos: especificar 3 · construir 38 · verificar 30 (regressão 26, 1 rodada) · entregar n/d (início não anotado)

## 1. Objetivo

A gestão vê na ficha quais benefícios o aluno tem hoje, e a aba Matrícula passa a ser uma tabela com as ações de cada modalidade no "⋯".

Fora do escopo: a lista de Benefícios e a janela de conceder ou editar; o conteúdo das janelas de matrícula; a ficha do Professor e a do professor. Contato em cartão e Responsáveis só para menor já estão na `dev` (#893, #954): aqui só se confirmam (D1).

Telas que este item pode mudar: ficha do aluno (`/alunos/:id`), abas Resumo, Financeiro e Matrícula, e o fundo das janelas abertas a partir da aba Matrícula.

## 2. Requisitos

- R1: o cartão Financeiro do Resumo mostra os benefícios ativos do aluno, cada um com nome (tipo e valor), modalidade, motivo, validade e quem concedeu (D2).
- R2: a aba Financeiro mostra os mesmos benefícios, em cartão próprio.
- R3: benefício encerrado ou vencido não aparece em nenhum dos dois (D3).
- R4: benefícios só aparecem a quem tem a permissão de Benefícios, dentro do alcance de unidades e da organização; o Professor não os vê nem os pede.
- R5: na aba Matrícula, as modalidades ficam numa tabela (cartões abaixo de `sm`) e as ações de cada uma ficam no "⋯" da linha (D4).
- R6: a aba Matrícula não mostra o texto do limite de 10 modalidades.
- R7: "Adicionar Modalidade" fica alinhado à borda direita da tabela, com o espaçamento padrão entre os dois.
- R8: o Contato do Resumo é um cartão igual aos demais.
- R9: aba e cartão Responsáveis só existem para aluno menor.

## 3. Critérios de aceite

- CA1 (R1, R2): dado um aluno com benefício ativo, quando a gestão abre o Resumo e a aba Financeiro, então os dois mostram "Bolsa N%" ou "Desconto R$ X", a modalidade, o motivo, "sem validade" ou "até MM/AAAA" e "concedido por <nome>" (sem nome, o trecho é omitido).
- CA2 (R3): dado um aluno com um benefício encerrado e um vencido, então nenhum aparece; sem nenhum ativo, os dois lugares mostram "Nenhum benefício ativo".
- CA3 (R1, R2): dado o pedido dos benefícios em andamento ou com erro, então o trecho mostra carregando, ou erro com "Tentar de Novo", sem derrubar o resto da aba.
- CA4 (R4): dado `GET /benefits?studentId=` de aluno de outra organização, então a lista vem vazia; o Administrador só recebe benefícios das unidades dele; Professor recebe 403; `studentId` que não é UUID recebe 400.
- CA5 (R4): dado o Professor ou uma sessão sem a permissão de Benefícios, então a ficha não mostra o trecho nem faz o pedido.
- CA6 (R5): dada uma modalidade ativa que a pessoa altera, quando abre "Ações de <modalidade>, <unidade>", então vê, nesta ordem, Trocar Turma, Trocar Plano, Conceder Benefício (só com a permissão), Transferir e Encerrar (em vermelho), e cada uma abre a mesma janela de hoje; linha encerrada ou só de leitura não tem "⋯", e a só de leitura mantém o aviso de hoje.
- CA7 (R5, R6, R7): a 1440 px há tabela e a 360 px há cartões, sem rolagem lateral e sem violação do axe nos dois temas; não há texto "até 10 modalidades"; turmas, próximo plano e "Encerramento Solicitado" continuam visíveis.
- CA8 (R8, R9): dado um aluno adulto, então não há aba nem cartão Responsáveis e o Contato é um cartão com título h2; dado um menor, há os dois.

## 4. Plano técnico

- Dados: não muda.
- API: `GET /api/v1/benefits` ganha o filtro opcional `studentId` (UUID). Continua com `plans.requireAccess`, `organization_id` e o alcance `plans.reach`. A ficha pede `?studentId=<id>&status=ACTIVE&size=25`; 25 basta (no máximo 10 modalidades ativas, um benefício ativo por modalidade, RN-BEN-01).
- Interface:
  - Novo `ActiveBenefits`: lista dos benefícios, com os estados carregando, erro e vazio. Usado dentro do cartão Financeiro do Resumo (com subtítulo "Benefícios Ativos") e num `RecordSection` "Benefícios Ativos" na aba Financeiro, entre os totais e a nota.
  - Aba Matrícula: `DataTable` com Modalidade, Unidade, Turma (principal e outros horários), Plano (e próximo plano), Vencimento, Situação (e "Encerramento Solicitado") e a coluna do "⋯" (`hideLabel`), `RowMenu` com `always` e `Encerrar` como `danger`; abaixo de `sm`, `RowCard` com os mesmos dados (como em `StudentFinancialTab`). O botão "Adicionar Modalidade" e a tabela ficam num contêiner `flex flex-col gap-4`.
- Segurança: a barreira é o servidor (permissão, organização e alcance); teste de isolamento no IT. Só leitura, sem auditoria.
- Arquivos:
  - `backend/src/main/java/br/com/ctcore/benefit/BenefitController.java` (`list`), `benefit/Benefits.java` (`Filter`, `list`: `b.student_id = :student`).
  - `backend/src/test/java/br/com/ctcore/benefit/BenefitListIT.java`.
  - `docs/openapi.yaml` (parâmetro em `/benefits`), `docs/especificacao/08-alunos-e-responsaveis.md` (RF-ALU-03: uma frase sobre os benefícios ativos).
  - `frontend/src/mocks/handlers.ts` (resolver de `GET /benefits`: `studentId`; benefícios fictícios do aluno `...0721`, um ativo e um encerrado, que só entram quando há `studentId`, D5); `frontend/src/mocks/benefits.msw.test.ts`.
  - `frontend/src/features/students/ActiveBenefits.tsx` (a criar), `useStudentRecord.ts` (`useStudentBenefits`, via `useResource`), `StudentRecordPanel.tsx` (`Body`: pede só com `canEdit` e `BENEFITS !== "NONE"`; recarrega junto com a matrícula), `RecordSummary.tsx`, `StudentFinancialTab.tsx`, `RecordEnrollment.tsx` (sai `ModalityCard`, entram tabela e cartões).
  - `frontend/src/i18n/pt-BR.json` (`students.record.benefits.*` e rótulos das colunas em `students.record.enrollment`).
  - Testes: `RecordEnrollment.test.tsx`, `RecordSummary.test.tsx`, `StudentFinancialTab.test.tsx`, `StudentRecordPanel.test.tsx`.
  - `frontend/e2e/ficha.spec.ts`, `e2e/alunos.spec.ts` ("Encerrar modalidade a 360 px"), `e2e/matricula.spec.ts` (Trocar Turma e Transferir pelo "⋯").
  - `frontend/visual/casos.ts` (`aluno-encerrar-modalidade`, `-trocar-turma`, `-trocar-plano`, `-transferir-modalidade`: antes da ação, `{ clicar: "Ações de Jiu-Jitsu" }`, e a ação com `papel: "menuitem"`).
- Reuso: `DataTable`, `RowMenu`, `RowCard`, `useBelowSm`, `RecordSection`, `valueText` e `untilMonth` (`benefitFormat`), `reasonLabel`, `benefits.types.*`, `benefits.noDeadline`, `benefits.until`, `record.actionsOf`.
- Riscos: e2e e visual que clicam os botões antigos (listados acima); o `clicar` do visual pega o primeiro botão que começa com o texto, por isso o nome completo "Ações de Jiu-Jitsu" (o "⋯" do cabeçalho vem antes). Benefício fictício novo não pode mudar a lista de Benefícios nem os totais de Planos (D5).

## 5. Tarefas

Etapa 1: benefícios ativos.

- [x] T1: filtro `studentId` no servidor, no contrato e na especificação — cobre CA4 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=BenefitListIT -Djacoco.skip=true`
- [x] T2: MSW, `useStudentBenefits`, `ActiveBenefits`, cartão do Resumo e cartão da aba Financeiro, com testes — cobre CA1, CA2, CA3, CA5 — prova: `npx vitest run src/mocks/benefits.msw.test.ts src/features/students/RecordSummary.test.tsx src/features/students/StudentFinancialTab.test.tsx src/features/students/StudentRecordPanel.test.tsx`
- [x] T3: confirmar Contato em cartão e Responsáveis só para menor com os testes que já existem ("893 CA6, CA7" e `ficha.spec.ts`), completando só o que faltar — cobre CA8 — prova: `npx vitest run src/features/students/StudentRecordPanel.test.tsx`

Etapa 2: aba Matrícula.

- [x] T4: tabela e cartões com "⋯", botão alinhado e sem texto de limite; atualizar o teste — cobre CA6, CA7 — prova: `npx vitest run src/features/students/RecordEnrollment.test.tsx`
- [x] T5: e2e (ficha com benefícios dentro da moldura; 360 px e axe na aba Matrícula; cliques pelo "⋯" em `alunos` e `matricula`) — cobre CA1, CA6, CA7 — prova: `npm run e2e:full -- ficha.spec.ts alunos.spec.ts matricula.spec.ts`
- [x] T6: ajustar os quatro casos em `visual/casos.ts` e regerar só as referências da ficha do aluno ("Pronto quando") — não cobre critério: é o registro visual da mudança — prova: `npm run test:visual:docker -- --update-snapshots -g "ficha-aluno|aluno-encerrar|aluno-trocar|aluno-transferir" --workers=2`

## 6. Decisões

- D1: Contato em cartão e Responsáveis só para menor já existem (`RecordSummary`, `StudentRecordPanel`); não se reescreve.
- D2 (muda o comportamento): no Resumo os benefícios entram dentro do cartão Financeiro, como diz a issue, e não num cartão separado como no `ModeloFicha.dc.html` (o texto da issue vale mais que o desenho). Aparecem só a quem vê o cartão (Cobranças) e tem Benefícios.
- D3 (muda o comportamento): "ativo" é a situação calculada `ACTIVE`; benefício vencido fica de fora, como o encerrado.
- D4 (muda o comportamento): "alinhado à tabela" e "ações no ⋯" viram uma tabela por modalidade, o padrão de lista (RNF-51, RNF-59). Alternativa descartada: manter os cartões e só trocar os botões pelo "⋯".
- D5: os benefícios fictícios do aluno da ficha só saem no MSW quando há `studentId`, para não mudar as telas de Benefícios e Planos, que são de fora do item.
- D6: o botão "Adicionar Modalidade" continua como está no limite de 10 (desabilitado); a issue só tira o texto.

## Construção

- T1 — arquivos: `BenefitController.java`, `Benefits.java`, `BenefitListIT.java`, `docs/openapi.yaml`, `08-alunos-e-responsaveis.md` — prova: `mvnw clean verify … -Dit.test=BenefitListIT` → 9 testes, 0 falhas; `mvnw test -Dtest='OpenApiContractTest,ContractRoutesTest'` → verde
- T2 — arquivos: `ActiveBenefits.tsx` (novo), `useStudentRecord.ts`, `StudentRecordPanel.tsx`, `RecordSummary.tsx`, `StudentFinancialTab.tsx`, `pt-BR.json`, `mocks/handlers.ts` e testes — prova: `npx vitest run src/mocks/benefits … StudentRecordPanel.test.tsx` → passa
- T3 — nada a completar: "893 CA6, CA7" e `ficha.spec.ts` já cobrem o CA8 — prova: `StudentRecordPanel.test.tsx` → 43 passam
- T4 — arquivos: `RecordEnrollment.tsx` e teste, `StudentRecordPanel.test.tsx` (cliques pelo "⋯") — prova: `RecordEnrollment.test.tsx` → 14 passam
- T5 — arquivos: `e2e/ficha.spec.ts` (teste novo), `alunos.spec.ts`, `matricula.spec.ts` — prova: `npm run e2e:full -- ficha.spec.ts alunos.spec.ts matricula.spec.ts` → 22 passam
- T6 — arquivos: `visual/casos.ts` e referências — prova: `npm run test:visual:docker -- --update-snapshots -g "ficha-aluno|aluno-encerrar|aluno-trocar|aluno-transferir" --workers=2` → 60 passam

Testes do item: `npm run lint` e `npm run typecheck` → verdes; `npx vitest run src/features/students src/features/benefits src/mocks/benefits src/mocks/studentRecord` → 403 passam e 2 falharam (botões antigos em `StudentRecordPanel.test.tsx`), corrigidos e o arquivo rodado de novo (43 passam); `npm run test:estrutura` → 957 passam
Desvios:
- o `npx vitest related` dos arquivos alterados foi encerrado aos 10 minutos (a ficha é alcançada pelas rotas do App e puxa quase a suíte inteira); no lugar rodaram as pastas do item
- o primeiro `BenefitListIT` falhou por um arquivo de migração antigo em `backend/target` ("more than one migration with version 114"); com `clean` passou
- na assinatura em Somente leitura as ações do "⋯" abrem a janela (os botões antigos ficavam desabilitados); o envio de cada janela continua desabilitado e o servidor recusa, como nos outros menus de linha
- no MSW, os benefícios do aluno da ficha ficam em `handlers.ts` (`recordBenefits`), só com `studentId` (D5); o e2e usa o aluno adulto e concede o benefício pela matrícula simulada
Referências visuais: 34 arquivos em `frontend/visual/referencias` (`ficha-aluno*`, incluindo menor, ações, matrícula, financeiro, anonimizar e anonimizado, e `aluno-encerrar-modalidade`, `-trocar-turma`, `-trocar-plano`, `-transferir-modalidade`)
Arquivos contáveis: 20

## Verificação

### Rodada 1 — OK — 23/12/2026, estado 688f52ad9701a1f72756955202d298ff52c4a127

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `RecordSummary.test.tsx` e `StudentFinancialTab.test.tsx` "901 CA1"; e2e "benefícios ativos e aba Matrícula"; referências do Resumo conferidas |
| CA2 | PASSOU | `benefits.msw.test.ts` "901 CA4" (encerrado fora do `status=ACTIVE`), pedido com `status=ACTIVE` conferido no front, estado vazio em "901 CA1, CA2, CA3"; vencido fora pelo filtro de situação (`BenefitListIT`) |
| CA3 | PASSOU | `RecordSummary.test.tsx`: carregando, erro com "Tentar de Novo" e o resto do cartão de pé |
| CA4 | PASSOU | `BenefitListIT` "901 CA4": outra organização, alcance do Administrador, Professor 403, não UUID 400; 9 testes, 0 falhas |
| CA5 | PASSOU | `StudentFinancialTab.test.tsx`: Professor e "901 CA5" sem pedido nem trecho |
| CA6 | PASSOU | `RecordEnrollment.test.tsx` "901 CA6" e e2e (ordem dos itens); `matricula.spec.ts` abre as janelas pelo "⋯" |
| CA7 | PASSOU | e2e a 1440 (tabela) e 360 px (cartões, sem rolagem lateral, axe claro e escuro); `RecordEnrollment.test.tsx` (próximo plano, "Encerramento Solicitado", sem texto de limite) |
| CA8 | PASSOU | `StudentRecordPanel.test.tsx` "893 CA6, CA7" e `ficha.spec.ts` |

Comandos:
- `npm run lint`, `typecheck`, `build`, `test:estrutura` → verdes
- `npx vitest run src/features/students src/features/benefits src/mocks/benefits src/mocks/studentRecord` → 40 arquivos, 405 passam (no lugar do `vitest related`, que puxa quase a suíte inteira pelas rotas do App)
- `mvnw clean test` → verde; `mvnw verify -Dit.test=BenefitListIT` → 9 passam
- `npm run e2e:full -- ficha.spec.ts alunos.spec.ts matricula.spec.ts` → 22 passam
- `npm run test:visual:docker -- -g "ficha-aluno|aluno-encerrar|aluno-trocar|aluno-transferir|aluno-desligar" --workers=2` (sem atualizar) → 59 passam, 5 falham; só esses casos de novo → 12 passam (inclui os 5)

Instáveis:
- visual, 1 falha em 1 execução e passou na seguinte: `ficha-aluno-graduacoes-corrigir` 390 escuro, `ficha-aluno-responsaveis` 1440 e 390 claro, `ficha-aluno-historico` 390 claro (vitrine não apareceu em 5 s em `sairDaMoldura`) e `ficha-aluno-historico` 1440 claro (33473 px; a diferença mostra o Resumo ainda na tela no lugar do Histórico). Causa é o tempo de carga do próprio teste; nenhuma referência desses casos foi mudada.

Achados:
- sugestão, código, `StudentFinancialTab.tsx` — o cartão de benefícios só aparece depois que as cobranças carregam (carregando ou erro das cobranças o escondem); atende o CA3 como escrito.

## Entrega

- Ficha do aluno mostra os benefícios ativos no cartão Financeiro do Resumo e numa seção da aba Financeiro (nome, modalidade, motivo, validade e quem concedeu); encerrado e vencido ficam de fora; sem nenhum, "Nenhum benefício ativo".
- `GET /api/v1/benefits` ganha o filtro opcional `studentId` (UUID), com a mesma permissão, organização e alcance da lista; Professor recebe 403 e Administrador só vê as unidades dele.
- Aba Matrícula vira tabela (cartões abaixo de `sm`), com as ações de cada modalidade no "⋯" (Trocar Turma, Trocar Plano, Conceder Benefício, Transferir, Encerrar em vermelho); o texto do limite de 10 modalidades sai; "Adicionar Modalidade" alinhado à direita.
- Contato do Resumo é cartão igual aos demais; aba e cartão Responsáveis só para menor (já estavam na `dev`, conferidos).
- Verificação: rodada 1 `OK` (estado 688f52ad9701a1f72756955202d298ff52c4a127), com CA1 a CA8 passando. Regressão local: lint, typecheck, build, test:estrutura, vitest das pastas do item (405 passam), `mvnw clean test`, `BenefitListIT` (9 passam), e2e `ficha`, `alunos`, `matricula` (22 passam) e visual dos casos do item (59 passam, 5 instáveis que passaram na repetição).
- Decisões (ver "Decisões" no arquivo): D2 benefícios dentro do cartão Financeiro; D3 "ativo" é a situação `ACTIVE`; D4 tabela por modalidade no lugar dos cartões; D5 fictícios só com `studentId`; D6 "Adicionar Modalidade" continua desabilitado no limite.
- Limitação: `npx vitest related` foi substituído pelas pastas do item (a ficha puxa quase a suíte inteira); a suíte completa do front e o `mvnw verify` completo ficam para o CI.
- Referências visuais regeradas: 34 arquivos em `frontend/visual/referencias` (`ficha-aluno*`, `aluno-encerrar-modalidade`, `-trocar-turma`, `-trocar-plano`, `-transferir-modalidade`), todas da própria ficha e da aba Matrícula, com mudança visual pedida.
