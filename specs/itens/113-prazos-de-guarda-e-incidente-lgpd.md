# 113 — Prazos de guarda e procedimento de incidente (LGPD)

Origem: issue #113 (Sprint 13 · Inícios, busca, auditoria e LGPD), `docs/especificacao/03-auditoria-e-lgpd.md` (RN-AUD-04, RN-LGP-08, RN-LGP-12). Branch: `item/113-prazos-de-guarda-e-incidente-lgpd`.
Tempos: especificar 9 · construir 20 · verificar 5 (regressão 3) · entregar 3 (1 rodada)

<!-- Fase 2: especificação. Escrita por `especificar`, que grava só as seções 1 a 6. -->

## 1. Objetivo

Fazer o servidor cumprir os três prazos da LGPD que a issue cita: a auditoria com mais de 5 anos sai da organização que ainda é cliente (RN-AUD-04); o arquivo de importação some em até 30 dias (RN-LGP-08); e o procedimento de incidente de segurança fica escrito, com quem avisa as organizações e em quanto tempo (RN-LGP-12).

Fora do escopo:
- Rota, tela e OpenAPI: a issue é só base de servidor e as regras não têm endpoint. A tela do canvas citada (`ImportarGraduacoes.dc.html`) é do assistente de importação (#153).
- Enviar e ler o arquivo de importação: é da Sprint 17 (#152, #153). Este item só cria o registro mínimo do arquivo e a rotina que o apaga.
- Auditoria e dados da organização cancelada ("segue o prazo de exclusão dos dados" da RN-AUD-04, RN-LGP-09): a organização ainda não tem situação de cancelada (`organization` sem coluna de situação; a assinatura é a Sprint 14). Entra junto com a exclusão dos dados da organização cancelada (D2).

## 2. Requisitos

- R1 (RN-AUD-04): o registro de auditoria com 5 anos ou mais é apagado, por organização, por uma rotina diária; o de menos de 5 anos nunca é apagado.
- R2 (RN-AUD-01, D1): a tabela continua só de inclusão para tudo o mais: o papel operacional não apaga nem altera linha nenhuma por comando direto; só a função de guarda remove, e só linha com 5 anos ou mais.
- R3 (RN-AUD-02, D3): cada rodada que apaga auditoria grava um registro de auditoria da rotina, sem os dados apagados.
- R4 (RN-LGP-08): todo arquivo de importação registrado é apagado do armazenamento e do registro quando completa 30 dias, por rotina diária; o de menos de 30 dias fica.
- R5 (RN-LGP-08, D4): o arquivo que falhar ao ser apagado fica no registro e é tentado de novo na rodada seguinte; a falha de uma organização não impede as outras.
- R6 (RN-AUD-02, D3): cada rodada que apaga arquivo de importação grava auditoria da rotina com a quantidade.
- R7 (RN-LGP-12): existe `docs/operacao/incidente-de-seguranca.md` com quem avisa as organizações, quem recebe o aviso, em quanto tempo e os passos, e a especificação aponta para ele (D5).
- R8: as duas rotinas rodam todo dia e na partida do servidor se perderam o horário (`DailyCatchUp`), com a mesma trava das demais.

## 3. Critérios de aceite

- CA1 (R1): dado registros de auditoria de 5 anos e 1 dia, de 5 anos exatos e de 5 anos menos 1 dia (relógio fixo), quando a rotina roda, então os dois primeiros somem e o terceiro fica; a rotina devolve 2.
- CA2 (R1): dadas duas organizações com registros antigos, quando a rotina roda, então os de cada uma somem e a contagem de uma não afeta a outra (cada uma no próprio escopo).
- CA3 (R2): dado o papel operacional, quando faz `delete` ou `update` direto em `audit_log`, então o banco recusa, inclusive com a chave de sessão da função de guarda ligada por ele.
- CA4 (R2): dada a função de guarda, quando é chamada com data de corte de menos de 5 anos atrás, então o banco recusa e nada é apagado.
- CA5 (R3): dado que a rodada apagou linhas, quando termina, então existe um registro `audit.retention_purged` (ator sistema, entidade `audit_log`, quantidade e corte nos dados) e nenhum conteúdo apagado; rodada que não apagou nada não grava.
- CA6 (R4): dados arquivos de importação de 31 dias, de 30 dias exatos e de 29 dias, quando a rotina roda, então os dois primeiros saem do armazenamento e do registro e o de 29 dias fica.
- CA7 (R5): dado que apagar um arquivo do armazenamento falha, quando a rotina roda, então a linha desse arquivo continua, os demais são apagados e a próxima rodada tenta de novo; arquivo que não existe mais no armazenamento (NotFound) conta como apagado.
- CA8 (R5): dada uma organização cujo apagamento levanta erro, quando a rotina roda, então as outras são processadas e o log traz só a quantidade e o tipo do erro, sem nome de arquivo.
- CA9 (R6): dado que a rodada apagou arquivos, quando termina, então existe `import_file.retention_purged` com a quantidade; sem arquivo apagado, não grava.
- CA10 (R4, isolamento): dado um arquivo de importação da organização A, quando o escopo é o da B, então a B não o lê nem o apaga (RLS de `import_file`).
- CA11 (R7): dado o repositório, quando o teste lê `docs/operacao/incidente-de-seguranca.md`, então ele existe e traz as seções "Quem avisa", "Quem recebe", "Em quanto tempo" e "Passos" com o prazo de 24 horas, e `docs/especificacao/03-auditoria-e-lgpd.md` cita o caminho do arquivo.
- CA12 (R8): dado o `DailyCatchUp` montado com as tarefas reais, quando sobe, então `audit-retention` e `import-file-retention` estão na lista, com o mesmo nome da trava de cada `@SchedulerLock`.

## 4. Plano técnico

- Dados: migração nova `V90__retention_audit_and_import_file.sql` (usar o próximo número livre da `dev`; `bash infra/scripts/numeracao.sh`).
  - `audit_log`: revogar `delete` e `update` do papel operacional (mesmo laço de `information_schema.role_table_grants` da V47 e da V52).
  - Função de gatilho `audit_log_append_only()` (criada na V5): em `DELETE` linha a linha, deixar passar só quando `current_setting('ctcore.audit_purge', true) = 'on'` e `old.occurred_at <= now() - interval '5 years'`; `UPDATE` e `TRUNCATE` continuam sempre recusados.
  - Função `purge_expired_audit(p_org uuid, p_cutoff timestamptz) returns integer`, `security definer`, `set search_path = public, pg_temp`: recusa corte posterior a `now() - interval '5 years'`; liga `ctcore.audit_purge` só na transação (`set_config(..., true)`), apaga de `audit_log` onde `organization_id = p_org and occurred_at <= p_cutoff`, devolve a contagem. `revoke all ... from public` e `grant execute` ao papel operacional, no molde da V52. A RLS forçada continua valendo (a função roda dentro do escopo da organização, como `purge_expired_notifications`).
  - Tabela `import_file` (`id uuid pk`, `organization_id` não nulo, `unit_id`, `storage_name text` não vazio, `created_at timestamptz` não nulo; chave estrangeira composta com `unit(organization_id, id)`; índice `(created_at)`); RLS habilitada e forçada com a política `organization_scope` do molde da V47. O papel operacional mantém `delete` (a rotina apaga a linha). A Sprint 17 acrescenta as colunas do lote (D6).
  - Reversão manual no cabeçalho do arquivo, como nas demais.
- API: não muda. Nenhuma rota nova, então sem OpenAPI, sem MSW e sem teste de rota; o isolamento é provado na RLS (CA10).
- Interface: não muda. Telas que este item pode mudar: nenhuma.
- Segurança: a única via de apagar auditoria é a função de guarda; o banco, não o Java, impõe os 5 anos (CA3, CA4). O papel operacional perde `delete`/`update` em `audit_log` (antes só o gatilho barrava). O log das rotinas leva só quantidade e tipo do erro. Auditoria de rotina sem dado pessoal.
- Arquivos:
  - A criar `backend/src/main/resources/db/migration/V90__retention_audit_and_import_file.sql`.
  - A criar `backend/src/main/java/br/com/ctcore/audit/AuditRetentionJob.java`, cópia estrutural de `notification/NotificationRetentionJob.java` (visto): `RETENTION_YEARS = 5`, `@Scheduled(cron = "0 30 3 * * *", zone = "UTC")`, `@SchedulerLock(name = "audit-retention")`, `runOnce()` com `Clock` injetado, `active_organization_ids()`, `transactions.provision(org, ...)` chamando `purge_expired_audit`; com contagem maior que 0, `AuditService.record` com ator `SYSTEM` (como em `LessonGenerationJob`) e ação `audit.retention_purged`.
  - A criar `backend/src/main/java/br/com/ctcore/storage/ImportFileRetentionJob.java`: `RETENTION_DAYS = 30`, cron `0 45 3 * * *` UTC, trava `import-file-retention`. Por organização: abrir o `OrganizationContext` (o `FileStorage` lê a organização dele; ver como `AnnouncementWrite` e os testes usam `Scopes`), listar `import_file` com `created_at <= corte`, `storage.delete(name)` (NotFound conta como apagado; outra falha deixa a linha e segue), `delete from import_file where id = :id`, e `import_file.retention_purged` com a quantidade se maior que 0.
  - Alterar `backend/src/main/java/br/com/ctcore/scheduling/DailyCatchUp.java`: dois parâmetros novos no construtor `@Autowired` e duas `Task` em UTC (`audit-retention`, `import-file-retention`).
  - A criar `docs/operacao/incidente-de-seguranca.md` (R7, conteúdo em D5).
  - Alterar `docs/especificacao/03-auditoria-e-lgpd.md`: RN-LGP-12 passa a citar o caminho do documento e o prazo; RN-AUD-04 e RN-LGP-08 ganham a frase de como são cumpridas (rotina diária). Regra mudou, a especificação muda primeiro (T1).
  - Testes a criar: `backend/src/test/java/br/com/ctcore/audit/AuditRetentionJobIT.java`, `backend/src/test/java/br/com/ctcore/storage/ImportFileRetentionJobIT.java`, `backend/src/test/java/br/com/ctcore/lgpd/IncidentProcedureTest.java`; alterar `backend/src/test/java/br/com/ctcore/scheduling/DailyCatchUpIT.java` para o CA12.
- Reuso: `NotificationRetentionJob` e a V52 (molde de função de guarda e laço de `grant`); `OrganizationTransactions.provision`; `AuditService.record` e `AuditActor.Type.SYSTEM`; `FileStorage.delete` e `FileStorage.NotFound`; `OrganizationBase`, `PostgresIT` e `Scopes` dos testes; seed com `infra/seed`: nada a acrescentar (a tabela nova nasce vazia e o seed não inventa arquivo de importação).
- Riscos: revogar `delete`/`update` do papel operacional em `audit_log` pode quebrar IT que limpa auditoria com o papel operacional (limpeza deve usar `adminJdbc()`; a construção roda o IT de auditoria e acusa o que quebrar). Gatilho agora depende da chave de sessão: um teste com chave ligada e linha nova (CA3) prova que ela não abre brecha. `FileStorage` exige contexto de organização; se `OrganizationContext.open` pedir um `OrganizationPrincipal` completo, usar o mesmo molde dos outros jobs que escrevem no armazenamento.

## 5. Tarefas

<!-- Só as tarefas usam caixa de marcar neste arquivo: é por elas que o `maestro` sabe o que falta construir. -->

- [x] T1: escrever o documento operacional `docs/operacao/incidente-de-seguranca.md` e ajustar RN-AUD-04, RN-LGP-08 e RN-LGP-12 em `docs/especificacao/03-auditoria-e-lgpd.md`; criar `IncidentProcedureTest` que lê os dois arquivos — cobre CA11 — prova: `./backend/mvnw -f backend/pom.xml test -Dtest=IncidentProcedureTest`
- [x] T2: migração `V90__retention_audit_and_import_file.sql` (gatilho, função de guarda, revogações, tabela `import_file` com RLS) — cobre a base de CA1 a CA4, CA6 e CA10; não é teste por si, a prova vem em T3 e T4 — prova: `bash infra/scripts/numeracao.sh`
- [x] T3: `AuditRetentionJob` com auditoria da rodada e `AuditRetentionJobIT` (CA1, CA2, CA3, CA4, CA5; inclui tentativa direta do papel operacional e corte menor que 5 anos) — cobre CA1 a CA5 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=AuditRetentionJobIT -Djacoco.skip=true`
- [x] T4: `ImportFileRetentionJob` e `ImportFileRetentionJobIT` (CA6 a CA10, com o armazenamento simulado e uma falha injetada) — cobre CA6 a CA10 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=ImportFileRetentionJobIT -Djacoco.skip=true`
- [x] T5: registrar as duas rotinas no `DailyCatchUp` e ajustar `DailyCatchUpIT` — cobre CA12 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=DailyCatchUpIT -Djacoco.skip=true`
- [x] T6: rodar o IT de auditoria existente e os que limpam `audit_log` depois das revogações da V90 e corrigir o que quebrar — não cobre critério novo: protege R2 contra regressão — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=AuditServiceIT -Djacoco.skip=true`

## 6. Decisões

- D1: a guarda de 5 anos é imposta no banco (gatilho com chave de sessão, função `security definer` e revogação de `delete`), não só no Java. Motivo: RN-AUD-01 diz que nada se apaga nem pela plataforma; só um caminho estreito, com piso de 5 anos, pode existir. Alternativa descartada: `delete` direto da rotina com o gatilho desligado, que abriria a tabela inteira.
- D2: a "organização cancelada" fica fora até existir situação de cancelamento e a exclusão dos dados da organização (Sprint 14 e RN-LGP-09). Hoje só há organização ativa, e a rotina processa `active_organization_ids()`. Se o dono quiser a regra pronta antes, ela é uma função irmã que apaga tudo da organização depois de 30 dias do cancelamento.
- D3: rotinas que apagam gravam um registro de auditoria da rodada (quantidade e corte), porque RN-AUD-02 manda auditar toda exclusão de dado e "Toda ação que altera dado grava na auditoria" vale para o sistema também. Alternativa descartada: só log técnico, que some em 30 dias (RN-LGP-11).
- D4: arquivo que não se consegue apagar fica no registro e é tentado todo dia, em vez de ser dado como apagado; o prazo "em até 30 dias" é meta com repetição diária, e a falha aparece no log por organização.
- D5 (muda o comportamento): o procedimento de incidente fixa que a plataforma (Dono da plataforma, `PLATFORM_OWNER`) avisa o Coordenador de cada organização afetada por e-mail em até 24 horas depois de confirmar o incidente que envolve dado pessoal, e dá os passos de contenção, avaliação, aviso e registro. Motivo: a plataforma é operadora e a organização é controladora (`03`, Objetivo), e a controladora precisa do aviso a tempo de comunicar a ANPD e os titulares. O prazo é decisão de produto e entra na lista que o advogado confirma (parágrafo final da seção de Regras). Alternativa: 72 horas, que descartei por deixar a controladora com pouco prazo.
- D6: o registro mínimo `import_file` nasce aqui para a rotina ter o que apagar e fica compatível com o que a Sprint 17 precisar (ela acrescenta colunas). Suposição: a #152/#153 guardam o arquivo pelo `FileStorage` com o nome em `storage_name`. Se guardarem de outro jeito, a Sprint 17 ajusta a rotina, que é pequena.
- D7: o caminho dos documentos operacionais é `docs/operacao/` (pasta nova). Alternativa: dentro de `docs/especificacao/`, que descrevi como regra de produto, não procedimento.
- D8: horários `03:30` e `03:45` UTC, depois da guarda de notificações (`03:15`), para não disputar a mesma janela.

## Construção

- T1 — arquivos: `docs/operacao/incidente-de-seguranca.md`, `docs/especificacao/03-auditoria-e-lgpd.md` (RN-AUD-04, RN-LGP-08, RN-LGP-12), `backend/src/test/java/br/com/ctcore/lgpd/IncidentProcedureTest.java` — prova: `./backend/mvnw -f backend/pom.xml test -Dtest=IncidentProcedureTest` → falhou antes da especificação, passou depois (1 teste)
- T2 — arquivos: `backend/src/main/resources/db/migration/V90__retention_audit_and_import_file.sql` — prova: `bash infra/scripts/numeracao.sh` → sem repetição; aplicada nos IT de T3 e T4
- T3 — arquivos: `audit/AuditRetentionJob.java`, `identity/ScopedAudit.java` (`system` passou a `public static`, para as rotinas reusarem o escopo interno), `AuditRetentionJobIT.java` — prova: `verify ... -Dit.test=AuditRetentionJobIT` → 3 testes, 0 falhas
- T4 — arquivos: `storage/ImportFileRetentionJob.java`, `ImportFileRetentionJobIT.java` — prova: `verify ... -Dit.test=ImportFileRetentionJobIT` → 4 testes, 0 falhas
- T5 — arquivos: `scheduling/DailyCatchUp.java`, `DailyCatchUpIT.java` — prova: `verify ... -Dit.test=DailyCatchUpIT` → 4 testes, 0 falhas
- T6 — prova: `verify -Dtest=SchedulerDisabledTest ... -Dit.test='AuditServiceIT,SchedulerLockIT,SeedDataIT'` → 41 testes, 0 falhas; nenhum IT existente limpava `audit_log` com o papel operacional (todos usam `adminJdbc()`), então nada precisou mudar
Testes do item: IncidentProcedureTest, AuditRetentionJobIT, ImportFileRetentionJobIT, DailyCatchUpIT, AuditServiceIT, SchedulerLockIT, SchedulerDisabledTest, SeedDataIT: todos verdes. Regressão não rodou aqui (é da verificação).
Desvios: (1) o `DailyCatchUpIT` monta o `DailyCatchUp` real com `createBean` porque o bean não existe no contexto de teste (partida em catch-up desligada); (2) as duas rotinas abrem o `OrganizationContext` (como `PortalRequestJob`) e usam `transactions.execute`, em vez de `provision`, para a auditoria e o `FileStorage` enxergarem a organização; (3) a rotina de arquivos apaga cada linha em transação própria, para a falha de um arquivo não desfazer os outros.
Referências visuais: nenhuma (sem tela).
Não é do item: nada.

## Verificação

### Rodada 1 — OK — 2026-12-15, estado f29e22d72ae384a0e867b7f62b2f5f613a811295

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `AuditRetentionJobIT` (3 testes verdes): 5 anos e 1 dia/exatos somem, 5 anos menos 1 dia fica |
| CA2 | PASSOU | mesmo IT: duas organizações, contagem total 4, cada uma no próprio escopo |
| CA3 | PASSOU | IT: `delete`/`update` do papel operacional recusados (`permission denied`), também com a chave ligada |
| CA4 | PASSOU | IT: função recusa corte de 4 anos ("5 years"); nada apagado |
| CA5 | PASSOU | IT: `audit.retention_purged` (SYSTEM, `audit_log`) sem conteúdo apagado; 2ª rodada não grava |
| CA6 | PASSOU | `ImportFileRetentionJobIT` (4 verdes): 31 e 30 dias saem, 29 fica |
| CA7 | PASSOU | IT: falha deixa a linha, NotFound conta como apagado, nova rodada apaga |
| CA8 | PASSOU | IT: outra organização processada; log só com tipo do erro, sem nome de arquivo |
| CA9 | PASSOU | IT: `import_file.retention_purged` com contagem; sem apagados não grava |
| CA10 | PASSOU | IT: RLS de `import_file` impede ler, apagar e inserir na outra organização |
| CA11 | PASSOU | `IncidentProcedureTest` verde na regressão rápida (209 testes) |
| CA12 | PASSOU | `DailyCatchUpIT` (4 verdes): tarefas reais com os dois nomes iguais aos de `@SchedulerLock` |

Comandos:
- `bash infra/scripts/numeracao.sh` → sem repetição
- `./backend/mvnw -f backend/pom.xml test` → 209 testes, 0 falhas
- `verify -Dtest=NaoExiste ... -Dit.test='AuditRetentionJobIT,ImportFileRetentionJobIT,DailyCatchUpIT,AuditServiceIT' -Djacoco.skip=true` → 18 testes, 0 falhas
- Sem tela: front-end, e2e e visual não se aplicam. `mvnw verify` completo e JaCoCo ficam para o CI.

Instáveis: nenhum
Achados: nenhum

## Entrega

O que muda: a auditoria com 5 anos ou mais sai por uma rotina diária (`AuditRetentionJob`, 03:30 UTC), e só pela função `purge_expired_audit`, que o banco limita a 5 anos; o papel operacional perde `delete` e `update` em `audit_log`. Os arquivos de importação saem do armazenamento e do registro em 30 dias (`ImportFileRetentionJob`, 03:45 UTC), com repetição diária para o que falhar. A tabela `import_file` nasce com RLS. O procedimento de incidente fica em `docs/operacao/incidente-de-seguranca.md`, com o prazo de 24 horas, e a especificação aponta para ele. As duas rotinas entram no `DailyCatchUp`.

Verificação: rodada 1 `OK` (estado `f29e22d7`): 12 critérios passaram; `./backend/mvnw -f backend/pom.xml test` com 209 testes, 0 falhas; os ITs do item com 18 testes, 0 falhas; `numeracao.sh` sem repetição.

Decisões que o revisor precisa conhecer: D1 (guarda no banco, não só no Java), D2 (organização cancelada fora deste item), D5 (aviso em até 24 horas, decisão de produto marcada `decidido pelo agente`; o advogado confirma), D6 (`import_file` mínimo, a Sprint 17 acrescenta colunas) e D8 (horários depois da guarda de notificações).

Base: `origin/dev` avançou uma vez (`142daada`, só `AGENTS.md`); trazida por merge, sem conflito. A regressão não foi rodada de novo porque essa mudança não toca código.

Limitações: sem tela, sem rota e sem OpenAPI. O `mvnw verify` completo e o JaCoCo ficam para o CI.
