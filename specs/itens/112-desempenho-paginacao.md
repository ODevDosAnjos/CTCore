# 112 · Desempenho e paginação com a organização de referência

Origem: issue #112 (RNF-01, RNF-02, RNF-38). Marco: Atualizações · Funcionalidades.
Tempos: especificar 3 · construir 118 (3 rodadas) · verificar 104 (regressão 93, 3 rodadas) · entregar 5 (2 rodadas)

## 1. Objetivo

Fazer as telas e listas responderem em até 2 segundos com a organização de referência, fechar as listas que ainda carregam tudo (ou cortam em 100 sem avisar) e deixar um script repetível para medir isso antes de cada ida para `main`.

Fora: redesenho de telas; cache novo; teste de carga com usuários simultâneos; medição do tempo de desenho no navegador (mede-se o servidor, ver D4); medição automática no CI em escala cheia.

## 2. Requisitos

- **R1** (RNF-01, RNF-38): existe um script que cria a base de referência (200 organizações; uma delas com 10 unidades, 2.000 alunos e 5 anos de cobranças) num banco separado do de desenvolvimento.
- **R2** (RNF-01, RNF-38): existe um comando que chama as rotas de leitura das telas contra essa base, mostra o tempo de cada uma e falha se alguma passar de 2 s.
- **R3** (RNF-01): com a base de referência, nenhuma rota medida passa de 2 s.
- **R4** (RNF-38): o README diz para rodar a medição antes de ir para `main` quando a publicação mexer em consultas.
- **R5** (RNF-02): o painel do sino e os avisos do Professor trazem 25 notificações e "Ver mais" (D1).
- **R6** (RNF-02): os comprovantes pendentes são paginados no servidor por envio, com o total real (D2).
- **R7** (RNF-02): Recebimentos recebe só os totais, sem a lista de pagamentos (D3).
- **R8** (RNF-02): o histórico da ficha do aluno é paginado no servidor, com total, e filtros e página no endereço (D5).
- **R9** (RNF-02): o Financeiro da ficha do aluno é paginado, e os totais e o "em atraso" consideram todas as cobranças do aluno (D6).

## 3. Critérios de aceite

- **CA1** (R1): banco vazio migrado → rodar o gerador → há 200 organizações, e a de referência tem 10 unidades, 2.000 alunos e cobranças mensais cobrindo 60 meses. Rodar de novo não duplica nem falha.
- **CA2** (R1): o banco `ctcore` de desenvolvimento não muda ao rodar a medição.
- **CA3** (R2): o comando imprime rota, status e tempo; sai com código diferente de zero se houver rota acima de 2 s ou resposta diferente de 200.
- **CA4** (R3): a execução em escala cheia na máquina do item sai com código zero; o resultado fica registrado neste arquivo.
- **CA5** (R4): o README, na seção de revisão e publicação, traz o comando e quando rodá-lo.
- **CA6** (R5): com 60 notificações em 30 dias, abrir o sino mostra 25 e "Ver mais"; tocar traz mais 25, depois 10, e o botão some. O contador continua sendo o total de não lidas.
- **CA7** (R5): `page` ou `size` inválido em `/notifications` devolve 400; vínculo de outra organização não vê nada.
- **CA8** (R6): com mais de 100 comprovantes pendentes, o total é o número de envios, e a última página mostra os mais novos; comprovante de várias cobranças nunca se divide entre páginas.
- **CA9** (R6): Administrador só vê e conta envios das unidades dele.
- **CA10** (R7): a resposta de Recebimentos não tem `payments`; os totais por meio e por quem lançou são os mesmos de antes, inclusive ao filtrar por um meio.
- **CA11** (R8): com 130 entradas, o histórico mostra "1–25 de 130", e a última página traz a mais antiga; área e período filtram no servidor e o total acompanha; recarregar o endereço volta à mesma página e filtros.
- **CA12** (R8): sem acesso ao aluno, ou outra organização, continua 403/404 como hoje; `area` ou `period` desconhecido devolve 400.
- **CA13** (R9): aluno com 130 cobranças, a mais antiga vencida e aberta → o Financeiro pagina (25/50/100) e os cartões "Em aberto", "Em atraso", "Pago no ano", a situação no Resumo e o aviso de cancelamento consideram essa cobrança.
- **CA14** (R9): a página e o tamanho do Financeiro ficam no endereço; trocar de aba não leva a página de uma para a outra.
- **CA15** (R5, R6, R8, R9): telas tocadas mantêm os quatro estados, funcionam a 360 px e passam no axe nos dois temas; textos novos só em i18n.

## 4. Plano técnico

**Dados.** Sem tabela nova. Migração só se a medição (R3) pedir índice: `V<próximo livre>__reference_indexes.sql`.

**Medição (a criar).**
- `infra/scripts/referencia.sql`: gerador com `generate_series`, ids por `md5`, `on conflict do nothing`, só dados fictícios; escala ajustável por `current_setting('perf.…', true)` com os valores de referência como padrão. Contas: Coordenador, Administrador, Professor e um aluno de portal, com os hashes e o segredo de teste de `infra/seed/03-contas.sql` e `25-duas-etapas-local.sql`. Não é arquivo de `infra/seed/` (o seed comum não o aplica).
- `infra/scripts/desempenho.mjs` (Node 24, sem dependência): entra com cada perfil e mede as rotas GET das telas (inícios, alunos, cobranças, em atraso, recebimentos, comprovantes, turmas, professores, planos, agenda, graduações, comunicados, auditoria, e-mails, pedidos, contas a pagar e resumo, busca, notificações, ficha do aluno, portal, plataforma se houver conta), com filtro amplo e última página; 3 chamadas por rota, vale a mediana.
- Banco separado `ctcore_perf` no PostgreSQL do compose: o back-end local sobe com `POSTGRES_DB=ctcore_perf`, depois de `prepare-runtime-db.sh` com a mesma variável.

**Servidor e API** (`docs/openapi.yaml` junto, em todos):
- `notification/Notifications` e `NotificationController`: `page` e `size` (`api/page/PageRequest`); resposta ganha `page`, `size`, `total`. Os grupos Hoje/Semana continuam por item.
- `payment/PaymentProofs.list`: paginar os grupos `(student_id, sent_at)`; `items` traz todos os comprovantes dos grupos da página; `total` conta grupos.
- `payment/DailyReceipts`: somar no banco; tirar `payments`; `byRegistrar[]` ganha `byMethod[{method,count,totalCents}]`.
- `student/StudentController.history` e `StudentRecords.history`: parâmetros `area=FINANCIAL|STUDENTS` e `period=12m|all` (padrão `12m`), com o `Clock` injetado; a área segue os prefixos de hoje (`charge.`, `payment.`, `reminder.` são Financeiro).
- `billing/Charges.list`: com `studentId`, a resposta ganha `studentSummary` (em aberto, em atraso com o vencimento mais antigo, pago no ano no fuso `America/Sao_Paulo`, próximo vencimento), com as mesmas regras de `studentFinancialSummary.ts` e `RecordSummary.tsx`. As vencidas do diálogo de cancelamento vêm de `status=OVERDUE&size=100`.
- Permissão e isolamento não mudam (mesmas rotas e mesmos filtros).

**Interface.**
- `features/notifications/useNotifications.ts`, `NotificationList.tsx` e o painel do sino, `features/portal/TeacherNoticesPage.tsx`: acumular páginas e "Ver mais"; marcar como lida vale nas páginas acumuladas.
- `features/payment-proofs/usePaymentProofs.ts`, `PaymentProofsPage.tsx`: pedir `page`/`size`; o destaque é o primeiro grupo da página 1.
- `features/charges/receiptRows.ts`, `types.ts`: filtro por meio a partir de `byRegistrar[].byMethod`.
- `features/students/RecordHistory.tsx`, `useStudentRecord.ts`: estado no endereço (`useQueryParams`), sem fatiar no cliente.
- `features/students/StudentFinancialTab.tsx`, `RecordSummary.tsx`, `StudentRecordPanel.tsx`, `features/charges/useChargeActions.ts`: página pelo endereço com `ListFooter`/`CanvasPagination`; totais de `studentSummary`.
- `frontend/src/mocks/`: handlers e tipos das cinco rotas.

**Riscos.** A geração em escala cheia produz centenas de milhares de cobranças: tem de rodar em um `insert … select` por tabela. A RLS pode pesar em consultas grandes; a correção é índice começando por `organization_id`, nunca afrouxar a política. A contagem de arquivos passa de 30; fazer por etapas.

### Telas que este item pode mudar

- Painel do sino (moldura da gestão) e Avisos do Professor.
- Comprovantes.
- Recebimentos (mesma aparência).
- Ficha do aluno: abas Resumo, Financeiro e Histórico.
- Outra tela só se a medição mostrar rota acima de 2 s que exija mudança na tela; registrar aqui antes.

## 5. Tarefas

### Etapa 1: medição
- [x] T1 Criar `referencia.sql` e `ReferenceDataIT` (aplica o gerador em escala reduzida duas vezes e confere as contagens; impede que o script envelheça). CA1. Prova: `verify -Dit.test=ReferenceDataIT`.
- [x] T2 Criar `desempenho.mjs` e o passo a passo em `ctcore_perf`; documentar no README. CA2, CA3, CA5. Prova: `node infra/scripts/desempenho.mjs`, e a saída com código diferente de zero usando um limite artificial baixo.

### Etapa 2: listas
- [x] T3 Notificações paginadas e "Ver mais" (servidor, contrato, MSW, telas). CA6, CA7, CA15. Prova: IT de notificações, Vitest do painel, e2e do sino.
- [x] T4 Comprovantes paginados por envio. CA8, CA9, CA15. Prova: IT de comprovantes, `PaymentProofsPage.test.tsx`.
- [x] T5 Recebimentos só com totais. CA10. Prova: IT de `DailyReceipts`, testes de `receiptRows` e `dailyReceipts.msw.test.ts`.

### Etapa 3: ficha do aluno
- [x] T6 Histórico paginado no servidor. CA11, CA12, CA15. Prova: IT do histórico, Vitest de `RecordHistory`.
- [x] T7 Financeiro paginado com `studentSummary`. CA13, CA14, CA15. Prova: IT de cobranças, Vitest da aba e do resumo, e2e da ficha na moldura.

### Etapa 4: medir e ajustar
- [x] T8 Rodar a medição em escala cheia, corrigir o que passar de 2 s (índice ou consulta) e registrar a tabela de tempos aqui. CA4. Prova: `desempenho.mjs` com código zero.
- [x] T9 Nota de versão, se o padrão do repositório pedir para mudança visível, e conferir o contrato (`OpenApiContractTest`, `ContractRoutesTest`, `msw.test.ts`). CA15.

## 6. Decisões

- **D1** (muda o produto). Sino com 25 e "Ver mais". Alternativas: só as 100 mais recentes; como está. Motivo: cada pagamento avisa a gestão e um corte esconderia avisos.
- **D2** (muda o produto). Comprovantes paginados no servidor por envio. Alternativa: manter o teto de 100. Motivo: o RNF-02 pede o total real.
- **D3** (muda o contrato). Recebimentos manda só os totais, com a quebra por meio dentro de cada lançador para o filtro por meio. Alternativa: paginar a lista. Motivo: nenhuma tela exibe a lista.
- **D4**. O limite de 2 s é conferido no tempo de resposta das rotas, local, por script; não no desenho da tela nem no CI. Motivo: é o que o volume de dados afeta, e a escala cheia é cara demais para cada PR. Se estiver errada, falta um teste de navegador sobre a mesma base.
- **D5** (muda o produto). Histórico da ficha passa a mostrar todo o período pedido, não só as 100 entradas mais recentes. Alternativa: manter o teto. Motivo: RNF-02 (total e nada escondido).
- **D6** (muda o produto). Financeiro da ficha paginado, com totais calculados no servidor. Hoje corta em 100 e um aluno com 5 anos e duas modalidades passa disso, podendo aparecer "Em dia" devendo. Alternativa: buscar todas as páginas no cliente (contraria o RNF-02).
- **D7**. Ficam como estão, por serem listas com teto natural: unidades, faixas etárias, administradores, usuários e equipe da plataforma, cupons e avisos; seletores de turma, plano e professor (`size=100`, por unidade); prévia de geração (uma unidade e um mês); financeiro do portal (um aluno e um ano, ou só o aberto); casos de pagamento abertos. Se a medição ou o volume mostrar o contrário, vira achado.
- **Decisões já registradas na issue**: D1 a D3 (comentário de 26/12/2026). D5 e D6 vão em comentário próprio.
- **Suposição**: a máquina local é referência suficiente para o limite; a produção ainda não existe (#192).

## 7. Construção

- T1: `infra/scripts/referencia.sql`, `db/ReferenceDataIT`. `verify -Dit.test=ReferenceDataIT` passou. Em escala cheia: 200 organizações, 2.000 alunos e 150.000 cobranças em 60 meses; rodar de novo não duplica nem falha.
- T2: `infra/scripts/desempenho.mjs`, README ("Medição de desempenho"), `prepare-runtime-db.sh`. Com `LIMITE_MS=50` saiu com código 1; o banco `ctcore` ficou sem tabelas (não foi tocado).
- T3: `notification/`, contrato, MSW, `useNotifications`, `NotificationPanel`, `NotificationList`, `TeacherNoticesPage`. `NotificationsIT`, Vitest do painel e do MSW e `e2e:full -- sino-unidade.spec.ts` passaram.
- T4: `PaymentProofs`, contrato, MSW, tela de Comprovantes. `PaymentProofsIT`, `PaymentProofControllerIT`, Vitest da tela e `e2e:full -- comprovantes.spec.ts` passaram.
- T5: `DailyReceipts`, contrato, MSW, `receiptRows`. `DailyReceipts*IT`, `ChargeRefundIT`, `PaymentDateIT` e os Vitest passaram.
- T6: `StudentRecords`, `StudentController`, contrato, MSW, `RecordHistory`. `StudentRecord*IT` e Vitest passaram.
- T7: `Charges` (`studentSummary`), contrato, MSW, aba Financeiro, Resumo e ficha. `Charges*IT`, Vitest de `features/students` e `features/charges` (596 testes com os do MSW) e `e2e:full -- ficha.spec.ts` passaram.
- T8: consultas ajustadas, sem índice nem migração: Início do Coordenador e do Administrador (32 s e 24 s antes, menos de 1 s depois), última página de E-mails e de Cobranças (3 s) e lista de Alunos na página 20 (2,3 s). Medição final em base nova: código 0, todas as rotas em até 2.000 ms (tabela abaixo).
- T9: `OpenApiContractTest`, `ContractRoutesTest` e `msw.test.ts` passaram. Sem nota em Novidades: o repositório só tem nota para função nova.

Últimas conferências: `npm run lint` e `npm run typecheck` sem erro.

Não rodou: `mvnw test`, `build`, `test:estrutura` e o visual (são da verificação). `vitest related` dos arquivos da etapa 2 puxava quase a suíte inteira e foi encerrado; no lugar rodaram as pastas das funções alteradas.

Arquivos alterados contra `origin/dev`: 53 (só para medir).

Desvios:
- Os Inícios e as listas de E-mails, Cobranças e Alunos não estavam no plano; entraram porque a medição passou de 2 s. Nenhuma tela mudou por isso.
- `prepare-runtime-db.sh` passou a repassar `POSTGRES_DB` ao container: sem isso o banco `ctcore_perf` não recebia o papel operacional.
- A medição do Professor cobre Início, Agenda e notificações (`/students` e `/classes` dão 403 a ele nessa base).
- Testes da lista de pagamentos de Recebimentos foram trocados por conferência de totais, porque a lista saiu da resposta (D3); o caso da referência "modalidade e mês" dessa lista foi removido.
- Histórico: sem ação nos últimos 12 meses, a tela faz um segundo pedido (`period=all`) para separar "nenhum registro" de "filtro sem resultado".

### Tempos da medição final (ms)

| Perfil | Rota | ms |
| --- | --- | --- |
| coordenador | `/auth/session` | 50 |
| coordenador | `/permissions` | 34 |
| coordenador | `/home/coordinator` | 756 |
| coordenador | `/home/getting-started` | 70 |
| coordenador | `/units` | 137 |
| coordenador | `/notifications/unread-count` | 36 |
| coordenador | `/charges/overdue` | 91 |
| coordenador | `/billing/daily-receipts?unitId={id}&from=2025-12-27&to=2026-12-27` | 77 |
| coordenador | `/billing/payment-cases` | 46 |
| coordenador | `/classes` | 137 |
| coordenador | `/plans/summary` | 60 |
| coordenador | `/agenda?from=2026-12-27&to=2027-01-02` | 76 |
| coordenador | `/graduations/options` | 39 |
| coordenador | `/audit/filters` | 55 |
| coordenador | `/payables/summary` | 211 |
| coordenador | `/search?q=Aluno` | 1109 |
| coordenador | `/students/{id}/record` | 69 |
| coordenador | `/students/{id}/enrollment` | 45 |
| coordenador | `/students/{id}/graduations` | 44 |
| coordenador | `/charges?studentId={id}&size=25` | 504 |
| coordenador | `/modalities` | 33 |
| coordenador | `/subscription` | 40 |
| coordenador | `/notifications?page=1&size=100` | 46 |
| coordenador | `/notifications?page=20&size=100` | 289 |
| coordenador | `/students?page=1&size=100` | 735 |
| coordenador | `/students?page=20&size=100` | 770 |
| coordenador | `/students?q=sintetico&page=1&size=100` | 779 |
| coordenador | `/students?q=sintetico&page=20&size=100` | 745 |
| coordenador | `/charges?page=1&size=100` | 816 |
| coordenador | `/charges?page=1500&size=100` | 872 |
| coordenador | `/charges?sort=student,asc&page=1&size=100` | 707 |
| coordenador | `/charges?sort=student,asc&page=1500&size=100` | 1220 |
| coordenador | `/charges/overdue?sort=student,asc&page=1&size=100` | 70 |
| coordenador | `/charges/overdue?sort=student,asc&page=8&size=100` | 71 |
| coordenador | `/payment-proofs?page=1&size=100` | 535 |
| coordenador | `/payment-proofs?page=4&size=100` | 204 |
| coordenador | `/teachers?page=1&size=100` | 38 |
| coordenador | `/plans?page=1&size=100` | 60 |
| coordenador | `/graduations?page=1&size=100` | 42 |
| coordenador | `/announcements?page=1&size=100` | 39 |
| coordenador | `/announcements?page=5&size=100` | 32 |
| coordenador | `/audit?page=1&size=100` | 44 |
| coordenador | `/audit?page=605&size=100` | 81 |
| coordenador | `/emails?page=1&size=100` | 317 |
| coordenador | `/emails?page=200&size=100` | 360 |
| coordenador | `/portal-requests?page=1&size=100` | 38 |
| coordenador | `/payables?page=1&size=100` | 52 |
| coordenador | `/payables?page=30&size=100` | 47 |
| coordenador | `/students/{id}/history?period=all&page=1&size=100` | 27 |
| coordenador | `/students/{id}/history?period=all&page=5&size=100` | 33 |
| coordenador | `/students/{id}/emails?page=1&size=100` | 341 |
| administrador | `/home/administrator` | 394 |
| administrador | `/charges/overdue` | 56 |
| administrador | `/students/birthdays` | 54 |
| administrador | `/notifications?page=1&size=100` | 47 |
| administrador | `/notifications?page=20&size=100` | 39 |
| administrador | `/students?page=1&size=100` | 583 |
| administrador | `/students?page=10&size=100` | 583 |
| administrador | `/charges?page=1&size=100` | 450 |
| administrador | `/charges?page=780&size=100` | 536 |
| administrador | `/payment-proofs?page=1&size=100` | 383 |
| administrador | `/payment-proofs?page=2&size=100` | 145 |
| professor | `/home/teacher` | 40 |
| professor | `/agenda?from=2026-12-27&to=2027-01-02` | 46 |
| professor | `/notifications` | 25 |
| aluno | `/portal/shell` | 75 |
| aluno | `/portal/students` | 43 |
| aluno | `/portal/home` | 100 |
| aluno | `/portal/finance` | 482 |
| aluno | `/portal/announcements` | 93 |
| aluno | `/portal/schedule` | 63 |
| aluno | `/portal/info` | 61 |
| plataforma | `/platform/overview` | 60 |
| plataforma | `/platform/organizations?page=1&size=100` | 158 |
| plataforma | `/platform/organizations?page=2&size=100` | 126 |

### Correção da rodada 1

Causa da rodada: `produto` (achados 1 a 3) e `especificação` de teste (achado 4, relógio). Tempo desta correção: cerca de 15 min.

- Achado 1 (rodapé de Comprovantes): o total continua sendo o número de envios do servidor (CA8). O comprovante em destaque entra na contagem, por isso "1–4 de 4" com 3 linhas na tabela; sem mudança de código. Mudança visual declarada: regeradas `cobrancas-conferencia` e `cobrancas-conferencia-janela` (1440, claro e escuro); só o rodapé mudou (conferido no claro).
- Achado 2 (Financeiro da ficha): regerada `ficha-aluno-financeiro` (1440, claro e escuro); só entrou o rodapé de paginação (R9), conferido no claro.
- Achado 3 (datas do Histórico): datas fixas de volta em `mocks/handlers.ts`, sem regerar `ficha-aluno-historico`; relógio fixo em `RecordHistory.test.tsx`, `studentRecord.msw.test.ts` e `e2e/ficha.spec.ts` (o teste visual já usa `setFixedTime`).
- Achado 4: `StudentRecordIT` com `Clock` fixo.

Provas: `vitest run` de `RecordHistory`, `StudentRecordPanel` e MSW (`studentRecord`, `studentEdit`, `graduations`, `msw`): 94 de 94. `verify -Dit.test=StudentRecordIT`: 8 de 8. `npm run e2e:full -- ficha.spec.ts`: 8 de 8. `lint` e `typecheck` sem erro. `test:visual:docker -g "cobrancas-conferencia|cobrancas-recebimentos|ficha-aluno"` sem `--update-snapshots`: 76 de 76.

### Correção da entrega

Causa: `produto` (CI do PR #1250). Tempo: cerca de 3 min.

- gitleaks (`security`): falso positivo (segredo TOTP fictício do seed local). Fingerprint do commit 6fb89c1a no `.gitleaksignore`; `gitleaks:allow` na linha de `infra/scripts/desempenho.mjs`, para o commit de squash não acusar de novo na `dev`.
- `fumaca/contrato.test.ts` (`frontend`): os exemplos de `GET /notifications` ganharam `page`, `size` e `total`. `vitest run fumaca/contrato.test.ts`: 4 de 4; `lint` e `typecheck` sem erro.
- `ConfirmEmailLinkPage.test.tsx` "#1199 CA3": instável e fora do diff, sem mudança.
- Não rodou: gitleaks local (não instalado); a prova é o job `security` do CI.

## 8. Verificação

### Rodada 1 — CORRIGIR_CODIGO — 976f3e05690ab07b7ddcebad59fdc279c95b238c

| Critério | Status | Evidência |
| --- | --- | --- |
| CA1 | PASSOU | Em `ctcore_perf`: 200 organizações; referência com 10 unidades, 2.000 alunos, 60 meses, 150.000 cobranças. `ReferenceDataIT` roda o gerador duas vezes |
| CA2 | PASSOU | `ctcore` com as mesmas contagens antes e depois (3 organizações, 5 cobranças, 6 alunos) |
| CA3 | PASSOU | `desempenho.mjs` imprimiu rota, status e tempo; saiu 1 com rotas acima de 2 s e 0 sem elas |
| CA4 | PASSOU | Execução sem outra carga: código 0, maior tempo 996 ms. A 1ª execução, junto com visual e Vitest, teve 17 rotas acima de 2 s (até 7,5 s); não vale como medida |
| CA5 | PASSOU | README, "Revisão e publicação semanal" (passo 5) e "Medição de desempenho" |
| CA6 | PASSOU | `NotificationsIT` e `NotificationPanel.test.tsx` |
| CA7 | PASSOU | `NotificationsIT` (400 e outra organização) |
| CA8 | PASSOU | `PaymentProofsIT.pagesBySubmission` |
| CA9 | PASSOU | `PaymentProofsIT` (Administrador vê e conta só as unidades dele) |
| CA10 | PASSOU | `DailyReceiptsIT`, `receiptRows.test.ts`, `dailyReceipts.msw.test.ts` |
| CA11 | PASSOU | `StudentRecordIT.historyFilters` e `RecordHistory.test.tsx` |
| CA12 | PASSOU | `StudentRecordIT`, `StudentRecordTeacherIT` |
| CA13 | PASSOU | `ChargesIT.studentSummary`, `StudentFinancialTab.test.tsx`, `RecordSummary.test.tsx` |
| CA14 | PASSOU | `StudentFinancialTab.test.tsx` |
| CA15 | PASSOU | e2e das telas (26 de 26, com 360 px e axe), textos novos em `pt-BR.json`. As divergências visuais estão nos achados |

Comandos:
- `npm run lint`, `typecheck`, `build`, `test:estrutura`: código 0.
- `mvnw verify -Djacoco.skip=true` com os IT do item e os de Início, Alunos, selos e E-mails: 380 unitários e 124 de integração, 0 falhas.
- `npx vitest related` puxou quase a suíte inteira e parou no limite de 20 min (saída 124). No lugar: `vitest run` das pastas do item e dos testes do MSW: 626 de 627; falhou `ConfirmEmailLinkPage.test.tsx` "#1199 CA3: link vencido reenvia de verdade...", também sozinho dentro dessa seleção. O item não toca `features/signup` nem a parte de cadastro do MSW; não foi provado numa `dev` limpa e não há issue aberta.
- `npm run e2e:full -- comprovantes ficha sino-unidade cobrancas professor-moldura`: 26 de 26.
- `test:visual:docker -g "notificacoes|professor-avis|cobrancas-conferencia|cobrancas-recebimentos|ficha-aluno|aluno-..."`: 110 passaram, 10 falharam: `cobrancas-conferencia` 1440 claro e escuro; `cobrancas-conferencia-janela` 1440 claro e escuro; `ficha-aluno-financeiro` 1440 claro e escuro; `ficha-aluno-historico` 1440 e 390, claro e escuro.
- `desempenho.mjs` em `ctcore_perf` (o banco ficou criado no volume local).

Achados obrigatórios (todos de código):

1. **Comprovantes, rodapé conta o destaque.** `frontend/src/features/payment-proofs/PaymentProofsPage.tsx`, `fetchPage`. Esperado: a referência ("1–3 de 3") ou mudança visual declarada. Observado: "1–4 de 4" com 3 linhas na tabela (4 casos visuais). Corrigir sem quebrar a paginação: subtrair 1 só na página 1 esconde o último envio quando o total é 26, 51... Recomendado: manter o total de envios do servidor (CA8), registrar aqui que o destaque entra na contagem e regerar só `cobrancas-conferencia` e `cobrancas-conferencia-janela`.
2. **Ficha, Financeiro sem referência nova.** O rodapé de paginação é mudança pedida (R9), mas `ficha-aluno-financeiro` não foi regerada (2 casos falham). Corrigir: `npm run test:visual:docker -- --update-snapshots -g "ficha-aluno-financeiro"` e conferir que só o rodapé mudou.
3. **Ficha, Histórico com datas trocadas.** `frontend/src/mocks/handlers.ts`, rota `/students/:id/history`: `ago(32..30)` com `Date.now()` mudou as datas mostradas (10 e 11/01/2026 viraram 27 a 29/09/2026; 4 casos). Não é mudança pedida. Corrigir: voltar as datas fixas no MSW, sem regerar, e fixar o relógio nos testes que dependem do filtro de 12 meses (`vi.setSystemTime`, `page.clock.install`), porque 10/01/2026 sai da janela real em 10/01/2027.
4. **Teste novo sem relógio fixo.** `StudentRecordIT.historyFilters` usa `OffsetDateTime.now(ZoneOffset.UTC)` (AGENTS.md, "Testes e relógio"). Corrigir: `Clock` fixo no IT e instantes relativos a ele.

Sugestões:
- Sem teste do aviso de cancelamento com as vencidas de `status=OVERDUE` (`useStudentOverdue`).
- `?financeiro.pagina=99` mostra "sem cobranças" na aba Financeiro; o Histórico já volta à página 1.
- Falha ao tocar "Ver mais" não mostra nada.

Resultado: `CORRIGIR_CODIGO`.

### Rodada 2 — OK — 2ec1f2781c3593a839f4d2ffeb761d5f9ceb7fb8

Achados da rodada 1:

| Achado | Situação | Evidência |
| --- | --- | --- |
| 1. Rodapé de Comprovantes | Corrigido | Total por envios mantido (CA8), declarado em "Correção da rodada 1"; referências `cobrancas-conferencia` e `-janela` conferidas na imagem ("1–4 de 4": destaque e 3 linhas) e passam no visual |
| 2. Financeiro sem referência nova | Corrigido | Imagem conferida (rodapé de paginação); `ficha-aluno-financeiro` passa |
| 3. Datas do Histórico | Corrigido | Datas fixas no MSW; `ficha-aluno-historico` passa sem regerar; relógio fixo nos testes que dependem dos 12 meses |
| 4. Relógio no `StudentRecordIT` | Corrigido | `Clock` fixo; sem `now()` do sistema no diff |

| Critério | Status | Evidência |
| --- | --- | --- |
| CA1 a CA4 | PASSOU | `ReferenceDataIT` de novo; a medição é mantida da rodada 1 (nenhum código de produção do back-end mudou) |
| CA5 | PASSOU | Mantido da rodada 1 |
| CA6 a CA10 | PASSOU | IT e Vitest do item de novo |
| CA11, CA12 | PASSOU | `StudentRecordIT`, `RecordHistory.test.tsx`, MSW |
| CA13, CA14 | PASSOU | `ChargesIT`, `StudentFinancialTab.test.tsx`, `RecordSummary.test.tsx` |
| CA15 | PASSOU | e2e 26 de 26; visual das telas do item 144 de 144 |

Comandos:
- `npm run lint`, `typecheck`, `build`, `test:estrutura` (1057 testes): código 0.
- `mvnw verify -Djacoco.skip=true -Dit.test='*Charge*IT,ReferenceDataIT,Notification*IT,DailyReceipts*IT,PaymentProof*IT,PaymentDateIT,Student*IT,*Home*IT,Email*IT'`: 380 unitários e 383 de integração, 0 falhas.
- `vitest run` de `features/{notifications,payment-proofs,charges,students,portal,signup}` e `mocks`: 1535 de 1536. A falha é `ConfirmEmailLinkPage.test.tsx` "#1199 CA3: link vencido reenvia de verdade..." (`features/signup`, sem diff do item). Sozinho o arquivo deu 12 de 13 e, na repetição, 13 de 13: teste instável (AGENTS.md, "Autonomia" 3); anotar no PR. Sem issue aberta encontrada na busca.
- `npm run e2e:full -- comprovantes.spec.ts ficha.spec.ts sino-unidade.spec.ts cobrancas.spec.ts professor-moldura.spec.ts`: 26 de 26.
- `npm run test:visual:docker -- -g "notificacoes|professor-avis|cobrancas-conferencia|cobrancas-recebimentos|ficha-aluno|aluno-" --workers=2`, sem `--update-snapshots`: 144 passaram (`cobrancas-conferencia`, `cobrancas-conferencia-janela`, `ficha-aluno-financeiro` e `ficha-aluno-historico` incluídos).

Achados obrigatórios: nenhum.

Sugestões (as três da rodada 1 continuam).

A `dev` avançou um commit só de `AGENTS.md` (#1248), sem efeito no código do item.

Resultado: `OK`.

### Rodada 3 — OK — 655570244509d15aee8e024a72c79cbf2d9a6359

Depois do PR #1250 (CI vermelho em `security` e `frontend`). Desde a rodada 2, fora este arquivo e o `AGENTS.md` da `dev` (#1248), mudaram só `.gitleaksignore`, o comentário `gitleaks:allow` em `desempenho.mjs` e os exemplos de `frontend/fumaca/contrato.test.ts`; nenhum código de produto.

| Critério | Status | Evidência |
| --- | --- | --- |
| CA1 | PASSOU | `ReferenceDataIT` de novo |
| CA2 a CA5 | PASSOU | Mantido da rodada 1 (medição e README sem mudança; em `desempenho.mjs` só um comentário) |
| CA6 a CA14 | PASSOU | IT e Vitest do item de novo |
| CA15 | PASSOU | e2e 26 de 26; visual das telas do item 144 de 144 |

Correção da entrega conferida:
- `.gitleaksignore`: o commit `6fb89c1a` existe e o fingerprint traz o arquivo, a regra e a linha acusados no CI; o valor é o mesmo de `infra/seed/25-duas-etapas-local.sql`. gitleaks não rodou local (não instalado): a prova é o job `security` do CI.
- `fumaca/contrato.test.ts`: só entram `page`, `size` e `total`; as mensagens esperadas não mudaram; passa.

Comandos:
- `npm run lint`, `typecheck`, `build`, `test:estrutura` (1057 testes): código 0.
- `mvnw verify -Djacoco.skip=true -Dit.test='*Charge*IT,ReferenceDataIT,Notification*IT,DailyReceipts*IT,PaymentProof*IT,PaymentDateIT,Student*IT,*Home*IT,Email*IT'`: 380 unitários e 383 de integração, 0 falhas.
- `vitest run fumaca/contrato.test.ts` e pastas `features/{notifications,payment-proofs,charges,students,portal,signup}` e `mocks`: 1539 de 1540. A falha é `ConfirmEmailLinkPage.test.tsx` "#1199 CA3: link vencido reenvia de verdade...". O arquivo sozinho, 8 vezes: nesta branch 4 falharam; numa cópia limpa de `origin/dev` (`git archive`, 3165e2bb) 2 falharam. Instável que se repete sem o diff do item: não é achado; já registrado na #1249.
- `npm run e2e:full -- comprovantes.spec.ts ficha.spec.ts sino-unidade.spec.ts cobrancas.spec.ts professor-moldura.spec.ts`: 26 de 26.
- `npm run test:visual:docker -- -g "notificacoes|professor-avis|cobrancas-conferencia|cobrancas-recebimentos|ficha-aluno|aluno-" --workers=2`, sem `--update-snapshots`: 144 passaram.

Achados obrigatórios: nenhum. Sugestões: as três da rodada 1 continuam. A #1249 está só com `técnica`: como a falha reprova o `frontend` do CI, cabe pôr `liberada` e `urgente` ("Autonomia", regra 6).

Resultado: `OK`.

## 9. Entrega

**O que muda.** Sino e avisos do Professor com 25 notificações e "Ver mais"; comprovantes paginados por envio; Recebimentos só com totais; Histórico e Financeiro da ficha paginados no servidor; consultas lentas ajustadas (Inícios, E-mails, Cobranças, Alunos), sem migração; script que cria a base de referência e comando que mede as rotas (README).

**Verificação.** Rodada 3 OK (depois da correção do CI): `lint`, `typecheck`, `build`, `test:estrutura`, IT do item, Vitest das pastas do item, e2e 26 de 26, visual das telas do item 144 de 144; medição em escala cheia sem rota acima de 2 s. A `dev` trouxe depois só o `AGENTS.md` (#1248), sem código: a regressão não foi repetida. Na rodada 3: e2e 26 de 26 e visual das telas do item 144 de 144.

**Decisões.** D1 a D6 (seção 6), já comentadas na issue.

**Referências visuais regeradas.** `cobrancas-conferencia` e `cobrancas-conferencia-janela` (1440, claro e escuro): o rodapé passa a contar o total de envios, com o destaque. `ficha-aluno-financeiro` (1440, claro e escuro): entrou o rodapé de paginação.

**Limitações.** A medição é do tempo do servidor, local, não do CI. `ConfirmEmailLinkPage.test.tsx` "#1199 CA3" é instável, fora do diff, e também falha numa cópia limpa da `dev` (#1249). Sugestões da verificação não tratadas: sem teste do aviso de cancelamento com vencidas; `?financeiro.pagina=99` mostra lista vazia; falha no "Ver mais" não mostra mensagem.

**CI do PR #1250 (commit 8a2a5520): falhou; corrigido depois (seção 7, "Correção da entrega").** `backend`, `e2e`, `smoke`, imagens e visual (suíte inteira) passaram.

- `security`: gitleaks `generic-api-key` em `infra/scripts/desempenho.mjs:13` (commit 6fb89c1a). Falso positivo: é o segredo TOTP fictício de `infra/seed/25-duas-etapas-local.sql`. Correção: registrar o fingerprint `6fb89c1a5e1adff78ffb7ac085efd85dd852f1e4:infra/scripts/desempenho.mjs:generic-api-key:13` no `.gitleaksignore`, com o motivo.
- `frontend`, `fumaca/contrato.test.ts` (2 casos): o exemplo de resposta de `GET /notifications` não tem `page`, `size` e `total`, agora obrigatórios no contrato. Causa: o item. CI pegou o que o local não pegou: teste de `frontend/fumaca/` afetado por mudança no `docs/openapi.yaml`.
- `frontend`, `ConfirmEmailLinkPage.test.tsx` "#1199 CA3": instável já visto na verificação, fora do diff; repetir o job depois da correção e, se falhar de novo, abrir issue `técnica`.
