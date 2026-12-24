# 698 — Técnica · Migrar ITs de billing, plan, notification, mail, agenda, communication e storage para Clock fixo (medição da #693)

Origem: issue #698. Branch: `item/698-clock-fixo-its-diversos`.
Tempos: especificar 7 · construir 45 · verificar 10 (regressão 2) · entregar 3

## 1. Objetivo

Os ITs da lista que falharam com a JVM adiantada (#693) deixam de misturar o relógio do banco ou da máquina com o da aplicação: o teste fixa o `Clock` e monta as datas a partir dele. Serve ao CI e ao dono (a `dev` não fica vermelha pelo calendário). Os ITs da lista cuja causa não é de data, ou já foi corrigida por outro item, saem com a causa registrada.

Fora do escopo: código de produção e migrações; a regra geral de relógio do banco (#699); outros ITs de `billing` que usam `LocalDate.now()` ou `now()` (ex.: `ChargeCancelIT`, `ChargeActionsIsolationIT`) e o `today()` de `ChargeActionsBase`; o `now()` das fixtures compartilhadas.

## 2. Requisitos

- R1: antes de mudar cada IT, a causa da falha é confirmada (comentário do dono na issue); IT sem causa de data fica sem mudança, com o motivo registrado.
- R2: nos 8 ITs da issue, nenhum SQL ou código de teste lê o relógio (`now()`, `current_date`, `LocalDate.now`, `Instant.now`, `Clock.system*`); a única exceção é a espera de tempo real do `S3FileStorageIT` (D3).
- R3: onde a aplicação compara ou deriva a data com o `Clock`, o teste substitui o bean `Clock` por um fixo e grava as datas a partir dele.
- R4: cada teste continua afirmando o mesmo, sem retry e sem timeout ou espera maior.
- R5: os ITs passam na data real e com o relógio da JVM em 14/12/2026 e 31/12/2026; falha que venha só do mecanismo de medição fica registrada com a causa.

## 3. Critérios de aceite

- CA1 (R1): a seção "Construção" traz, para cada um dos 8 ITs, a causa da falha da #693 e a decisão (migrado, já resolvido ou artefato da medição).
- CA2 (R2): a busca por `now\(|current_date|current_timestamp|Instant\.now|LocalDate\.now|Clock\.system` nos 8 arquivos só acha as duas linhas de `Instant.now` de `S3FileStorageIT.refusesExpiredAndTamperedUrls`.
- CA3 (R3, R4): dado o `Clock` fixo em 20/10/2026, diferente da data do banco, quando rodam `ChargePanelIT`, `ChargeReminderSendIT`, `RepricingIT` e `NotificationsIT`, então todos passam, inclusive `createdOn` do painel, lembrete `RECENT` (2 h) e `SENT` (25 h), corte de 30 dias das notificações e vencimento da diferença do reajuste (hoje + 7).
- CA4 (R4): o diff não muda o que se afirma (só a origem da data esperada), não acrescenta retry, não aumenta espera ou timeout e não toca `backend/src/main`.
- CA5 (R5): os 8 ITs passam na data real e com a JVM adiantada para 14/12/2026 e 31/12/2026; a única falha admitida é a do `S3FileStorageIT` por assinatura de URL (D3). Se a execução adiantada não rodar em 1 hora, essa parte fica `NAO_CONFERIDO` (D4).

## 4. Plano técnico

- Dados, API, interface, segurança: não mudam. Telas que este item pode mudar: nenhuma.
- Só testes, em `backend/src/test/java/br/com/ctcore/`. Data fixa: `2026-10-20T15:00:00Z` (meio-dia em São Paulo, a mesma do `UnitCreateIT.FixedClock`, que é de pacote e não é visível fora de `organization`).
  - `billing/ChargePanelIT.java`: `@TestConfiguration` aninhado `FixedClock` (`NOW`, `@Primary`) com `@Import`, como em `ChargeRenegotiationIT`; sobrescrever `today()`; `paid()` grava `charge.created_at = NOW` e espera a data de `NOW`; `origin()` usa `today().plusDays(3)`; `notice()` grava `created_at` do lembrete por parâmetro.
  - `billing/ChargeReminderSendIT.java`: `@Import(ChargePanelIT.FixedClock.class)`; sobrescrever `today()`; `created_at` (2 h, 25 h, 1 dia antes) e `email_problem_at` por parâmetro calculado de `NOW`.
  - `plan/RepricingIT.java`: `FixedClock` aninhado; `TODAY` a partir de `NOW` no lugar de todos os `LocalDate.now(...)`; `ended_at` por parâmetro; o esperado de `due_on` vira `TODAY.plusDays(7)`.
  - `notification/NotificationsIT.java`: `FixedClock` aninhado; `insert`/`insertIn` usam `cast(? as timestamptz) - cast(? as interval)` e `read_at` por parâmetro; `enabled_at` por parâmetro; `NotificationRetentionJob` recebe o `Clock` do teste.
  - `agenda/AgendaLessonEditIT.java`, `communication/AnnouncementSendJobIT.java`, `mail/EmailServiceIT.java`, `storage/S3FileStorageIT.java`: não mudam.
- Causas lidas no código, a confirmar em T1:
  - `ChargePanelIT`: `createdOn` vem de `charge.created_at` (`default now()` do banco) e o teste esperava `LocalDate.now()` da JVM.
  - `ChargeReminderSendIT`: `created_at` gravado com `now()` do banco e a janela do lembrete é medida pelo `Clock` da aplicação.
  - `NotificationsIT`: idades gravadas com `now()` do banco e janela de 30 dias pelo `Clock` (`Notifications.expiry`).
  - `RepricingIT`: o vencimento esperado vem de `now()` do banco e o gravado, do `Clock` (`PlanWrite`).
  - `AgendaLessonEditIT`: já resolvido; `AgendaBase` tem `Clock` fixo desde a #1040.
  - `AnnouncementSendJobIT`: já resolvido; usa `Clock` fixo e o agendador de outro contexto foi fechado na #590 (causa registrada lá).
  - `EmailServiceIT.requeue`: relógio de teste fixo (17/10/2026), sem leitura de relógio; `EmailRetryJob` agendado de outro contexto, em relógio real, mexia na linha (mesma causa da #667; corrigida por #690 e #590).
  - `S3FileStorageIT`: a URL é assinada com o relógio da JVM e o armazenamento confere com o relógio real; artefato do libfaketime (mesmo caso de `logoReplace` na #696).
- Riscos: notificações publicadas pelo app passam a ter `created_at` idêntico (ordem por `id`); teste que dependa da ordem entre elas teria de gravar a data, sem mudar o que afirma. As fixtures de matrícula seguem gravando `started_at` com `now()` do banco; se algum dos 4 ITs depender dele, a correção fica no próprio IT.

## 5. Tarefas

- [x] T1: rodar os 8 ITs antes da mudança com a JVM em 31/12/2026 (contêiner descartável `maven:3.9-eclipse-temurin-21` + `faketime`, `FAKETIME_DONT_FAKE_MONOTONIC=1`, limite de 1 hora somando T1 e T5, contêiner e imagem removidos ao fim) e registrar a causa de cada um; o que não reproduzir fica pela leitura do código — cobre CA1 — prova: tabela por IT em "Construção"
- [x] T2: `Clock` fixo em `ChargePanelIT` e `ChargeReminderSendIT` — cobre CA2, CA3, CA4 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false "-Dit.test=ChargePanelIT,ChargeReminderSendIT" -Djacoco.skip=true`
- [x] T3: `Clock` fixo em `RepricingIT` e `NotificationsIT` — cobre CA2, CA3, CA4 — prova: o mesmo comando com `-Dit.test=RepricingIT,NotificationsIT`
- [x] T4: conferir os 4 ITs sem mudança e a busca do CA2 — cobre CA1, CA2 — prova: o mesmo comando com `-Dit.test=AgendaLessonEditIT,AnnouncementSendJobIT,EmailServiceIT,S3FileStorageIT` e o `grep` nos 8 arquivos
- [ ] T5: rodar os 8 ITs com a JVM em 14/12/2026 e 31/12/2026 (ambiente de T1) — cobre CA5 — prova: resultado por data em "Construção" — não rodou: travou (ver "Construção")

## 6. Decisões

- D1: relógio do banco vs `Clock` (assunto da #699, aberta e sem vínculo "bloqueada por"): como na #696, os testes gravam as datas a partir do `Clock` e a produção não muda. Alternativa: parâmetro de data no código de produção, que fica com a #699.
- D2: `Clock` fixo só nos dois ITs de `billing` da lista, sobrescrevendo `today()`, e não em `ChargeActionsBase`, que serve outros 11 ITs, alguns com relógio próprio. Alternativa: fixar na base, o que sairia do escopo.
- D3: `S3FileStorageIT` sai da lista de migração, como a issue prevê: o `Clock` não alcança a assinatura da URL, e os dois `Instant.now()` medem tempo decorrido para esperar a URL vencer no servidor real. Alternativa: injetar relógio no armazenamento (produção).
- D4: se o contêiner com libfaketime não funcionar em 1 hora (na #696 ele travou), a parte adiantada de T1 e T5 fica `NAO_CONFERIDO`; a prova passa a ser o `Clock` fixo em data diferente da do banco (CA3) e o CI do PR (regra 2 de "Autonomia").

## Construção

- T1: a execução adiantada antes da mudança (JVM em 31/12/2026, `maven:3.9-eclipse-temurin-21` + `faketime`) não reproduziu nada: travou no `AnnouncementSendJobIT`, depois das migrações, por 12 min sem resultado, e foi encerrada. As causas ficam pela leitura do código, como T1 prevê:

| IT | Causa da falha na #693 | Decisão |
| --- | --- | --- |
| `ChargePanelIT` | `createdOn` vem do `now()` do banco; o teste esperava a data da JVM | migrado |
| `ChargeReminderSendIT` | `created_at` com `now()` do banco; a janela do lembrete usa o `Clock` | migrado |
| `RepricingIT` | vencimento esperado do `now()` do banco; o gravado vem do `Clock` | migrado |
| `NotificationsIT` | idades com `now()` do banco; a janela de 30 dias usa o `Clock` | migrado |
| `AgendaLessonEditIT` | `AgendaBase` já tem `Clock` fixo (#1040) | já resolvido |
| `AnnouncementSendJobIT` | `Clock` fixo e agendador de outro contexto fechado (#590) | já resolvido |
| `EmailServiceIT` | agendador de outro contexto em relógio real (#667, #690, #590) | já resolvido |
| `S3FileStorageIT` | assinatura da URL com o relógio da JVM, conferida pelo relógio real | artefato da medição (D3) |

- T2: `ChargePanelIT.java` (`FixedClock` em 20/10/2026) e `ChargeReminderSendIT.java` (mesmo `Clock`). Prova na execução conjunta de T4: 4/4 e 5/5.
- T3: `RepricingIT.java` e `NotificationsIT.java`, `FixedClock` próprio. `NotificationsIT` 11/11; `RepricingIT` 4/4 (`-Dit.test=RepricingIT`, BUILD SUCCESS).
- T4: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Djacoco.skip=true "-Dit.test=<os 8 ITs>"`: 50 testes, 1 falha (`RepricingIT.adjust`, corrigida abaixo); `AgendaLessonEditIT` 8/8, `AnnouncementSendJobIT` 2/2, `EmailServiceIT` 10/10, `S3FileStorageIT` 6/6, sem mudança. A busca do CA2 só acha as duas linhas de `Instant.now` do `S3FileStorageIT`.
- Desvio: com o `Clock` fixo, as duas auditorias `plan.repriced` têm o mesmo `occurred_at`, e o `order by occurred_at desc limit 1` de `RepricingIT.adjust` passou a sortear a linha. A consulta agora escolhe a auditoria pelo valor (`after_data->>'valueCents' = '25000'`); o que se afirma não muda.
- T5 (CA5): não rodou: travou. A segunda tentativa (`+7d`, com `FAKETIME_FORCE_MONOTONIC_FIX=1`) não passou do início do failsafe em cerca de 15 min, e depois o motor do Docker passou a responder 500 e a não responder (`docker ps` estourou 30 s). Fica `NAO_CONFERIDO` (D4): a prova é o `Clock` fixo em data diferente da do banco (CA3) e o CI do PR.
- Limpeza pendente: o contêiner `ctcore-698-ft` e a imagem `ctcore-698-faketime` não puderam ser removidos com o Docker sem resposta. Remover com `docker rm -f ctcore-698-ft` e `docker rmi ctcore-698-faketime` (os `ctcore-697-*` são de outro agente).
- Regressão: só os ITs do item (a suíte é da verificação e do CI). Arquivos contáveis: 4, todos de teste; `backend/src/main` não mudou.

## Verificação

### Rodada 1 — OK parcial — 0e74a1e5c72e7c794e92bd997e2c3fc42924ae8b

Não rodou nesta verificação, por ambiente (motor do Docker sem resposta: `docker info` estourou o tempo por cerca de 3 min com o Docker Desktop aberto, e de novo ao fim): os 8 ITs e a JVM adiantada (T5, que não se repete). Pela regra 2 de "Autonomia", o CI do PR é a prova. O Docker não foi reiniciado, porque outros agentes usam a máquina.

| Critério | Status | Evidência |
| --- | --- | --- |
| CA1 | PASSOU | Tabela em "Construção" com causa e decisão dos 8 ITs (causas por leitura do código, sem reprodução) |
| CA2 | PASSOU | `grep` nos 8 arquivos: só `S3FileStorageIT.java:62` e `:65` (`Instant.now`) |
| CA3 | PASSOU | Não rodado de novo. Relatórios `target/failsafe-reports/*.xml` da construção, posteriores à última alteração de cada fonte: `ChargePanelIT` 4/4, `ChargeReminderSendIT` 5/5, `RepricingIT` 4/4, `NotificationsIT` 11/11 |
| CA4 | PASSOU | Diff lido: muda só a origem das datas; a consulta de auditoria de `RepricingIT.adjust` passa a filtrar pelo valor (mesmas afirmações); sem retry, sem espera; `backend/src/main` intocado |
| CA5 | data real: PASSOU; JVM adiantada: NÃO CONFERIDO (D4) | Mesmos relatórios, 8 ITs: 50 testes, 0 falhas, 0 erros, 0 pulados (não rodados de novo). 14/12 e 31/12 não rodaram |

Comandos:
- `./backend/mvnw -f backend/pom.xml test`: BUILD SUCCESS, 244 testes, 0 falhas.
- `docker info`: sem resposta. ITs: não rodaram.
- `git log HEAD..origin/dev`: vazio.

Achados obrigatórios: nenhum.

Observações (não impedem):
- A lista `references/checklist.md` da skill não existe na instalação; o diff foi lido sem ela.
- A limpeza do contêiner `ctcore-698-ft` e da imagem `ctcore-698-faketime` segue pendente (ver "Construção").

Resultado: OK (parcial).

## Entrega

- Muda só testes: `ChargePanelIT`, `ChargeReminderSendIT`, `RepricingIT` e `NotificationsIT` passam a fixar o `Clock` em 20/10/2026 e a montar as datas a partir dele. `backend/src/main` não muda.
- Os outros 4 ITs da lista (`AgendaLessonEditIT`, `AnnouncementSendJobIT`, `EmailServiceIT`, `S3FileStorageIT`) ficam sem mudança, com a causa registrada em "Construção".
- Verificação: CA1, CA2, CA3 e CA4 passaram; CA5 passou na data real e ficou `NAO_CONFERIDO` na JVM adiantada (D4, o motor do Docker não respondeu). O CI do PR é a prova do conjunto.
- Decisão de teste: em `RepricingIT.adjust`, a auditoria passou a ser escolhida por `after_data->>'valueCents' = '25000'`, porque com o `Clock` fixo as duas `plan.repriced` têm o mesmo `occurred_at`.
- Limpeza pendente da máquina: contêiner `ctcore-698-ft` e imagem `ctcore-698-faketime`, a remover com `docker rm -f` e `docker rmi` quando o Docker responder.
- Regressão local: só a do `AGENTS.md` para a verificação (`mvnw test`, 244 testes, BUILD SUCCESS). A reduzida de entrega não foi repetida, porque a base não avançou desde a verificação (`origin/dev` está no ancestral do HEAD).
