# 375 — Editar comunicado agendado

Origem: issue #375 (encaixe da Sprint 09), RN-COM-06 em `docs/especificacao/13-comunicacao-e-notificacoes.md` e D11 da #82. Branch: `item/375-editar-comunicado-agendado`.
Tempos: especificar 3 min · construir 15 min (1 rodada de correção) · verificar 26 min (regressão 24 min; 2 rodadas) · entregar 5 min

## 1. Objetivo

Coordenador e Administrador alteram um comunicado ainda agendado (título, texto, destino, canais e horário) pela API, sem precisar cancelar e recriar, e recebem a prévia de destinatários recalculada.

Fora do escopo: tela ou botão de editar no front-end (D6); ler um comunicado só (`GET /announcements/{id}`); enviar na hora pela edição (D2); limpeza de imagens (saiu com a #911).

## 2. Requisitos

- R1: `PUT /api/v1/announcements/{id}` substitui título, texto, tipo, destino, canais, "fixar até" e horário do comunicado agendado, com as mesmas validações da criação, inclusive RNF-53 (RN-COM-06, RN-COM-05; D2).
- R2: A resposta traz a prévia de destinatários recalculada para o destino e os canais novos (RN-COM-09; D5).
- R3: Comunicado enviado não é editado: 409 `ANNOUNCEMENT_ALREADY_SENT`, e o gatilho `announcement_sent_is_final` não muda (RN-COM-06).
- R4: Edita quem pode enviar para o destino antigo e para o novo: Coordenador (tudo) e Administrador (unidades dele); Professor, Aluno e Responsável não editam; outra organização não enxerga (RN-COM-01).
- R5: Mudar o dia do envio ou a unidade respeita o limite de 20 por dia do dia e da unidade novos (RN-COM-07; D4).
- R6: O envio agendado não sai antes do horário novo nem com conteúdo antigo quando a edição acontece junto com a tarefa de envio (RN-COM-06; D7).
- R7: A edição grava `announcement.update` na auditoria, sem o texto do corpo.
- R8: Comunicado ligado a um dia sem aula não é editado por esta rota (D1).

## 3. Critérios de aceite

- CA1 (R1): dado um agendado da unidade, quando o Coordenador faz `PUT` com outro título, texto, tipo, destino (turma, unidade, alunos selecionados), canais, `pinnedUntil` e `sendAt`, então 200, a linha e `announcement_student` refletem só os valores novos (os destinatários antigos saem), o `author_account_id` não muda e o comunicado continua agendado, sem e-mail enviado.
- CA2 (R1): dado um agendado, quando o `PUT` vem sem `sendAt`, com `sendAt` no passado, com `sendAt` depois de `aboutDate`/`aboutTime`, com título vazio, corpo inválido, `imageName`, `noClassDayId`, canal `PUSH` ou turma desativada, então 400 no campo e a linha não muda.
- CA3 (R2): dado um agendado, quando o destino ou os canais mudam, então a resposta é igual à de `POST /announcements/preview` para a mesma entrada, e `estimatedRecipients` da lista acompanha o destino novo.
- CA4 (R3): dado um comunicado enviado, quando qualquer gestor com alcance faz `PUT`, então 409 `ANNOUNCEMENT_ALREADY_SENT` e a linha não muda.
- CA5 (R4): dado um agendado, quando Professor (autor ou não), Aluno ou Responsável fazem `PUT`, então 403; anônimo, 401; Administrador em comunicado de outra unidade ou para a organização inteira, ou movendo o da unidade dele para outra unidade ou `ORGANIZATION`, 403; nada muda.
- CA6 (R4): dado um agendado da organização A, quando o Coordenador de B faz `PUT`, então 404; e o Coordenador de A usando turma, unidade ou aluno de B como destino recebe 404; nada muda. `id` inexistente: 404.
- CA7 (R5): dado um dia já com 20 comunicados na unidade, quando um agendado de outro dia é movido para ele, então 409 `ANNOUNCEMENT_DAILY_LIMIT`; e um dos 20 daquele dia pode ser editado sem mudar de dia.
- CA8 (R6): dado um agendado cujo `scheduled_for` é posterior ao `now` passado ao `AnnouncementSender.dispatch`, quando `dispatch` é chamado (a tarefa listou antes de a edição adiar), então devolve -1, `sent_at` segue nulo e nenhum e-mail é gravado.
- CA9 (R7): depois de uma edição aceita há uma linha `announcement.update` com título, tipo, destino, canais e horário antes e depois, sem o corpo; recusa não grava auditoria.
- CA10 (R8): dado um agendado com `no_class_day_id` (inclusive a véspera do recesso e o automático de feriado), quando o Coordenador faz `PUT`, então 409 `CONFLICT` no campo `noClassDayId` e nada muda.

## 4. Plano técnico

- Dados: não muda (sem migração). O papel operacional já tem `UPDATE` em `announcement` (V45) e `DELETE` em `announcement_student`/`announcement_class`.
- API: `PUT /api/v1/announcements/{id}`, corpo `AnnouncementDraft` (o mesmo do `POST`), resposta 200 `AnnouncementPreview`. Erros: 400 (campo), 401, 403, 404, 409 (`ANNOUNCEMENT_ALREADY_SENT`, `ANNOUNCEMENT_DAILY_LIMIT`, `CONFLICT`).
  - Ordem: permissão `ANNOUNCEMENTS` (403), validação do corpo (400), e numa transação só: ler a linha com `for update` (404), alcance da unidade atual (403), enviado (409), ligada a dia sem aula (409), `AnnouncementTargets.resolve` do destino novo, `pinnedUntil`, `checkWindow`, limite, `update ... where sent_at is null` (0 linhas: 409 enviado), apagar e regravar `announcement_student`/`announcement_class`, auditoria, prévia.
  - Limite: só quando (unidade, dia local de `sendAt`) difere do atual; mesmo `pg_advisory_xact_lock` do `insert` e `usedOn` sem alteração (o próprio comunicado ainda não está no dia novo).
- Envio: `AnnouncementSender.dispatch` passa a travar antes, em instrução separada, `select 1 from announcement where organization_id = :org and id = :id and sent_at is null and scheduled_for <= :now for update` (vazio: -1). O `select` seguinte, numa instrução nova, já lê o conteúdo editado. O envio na hora grava `scheduled_for = now` e passa o mesmo `now`.
- Interface: não muda. Só o handler MSW `put /announcements/{id}` para bater com o contrato.
- Segurança: alcance sempre do principal; isolamento no código (`organization_id` em toda consulta) e RLS; CSRF e bloqueio por assinatura em somente leitura já valem para qualquer `PUT`; auditoria sem o corpo.
- Arquivos (em `backend/src/main/java/br/com/ctcore/communication/`):
  - `AnnouncementController`: método `update` com `@PutMapping("/api/v1/announcements/{id}")`.
  - `AnnouncementWrite`: extrair de `create` a validação do `Draft` (método privado) e de `preview` o cálculo da `Preview`; novo `update(who, id, draft, ip)`; a gravação de `announcement_class`/`announcement_student` de `insert` vira método privado usado pelos dois.
  - `AnnouncementTargets`: método de pacote que dá 403 se o perfil não alcança a unidade (usa `permissions.grant`; unidade nula só passa para o Coordenador).
  - `AnnouncementSender.dispatch`: a trava acima.
  - A criar: `backend/src/test/java/br/com/ctcore/communication/AnnouncementUpdateIT.java` (estende `AnnouncementBase`; datas fixas em 2099).
  - `docs/openapi.yaml`: `put` em `/announcements/{id}` e a descrição de `AnnouncementDraft` citando o `PUT`.
  - `docs/especificacao/13-comunicacao-e-notificacoes.md`: RN-COM-06 (edição pela API; `sendAt` obrigatório; dia sem aula se altera na agenda; a tela ainda não existe).
  - `frontend/src/mocks/handlers.ts` (handler novo, reaproveitando as validações do `post /announcements`) e `frontend/src/mocks/announcements-send.msw.test.ts`.
- Reuso: `Draft`, `Preview`, `channels`, `AnnouncementText.validate`, `checkWindow`, `zoneOf`, `usedOn`, `AnnouncementTargets.resolve`, `ErrorCode.ANNOUNCEMENT_ALREADY_SENT`, `AnnouncementBase`.
- Riscos: a trava em `dispatch` afeta o envio na hora e a tarefa (percebido em `AnnouncementSendJobIT` e `AnnouncementCreateIT`); a extração em `create` pode mudar a ordem dos erros (percebido em `AnnouncementCreateIT`).

## 5. Tarefas

- [x] T1: rota `PUT` (controller, `AnnouncementWrite.update`, alcance em `AnnouncementTargets`, auditoria) com `AnnouncementUpdateIT` — cobre CA1, CA2, CA3, CA4, CA5, CA6, CA7, CA9, CA10 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=AnnouncementUpdateIT -Djacoco.skip=true`
- [x] T2: trava e rechecagem de horário em `AnnouncementSender.dispatch`, com o caso no `AnnouncementUpdateIT` — cobre CA8 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test='AnnouncementUpdateIT,AnnouncementSendJobIT,AnnouncementCreateIT' -Djacoco.skip=true`
- [x] T3: contrato e especificação (`docs/openapi.yaml`, RN-COM-06) — não cobre critério: o OpenAPI é a fonte do contrato e a regra muda junto — prova: `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest'`
- [x] T4: handler MSW do `PUT` (200, 400, 403, 404, 409) e teste — cobre CA4 e CA5 no simulado — prova: em `frontend/`, `npx vitest run src/mocks/announcements-send.msw.test.ts`

## 6. Decisões

- D1 (muda o comportamento): comunicado ligado a um dia sem aula (aviso do recesso, véspera, feriado automático) não é editado aqui: 409. Motivo: a agenda apaga e recria esses avisos quando o dia muda (`noClassDayNotice`, `noClassDayEve`), o que jogaria a edição fora e deixaria `notice_at` divergente; o texto muda pelo motivo do dia. Alternativas: permitir e aceitar a sobrescrita; sincronizar o dia sem aula. Cancelar continua como hoje.
- D2 (muda o comportamento): o `PUT` é a representação inteira, com o mesmo corpo do `POST`: além dos cinco campos da issue, `type` é obrigatório e `pinnedUntil` ausente tira a fixação; `sendAt` é obrigatório (a edição não envia na hora: para isso, cancelar e enviar). Alternativas: corpo parcial; `sendAt` ausente enviar agora.
- D3: quem edita é quem cancela (Coordenador; Administrador da unidade), exigido no destino antigo e no novo; o autor original é mantido e quem editou fica na auditoria. Alternativa: trocar o autor.
- D4: o limite do dia só é conferido quando a unidade ou o dia do envio muda, para não barrar a correção de texto num dia já cheio. Alternativa: conferir sempre, descontando o próprio.
- D5: "recalcula a prévia" é a resposta 200 com `AnnouncementPreview`; nada de contagem é gravado no agendado (a lista já estima na hora). Alternativa: 204 e o cliente chamar `/preview`.
- D6 (muda o comportamento): só a API. A issue pede o `PUT`, é `back-end`, e a tela exigiria também ler o comunicado (corpo e canais não saem na lista). Pela RNF-57 o botão não aparece desabilitado (vale sobre o "Editar, Em breve" de `docs/auditoria/auditoria-canvas-sprint-10.5.md`). A tela fica para issue própria.
- D7: a tarefa de envio lista os vencidos numa transação e envia em outra; sem travar e reconferir, uma edição no meio mandaria o e-mail antigo ou antes da hora.

## Construção

- T1 — arquivos: `backend/src/main/java/br/com/ctcore/communication/{AnnouncementController,AnnouncementWrite,AnnouncementTargets}.java`, `backend/src/test/java/br/com/ctcore/communication/AnnouncementUpdateIT.java` — prova: `verify -Dit.test=AnnouncementUpdateIT` → 7 testes, 0 falhas
- T2 — arquivos: `backend/src/main/java/br/com/ctcore/communication/AnnouncementSender.java`, caso CA8 no `AnnouncementUpdateIT` — prova: `verify -Dit.test='AnnouncementUpdateIT,AnnouncementSendJobIT,AnnouncementCreateIT'` → SendJob 2/2 e Create 8/8; a única falha (anônimo dava 302 por erro do próprio teste, sem HTTPS) foi corrigida e o `AnnouncementUpdateIT` rodou de novo: 7/7
- T3 — arquivos: `docs/openapi.yaml`, `docs/especificacao/13-comunicacao-e-notificacoes.md` — prova: `test -Dtest='OpenApiContractTest,ContractRoutesTest'` → 7 testes, 0 falhas
- T4 — arquivos: `frontend/src/mocks/handlers.ts` (validações do `POST` e cálculo da prévia extraídos para uso dos dois), `frontend/src/mocks/announcements-send.msw.test.ts` — prova: `npx vitest run src/mocks/announcements-send.msw.test.ts` → 13/13

Testes do item: os acima; em `frontend/`, `npm run lint` e `npm run typecheck` → sem erros.
Regressão: não roda nesta fase (é da verificação e do CI).
Desvios: a trava do limite diário saiu de `insert` para `checkDailyLimit`, usada pelo `POST` e pelo `PUT`; o aviso automático (sem autor), que não conta para o limite, deixou de tomar a trava.
Referências visuais: nenhuma (sem tela).

### Correção da rodada 1

Causa: `produto`.

- CA9, destino antes e depois na auditoria: `announcement.update` passa a gravar `unitId` e `studentIds` (ids em ordem) além de `target` — arquivos: `backend/src/main/java/br/com/ctcore/communication/AnnouncementWrite.java`, `backend/src/test/java/br/com/ctcore/communication/AnnouncementUpdateIT.java` (asserção de troca de alunos em `replaces` e caso novo `auditsUnitChange`) — prova: `verify -Dit.test=AnnouncementUpdateIT` → sem a correção, 2 falhas (os dois casos novos); com ela, 8/8

## Verificação

### Rodada 1 — CORRIGIR_CODIGO — 24/12/2026, estado b1ab4bbd1fce76f1543fd773369e21a15b391dd9

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `AnnouncementUpdateIT.replaces` (7/7) |
| CA2 | PASSOU | `AnnouncementUpdateIT.invalid` |
| CA3 | PASSOU | `replaces`: resposta igual à do `/preview`; `estimatedRecipients` = 2 |
| CA4 | PASSOU | `AnnouncementUpdateIT.sent` |
| CA5 | PASSOU | `AnnouncementUpdateIT.access` |
| CA6 | PASSOU | `AnnouncementUpdateIT.access` |
| CA7 | PASSOU | `AnnouncementUpdateIT.dailyLimit` |
| CA8 | PASSOU | `AnnouncementUpdateIT.postponedIsNotSent` |
| CA9 | NÃO PASSOU | o destino antes e depois se perde quando só muda a unidade ou os alunos (ver achado) |
| CA10 | PASSOU | `AnnouncementUpdateIT.noClassDay` |

Comandos:
- `mvnw test` → 242 testes, 0 falhas
- `mvnw verify -Dit.test='AnnouncementUpdateIT,AnnouncementSendJobIT,AnnouncementCreateIT'` → 17 testes, 0 falhas
- `npm run lint`, `typecheck`, `build` → sem erros; `test:estrutura` → sem falhas
- `npx vitest run` dos testes de comunicados (MSW, `features/announcements`, `PortalAnnouncementsPage`) → 8 arquivos, 113 testes, 0 falhas (`handlers.ts` é compartilhado e fica fora do `vitest related`)
- e2e e visual: não se aplicam (o item não muda tela)

Achados:
- obrigatório, código, `AnnouncementWrite.update` (`target()` e `audited()`) — esperado (R7, CA9): a linha `announcement.update` traz o destino antes e depois; observado: `target()` devolve só `UNIT`, `STUDENTS` ou `MODALITY:<id>`, sem a unidade nem os alunos, e `AuditSanitizer.diff` descarta a chave com valor igual; então mover da unidade A para a B (de `UNIT` para `UNIT`, ou a mesma modalidade em outra unidade) ou trocar os alunos selecionados não deixa destino algum em `before_data`/`after_data`; evidência: leitura de `target()` e de `AuditSanitizer.diff` (o `replaces` só confere título e horário); corrigir: incluir no `audited()` a unidade do destino e, em `STUDENTS`, os ids dos alunos (antes e depois), com asserção no `AnnouncementUpdateIT` para troca de unidade e de alunos.
- sugestão, especificação, RNF-53 — `aboutDate`/`aboutTime` não são gravados, então o `PUT` sem eles não confere a janela do fato (mesmo comportamento da criação).

### Rodada 2 — OK — 24/12/2026, estado dbdcca7d69fb6987ae9ece4da165c2d27276e752

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `AnnouncementUpdateIT` (8/8), caso `replaces` |
| CA2 | PASSOU | `AnnouncementUpdateIT.invalid` |
| CA3 | PASSOU | `AnnouncementUpdateIT.replaces` |
| CA4 | PASSOU | `AnnouncementUpdateIT.sent` |
| CA5 | PASSOU | `AnnouncementUpdateIT.access` |
| CA6 | PASSOU | `AnnouncementUpdateIT.access` |
| CA7 | PASSOU | `AnnouncementUpdateIT.dailyLimit` |
| CA8 | PASSOU | `AnnouncementUpdateIT.postponedIsNotSent` |
| CA9 | PASSOU | `replaces` confere `studentIds` antes e depois; `auditsUnitChange` confere `unitId`; o corpo não aparece na auditoria |
| CA10 | PASSOU | `AnnouncementUpdateIT.noClassDay` |

Achado obrigatório da rodada 1 (destino na auditoria): corrigido. Desde a rodada 1 só mudaram `AnnouncementWrite` (leitura e `audited()`), o `AnnouncementUpdateIT` e este arquivo.

Comandos:
- `mvnw test` → 242 testes, 0 falhas
- `mvnw verify -Dit.test='AnnouncementUpdateIT,AnnouncementSendJobIT,AnnouncementCreateIT' -Djacoco.skip=true` → 18 testes, 0 falhas
- `npm run lint`, `typecheck`, `build` → sem erros; `test:estrutura` → 45 arquivos, 967 testes, 0 falhas
- `npx vitest run announcement Announcement` → 8 arquivos, 113 testes, 0 falhas
- e2e e visual: não se aplicam (o item não muda tela)

Achados: nenhum obrigatório.
- sugestão, especificação, RNF-53 — mantida da rodada 1.

## Entrega

Adiciona `PUT /api/v1/announcements/{id}` para editar um comunicado agendado (título, texto, tipo, destino, canais, "fixar até" e horário), com as mesmas validações da criação, e responde com a prévia recalculada. O envio agendado trava o comunicado antes de enviar e reconfere o horário, para não mandar conteúdo antigo nem antes da hora quando a edição cai no meio da tarefa.

Verificação: os 10 critérios de aceite passaram na rodada 2 (`AnnouncementUpdateIT`, 8 testes; `AnnouncementSendJobIT` e `AnnouncementCreateIT` sem regressão). A rodada 1 achou que a auditoria não guardava o destino quando só mudavam a unidade ou os alunos; corrigido, com asserção para as duas trocas.

Decisões (ver "Decisões" acima): D1 (comunicado ligado a dia sem aula não é editado: 409), D2 (o `PUT` é a representação inteira, `sendAt` obrigatório), D6 (só a API; a tela fica para issue própria).

Limitações: sem tela de edição; a edição não aceita envio na hora; `aboutDate`/`aboutTime` não são gravados, então a janela do fato não é conferida no `PUT` (mesmo comportamento da criação).

Regressão local: não rodou nesta fase; a da verificação passou (`mvnw test` 242/0; `npm run lint`, `typecheck`, `build` e `test:estrutura` sem falhas).
