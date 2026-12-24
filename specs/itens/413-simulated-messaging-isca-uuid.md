# 413 — Técnica · Teste instável: o UUID sorteado do log pode conter o número do cartão usado como isca

Origem: issue #413. Branch: `item/413-simulated-messaging-isca-uuid`.
Tempos: especificar 6 (2 rodadas) · construir 17 (2 rodadas) · verificar 17 (2 rodadas; regressão 13)

## 1. Objetivo

Nenhum teste do back-end reprovar porque um valor sorteado (UUID, data e hora, assinatura) calhou de conter o texto que o teste usa como isca em uma comparação negativa. O caso que já reprovou o CI é `SimulatedMessagingTest.infoLogHasTypeAndIdButNotTheText`.

Fora do escopo: código de produção; testes do front-end; comparações positivas (`contains`); iscas que um valor sorteado não consegue produzir (texto com letra fora de a-f, dois pontos decimais, 11 dígitos ou mais).

## 2. Requisitos

- R1: `infoLogHasTypeAndIdButNotTheText` dá o mesmo resultado para qualquer id sorteado, inclusive um que contenha `4111`, e continua reprovando se o texto da mensagem for para o log.
- R2: toda comparação negativa da varredura cuja isca pode aparecer dentro de um UUID, de uma data e hora ou de outro valor sorteado passa a comparar o texto sem esses valores.
- R3: o resultado da varredura fica registrado neste arquivo.
- R4: só muda teste; nenhum arquivo de `backend/src/main` muda.

## 3. Critérios de aceite

- CA1 (R1): com o id fixado em `5e8886da-89a5-4111-9b7a-7b06b2d6e3bc`, o teste passa 2.000 de 2.000 repetições.
- CA2 (R1): se o log passasse a levar o texto da mensagem, o teste reprovaria (a isca está no texto enviado e é conferida no log).
- CA3 (R2): o auxiliar de teste remove UUID, data e hora ISO, instante em decimal (segundos desde 1970 com fração) e sequência hexadecimal de 32 caracteres ou mais, e **não** remove CPF, CNPJ, telefone, CEP nem número de cartão.
- CA4 (R2): as classes da tabela "Varredura" marcadas "corrigir" comparam as iscas sorteáveis no texto sem os valores sorteados e seguem verdes. Comparação positiva (`contains(id)`, `startsWith`) e isca que é ela mesma um UUID continuam no texto original.
- CA5 (R3, R4): o diff toca só `backend/src/test` e `specs/`.
- CA6: `mvnw test` local verde; `mvnw verify` inteiro verde **no CI do PR** (não roda local, "Quem roda o quê").

## 4. Plano técnico

- Dados, API, interface, segurança de aplicação: não mudam. Telas que este item pode mudar: nenhuma.
- A criar: `backend/src/test/java/br/com/ctcore/TestText.java`, com `static String withoutRandom(String text)`: um `replaceAll` para cada formato do CA3. Não há auxiliar parecido nos testes hoje.
- A criar: `backend/src/test/java/br/com/ctcore/TestTextTest.java` (CA3).
- `integration/SimulatedMessagingTest.infoLogHasTypeAndIdButNotTheText`: `Outbox` simulado com Mockito (já vem no `spring-boot-starter-test`), cujo `add` devolve uma `Message` com o id fixo do CA1; texto enviado passa a ser `"cartao-secreto-XYZ"`; o log deve conter `type=SMS` e o id fixo, e não conter `cartao`, `secreto` nem `XYZ`. O outro teste da classe segue com o `Outbox` real.
- Nas ITs, envolver o texto só na comparação negativa: `assertThat(withoutRandom(x)).doesNotContain(...)`.
- Riscos: o auxiliar apagar um vazamento de verdade (coberto pelo CA3); isca que é UUID virar comparação vazia (CA4, caso do `PortalScheduleIT`).

### Varredura

Busca em `backend/src/test` por `doesNotContain`, `not(containsString`, `noneMatch` e `assertFalse` com isca de 2 a 10 caracteres só de dígitos, `a-f`, `.`, `-` e `:`.

| Classe | Isca | Texto comparado | Ação |
|---|---|---|---|
| `integration/SimulatedMessagingTest` | `4111` | log com o UUID da mensagem | corrigir (id fixo, isca nova) |
| `payment/PaymentWebhookIT` (1º caso) | `4111` | `{"id": <UUID do provedor>}`: mesmo defeito | corrigir |
| `payment/PortalPaymentRouteIT` (2 pontos) | `18000` | erro da API com `traceId` UUID | corrigir |
| `platform/PlatformAlertsIT` | `98888`, `11.222` | alertas com UUIDs e instantes em decimal | corrigir |
| `signup/SignupFirstInvoiceIT` | `91234` | corpo da resposta da fatura | corrigir |
| `student/PortalProfileIT` | `98888` | linha de auditoria com UUID | corrigir |
| `student/PortalScheduleIT` | `1199999` | agenda com muitos UUIDs; as iscas UUID ficam no texto original | corrigir |
| `student/StudentEditIT` | `91234`, `99999`, `01001` | auditoria | corrigir |
| `student/StudentGuardiansIT` | `98765` | `entity_id` (UUID) + auditoria | corrigir |
| `student/StudentRegistrationIT` | `91234`, `01001` | `entity_id` (UUID) + auditoria | corrigir |
| `student/StudentSimpleListIT` | `52998` | lista com ids UUID | corrigir |
| `teacher/TeacherIT` (2 pontos) | `98888` | resposta com ids UUID | corrigir |
| `teacher/TeacherWriteIT` (3 pontos) | `98888`, `33334444`, `01310` | auditoria | corrigir |
| `teacher/TeacherPrivacyIT` (3 pontos) | `01310100` | respostas com `id`/`traceId` UUID, exportação e auditoria | corrigir |
| `student/StudentAnonymizationIT` | `01001000` | colunas do endereço já apagadas, sem valor sorteado | nada |
| `audit/AuditSanitizerTest` | `4111` | mapa fixo do próprio teste | nada |
| `identity/AccountProfileIT` | `98765` | auditoria só com nome e `"alterado"` | nada |
| `identity/AccountRoutesIsolationIT` | `2026-08-12` | data gravada pelo teste, já passada | nada |
| `identity/AccountDataExportIT`, `SessionListIT` | IPs | dois ou mais pontos: nenhum valor sorteado produz | nada |
| `payment/ReceiptPdfTest` | `987`, `123` | PDF de dados fixos | nada |
| `payment/PortalPaymentsIT` | `4111`, `0002` | e-mail de texto fixo | nada |
| `platform/PlatformOrganizationsRiskIT`, `OrganizationProfileIT`, `UnitSettingsIT`, `TeacherDeactivationIT`, `PaymentReconciliationIT` e demais | 10 dígitos ou mais, ou com letra fora de `a-f` | colisão impossível na prática | nada |

## 5. Tarefas

- [x] T1: criar `TestText.withoutRandom` e `TestTextTest` — cobre CA3 — prova: `./backend/mvnw -f backend/pom.xml test -Dtest=TestTextTest`
- [x] T2: corrigir `SimulatedMessagingTest`; provar as repetições trocando temporariamente `@Test` por `@RepeatedTest(2000)` (não fica no commit) e a isca, mandando temporariamente o texto para o log do teste — cobre CA1, CA2 — prova: `./backend/mvnw -f backend/pom.xml test -Dtest=SimulatedMessagingTest`
- [x] T3: aplicar o auxiliar nas 12 ITs marcadas "corrigir" — cobre CA4 — prova, com Docker: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=PaymentWebhookIT,PortalPaymentRouteIT,PlatformAlertsIT,SignupFirstInvoiceIT,PortalProfileIT,PortalScheduleIT,StudentEditIT,StudentGuardiansIT,StudentRegistrationIT,StudentSimpleListIT,TeacherIT,TeacherWriteIT -Djacoco.skip=true`
- [x] T4: conferir o diff e rodar os testes rápidos — cobre CA5, CA6 — prova: `git diff --stat origin/dev` e `./backend/mvnw -f backend/pom.xml test`
- [x] T5: em `teacher/TeacherPrivacyIT`, usar `withoutRandom` no texto das três comparações negativas com `01310100` (as positivas `startsWith`/`contains` seguem no texto original) — cobre CA4 (agora 13 ITs "corrigir") — prova, com Docker: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=TeacherPrivacyIT -Djacoco.skip=true`

## 6. Decisões

- D1: provar "UUID que contém 4111" com o id fixado por um `Outbox` simulado, e não com laço de sorteio nem id injetado em produção. Motivo: determinístico e sem mudar produção (R4). As 2.000 repetições do "Pronto quando" são prova única da construção, não ficam na suíte.
- D2: um auxiliar de teste que tira os valores sorteados antes da comparação negativa, em vez de trocar cada isca. Motivo: as iscas são os próprios CPFs, telefones e CEPs que o teste grava; trocá-las mexeria nas fixtures. Alternativa descartada: alongar as iscas.
- D3: corrigir também `PaymentWebhookIT`, `PortalPaymentRouteIT`, `PlatformAlertsIT` e outras classes fora da lista da issue. Motivo: o "Pronto quando" pede que nenhum outro teste da varredura fique sem isolar valores sorteados, e o `PaymentWebhookIT` tem a mesma colisão do `4111`.
- D4: `mvnw verify` completo do "Pronto quando" se prova no CI do PR ("Quem roda o quê" do `AGENTS.md`).
- D5 (pedido da verificação, rodada 1, achado A1; categoria `especificação`): a varredura deixou de fora `TeacherPrivacyIT` (isca de 8 dígitos, cabe num grupo de UUID) e `StudentAnonymizationIT`. A primeira passa a "corrigir" (T5) e a segunda fica registrada como "nada". Alternativa descartada: ignorar pelo risco muito baixo, porque o item já trata 8 dígitos como "corrigir".

## Construção

- T1: criados `TestText.java` e `TestTextTest.java`. `mvnw test -Dtest='TestTextTest,SimulatedMessagingTest'`: verde (18 + 2 testes).
- T2: `SimulatedMessagingTest` com `Outbox` simulado e id fixo. Provas temporárias, retiradas depois: `@RepeatedTest(2000)` passou (2001 testes na classe, 0 falhas); com o texto da mensagem juntado à linha de log conferida, o teste reprovou (1 falha em 2).
- T3: auxiliar aplicado nas 12 ITs. `mvnw verify` só com elas (comando da tarefa): 92 testes, 0 falhas, 357 s. Comparações positivas com o id e iscas UUID seguem no texto original.
- T4: diff só em `backend/src/test` e `specs/`. `mvnw test`: 243 testes, 0 falhas, 168 s.
- `mvnw verify` inteiro: não roda local; prova no CI do PR (D4).
- Desvio: a branch, ainda sem commit, foi avançada por fast-forward até a `origin/dev` (#1072, correção de vulnerabilidade que reprovava o CI) antes das mudanças.

### Correção da rodada 1

- T5 (causa: `especificação`, D5): `withoutRandom` aplicado nas três comparações negativas com `01310100` de `teacher/TeacherPrivacyIT.java`; positivas no texto original. `mvnw verify` só com ele (comando da tarefa): 1 teste, 0 falhas.

## Verificação

### Rodada 1 — CORRIGIR_ESPEC — 0974262e1ab8a8b3804f4889424fdfbc81e52599

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | cópia descartável do back-end com `@RepeatedTest(2000)`: 2001 testes na classe, 0 falhas |
| CA2 | PASSOU | na mesma cópia, com `cartao-secreto-XYZ` juntado à linha de log conferida: 1 falha em 2 |
| CA3 | PASSOU | `TestTextTest`: 18 de 18; expressões conferidas em `TestText.java` |
| CA4 | PASSOU | diff das 12 ITs lido; positivas e iscas UUID seguem no texto original; 92 testes, 0 falhas |
| CA5 | PASSOU | diff contra `origin/dev` (e094c2ac) só em `backend/src/test` e `specs/` |
| CA6 | PASSOU no local | `mvnw test`: 243 testes, 0 falhas. `verify` inteiro é do CI do PR (D4) |

Comandos: `./backend/mvnw -f backend/pom.xml test` (BUILD SUCCESS, 1 min 31 s); `verify -Dtest=NaoExiste ... -Dit.test=<12 ITs> -Djacoco.skip=true` (BUILD SUCCESS, 2 min 39 s); provas do CA1 e CA2 em cópia no diretório temporário. A lista `references/checklist.md` citada pela skill não existe na instalação do plugin; o diff foi lido sem ela.

Achado obrigatório:

- **A1 (especificação e código): a varredura deixou de fora comparações que R2 cobre.**
  - Local: `backend/src/test/java/br/com/ctcore/teacher/TeacherPrivacyIT.java`, linhas 73, 83 e 88 (isca `01310100`); tabela "Varredura", linha "demais".
  - Esperado (R2, R3 e o "Pronto quando" da issue): isca que cabe num UUID compara o texto sem os valores sorteados, e a varredura registra a classe.
  - Observado: `01310100` tem 8 dígitos, cabe num grupo de UUID e é comparada contra respostas com `id`/`traceId` sem `withoutRandom`. A tabela não lista a classe e afirma que o restante tem 10 dígitos ou mais ou letra fora de `a-f`, o que não vale aqui. `student/StudentAnonymizationIT` linha 49 (`01001000`) também ficou fora da tabela.
  - Evidência: busca independente pelas comparações negativas em `backend/src/test` e leitura das duas classes. O risco prático é muito baixo (da ordem de 1 em 1 bilhão por UUID), mas o item já trata 8 dígitos como "corrigir" (`33334444` no `TeacherWriteIT`).
  - Corrigir: na tabela, acrescentar `TeacherPrivacyIT` como "corrigir" (vão 13 ITs) e `StudentAnonymizationIT` como "nada" (colunas apagadas, sem valor sorteado); no `TeacherPrivacyIT`, usar `withoutRandom` nas três comparações com `01310100` (as positivas `startsWith` seguem no texto original).

Sugestões: nenhuma.

Resultado: `CORRIGIR_ESPEC`.

### Rodada 2 — OK — c5d0eddb678193d84c8bbe83d0a2db6bb8b9b27f

Desde a rodada 1 mudaram só `teacher/TeacherPrivacyIT.java` e este arquivo.

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | mantido da rodada 1 (`SimulatedMessagingTest` não mudou) |
| CA2 | PASSOU | mantido da rodada 1 |
| CA3 | PASSOU | `TestTextTest`: 18 de 18 |
| CA4 | PASSOU | 13 ITs "corrigir"; `TeacherPrivacyIT` usa `withoutRandom` nas três comparações com `01310100`, positivas no texto original; 93 testes, 0 falhas |
| CA5 | PASSOU | diff contra a base (e094c2ac) só em `backend/src/test` e `specs/` |
| CA6 | PASSOU no local | `mvnw test`: 243 testes, 0 falhas. `verify` inteiro é do CI do PR (D4) |

Comandos: `./backend/mvnw -f backend/pom.xml test` (BUILD SUCCESS, 1 min); `verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=<13 ITs> -Djacoco.skip=true` (BUILD SUCCESS, 3 min 11 s).

Achado A1 da rodada 1: resolvido (tabela "Varredura" com `TeacherPrivacyIT` "corrigir" e `StudentAnonymizationIT` "nada"; código ajustado). Achados obrigatórios: nenhum. Sugestões: nenhuma.

Resultado: `OK`.
