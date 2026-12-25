# 1049 — Rascunho de matrícula abandonado sem prazo de guarda (LGPD)

Origem: issue #1049. Branch: `item/1049-rascunho-matricula-prazo`.
Tempos: especificar 3 · construir 5 · verificar 4 (regressão 3; 1 rodada) · entregar 2

<!-- Fase 2: especificação. Escrita por `especificar`, que grava só as seções 1 a 6. -->

## 1. Objetivo

Dar prazo de guarda ao rascunho de matrícula (RN-MAT-24), que hoje mantém para sempre dados pessoais de quem pode nunca virar aluno. Uma tarefa diária apaga o rascunho parado além do prazo. Item só de servidor.

Fora do escopo: qualquer tela, rota, contrato ou migração; aviso antes de expirar; prazo configurável por organização.

## 2. Requisitos

- R1: o rascunho sem gravação há mais de 30 dias (`updated_at`) é apagado por uma tarefa agendada diária; cada nova gravação reinicia o prazo (D1).
- R2: a tarefa grava auditoria de sistema por organização, só com a quantidade; CPF e conteúdo do rascunho não vão para a auditoria nem para o log.
- R3: a tarefa age organização por organização, e a falha em uma não impede as demais.
- R4: a regra fica na especificação como RN-LGP-14, citada na RN-MAT-24 (D2).

## 3. Critérios de aceite

- CA1 (R1): dado um rascunho gravado há 30 dias e 1 segundo, quando a tarefa roda, então ele é apagado, a contagem devolvida é 1 e uma nova rodada devolve 0.
- CA2 (R1): dado um rascunho gravado há exatamente 30 dias ou há menos, quando a tarefa roda, então ele continua.
- CA3 (R2): dado rascunhos apagados em uma organização, então há uma entrada `student.enrollment_draft_purged`, ator de sistema, com `count`, sem CPF nem conteúdo; rodada sem remoção não grava; o log não contém o CPF.
- CA4 (R3): dado rascunhos vencidos em duas organizações e uma falha na primeira processada, então a outra é limpa e auditada só com os seus, e a que falhou é limpa na rodada seguinte.
- CA5 (R4): `docs/especificacao/03-auditoria-e-lgpd.md` traz a RN-LGP-14 com os 30 dias desde a última gravação, e a RN-MAT-24 em `09-matricula.md` a cita.

## 4. Plano técnico

- Dados: não muda o esquema (sem migração). `enrollment_draft.updated_at` já existe e é gravado com o `Clock` em `EnrollmentDrafts.save`.
- API: não muda. Rascunho apagado responde como inexistente, que a tela já trata (404 em `GET /enrollment-drafts`, `draftStep` nulo na busca).
- Interface: não muda. A ação nova de auditoria cai no rótulo genérico, como as outras ações de sistema.
- Segurança: `OrganizationContext.open(ScopedAudit.system(org))` por organização; o `delete` filtra `organization_id` além do RLS. Exclusão sem volta, que é o que a issue pede.
- Arquivos:
  - `backend/src/main/java/br/com/ctcore/student/EnrollmentDraftExpiryJob.java` (a criar): `@Scheduled(initialDelayString = "PT1M", fixedDelayString = "PT24H")`, `@SchedulerLock(name = "enrollment-draft-expiry", lockAtMostFor = "PT30M")`, `int runOnce()`, `Clock` injetado. Por organização de `active_organization_ids()`, em uma transação: `delete from enrollment_draft where organization_id = :org and updated_at < :cutoff` e, se apagou algo, a auditoria com a contagem.
  - `backend/src/test/java/br/com/ctcore/student/EnrollmentDraftExpiryJobIT.java` (a criar).
  - `docs/especificacao/03-auditoria-e-lgpd.md`: RN-LGP-14.
  - `docs/especificacao/09-matricula.md`: frase na RN-MAT-24.
- Reuso: estrutura de `OriginProofCleanupJob` (laço por organização, erro, auditoria de sistema) e do IT dele (`OrganizationBase`, `tenant()`, captura de log). O comprovante citado no rascunho apagado sai sozinho na rodada seguinte daquela tarefa (RN-LGP-13).
- Riscos: apagar rascunho ainda em uso (CA2). `backend/README.md` e `docs/openapi.yaml` são mudados pela #1010 (PR #1137), em andamento: este item não os toca.

## 5. Tarefas

- [x] T1: `EnrollmentDraftExpiryJob` e `EnrollmentDraftExpiryJobIT`, com `Clock` fixo e `updated_at` explícito — cobre CA1 a CA4 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=EnrollmentDraftExpiryJobIT -Djacoco.skip=true`
- [x] T2: RN-LGP-14 e a citação na RN-MAT-24 — cobre CA5 — prova: `grep -n "RN-LGP-14" docs/especificacao/03-auditoria-e-lgpd.md docs/especificacao/09-matricula.md`

## 6. Decisões

- D1 (muda o comportamento): o rascunho expira 30 dias depois da última gravação. Mesmo prazo do pedido do portal sem resposta (RN-MAT-16) e folga para retomar a matrícula. Alternativas: 7 dias (guarda menos, perde matrícula interrompida por férias) ou 90 dias (guarda dado de não aluno sem necessidade). Como os demais prazos da seção de LGPD, depende de confirmação de advogado. Registrar na issue como `Decisão do agente:`, com a etiqueta `decidido pelo agente`.
- D2: registrar a regra como RN-LGP-14 em `03`, porque a especificação não define o prazo. Alternativa: só na RN-MAT-24.
- D3: vale para todo rascunho, de pessoa nova ou de aluno já cadastrado; o rascunho é estado temporário nos dois casos. Alternativa: só o de quem não é aluno, que deixaria rascunho parado sem prazo.
- D4: tarefa diária, começando 1 min após subir (o staging dorme), então o rascunho vive no máximo cerca de 31 dias. A leitura não filtra vencidos à parte.
- Suposição: organização sem unidade ativa fica fora (`active_organization_ids()`), como nas demais tarefas agendadas; se precisar incluí-la, muda só a origem da lista.

## Construção

- T1 — arquivos: `backend/src/main/java/br/com/ctcore/student/EnrollmentDraftExpiryJob.java`, `backend/src/test/java/br/com/ctcore/student/EnrollmentDraftExpiryJobIT.java` (criados) — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=EnrollmentDraftExpiryJobIT -Djacoco.skip=true` → 3 testes, 0 falhas
- T2 — arquivos: `docs/especificacao/03-auditoria-e-lgpd.md`, `docs/especificacao/09-matricula.md` — prova: `grep "RN-LGP-14"` → aparece nos dois

Testes do item: o IT acima → 3 de 3 (compilação inclusa). Sem front-end: `lint` e `typecheck` não se aplicam. Regressão: fica para a verificação.
Desvios: nenhum.

## Verificação

### Rodada 1 — OK — 25/12/2026, estado 307921c9ca990b93d627b3545b545d5cb31ff910

Base: `2ecedd43` (igual a `origin/dev` na verificação).

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `EnrollmentDraftExpiryJobIT.removesExpired`: 30 dias e 1 s apagado, retorno 1, nova rodada 0 |
| CA2 | PASSOU | `keepsRecent`: 30 dias exatos e 1 dia continuam, retorno 0 |
| CA3 | PASSOU | `removesExpired`: uma entrada, ator `SYSTEM`, `count` 1, sem CPF nem nome, log sem CPF; `keepsRecent`: sem remoção não grava |
| CA4 | PASSOU | `failureIsolatedByOrganization`: falha na primeira processada, a outra limpa e auditada só com os seus, a que falhou limpa na rodada seguinte |
| CA5 | PASSOU | `grep -n "RN-LGP-14"`: `03-auditoria-e-lgpd.md:40` (30 dias, cada gravação reinicia) e `09-matricula.md:30` (RN-MAT-24 cita) |

Comandos:
- `./backend/mvnw -f backend/pom.xml test` → 245 testes, 0 falhas, BUILD SUCCESS
- `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=EnrollmentDraftExpiryJobIT -Djacoco.skip=true` → 3 testes, 0 falhas, BUILD SUCCESS
- Front-end não tocado: sem `lint`, `typecheck`, `build`, `test:estrutura`, e2e nem visual.

Instáveis: nenhum.

Achados: nenhum obrigatório.
- sugestão, especificação, `EnrollmentDraftExpiryJob.runOnce` — a lista vem de `active_organization_ids()`, então rascunho de organização fora dela não expira (suposição registrada em "Decisões"; mesmo comportamento das demais rotinas).

## Entrega

O que muda: tarefa diária `EnrollmentDraftExpiryJob` apaga o rascunho de matrícula sem gravação há mais de 30 dias (RN-LGP-14, citada na RN-MAT-24). Por organização, com falha isolada; grava auditoria de sistema `student.enrollment_draft_purged` só com a contagem. Sem migração, sem tela, sem rota.

Verificação: rodada 1 OK (estado 307921c9), CA1 a CA5 passaram. Base continua em `2ecedd43`, igual à da verificação, então a regressão não foi repetida.

Decisões: D1 (prazo de 30 dias, depende de confirmação de advogado) e as demais estão em "Decisões", registradas como `decidido pelo agente`.

Limitações: organização fora de `active_organization_ids()` não expira, como nas demais tarefas agendadas.
