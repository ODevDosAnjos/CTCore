# 659 — RF-MAT-01 · Nova matrícula: CPF automático, retomar etapa, faixa etária da turma e sem etapa de vencimento

Origem: issue #659 (Sprint 10.5), `docs/especificacao/09-matricula.md` (RF-MAT-01, RF-MAT-02, RN-MAT-22, RN-MAT-23, RN-MAT-24; alterações de 20/11/2026), RNF-46 a RNF-50 de `docs/especificacao/00-visao-geral.md`, decisões 7, 33 e 34 de `docs/auditoria/decisoes-canvas.md`. Branch: `item/659-nova-matricula`.
Tempos: especificar 5 min · construir 30 min (3 rodadas) · verificar 39 min (regressão 35 min, 3 rodadas) · entregar 5 min

<!-- Fase 2: especificação. Escrita por `especificar`, que grava só as seções 1 a 6. -->

## 1. Objetivo

Corrigir e simplificar a "Nova matrícula" para o Coordenador e o Administrador: o CPF é conferido sozinho, a foto chega à ficha, a matrícula interrompida volta na mesma etapa com os mesmos dados (rascunho guardado no servidor), a turma fora da faixa etária do aluno não pode ser escolhida (tela e API), "Outros horários" deixa de travar o avanço, o comprovante da graduação de origem ganha uma área de anexo de verdade e sai a etapa Vencimento: a taxa de matrícula e a isenção passam para o Resumo, que mostra a primeira cobrança e a data da segunda, sem valores por meio de pagamento. O assistente passa de cinco para quatro etapas: Aluno, Modalidades, Resumo, Conclusão.

Fora do escopo: guardar no navegador o formulário da etapa Aluno antes de o aluno ser cadastrado (D3); tirar os controles de posição do corte de foto das outras telas (logo, perfil, professor, ficha, portal; D6); bloquear a faixa etária na tela das janelas de troca de turma e transferência da ficha (elas só passam a mostrar a recusa do servidor no campo, D5); mudar a etapa Conclusão ("Registrar pagamento agora" ou "Aluno paga pelo portal"), que a issue não pede; trocar o recorte da Pix (`PixProofDialog`) pela área de anexo nova.

## 2. Requisitos

Etapa Aluno
- R1: Sem botão "Buscar": ao completar 11 dígitos válidos, o CPF é conferido sozinho (`GET /students/lookup`), com um indicador no fim do campo (conferindo, encontrado, novo); CPF incompleto ou inválido não consulta.
- R2: Aluno já existente: a tela mostra nome, foto e situação e o botão de confirmar; se ele tem matrícula em andamento (rascunho, R9), oferece "Continuar matrícula", que abre a etapa e os dados guardados, e "Começar de novo", que descarta o rascunho.
- R3: Todo campo obrigatório da etapa (inclusive "Estado") deixa de mostrar "Campo obrigatório" assim que recebe valor válido, sem precisar tentar avançar de novo (RNF-50).
- R4: O ajuste da foto na matrícula é só por ampliação e arrastando a imagem; não há "Posição horizontal" nem "Posição vertical" (D6).
- R5: A foto escolhida na etapa Aluno é enviada com o cadastro e aparece na ficha do aluno; o aviso "O aluno foi cadastrado, mas a foto não foi enviada" só aparece quando o envio falha de fato.

Etapa Modalidades
- R6: Em cada modalidade a ordem é unidade, modalidade e turma principal; plano, benefício e graduação de origem só aparecem depois da turma principal escolhida (RNF-49, D4). Cada turma aparece com nome, horários e ocupação.
- R7 (RN-MAT-23): Turma com faixa etária cuja faixa não contém a idade do aluno (no fuso da unidade, no dia) aparece desabilitada, com o motivo, e não pode ser escolhida; se uma turma escolhida ficar fora da faixa (rascunho retomado), a tela mostra o erro e "Continuar" fica desabilitado.
- R8 (RN-MAT-23): O servidor recusa com 422 a turma principal ou o outro horário fora da faixa etária na conclusão da matrícula, na prévia, ao adicionar modalidade, na troca de turma e na transferência (D5).
- R9: "Outros horários" só aparece depois da turma principal, só se houver outras turmas ativas da mesma modalidade na unidade que caibam na idade do aluno, lista só essas, e nunca é obrigatório: marcar ou desmarcar um horário não impede "Continuar" nem a conclusão.
- R10: Benefício conforme RNF-46 a RNF-48: bolsa de 1 a 100 com "%", desconto em reais até o valor do plano com "R$ 0,00", motivo da lista (RNF-47) e sem "Decidido por".
- R11: Graduação de origem com o grau por contador de "Nenhum" até o grau máximo do nível (RNF-48), sem valor repetido.
- R12: O comprovante da graduação de origem só aparece quando a modalidade exige comprovante; usa uma área de anexo (arrastar e soltar ou escolher, prévia da imagem ou nome do PDF, "Trocar" e "Remover"); a falta dele só vira erro ao tentar avançar (RNF-50).
- R13 (RF-MAT-02): O aviso de turma acima da capacidade continua, só informando; o aviso de faixa etária dá lugar ao bloqueio do R7.

Resumo e retomada
- R14 (RN-MAT-22, RN-MAT-03): Não existe etapa Vencimento; o assistente tem as etapas Aluno, Modalidades, Resumo e Conclusão.
- R15: O Resumo mostra, por unidade, a primeira cobrança (mensalidades e taxa de matrícula, quando a unidade cobra), a isenção da taxa com motivo da lista (RNF-47) e a data da segunda cobrança; não mostra valores por meio de pagamento ("Por meio, com a taxa").
- R16 (RN-MAT-24, D1, D3): A partir do cadastro (ou da confirmação) do aluno, o assistente guarda no servidor a etapa em que está e os dados de Modalidades e do Resumo; abrir de novo a matrícula do aluno (pela busca do CPF, pela ficha ou pela lista) volta exatamente nessa etapa, com esses dados. Concluir a matrícula apaga o rascunho.
- R17 (D2, D9): O rascunho só é lido, gravado e descartado por quem gere alunos e alcança o aluno; outra organização não o vê (código e RLS); gravar e descartar entram na auditoria sem o conteúdo (D2).

## 3. Critérios de aceite

- CA1 (R1): dado a etapa Aluno, quando o CPF chega a 11 dígitos válidos, então a consulta sai sozinha uma vez e o indicador no fim do campo mostra "conferindo" e depois o resultado; com 10 dígitos ou CPF inválido nenhuma consulta sai; não há botão "Buscar".
- CA2 (R2): dado um CPF de aluno com rascunho na etapa Resumo, quando a consulta termina, então aparecem nome, foto e "Continuar matrícula"; ao clicar, o assistente abre no Resumo com as modalidades e a isenção guardadas; "Começar de novo" apaga o rascunho e segue para Modalidades vazia.
- CA3 (R3): dado que "Continuar" mostrou "Campo obrigatório" em Estado e nos demais campos, quando cada campo recebe valor válido, então o erro daquele campo some na hora.
- CA4 (R4): dado a escolha de uma foto na matrícula, quando a janela de corte abre, então há o controle de ampliação e o arrastar da imagem, e não há "Posição horizontal" nem "Posição vertical".
- CA5 (R5): dado um aluno novo com foto escolhida na etapa Aluno, quando a matrícula é concluída e a ficha é aberta, então a foto aparece na ficha e o aviso de foto não enviada não aparece (teste do "Pronto quando").
- CA6 (R6): dado unidade e modalidade escolhidas, quando a turma principal ainda não foi escolhida, então plano, benefício e graduação de origem não aparecem; cada turma mostra nome, horários e ocupação.
- CA7 (R7): dado um aluno de 30 anos e uma turma infantil (faixa até 12), quando a lista de turmas abre, então a turma infantil aparece desabilitada com o motivo e não pode ser escolhida; dado um rascunho com essa turma, então a tela mostra o erro e "Continuar" fica desabilitado (teste do "Pronto quando", lado da tela).
- CA8 (R8): dado um aluno adulto, quando a conclusão, a prévia, a adição de modalidade, a troca de turma ou a transferência enviam uma turma infantil como principal ou como outro horário, então a resposta é 422 com o campo `primaryClassId` ou `otherClassIds` e nada é gravado; turma sem faixa e aluno dentro da faixa passam (teste do "Pronto quando", lado da API).
- CA9 (R9): dado a turma principal escolhida, quando há outras turmas da modalidade na unidade, então "Outros horários" aparece só com as que cabem na idade; sem elas, não aparece; marcar um horário mantém "Continuar" habilitado e a matrícula conclui com ele.
- CA10 (R10): dado o benefício ligado, então a bolsa aceita só de 1 a 100 com "%", o desconto não passa do valor do plano e mostra "R$ 0,00" vazio, o motivo é da lista e não existe "Decidido por".
- CA11 (R11): dado um nível com grau máximo 4, quando o contador é usado, então ele vai de "Nenhum" a "4º grau" sem repetir valor.
- CA12 (R12): dado uma modalidade que não exige comprovante, então a área do comprovante não aparece; dado uma que exige, quando a pessoa arrasta ou escolhe uma imagem, então aparece a prévia com "Trocar" e "Remover"; o erro "comprovante obrigatório" só aparece depois de tentar avançar sem ele; arquivo de tipo ou tamanho inválido mostra o erro do arquivo.
- CA13 (R13): dado uma turma lotada, quando escolhida, então aparece o aviso de capacidade e "Continuar" continua habilitado.
- CA14 (R14): dado o assistente aberto, então os passos são Aluno, Modalidades, Resumo e Conclusão, e "Continuar" em Modalidades leva direto ao Resumo.
- CA15 (R15): dado uma unidade com taxa de matrícula, quando o Resumo abre, então mostra a primeira cobrança com a taxa, a isenção com motivo da lista (que zera a taxa na prévia) e a data da segunda cobrança, sem "Por meio, com a taxa"; isenção com "Outro" sem texto não deixa concluir; unidade sem taxa não mostra a isenção.
- CA16 (R16): dado uma matrícula interrompida em cada etapa (Aluno com o aluno já cadastrado, Modalidades e Resumo), quando a pessoa abre de novo a matrícula do aluno pela ficha ou pela busca do CPF, então o assistente volta na mesma etapa, com os mesmos dados (teste ponta a ponta do "Pronto quando"); depois de concluir, o rascunho não existe mais.
- CA17 (R17): dado o rascunho de um aluno, quando outra organização ou um Administrador fora do alcance o pede, então 404; Professor, Aluno e Responsável recebem 403; sem sessão, 401; etapa fora da lista ou conteúdo acima de 64 KB, 400; gravar e descartar registram `student.enrollment_draft_saved` (só na troca de etapa) e `student.enrollment_draft_discarded`, sem o conteúdo.

## 4. Plano técnico

- Dados: migração `V74__enrollment_draft.sql` (a criar), com reversão manual comentada no topo (`drop table enrollment_draft;`): tabela `enrollment_draft (organization_id uuid not null, student_id uuid not null, step text not null check (step in ('STUDENT','MODALITIES','SUMMARY')), data jsonb not null, updated_at timestamptz not null, updated_by uuid not null, primary key (organization_id, student_id), foreign key (organization_id, student_id) references student(organization_id, id))`; `enable` e `force row level security` com a política `organization_scope` igual à de `V33__enrollment.sql`; grants como nas tabelas operacionais (o rascunho é apagado de verdade: não é dado com história). Seed `infra/seed/27-rascunho-matricula.sql` (a criar; `on conflict do nothing`): um rascunho na etapa Modalidades para um aluno fictício sem matrícula, para o teste manual.
- API (tudo em `/api/v1`, Coordenador e Administrador com `STUDENT_MANAGE` e alcance do aluno, como as outras rotas de `/students/{id}/enrollment`):
  - `GET /students/{id}/enrollment/draft` → 200 `EnrollmentDraft {step, data, updatedAt}`; sem rascunho, 404.
  - `PUT /students/{id}/enrollment/draft` com `{step, data}` → 200 `EnrollmentDraft`; `step` fora de `STUDENT|MODALITIES|SUMMARY` ou `data` ausente/acima de 64 KB, 400; aluno com matrícula ativa na organização, 409 (não há o que retomar).
  - `DELETE /students/{id}/enrollment/draft` → 204 (idempotente).
  - `StudentLookup` ganha `draftStep` (`STUDENT|MODALITIES|SUMMARY` ou nulo).
  - `POST .../enrollment/conclude` apaga o rascunho na mesma transação.
  - RN-MAT-23: `conclude`, `preview`, `POST /students/{id}/modalities`, `PUT .../modalities/{row}/class` e `POST .../modalities/{row}/transfer` devolvem 422 em `primaryClassId` ou `otherClassIds` ("idade do aluno fora da faixa etária da turma") quando a idade do aluno hoje, no fuso da unidade da turma, fica fora de `min_age`–`max_age` (sem teto quando nulo); `class-warnings` deixa de dizer que a faixa "nunca impede".
  - Erros: 401 sem sessão, 403 perfil sem `STUDENT_MANAGE`, 404 aluno de outra organização ou fora do alcance.
- Interface: `/alunos/nova-matricula` (rota existente em `routes.ts`, moldura da rota-pai) com quatro etapas; quatro estados mantidos em cada etapa; 360 px; axe nos dois temas; textos em `pt-BR.json`. O rascunho é gravado ao entrar em cada etapa e, nas etapas Modalidades e Resumo, 1 s depois da última mudança; a gravação que falha não trava a tela (fica um aviso discreto "Rascunho não salvo" e nova tentativa na próxima mudança). Sem `window.location`/`window.history` (RNF-56).
- Segurança: rotas novas com a permissão conferida no servidor (`Students.requireAccess` + `students.detail(who, id)` para o alcance) e isolamento em duas camadas (filtro por `organization_id` + RLS); o conteúdo do rascunho é opaco para o servidor, limitado a 64 KB, nunca entra na auditoria nem em log, e é revalidado inteiro na conclusão (prévia e conclusão continuam sendo as únicas que gravam matrícula); `proofKey` guardado no rascunho continua só aceito se for do mesmo aluno (regra existente da conclusão).
- Arquivos (back-end, vistos salvo os "a criar"):
  - `backend/src/main/java/br/com/ctcore/student/EnrollmentDrafts.java` (a criar): `get`, `save`, `discard` e `deleteFor(org, studentId)` (chamado pela conclusão); audita `student.enrollment_draft_saved` só quando a etapa muda e `student.enrollment_draft_discarded`.
  - `backend/src/main/java/br/com/ctcore/student/StudentController.java`: rotas `GET`/`PUT`/`DELETE /{id}/enrollment/draft`.
  - `backend/src/main/java/br/com/ctcore/student/Students.java`: `lookup` e o record `Lookup` ganham `draftStep`.
  - `backend/src/main/java/br/com/ctcore/student/EnrollmentConclusion.java`: `conclude` chama `EnrollmentDrafts.deleteFor` dentro da transação; javadoc da prévia.
  - `backend/src/main/java/br/com/ctcore/student/Enrollments.java`: `validateClasses`/`requireClass` recebem o aluno e conferem a faixa da turma (`training_class.age_range_id` → `age_range`, idade pelo `birth_date` e `unit.timezone`, com o `Clock` injetado já usado no pacote); ponto único usado por `doAdd` (conclusão e adição), `changeClass` e `transfer`.
  - `backend/src/main/java/br/com/ctcore/student/ClassWarnings.java`: javadoc (faixa bloqueia; capacidade só avisa); `outOfRange` reaproveitado pelo `requireClass`.
  - `backend/src/main/java/br/com/ctcore/student/StudentEdit.java` (`replacePhoto`/`savePhoto`), se a causa do R5 estiver no servidor (a T4 descobre).
  - `backend/src/main/resources/db/migration/V74__enrollment_draft.sql` e `infra/seed/27-rascunho-matricula.sql` (a criar).
  - Testes: `EnrollmentDraftIT` (a criar; CA16 lado do servidor, CA17, lookup com `draftStep`, conclusão apaga), `EnrollmentAgeRangeIT` (a criar; CA8 nas cinco rotas), `StudentEditIT` (CA5 lado do servidor: aluno recém-criado por `POST /students`, sem matrícula, recebe a foto do Administrador e do Coordenador), `RowLevelSecurityIT` se ela lista as tabelas com RLS.
- Contrato: `docs/openapi.yaml` — três rotas do rascunho e o schema `EnrollmentDraft`; `StudentLookup.draftStep`; 422 por faixa etária nas cinco rotas do R8; descrição de `class-warnings`.
- Arquivos (front-end, vistos salvo os "a criar"):
  - `frontend/src/features/students/enrollment-wizard/EnrollmentWizardPage.tsx`: `STEPS = student, modalities, summary, done`; sai `StepBilling` e `BILLING_FIELDS` (erros de isenção voltam ao Resumo); carrega o rascunho do aluno (`?aluno=` ou o confirmado na etapa Aluno) e abre na etapa dele; grava o rascunho (`useEnrollmentDraft`); `valid[1]` exige turmas dentro da faixa.
  - `.../enrollment-wizard/useEnrollmentDraft.ts` (a criar): leitura, gravação com espera de 1 s e descarte do rascunho (`api.ts` ganha `getDraft`, `saveDraft`, `discardDraft`).
  - `.../enrollment-wizard/StepStudent.tsx`: sai o botão "Buscar"; consulta automática ao completar o CPF válido com indicador no fim do campo; cartão do aluno encontrado com "Continuar matrícula"/"Começar de novo" quando `draftStep`; correção do erro de "Estado" e varredura dos demais campos (R3); `LogoCropDialog` com `positionControls={false}`; correção do envio da foto (R5).
  - `frontend/src/components/fields/fields.tsx`: `MaskedField`/`CpfField` ganham um adorno opcional no fim do campo (`end`), usado pelo indicador.
  - `frontend/src/features/organization/LogoCropDialog.tsx`: prop `positionControls` (padrão `true`, as outras telas não mudam); com `false`, só ampliação e arrastar.
  - `.../enrollment-wizard/StepModalities.tsx`: turma principal primeiro e o resto só depois dela; turmas com `classLabel` e desabilitadas fora da faixa (idade de `ageOf` com o relógio injetado); "Outros horários" filtrado pela faixa e só depois da turma; `OriginBlock` com o comprovante só quando exigido, na área de anexo nova.
  - `frontend/src/features/students/ModalityPickers.tsx`: `Choice` com `disabled?` e `hint?` no `PickSelect`; `useClassChoices` traz `ageRange`; `OtherClasses` recebe as opções já filtradas.
  - `frontend/src/features/students/modalityDialogSummary.ts`: `ClassChoice` ganha `ageRange?: { minAge: number; maxAge: number | null } | null`; função `fitsAge(age, range)`.
  - `.../enrollment-wizard/ClassWarnings.tsx`: só o aviso de capacidade; a faixa vira erro de bloqueio (R7).
  - `frontend/src/components/ui/file-drop.tsx` (a criar): área de anexo (arrastar e soltar, escolher, prévia de imagem ou nome do PDF, "Trocar", "Remover", erro, rótulo), sem cor nem espaçamento solto; entra na vitrine `frontend/src/dev/Vitrine.tsx`, no fim, nos dois temas.
  - `.../enrollment-wizard/StepSummary.tsx`: por unidade, primeira cobrança (`FirstChargeTable`), taxa com a isenção (`Switch` + `ReasonSelect context="FEE_EXEMPT"`, trazidos de `StepBilling`) e data da segunda cobrança; sai o bloco de valores por meio de pagamento (`feesCents`).
  - `.../enrollment-wizard/StepBilling.tsx` e `StepBilling.test.tsx`: removidos (o `usePreview` e o `useUnitInfo` passam para `StepSummary.tsx` ou para um arquivo próprio do assistente).
  - `.../enrollment-wizard/types.ts`: comentário "nada em armazenamento do navegador" atualizado (o rascunho vai ao servidor); tipo `EnrollmentDraft`.
  - `frontend/src/i18n/pt-BR.json` (`enrollmentWizard.*`, `fields.fileDrop.*`, `organization.crop.*`): passos sem `billing`, textos do indicador do CPF, "Continuar matrícula", "Começar de novo", "Rascunho não salvo", motivo da turma fora da faixa, área de anexo; saem as chaves só usadas por `StepBilling` e `student.search` (se nenhum outro arquivo usar).
  - `frontend/src/mocks/handlers.ts`: rascunho (GET/PUT/DELETE em memória por aluno, apagado na conclusão), `draftStep` no lookup, recusa 422 por faixa nas cinco rotas, `ageRange` nas turmas da lista, uma turma infantil fictícia na unidade usada pelos casos (se ainda não houver), e o envio da foto do aluno recém-criado.
  - Testes: `StepStudent.test.tsx` (CA1 a CA4), `StepModalities.test.tsx` (CA6, CA7, CA9 a CA12), `ClassWarnings.test.tsx` (CA13), `StepSummary.test.tsx` (CA15), `EnrollmentWizardPage.test.tsx` (CA14, CA16 com MSW), `file-drop.test.tsx` (a criar), `LogoCropDialog` coberto no `StepStudent.test.tsx`, `src/mocks/enrollment-wizard.msw.test.ts` (rascunho, lookup, 422 de faixa contra o contrato).
  - `frontend/e2e/matricula.spec.ts`: o teste "conclui a nova matrícula em cinco etapas" passa a quatro; testes novos: retomada em cada etapa (CA16), adulto recusado em turma infantil (CA7), foto na ficha (CA5); relógio fixo com `page.clock.install`.
  - `frontend/visual/casos.ts`: sai `matricula-vencimento`; `matricula-resumo` e `matricula-concluida` com um "Continuar" a menos.
- Telas que este item pode mudar (referências que podem ser regeradas, 1440 e 390, claro e escuro): `matricula-aluno`, `matricula-modalidades`, `matricula-resumo`, `matricula-concluida`, `vitrine` (peça nova no fim) e `vitrine-avisos` (só se o print da área visível mudar); a referência `matricula-vencimento` é apagada. Qualquer outra referência que mude é defeito.
- Reuso: `Students.requireAccess` e `students.detail` (acesso e alcance), `AuditEntry`, política `organization_scope`, `ClassWarnings.outOfRange`, `ReasonSelect` (`FEE_EXEMPT`, `GRANT_BENEFIT`), `PercentField`/`MoneyField`, `DegreeCounter`, `FirstChargeTable`, `classLabel`/`scheduleText`, `useFormErrors`, `LogoCropDialog`, `uploadStudentPhoto`, `useResource`, `Banner`, `Switch`, `WindowSteps`.
- Riscos: (1) a faixa nova em `requireClass` pode quebrar ITs existentes que matriculam alunos em turmas com faixa — a T3 roda `EnrollmentIT`, `EnrollmentChangesIT` e `EnrollmentConclusionIT` e ajusta fixtures; o CI pega o resto. (2) Idade calculada com "hoje": o servidor usa o `Clock` injetado e o fuso da unidade; o front recebe o relógio por parâmetro; testes com relógio fixo. (3) A gravação automática do rascunho pode disputar com a conclusão (rascunho regravado depois de apagado): a gravação é cancelada ao concluir e o `PUT` recusa com 409 aluno já com matrícula ativa. (4) Visual: remover a etapa muda a contagem de passos em todas as referências `matricula-*` — só elas estão na lista. (5) A causa do bug da foto não foi confirmada nesta fase (D7).
- Contagem de arquivos contáveis prevista: cerca de 34 (back 11, front 22, seed 1). Feito em etapas abaixo.

## 5. Tarefas

Etapa 1: servidor, banco e contrato

- [x] T1: migração `V74__enrollment_draft.sql` e seed `27-rascunho-matricula.sql` — não cobre critério: prepara a tabela do rascunho (R16, R17) — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test='RowLevelSecurityIT,SeedDataIT' -Djacoco.skip=true`
- [x] T2: `EnrollmentDrafts`, rotas do rascunho, `draftStep` no lookup e conclusão que apaga o rascunho — cobre CA16 (servidor), CA17 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=EnrollmentDraftIT -Djacoco.skip=true`
- [x] T3: faixa etária em `Enrollments.requireClass` (conclusão, prévia, adição, troca de turma, transferência), ajustando fixtures dos ITs de matrícula que quebrarem — cobre CA8 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test='EnrollmentAgeRangeIT,EnrollmentIT,EnrollmentChangesIT,EnrollmentConclusionIT' -Djacoco.skip=true`
- [x] T4: reproduzir o bug da foto (aluno recém-criado, Administrador e Coordenador, servidor e MSW) com teste que falha, achar a causa e corrigi-la onde estiver — cobre CA5 (servidor e MSW) — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=StudentEditIT -Djacoco.skip=true` e `cd frontend && npx vitest run src/mocks/enrollment-wizard.msw.test.ts`
- [x] T5: `docs/openapi.yaml` e MSW (`handlers.ts`: rascunho, `draftStep`, 422 de faixa, `ageRange` nas turmas, turma infantil fictícia) — cobre CA8 e CA17 (contrato e MSW) — prova: `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest'` e `cd frontend && npx vitest run src/mocks/enrollment-wizard.msw.test.ts`

Etapa 2: telas

- [x] T6: etapa Aluno — CPF automático com indicador (`CpfField` com adorno), cartão com "Continuar matrícula"/"Começar de novo", erro de "Estado" e varredura dos campos, corte só com ampliação e arrastar (`LogoCropDialog positionControls={false}`), envio da foto no lado da tela — cobre CA1 a CA5 (tela) — prova: `cd frontend && npx vitest run src/features/students/enrollment-wizard/StepStudent.test.tsx`
- [x] T7: etapa Modalidades e área de anexo — turma principal primeiro, turmas fora da faixa desabilitadas e bloqueio, "Outros horários" filtrado e opcional, benefício e contador conferidos, `FileDrop` (a criar, com teste e na vitrine) no comprovante só quando exigido, aviso só de capacidade — cobre CA6, CA7, CA9 a CA13 — prova: `cd frontend && npx vitest run src/features/students/enrollment-wizard/StepModalities.test.tsx src/features/students/enrollment-wizard/ClassWarnings.test.tsx src/components/ui/file-drop.test.tsx src/test/baseComponentClasses.test.ts`
- [x] T8: assistente em quatro etapas — sai `StepBilling`, Resumo com primeira cobrança, isenção e segunda data, sem valores por meio; rascunho lido, gravado (entrada na etapa e 1 s depois da mudança) e apagado na conclusão (`useEnrollmentDraft`) — cobre CA14, CA15, CA16 (tela) — prova: `cd frontend && npx vitest run src/features/students/enrollment-wizard/EnrollmentWizardPage.test.tsx src/features/students/enrollment-wizard/StepSummary.test.tsx`

Etapa 3: ponta a ponta e referências

- [x] T9: `e2e/matricula.spec.ts` (quatro etapas; retomada em Aluno, Modalidades e Resumo; adulto recusado em turma infantil; foto na ficha) e casos visuais em `visual/casos.ts` (sai `matricula-vencimento`, passos ajustados) — cobre CA5, CA7, CA16 (ponta a ponta) e o "segue o padrão de rotas e telas" — prova: `cd frontend && npx vitest run src/components/layout/shell.test.ts src/test/noInternalAnchors.test.ts src/test/routePattern.test.ts visual/casos.test.ts` e `npm run e2e -- e2e/matricula.spec.ts`
- [x] T10: regerar só as referências de "Telas que este item pode mudar" e apagar a de `matricula-vencimento`, conferindo a imagem de diferença de cada uma — não cobre critério: passo 4 do fluxo da issue (prints das telas mexidas) — prova: `npm run test:visual:docker -- --update-snapshots -g "matricula-aluno|matricula-modalidades|matricula-resumo|matricula-concluida|vitrine" --workers=2` e `git status frontend/visual/referencias` só com esses casos.

## 6. Decisões

- D1 (muda o comportamento): o rascunho da matrícula (RN-MAT-24) fica no servidor (tabela `enrollment_draft`, um por aluno), não no navegador. Motivo: a issue pede oferecer "continuar" na busca do CPF, o que só funciona se o servidor souber da matrícula em andamento, e a retomada precisa valer em outro computador da recepção. Alternativa descartada: `localStorage`, que guardaria dado pessoal no navegador e não seria visto por outra pessoa da gestão.
- D2: a auditoria do rascunho registra só a troca de etapa (`student.enrollment_draft_saved`, com a etapa) e o descarte, sem o conteúdo; as gravações automáticas dentro da mesma etapa não geram linha. Motivo: o rascunho é cópia de trabalho, revalidada inteira na conclusão, que já audita tudo o que é gravado de fato; uma linha por segundo de digitação encheria a auditoria. Alternativa: auditar toda gravação.
- D3 (muda o comportamento): o que se digita na etapa Aluno antes de o aluno ser cadastrado não é guardado; a matrícula "existe" a partir do cadastro ou da confirmação do aluno. Interrompida na etapa Aluno com o aluno já cadastrado (voltou de Modalidades), a retomada abre a etapa Aluno com o cartão dele. Motivo: guardar CPF, endereço e responsáveis antes do cadastro exigiria armazenamento no navegador (dado pessoal) ou um cadastro provisório que a especificação não prevê. Alternativa: `sessionStorage` com o formulário.
- D4: "Turma principal antes de tudo" é lido como: dentro de cada modalidade, depois de unidade e modalidade, a turma principal é o primeiro campo, e plano, benefício e graduação só aparecem depois dela (campos dependentes, RNF-49). Alternativa: escolher a turma antes da unidade e da modalidade, que não tem como filtrar a lista.
- D5 (muda o comportamento): a recusa por faixa etária (RN-MAT-23, "vale também na troca de turma") vai para o ponto único de validação das turmas no servidor, valendo na conclusão, na prévia, na adição de modalidade, na troca de turma e na transferência. A idade é a do dia, no fuso da unidade da turma. Nas janelas da ficha (troca de turma e transferência) a tela só mostra a recusa no campo, pelo tratamento de erro que elas já têm; filtrar as turmas nelas fica para quando a issue delas pedir. Alternativa: recusar só na conclusão, deixando a troca de turma furar a regra.
- D6: tirar "Posição horizontal" e "Posição vertical" só no corte da foto da matrícula, por uma prop do `LogoCropDialog` (padrão inalterado). Motivo: a issue e o RF-MAT-01 tratam só da matrícula, e a regra "Escopo das telas" proíbe mudar telas que a issue não cita. Alternativa: tirar de todos os cortes (logo, perfil, professor, ficha, portal), que fica como sugestão de item.
- D7: a causa do aviso "foto não foi enviada" não foi confirmada nesta fase (o caminho do servidor, `StudentEdit.savePhoto` com alcance por `registered_unit_id`, parece aceitar o aluno sem matrícula). A T4 começa reproduzindo com teste e corrige onde a causa estiver (servidor, MSW ou tela).
- D8: RF-MAT-02 ("avisa faixa etária fora da turma ... sem impedir") é anterior à RN-MAT-23 e à issue (decisão do dono de 20/11/2026), que mandam recusar; vale a regra nova para a faixa e o aviso continua só para a capacidade. Motivo: decisão 34 de `decisoes-canvas.md` ("faixa etária da turma obrigatória"). Alternativa: manter o aviso, contrariando a issue.
- D9: limite do conteúdo do rascunho em 64 KB (400 acima). Motivo: dez modalidades com benefício e graduação ocupam poucos KB; o limite impede uso do rascunho como depósito. Alternativa: sem limite.
- Suposição: as turmas da lista de `/classes` já trazem `ageRange` com `minAge`/`maxAge` (schema `ClassRow`); se o handler real não preencher em algum caso, a T7 desabilita só pelo que vier e o servidor continua sendo a barreira (R8).
- Suposição: a ordem "Começar de novo" descarta o rascunho e mantém o aluno (cadastro não é desfeito); se o dono quiser apagar o aluno criado, vira item novo.

## Construção

Sessão retomada: o código das T1 a T8 já estava na pasta de trabalho sem nenhuma caixa marcada e sem esta seção; cada tarefa foi conferida no código e pela prova dela, corrigida onde faltava, e marcada só depois da prova verde.

- T1 — arquivos: `backend/src/main/resources/db/migration/V74__enrollment_draft.sql`, `infra/seed/27-rascunho-matricula.sql` — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test='RowLevelSecurityIT,SeedDataIT' -Djacoco.skip=true` → RowLevelSecurityIT 1/1, SeedDataIT 28/28 (rodado junto com as provas de T2 a T4, num `verify` só).
- T2 — arquivos: `EnrollmentDrafts.java` (novo), `StudentController.java`, `Students.java` (`Lookup.draftStep`; javadoc duplicado juntado), `EnrollmentConclusion.java` (`drafts.deleteFor` na transação), `EnrollmentDraftIT.java` (novo), `EnrollmentIT.java` (campo `draftStep` no lookup) — prova: `... -Dit.test=EnrollmentDraftIT ...` → 3/3.
- T3 — arquivos: `Enrollments.java` (`requireAge` no `requireClass`, `checkAges` da prévia), `ClassWarnings.java` (javadoc), `EnrollmentConclusion.java` (prévia), `EnrollmentAgeRangeIT.java` (novo), `EnrollmentConclusionIT.java` (fixture: turma adulta lotada passa, criança é recusada) — prova: `... -Dit.test='EnrollmentAgeRangeIT,EnrollmentIT,EnrollmentChangesIT,EnrollmentConclusionIT' ...` → 2/2, 10/10, 5/5, 19/19.
- T4 — arquivos: `StudentEditIT.java` (`photoOfNewStudent`), `src/mocks/enrollment-wizard.msw.test.ts` (caso "#659 CA5": aluno recém-criado pelo Coordenador e pelo Administrador recebe a foto e a ficha a mostra) — prova: `... -Dit.test=StudentEditIT ...` → 10/10; `npx vitest run src/mocks/enrollment-wizard.msw.test.ts` → 12/12. O bug não se reproduziu em nenhuma camada: servidor (MockMvc), MSW e o e2e novo "Foto do aluno novo chega à ficha" (navegador real, corte real 512 x 512, envio pelo `PUT /students/{id}/photo`) passam sem correção no caminho da foto. A causa do aviso visto pelo dono no ambiente real não foi achada (D7 continua sem confirmação; ver Desvios).
- T5 — arquivos: `docs/openapi.yaml`, `src/mocks/handlers.ts` (rascunho em memória, `draftStep`, `ageRefused` nas cinco rotas, conclusão apaga o rascunho), ajustes de MSW em testes que matriculavam o menor na turma adulta (`billing`, `charge-actions`, `chargePreview`, `charges`, `dailyReceipts`, `oneOffCharge`, `payment`, `portal-requests`, `students`, `enrollment`, `benefits-write`) — prova: `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest'` → 4/4 e 3/3; `npx vitest run src/mocks` → verde (dentro dos 946 abaixo). `ageRange` nas turmas e a turma Judô Infantil já existiam no MSW.
- T6 — arquivos: `StepStudent.tsx`/`.test.tsx`, `fields.tsx` (`end`), `field.tsx` (`suffix` aceita nó), `LogoCropDialog.tsx`/`.test.tsx` (`positionControls`), `baseComponentClasses.excecoes.ts` (sai a exceção `sm:mt-6` do botão "Buscar", que não existe mais) — prova: `npx vitest run .../StepStudent.test.tsx` → verde.
- T7 — arquivos: `StepModalities.tsx`/`.test.tsx` (caso novo: arquivo acima de 5 MB mostra o erro do arquivo), `ModalityPickers.tsx`, `modalityDialogSummary.ts` (`fitsAge`), `ClassWarnings.tsx`/`.test.tsx`, `components/ui/file-drop.tsx`/`.test.tsx` (novos), `dev/Vitrine.tsx` — prova: `npx vitest run StepModalities ClassWarnings file-drop baseComponentClasses` → verde.
- T8 — arquivos: `EnrollmentWizardPage.tsx`/`.test.tsx`, `StepSummary.tsx`/`.test.tsx`, `FirstChargeTable.tsx`/`.test.tsx`, `useEnrollmentDraft.ts` (novo), `api.ts`, `types.ts`, `pt-BR.json`; `StepBilling.tsx` e `StepBilling.test.tsx` removidos. Nesta sessão: `StepSummary` guarda a última prévia em estado em vez de `useRef` lido na renderização (lint `react-hooks/refs`); a carga do rascunho pela ficha leva o `eslint-disable` com motivo (mesmo padrão de `SessionProvider`); sai o banner de `units` duplicado no Resumo (o assistente já mostra o erro); o rascunho só é gravado para aluno sem modalidade ativa (o servidor recusa com 409, e o aviso "Rascunho não salvo" aparecia no aluno ativo que ganha modalidade nova). Testes novos: retomada no Resumo e em Modalidades pela ficha, retomada pela busca do CPF com "Continuar matrícula" e "Começar de novo", aluno ativo não grava rascunho — prova: `npx vitest run .../EnrollmentWizardPage.test.tsx .../StepSummary.test.tsx` → 31/31 e verde.
- T9 — arquivos: `e2e/matricula.spec.ts` (quatro etapas; CPF sem "Buscar"; turma infantil desabilitada para o adulto; aluno adulto 701 no lugar do menor onde a turma é adulta; testes novos "Matrícula interrompida volta na mesma etapa, com os mesmos dados" e "Foto do aluno novo chega à ficha", com `page.clock.install` e 360 px), `visual/casos.ts` (sai `matricula-vencimento`, um "Continuar" a menos) — prova: `npx vitest run shell.test.ts noInternalAnchors.test.ts routePattern.test.ts visual/casos.test.ts` → 447/447; `npm run e2e -- e2e/matricula.spec.ts` → 5/5. Segue o padrão de rotas e telas: os três testes verdes e o e2e abre a tela dentro da moldura.
- T10 — prova: `npm run test:visual:docker -- --update-snapshots -g "matricula-aluno|matricula-modalidades|matricula-resumo|matricula-concluida|vitrine" --workers=2` → 25/25; depois da correção do rascunho no aluno ativo, de novo só os `matricula-*` → 16/16. `git status frontend/visual/referencias` só com os casos da lista; `vitrine-avisos` não mudou. Imagens conferidas: Resumo sem a etapa Vencimento, com primeira e segunda cobrança; etapa Aluno sem "Buscar"; Modalidades com a turma rotulada com horário e ocupação.

Testes do item: `npm run lint` → 0 erros; `npm run typecheck` → ok; `npx vitest run src/features/students/enrollment-wizard src/components/ui/file-drop.test.tsx src/test/baseComponentClasses.test.ts src/features/organization/LogoCropDialog.test.tsx src/mocks src/components/layout/shell.test.ts src/test/noInternalAnchors.test.ts src/test/routePattern.test.ts visual/casos.test.ts` → 77 arquivos, 946/946; `npm run e2e -- e2e/matricula.spec.ts` → 5/5; ITs do item (RowLevelSecurityIT, SeedDataIT, EnrollmentDraftIT, EnrollmentAgeRangeIT, EnrollmentIT, EnrollmentChangesIT, EnrollmentConclusionIT, StudentEditIT) → todos verdes; contrato → 7/7. A regressão (`mvnw test`, `npm test` inteiros, `build`) é da verificação e não rodou aqui.
Desvios: (1) T4 — a causa do aviso "a foto não foi enviada" do ambiente real não foi reproduzida nem achada; nenhum código do caminho da foto mudou. O critério CA5 está provado no servidor, no MSW e no navegador com MSW; falta conferir no ambiente real (back-end, armazenamento S3 e Vite sem MSW), que esta fase não sobe. (2) CPFs fictícios novos nos testes (`24681357928`, `13579246828`), para não colidir com os do cenário do MSW. (3) Rascunho desligado para aluno com modalidade ativa (decorre do 409 do plano técnico; sem isso o Resumo do aluno ativo mostrava "Rascunho não salvo").
Referências visuais: `frontend/visual/referencias/matricula-aluno-{1440,390}-{claro,escuro}.png`, `matricula-modalidades-*`, `matricula-resumo-*`, `matricula-concluida-*`, `vitrine-*` (peça "Área de anexo" no fim) regeradas; `matricula-vencimento-*` (4) apagadas.
Contagem de arquivos contáveis: 56 (back 13, front 42, seed 1), sem imagens.
Não é do item: nada fora do item na pasta de trabalho. Observação: a etapa Conclusão da Carla (`matricula-concluida`) diz "Ativo desde hoje na turma Judô Infantil" porque mostra a primeira modalidade da matrícula (a de Judô do cenário), não a recém-adicionada; comportamento anterior do `StepDone`, fora das telas que a issue pede mudar.

### Correção da rodada 1

Causa: `produto`.
- Achado 1 (Resumo preso no carregamento com a isenção incompleta) — arquivos: `StepSummary.tsx` (`usePreview`: sem prévia ainda, pede a primeira mesmo com `ready` falso, sem os campos de isenção das unidades; depois disso, isenção incompleta mantém a última prévia, como antes), `StepSummary.test.tsx` (caso novo "CA16: Resumo montado de novo com a isenção ligada e o motivo vazio...": a cobrança aparece, a primeira prévia sai sem `feeExempt`, a chave fica ligada e completar o motivo mostra "Isenta") — prova: o caso falha sem a correção (`npx vitest run .../StepSummary.test.tsx -t CA16` → 1 falha) e passa com ela.
- Achado 2 (`?aluno=` com ficha em 403/erro presa no carregamento) — arquivos: `EnrollmentWizardPage.tsx` (`forbidden` e `error`/`notFound` da ficha conferidos antes do `!loaded`), `EnrollmentWizardPage.test.tsx` (caso novo "aberto pela ficha (?aluno=), a ficha com 403 mostra sem permissão e com erro mostra Tentar de novo") — prova: falha sem a correção (`-t "ficha com 403"` → 1 falha) e passa com ela.
- Sugestões da verificação (região viva do CPF, ordem do `DELETE` em "Começar de novo", revogar `createObjectURL`, D7) não foram feitas: opcionais.
Testes do item: `npm run lint` → 0 erros; `npm run typecheck` → ok; `npx vitest run src/features/students/enrollment-wizard src/components/ui/file-drop.test.tsx src/test/baseComponentClasses.test.ts src/features/organization/LogoCropDialog.test.tsx src/mocks src/components/layout/shell.test.ts src/test/noInternalAnchors.test.ts src/test/routePattern.test.ts visual/casos.test.ts` → 77 arquivos, 948/948; `npm run e2e -- e2e/matricula.spec.ts` → 5/5. Back-end não mudou nesta rodada. Logs em `C:/Users/natha/AppData/Local/Temp/claude/s/323653377712/scratchpad/v659/`.
Referências visuais: nenhuma regerada (o Resumo com a isenção completa e a ficha carregada não mudam de aparência).

### Correção da entrega

Causa: `produto` (CI do PR #839, run 47398305103: testes fora do item que o `Lookup.draftStep` e a faixa etária da RN-MAT-23 quebraram; a regressão local reduzida não roda o `verify` inteiro nem o e2e inteiro).
- `backend` — `StudentRegistrationIT.lookup` esperava 4 campos na busca por CPF; o `Lookup` tem 5 com `draftStep` — arquivo: `StudentRegistrationIT.java` (5 campos e `draftStep` nulo) — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=StudentRegistrationIT -Djacoco.skip=true` → 9/9.
- `e2e` — `pagamento.spec.ts:34` e `estado-no-endereco.spec.ts:137` concluíam a matrícula do menor (702) na turma Jiu-Jitsu Adulto, que agora dá 422; `cobrancas.spec.ts` (`enroll`, fora do `@critical`) fazia o mesmo — arquivos: os três specs passam a usar o aluno adulto (701, "Aluno Adulto Fictício"), como `matricula.spec.ts` e os testes MSW já fazem — prova: `npm run e2e:full -- e2e/pagamento.spec.ts e2e/estado-no-endereco.spec.ts e2e/cobrancas.spec.ts` → 10/10.
- Instáveis no mesmo CI, passaram na repetição e não são do item: `recuperar-senha.spec.ts:4` (tempo do MSW, #683) e `sair-da-conta.spec.ts:72` (axe em `<ul role="status">` do carregamento de `QueryPage.tsx`, arquivo que o item não muda).
Testes do item: `npm run lint` → 0; `npm run typecheck` → 0; provas acima. Logs em `C:/Users/natha/AppData/Local/Temp/claude/s/323653377712/scratchpad/c659/`.
Referências visuais: nenhuma regerada.

## Verificação

### Rodada 1 — CORRIGIR_CODIGO — 04/12/2026, estado 919d915391ba53d97d1565a52666f52fe7250b2a

Base: `dac7a35a` (merge-base com `origin/dev`). 82 arquivos no diff (sem lock).

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `StepStudent.test.tsx` verde (dentro de `npm test` 3300/3300); e2e "conclui a nova matrícula em quatro etapas" confere a ausência de "Buscar" e a consulta sozinha; `changeCpf` só chama `lookup` com `isValidCpf` |
| CA2 | PASSOU | `EnrollmentWizardPage.test.tsx` (retomada pela busca do CPF com "Continuar matrícula" e "Começar de novo") verde; e2e de retomada clica "Continuar matrícula" e abre no Resumo |
| CA3 | PASSOU | `StepStudent.test.tsx` verde; `set` tira o erro do servidor do campo ao mudar |
| CA4 | PASSOU | `LogoCropDialog.test.tsx` e e2e "Foto do aluno novo chega à ficha" (Ampliação visível, sem "Posição horizontal/vertical") |
| CA5 | PASSOU | `StudentEditIT.photoOfNewStudent` (10/10), `enrollment-wizard.msw.test.ts`, e2e "Foto do aluno novo chega à ficha" verdes. A causa do aviso no ambiente real não foi achada (D7, ver sugestões) |
| CA6 | PASSOU | `StepModalities.test.tsx` verde; plano, benefício e graduação condicionados a `chosen` no `ModalityCard` |
| CA7 | PASSOU | e2e confere a turma "Infantil" desabilitada com "fora da faixa etária"; `StepModalities.test.tsx` (rascunho com turma fora da faixa) verde |
| CA8 | PASSOU | `EnrollmentAgeRangeIT` 2/2 (conclusão, prévia, adição, troca, transferência; principal e outro horário; nada gravado; sem faixa e dentro da faixa passam); `EnrollmentConclusionIT` 19/19 |
| CA9 | PASSOU | `StepModalities.test.tsx` verde; `OtherClasses` só com `chosen` e opções `fitting` |
| CA10 | PASSOU | `StepModalities.test.tsx` verde; e2e confere 999 → 99 e desconto limitado a R$ 20,00 |
| CA11 | PASSOU | `StepModalities.test.tsx` (contador) verde |
| CA12 | PASSOU | `StepModalities.test.tsx` e `file-drop.test.tsx` verdes; `FileDrop` só com `requireOriginProof`; erro de "proofNeeded" só com `showProof` |
| CA13 | PASSOU | `ClassWarnings.test.tsx` verde; `EnrollmentConclusionIT` (turma adulta lotada conclui) |
| CA14 | PASSOU | e2e "Etapa 2 de 4" → "Etapa 3 de 4 · Resumo"; `EnrollmentWizardPage.test.tsx` verde |
| CA15 | PASSOU | `StepSummary.test.tsx` verde; e2e "Matrícula com primeira cobrança" mostra a taxa; `FirstChargeTable` sem coluna de meios |
| CA16 | NÃO PASSOU | e2e "Matrícula interrompida volta na mesma etapa" 5/5 e `EnrollmentDraftIT` 3/3 verdes, mas o Resumo retomado (ou reaberto) com isenção ligada e motivo incompleto fica carregando para sempre — achado 1 |
| CA17 | PASSOU | `EnrollmentDraftIT.access` (404 outra organização e fora do alcance, 403 Professor/Aluno/Responsável, 401, 400 etapa e 64 KB) e `roundTrip` (auditoria só na troca de etapa, sem conteúdo); RLS `organization_scope` em `V74`; `RowLevelSecurityIT` 1/1 |
| Padrão de rotas e telas | PASSOU | `shell.test.ts`, `noInternalAnchors.test.ts`, `routePattern.test.ts` verdes em `npm test`; e2e abre a tela na moldura |

Comandos:
- `./backend/mvnw -f backend/pom.xml -q test` → exit 0; surefire 181 testes, 0 falhas (inclui `OpenApiContractTest`, `ContractRoutesTest`).
- `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test='RowLevelSecurityIT,SeedDataIT,EnrollmentDraftIT,EnrollmentAgeRangeIT,EnrollmentIT,EnrollmentChangesIT,EnrollmentConclusionIT,StudentEditIT' -Djacoco.skip=true` → exit 0; 1, 28, 3, 2, 10, 5, 19, 10 testes, 0 falhas.
- `frontend`: `npm run lint` → 0; `npm run typecheck` → 0; `npm run build` → 0; `npm test` → 287 arquivos, 3300/3300.
- `npm run e2e -- e2e/matricula.spec.ts` → 5/5 (os cinco são `@critical`).
- `npm run test:visual:docker -- -g "matricula-aluno|matricula-modalidades|matricula-resumo|matricula-concluida|vitrine" --workers=2` (sem `--update-snapshots`) → 25/25. Por caso: `matricula-aluno` 4/4, `matricula-modalidades` 4/4, `matricula-resumo` 4/4, `matricula-concluida` 4/4, `vitrine` 4/4, `vitrine-avisos` 4/4 (sem mudança na referência), `css /dev/vitrine depois /alunos` 1/1 → passou. Nenhuma imagem nova ou container deixados pelo teste.
- Logs: `C:/Users/natha/AppData/Local/Temp/claude/s/323653377712/scratchpad/v659/`.

Achados:
- obrigatório, código, `frontend/src/features/students/enrollment-wizard/StepSummary.tsx` (`usePreview(studentId, request, ready)` e `if (!preview) return <LoadingState />`) com `EnrollmentWizardPage.tsx` (`ready={valid[2]}`) — esperado: o Resumo sempre mostra os blocos da unidade (com a isenção editável) e a primeira prévia; observado: a prévia só é pedida com `ready` verdadeiro e `last` começa vazio a cada montagem, então, com a isenção ligada e o motivo vazio ou "Outro" sem texto (`reasonValid` falso), o Resumo montado de novo — retomada do rascunho gravado nesse estado (gravação 1 s depois da mudança) ou "Voltar" para Modalidades e "Continuar" — fica em `LoadingState` para sempre, sem a chave da isenção para desfazer e com "Concluir" desabilitado; a matrícula só sai com "Começar de novo". Antes, `StepBilling` mostrava o `UnitBlock` mesmo sem prévia. Evidência: leitura do código (`usePreview` não roda o efeito com `enabled` falso; `UnitBlock` só é renderizado depois de `preview`); nenhum teste cobre a montagem com isenção incompleta. Corrigir: pedir a primeira prévia mesmo com a isenção incompleta (por exemplo, sem a isenção da unidade incompleta) ou renderizar os `UnitBlock` sem prévia (com "Aparece assim que a prévia estiver pronta"), e cobrir com teste em `StepSummary.test.tsx` ou `EnrollmentWizardPage.test.tsx` (montar o Resumo com `feeExempt: true` e motivo vazio).
- obrigatório, código, `frontend/src/features/students/enrollment-wizard/EnrollmentWizardPage.tsx` (`if (preset.status === "loading" || preset.status === "idle" || !loaded) return <LoadingState />;`) — esperado: `?aluno=<id>` cuja ficha responde 403, 404 ou erro mostra `ForbiddenState`/`ErrorState`, como em `dev` (quatro estados, AGENTS.md); observado: `loaded` só vira verdadeiro pelo `resume`, que só roda com `preset.data`; com a ficha em erro o `!loaded` prende a tela no carregamento e as duas linhas seguintes (forbidden, error/notFound) não são mais alcançadas. Evidência: leitura do código (`presetReady = Boolean(presetId && preset.data && !chosen)`); nenhum teste cobre `?aluno=` com erro. Corrigir: conferir `forbidden`/`error`/`notFound` antes do `!loaded` (ou só exigir `loaded` quando `preset.status === "ready"`) e cobrir com teste do assistente aberto por `?aluno=` com 403 e com erro.
- sugestão, código, `frontend/src/features/students/enrollment-wizard/StepStudent.tsx` (`CpfIndicator`) — o `role="status"` nasce junto com o primeiro estado; leitores de tela anunciam melhor quando a região viva já existe vazia. Deixar o `span role="status"` sempre montado e trocar só o conteúdo.
- sugestão, código, `EnrollmentWizardPage.tsx` (`confirm` com `restart`) — o `DELETE` do rascunho e o `PUT` da etapa Modalidades saem quase juntos sem ordem garantida; se o `DELETE` chegar depois, o rascunho novo some (a próxima mudança regrava). Encadear o `go(1)`/gravação depois do `discardDraft`.
- sugestão, código, `StepModalities.tsx` (`OriginBlock`) — `URL.createObjectURL` da prévia do comprovante nunca é revogado; revogar ao trocar, remover e desmontar.
- sugestão, código, D7 — a causa do aviso "a foto não foi enviada" no ambiente real (back-end, S3 e Vite sem MSW) continua desconhecida; o CA5 passa em servidor, MSW e navegador com MSW. Vale o dono reconferir no teste manual da 10.5 e, se repetir, abrir issue com o log do `PUT /students/{id}/photo`.

### Rodada 2 — OK — 04/12/2026, estado 1c49948e6fa07b149a3614cc14124f6ac30c20d1

Base: `dac7a35a` (merge-base com `origin/dev`, que não andou). Diff desde a rodada 1 (`919d9153`): `StepSummary.tsx`/`.test.tsx`, `EnrollmentWizardPage.tsx`/`.test.tsx` e este arquivo; back-end sem mudança.

| Critério | Status | Evidência |
|---|---|---|
| CA1 a CA15 | PASSOU | mantido da rodada 1; os testes deles seguem verdes em `npm test` 3302/3302 e no e2e 5/5 |
| CA16 | PASSOU | achado 1 corrigido: `usePreview` pede a primeira prévia com `enabled = ready \|\| !last`, sem os campos de isenção quando `ready` é falso, e depois mantém a última; teste novo "CA16: Resumo montado de novo com a isenção ligada e o motivo vazio..." (`StepSummary.test.tsx`) confere a cobrança na tela, a primeira prévia sem `feeExempt`, a chave ligada e "Isenta" depois de completar o motivo; e2e de retomada verde; `EnrollmentDraftIT` 3/3 |
| CA17 | PASSOU | mantido da rodada 1; `EnrollmentDraftIT` 3/3 e `RowLevelSecurityIT` 1/1 de novo |
| Padrão de rotas e telas | PASSOU | `shell.test.ts`, `noInternalAnchors.test.ts`, `routePattern.test.ts` verdes em `npm test`; e2e abre a tela na moldura |
| Quatro estados com `?aluno=` (achado 2) | PASSOU | `forbidden` e `error`/`notFound` da ficha conferidos antes do `!loaded`; teste novo "item 659: aberto pela ficha (?aluno=), a ficha com 403 mostra sem permissão e com erro mostra Tentar de novo" verde |

Comandos:
- `./backend/mvnw -f backend/pom.xml -q test` → exit 0; surefire 181 testes, 0 falhas.
- `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test='RowLevelSecurityIT,SeedDataIT,EnrollmentDraftIT,EnrollmentAgeRangeIT,EnrollmentIT,EnrollmentChangesIT,EnrollmentConclusionIT,StudentEditIT' -Djacoco.skip=true` → exit 0; 1, 28, 3, 2, 10, 5, 19, 10 testes (78), 0 falhas.
- `frontend`: `npm run lint` → 0; `npm run typecheck` → 0; `npm run build` → 0; `npm test` → 287 arquivos, 3302/3302.
- `npm run e2e -- e2e/matricula.spec.ts` → 5/5.
- `npm run test:visual:docker -- -g "matricula-aluno|matricula-modalidades|matricula-resumo|matricula-concluida|vitrine" --workers=2` (sem `--update-snapshots`) → 25/25: `matricula-aluno` 4/4, `matricula-modalidades` 4/4, `matricula-resumo` 4/4, `matricula-concluida` 4/4, `vitrine` 4/4, `vitrine-avisos` 4/4, `css /dev/vitrine depois /alunos` 1/1 → passou. Nenhuma imagem nem container novos deixados pelo teste; nenhuma referência mudou nesta rodada.
- Logs: `C:/Users/natha/AppData/Local/Temp/claude/s/323653377712/scratchpad/v659r2/`.

Achados:
- Os dois achados obrigatórios da rodada 1 estão corrigidos (acima).
- sugestão, código, `StepSummary.tsx` (`usePreview`, `retry`) — com uma prévia já na tela e a isenção incompleta (`enabled` falso), "Tentar de novo" depois de um erro põe `loading` sem pedir nada até a isenção ficar válida; caso raro (erro de rede seguido de motivo apagado), não prende a tela de vez.
- As sugestões da rodada 1 (região viva do CPF, ordem do `DELETE` em "Começar de novo", revogar `createObjectURL`, D7 da foto no ambiente real) continuam valendo como sugestões.

### Rodada 3 — OK — 04/12/2026, estado 31523c27d0c2911ac9caf92e674306aacdfd81e7

Base: `dac7a35a` (merge-base com `origin/dev`, que não andou). Diff desde a rodada 2 (`1c49948e`): só testes fora do item que o CI do PR #839 pegou (`StudentRegistrationIT.java`, `e2e/cobrancas.spec.ts`, `e2e/estado-no-endereco.spec.ts`, `e2e/pagamento.spec.ts`), `specs/backlog.md` (659 "feito", da entrega) e este arquivo; nenhum código de produção mudou. Conferido contra o log do run 47398305103: as únicas falhas não instáveis eram `StudentRegistrationIT.lookup` (1 de 1027 no `verify`) e, no `e2e`, `estado-no-endereco.spec.ts:137` e `pagamento.spec.ts:34`; os dois "flaky" (`recuperar-senha.spec.ts:4`, `sair-da-conta.spec.ts:72`) passaram na repetição do CI e tocam arquivos que o item não muda. `alunos.spec.ts` e `comprovantes.spec.ts` já concluíam a matrícula do aluno adulto (701); nenhum outro spec conclui a do menor (702).

| Critério | Status | Evidência |
|---|---|---|
| CA1 a CA17 | PASSOU | mantido da rodada 2 (código de produção sem mudança); os testes deles seguem verdes: `npm test` 3302/3302, e2e `matricula.spec.ts` 5/5, ITs do item verdes |
| Padrão de rotas e telas | PASSOU | mantido; `shell.test.ts`, `noInternalAnchors.test.ts`, `routePattern.test.ts` verdes em `npm test`; e2e abre a tela na moldura |
| Achados do CI (`--ci 1`) | PASSOU | `StudentRegistrationIT` 9/9 (5 campos e `draftStep` nulo); `pagamento.spec.ts`, `estado-no-endereco.spec.ts` e `cobrancas.spec.ts` 10/10 com o aluno adulto |

Comandos:
- `./backend/mvnw -f backend/pom.xml -q test` → exit 0; surefire 181 testes, 0 falhas.
- `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test='RowLevelSecurityIT,SeedDataIT,EnrollmentDraftIT,EnrollmentAgeRangeIT,EnrollmentIT,EnrollmentChangesIT,EnrollmentConclusionIT,StudentEditIT,StudentRegistrationIT' -Djacoco.skip=true` → exit 0; 1, 28, 3, 2, 10, 5, 19, 10, 9 testes (87), 0 falhas.
- `frontend`: `npm run lint` → 0; `npm run typecheck` → 0; `npm run build` → 0; `npm test` → 287 arquivos, 3302/3302.
- `npm run e2e -- e2e/matricula.spec.ts` → 5/5; `npm run e2e:full -- e2e/pagamento.spec.ts e2e/estado-no-endereco.spec.ts e2e/cobrancas.spec.ts` → 10/10.
- `npm run test:visual:docker -- -g "matricula-aluno|matricula-modalidades|matricula-resumo|matricula-concluida|vitrine" --workers=2` (sem `--update-snapshots`) → 25/25 (`matricula-aluno`, `matricula-modalidades`, `matricula-resumo`, `matricula-concluida`, `vitrine`, `vitrine-avisos` 4/4 cada; `css /dev/vitrine depois /alunos` 1/1) → passou. Nenhum container deixado; nenhuma referência mudou.
- Logs: `C:/Users/natha/AppData/Local/Temp/claude/s/323653377712/scratchpad/v659r3/`.

Achados:
- Nenhum obrigatório.
- sugestão, código, `e2e/estado-no-endereco.spec.ts`, `pagamento.spec.ts`, `cobrancas.spec.ts` — o corpo do `conclude` ainda manda `dueDay: 5`, campo da etapa Vencimento que saiu (RN-MAT-22); o MSW o ignora e o teste passa, mas tirá-lo deixaria o cenário igual ao contrato atual.
- As sugestões das rodadas 1 e 2 continuam valendo.
- CI pegou o que o local não pegou (já registrado em "Correção da entrega"): `verify` (`StudentRegistrationIT`) e `e2e` (specs fora da tela do item); conta para a regra de reforço da verificação.

## Entrega

Muda: a "Nova matrícula" (`/alunos/nova-matricula`) confere o CPF sozinha; a foto do aluno recém-cadastrado é gravada e aparece na ficha; a matrícula interrompida volta na mesma etapa, com o rascunho guardado no servidor (migração V74, `EnrollmentDrafts`, `Lookup.draftStep`); a faixa etária da turma é recusada na tela e na API; "Outros horários" não trava mais o avanço; a graduação de origem ganha área de anexo; a etapa Vencimento sai, e taxa e isenção vão para o Resumo, que mostra a primeira cobrança e a data da segunda.

Verificado: rodada 3 `OK` (estado `31523c27`). Back-end: `mvnw test` 181/0 e os ITs do item 87/0 (incluindo `StudentRegistrationIT` 9/9). Front: `lint`, `typecheck` e `build` verdes, `npm test` 3302/3302, e2e `matricula.spec.ts` 5/5 e `pagamento`, `estado-no-endereco` e `cobrancas` 10/10 com `e2e:full`, visual dos casos do item 25/25 sem `--update-snapshots` (nenhuma referência regerada). Base `dev` sem avanço (`dac7a35a`), então a regressão não foi rodada de novo na entrega.

Correção da entrega (CI do PR #839, run 47398305103): a asserção de `StudentRegistrationIT.lookup` passou a 5 campos (`draftStep` nulo) e as três specs (`pagamento`, `estado-no-endereco`, `cobrancas`) passaram a concluir a matrícula do aluno adulto (701), porque a faixa etária da turma recusa o menor na turma adulta. Nenhum código de produção mudou nesta correção.

Decisões e limitações: fora do escopo, como na especificação, D3 (rascunho do Aluno antes do cadastro), D5, D6, a etapa Conclusão e a `PixProofDialog`. Sugestões que não bloqueiam: região viva do CPF sempre montada, ordem do `DELETE` em "Começar de novo", revogar `createObjectURL` da foto, "Tentar de novo" com isenção incompleta (caso raro, não prende a tela), a foto conferida só no ambiente real, e o `dueDay: 5` que sobrou no corpo do `conclude` dos três specs (o MSW ignora).

CI do PR #839 (run 47398305103, sobre `1c1929ac`, `--ci 1`): falhou em `backend` (`StudentRegistrationIT.lookup`, 4 campos contra 5) e `e2e` (`estado-no-endereco.spec.ts:137`, `conclude` com 422 para o aluno menor na turma adulta). Causa do item, não de infraestrutura; corrigida nesta entrega, como descrito acima. Regressão de linha de base: não há.
