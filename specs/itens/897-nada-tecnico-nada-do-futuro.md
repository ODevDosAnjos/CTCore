# 897 — Nada técnico e nada do futuro na tela: histórico claro e varredura de textos

Origem: issue #897 (Sprint 11.5 · Moldura e modelos, item P10; módulo: base), regras R9 e R10 de `docs/design/README.md` ("Regras gerais de tela"), RNF-57, decisões 59, 64 e 71 de `docs/auditoria/decisoes-canvas.md`. Branch: `item/897-nada-tecnico-na-tela`.

Tempos: especificar 10 · construir 31 (1 correção) · verificar 21 (regressão 17) (2 rodadas) · entregar 2

## 1. Objetivo

Tirar da tela o que é interno ou ainda não existe na 1.0. (a) A aba Histórico da ficha do aluno mostra só eventos com texto claro em pt-BR, nunca o código (`student.enrolled`), e não mostra eventos internos (rascunho de matrícula salvo ou descartado), que seguem na auditoria. (b) A varredura tira dos textos versões, limites internos e funções de fora da 1.0 (diretório, aulas experimentais com limite, débito automático, links públicos, nome curto, "Pix, cartão e boleto" na conclusão da matrícula). (c) Dois testes impedem a volta.

Fora do escopo: as mudanças maiores de tela das outras issues: Termos e "versão" (#920), Divulgação e Nome curto das telas de Unidade e Configurações (#921), custo do Administrador, "Vagas ativas" (#902), WhatsApp (#898). Os textos que essas issues vão tirar entram como exceções do teste, com o número da issue; a lista só diminui.

## 2. Requisitos

- R1 (R9): todo evento do histórico do aluno mostrado na tela tem texto em pt-BR; ação sem texto mostra uma frase genérica, nunca o código. (D1)
- R2 (R9): a lista do histórico não traz eventos internos (`student.enrollment_draft_saved`, `student.enrollment_draft_discarded`); total e paginação também os desconsideram; continuam na auditoria. (D2)
- R3 (R9): nenhuma ação de auditoria do aluno gravada pelo servidor fica sem texto no histórico e fora da lista de internos (teste de guarda).
- R4 (R9): sem versão, código nem limite interno na tela: some a linha "Uma matrícula na organização · até 10 modalidades ativas" da aba Matrícula da ficha.
- R5 (R10): sem função fora da 1.0 no cadastro do professor e na conclusão da matrícula: "Apresentação" sem "(Aparece no Diretório)", a ficha do professor sem "Aparece/Não aparece no Diretório" e a conclusão da matrícula sem "Pix, cartão e boleto". (D3)
- R6 (R10): teste varre os textos pt-BR e reprova citação de função fora da 1.0, com lista de termos e exceções justificadas (chave, motivo, issue que remove).
- R7: jornada e2e do histórico da ficha: sem código cru nem evento interno.
- R8: referências visuais das telas mexidas regeradas e listadas no PR.

## 3. Critérios de aceite

- CA1 (R1): dado o histórico com `student.enrolled` e `student.modality_added`, quando abre a aba Histórico, então aparecem "Matrícula realizada" e "Modalidade adicionada", sem "student." na tela.
- CA2 (R1): dada uma ação sem texto (ex.: `foo.bar`), então a linha mostra "Alteração registrada" e nunca o código.
- CA3 (R2): dado o aluno com rascunho salvo e descartado e um evento real na auditoria, quando chama `GET /students/{id}/history`, então só o real vem, e `total` conta só ele.
- CA4 (R2): dada outra organização, então o isolamento segue (404) e o corte de internos vale para as duas funções de leitura (gestão; o Professor continua 403).
- CA5 (R3): dado qualquer literal `"student.<ação>"` gravado em `backend/src/main/java`, então o teste exige texto em `students.record.history.actions` ou a ação na lista de internos (que tem de bater com a do servidor); ação nova sem texto reprova.
- CA6 (R4): dada a aba Matrícula, então a linha de limite não aparece.
- CA7 (R5): dado o formulário e a ficha do professor, então não há "Diretório"; dada a conclusão da matrícula com cobrança aberta, então o texto fala só de "no portal".
- CA8 (R6): dado `pt-BR.json`, então o teste reprova texto com os termos da lista (diretório, nome curto, link/links público(s), débito automático, limite de aulas experimentais, "Pix, cartão e boleto", "até N modalidades", "Vagas ativas", "versão N"), exceto as chaves da lista de exceções; exceção cuja chave não existe ou já cumpre reprova (a lista só diminui); caso negativo prova que o teste pega.
- CA9 (R7): jornada e2e: gestor abre a ficha do aluno, aba Histórico, vê textos em português e nenhum "student." nem "rascunho".
- CA10 (R8): os casos visuais de `ficha-aluno-historico`, do professor e da conclusão da matrícula passam sem `--update-snapshots` depois de regerados.

## 4. Plano técnico

- Dados: não muda (sem migração).
- API: `GET /students/{id}/history` passa a omitir as duas ações internas (contagem e itens); mesma permissão, mesmo 404 e 403. `docs/openapi.yaml`: descrição da rota e do `StudentHistoryEntry.action` dizem que eventos internos não vêm.
- Interface: `RecordHistory` cai no texto genérico quando a ação não tem chave; textos novos; quatro estados e a ficha inalterados.
- Segurança: só deixa de listar; nada novo vazar.
- Arquivos (vistos no repositório):
  - `backend/src/main/java/br/com/ctcore/student/StudentRecords.java`: constante `INTERNAL_ACTIONS` e `and a.action not in (:internal)` na contagem e na lista de `history`.
  - `backend/src/test/java/br/com/ctcore/student/StudentRecordIT.java`: no teste `history`, ou um novo, gravar `student.enrollment_draft_saved` e `_discarded` com o helper `audit(...)` e conferir lista e total.
  - `frontend/src/features/students/RecordHistory.tsx`: `label()` troca `action` por `t("students.record.history.unknown")`.
  - `frontend/src/features/students/RecordHistory.test.tsx`: o teste da Área usa `charge.reminder_sent` esperando o código; passa a esperar o texto genérico.
  - `frontend/src/i18n/pt-BR.json`: `students.record.history.actions.*` para `student_enrolled`, `student_enrollment_reopened`, `student_modality_added`, `student_modality_ended`, `student_modality_transferred`, `student_class_changed`, `student_plan_changed`, `student_email_problem_marked`, `student_email_problem_cleared`, `student_majority_notice`, `student_origin_graduation_registered`, `student_origin_proof_uploaded`, mais `unknown`; tirar `students.record.enrollment.limitLine`, a parte do diretório de `teachers.form.bio`, `teachers.panel.listed`, `notListed` e `inDirectory` (se sem uso) e "com Pix, cartão e boleto" de `enrollmentWizard…portalText` (`StepDone.tsx` linha 91 usa a chave). Texto sem nome da modalidade, porque o histórico não traz o dado (D1).
  - `frontend/src/features/students/RecordEnrollment.tsx` (linha 104, `<p>` do limite) e `frontend/src/features/teachers/TeacherPanel.tsx` (linha 113, linha do diretório): remover; ajustar os testes que citam.
  - `frontend/src/mocks/handlers.ts` (histórico do aluno, linha ~5795): o histórico base ganha `student.enrolled` e `student.modality_added`, para a jornada ter eventos reais; teste `studentRecord.msw.test.ts` se contar.
  - `frontend/src/test/historicoAcoes.test.ts` (a criar): varre `backend/src/main/java/**` por `"student\.[a-z_]+"` e confere com o `pt-BR.json` e com a lista de internos (que ele lê em `StudentRecords.java`); caso negativo.
  - `frontend/src/i18n/funcoesFora1.test.ts` (a criar) e `frontend/src/i18n/funcoesFora1Excecoes.ts` (a criar): lista de termos, exceções por chave (`unitSettings.*`, `texts.history.*`, `administrators.total` etc., com o número da issue), no formato de `textosExcecoes.ts`; reusa `flatten` de `textRules.ts`.
  - `frontend/e2e/ficha.spec.ts`: jornada do histórico (usa o helper `abrir` do arquivo).
  - `frontend/visual/casos.ts` e `frontend/visual/referencias`: regerar só `ficha-aluno-historico`, o caso do professor e o da conclusão da matrícula, mais os que o `-g` da verificação apontar.
- Reuso: `flatten` de `textRules.ts`, helper `audit(...)` do `StudentRecordIT`, `reasonLabel`, `design-readme.test.ts` como modelo de teste que lê arquivos.
- Riscos: (1) testes e referências que citam o texto antigo; (2) o teste de guarda lê o Java de `backend/`; em PR só de back-end, o job do front não roda (`changed-areas.sh`) e uma ação nova sem texto só reprova no PR seguinte do front, aceito e registrado; (3) varredura achar mais textos do que o previsto: só entram aqui os das telas de professor, ficha do aluno e matrícula, o resto vira exceção citando a issue dona (se nenhuma issue for dona, corrige-se aqui).

**Telas que este item pode mudar:** ficha do aluno (aba Histórico e aba Matrícula), formulário e ficha do professor, conclusão da matrícula (wizard). Qualquer outra tela que diverja é defeito do item.

## 5. Tarefas

- [x] T1: back-end omite as duas ações internas no histórico (lista e total) e IT — cobre CA3, CA4 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=StudentRecordIT -Djacoco.skip=true`
- [x] T2: `openapi.yaml` (descrição) — não cobre critério: contrato diz o que a rota omite — prova: `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest'`
- [x] T3: textos do histórico e frase genérica em `RecordHistory`; MSW com eventos reais; ajustar `RecordHistory.test.tsx` — cobre CA1, CA2 — prova: `cd frontend && npx vitest run src/features/students/RecordHistory src/mocks/studentRecord`
- [x] T4: teste de guarda `historicoAcoes.test.ts` — cobre CA5 — prova: `cd frontend && npx vitest run src/test/historicoAcoes.test.ts`
- [x] T5: tirar o limite da aba Matrícula, o diretório do professor e "Pix, cartão e boleto" da conclusão; ajustar testes — cobre CA6, CA7 — prova: `cd frontend && npx vitest related src/features/students/RecordEnrollment.tsx src/features/teachers/TeacherPanel.tsx src/features/teachers/TeacherForm.tsx src/features/students/enrollment-wizard/StepDone.tsx --run`
- [x] T6: teste de varredura `funcoesFora1.test.ts` com lista de termos e exceções justificadas (rodar, listar os achados, tirar os que são desta issue, exceção com issue dona para o resto) — cobre CA8 — prova: `cd frontend && npx vitest run src/i18n`
- [x] T7: jornada e2e do histórico da ficha — cobre CA9 — prova: `cd frontend && npm run e2e -- e2e/ficha.spec.ts`
- [x] T8: regerar as referências das telas mexidas e listá-las — cobre CA10 — prova: `cd frontend && npm run test:visual:docker -- --update-snapshots -g "ficha-aluno-historico|<casos do professor e da matrícula>" --workers=2`
- [x] T9: `lint`, `typecheck` e testes ligados aos arquivos alterados, incluindo `telasCanvas`, `tokens` e `textos` — não cobre critério: regra do projeto — prova: `cd frontend && npm run lint && npm run typecheck`

## 6. Decisões

- D1 (muda o comportamento): o texto do evento não leva o nome da modalidade ("Matrícula realizada", não "Matriculado em Judô"). Motivo: o histórico só devolve ação, ator e motivo; acrescentar a modalidade pede ler o `after` da auditoria, que a RF-ALU-03 deixa de fora ("sem valores antes e depois"). Alternativa: devolver o nome da modalidade em cada evento; descartada por ampliar contrato e por expor valor.
- D2 (muda o comportamento): o servidor omite os eventos internos, em vez de o front esconder. Motivo: total e paginação ficam certos, e a regra vale para qualquer cliente. Alternativa: filtrar no front; descartada por deixar páginas vazias.
- D3: "Apresentação" do professor continua como campo (o dado existe), só sem a menção ao diretório; a decisão de tirar o campo é da #632/#169. Alternativa: remover o campo; descartada por perder dado e mexer em contrato.
- D4: texto genérico para ação sem chave é "Alteração registrada". Motivo: nunca mostrar código (R9).
- D5: textos fora da 1.0 que outras issues já tiram (#920, #921, #902, #898) entram como exceção do teste, citando a issue; sem issue dona, este item corrige. Alternativa: tirar tudo aqui; descartada por conflitar com as telas dessas issues.
- Suposição: nenhuma outra tela do sistema lista ações de auditoria por código (a busca achou só `RecordHistory`); se achar outra na construção, entra no mesmo modelo e na lista de telas.

## Construção

- T1 — `StudentRecords.java` (constante `INTERNAL_ACTIONS`, `not in (:internal)` na contagem e na lista), `StudentRecordIT.java` (rascunho salvo e descartado no teste `history`) — prova: `mvnw verify -Dit.test=StudentRecordIT -Djacoco.skip=true` → 7 testes, 0 falhas
- T2 — `docs/openapi.yaml` (descrição da rota e de `StudentHistoryEntry.action`; descrição da rota entre aspas por causa do `:`) — prova: `mvnw test -Dtest='OpenApiContractTest,ContractRoutesTest'` → 7 testes, 0 falhas
- T3 — `RecordHistory.tsx`, `pt-BR.json` (12 textos + `unknown`), `handlers.ts` (histórico base com `student.enrolled` e `student.modality_added`), `studentRecord.msw.test.ts`, `RecordHistory.test.tsx`, `StudentRecordPanel.test.tsx` — prova: `vitest run src/features/students/RecordHistory src/mocks/studentRecord src/features/students/StudentRecordPanel src/i18n` → 59 passaram
- T4 — `src/test/historicoAcoes.test.ts` (lê o Java, confere texto ou interna, internas = as do servidor, caso negativo) — prova: `vitest run src/test/historicoAcoes.test.ts` → 3 passaram
- T5 — `RecordEnrollment.tsx` (+ teste), `TeacherPanel.tsx` (linha e selo do diretório; + teste), `TeacherForm.tsx` (sai o interruptor "Aceita aparecer no diretório" e a declaração; o valor já gravado segue no envio), `TeacherNewPage.test.tsx`, `StepDone.test.tsx`, `StepStudent.tsx` e `StudentEditPage.tsx` (origem "Diretório" sai da lista), `pt-BR.json` (limitLine, bio, listed, notListed, inDirectory, directoryConsent, directoryHelp, declared, declaredRequired, referrals.DIRECTORY, portalText, `organization.social.hint`) — prova: `vitest related` dos 4 arquivos do plano → 81 arquivos, 1500 testes; mais `vitest related` de TeacherForm, StudentEditPage, StepStudent e SocialLinksCard → 79 arquivos, 1484 testes
- T6 — `src/i18n/funcoesFora1.test.ts` e `funcoesFora1Excecoes.ts` (22 chaves, todas com a issue dona: #902, #920, #921) — prova: `vitest run src/i18n` → 11 passaram. A varredura achou 27 textos; os de professor, origem do aluno e `organization.social.hint` foram corrigidos aqui (sem issue dona)
- T7 — `e2e/ficha.spec.ts` (jornada do Histórico) — prova: `npm run e2e:full -- e2e/ficha.spec.ts` → 3 passaram (o `npm run e2e` só roda `@critical`; o teste novo não leva a etiqueta, como os outros do arquivo)
- T8 — `npm run test:visual:docker -- --update-snapshots -g "(...)" --workers=2` → 56 passaram; sem `--update-snapshots` de novo → 56 passaram
- T9 — `npm run lint` e `npm run typecheck` → sem erros; `vitest run src/test src/components/tokens` (inclui `telasCanvas`, `tokens`) → 115 passaram; `src/i18n` (inclui `textos`) → passaram

Testes do item: todos os comandos acima passaram. Regressão não rodou (é da verificação).
Desvios:
- Texto genérico e os novos textos seguem a escrita do projeto (cada palavra com maiúscula): "Alteração Registrada", "Matrícula Realizada", não "Alteração registrada" como na especificação.
- Além do plano, saíram: o interruptor e a declaração de diretório do formulário do professor (CA7 pede "sem Diretório" no formulário), a origem "Diretório" da lista "como conheceu" do aluno e "diretório" de `organization.social.hint`; nenhuma issue é dona desses textos (D5).
- `TeacherForm` mantém `directoryConsent` e `consentDeclaredByManagement` no envio com o valor já gravado (falso no cadastro novo), para não mudar o contrato.
Referências visuais (46 imagens, 1440 e 390, claro e escuro): `aluno-encerrar-modalidade`, `aluno-transferir-modalidade`, `aluno-trocar-plano`, `aluno-trocar-turma` (fundo: aba Matrícula sem a linha de limite), `ficha-aluno-matricula`, `ficha-aluno-historico`, `formulario-professor-endereco`, `professor-novo`, `professor-editar`, `professor-modalidade-recusa`, `professor-painel`, `professor-inativar`, `professor-remover-acesso`, `matricula-concluida`. `professor-painel-turmas` e `professor-painel-gestao-ligar` foram conferidos e não mudaram.
Visual do CI: a anotar na entrega.
Não é do item: nada.

### Correção da entrega
- CI (visual 1/2 e 2/2) reprovou 20 imagens de 4 casos; causa: `produto` (o item muda o texto dessas telas e a referência não foi regerada; o `-g` anterior não pegou esses casos): `configuracoes-organizacao` (dica de links sociais sem "diretório"), `configuracoes-transferir-coordenacao` (fundo é a mesma tela), `professor-painel-turmas` e `professor-painel-gestao-ligar` (painel do professor sem a linha do diretório). São telas previstas pelo item (texto tirado em T5); diferença de 200 a 1800 pixels, só no trecho do texto.
- Referências regeradas (14 imagens): `configuracoes-organizacao` (1440 e 390, claro e escuro), `configuracoes-transferir-coordenacao` (1440 claro e escuro), `professor-painel-turmas` e `professor-painel-gestao-ligar` (1440 e 390, claro e escuro) — prova: `npm run test:visual:docker -- --update-snapshots -g "<4 casos>" --workers=2` → 20 passaram; sem `--update-snapshots` → 20 passaram

## Verificação

### Rodada 1 — OK — 2026-12-13, estado f50a951f40e2d84ae5bdfe08448200c41c5b61d7

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | RecordHistory.test, StudentRecordPanel.test e e2e do Histórico ("Matrícula Realizada", "Modalidade Adicionada", sem "student.") |
| CA2 | PASSOU | RecordHistory.test: `charge.reminder_sent` e `student.nova_acao` mostram "Alteração Registrada" (Title Case, desvio aceito do projeto) |
| CA3 | PASSOU | StudentRecordIT 7 testes, 0 falhas (rascunho salvo/descartado fora da lista e do total) |
| CA4 | PASSOU | StudentRecordIT (404 outra org, Professor 403) mantido; corte feito na mesma consulta de lista e total |
| CA5 | PASSOU | historicoAcoes.test (3 testes) dentro de `npm test` |
| CA6 | PASSOU | RecordEnrollment.test: queryByText(/até 10 modalidades/) nulo |
| CA7 | PASSOU | TeacherPanel.test, TeacherNewPage.test, StepDone.test |
| CA8 | PASSOU | funcoesFora1.test (3 testes, 22 exceções com issue dona, caso negativo) |
| CA9 | PASSOU | `npm run e2e:full -- e2e/ficha.spec.ts` → 3 passaram |
| CA10 | PASSOU | visual docker sem --update-snapshots, 14 telas do item (+ painel-turmas e gestao-ligar) → 56 passaram |

Comandos: `npm run lint` e `typecheck` sem erros; `npm run build` ok; `npm test` 329 arquivos, 3819 testes passaram; `mvnw test` 207 passaram; `mvnw verify -Dit.test=StudentRecordIT -Djacoco.skip=true` 7 passaram; `e2e:full -- e2e/ficha.spec.ts` 3 passaram; `test:visual:docker -- -g "<telas do item>" --workers=2` 56 passaram. Contrato (OpenApiContractTest, ContractRoutesTest) coberto pelo `mvnw test` (207 passaram). Visual da suíte inteira e verify completo: no CI do PR.
Instáveis: nenhum.
Achados:
- sugestão, código, `frontend/src/features/teachers/TeacherForm.tsx` — o consentimento de diretório já gravado segue no envio sem campo na tela; aceito e registrado em Desvios, a #632/#169 decide o fim do campo.

### Rodada 2 — OK — 2026-12-13, estado 04def99fdd6aa470b7fd909f5d938f2baff1a5b3

Mudança desde a rodada 1 (estado f50a951f): só 14 imagens de referência e o arquivo do item; nenhum código ou teste. Achado obrigatório da rodada 1: nenhum (só a sugestão do TeacherForm, mantida).

| Critério | Status | Evidência |
|---|---|---|
| CA1 a CA9 | PASSOU | mantido da rodada 1 (código idêntico) |
| CA10 | PASSOU | visual docker sem --update-snapshots: `configuracoes-organizacao`, `configuracoes-transferir-coordenacao`, `professor-*`, `ficha-aluno-*`, `aluno-*`, `matricula-concluida`, `formulario-professor` → 132 passaram |

Comandos: `npm run test:visual:docker -- -g "configuracoes-organizacao|configuracoes-transferir-coordenacao|professor-|ficha-aluno|aluno-|matricula-concluida|formulario-professor" --workers=2` → 132 passaram. Lint, typecheck, build, `npm test`, `mvnw test`, StudentRecordIT e e2e da ficha: mantidos da rodada 1 (diff sem código). Suíte visual inteira: no CI do PR.
Instáveis: nenhum.
Achados: nenhum novo.

## Entrega

- O histórico da ficha do aluno não mostra mais ações internas (rascunho salvo e descartado). Essas ações saem na mesma consulta da lista e do total, no servidor, para qualquer cliente (D2).
- Os eventos ganham texto em português ("Matrícula Realizada", "Modalidade Adicionada"); código de ação nunca aparece na tela, e ação sem texto cai em "Alteração Registrada" (D1, D4).
- Sai o limite de modalidades da aba Matrícula, o diretório do professor (linha, selo, interruptor e declaração do formulário) e "Pix, cartão e boleto" da conclusão da matrícula. A origem "Diretório" sai da lista "como conheceu" do aluno.
- Guarda: `historicoAcoes.test.ts` confere que o texto de cada ação do servidor existe em português e que as internas são as mesmas nos dois lados. Varredura `funcoesFora1.test.ts` lista textos fora do item com issue dona (#902, #920, #921) como exceção.
- Verificação: rodada 1 OK (estado f50a951f40e2d84ae5bdfe08448200c41c5b61d7). Lint, typecheck, build, `npm test` (3819), `mvnw test` (207), StudentRecordIT (7), e2e da ficha (3) e visual das telas do item (56) passaram localmente.
- Desvios aceitos: títulos com maiúscula por palavra (padrão do projeto); consentimento de diretório já gravado segue no envio do professor sem campo na tela (fim do campo: #632/#169).
- Limitação: a suíte visual inteira e o `mvnw verify` completo rodam só no CI do PR.
