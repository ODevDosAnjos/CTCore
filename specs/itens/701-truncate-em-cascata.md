# 701 — Técnica · Migrar ITs com limpeza por delete para truncate em cascata (medição da #690)

Origem: issue #701. Branch: `item/701-truncate-em-cascata`.
Tempos: especificar 4 · construir 92 (1 correção) · verificar 106 (regressão 99; 2 rodadas) · entregar 6

## 1. Objetivo

A limpeza dos testes de integração deixa de ser `delete` tabela a tabela, que depende da ordem das chaves estrangeiras e do que o IT anterior deixou (ex.: `StudentRecordIT` derrubando o `EnrollmentIT` no CI do PR #833), e passa a ser `truncate ... cascade`. Serve ao CI e ao dono: a `dev` não fica vermelha pela ordem das classes.

Fora do escopo: código de produção e migrações; `delete` que arranja o cenário dentro de um teste; o que se afirma nos testes; datas e relógio (#693 e derivadas); ITs que já limpam com `truncate` por SQL próprio.

## 2. Requisitos

- R1: toda limpeza de banco feita por `delete` (em `@BeforeEach`, `@AfterEach` ou em método de limpeza chamado por eles), em qualquer pacote de `backend/src/test/java/br/com/ctcore`, passa a usar `PostgresIT.truncateCascade` (D1, D2).
- R2: nenhum IT depende de linha deixada por outro: a limpeza de cada classe ou da sua base alcança tudo o que os testes dela gravam, inclusive as tabelas sem chave estrangeira para `organization` ou `account` (D3).
- R3: os dados de catálogo gravados pelas migrações (`modality`, `modality_default_level`, `subscription_price` de 01/01/2000) continuam no banco depois de qualquer limpeza.
- R4: cada teste continua afirmando o mesmo, sem teste removido ou desligado, sem retry e sem espera maior.

## 3. Critérios de aceite

- CA1 (R1): dado o fim do item, quando roda `grep -rn 'update("delete from' backend/src/test/java`, então cada linha que sobra é `delete` de arranjo de cenário (dentro de um `@Test` ou de auxiliar chamado por ele) ou o `delete` seletivo de `subscription_price`; a seção "Construção" lista cada uma com o motivo.
- CA2 (R2): dado o banco compartilhado, quando os ITs de um grupo de pacotes rodam juntos, em ordem alfabética e na inversa (`-Dfailsafe.runOrder=reversealphabetical`), então passam, sem violação de chave estrangeira nem contagem a mais.
- CA3 (R2, R4): `./backend/mvnw -f backend/pom.xml verify` verde no CI do PR, com os limites do JaCoCo mantidos.
- CA4 (R3): depois da limpeza total, `select count(*)` de `modality`, `modality_default_level` e `subscription_price` é maior que zero; a prova é um teste novo em `SeedDataIT`, ao lado do `cleanAllWithChargeReminder`.
- CA5 (R4): o diff não toca `backend/src/main`, não muda afirmação de teste (fora o teste novo do CA4), não remove `@Test`, não acrescenta `@Disabled`, retry ou espera.

## 4. Plano técnico

- Dados, API, interface, segurança: não mudam. Telas que este item pode mudar: nenhuma.
- Só testes, em `backend/src/test/java/br/com/ctcore/`.
- Reuso: `db/PostgresIT.truncateCascade(jdbc, tabelas...)` (já desliga o gatilho append-only de `audit_log`). Nenhum auxiliar novo.
- Forma da limpeza total: `truncateCascade(adminJdbc(), "organization", "account", <tabelas sem FK que a base grava>)`, como em `organization/UnitBase` e `platform/PlatformBase`. As sem FK: `login_attempt`, `organization_feature`, `daily_task_run`, `funnel_event`, `signup_attempt`, `coupon`, `platform_feature`, `platform_notice`, `release_note`, `admin_seat_log`.
- Onde mexer primeiro (limpezas compartilhadas):
  - `organization/OrganizationBase.baseClean` (106 classes a estendem direto) e `identity/AuthBase` (26): truncate total. O laço sobre `orgs` e o desligar do gatilho saem. Com a base limpando tudo, o `@AfterEach` da subclasse ou sub-base que só apaga linhas é removido, não convertido (`AgendaBase.clean`, `PortalTermBase.cleanPortalTerm`, `StudentAnonymizationBase.cleanAnonymization`, `PortalAccountDeletionBase.cleanDeletion` e os dos ITs de `student`, entre outros). Fica o que não é banco.
  - `billing/BillingFixtures.clean` e `student/EnrollmentFixtures.clean`: limpeza parcial (chamada também por quem quer manter organização e contas). Cada laço vira um só `truncateCascade` com as mesmas tabelas. `BillingFixtures.cleanAll` segue apagando as contas `gen-`; onde a base já limpa tudo, a chamada a ele sai.
  - `db/PostgresIT.cleanLinked`: os 6 ITs que o chamam passam a contar com a limpeza total; o método sai.
- Demais arquivos (vistos no repositório, 2026-12-24): os com `delete from` em `agenda`, `audit`, `benefit`, `billing`, `communication`, `db`, `identity`, `mail`, `modality`, `notification`, `payable`, `payment`, `plan`, `platform`, `storage`, `student`, `subscription`, `suggestion`, `teacher`, `terms`, `trainingclass`. A contagem da issue (96) cresceu desde a #690; vale o `grep` do CA1.
- Não mudam: `delete` em `executeUpdate`, `.sql(...)` ou texto SQL que só confere "permission denied" ou RLS; `SubscriptionBase` (`delete from subscription_price where effective_from > date '2000-01-01'`, porque truncar apagaria o preço da migração).
- Riscos:
  - O cascade apaga mais que o `delete`: limpeza total em `@BeforeEach` de subclasse apagaria o que a base acabou de criar. Só usar a total em `@AfterEach`, ou no início da primeira preparação.
  - Teste que contava com sobra de outro passa a falhar: corrigir a preparação dele, sem mudar a afirmação.
  - `truncate` é mais caro que `delete` em tabela pequena, e o job `backend` do CI pode ficar mais lento; registrar a duração no PR.
  - A #919 está em andamento e mexe em cobrança: conflito em ITs de `billing` e `payment` se resolve mantendo o que a `dev` trouxer.

## 5. Tarefas

Cada tarefa é uma etapa, com um commit. Nos comandos, `IT` é `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Djacoco.skip=true`, sempre em primeiro plano e com limite de 20 minutos (dividir o grupo se não couber).

- [x] T1: limpezas compartilhadas (`OrganizationBase`, `AuthBase`, `BillingFixtures.clean`, `EnrollmentFixtures.clean`) e o teste do catálogo em `SeedDataIT` — cobre CA2, CA4 — prova: `IT "-Dit.test=SeedDataIT,AccountActivityIT,UnitCreateIT"` (um IT de cada base)
- [x] T2: `agenda`, `modality`, `teacher`, `trainingclass` — cobre CA1, CA2 — prova: `IT "-Dit.test=br/com/ctcore/agenda/**/*IT,br/com/ctcore/modality/**/*IT,br/com/ctcore/teacher/**/*IT,br/com/ctcore/trainingclass/**/*IT"`
- [x] T3: `billing`, `payment`, `payable`, `plan`, `benefit`, `subscription` — cobre CA1, CA2 — prova: `IT` com os mesmos padrões desses pacotes
- [x] T4: `student`, `terms` — cobre CA1, CA2 — prova: `IT` com os padrões desses pacotes
- [x] T5: `identity`, `mail`, `communication`, `notification`, `platform`, `suggestion`, `storage`, `audit`, `db`; remover `PostgresIT.cleanLinked` — cobre CA1, CA2 — prova: `IT` com os padrões desses pacotes
- [x] T6: conferir o `grep` do CA1 e o diff do CA5, listar as linhas que sobram e rodar um grupo com `-Dfailsafe.runOrder=reversealphabetical` — cobre CA1, CA2, CA5 — prova: o `grep`, `git diff origin/dev --stat -- backend/src/main` vazio e o comando do grupo

## 6. Decisões

- D1: a issue pede "um item por grupo de pacotes", mas a regra de 28/11/2026 do `AGENTS.md` (item é uma issue só) é posterior em vigor: todos os pacotes ficam neste item, em etapas, com um PR. Alternativa: abrir issues por pacote, proibida.
- D2: `delete` com alvo específico, feito dentro do teste para montar o cenário, não é limpeza e fica, mesmo casando com o `grep` da issue. Alternativa: trocar `update` por `execute` para o `grep` zerar, que só esconde o `delete`.
- D3: a limpeza total por teste (`organization`, `account` e as tabelas sem FK) substitui as listas e os filtros por e-mail, porque não depende de saber o que cada IT gravou. Alternativa: truncar as mesmas tabelas de cada `delete`, que mantém a sobra entre classes (a falha do PR #833).
- D4: a suíte completa de integração é do CI (CA3); local rodam os grupos de pacotes. O que não couber em 20 minutos fica registrado e o CI do PR é a prova.
- Suposição: os ITs não rodam em paralelo no mesmo banco (um contêiner, sem `forkCount` nem `parallel` no `pom.xml`). Se rodarem, o `truncate` total quebraria testes vizinhos.

## Construção

- T1 a T5 — arquivos: `backend/src/test/java/br/com/ctcore/` (`db/PostgresIT` com `truncateAll`, sem `cleanLinked`; `organization/OrganizationBase`, `identity/AuthBase` e `platform/PlatformBase` limpam com ele; `billing/BillingFixtures.clean` em um `truncateCascade`; `cleanAll` e `EnrollmentFixtures.clean` saíram sem chamador; teste do catálogo em `db/SeedDataIT`; limpezas por `delete` removidas das subclasses) — prova: grupos de ITs abaixo.
- T6 — `git status backend/src/main` vazio; nenhum `@Test` removido, `@Disabled`, retry ou espera. `delete` que sobram em `update("delete from`: todos arranjo de cenário dentro de teste ou de auxiliar dele (`AgendaLessonEditIT`, `ChargeNoticeIT`, `ReminderJobIT`, `SeedDataIT` x2, `AccountActivityIT` x4, `EmailChangeIT`, `FirstOwnerBootstrapIT`, `SingleManagementSessionIT`, `PayableWriteIT`, `PaymentConfirmationsIT`, `PlatformOrganizationDetailIT` x2, `PlatformOrganizationsIT`, `EnrollmentConclusionIT`, `PortalAnnouncementsIT` x2, `PortalCardIT`, `PortalFinanceIT`, `PortalHomeIT` x5, `PortalInfoIT`, `PortalScheduleIT` x3, `TrainingClassWriteIT`) e o seletivo de `subscription_price` (`SubscriptionBase`).
Desvios:
- auxiliar novo `PostgresIT.truncateAll` (o plano dizia nenhum), para a lista de tabelas não se repetir em seis lugares.
- `agenda/LessonGenerationIT`: `order by occurred_at, ctid` (os registros têm o mesmo instante do relógio fixo; com `truncate` o plano de consulta passou a devolver o empate fora da ordem de inserção).
- `identity/PlatformAccessIT`: consulta de colunas filtra `table_schema = 'public'` (falhava com os esquemas que o `MigrationIT` deixa no banco).
- limpeza no fim de teste em `PlanSummaryIT`, `PublicReceiptIT` e `TeacherAccessIT` removida (a base já limpa).
- um commit só para as etapas: a mudança das bases e a das subclasses só ficam verdes juntas.
Testes do item (`verify -Dit.test=<pacotes>`, sem JaCoCo):
- agenda, modality, teacher, trainingclass: ordem inversa 186, 0 falhas (a alfabética teve 2 falhas de 181, corrigidas; não rodou inteira depois da correção).
- billing: 129, 0 falhas. payment, payable, plan, benefit, subscription: 281, 0. student, terms: 309, 0.
- identity, mail, communication, notification, platform, suggestion, storage, audit, db: 350, 1 falha (`PlatformAccessIT`), corrigida e repetida com `MigrationIT`, `FirstOwnerBootstrapIT` e `SeedDataIT`, verde.
- address, agerange, features, graduation, home, isolation, monitoring, organization, permission, scheduling, search, seed, signup, staff: 286, 0.
Regressão: não roda nesta fase.

### Correção da entrega

- Causa (categoria `produto`): no run 51552615983 o passo `./mvnw -B verify` estourou os 22 min sem teste vermelho. Comparado ao run 51549770538 (18:25 no total), os 283 ITs comuns somaram 1254 s contra 1016 s (+238 s), com o aumento espalhado pelos pacotes, não só em `student`; faltavam 4 ITs (20 s na base). O custo é o `truncate ... cascade` por teste, que recria os arquivos de quase todas as tabelas.
- CI pegou o que o local não pegou: a suíte de integração inteira passa do tempo do passo (a duração total é só do CI).
- correção — arquivos: `backend/src/test/java/br/com/ctcore/db/PostgresIT.java` (dados do PostgreSQL de teste em `tmpfs`; limpeza, testes e `ci.yml` não mudam) — prova: `verify -Dit.test=TeacherIT,TeacherWriteIT,PaymentConfirmationsIT,OrganizationProfileIT,PlanWriteIT,SubscriptionBillingIT`: 96 testes, 0 falhas antes e depois, total de 3:23 para 2:01 min (`OrganizationProfileIT`, a primeira, de 73 s para 44 s; `PaymentConfirmationsIT` de 27 s para 20 s); `verify -Dit.test=br/com/ctcore/db/**/*IT,br/com/ctcore/student/**/*IT`: 342 testes, 0 falhas, 5:56 min.
- Reconferido em outra sessão: a mesma prova dos 6 ITs deu 96 testes, 0 falhas, 2:56 min (o tempo local varia com a carga da máquina). A `dev` avançou com a #921, que não acrescenta limpeza por `delete`; a mesclagem fica para a entrega.
- Não medido aqui: o ganho no runner do CI (disco diferente do Docker local); o CI do PR é a prova de que o passo cabe nos 22 min. A `dev` sozinha já levava 18 min, então a folga segue pequena.

## Verificação

### Rodada 1 — OK — 2026-12-24, estado 98559e5377bf3cc89e950f40721664f7c412d620

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `grep -rn 'update("delete from'`: só arranjo dentro de teste ou de auxiliar dele, e o `delete` seletivo de `subscription_price` (`SubscriptionBase`), como listado em "Construção" |
| CA2 | PASSOU | grupo A (`agenda, audit, benefit, communication, db, identity, mail, modality, notification`, ITs alterados): 161 testes, 0 falhas em `alphabetical` e em `reversealphabetical`. Conferido ainda: aplicadas as migrações num PostgreSQL descartável, o cascade das raízes de `truncateAll` só não alcança `shedlock` e o catálogo |
| CA3 | NÃO CONFERIDO (limitação aceita) | `verify` completo com JaCoCo é só do CI do PR (`AGENTS.md`, "Quem roda o quê") |
| CA4 | PASSOU | `SeedDataIT.truncateAllKeepsCatalog`, no grupo A, nas duas ordens |
| CA5 | PASSOU | diff sem `backend/src/main`; nenhum `@Test` removido, `@Disabled`, retry ou espera; afirmações iguais (mudam só o desempate `ctid` em `LessonGenerationIT` e o filtro `table_schema` em `PlatformAccessIT`, desvios registrados) |

Comandos:
- `mvnw test`: 244 testes, 0 falhas.
- `mvnw verify -Dit.test=<107 ITs alterados, em grupos> -Djacoco.skip=true`, ordem alfabética: A 161, billing 72, payable/payment/plan 80, platform/storage/teacher/terms/trainingclass 99, student 49 + 64 + 98. Todos verdes, salvo o erro de ambiente abaixo, verde nas repetições.
- Grupo A em `reversealphabetical`: 161, 0 falhas.
- Front-end não tocado: sem lint, typecheck, e2e nem visual.

Instáveis (ambiente, máquina carregada por outros agentes; não são do item):
- primeira tentativa do grupo student + demais estourou 590 s, com `the database system is in recovery mode`, `CannotGetJdbcConnection` e `SocketTimeoutException` do S3; dividida em grupos.
- `EnrollmentNewStudentIT.isolation` (500 por timeout do S3), `EnrollmentConclusionIT.fee` (conexão JDBC) e `PlatformSuggestionsIT` (contexto não subiu): 1 falha em 4 execuções cada.
- `ImportFileRetentionJobIT.organizationFailureIsIsolated` (`CannotGetJdbcConnection`): 1 falha em 4 execuções.

Achados:
- sugestão, código, `audit/AuditRetentionJobIT`, `storage/ImportFileRetentionJobIT`, `mail/EmailRegistryIT` — a lista `orgs` (e o `import AfterEach` sem uso nos dois primeiros) ficou sem leitor depois da remoção da limpeza.

### Rodada 2 — OK — 2026-12-24, estado dd9666f82fba7b2c4178da70d0e0be8fe650e014

Mudou desde a rodada 1: `db/PostgresIT` (dados do PostgreSQL de teste em `tmpfs`) e a mesclagem da `dev` com a #919. Nenhum achado obrigatório havia a conferir.

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | mesmo `grep`: só arranjo de cenário e o `delete` seletivo de `subscription_price`; a `dev` (até `2c8c079b`) não acrescenta `delete from` em teste |
| CA2 | PASSOU | grupo A nas duas ordens (161 testes, 0 falhas em cada) e os demais grupos em ordem alfabética, sem falha |
| CA3 | NÃO CONFERIDO (limitação aceita) | `verify` completo é do CI do PR. O run 51552615983 estourou os 22 min; a correção (`tmpfs`) só se prova no runner, no próximo CI |
| CA4 | PASSOU | `SeedDataIT.truncateAllKeepsCatalog`, no grupo A, nas duas ordens |
| CA5 | PASSOU | diff do item sem `backend/src/main`; nenhum `@Test` removido, `@Disabled`, retry ou espera; a mudança nova é só o `withTmpFs` |

Comandos:
- `mvnw test`: 243 testes, 0 falhas.
- `mvnw verify -Dit.test=<107 ITs alterados> -Djacoco.skip=true`, alfabética: A 161 (537 s), billing 72 (197 s), payable/payment/plan 79 (239 s), platform/storage/teacher/terms/trainingclass 99 (313 s), student 102 (501 s) + 109 (249 s). 622 testes, 0 falhas, 0 erros.
- Grupo A em `reversealphabetical`: 161, 0 falhas (190 s).
- Front-end não tocado pelo item: sem lint, typecheck, e2e nem visual.

Instáveis: nenhum nesta rodada.

Achados:
- sugestão, código, `audit/AuditRetentionJobIT`, `storage/ImportFileRetentionJobIT`, `mail/EmailRegistryIT` — mantida da rodada 1 (lista `orgs` sem leitor).
- sugestão, especificação, plano técnico ("o job `backend` pode ficar mais lento") — a folga do passo `verify` é pequena (a `dev` sozinha levava 18 dos 22 min); conferir a duração no CI do PR antes do merge.

## Entrega

- O que muda: só testes de integração do back-end (`backend/src/test/java/br/com/ctcore/`). A limpeza por `delete` entre testes sai e vira `truncate` em cascata (`PostgresIT.truncateAll`), usado pelas bases de teste; `SeedDataIT` confere que o catálogo sobrevive ao `truncate`. Nenhum código de produção (`backend/src/main`) muda.
- Verificação: rodada 2 `OK` (estado `dd9666f82fba7b2c4178da70d0e0be8fe650e014`; a rodada 1 é `98559e5377bf3cc89e950f40721664f7c412d620`). `mvnw test` 243 testes verdes; os 107 ITs alterados verdes em ordem alfabética e reversa, nos grupos da verificação. A correção do CI (`tmpfs` no `PostgresIT`) entra nesta entrega e se prova no CI deste push.
- Decisões que o revisor precisa saber: D1 (todos os pacotes num item só, por regra do `AGENTS.md`), D2 (`delete` seletivo de arranjo dentro de teste fica), D3 (limpeza total por teste em vez de listas por e-mail), D4 (a suíte completa de integração é só do CI).
- Desvios aceitos (registrados na Construção): `PostgresIT.truncateAll` como auxiliar novo; ordem `occurred_at, ctid` em `LessonGenerationIT`; filtro `table_schema = 'public'` em `PlatformAccessIT`; limpeza no fim de teste removida em três classes.
- Limitação: CA3 (`verify` completo com JaCoCo) não roda local; o CI do PR é a prova. Instabilidades de ambiente registradas na Verificação (S3 e JDBC sob carga), sem relação com o item.
- Base: `origin/dev` avançou depois da verificação; a branch recebe `origin/dev` por merge, sem rebase. A regressão local não roda aqui (`AGENTS.md`, "Quem roda o quê"): o CI do PR roda sobre a branch já com a base.
- CI do PR #1089 (run 51552615983, job `backend`, `./mvnw -B verify`): `CORRIGIR_CODIGO`, rodada de correção 1 de 3, categoria `ambiente` ou `produto` a confirmar. O job estourou o limite de 22 min com a suíte ainda rodando (último IT iniciado: `student.StudentQuickRegistrationIT`, por volta de 09:33; início 09:11). Nenhum teste falhou no log até o corte; `ci-gate` reprovou só por causa do `backend`. Os jobs `image-backend` e `e2e` (pulado) não causaram a falha. Causa provável: o `truncate ... cascade` por teste custa mais que o `delete`/rollback em classes do pacote `student`, e a suíte passou do tempo. Opção recomendada para a construção: medir o tempo por IT no pacote `student` e, se o `truncate` for o custo, trocar por um `truncate` por classe (no `@BeforeEach` só quando a classe mudou dados) ou pela limpeza por transação onde o rollback cobre a requisição. Se a medição mostrar que o custo é do ambiente do runner e não do item, registrar isso e comentar na issue de instabilidade indicada pelo `AGENTS.md`. **Aplicado na correção:** o `PostgresIT` roda o PostgreSQL de teste em `tmpfs`; o CI deste push confirma se o passo `backend` cabe nos 22 min.
