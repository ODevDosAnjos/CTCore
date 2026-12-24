# 109 — Situação por modalidade e data de bloqueio na ficha

Origem: issue #109 (RF-INA-01, com o encaixe da Sprint 06). Branch: `item/109-situacao-por-modalidade`.
Tempos: especificar ~8 (estimativa, início não anotado) · construir 107 (3 rodadas) · verificar ~87 (3 rodadas) (regressão ~74) · entregar ~30 (2 entregas; estimativa até o push, com a regressão com a base)

## 1. Objetivo

A gestão vê, por modalidade, se o aluno está ativo ou bloqueado e quando vai ser bloqueado; a lista e a ficha passam a calcular "Inativo"; quem deixou de ser aluno perde o acesso no prazo da organização; e as mudanças de situação avisam o aluno. É o primeiro item de inativação: cria as duas situações bloqueadas que a #110 e a #111 vão gravar.

Fora do escopo: quem bloqueia (tarefa diária, #111, com RN-INA-01, 02, 04 e 05 completas); Inativar, Reativar, carência e cancelar cobranças (#110); "Precisa de atenção" dos Inícios (#923, #924; D2); linha de bloqueados na prévia do comunicado; RN-INA-11 (retirada em 19/11/2026).

## 2. Requisitos

- R1: cada modalidade da matrícula tem uma das situações Ativa, Bloqueada por atraso, Bloqueada pela gestão ou Encerrada (mais o sinal de encerramento solicitado, que já existe); a do aluno é calculada: Ativo (alguma ativa), Inativo (nenhuma ativa e alguma bloqueada), Ex-aluno (todas encerradas), Sem matrícula (RF-INA-01).
- R2: na ficha (cabeçalho, Resumo e Matrícula), cada modalidade não encerrada mostra a situação e, com cobrança em atraso que conta para o bloqueio, "Bloqueia em [data]" (RF-INA-01).
- R3: Pessoas › Alunos ganha o filtro rápido "Bloqueados", com contagem, a situação "Inativo" e a modalidade bloqueada marcada (encaixe da Sprint 06, RF-ALU-01).
- R4: modalidade bloqueada continua sendo matrícula em aberto: não dá para matricular de novo a mesma, só dá para encerrá-la, e ela impede anonimizar o aluno e desativar unidade, modalidade ou turma principal; fora disso não conta como ativa (turmas do Início do Professor, graduação, comunicado, cobrança nova). Na lista simples da turma e da aula aparece como "Bloqueado" (RN-INA-04, `02`).
- R5: portal reduzido do Inativo: cobranças com "Pagar", histórico, recibos, dados e contato; carteirinha com o selo "Inativo"; sem Agenda, avisos e graduação (RN-INA-08).
- R6: ex-aluno sem débito mantém o acesso pelo prazo da organização (padrão 12 meses) a partir do último encerramento; depois o vínculo é desligado, sem apagar dados; com débito, mantém; se voltar a se matricular, o acesso volta (RN-INA-09).
- R7: bloqueio, reativação e encerramento geram e-mail ao aluno (ou ao responsável financeiro do menor) e auditoria (RN-INA-10).
- R8: o aviso de bloqueio 5 dias antes (e-mail e, sem e-mail aberto, SMS) continua valendo (RN-INA-03; já feito na #913/COB, só se comprova).

## 3. Critérios de aceite

- CA1 (R1): dado aluno com uma modalidade bloqueada e outra ativa, então a matrícula e a lista dizem "Ativo"; só com bloqueada(s) e encerrada(s), "Inativo"; só encerradas, "Ex-aluno". Vale para as duas situações bloqueadas.
- CA2 (R2): dada modalidade Ativa com mensalidade, parcela ou diferença de reajuste vencida, então `blocksOn` = vencimento + prazo da organização + dias em conferência (a menor entre as cobranças; nunca antes de hoje, no fuso da unidade). É nulo sem atraso, só com avulsa ou taxa, com a cobrança em conferência ou retida por pagamento sem baixa, e com o meio de pagamento da unidade desconectado. Professor e outra organização continuam sem acesso à matrícula.
- CA3 (R2): na ficha, o cabeçalho, o Resumo e a aba Matrícula mostram cada modalidade não encerrada com "Ativa", "Bloqueada" e, quando houver, "Bloqueia em dd/mm/aaaa"; a bloqueada só oferece "Encerrar".
- CA4 (R3): o filtro "Bloqueados" traz os alunos com ao menos uma modalidade bloqueada, com a contagem certa dentro do alcance de unidades; a linha mostra "Inativo" quando for o caso e marca a modalidade bloqueada.
- CA5 (R4): com modalidade bloqueada, matricular a mesma modalidade, trocar turma ou plano e transferir são recusados; encerrar funciona; anonimização, desativação da unidade, da modalidade na unidade e da turma principal são recusadas; ela não aparece no Início do Professor, na seleção de graduação, no comunicado nem na geração de mensalidade, e aparece na lista simples com "Bloqueado".
- CA6 (R5): conta cujos alunos só têm modalidade bloqueada recebe o portal reduzido; `/portal/finance` traz as cobranças e a carteirinha vem com situação Inativo; agenda, avisos e graduação não vêm.
- CA7 (R6): com relógio fixo, ex-aluno sem cobrança em aberto e encerrado há mais que o prazo tem os vínculos de Aluno e Responsável desligados (com auditoria, uma vez, dados intactos); na véspera do prazo, com cobrança em aberto, ou responsável com outro aluno que ainda não se enquadra, nada muda. Nova matrícula religa só o que este prazo desligou.
- CA8 (R7): encerrar uma modalidade (pela gestão) manda um e-mail ao destinatário e grava auditoria; o encerramento vindo de pedido do portal manda só o e-mail de resposta do pedido, sem segundo; o aviso de bloqueio e o de reativação existem e vão ao destinatário certo (adulto ou responsável do menor); sem endereço, a operação conclui.
- CA9 (R8): o teste do aviso de 5 dias (e-mail e SMS) existe e passa.

## 4. Plano técnico

**Dados.** `V<próximo>__modality_situation.sql` (hoje V120): `enrollment_modality.status` passa a aceitar `BLOCKED_OVERDUE` e `BLOCKED_MANAGEMENT`; o índice único `enrollment_modality_active` passa de `status = 'ACTIVE'` para `status <> 'ENDED'`; `account_link.retention_ended_at timestamptz`. Colunas de carência e de prazo reiniciado são da #110. Seed `infra/seed/39-bloqueio.sql`: um aluno fictício com modalidade bloqueada e cobrança vencida.

**Back-end** (`backend/src/main/java/br/com/ctcore/`):
- `student/Students.java`: `STATUS` com `INACTIVE`; filtro `status=BLOCKED` e `counts.blocked` (sem filtro por `INACTIVE`); linha traz as modalidades não encerradas com `blocked`; o filtro por modalidade inclui bloqueada, o por turma não.
- `student/Enrollments.java`: situação calculada com `INACTIVE`; `ModalityView` ganha `blocksOn`; `lockRow` aceita bloqueada só para `end` (auditoria com a situação anterior real); "já tem a modalidade" e limite contam não encerradas.
- `student/EnrollmentConclusion.java`, `EnrollmentDrafts.java`, `PortalRequests.java` (modalidade nova), `PortalRequestJob.java` (pedido de encerramento de modalidade que ficou bloqueada ainda encerra): revisar cada `status = 'ACTIVE'` sob a regra "matrícula em aberto = `<> 'ENDED'`".
- Mesma regra nos bloqueios de `StudentAnonymization`, `PortalAccountDeletion`, `UnitDeactivationBlockers`, `UnitModalities`, `Modalities`/`ModalityUsage` e na turma principal de `TrainingClasses`. O resto continua só `ACTIVE` (é o que a RN-INA-04 pede).
- `student/StudentSimple.java`: inclui bloqueadas, com `blocked` verdadeiro.
- Data de bloqueio: reutilizar `Charges.BLOCK_DATE`, `Charges.overdue`, tipos e `payment_account_reference` como em `OverdueCharges`.
- Pacote `deactivation/` (novo; cobertura 100%): `SituationNotice` (um método para bloqueio, reativação e encerramento; destinatário como `PayerEmail`; `EmailTemplate` e `messages.properties`), chamado em `endLocked` quando não há pedido do portal e, depois, por #110 e #111; `RetentionAccessJob` diário com ShedLock, no modelo de `PortalRequestJob`, desligando o vínculo como `LinkService` já faz.
- `Enrollments.add` (reabertura): religar vínculos com `retention_ended_at`.

**API.** `docs/openapi.yaml`: `INACTIVE` nos enums de situação do aluno; `status` da modalidade com os dois valores; `blocksOn`; filtro `BLOCKED` e `counts.blocked`; `blocked` na linha; descrição de `StudentSimple.blocked`.

**Interface** (`frontend/src/`): `features/students/types.ts`, `StudentFilters`, `StudentsPage` (coluna de modalidades), `StudentRecordPanel` (cabeçalho), `RecordSummary`, `RecordEnrollment` (situação, menu só com "Encerrar", `canAddModality`), `EnrollmentWizardPage` (`resumable` e ativas passam a olhar "não encerrada"), `AnonymizeStudentDialog` e `enrollment-wizard/api.ts` (tipos), `i18n/pt-BR.json`, `mocks/handlers.ts` (um aluno bloqueado e um em atraso com data). Tons já existem (`BLOCKED` em `status-tone.ts`). Portal não muda: a moldura reduzida e o selo já existem.

**Especificação.** `12`: registrar D1 a D4 nas regras; `08` RF-ALU-01: sentido de "Bloqueados".

**Segurança.** Sem rota nova. Isolamento e perfil das leituras alteradas seguem os testes existentes, com caso para `blocksOn` e `counts.blocked`.

**Riscos.** Trocar `ACTIVE` por `<> 'ENDED'` no lugar errado dá aula ou cobrança a bloqueado: cada ocorrência trocada tem teste em CA5. Referências visuais de ficha e lista de alunos mudam.

**Telas que este item pode mudar.** Pessoas › Alunos (lista e filtros), ficha do aluno (cabeçalho, Resumo, Matrícula), assistente de matrícula (só comportamento), lista simples da turma e da aula (selo, componente já existente).

## 5. Tarefas

Etapa 1: servidor.

- [x] T1: migração e situação calculada (lista, matrícula, filtro, contagem, lista simples) — cobre CA1, CA4, CA5 — prova: IT `ModalitySituationIT` (bloqueadas gravadas por SQL), com isolamento e perfis.
- [x] T2: matrícula em aberto nas recusas e bloqueios — cobre CA5 — prova: casos no mesmo IT.
- [x] T3: `blocksOn` — cobre CA2 — prova: casos no mesmo IT, com `Clock` fixo.
- [x] T4: `SituationNotice` e chamada no encerramento — cobre CA8 — prova: IT `SituationNoticeIT`.
- [x] T5: `RetentionAccessJob` e religar na reabertura — cobre CA7 — prova: IT `RetentionAccessJobIT`, com `Clock` fixo.
- [x] T6: portal reduzido e aviso de 5 dias com modalidade bloqueada — cobre CA6, CA9 — prova: casos de portal em IT; o teste existente do `ReminderJob` (acrescentar o que faltar).
- [x] T7: contrato, seed e especificação — cobre CA1, CA2, CA4; o seed e os documentos são apoio — prova: `OpenApiContractTest`, `ContractRoutesTest`, `SeedDataIT`, `numeracao.sh`.

Etapa 2: front-end.

- [x] T8: MSW, lista e filtro "Bloqueados" — cobre CA4 — prova: `StudentsPage.test.tsx` e teste do MSW.
- [x] T9: ficha e assistente — cobre CA3, CA5 — prova: `StudentRecordPanel.test.tsx`, `RecordSummary.test.tsx`, `RecordEnrollment.test.tsx`.
- [x] T10: e2e da ficha com modalidade bloqueada e "Bloqueia em" dentro da moldura, 360 px e axe; referências visuais só das telas acima — cobre CA3 — prova: `npm run e2e:full -- ficha`, `test:visual:docker -g` das telas.

## 6. Decisões

- D1 (produto): "Bloqueados" = alunos com ao menos uma modalidade bloqueada, inclusive quem continua Ativo por outra. Motivo: é quem precisa de ação. Alternativa: só os Inativos.
- D2 (produto): a lista de bloqueios dos próximos 5 dias no "Precisa de atenção" (segunda frase da RN-INA-03) fica na #923 e #924, que redesenham os dois Inícios. Motivo: a #109 não cita essas telas e os dois cartões seriam refeitos. Alternativa: cartão provisório agora.
- D3 (produto): a modalidade bloqueada mantém o vínculo de turma (é o que permite reativar), mas não conta como ativa; na lista simples aparece como "Bloqueado" (`02`), e no Início do Professor não aparece. Alternativa: apagar a turma no bloqueio.
- D4 (produto): sobre bloqueada só se pode encerrar; adicionar outra modalidade a um Inativo continua permitido, como hoje para quem está em atraso. Alternativa: recusar matrícula nova de Inativo.
- D5 (produto): o prazo do ex-aluno conta do último encerramento; dívida paga depois do prazo desliga o acesso na execução seguinte; só a nova matrícula religa. Alternativa: contar da quitação.
- D6 (produto): encerramento por pedido do portal não manda segundo e-mail; a resposta do pedido já é o aviso da RN-INA-10.
- D7: este item cria as situações bloqueadas e o aviso de mudança, sem ninguém que bloqueie ainda; #111 e #110 passam a gravar e chamam `SituationNotice`. Até lá, `blocksOn` mostra no mínimo hoje. A #109 vem primeiro pela ordem da fila.
- D8: sem `sozinho` (não muda moldura, componente base nem modelo), sem recurso por organização e sem arquivo de notas de versão no repositório. Módulos já na issue (alunos, cobranças, portal).

## Construção

- T1: V120__modality_situation.sql; student/Students, Enrollments, StudentSimple, EnrollmentConclusion, EnrollmentDrafts, PortalRequests, PortalAccountDeletion, StudentAnonymization; identity/InviteService. Prova: `verify -Dit.test=ModalitySituationIT` passou.
- T2: organization/UnitDeactivationBlockers, modality/UnitModalities e ModalityUsage, trainingclass/TrainingClasses. Prova: `ModalitySituationIT.openEnrollment` passou (repetir, trocar, transferir, anonimizar, desativar turma e modalidade na unidade, lista simples, encerrar).
- T3: Enrollments.blockDates. Prova: `ModalitySituationIT.blocksOn` passou (relógio fixo).
- T4: deactivation/SituationNotice, mail/EmailTemplate, messages.properties. Prova: `SituationNoticeIT` passou.
- T5: deactivation/RetentionAccessJob e religar em Enrollments. Prova: `RetentionAccessJobIT` passou (relógio fixo). Cobertura do pacote deactivation nesses três ITs: 100% das linhas.
- T6: `ModalitySituationIT.reducedPortal` e `billing/BlockWarningIT` (já cobre o aviso de 5 dias) passaram; o ReminderJob não mudou.
- T7: docs/openapi.yaml, especificação 08 e 12, infra/seed/39-bloqueio.sql, contagens do SeedDataIT. Prova: OpenApiContractTest, ContractRoutesTest, SeedDataIT e numeracao.sh passaram.
- T8: features/students (types, StudentFilters, ModalitiesBelt, StudentsPage), mocks/handlers.ts e cenarios/alunos.ts (Diego com modalidade bloqueada), i18n. Prova: `vitest run src/mocks src/features/students`: 105 arquivos, 873 testes, passou.
- T9: modalitySituation.tsx (novo), RecordEnrollment, RecordSummary, StudentRecordPanel, EnrollmentWizardPage, AnonymizeStudentDialog, enrollment-wizard/api.ts e testes. Mesma prova da T8.
- T10: e2e/ficha.spec.ts (caso novo, 360 px e axe nos dois temas). `npm run e2e:full -- ficha` 5 de 5 e `-- alunos` 14 de 14. Visual: 70 capturas regeradas (`test:visual:docker -- --update-snapshots -g "aluno|moldura-|notificacoes|ficha-|matricula"`, 211 casos passaram).

Regressão: não rodada (é da verificação). Rodados também: lint, typecheck, test:estrutura (45 arquivos, 962 testes), testes de e-mail do back-end e os ITs ligados aos arquivos alterados (matrícula, lista, portal, anonimização, unidade, modalidade, turma e convite). Arquivos contáveis: 47.

Referências visuais regeradas, só de ficha e de Pessoas › Alunos: ficha-aluno* e aluno-* (selo de situação por modalidade no cabeçalho, ficha atrás das janelas); alunos, alunos-selecao e alunos-filtros (filtro "Bloqueados" e Diego Inativo com "Bloqueada"); moldura-* e notificacoes (a tela de fundo é a lista de alunos; a moldura não mudou). Imagens conferidas por amostra: alunos, ficha-aluno e moldura-coordenacao.

Desvios:
- `SituationNotice.send` recebe o id da linha da modalidade, não o da modalidade.
- Encerrar pela gestão uma modalidade com pedido de encerramento aberto agora envia a resposta do pedido (antes não saía e-mail), em linha com a D6.
- `Modalities.counts` (contagem exibida) continua só com ativas; quem bloqueia a desativação é o ModalityUsage, que mudou.
- Início do Professor, graduação, comunicado e geração de mensalidade já filtravam só `ACTIVE`: não mudaram e não ganharam caso novo no IT da CA5.
- No mock, `blocksOn` sai dos dias até o bloqueio da própria cobrança em atraso.

### Correção da rodada 1

Causa: `produto`.
- Achado 1: `studentBatch.ts` `common()` ignora a modalidade com `blocked`; teste novo `studentBatch.test.ts` (falhou sem a correção, passa com ela).
- Achado 2: `SituationBase.cleanSituation()` usa `PostgresIT.truncateCascade` no lugar dos `delete` tabela a tabela (`BillingFixtures.clean` fica; em `origin/dev` já trunca).
- Provas: `lint` e `typecheck` passaram; `vitest run src/features/students`: 33 arquivos, 350 testes, passou; `verify -Dit.test=ModalitySituationIT,SituationNoticeIT,RetentionAccessJobIT`: passou; visual `-g "alunos-selecao"` (barra de seleção): 4 passaram, sem atualizar referência.
- Sugestão 1 da verificação (link da lista simples para o Professor): opcional, não feita.


## Verificação

### Rodada 1 — CORRIGIR_CODIGO — f717dc4f9813d32b1e5a4ad11f191f2ab9bbff0c

| Critério | Status | Evidência |
| --- | --- | --- |
| CA1 | PASSOU | `ModalitySituationIT.situations`, nas duas situações bloqueadas |
| CA2 | PASSOU | `ModalitySituationIT.blocksOn` (relógio fixo; Professor 403, outra organização 404) |
| CA3 | PASSOU | testes da ficha, e2e `ficha` e casos visuais da ficha |
| CA4 | PASSOU | `ModalitySituationIT.situations`, `StudentsPage.test.tsx`, teste do MSW |
| CA5 | PASSOU | `ModalitySituationIT.openEnrollment`; Início do Professor, graduação, comunicado e mensalidade conferidos pela leitura (filtram só `ACTIVE`). Ver o achado 1 |
| CA6 | PASSOU | `ModalitySituationIT.reducedPortal` |
| CA7 | PASSOU | `RetentionAccessJobIT` |
| CA8 | PASSOU | `SituationNoticeIT` |
| CA9 | PASSOU | `BlockWarningIT` (6 testes) |

Comandos:
- `bash infra/scripts/numeracao.sh`: passou; V120 e o seed 39 seguem livres em `origin/dev`.
- `mvnw test`: passou. `verify -Dit.test=ModalitySituationIT,SituationNoticeIT,RetentionAccessJobIT,SeedDataIT`: 40 testes, passou. `verify -Dit.test=BlockWarningIT`: 6, passou.
- `npm run lint`, `typecheck`, `build`: passaram. `test:estrutura`: 962, passou.
- `vitest run src/features/students` e os dois testes do MSW do item: 34 arquivos, 375 testes, passou. O `vitest related` incluiu `mocks/cenarios`, que puxa quase a suíte inteira: foi encerrado aos 20 minutos, sem resultado (o resto é do CI).
- `npm run e2e:full -- ficha alunos`: 18 passaram, 1 falhou (`alunos.spec.ts:225`, faixas etárias no endereço, instabilidade da issue 830, corrigida em `origin/dev` e ainda fora desta branch). `-- alunos.spec.ts` de novo: 14 de 14.
- Visual, `test:visual:docker -g "aluno|moldura-|notificacoes|ficha-|matricula" --workers=2`, sem atualizar: 211 casos, todos passaram.

Achados obrigatórios (código):

1. Ações em lote de Alunos contam a modalidade bloqueada. `frontend/src/features/students/studentBatch.ts`, `common()`.
   - Esperado: modalidade bloqueada não entra em turma, modalidade nem unidade comum (RN-INA-04; a barra só habilita o que o servidor aceita).
   - Observado: as linhas da lista passaram a trazer as bloqueadas (`Students.java`) e `common()` usa todas. Com um Inativo marcado, "Enviar comunicado", "Graduar" e "Trocar de turma" ficam habilitados.
   - Evidência (leitura do código): o servidor filtra só `ACTIVE` e recusa o lote inteiro em `Enrollments` (troca em lote, "sem a modalidade ativa na unidade da turma") e em `AnnouncementTargets` ("sem modalidade ativa na unidade"). Antes do item, quem não tinha modalidade ativa vinha sem modalidades e os botões ficavam desabilitados.
   - Corrigir: `common()` desconsiderar as modalidades com `blocked`, com um teste.
2. Limpeza de teste novo por `delete` tabela a tabela. `backend/src/test/java/br/com/ctcore/student/SituationBase.java`, `cleanSituation()`.
   - Esperado (AGENTS.md, "Testes e banco"): `truncate ... cascade` ou rollback; `delete` tabela a tabela com chave estrangeira é proibido em teste novo.
   - Observado: cinco `delete from` em sequência (além de `BillingFixtures.clean`).
   - Corrigir: usar `PostgresIT.truncateCascade` nas tabelas usadas. Em `origin/dev`, `BillingFixtures.clean` já usa `truncateCascade`.

Sugestões:
1. Na lista simples da turma e da aula, o nome do aluno "Bloqueado" continua virando link para o Professor (`StudentSimpleList`), mas `StudentRecords.teacherUnits` só aceita modalidade ativa, então o clique cai em recusa. Vale não criar o link quando `blocked`.

Resultado: CORRIGIR_CODIGO.

### Rodada 2 — OK — 10c2446c68318cd128f983c9072f5f9de41a3157

Desde a rodada 1 mudaram só `studentBatch.ts`, `studentBatch.test.ts`, `SituationBase.java` e este arquivo.

Achados da rodada 1:
1. Resolvido. `common()` ignora a modalidade com `blocked`; `studentBatch.test.ts` cobre turma, modalidade e unidade comuns.
2. Resolvido. `SituationBase.cleanSituation()` usa `PostgresIT.truncateCascade`; o `delete` que resta é o do `BillingFixtures.clean`, anterior ao item (a `dev` já o trocou).

| Critério | Status | Evidência |
| --- | --- | --- |
| CA1, CA2, CA5, CA6 | PASSOU | `ModalitySituationIT`, 5 testes |
| CA3 | PASSOU | testes da ficha, e2e `ficha` e casos visuais |
| CA4 | PASSOU | `ModalitySituationIT`, `StudentsPage.test.tsx`, teste do MSW; barra de lote em `studentBatch.test.ts` |
| CA7 | PASSOU | `RetentionAccessJobIT`, 3 testes |
| CA8 | PASSOU | `SituationNoticeIT`, 3 testes |
| CA9 | PASSOU | `BlockWarningIT`, 6 testes |

Comandos:
- `bash infra/scripts/numeracao.sh`: passou.
- `mvnw test`: passou. `verify -Dit.test=ModalitySituationIT,SituationNoticeIT,RetentionAccessJobIT,SeedDataIT,BlockWarningIT`: 46 testes, passou.
- `npm run lint`, `typecheck`, `build`: passaram. `test:estrutura`: 962, passou.
- `vitest run src/features/students` e os dois testes do MSW do item: 35 arquivos, 376 testes, passou (`mocks`, `lib` e i18n são compartilhados: o resto é do CI).
- `npm run e2e:full -- ficha alunos`: 19 passaram.
- Visual, `test:visual:docker -g "aluno|moldura-|notificacoes|ficha-|matricula" --workers=2`, sem atualizar: 211 casos, todos passaram.
- A `origin/dev` andou 4 commits (issues 701, 822, 829 e 830); mesclagem de prova sem conflito.

Achados obrigatórios: nenhum. Fica a sugestão 1 da rodada 1.

Resultado: OK.

### Rodada 3 — OK — b5a066c94b4c33aa72f136216976f654fa6995bc

Correção da falha do PR 1097. Desde a rodada 2 mudaram, do item, `mocks/handlers.ts` (`/students/simple`), `cenarios-alunos.msw.test.ts`, as 8 referências `agenda-painel*` e este arquivo; o resto é a mesclagem da `dev`.

| Critério | Status | Evidência |
| --- | --- | --- |
| CA1, CA2, CA6 | PASSOU | `ModalitySituationIT`, 5 testes |
| CA5 | PASSOU | `ModalitySituationIT`; o MSW agora mantém o bloqueado na lista simples, como `StudentSimple` (teste novo em `cenarios-alunos.msw.test.ts`); casos `agenda-painel*` |
| CA3 | PASSOU | testes da ficha, e2e `ficha` e casos visuais |
| CA4 | PASSOU | `ModalitySituationIT`, testes de alunos e do MSW |
| CA7 | PASSOU | `RetentionAccessJobIT`, 3 testes |
| CA8 | PASSOU | `SituationNoticeIT`, 3 testes |
| CA9 | PASSOU | `BlockWarningIT`, 6 testes |

Comandos:
- `bash infra/scripts/numeracao.sh`: passou.
- `mvnw test`: 242, passou. `verify -Dit.test=ModalitySituationIT,SituationNoticeIT,RetentionAccessJobIT,SeedDataIT,BlockWarningIT`: 47 testes, passou.
- `npm run lint`, `typecheck`, `build`: passaram. `test:estrutura`: 962, passou.
- `vitest run src/features/{students,agenda,enrollment-wizard,home} src/mocks/cenarios-alunos src/mocks/students`: 47 arquivos, 552 testes, passou (o resto é do CI).
- `npm run e2e:full -- ficha alunos agenda professor-moldura inicio-professor`: 37 passaram.
- Visual, `test:visual:docker -g "aluno|moldura-|notificacoes|ficha-|matricula|agenda-painel" --workers=2`, sem atualizar: 219 casos, todos passaram.
- Referência `agenda-painel 390 claro` comparada com a anterior: muda só o selo do aluno de exemplo para "Bloqueado". `StudentSimpleList` só é usada pelo painel da aula.
- Mesclagem de prova com `origin/dev` (1 commit à frente, issue 851): sem conflito.

Achados obrigatórios: nenhum. Fica a sugestão 1 da rodada 1.

Resultado: OK.

## Entrega

**O que muda.** Cada modalidade da matrícula passa a ter situação (ativa, bloqueada por atraso, bloqueada pela gestão ou encerrada) e a ficha mostra "Bloqueia em dd/mm/aaaa"; Pessoas › Alunos ganha "Inativo" e o filtro "Bloqueados"; o ex-aluno sem débito perde o acesso no prazo da organização; bloqueio, reativação e encerramento avisam o aluno. Migração `V120__modality_situation.sql` e seed `39-bloqueio.sql`. Ninguém bloqueia ainda: quem grava as situações bloqueadas são a #110 e a #111.

**Verificação.** Rodada 2 `OK`: ITs do item (`ModalitySituationIT`, `SituationNoticeIT`, `RetentionAccessJobIT`, `BlockWarningIT`, `SeedDataIT`), `mvnw test`, lint, typecheck, build, estrutura, testes de alunos e MSW, e2e `ficha` e `alunos`, e os 211 casos visuais das telas do item sem atualizar. Rodada 3 `OK`, depois da falha do visual no PR (o painel da aula passa a manter o aluno bloqueado também no MSW): 219 casos visuais, com `agenda-painel*`, e e2e `ficha`, `alunos`, `agenda`, `professor-moldura` e `inicio-professor` passaram.

**Decisões.** D1: "Bloqueados" inclui quem continua ativo por outra modalidade. D2: o "Precisa de atenção" dos bloqueios fica nas issues 923 e 924. D3: bloqueada mantém a turma, mas não conta como ativa. D4: sobre bloqueada só se encerra. D5: o prazo do ex-aluno conta do último encerramento. D6: encerramento pedido pelo portal não manda segundo e-mail.

**Referências visuais regeradas** (selo de situação por modalidade, filtro "Bloqueados" e o aluno de exemplo Inativo; as de moldura e notificações mudam porque a tela de fundo é a lista de alunos): `ficha-aluno*`, `aluno-*`, `alunos*`, `moldura-*`, `notificacoes`, `agenda-painel*` (selo "Bloqueado" no painel da aula).

**Limitações.** Na lista simples da turma e da aula, o nome do aluno bloqueado ainda vira link para o Professor, e o clique é recusado.

**Falha nas verificações do PR 1097** (`CORRIGIR_CODIGO`, causa `produto`). CI pegou o que o local não pegou: visual de `agenda-painel` (shard 1/2) e `agenda-painel-professor` (shard 2/2), 8 casos (1440 e 390, claro e escuro), de 3153 a 6777 pixels; 548 passaram em cada shard. Os demais jobs passaram. Causa provável, a confirmar pela imagem de diferença: o painel da aula usa a lista simples (`StudentSimpleList`), que agora mostra o selo "Bloqueado" do aluno de exemplo; é tela prevista em "Telas que este item pode mudar" (lista simples da turma e da aula), mas o filtro visual local (`aluno|moldura-|notificacoes|ficha-|matricula`) não incluía `agenda-painel` e as referências não foram regeradas. Correção esperada: conferir a diferença e, se for só o selo, regerar essas referências (`-g "agenda-painel"`).

### Correção da entrega

Causa: `produto`. PR 1097, visual de `agenda-painel` e `agenda-painel-professor` (8 casos).
- A diferença não era só o selo: o MSW de `/students/simple` filtrava só `ACTIVE`, e o aluno bloqueado do cenário sumia do painel da aula (RN-INA-04, CA5; o servidor o mantém com `blocked`). `mocks/handlers.ts` corrigido; teste novo em `cenarios-alunos.msw.test.ts` (falhou sem a correção, passa com ela).
- Referências regeradas com `test:visual:docker -- --update-snapshots -g "agenda-painel"` (8 passaram): só o selo do aluno de exemplo passa a "Bloqueado" (conferidas por amostra, 1440 claro e professor 390 escuro). `agenda-painel*` é tela prevista (lista simples da turma e da aula).
- Provas: `lint` e `typecheck` passaram; `vitest run src/features/agenda src/features/students/StudentSimpleList src/mocks/cenarios-alunos src/mocks/students`: 12 arquivos, 151 testes, passou; `test:estrutura` passou; `e2e:full -- agenda professor-moldura`: 15 passaram.
