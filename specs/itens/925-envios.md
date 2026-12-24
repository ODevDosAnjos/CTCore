# 925 — Envios: histórico dos e-mails enviados em Comunicados e na ficha do aluno

Origem: issue #925. Branch: `item/925-envios`.
Tempos: especificar 8 · construir 79 (só a etapa 2 e as correções, 3 rodadas de correção; a sessão da etapa 1 não anotou o tempo) · verificar 138 (regressão 128; 4 rodadas) · entregar 3

## 1. Objetivo

A gestão consulta todo e-mail que o sistema mandou (automáticos e comunicados), em Operação › Comunicados › aba "Envios" e, filtrado pelo aluno, na ficha, para responder a quem diz que não recebeu (RF-COM-04, decisão 58).

Fora do escopo: rastrear abertura; reenviar ou editar e-mail pela tela; corrigir o endereço pela aba; SMS e push; devolução real (bounce) do fornecedor (Sprint 22, já há a porta `EmailBounces`); e-mails de conta que não são de uma organização (redefinição e troca de senha, novo acesso, troca de e-mail, cadastro da organização, sugestão para a plataforma).

## 2. Requisitos

- R1. Todo e-mail de organização fica registrado com a organização: os que já passam `org` e também convite, desligamento de responsável, maioridade e transferência de coordenação (D2).
- R2. A situação mostrada é "Enviado" (`SENT`) ou "Não entregue" (`FAILED`, `BOUNCED`, `SKIPPED` por `EMAIL_PROBLEM`); o que não saiu por outro motivo não aparece (RN-COM-14, D3).
- R3. Aba "Envios" com destinatário, assunto, data, hora e situação; nos comunicados, "Lido no portal"; mais recentes primeiro, paginada, com filtros de período, situação, tipo (Comunicado ou Automático) e busca por e-mail.
- R4. Endereço hoje marcado "Com problema" aparece sinalizado na linha (RN-COM-14, RN-ALU-10).
- R5. A ficha do aluno tem a aba "Envios" com a mesma lista, só com os endereços do aluno e, se menor, dos responsáveis (D4).
- R6. Perfis (D5): Coordenador vê a organização; Administrador só os e-mails de alunos no alcance dele e dos responsáveis deles; Professor, portal e outras organizações não veem. A aba de Comunicados exige `ANNOUNCEMENTS`; a da ficha, `STUDENT_MANAGE` e o alcance da ficha.
- R7. O registro de e-mail de organização fica por 12 meses; o de conta continua em 30 dias (D1).
- R8. Anonimizar o aluno apaga o registro dos e-mails dele e dos responsáveis que ficam sem outro aluno (RN-LGP-06).
- R9. `email_message` passa a ter row-level security por organização, sem quebrar a tarefa de reenvio.

## 3. Critérios de aceite

- CA1 (R1). Ao disparar convite, desligamento de responsável, maioridade e transferência de coordenação, a linha gravada tem `organization_id`; o envio em si não muda (convite a endereço "Com problema" continua saindo).
- CA2 (R2). Com uma linha em cada situação, a lista devolve `SENT` ("Enviado") para `SENT`, e `FAILED`/`BOUNCED`/`SKIPPED`+`EMAIL_PROBLEM` como `NOT_DELIVERED` ("Não entregue"), e omite `PENDING`, `DISABLED` e `SKIPPED`+`OPT_OUT`.
- CA3 (R3). Comunicado enviado por e-mail e aberto no portal por uma conta aparece com "Lido no portal" só na linha do e-mail dessa conta; e-mail automático não tem leitura.
- CA4 (R3). Cada filtro (`from`, `to`, `status`, `kind`, `q`) e a paginação restringem o resultado; valor inválido dá 422; sem resultado, estado vazio.
- CA5 (R4). Marcar o endereço "Com problema" faz a linha voltar com `emailProblem: true` e a tela mostrar o selo.
- CA6 (R5). A ficha de um adulto mostra só o e-mail dele; a de um menor, o dele (se houver) e os dos responsáveis; aluno sem e-mail nem responsável mostra vazio.
- CA7 (R6, R9). Organização A nunca vê linha da B (filtro no código e RLS); Administrador não vê e-mail de aluno de outra unidade (lista) e recebe 404 na ficha dele; Professor e conta do portal recebem 403 nas duas rotas.
- CA8 (R7). A limpeza apaga linha de organização com mais de 12 meses (inclusive `FAILED`) e de conta com mais de 30 dias; mantém as demais.
- CA9 (R8). Depois de anonimizar, não sobra linha com o e-mail antigo do aluno; a de responsável com outro aluno fica.
- CA10 (R3, R5). As duas abas têm os quatro estados, funcionam em 360 px, passam no axe nos dois temas, seguem `?aba=envios` dentro da moldura (RNF-56) e têm referência visual.

## 4. Plano técnico

- Dados: `V121__email_history.sql` (conferir o número livre): `email_message.announcement_id uuid` (sem FK: não travar limpeza), índice `(organization_id, created_at desc)`, RLS `enable` + `force` com política `organization_id is null or nullif(current_setting('app.organization_id', true),'') is null or organization_id = ...::uuid` (sem contexto vê tudo: reenvio e devolução), mesma condição no `with check`, e grants como nas migrações existentes se faltarem. Seed `40-envios.sql`.
- Back-end:
  - `mail/EmailService`: método que grava a organização sem as regras de pular (D2); `send` do comunicado recebe `announcement_id`.
  - `mail/EmailRetryJob`: prazos do R7.
  - Chamadores sem organização: `identity/AccountMailer` e `EmailAccountMailer` (`invite` ganha `org`), `identity/InviteService` (incluindo `sendInvite` e seus chamadores em `student/EnrollmentConclusion` e `StudentGuardians`), `StudentGuardians` (desligamento), `student/MajorityNoticeJob`, `organization/CoordinationTransfer`; `communication/AnnouncementSender` passa o id.
  - `student/EmailHistory` (a criar) e controller: `GET /api/v1/emails` e `GET /api/v1/students/{id}/emails`, uma consulta só. Fica no pacote `student` para reutilizar `Students.requireAccess`, `detail` (alcance e 404) e `reachPredicate` (hoje privado; vira de pacote). "Lido": `exists` em `announcement_read` + `account` pelo e-mail.
  - `student/StudentAnonymization`: apagar as linhas antes de limpar o e-mail.
- Contrato e MSW: `docs/openapi.yaml`, `mocks/handlers.ts` com dados fictícios (Enviado, Não entregue, lido, Com problema). Item: `recipient`, `subject`, `sentAt`, `status` (`SENT`|`NOT_DELIVERED`), `kind` (`ANNOUNCEMENT`|`AUTOMATIC`), `read` (null no automático), `emailProblem`.
- Front-end: componente `features/emails/EmailList` (a criar) sobre `components/query/ListPage` (cartões no celular), com a rota como parâmetro; `AnnouncementsPage` ganha as abas com `useTabParam` e cabeçalho comum; `StudentRecordPanel` ganha a aba `envios` só quando `canEdit`; textos em pt-BR.
- Especificação: RF-COM-04 ganha D1 a D5.
- Telas que este item pode mudar: Operação › Comunicados (`comunicados`, `comunicados-cancelar`, `comunicados-limite`, `comunicados-celular`) e ficha do aluno (todos os casos `ficha-aluno*` que mostram a barra de abas). Casos novos: `comunicados-envios`, `ficha-aluno-envios`. A ficha vista pelo Professor não muda.
- Riscos: as abas de Comunicados dividem o endereço (`pagina`, `from`, `to`): trocar de aba deve limpar os filtros da outra; RLS nova em tabela usada por tarefas (cobrir com os IT de e-mail existentes); mudança de assinatura de `AccountMailer` pode tocar testes.

## 5. Tarefas

Etapa 1 — servidor
- [x] T1 Migração, `EmailService`, limpeza e chamadores com organização (CA1, CA8). IT do registro e da limpeza.
- [x] T2 `EmailHistory`, rotas, OpenAPI (CA2 a CA7). `EmailHistoryIT` com filtros, perfis e isolamento, mais um caso de RLS; testes de contrato.
- [x] T3 Anonimização (CA9) e seed. IT de anonimização; `SeedDataIT`.

Etapa 2 — telas
- [x] T4 MSW, `EmailList` e aba em Comunicados (CA3 a CA5, CA10). Teste do componente e da aba, com relógio fixo.
- [x] T5 Aba na ficha (CA6, CA10). Teste da ficha (gestão vê, Professor não).
- [x] T6 E2e das duas abas dentro da moldura, casos visuais novos e referências afetadas; RF-COM-04 na especificação (CA10). `npm run test:estrutura`, `e2e:full -- comunicados ficha`, `test:visual:docker`.

## 6. Decisões

- D1 (muda o produto). Quanto tempo de histórico: hoje o registro sai em 30 dias. Opções: manter 30 dias; 12 meses; para sempre. Escolhido 12 meses para e-mail de organização: 30 dias não responde "não recebi a cobrança do mês retrasado", e guardar para sempre acumula dado pessoal sem uso. Não há histórico anterior ao que já está na tabela.
- D2 (muda o produto). O convite é "e-mail enviado" e é o caso mais comum de "não recebi": entra, com os outros avisos que são da organização. Passam a ter organização sem ganhar a regra de pular endereço "Com problema", para não mudar quem recebe. E-mails de segurança da conta ficam fora: valem para várias organizações e mostrá-los a uma vazaria atividade da conta.
- D3 (muda o produto). Só há "Enviado" e "Não entregue": o que ainda está em tentativa, o desligado e o recusado por quem desligou os avisos não são nenhum dos dois e não aparecem.
- D4. O e-mail é ligado ao aluno pelo endereço atual (sem coluna de aluno nos cerca de 20 pontos de envio). Consequências: responsável com dois filhos mostra nas duas fichas o que foi para o endereço dele; e-mail mandado para um endereço antigo sai da ficha (continua na aba Envios do Coordenador). Alternativa, se o dono quiser exatidão: gravar o aluno em cada envio.
- D5 (muda o produto). O Administrador vê na aba Envios só e-mails de alunos das unidades dele e dos responsáveis; avisos à equipe ficam só com o Coordenador, porque o registro não tem unidade.
- D6. Colunas de data e hora e o filtro de período usam o fuso `America/Sao_Paulo` (o registro não tem unidade); sem período escolhido, a lista traz tudo o que está guardado.

## 7. Construção

### Etapa 1 — servidor
- T1: `V121__email_history.sql` (número livre), `EmailService.sendUnfiltered`, prazos em `EmailRetryJob`, organização em `AccountMailer.invite`, `InviteService.sendInvite`, `StudentGuardians`, `MajorityNoticeJob`, `CoordinationTransfer`; `AnnouncementSender` grava `announcement_id` depois do envio. Prova: `EmailHistoryIT` (CA1, CA8) e asserções de organização em `MajorityNoticeJobIT`, `StudentGuardiansIT`, `CoordinationTransferIT`: passaram.
- T2: `student/EmailHistory` e `EmailHistoryController`, `docs/openapi.yaml`. Prova: `EmailHistoryIT` (CA2 a CA7, RLS), 9 testes, e `OpenApiContractTest,ContractRoutesTest`: passaram.
- T3: exclusão em `StudentAnonymization`, `infra/seed/40-envios.sql`. Prova: `EmailHistoryIT` (CA9) e `SeedDataIT`: passaram.
- Desvios: a limpeza passa a apagar também o `FAILED` de conta com mais de 30 dias (leitura de CA8); filtro ou página inválidos nas duas rotas dão 422, como pede o CA4 (as outras listas dão 400); `Students.reachPredicate` continuou privado (bastou `Students.inUnits`); commit por etapa, como manda o AGENTS.md.

### Pausa para troca de sessão (24/12/2026, ~16:00)

Fase: construção (fase 3), interrompida pelo dono no meio da etapa 2 (front-end). Sem verificação ainda.

- Pronto: especificação; etapa 1 (T1 a T3, servidor), já em commit na branch.
- Em andamento: T4 e T5, com código parcial no commit `WIP` (`frontend/src/features/emails/`, `AnnouncementsPage.tsx`, `StudentRecordPanel.tsx`, `useListTo.ts`, `useQueryParams.ts`, `handlers.ts`, `pt-BR.json`).
- Nada do front foi testado: `lint`, `typecheck` e testes não rodaram sobre esse código.
- Falta: fechar T4 e T5 com os testes, depois T6.
- Atenção: `useListTo.ts` e `useQueryParams.ts` são arquivos compartilhados; conferir a necessidade da mudança.
- Retomar com `construir 925`.

### Etapa 2 — telas
- T4: `features/emails/EmailList.tsx`, aba em `AnnouncementsPage.tsx`, `pt-BR.json`, `handlers.ts`, `useQueryParams.ts` (`QueryPrefix`: os filtros da aba são `envios.*`, porque o endereço é dividido com a lista de comunicados e com o caminho de volta da ficha) e `useListTo.ts`. Prova: `npx vitest run src/features/announcements/AnnouncementsPage.test.tsx` (CA3, CA4, CA5, CA10): 21 passaram.
- T5: aba na ficha em `StudentRecordPanel.tsx`, só para a gestão. Prova: `npx vitest run src/features/students/StudentRecordPanel.test.tsx` (CA6; Professor sem a aba): 45 passaram.
- T6: e2e em `comunicados.spec.ts` e `ficha.spec.ts`; casos visuais `comunicados-envios` e `ficha-aluno-envios`; RF-COM-04 na especificação. Provas: `npm run test:estrutura`: 963 passaram; `npm run e2e:full -- comunicados ficha.spec`: 9 passaram; `npm run test:visual:docker -- --update-snapshots -g "comunicados|ficha-aluno|aluno-" --workers=2`: 124 passaram (e `-g "envios"` de novo depois de ajustar a quebra de linha do cartão: 8 passaram).
Testes do item: `lint`, `typecheck`, `build` e os testes acima passaram; servidor sem mudança nesta etapa (provas da etapa 1 acima).
Regressão: não roda nesta fase.
Desvios: (1) além de `comunicados*` e `ficha-aluno*`, mudaram as referências `aluno-trocar-plano`, `aluno-transferir-modalidade` e `aluno-desligar-responsavel` (1440 px), que são a mesma ficha com a barra de abas ao fundo; (2) `EmailList` memoriza a função de busca, porque a `QueryPage` refazia o pedido a cada nova identidade; (3) o MSW da ficha devolve os e-mails fictícios nos endereços do próprio aluno.
Referências visuais: 8 novas (`comunicados-envios-*`, `ficha-aluno-envios-*`) e 42 regeradas (`comunicados`, `comunicados-cancelar`, `comunicados-limite`, `comunicados-celular`, `ficha-aluno*` e os três `aluno-*` acima), pela barra de abas nova.
Arquivos contáveis: 36.

## Verificação

### Rodada 1 — CORRIGIR_CODIGO — 24/12/2026, estado 8d3dc0f8375c92e362747a856467c47a4e0d72c9

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `EmailHistoryIT.invite`, `InviteIT`, `MajorityNoticeJobIT`, `StudentGuardiansIT`, `CoordinationTransferIT`, `EnrollmentConclusionIT` |
| CA2 | PASSOU | `EmailHistoryIT.statuses` |
| CA3 | PASSOU | `EmailHistoryIT.read`, teste da aba; a gravação de `announcement_id` no envio foi provada por asserção temporária no `AnnouncementSendJobIT`, rodada numa cópia fora do repositório (2 de 2) |
| CA4 | PASSOU | `EmailHistoryIT.filters` (from, to, status, kind, q, página, 422); teste da aba (vazio, Limpar Filtros) |
| CA5 | PASSOU | `EmailHistoryIT.statuses`; teste da aba (selo Com problema); referência `comunicados-envios` |
| CA6 | PASSOU | `EmailHistoryIT.studentTab`; `StudentRecordPanel.test.tsx`; e2e da ficha |
| CA7 | PASSOU | `EmailHistoryIT.access` e `rowLevelSecurity` |
| CA8 | PASSOU | `EmailHistoryIT.cleanup`; `EmailServiceIT` |
| CA9 | PASSOU | `EmailHistoryIT.anonymization` |
| CA10 | PASSOU | teste da aba (quatro estados, axe a 360 px nos dois temas); `test:estrutura`; e2e das duas abas dentro da moldura; visual. Segue o padrão de rotas e telas |

Comandos:
- `./backend/mvnw -f backend/pom.xml test`: 242 passaram (inclui `OpenApiContractTest` e `ContractRoutesTest`).
- `verify` só com ITs (`EmailHistoryIT`, `InviteIT`, `CoordinationTransferIT`, `EnrollmentConclusionIT`, `MajorityNoticeJobIT`, `StudentGuardiansIT`, `SeedDataIT`, `AnnouncementSendJobIT`, `EmailServiceIT`, `EmailRegistryIT`, `EmailOpensIT`, `EmailBouncesIT`, `EmailProblemsIT`): 108 passaram.
- `lint`, `typecheck`, `build`: passaram. `test:estrutura`: 963 passaram. `vitest related` (arquivos do item): 1728 passaram. `vitest run src/components/query src/i18n`: 78 passaram.
- `npm run e2e:full -- comunicados ficha.spec`: 9 passaram.
- Visual, sem `--update-snapshots`: `-g "comunicad|aluno-"`, 120 passaram (os 30 casos, 1440 e 390, claro e escuro: `aluno-*`, `comunicados*`, `conta-aluno-*`, `ficha-aluno-*`); `-g "ficha-aluno (1440|390)"`, 4 passaram.
- `bash infra/scripts/numeracao.sh`: sem repetição.

Regras de tela R1 a R15: sem violação nas abas novas. Instáveis: nenhum.

Achados:
- obrigatório, código, `backend/src/test/java/br/com/ctcore/student/EmailHistoryIT.java` linhas 85 a 90 (`cleanup`) e 177 (`studentTab`) — esperado: teste novo que depende de data usa relógio fixo (`AGENTS.md`, "Testes e relógio": ler `LocalDate.now()` sem relógio injetado reprova na verificação); observado: `OffsetDateTime.now()` quatro vezes e `LocalDate.now().minusYears(10)`; evidência: `grep "now()"` no arquivo (as ocorrências `now()` em SQL não contam); corrigir: fixar o `Clock` do IT (como `MajorityNoticeJobIT` e `EmailServiceIT`), com o job de limpeza usando o mesmo relógio, e montar as datas a partir dele.
- sugestão, código, `AnnouncementSender.java` (gravação de `announcement_id`) — nenhum teste do repositório falha se a linha sair (`EmailHistoryIT.read` grava o id à mão). Uma asserção no `AnnouncementSendJobIT.sendsDueOnce` resolve: `select count(*) from email_message where organization_id = ? and announcement_id in (?, ?)` igual a 2.
- sugestão, código, `StudentAnonymization.java` — se o e-mail do aluno é o mesmo de um responsável que tem outro aluno (ou de um irmão), a anonimização apaga também o histórico desse endereço.
- sugestão, código, ficha a 390 px (`ficha-aluno-envios-390-*`) — a aba ativa "Envios" fica fora da parte visível da barra de abas; o componente de abas não rola até a ativa.

### Correção da rodada 1

Causa: produto (teste novo sem relógio fixo).

- `EmailHistoryIT` lia `OffsetDateTime.now()` e `LocalDate.now()` — arquivos: `backend/src/test/java/br/com/ctcore/student/EmailHistoryIT.java` (`Clock` fixo `@Primary` em 2026-06-15T12:00Z, usado também pelo job de limpeza; datas montadas a partir dele; os `now()` que restam são SQL) — prova: `verify -Dtest=NaoExiste -Dit.test=EmailHistoryIT -Djacoco.skip=true` → 9 passaram.

As três sugestões da rodada 1 são opcionais e não foram feitas.

### Correção da entrega

Causa: produto (número de migração repetido com a base: a `dev` trouxe `V121__platform_coupons.sql`, #1011).

- `V121__email_history.sql` renomeada para `V122__email_history.sql` (conteúdo sem mudança; o número 121 citado acima é o antigo). Prova: `bash infra/scripts/numeracao.sh` → sem repetição; `mvnw clean verify -Dtest='OpenApiContractTest,ContractRoutesTest' -Dit.test='EmailHistoryIT,MajorityNoticeJobIT,StudentGuardiansIT,CoordinationTransferIT,SeedDataIT' -Djacoco.skip=true` → contrato e os ITs passaram (`EmailHistoryIT` 9 de 9), menos o `SeedDataIT`, abaixo.
- `SeedDataIT` instável (liga o agendador; o item não altera o teste): 1ª execução, `cleanAllWithChargeReminder` contou 7 lembretes em vez de 1; 2ª, dois `deadlock detected` no `truncate`; 3ª, 30 de 30 passaram. Anotar no PR.
- Front-end depois de trazer a base: `npm run lint` e `npm run typecheck` passaram; `vitest run` de `AnnouncementsPage.test.tsx` e `StudentRecordPanel.test.tsx` → 66 passaram.

### Rodada 2 — OK — 24/12/2026, estado 845f44cad1cc96423e0e5b01ffcd035972ad35af

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `EmailHistoryIT`, `InviteIT`, `MajorityNoticeJobIT`, `StudentGuardiansIT`, `CoordinationTransferIT`, `EnrollmentConclusionIT` |
| CA2 | PASSOU | `EmailHistoryIT` (9 passaram) |
| CA3 | PASSOU | `EmailHistoryIT`, teste da aba; gravação de `announcement_id` mantida da rodada 1 |
| CA4 | PASSOU | `EmailHistoryIT.filters`, teste da aba |
| CA5 | PASSOU | `EmailHistoryIT.statuses`, teste da aba |
| CA6 | PASSOU | `EmailHistoryIT.studentTab`, `StudentRecordPanel.test.tsx`, e2e da ficha |
| CA7 | PASSOU | `EmailHistoryIT.access` e `rowLevelSecurity` |
| CA8 | PASSOU | `EmailHistoryIT.cleanup` com relógio fixo em 2026-06-15; `EmailServiceIT` |
| CA9 | PASSOU | `EmailHistoryIT.anonymization` |
| CA10 | PASSOU | teste da aba, `test:estrutura`, e2e dentro da moldura, visual. Segue o padrão de rotas e telas |

Achado da rodada 1: corrigido. `EmailHistoryIT` usa `Clock` fixo; os `now()` que restam são SQL. Desde a rodada 1 só mudaram esse arquivo e este.

Comandos:
- `./backend/mvnw -f backend/pom.xml test`: 242 passaram.
- `verify` só com os 13 ITs da rodada 1: 108 passaram.
- `lint`, `typecheck`, `build`: passaram. `test:estrutura`: 963 passaram. `vitest related` (arquivos do item): 1728 passaram. `vitest run src/components/query src/i18n`: 78 passaram.
- `npm run e2e:full -- comunicados ficha.spec`: 9 passaram.
- Visual, sem `--update-snapshots`: `-g "comunicad|aluno-|ficha-aluno (1440|390)"`, 124 passaram.
- `bash infra/scripts/numeracao.sh`: sem repetição.

Instáveis: nenhum. Achados obrigatórios: nenhum. As três sugestões da rodada 1 continuam opcionais.

### Rodada 3 — OK — 24/12/2026, estado 18f99be215e575f1d35deaa06755cdd0057db8dc

Depois da mesclagem com `origin/dev` (`ec50efe6`, #1011) e da renumeração da migração para `V122`. Desde a rodada 2, do item só mudaram o nome da migração (conteúdo igual) e este arquivo; o resto veio da base. Em `openapi.yaml` e `handlers.ts` o diff do item contra a base só acrescenta linhas.

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `EmailHistoryIT`, `InviteIT`, `MajorityNoticeJobIT`, `StudentGuardiansIT`, `CoordinationTransferIT`, `EnrollmentConclusionIT` |
| CA2 | PASSOU | `EmailHistoryIT` |
| CA3 | PASSOU | `EmailHistoryIT`, teste da aba; gravação de `announcement_id` mantida da rodada 1 |
| CA4 | PASSOU | `EmailHistoryIT`, teste da aba |
| CA5 | PASSOU | `EmailHistoryIT`, teste da aba |
| CA6 | PASSOU | `EmailHistoryIT`, `StudentRecordPanel.test.tsx`, e2e da ficha |
| CA7 | PASSOU | `EmailHistoryIT` (perfis, isolamento e RLS) |
| CA8 | PASSOU | `EmailHistoryIT`, `EmailServiceIT` |
| CA9 | PASSOU | `EmailHistoryIT` |
| CA10 | PASSOU | teste da aba, `test:estrutura`, e2e dentro da moldura, visual. Segue o padrão de rotas e telas |

Comandos:
- `mvnw clean verify -Djacoco.skip=true -Dit.test=<os 13 ITs da rodada 1>`: 242 testes rápidos e 108 de integração passaram (inclui `SeedDataIT`).
- `lint`, `typecheck`, `build`: passaram. `test:estrutura`: 966 passaram.
- `vitest related` (`AnnouncementsPage`, `EmailList`, `StudentRecordPanel` e os dois testes): 1736 passaram. `handlers.ts` ficou de fora por ser arquivo compartilhado que puxa quase a suíte inteira (a execução com ele passou de 10 min e foi encerrada; a suíte é do CI). `vitest run src/components/query src/i18n`: 78 passaram.
- `npm run e2e:full -- comunicados ficha.spec`: 9 passaram.
- Visual, sem `--update-snapshots`: `-g "comunicad|aluno-|ficha-aluno (1440|390)"`, 124 passaram (todos os casos do filtro).
- `bash infra/scripts/numeracao.sh`: sem repetição.

Instáveis: nenhum nesta rodada. Achados obrigatórios: nenhum.

Achados:
- sugestão, especificação, seção "Entrega" — diz "datas no fuso da unidade", mas D6 e o código usam `America/Sao_Paulo`; acertar o texto na descrição do PR.
- As três sugestões da rodada 1 continuam opcionais.

### Rodada 4 — OK — 24/12/2026, estado 6f80199b2dc93ce5b170fc93be4e485ae05abcbe

Depois da correção do CI do PR 1104 (seção "Correção da entrega", no fim do arquivo). Desde a rodada 3, do item só mudaram `status-tone.ts` (`NOT_DELIVERED` com tom `danger`), `EmailList.tsx` (o selo usa a própria situação) e este arquivo; `ci.yml` e `README.md` vieram da base (#1101).

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `EmailHistoryIT`, `InviteIT`, `MajorityNoticeJobIT`, `StudentGuardiansIT`, `CoordinationTransferIT`, `EnrollmentConclusionIT` |
| CA2 | PASSOU | `EmailHistoryIT`, teste da aba, `status-tone.test.ts` |
| CA3 | PASSOU | `EmailHistoryIT`, teste da aba; gravação de `announcement_id` mantida da rodada 1 |
| CA4 | PASSOU | `EmailHistoryIT`, teste da aba |
| CA5 | PASSOU | `EmailHistoryIT`, teste da aba |
| CA6 | PASSOU | `EmailHistoryIT`, `StudentRecordPanel.test.tsx`, e2e da ficha |
| CA7 | PASSOU | `EmailHistoryIT` (perfis, isolamento e RLS) |
| CA8 | PASSOU | `EmailHistoryIT`, `EmailServiceIT` |
| CA9 | PASSOU | `EmailHistoryIT` |
| CA10 | PASSOU | teste da aba, `test:estrutura`, e2e dentro da moldura, visual. Segue o padrão de rotas e telas |

Comandos:
- `mvnw clean test`: 242 passaram. `verify` só com os 13 ITs da rodada 1: 108 passaram.
- `lint`, `typecheck`, `build`: passaram. `test:estrutura`: 966 passaram.
- `vitest related` (`AnnouncementsPage`, `EmailList`, `StudentRecordPanel` e os dois testes): 1736 passaram. `vitest run status-tone badge src/components/query src/i18n`: 82 passaram.
- `npm run e2e:full -- comunicados ficha.spec`: 9 passaram.
- Visual, sem `--update-snapshots`: `-g "comunicad|aluno-|ficha-aluno (1440|390)"`, 124 passaram.
- `bash infra/scripts/numeracao.sh`: sem repetição.

CI do PR 1104 no commit 413da8c0 (antes desta correção): no job `frontend` falharam 2 testes, `status-tone.test.ts` (corrigido) e `PortalStates.test.tsx` 403 (#1102, aberta, fora do item), e o `ci-gate` reprovou por isso. `backend`, `e2e`, `visual` (1/2 e 2/2), `security` e imagens passaram. O check `Vercel – ctcore-site` falhou por limite de publicações da hospedagem.

Instáveis: nenhum nesta rodada. Achados obrigatórios: nenhum. As sugestões das rodadas 1 e 3 continuam opcionais.

## Entrega

- O que muda: histórico de e-mails da organização. Convite, desligamento de responsável, maioridade e transferência de coordenação passam a gravar a organização; a limpeza guarda 12 meses para e-mail de organização e 30 dias para e-mail de conta; `email_message` ganha RLS; `GET /api/v1/emails` e `GET /api/v1/students/{id}/emails`; aba "Envios" em Comunicados e na ficha do aluno (só gestão); anonimizar o aluno apaga o histórico dele e dos responsáveis sem outro aluno; seed `40-envios.sql`.
- Verificação: rodada 3 OK (estado 18f99be215e575f1d35deaa06755cdd0057db8dc). Rodada 1 corrigiu o relógio do `EmailHistoryIT` (`Clock` fixo); rodada 2 trouxe a base e renumerou a migração para `V122` (a `dev` já usava `V121`, #1011).
- Decisões do agente: D1 a D6 na especificação (12 meses para e-mail de organização, convite entra no histórico, só "Enviado" e "Não entregue", ligação do e-mail ao aluno pelo endereço atual, Administrador vê só o alcance dele, datas no fuso da unidade).
- Desvios: os da seção "Construção".
- Limitações: a ligação ao aluno usa o endereço atual (D4); "Lido no portal" só vale para comunicado.
- Regressão: a local fica para o CI do PR, pela regra "Quem roda o quê". A base `origin/dev` avançou (`ec50efe6`, #1011; depois `75b23338`, #1101); a branch recebe `origin/dev` por merge na entrega, sem rebase, e o CI do PR roda sobre essa mesclagem.

### Correção da entrega

Rodada 3 de correção. Causa: produto (CI do PR 1104).

CI pegou o que o local não pegou: `status-tone.test.ts` (toda situação do `pt-BR.json` tem tom); o `vitest related` não o alcança, porque ele só importa o `pt-BR.json` e o `status-tone.ts`.

- `NOT_DELIVERED` sem tom — arquivos: `frontend/src/components/ui/status-tone.ts` (tom `danger`, o mesmo de `FAILED`), `frontend/src/features/emails/EmailList.tsx` (o selo usa a própria situação; visual sem mudança) — prova: `npx vitest run` de `status-tone.test.ts`, `badge`, `AnnouncementsPage.test.tsx` e `StudentRecordPanel.test.tsx` → 70 passaram; `npm run lint`, `npm run typecheck` e `npm run test:estrutura` (966) passaram.
- `PortalStates.test.tsx`, "/conta?aba=meus-dados › sem permissão no 403": teste instável já conhecido (#1102, aberta); o item não toca a tela. Local: 3 execuções, todas passaram. Sem mudança de código; vale rodar o CI de novo.
