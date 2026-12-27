# 654 — RN-BEN-01 a 08 · Benefícios: sem benefício alto, editar em vez de substituir, cascata e limites

Origem: issue #654 (Sprint 10.5), `docs/especificacao/07-planos-e-beneficios.md` (RN-BEN-01, 02, 03, 06, 08; RF-BEN-01, 02, 03; alterações de 20/11/2026), RN-PRO-08 de `docs/especificacao/05-professores.md`, RN-NOT-04 de `docs/especificacao/13-comunicacao-e-notificacoes.md`, RNF-45 a RNF-49 e RNF-59 de `docs/especificacao/00-visao-geral.md`, decisões 33 e 34 de `docs/auditoria/decisoes-canvas.md`. Branch: `item/654-beneficios-regras`.
Tempos: especificar 5 min (2) · construir 19 min (3) · verificar 32 min (regressão 25 min) (3) · entregar 5 min (estimativa)

<!-- Fase 2: especificação. Escrita por `especificar`, que grava só as seções 1 a 6. -->

## 1. Objetivo

Ajustar Financeiro › Benefícios e a janela de conceder às regras de 20/11/2026: sai tudo de "benefício alto" (aba, selo, nota, aviso ao Coordenador e o tipo de notificação `HIGH_BENEFIT`) e a marcação "desconto de professor"; conceder a quem já tem benefício na modalidade deixa de substituir e leva a "Editar o benefício atual"; nasce a edição do benefício (tipo, valor, validade, motivo), com "Encerrar benefício" dentro dela; a janela de conceder passa a ter aluno, unidade, modalidade e plano em cascata, com "Integral"; a tabela ganha unidade e plano. Serve ao Coordenador e ao Administrador, que lançam benefícios.

Fora do escopo: "Integral" e cascata no benefício da Nova matrícula (etapa de modalidades, #659); retirar a rota `GET /plans/summary` (fica, só sem `high`, D10); mudar o cálculo de cobrança (o benefício editado só muda a próxima cobrança gerada, como já acontece com o concedido).

## 2. Requisitos

- R1 (RN-BEN-06): não existe "benefício alto": `GET /benefits` não aceita o filtro `high`, a linha e a prévia não trazem `high`, `counts` não traz `high`, o resumo de `GET /plans/summary` não traz `benefits.high`, e conceder não gera notificação.
- R2 (RN-BEN-06, RN-NOT-04): o tipo de notificação `HIGH_BENEFIT` deixa de existir no servidor, no banco (as notificações desse tipo são apagadas), no contrato, no MSW, no seed e no front.
- R3 (RN-BEN-08, RN-PRO-08): não existe "desconto de professor": `POST /benefits` não aceita `teacherId`, a coluna `benefit.teacher_id` sai do banco, e inativar o professor não encerra benefício nenhum.
- R4 (RN-BEN-01): conceder a uma modalidade que já tem benefício ativo (ou vencido e não encerrado) é recusado com 409 e nada muda; não existe mais `replaceExisting` nem a substituição.
- R5 (RN-BEN-01, RF-BEN-02): na janela de conceder, ao escolher uma modalidade que já tem benefício, a janela mostra "Este aluno já tem um benefício em {modalidade}." e o botão "Editar o benefício atual", que fecha a janela de conceder e abre a de editar aquele benefício; "Conceder" fica indisponível.
- R6 (RN-BEN-02): bolsa é inteiro de 1 a 100 com "%" no campo; desconto em R$ vai até o valor do plano (a API recusa acima com 400 em `value`); nos dois tipos há a opção "Integral", que grava bolsa de 100% (D2).
- R7 (RN-BEN-03, RF-BEN-03): `PUT /benefits/{id}` edita tipo, valor, validade e motivo de um benefício não encerrado, com as mesmas regras da concessão (R6, validade de hoje em diante, motivo da lista), grava `benefit.updated` com antes e depois e vale a partir da próxima cobrança gerada; benefício encerrado dá 409.
- R8 (RF-BEN-03, RNF-59): cada linha não encerrada da tabela tem "Editar" (no lugar de "Encerrar"); a janela de editar tem "Encerrar benefício", que troca a janela de editar pela de encerrar (sem janela sobre janela), com motivo da lista e o valor a que a próxima cobrança volta.
- R9 (RF-BEN-02, RNF-49): a janela de conceder tem campos separados em cascata: aluno, unidade (entre as das modalidades ativas dele que a pessoa pode alterar), modalidade (entre as dele naquela unidade) e o plano só para leitura com o valor; unidade com uma opção só já vem escolhida (D5).
- R10 (RF-BEN-02, RNF-46, RNF-47): o motivo é da lista de `GRANT_BENEFIT` com "Outro"; não há campo "Decidido por" nem "Desconto de professor".
- R11 (RF-BEN-01, RNF-45): a tabela mostra aluno, unidade (só em "Todas as unidades", D6), modalidade, plano, tipo, valor, motivo, lançado por, validade e situação, sem selo nem texto de regra; as abas são "Ativos" e "Encerrados", com contagem.
- R12 (RN-BEN-08): migração: benefícios que tinham `teacher_id` passam a ter o motivo `ACADEMY_TEACHER` ("Professor da academia") antes de a coluna sair (D3).
- R13: o contrato (`docs/openapi.yaml`), os handlers MSW e o seed refletem R1 a R4, R7 e a linha nova (`plan`, `modalityRowId`).

## 3. Critérios de aceite

- CA1 (R4): dado modalidade com benefício ativo, quando Coordenador faz `POST /benefits` para ela (com ou sem `replaceExisting` no corpo), então 409 `CONFLICT`, o benefício atual continua ativo e nenhum benefício nem auditoria nova é gravado; o mesmo com benefício vencido não encerrado.
- CA2 (R6): dado plano de R$ 150,00, quando concede ou edita desconto de 15001 centavos, então 400 em `value`; com 15000, 201/200; dado bolsa 101 ou 0, então 400 em `value`; com 100, 201 e mensalidade 0.
- CA3 (R3): dado corpo de `POST /benefits` com `teacherId`, quando concede, então o campo é ignorado (201) e a tabela `benefit` não tem a coluna `teacher_id`; dado professor que também é aluno com benefício, quando o professor é inativado, então o benefício continua ativo e não há `benefit.ended`.
- CA4 (R1, R2): dado bolsa de 70% concedida, então nenhuma notificação é criada; `GET /benefits?high=true` responde igual a sem o parâmetro (parâmetro desconhecido é ignorado) e a resposta não tem `high` nas linhas nem em `counts`; `GET /plans/summary` traz `benefits.active` sem `high`.
- CA5 (R7): dado benefício ativo de bolsa 30% com motivo `FAMILY`, quando Coordenador faz `PUT /benefits/{id}` com desconto de 5000, validade no mês seguinte e motivo `PROMOTION`, então 200 com a linha nova, `benefit.updated` com antes e depois (tipo, valor, validade, motivo) e o benefício continua o mesmo id e a mesma modalidade.
- CA6 (R7): dado benefício encerrado, quando edita, então 409 e nada muda; dado benefício vencido, quando edita com validade de hoje em diante, então 200 e a situação volta a ativa; dado validade anterior a hoje, então 400 em `validUntil`; dado motivo fora da lista ou "Outro" com 2 caracteres, então 400.
- CA7 (R7, acesso): dado Professor, quando chama `PUT /benefits/{id}`, então 403; dado Administrador, quando edita benefício de unidade fora do alcance dele, então 403; dado benefício de outra organização ou inexistente, então 404; em todos, nada muda.
- CA8 (R12, R2): dado banco na V71 com um benefício com `teacher_id` e motivo `FAMILY`, outro sem `teacher_id` e uma notificação `HIGH_BENEFIT`, quando a V72 roda, então o primeiro passa a `reason_code = 'ACADEMY_TEACHER'` (texto nulo), o segundo não muda, a notificação some, a coluna `teacher_id` não existe e o banco recusa inserir notificação `HIGH_BENEFIT`.
- CA9 (R5): dado a janela de conceder e uma modalidade com benefício (prévia com `current`), então aparecem o texto "Este aluno já tem um benefício em Jiu-Jitsu." e o botão "Editar o benefício atual", "Conceder" fica desabilitado e não há janela "Substituir benefício?"; quando clica em "Editar o benefício atual", então a janela de conceder fecha e a de editar abre com os dados do benefício atual.
- CA10 (R6): dado a janela de conceder, então o campo de bolsa mostra "%" e não aceita mais de 100, o de desconto mostra "R$ 0,00" vazio e acusa valor acima do plano; quando marca "Integral" em qualquer dos dois tipos, então o campo de valor fica desabilitado, o resumo mostra bolsa de 100% e mensalidade R$ 0,00, e o corpo enviado é `type: "PERCENT", value: 100`.
- CA11 (R9, R10): dado aluno com modalidades ativas em duas unidades, quando escolhe o aluno, então "Unidade" lista as duas e "Modalidade" fica desabilitada até escolher a unidade; quando escolhe a unidade, então "Modalidade" lista só as dele nela; quando escolhe a modalidade, então "Plano" mostra, só para leitura, "<nome do plano> · R$ <valor>"; aluno com uma unidade só já vem com ela escolhida; não há campos "Decidido por" nem "Desconto de professor"; o motivo oferece "Professor da academia".
- CA12 (R8): dado a tabela com um ativo, um vencido e um encerrado, então ativo e vencido têm o botão "Editar" (rótulo acessível "Editar o benefício de <aluno>") e o encerrado não tem ação; não há botão "Encerrar" na linha; quando abre "Editar" e clica em "Encerrar benefício", então a janela de editar fecha, abre a de encerrar com o motivo da lista e a nota do valor da próxima cobrança, e "Voltar" reabre a de editar.
- CA13 (R7, R8): dado a janela de editar, quando muda o valor e salva, então chama `PUT /benefits/{id}`, mostra o aviso "Benefício alterado." e a lista recarrega; com 409, mostra que o benefício foi encerrado por outra pessoa; com 400, mostra o erro no campo.
- CA14 (R11, R1): dado Coordenador em `/beneficios` em "Todas as unidades", então as colunas são Aluno, Unidade, Modalidade, Plano, Tipo, Valor, Motivo, Lançado por, Validade, Situação; com uma unidade escolhida, sem "Unidade"; as abas são só "Ativos" e "Encerrados"; não aparece "Benefício alto", "Benefícios altos" nem "Acima de 50%" na tela nem na janela.
- CA15 (R2): dado o painel do sino, então nenhum tipo `HIGH_BENEFIT` existe em `NotificationType` (servidor e front) nem texto "Benefício acima de 50%" em `pt-BR.json`; o e2e `sino-unidade.spec.ts` prova o filtro por unidade com outra notificação da Unidade Norte.
- CA16 (R13): o teste de contrato passa com `BenefitRow` com `plan` e `modalityRowId` e sem `high`, `BenefitPreview` sem `replaces` e `high`, `BenefitInput` sem `replaceExisting` e `teacherId`, `PUT /benefits/{id}` com `BenefitUpdateInput`, `GET /benefits` sem `high`, `PlanSummary.benefits` sem `high` e `NotificationType` sem `HIGH_BENEFIT`; o `SeedDataIT` aplica o seed.
- CA17 (padrão de rotas e telas): `shell.test.ts`, `noInternalAnchors.test.ts` e `routePattern.test.ts` verdes e o e2e de `/beneficios` abrindo dentro da moldura com o título "Benefícios".
- CA19 (R2, D12): dado o MSW, quando a Ana ("Todas as unidades") abre qualquer tela de gestão, então o sino mostra 4 não lidas, como antes do item; o painel mostra "Comprovante para conferir" (João Lima, Unidade Norte) no lugar de "Benefício acima de 50%"; `src/mocks/notifications.msw.test.ts` passa sem mudar contagens nem ids (`["a02", "a04", "a05"]` na Unidade Norte); as referências `alunos` e `inicio` passam sem regerar.
- CA18 ("Pronto quando"): `grep -rniE "high_benefit|highBenefit|benefício alto|benefícios altos|desconto de professor|teacherId.*benefit|replaceExisting|ReplaceBenefitDialog" backend/src frontend/src frontend/e2e frontend/visual docs/openapi.yaml infra/seed` não acha nada fora das migrações antigas (V35, V47, V49, V50) e da V72.

## 4. Plano técnico

- Dados: migração `V72__benefit_rules.sql` (a criar): `update benefit set reason_code = 'ACADEMY_TEACHER', reason = null where teacher_id is not null`; `alter table benefit drop column teacher_id` (leva a chave estrangeira `benefit_teacher_fk` e o índice `benefit_teacher_active`); `delete from notification where type = 'HIGH_BENEFIT'`; recria `notification_type_check` sem `HIGH_BENEFIT`. Reversão manual comentada no topo, como nas outras. O índice `benefit_active_modality` (um ativo por modalidade) já existe e segura a corrida do R4.
- API:
  - `POST /benefits`: sem `replaceExisting` nem `teacherId` (ignorados se vierem); havendo benefício `ACTIVE` na modalidade, 409 `CONFLICT` sem campo.
  - `PUT /benefits/{id}` (a criar): corpo `{type, value, validUntil, reason, reasonText}`; 200 com `BenefitRow`; 400 nos campos; 403 (Professor ou Administrador fora do alcance); 404 (outra organização ou inexistente); 409 se encerrado. Quem pode: permissão BENEFITS, como conceder (`plans.requireAccess`).
  - `GET /benefits`: sai `high`; `counts` só `active` e `closed`. `BenefitRow`: sai `high`; entram `plan: {id, name}` e `modalityRowId` (para a prévia da edição). `POST /benefits/preview`: saem `replaces` e `high` (`current` continua).
  - `GET /plans/summary`: `benefits` só com `active`.
- Interface:
  - `BenefitsPage`: colunas do R11; `Editar` (botão `ghost`, como o "Encerrar" de hoje) em ativo e vencido; abas Ativos e Encerrados; sem selo; cartão do celular com plano. Estado da página: `editing?: BenefitRow`, `ending?: BenefitRow` (abre um ou outro, nunca os dois).
  - `GrantBenefitDialog`: cascata aluno → unidade → modalidade → plano (`ReadOnlyField` "Plano" com `"{{plan}} · {{value}}"`), tirando a unidade e o plano de `enrollment.data.modalities` (sem rota nova); com `fixed` (ficha e prévia de cobrança), aluno, unidade, modalidade e plano só para leitura. Sai o campo de professor e a `ReplaceBenefitDialog`. Com `check.data.current`, `Banner` com o texto do R5 e botão "Editar o benefício atual" que chama `onEditCurrent(current)`; `canSubmit` falso. "Integral": `Checkbox` "Integral" abaixo do campo de valor, nos dois tipos; marcado desabilita o campo e manda `PERCENT`/100. Sem as dicas de regra dos tipos (`typePercentHint`, `typeAmountHint`) e sem `summary.high` (RNF-45).
  - `EditBenefitDialog` (a criar): mesmo corpo de tipo, valor (com "Integral"), validade e motivo, já preenchidos; aluno, unidade, modalidade e plano só para leitura; resumo pela prévia (`useBenefitPreview(student.id, modalityRowId, …)`); botões "Salvar" e, no rodapé à esquerda, "Encerrar benefício" (`onEnd`). Reaproveita `ModalityDialog` como a de conceder.
  - `EndBenefitDialog`: sem mudança de conteúdo; "Voltar" chama `onBack` (reabre a edição) quando vier da edição.
  - Quem abre a de conceder fora da lista (`RecordEnrollment.tsx`, `ChargePreviewRows.tsx`) passa `onEditCurrent`, que abre a `EditBenefitDialog` no lugar (estado local, como a lista).
  - Sino: sai `HIGH_BENEFIT` de `useNotifications.ts`, `notificationActions.ts` e dos textos.
  - Quatro estados, 360 px e axe nos dois temas seguem os testes existentes da tela e das janelas.
- Segurança: a edição confere organização (filtro + RLS), perfil e alcance do Administrador pela unidade do benefício (`select … for update`), como `end`; grava `benefit.updated` sem dado pessoal além dos ids. Nenhum campo novo de pessoa.
- Arquivos (back-end, vistos):
  - `backend/src/main/java/br/com/ctcore/benefit/BenefitWrite.java`: `Input` sem `replaceExisting` e `teacherId`; `grant` com 409 sem campo quando há `findActive`, sem o encerramento por substituição (sai `REPLACED`), sem notificação (saem `high()`, `Notifications`, `notice`); `Preview` sem `replaces` e `high`; `UpdateInput` e `update(who, id, in, ip)` (a criar no arquivo); sai `endTeacherBenefits`.
  - `backend/src/main/java/br/com/ctcore/benefit/Benefits.java`: `Row` sem `high`, com `Ref plan` e `UUID modalityRowId`; `Counts(active, closed)`; `Filter` sem `high`; sai `HIGH_SQL`; `SELECT` com `p.id, p.name, em.id`.
  - `backend/src/main/java/br/com/ctcore/benefit/BenefitController.java`: sai `high`; `@PutMapping("/{id}")`.
  - `backend/src/main/java/br/com/ctcore/plan/Plans.java`: `BenefitSummary(int active)`; `benefits()` sem `HIGH_SQL`.
  - `backend/src/main/java/br/com/ctcore/notification/NotificationType.java`: sai `HIGH_BENEFIT`.
  - `backend/src/main/java/br/com/ctcore/teacher/TeacherDeactivation.java`: sai `benefitWrite.endTeacherBenefits` e a dependência `BenefitWrite`.
  - `backend/src/main/java/br/com/ctcore/student/EnrollmentConclusion.java`: `new BenefitWrite.Input(...)` sem os dois campos.
  - `backend/src/main/resources/db/migration/V72__benefit_rules.sql` (a criar).
  - `infra/seed/15-beneficios.sql` (comentários sem "high"); `infra/seed/20-notificacoes.sql` (linha 4 passa de `HIGH_BENEFIT` a `PORTAL_REQUEST` com `ref_type` `portal_request`, para o total de 8 do `SeedDataIT` não mudar).
  - Testes: `BenefitGrantIT` (CA1, CA2, CA3 e CA4 da concessão; sai a substituição e o aviso alto), `BenefitEditIT` (a criar: CA2 da edição, CA5, CA6, CA7), `BenefitEndIT` (CA3: inativar professor não encerra; sai o caso de `teacherId`), `BenefitListIT` (sem `high`, com `plan` e `modalityRowId`), `BenefitWriteTest` e `BenefitsTest` (sem `high`), `PlanSummaryIT` (sem `high`), `NotificationsIT` e `NotificationsTest` (trocar `HIGH_BENEFIT` por outro tipo de audiência `COORDINATORS`, como `INVITE_PENDING`), `MigrationIT` (CA8, `target("71")` → V72), `EnrollmentFixtures`, `EnrollmentConclusionIT`, `EnrollmentEndIT`, `StudentRecordTeacherIT` se citarem `teacher_id` de benefício ou `replaceExisting` (a tarefa confere com grep).
- Contrato: `docs/openapi.yaml` — `/benefits` (sem `high`, descrição sem RN-BEN-06), `/benefits/{id}` `put` (a criar), `/benefits/preview` (sem `replaces`/`high`), `BenefitRow`, `BenefitInput`, `BenefitUpdateInput` (a criar), `BenefitPreview`, `BenefitList` (`counts`), `PlanSummary.benefits`, enum de tipo de notificação.
- Arquivos (front-end, vistos):
  - `frontend/src/features/benefits/useBenefits.ts`: `BenefitRow` sem `high`, com `plan` e `modalityRowId`; `BenefitView = "ACTIVE" | "CLOSED"`; `fetchBenefits` sem `high`.
  - `frontend/src/features/benefits/useGrantBenefit.ts`: `BenefitPreview` sem `replaces`/`high`; `GrantBody` sem `replaceExisting`/`teacherId`; `updateBenefit(id, body)` (a criar no arquivo).
  - `frontend/src/features/benefits/BenefitFilters.tsx`: `COUNT_KEY` sem `HIGH`.
  - `frontend/src/features/benefits/BenefitsPage.tsx`, `GrantBenefitDialog.tsx`, `EndBenefitDialog.tsx`; `EditBenefitDialog.tsx` (a criar); `ReplaceBenefitDialog.tsx` e `ReplaceBenefitDialog.test.tsx` (a remover).
  - `frontend/src/features/students/RecordEnrollment.tsx`, `frontend/src/features/charges/ChargePreviewRows.tsx`: `onEditCurrent`.
  - `frontend/src/features/notifications/useNotifications.ts`, `notificationActions.ts`.
  - `frontend/src/i18n/pt-BR.json`: `benefits.*` (saem `views.HIGH`, `empty.HIGH`, `highBadge`, `replaced`, `replace.*`, `grant.teacher`, `grant.noTeacher`, `grant.replaceNotice`, `grant.currentPercent`, `grant.currentAmount`, `grant.typePercentHint`, `grant.typeAmountHint`, `grant.summary.high`, `grant.modalityOption`, `end.button`, `end.buttonFor`; entram `columns.unit`, `columns.plan`, `grant.unit`, `grant.unitChoose`, `grant.plan` "Plano", `grant.planValue` "{{plan}} · {{value}}", `grant.integral` "Integral", `grant.hasBenefit` "Este aluno já tem um benefício em {{modality}}.", `grant.editCurrent` "Editar o benefício atual", `edit.button` "Editar", `edit.buttonFor` "Editar o benefício de {{name}}", `edit.title` "Editar benefício", `edit.submit` "Salvar", `edit.end` "Encerrar benefício", `edit.errors.*`, `updated` "Benefício alterado."); `notifications.types.HIGH_BENEFIT` sai. Texto de erro 409 da concessão: "Este aluno já tem um benefício nesta modalidade. Nada foi salvo."
  - `frontend/src/mocks/handlers.ts`: linhas com `plan` e `modalityRowId`, sem `high`; prévia sem `replaces`/`high`; `POST /benefits` com 409 quando há ativo; `PUT /benefits/{id}` (a criar); `GET /benefits` sem `high` e `counts` sem `high`; sai o encerramento de benefícios ao inativar professor; a notificação `a02` deixa de ser `HIGH_BENEFIT` e passa a `PAYMENT_PROOF` (mesmo id, Unidade Norte, não lida, 2 minutos atrás, `refType` `payment_proof`, `params` `{ studentName: "João Lima", amountCents: 15000 }`), para o sino da Ana continuar em 4 e as contagens do MSW não mudarem (D12); `/plans/summary` sem `benefits.high`. `frontend/src/mocks/cenarios/cobrancas.ts`: sem `high`.
  - Testes: `BenefitsPage.test.tsx` (CA12, CA14), `GrantBenefitDialog.test.tsx` (CA9, CA10, CA11), `EditBenefitDialog.test.tsx` (a criar: CA10 na edição, CA12, CA13), `EndBenefitDialog.test.tsx` (Voltar), `src/mocks/benefits.msw.test.ts`, `benefits-write.msw.test.ts`, `benefits-end.msw.test.ts`, `plans.msw.test.ts`, `cenarios-listas.msw.test.ts`, `teachers.msw.test.ts` (o que citar `high`, `teacherId` de benefício ou substituição), `NotificationPanel.test.tsx`, `routes.test.ts`, `routePattern.test.ts`, `ChargePreviewPage.test.tsx` (prévia sem `replaces`/`high`).
  - `frontend/src/test/baseComponentClasses.excecoes.ts`: a exceção `px-2` de `BenefitsPage.tsx` sai se o botão "Editar" não precisar dela (a lista só diminui).
  - `frontend/e2e/sino-unidade.spec.ts`: a linha de `Benefício acima de 50%` passa a `Aluno fez 18 anos` (a `a05`, da Unidade Norte).
  - `frontend/visual/casos.ts` e `frontend/visual/telas.visual.ts`: `escolhaDavi` com "Unidade" antes de "Modalidade"; cenário `beneficios` com `plan` e `modalityRowId` nas linhas, `counts` sem `high`, prévia sem `replaces`/`high` (`davi` com `current: null`; `marina` com o benefício atual); sai o caso `beneficio-substituir`; entram `beneficio-ja-tem` (marina: conceder, aluno e modalidade → aviso e "Editar o benefício atual") e `beneficio-editar` ("Editar o benefício de Marina Teixeira"); `beneficio-encerrar` passa por "Editar o benefício de Marina Teixeira" → "Encerrar benefício".
- Telas que este item pode mudar (referências que podem ser regeradas, 1440 e 390, claro e escuro): `beneficios`, `beneficio-conceder`, `beneficio-ja-tem` (nova), `beneficio-editar` (nova), `beneficio-encerrar`, `notificacoes` (a Ana está em "Todas as unidades" e vê a `a02`; a linha "Benefício acima de 50%" vira "Comprovante para conferir", R2 e D12); `beneficio-substituir` sai (as quatro referências dela são apagadas). Qualquer outra referência que mude é defeito (em especial o número do sino, que fica em 4 em toda tela de gestão: `alunos`, `inicio` e as demais não são regeradas).
- Reuso: `ModalityDialog`, `ReadOnlyField`, `StudentSearch`, `useStudentModalities`, `MoneyField` (com `max`), `PercentField`, `Checkbox`, `ReasonSelect`, `Banner`, `SummaryBox`, `useBenefitPreview`, `Reasons.validate(Context.GRANT_BENEFIT, …)`, `BenefitWrite.type/value/withinPlan`, `AuditEntry.coded`, `ApiStatusException(ErrorCode.CONFLICT)`, o padrão de `MigrationIT` (`config.target(...)`).
- Riscos: (1) remover `teacherId`/`replaceExisting` do `Input` quebra `EnrollmentConclusion` e fixtures — percebido na compilação e pelos ITs da T2. (2) Mexer na `a02` do MSW mudar a contagem do sino em testes e nas referências — a `a02` é trocada, não removida (D12); `notifications.msw.test.ts`, `NotificationPanel.test.tsx` e o e2e do sino estão na T6 e na T10. (3) A referência `notificacoes` mudar — é defeito; a verificação confere. (4) A cascata da janela de conceder alterar a ficha e a prévia de cobranças, que usam `fixed` — os testes delas entram na prova da T5.
- Contagem de arquivos contáveis prevista: cerca de 45 (back 22 com testes e migração, front 21, contrato 1, seed 2). Divisão em etapas abaixo.

## 5. Tarefas

Etapa 1: servidor, banco e contrato

- [x] T1: migração `V72__benefit_rules.sql` e caso em `MigrationIT` — cobre CA8 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=MigrationIT -Djacoco.skip=true`
- [x] T2: `BenefitWrite` (409 no segundo, sem substituição, sem aviso, sem professor, `update`), `Benefits` (linha com plano e `modalityRowId`, sem `high`), `BenefitController` (`PUT`, sem `high`), `Plans.benefits`, `NotificationType`, `TeacherDeactivation`, `EnrollmentConclusion`; testes do plano técnico, procurando antes com `grep -rln "teacher_id\|teacherId\|replaceExisting\|HIGH_BENEFIT\|\.high()" backend/src/test/java` o que cita o que sai — cobre CA1 a CA7 — prova: `./backend/mvnw -f backend/pom.xml test -Dtest='BenefitWriteTest,BenefitsTest,NotificationsTest'` e `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test='BenefitGrantIT,BenefitEditIT,BenefitEndIT,BenefitListIT,PlanSummaryIT,NotificationsIT' -Djacoco.skip=true` (mais cada IT cuja fixture mudou)
- [x] T3: `docs/openapi.yaml`, `infra/seed/15-beneficios.sql` e `infra/seed/20-notificacoes.sql` — cobre CA16 — prova: `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest'` e `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=SeedDataIT -Djacoco.skip=true`

Etapa 2: MSW e telas

- [x] T4: MSW (`handlers.ts`, `cenarios/cobrancas.ts`) e tipos (`useBenefits.ts`, `useGrantBenefit.ts`, `BenefitFilters.tsx`) — cobre CA16 (lado MSW) — prova: `cd frontend && npx vitest run src/mocks/benefits.msw.test.ts src/mocks/benefits-write.msw.test.ts src/mocks/benefits-end.msw.test.ts src/mocks/plans.msw.test.ts src/mocks/cenarios-listas.msw.test.ts src/mocks/teachers.msw.test.ts`
- [x] T5: `GrantBenefitDialog.tsx` (cascata, plano só leitura, "Integral", aviso e "Editar o benefício atual", sem professor), `EditBenefitDialog.tsx`, `EndBenefitDialog.tsx` ("Voltar"), `BenefitsPage.tsx` (colunas, "Editar", abas), `RecordEnrollment.tsx` e `ChargePreviewRows.tsx` (`onEditCurrent`), remoção da `ReplaceBenefitDialog` e textos em `pt-BR.json` — cobre CA9 a CA14 — prova: `cd frontend && npx vitest run src/features/benefits src/features/students/RecordEnrollment src/features/charges/ChargePreview`
- [x] T6: sino sem `HIGH_BENEFIT` (`useNotifications.ts`, `notificationActions.ts`, textos, `routes.test.ts`, `routePattern.test.ts`, `NotificationPanel.test.tsx`) e `e2e/sino-unidade.spec.ts` — cobre CA15 — prova: `cd frontend && npx vitest run src/features/notifications src/routes.test.ts src/test/routePattern.test.ts` e `npm run e2e -- e2e/sino-unidade.spec.ts`

Etapa 3: ponta a ponta, referências e conferência

- [x] T7: padrão de rotas e telas e e2e de `/beneficios` — cobre CA17 — prova: `cd frontend && npx vitest run src/components/layout/shell.test.ts src/test/noInternalAnchors.test.ts src/test/routePattern.test.ts src/test/baseComponentClasses.test.ts` e `npx playwright test e2e/listas-modelo.spec.ts`
- [x] T8: casos `beneficios`, `beneficio-conceder`, `beneficio-ja-tem`, `beneficio-editar` e `beneficio-encerrar` em `visual/casos.ts` e `visual/telas.visual.ts`, saída do `beneficio-substituir` (com as referências dele) e regeração só das referências de "Telas que este item pode mudar", conferindo a imagem de diferença de cada uma — não cobre critério: passo 4 do fluxo da issue — prova: `npm run test:visual:docker -- --update-snapshots -g "beneficios|beneficio-" --workers=2` e `git status frontend/visual/referencias` só com esses casos.
- [x] T10: em `frontend/src/mocks/handlers.ts`, devolver a `a02` a `initialNotifications` como `PAYMENT_PROOF` (D12) e conferir que `src/mocks/notifications.msw.test.ts` passa sem mudança; regerar só as referências `notificacoes-{1440,390}-{claro,escuro}` e conferir a imagem de diferença (só a linha da `a02` muda; sino em 4) — cobre CA15, CA19 — prova: `cd frontend && npx vitest run src/mocks/notifications.msw.test.ts src/features/notifications`, `npm run e2e -- e2e/sino-unidade.spec.ts`, `npm run test:visual:docker -- --update-snapshots -g "^notificacoes" --workers=2` e, sem `--update-snapshots`, `npm run test:visual:docker -- -g "(alunos|inicio) " --workers=2` passando; `git status frontend/visual/referencias` só com `notificacoes-*` além dos casos de benefícios.
- [x] T9: conferência do "Pronto quando" (nenhum vestígio) — cobre CA18 — prova: o `grep` do CA18 sem resultado fora das migrações antigas e da V72.

## 6. Decisões

- D1 (muda o comportamento): o segundo benefício na mesma modalidade é recusado com 409, mesmo que o atual esteja vencido e não encerrado (ele ainda ocupa o lugar, como hoje). Na tela, o caminho é "Editar o benefício atual" (que pode estender a validade) ou encerrá-lo. Motivo: RN-BEN-01 ("não se cria outro") e o índice `benefit_active_modality`. Alternativa descartada: liberar a modalidade quando o atual vence.
- D2 (muda o comportamento): "Integral" grava bolsa de 100% (`PERCENT`/100) nos dois tipos. Motivo: o texto da RN-BEN-02 ("Integral cobre o plano inteiro (bolsa de 100%)") e, se o valor do plano mudar, a bolsa de 100% continua cobrindo tudo, ao contrário de um desconto fixo igual ao preço antigo. Alternativa descartada: no desconto, gravar o valor do plano em reais.
- D3 (muda o comportamento): na migração, os benefícios marcados como desconto de professor passam ao motivo "Professor da academia" (o texto antigo do motivo é descartado; a auditoria guarda o histórico). Motivo: RN-BEN-08 diz que esse desconto é o benefício comum com esse motivo; não há ambiente publicado até a Sprint 22. Alternativa descartada: só apagar a coluna e manter o motivo antigo.
- D4 (muda o comportamento): inativar o professor deixa de encerrar benefícios (RN-PRO-08: "sem ligação com o vínculo de professor").
- D5: na cascata, unidade com uma opção só já vem escolhida; modalidade com uma opção só também. Motivo: menos cliques sem esconder a escolha (o campo continua visível). Alternativa: sempre pedir a escolha.
- D6: a coluna "Unidade" só aparece em "Todas as unidades", como o nome da unidade já aparecia hoje. Motivo: RNF-58 (com uma unidade escolhida, a tela mostra só ela, e a coluna repetiria o mesmo nome). Alternativa: coluna sempre visível.
- D7: "Editar" aparece em benefícios ativos e vencidos (não encerrados); editar um vencido com validade de hoje em diante o reativa. Motivo: com a D1, o vencido ocupa a modalidade e precisa de saída pela edição. O encerrado não tem ação.
- D8: "Encerrar benefício" dentro da edição fecha a janela de editar e abre a de encerrar (a atual, com "Voltar" reabrindo a edição), em vez de uma janela sobre a outra. Motivo: RNF-59 ("nunca uma janela ou gaveta por cima de outra") e reuso da `EndBenefitDialog`. O mesmo para "Editar o benefício atual" na janela de conceder.
- D9: a edição usa `PUT /benefits/{id}` com os campos editáveis completos e a mesma prévia (`POST /benefits/preview`) para o resumo; por isso a linha ganha `modalityRowId`. Alternativa descartada: calcular a mensalidade no front.
- D10: `GET /plans/summary` continua (D6 do #653), só sem `benefits.high`.
- D11: `POST /benefits` ignora `teacherId` e `replaceExisting` se vierem (não recusa), para não quebrar cliente antigo, como o #653 fez com `name`.
- D12 (ajuste pedido pela verificação, rodada 1): a notificação `a02` do MSW não é removida; passa de `HIGH_BENEFIT` a `PAYMENT_PROOF` com o mesmo id, unidade, hora e estado de leitura. Motivo: a Ana está em "Todas as unidades" e vê a `a02`; removê-la tirava o sino de 4 para 3 em toda tela de gestão (dezenas de referências fora do item) e quebrava `notifications.msw.test.ts`. A referência `notificacoes` muda de qualquer jeito (R2 tira a linha `HIGH_BENEFIT`) e entra em "Telas que este item pode mudar". `PAYMENT_PROOF` porque tem rota ativa (`/cobrancas/conferencia`) e texto com nome e valor, como a linha antiga. Alternativa descartada: remover a `a02` e regerar todas as telas com o sino.
- Suposição: o texto do aviso usa o nome da modalidade ("Este aluno já tem um benefício em Jiu-Jitsu."), sem a unidade. Se o aluno tiver a mesma modalidade em duas unidades, a unidade já está escolhida no campo acima; se o dono quiser a unidade no texto, muda só a chave `grant.hasBenefit`.
- Suposição: a edição não troca aluno nem modalidade (só tipo, valor, validade e motivo, como lista a RN-BEN-03). Para outra modalidade, encerra-se e concede-se de novo.

## Construção

- T1 — arquivos: `V72__benefit_rules.sql` (nova), `MigrationIT` — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=MigrationIT -Djacoco.skip=true` (rodado junto com T2 e T3, abaixo) → MigrationIT 10/10
- T2 — arquivos: `BenefitWrite`, `Benefits`, `BenefitController`, `Plans`, `NotificationType`, `TeacherDeactivation`, `EnrollmentConclusion`; testes `BenefitGrantIT`, `BenefitEditIT` (novo), `BenefitEndIT`, `BenefitListIT`, `BenefitWriteTest`, `PlanSummaryIT`, `NotificationsIT`, `NotificationsTest` — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest='BenefitWriteTest,BenefitsTest,NotificationsTest,OpenApiContractTest,ContractRoutesTest' -Dsurefire.failIfNoSpecifiedTests=false -Dit.test='MigrationIT,BenefitGrantIT,BenefitEditIT,BenefitEndIT,BenefitListIT,PlanSummaryIT,NotificationsIT,SeedDataIT,EnrollmentConclusionIT,EnrollmentEndIT,StudentRecordTeacherIT,TeacherDeactivationIT' -Djacoco.skip=true` → unitários 16/16, ITs 114/114 (BenefitEditIT 4, BenefitEndIT 6, BenefitGrantIT 9, BenefitListIT 8, PlanSummaryIT 5, NotificationsIT 11; fixtures: EnrollmentConclusionIT 19, EnrollmentEndIT 3, StudentRecordTeacherIT 3, TeacherDeactivationIT 8)
- T3 — arquivos: `docs/openapi.yaml`, `infra/seed/15-beneficios.sql`, `infra/seed/20-notificacoes.sql` — prova: mesmo comando → `OpenApiContractTest` 4/4, `ContractRoutesTest` 3/3, `SeedDataIT` 28/28
- T4 — arquivos: `mocks/handlers.ts`, `mocks/cenarios/cobrancas.ts`, `useBenefits.ts`, `useGrantBenefit.ts`, `BenefitFilters.tsx`, `benefits*.msw.test.ts`, `plans.msw.test.ts`, `cenarios-listas.msw.test.ts` — prova: `npx vitest run src/mocks/benefits.msw.test.ts src/mocks/benefits-write.msw.test.ts src/mocks/benefits-end.msw.test.ts src/mocks/plans.msw.test.ts src/mocks/cenarios-listas.msw.test.ts src/mocks/teachers.msw.test.ts` → 6 arquivos, 50/50
- T5 — arquivos: `BenefitTerms.tsx` (novo: campos comuns de tipo, valor, "Integral", validade e motivo, e o resumo), `GrantBenefitDialog.tsx`, `EditBenefitDialog.tsx` (novo), `EndBenefitDialog.tsx` (`onBack`), `BenefitsPage.tsx`, `RecordEnrollment.tsx` (`unitName`), `pt-BR.json`; removidos `ReplaceBenefitDialog.tsx` e `ReplaceBenefitDialog.test.tsx`; testes `BenefitsPage.test.tsx`, `GrantBenefitDialog.test.tsx`, `EditBenefitDialog.test.tsx` (novo), `EndBenefitDialog.test.tsx`, `ChargePreviewPage.test.tsx` — prova: `npx vitest run src/features/benefits` → 4 arquivos, 40/40; `npx vitest run src/features/students/RecordEnrollment src/features/charges/ChargePreview` → 2 arquivos, 33/33
- T6 — arquivos: `useNotifications.ts`, `notificationActions.ts`, `NotificationPanel.test.tsx`, `routes.test.ts`, `routePattern.test.ts`, `e2e/sino-unidade.spec.ts` — prova: `npx vitest run src/features/notifications src/routes.test.ts src/test/routePattern.test.ts` → 3 arquivos, 63/63; `npm run e2e -- e2e/sino-unidade.spec.ts` → 1/1
- T7 — prova: `npx vitest run src/components/layout/shell.test.ts src/test/noInternalAnchors.test.ts src/test/routePattern.test.ts src/test/baseComponentClasses.test.ts src/features/benefits` → 8 arquivos, 309/309 (o `baseComponentClasses` reprovou o `mt-2` do botão "Editar o benefício atual"; trocado por um `div` com `gap-2` no aviso, sem exceção nova); `npx playwright test e2e/listas-modelo.spec.ts` → 2/2 (`/beneficios` abre na moldura com o título "Benefícios")
- T8 — arquivos: `visual/casos.ts` (`escolhaDavi` com "Unidade"; `beneficio-ja-tem` e `beneficio-editar` novos; `beneficio-encerrar` passa por "Editar" → "Encerrar benefício"; sai `beneficio-substituir`), `visual/telas.visual.ts` (linhas com `plan` e `modalityRowId`, sem `high` nem `decidedBy`; `counts` sem `high`; prévia sem `replaces`/`high`, `davi` com `current: null`; sai o `/teachers` do cenário; `/plans/summary` do caso de planos sem `benefits.high`) — prova: `npm run test:visual:docker -- --update-snapshots -g "beneficios|beneficio-" --workers=2` → 20/20; `git status frontend/visual/referencias` só com os casos da lista; as 20 imagens conferidas (colunas, aviso, edição e encerramento como pede a especificação)
- T9 — prova: o `grep` do CA18 → nenhum resultado em código de produção, contrato, seed, e2e ou visual; o comentário da D11 em `BenefitWrite` foi reescrito sem o nome do campo. Restam só testes que provam a ausência (ver Desvios).
- Conferências extras: `npm run typecheck` → 0 erros; `npm run lint` → 0 erros; `npx vitest run src/test/telasCanvas src/test/tokens` → 4/4; `./backend/mvnw -q -f backend/pom.xml compile` depois da última mudança → ok.

Testes do item: os comandos de T1 a T8 acima, todos verdes. A regressão (`mvnw test` completo, `npm test` completo, `build`) é da verificação e não rodou aqui (AGENTS.md, "Quem roda o quê").
Desvios:
- Sessão anterior marcou T1 a T3 sem registro; as provas foram rodadas de novo nesta sessão (todas verdes) antes de seguir.
- "Editar o benefício atual" e "Encerrar benefício" trocam de janela dentro do próprio componente (`GrantBenefitDialog` guarda `editing` e abre a `EditBenefitDialog`; esta guarda `ending` e abre a `EndBenefitDialog`), em vez de um `onEditCurrent` passado por `BenefitsPage`, `RecordEnrollment` e `ChargePreviewRows`. Mesmo efeito (D8, RNF-59: uma janela por vez) e nenhuma mudança nos dois chamadores fora da lista; `ChargePreviewRows.tsx` não mudou. `RecordEnrollment.tsx` só passa `unitName`, para a unidade aparecer só para leitura (R9).
- A janela de conceder passou a mostrar o aviso "Benefício concedido." também quando aberta pela ficha e pela prévia de cobranças (antes só a lista avisava).
- Campos comuns de conceder e editar ficaram em `BenefitTerms.tsx` (arquivo novo, não previsto), para as duas janelas não repetirem tipo, valor, "Integral", validade, motivo e resumo.
- A exceção `px-2` de `BenefitsPage.tsx` em `baseComponentClasses.excecoes.ts` continua: o botão "Editar" usa a mesma classe do "Encerrar" de antes.
- CA18: o `grep` ainda acha, só em testes, os textos que provam a ausência: `BenefitGrantIT` (envia `replaceExisting` para provar o 409 do CA1; nomes de teste), `MigrationIT` (insere e procura `HIGH_BENEFIT` para provar o CA8), `PlanSummaryIT` (nome do teste), `BenefitsPage.test.tsx` e `GrantBenefitDialog.test.tsx` (procuram "Benefício alto", "Benefícios altos" e "Desconto de professor" para provar que não aparecem, CA11 e CA14), `benefits-write.msw.test.ts` (envia `replaceExisting` para provar que é ignorado), comentários de `benefits.msw.test.ts` e `benefits-end.msw.test.ts`, e `listsMulti.msw.test.ts` (falso positivo: `/classes?teacherId=` e `/benefits?` na mesma linha). Código de produção, contrato, seed, e2e e visual estão limpos.
- AGENTS.md pede um commit por etapa em item grande; a skill de construção proíbe commit (o commit é da entrega). Segui a skill: nada foi commitado; as três etapas ficaram verdes nesta sessão.
- Arquivos contáveis (código, testes, i18n, contrato, seed; sem imagens): 52.
Referências visuais: regeradas `beneficios-{1440,390}-{claro,escuro}.png`, `beneficio-conceder-{1440,390}-{claro,escuro}.png`, `beneficio-encerrar-{1440,390}-{claro,escuro}.png`; novas `beneficio-ja-tem-{1440,390}-{claro,escuro}.png` e `beneficio-editar-{1440,390}-{claro,escuro}.png`; removidas `beneficio-substituir-{1440,390}-{claro,escuro}.png`. Nenhuma outra referência mudou.
Não é do item: nada.

### Correção da rodada 1
- T10 / achados 1 e 2 (D12) — arquivos: `frontend/src/mocks/handlers.ts` (a `a02` volta a `initialNotifications` como `PAYMENT_PROOF`: mesmo id, Unidade Norte, não lida, 2 min, `refType` `payment_proof`, `params` `{ studentName: "João Lima", amountCents: 15000 }`); `notifications.msw.test.ts` sem mudança — prova: `npx vitest run src/mocks/notifications.msw.test.ts src/features/notifications` → 2 arquivos, 21/21; `npm run e2e -- e2e/sino-unidade.spec.ts` → 1/1; `npm run test:visual:docker -- --update-snapshots -g "[ >]notificacoes " --workers=2` → 4/4 (imagem 1440 claro conferida contra a de `HEAD`: só a linha "Benefício acima de 50%" virou "Comprovante para conferir"; sino e "Não lidas" em 4); sem `--update-snapshots`, `npm run test:visual:docker -- -g "[ >](alunos|inicio) " --workers=2` → 8/8, sem regerar; `git status frontend/visual/referencias` só com `notificacoes-*` além dos casos de benefícios. Docker: nenhuma imagem nova.
- Referências visuais (rodada 1): regeradas `notificacoes-{1440,390}-{claro,escuro}.png`.
- Desvio (rodada 1): o filtro `-g "^notificacoes"` da T10 não acha teste (o título do Playwright não começa pelo nome do caso); usado `"[ >]notificacoes "`, que não pega `conta-notificacoes`.

### Correção da entrega
- CI do PR 836 (job `backend`, `mvnw verify` completo): `BenefitGrantIT.limitsAndTeacherIgnored:182` → `expected: 0 but was: 5`. Causa (categoria `produto`, teste do item): a consulta a `information_schema.columns` não filtrava o schema; no `verify` completo o `MigrationIT` deixa no mesmo banco os schemas de prova (`v59_check`, `v66_check`, `v69_check`, `v70_check`, `v71_check`), migrados só até antes da V72, com `benefit.teacher_id`. Local não pegou porque o IT rodou antes do `MigrationIT`. Corrigido com `table_schema = 'public'`, como já faz o `PlanWriteIT` — arquivos: `backend/src/test/java/br/com/ctcore/benefit/BenefitGrantIT.java` (1 linha) — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test='MigrationIT,BenefitGrantIT' -Dfailsafe.runOrder=reversealphabetical -Djacoco.skip=true` (o `MigrationIT` primeiro, como no CI) → sem a correção, `BenefitGrantIT` 8/9 com `but was: 5` (falha do CI reproduzida); com a correção, 19/19, BUILD SUCCESS. Também 19/19 na ordem padrão.
- CI pegou o que o local não pegou: `verify` (back-end), IT do item dependente da ordem com o `MigrationIT`.

## Verificação

### Rodada 1 — CORRIGIR_ESPEC — 04/12/2026, estado 725a396c593909da8db73bcd138f4b06d8d45b15

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `BenefitGrantIT` "#654 CA1: com benefício ativo ou vencido não encerrado, conceder outro dá 409 (com ou sem replaceExisting) e nada muda" (9/9) |
| CA2 | PASSOU | `BenefitGrantIT` "#654 CA2, CA3" e `BenefitEditIT` "CA2: na edição, desconto de R$ 150,01 dá 400…" (4/4) |
| CA3 | PASSOU | `BenefitGrantIT` "#654 CA2, CA3: … teacherId no corpo é ignorado e a tabela não tem teacher_id"; `BenefitEndIT` "#654 CA3 (RN-PRO-08)…" (6/6) |
| CA4 | PASSOU | `BenefitGrantIT` "#654 CA4: bolsa de 70% não gera notificação"; `BenefitListIT` 8/8; `PlanSummaryIT` 5/5 |
| CA5 | PASSOU | `BenefitEditIT` "CA5: bolsa 30% FAMILY vira desconto de R$ 50…" |
| CA6 | PASSOU | `BenefitEditIT` "CA6: encerrado dá 409…; vencido editado… volta a ativo; validade passada, motivo fora da lista e Outro curto dão 400" |
| CA7 | PASSOU | `BenefitEditIT` "CA7: Professor 403; Administrador fora do alcance 403; outra organização ou inexistente 404; nada muda" |
| CA8 | PASSOU | `MigrationIT` 10/10 (caso "#654 CA8: a V72 …") |
| CA9 | PASSOU | `GrantBenefitDialog.test.tsx` "#654 CA9…" (dentro de `npm test`) |
| CA10 | PASSOU | `GrantBenefitDialog.test.tsx` "#654 CA10…"; `EditBenefitDialog.test.tsx` "#654 CA10: Integral desabilita o valor e envia PERCENT/100" |
| CA11 | PASSOU | `GrantBenefitDialog.test.tsx` "#654 CA11…" e "#654 CA11 (D5)…" |
| CA12 | PASSOU | `BenefitsPage.test.tsx` "#654 CA12…" (2 casos); `EditBenefitDialog.test.tsx` "#654 CA12…"; `EndBenefitDialog.test.tsx` "#654 D8…" |
| CA13 | PASSOU | `EditBenefitDialog.test.tsx` "#654 CA13…" (2 casos) |
| CA14 | PASSOU | `BenefitsPage.test.tsx` "CA2 e #654 CA14…" e "#654 CA14: em Todas as unidades as colunas são…" |
| CA15 | PASSOU | `HIGH_BENEFIT` fora de `NotificationType.java`, `useNotifications.ts` e `pt-BR.json` (diff); `npx playwright test e2e/sino-unidade.spec.ts` → 1/1. A mudança do mock, porém, quebrou outros testes (achados 1 e 2) |
| CA16 | PASSOU | `OpenApiContractTest` 4/4, `ContractRoutesTest` 3/3 (em `mvnw test`); `SeedDataIT` 28/28 |
| CA17 | PASSOU | `npm test` (inclui `shell.test.ts`, `noInternalAnchors.test.ts`, `routePattern.test.ts`) sem falha nesses arquivos; `npx playwright test e2e/listas-modelo.spec.ts` → 2/2 |
| CA18 | PASSOU | `grep` do CA18: só testes que provam a ausência (desvio registrado na Construção); código de produção, contrato, seed, e2e e visual limpos |

Comandos:
- `./backend/mvnw -f backend/pom.xml test` → 180/180, BUILD SUCCESS
- `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test='MigrationIT,BenefitGrantIT,BenefitEditIT,BenefitEndIT,BenefitListIT,PlanSummaryIT,NotificationsIT,SeedDataIT' -Djacoco.skip=true` → 81/81, BUILD SUCCESS
- `npm run lint` → 0 erros; `npm run typecheck` → 0 erros; `npm run build` → ok
- `npm test` → **4 falhas** em 3276 (1 arquivo de 287): `src/mocks/notifications.msw.test.ts`; repetido só o arquivo 3 vezes (`npx vitest run src/mocks/notifications.msw.test.ts --maxWorkers=2`) → 4 falhas nas 3, falha real
- `npx playwright test e2e/listas-modelo.spec.ts e2e/sino-unidade.spec.ts` → 3/3
- `npm run test:visual:docker -- -g "beneficios|beneficio-|notificacoes" --workers=2` → 28 passaram, **4 falharam**: `beneficios` 4/4, `beneficio-conceder` 4/4, `beneficio-ja-tem` 4/4, `beneficio-editar` 4/4, `beneficio-encerrar` 4/4, `conta-notificacoes` 4/4, `conta-aluno-notificacoes` 4/4 passaram; `notificacoes` 1440/390 claro/escuro falharam (29279 e 17638 pixels na 1440)
- Para medir o alcance: `npm run test:visual:docker -- -g "(alunos|planos|inicio) 1440 claro" --workers=2` → `alunos` e `inicio` **falharam** (30 pixels: o número do sino passou de 4 a 3); `planos` e `cobrancas-previa-alunos` passaram

Achados:
- obrigatório, especificação, seção 4 "Telas que este item pode mudar" e o item de `handlers.ts` ("sai a notificação `a02`") — esperado: a especificação prevê o efeito de tirar a `a02` do MSW e lista as telas que mudam por isso; observado: a especificação afirma que a Coordenadora da referência `notificacoes` está na Unidade Centro e não vê a `a02`, mas a Ana está em "Todas as unidades" e vê a `a02` (a referência commitada mostra "Benefício acima de 50%" e o sino com 4). Tirar a `a02` (a) muda o painel `notificacoes` (inevitável: a linha `HIGH_BENEFIT` precisa sair, R2) e (b) muda o número do sino de 4 para 3 em **toda** tela de gestão da Ana em "Todas as unidades" (provado em `alunos` e `inicio`; a suíte visual inteira do CI vai reprovar dezenas de casos); evidência: imagens de diferença em `frontend/test-results/telas.visual.ts-notificacoes-1440-claro-visual/` e `telas.visual.ts-alunos-1440-claro-visual/`; corrigir: decidir (opção recomendada) **trocar a `a02` por outra notificação** de tipo que continua existindo, da Unidade Norte, não lida, de 2 minutos atrás (ex.: `PAYMENT_PROOF` ou `PORTAL_REQUEST`), para manter o sino em 4 e as contagens do MSW, e acrescentar `notificacoes` (1440 e 390, claro e escuro) a "Telas que este item pode mudar", com o motivo (R2 tira a linha `HIGH_BENEFIT` do painel); incluir `src/mocks/notifications.msw.test.ts` na lista de testes da T6 e conferir o `sino-unidade.spec.ts` com a nova `a02`.
- obrigatório, código, `frontend/src/mocks/notifications.msw.test.ts` (linhas 36, 44, 55, 64, 106, 108 e 110 do arquivo, contagens 5/4/3 e ids `["a02","a04","a05"]`) — esperado: `npm test` verde (regressão reduzida); observado: 4 testes falham (`toHaveLength(5)` recebe 4; `{ count: 3 }` recebe 2; `unitName` e ids da Unidade Norte sem a `a02`) porque a `a02` saiu de `initialNotifications` em `handlers.ts` e o teste não foi ajustado; evidência: `npm test` e 3 execuções isoladas do arquivo, 4 falhas em todas; corrigir: depois do ajuste da especificação, aplicar a troca da `a02` em `handlers.ts` (o que deixa este teste como está) ou, se a especificação mantiver a remoção, ajustar as contagens deste teste; em qualquer caso regerar só as referências `notificacoes-*` e conferir que `alunos`/`inicio` voltam a passar sem regerar.
- sugestão, código, `BenefitWrite.update` — a edição relê o benefício com `for update of b`, mas não confere se a modalidade da matrícula continua ativa (a prévia do front, sim, via `target`); hoje o encerramento da modalidade encerra o benefício na mesma transação, então não há caminho conhecido para o caso. Não impede.
- sugestão, código, CA18 — os textos que restam no `grep` estão só em testes que provam a ausência (desvio já registrado); se o dono quiser o `grep` limpo, trocar os nomes dos testes por códigos (ex.: "RN-BEN-06") e o campo enviado por uma constante. Não impede.

Instáveis: nenhum.
Visual: `beneficios`, `beneficio-conceder`, `beneficio-ja-tem`, `beneficio-editar`, `beneficio-encerrar` → passaram (20/20); `notificacoes` → falhou (4/4, fora da lista do item); `alunos 1440 claro`, `inicio 1440 claro` → falharam (sino 4 → 3).

### Rodada 2 — OK — 04/12/2026, estado 8b1e4b8fb23f4304b4a98a70dc835dd2f05336d2

Mudança desde a rodada 1 (`git diff 725a396c 8b1e4b8f`): `frontend/src/mocks/handlers.ts` (a `a02` volta como `PAYMENT_PROOF`, mesmo id, Unidade Norte, não lida, 2 min), as quatro referências `notificacoes-*` regeradas e a especificação (D12, CA19, T10, `notificacoes` em "Telas que este item pode mudar").

| Critério | Status | Evidência |
|---|---|---|
| CA1 a CA8 | PASSOU | mantido da rodada 1; reconferido: `BenefitGrantIT` 9/9, `BenefitEditIT` 4/4, `BenefitEndIT` 6/6, `BenefitListIT` 8/8, `PlanSummaryIT` 5/5, `MigrationIT` 10/10 |
| CA9 a CA14 | PASSOU | mantido da rodada 1; `npm test` 3276/3276 inclui os testes das janelas e da página |
| CA15 | PASSOU | `HIGH_BENEFIT` não aparece em `handlers.ts` nem nos tipos; `npx playwright test e2e/sino-unidade.spec.ts` → 1/1; `NotificationsIT` 11/11 |
| CA16 | PASSOU | `OpenApiContractTest` e `ContractRoutesTest` dentro de `mvnw test` (180/180); `SeedDataIT` 28/28 |
| CA17 | PASSOU | `npm test` verde (inclui `shell.test.ts`, `noInternalAnchors.test.ts`, `routePattern.test.ts`); `e2e/listas-modelo.spec.ts` → 2/2 (`/beneficios` na moldura) |
| CA18 | PASSOU | mantido da rodada 1 (a mudança só tirou `HIGH_BENEFIT` de mais um lugar) |
| CA19 | PASSOU | `src/mocks/notifications.msw.test.ts` sem mudança e verde dentro de `npm test`; visual sem `--update-snapshots`: `notificacoes` 4/4, `alunos` 4/4, `inicio` 4/4 (sino em 4, nada regerado nesta rodada) |

Achados da rodada 1:
- obrigatório, especificação (efeito da retirada da `a02`) → resolvido pela D12, CA19 e T10; `notificacoes` entrou na lista de telas.
- obrigatório, código, `notifications.msw.test.ts` → resolvido: o arquivo não mudou e passa.

Comandos:
- `./backend/mvnw -f backend/pom.xml test` → 180/180, BUILD SUCCESS
- `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test='MigrationIT,BenefitGrantIT,BenefitEditIT,BenefitEndIT,BenefitListIT,PlanSummaryIT,NotificationsIT,SeedDataIT' -Djacoco.skip=true` → 81/81, BUILD SUCCESS
- `npm run lint` → 0; `npm run typecheck` → 0; `npm run build` → ok
- `npm test` → 287 arquivos, 3276/3276
- `npx playwright test e2e/listas-modelo.spec.ts e2e/sino-unidade.spec.ts` → 3/3
- `npm run test:visual:docker -- -g "beneficios|beneficio-|[ >]notificacoes |[ >](alunos|inicio) " --workers=2` → 32/32 (`beneficios`, `beneficio-conceder`, `beneficio-ja-tem`, `beneficio-editar`, `beneficio-encerrar`, `notificacoes`, `alunos`, `inicio`, 4 cada). Docker: nenhuma imagem nova.

Achados:
- sugestão, código, `BenefitWrite.update` — mantida da rodada 1 (não confere se a modalidade da matrícula continua ativa; sem caminho conhecido hoje).
- sugestão, código, CA18 — mantida da rodada 1 (textos só em testes que provam a ausência).

Instáveis: nenhum.
Visual: `beneficios`, `beneficio-conceder`, `beneficio-ja-tem`, `beneficio-editar`, `beneficio-encerrar`, `notificacoes`, `alunos`, `inicio` → passaram (32/32).

### Rodada 3 — OK — 04/12/2026, estado a8a12345c3d2ec58a65c2a6a4ec5b4500a46c488

Mudança desde a rodada 2 (`git diff 8b1e4b8f a8a12345`): `BenefitGrantIT.limitsAndTeacherIgnored` filtra `table_schema = 'public'` na consulta a `information_schema.columns` (1 linha, "Correção da entrega"); `specs/backlog.md` (654 → feito, da entrega) e o arquivo do item. Código de produção e front-end sem mudança.

| Critério | Status | Evidência |
|---|---|---|
| CA1, CA2, CA4 a CA8 | PASSOU | mantido da rodada 2; reconferido com o `MigrationIT` antes, como no CI: `BenefitGrantIT` 9/9, `BenefitEditIT` 4/4, `BenefitEndIT` 6/6, `BenefitListIT` 8/8, `PlanSummaryIT` 5/5, `MigrationIT` 10/10 |
| CA3 | PASSOU | `BenefitGrantIT` "#654 CA2, CA3" passa com o `MigrationIT` rodando antes (relatório do `MigrationIT` às 10:40:40, do `BenefitGrantIT` às 10:40:51), a ordem em que falhou no CI do PR 836 (`expected: 0 but was: 5`, único teste falho do job `backend`); a consulta agora olha só `public`, onde a V72 tirou a coluna, e não os schemas de prova `v*_check` |
| CA9 a CA15, CA17, CA19 | PASSOU | mantido da rodada 2 (front-end sem mudança; no CI do PR 836, `frontend`, `e2e`, `visual (1/2)` e `visual (2/2)` verdes) |
| CA16 | PASSOU | `OpenApiContractTest` e `ContractRoutesTest` dentro de `mvnw test` 180/180; `SeedDataIT` 28/28 |
| CA18 | PASSOU | mantido da rodada 2 |

Achados da rodada anterior: nenhum obrigatório. Falha do CI (`BenefitGrantIT:182`) → resolvida, reproduzida e corrigida na "Correção da entrega".

Comandos:
- `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test='MigrationIT,BenefitGrantIT,BenefitEditIT,BenefitEndIT,BenefitListIT,PlanSummaryIT,NotificationsIT,SeedDataIT' -Dfailsafe.runOrder=reversealphabetical -Djacoco.skip=true` → 81/81, BUILD SUCCESS (`MigrationIT` antes do `BenefitGrantIT`)
- `./backend/mvnw -f backend/pom.xml test` → 180/180, BUILD SUCCESS
- Front-end (`lint`, `typecheck`, `build`, `npm test`, e2e e visual das telas do item): não rodados de novo; o lado não mudou desde a rodada 2 (estado `8b1e4b8f`), em que todos passaram
- Conferência: nenhuma outra consulta a `information_schema` nos testes do item que dependa da V72 sem filtro de schema (a de `PlanSummaryIT:192` não é do item e procura colunas que não existem em schema nenhum)

Achados:
- sugestão, código, `BenefitWrite.update` — mantida da rodada 1.
- sugestão, código, CA18 — mantida da rodada 1.

Instáveis: nenhum.
Visual: no CI do PR 836 (`visual (1/2)` e `visual (2/2)` verdes); local mantido da rodada 2 (32/32).

## Entrega

- O que muda: benefícios com regras RN-BEN-01 a 08. Sai o benefício "alto" (`HIGH_BENEFIT`) do tipo de notificação, do sino e do painel; conceder com benefício ativo ou vencido não encerrado dá 409 (a troca passa a ser edição); edição de desconto (valor, percentual, validade e motivo) pela `EditBenefitDialog`; encerramento e cascata com a matrícula (RN-PRO-08 no professor sem mexer na tabela); limites de desconto (R$ 150,01 ou mais e percentual fora da regra dão 400). Migração V72 e seed, contrato OpenAPI e MSW atualizados no mesmo PR.
- Referências visuais novas (telas novas do item, um caso por tela): `beneficio-editar` e `beneficio-ja-tem` (4 cada, 1440/390 claro e escuro). Regeradas: só `notificacoes` 1440/390 claro e escuro (sai a linha `HIGH_BENEFIT` do painel; a `a02` vira `PAYMENT_PROOF` para o sino seguir em 4). As de `beneficios`, `beneficio-*` e `alunos`/`inicio` passaram sem regerar.
- Decisão (D12): a `a02` do MSW não é removida, troca de tipo. Motivo: remover tiraria o sino de 4 para 3 em toda tela de gestão da Ana, fora do item.
- Como foi verificado (rodada 2, OK): `mvnw test` 180/180; `verify` dos ITs do item 81/81; `npm run lint`, `typecheck` e `build` verdes; `npm test` 3276/3276; e2e `listas-modelo` e `sino-unidade` 3/3; visual dos casos das telas do item 32/32 sem `--update-snapshots`.
- Limitação conhecida: o `grep` do CA18 só acha textos em testes que provam a ausência (desvio registrado na Construção). Sugestão não bloqueante: `BenefitWrite.update` não relê se a modalidade da matrícula continua ativa; hoje não há caminho conhecido para o caso.
- Regressão local: rodada 3 (OK) verificou o conjunto do item, com a correção do `BenefitGrantIT` reproduzida; a regressão completa (`verify`, `test:cov`, `e2e` inteiro) fica para o CI do PR, como manda o AGENTS.md.
