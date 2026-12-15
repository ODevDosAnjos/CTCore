# 108 — RF-GRA-04 · Linha do tempo de graduações na ficha

Origem: issue #108, `docs/especificacao/04-modalidades-e-graduacao.md` (RF-GRA-04, RN-GRA-12, e as regras do registro: RN-GRA-03, 04, 05, 09, 10, 11) e canvas `AlunoGraduacoes.dc.html` (histórico). Branch: `item/108-linha-do-tempo-graduacoes`.
Tempos: especificar 12 · construir 38 (1 correção) · verificar 58 (regressão 46, 2 rodadas) · entregar 3

## 1. Objetivo

Na ficha do aluno, a aba Graduações passa a mostrar a linha do tempo de cada modalidade com graduação, da mais recente para a mais antiga, com os selos "de origem", "com comprovante" (ou "sem comprovante") e "Correção"; o registro errado aparece riscado como "Corrigido". A gestão corrige um registro errado por uma nova graduação marcada "Correção", com motivo; nada é excluído, e o registro corrigido sai da faixa atual, das listas e do portal do aluno (RN-GRA-12).

Fora do escopo: anexar ou baixar comprovante, exportar e importar, editar ou excluir graduação, mudar o aluno do registro, aviso ao aluno na correção, modalidade "bloqueada" (ainda não existe).

## 2. Requisitos

- R1: a aba Graduações da ficha lista, por modalidade com graduação ligada em que o aluno tem registro (matrícula ativa ou encerrada), a linha do tempo da mais recente para a mais antiga (RF-GRA-04, RN-GRA-04). (D1, D2)
- R2: cada linha mostra a graduação (faixa com grau), a data, quem graduou (professor), quem registrou e a observação quando houver, e os selos: "de origem" (RN-GRA-09), "com comprovante" ou "sem comprovante" (só no registro de origem), "Correção" e, no registro errado, "Corrigido" com o texto riscado. A linha de correção mostra o motivo. (D3)
- R3: a gestão (Coordenador em qualquer unidade; Administrador em modalidade de unidade dele) corrige um registro que ainda não foi corrigido, informando a nova faixa e grau, a data e o motivo da lista do RNF-47; o servidor grava um novo registro com `corrects_id` e marca o errado como corrigido, na mesma transação (RN-GRA-12). (D4, D5)
- R4: o registro errado nunca é excluído nem alterado além da marca "corrigido"; um registro corrigido não se corrige de novo, mas a correção, sendo um registro novo, pode ser corrigida (D4).
- R5: o registro corrigido sai de tudo o que decide a faixa atual: "graduação atual" do registro e do lote, Operação › Graduações (linha e "anterior" da seguinte), portal do aluno (Início e Informações), Início e turmas do Professor (RN-GRA-12, RN-GRA-04). (D6)
- R6: a correção não avisa o aluno (sem selo "Nova" e sem e-mail), não muda matrícula, mensalidade nem cobrança (RN-GRA-08, RN-GRA-10). (D7)
- R7: a correção segue as regras do registro: modalidade com graduação ligada e matrícula ativa na modalidade (RN-GRA-11); nível da própria modalidade e grau de 0 ao máximo; data não futura no fuso da unidade (RN-GRA-05, sem limite inferior, D5); e precisa mudar o nível, o grau ou a data. (D5)
- R8: ver a linha do tempo: Coordenador e Administrador (com o alcance da ficha) e Professor que vê a ficha do aluno (STUDENT_RECORD, aluno de turma dele), com `GRADUATION` diferente de NONE; Aluno e Responsável recebem 403 nesta rota (o portal tem a sua). Corrigir: só quem tem `GRADUATION` FULL (RN-GRA-03). (D8)
- R9: toda correção grava auditoria `student.graduation_corrected` (no aluno, com antes, depois e motivo, sem dado sensível) e aparece no histórico da ficha (RF-ALU-03).
- R10: a aba tem os quatro estados (carregando, sem graduações, erro com tentar de novo, sem permissão), funciona a partir de 360 px e passa no axe nos dois temas; o botão "Corrigir" só aparece para quem pode (RNF-57); textos no pt-BR (padrão de rotas e telas: a aba continua em `?aba=graduacoes` na ficha).

## 3. Critérios de aceite

- CA1 (R1, R2): dado um aluno com origem e duas graduações em Jiu-Jitsu e uma em Judô (graduação ligada), quando a gestão abre `GET /api/v1/students/{id}/graduations`, então vêm duas modalidades, cada uma com as linhas da mais recente para a mais antiga (data decrescente; empate: o registro de origem por último, depois a criação), com faixa, grau, data, professor, quem registrou, `origin`, `hasProof` e as marcas de correção; modalidade com graduação desligada não vem (RN-GRA-01).
- CA2 (R1, R2): matrícula encerrada ou aluno inativo: a linha do tempo continua consultável (RN-GRA-11); aluno sem nenhum registro: lista vazia.
- CA3 (R3, R4, R9): dado um registro errado (azul 2º grau, data 10/12), quando o Coordenador envia `POST /api/v1/graduations/{id}/correction` com `levelId`, `degree`, `achievedOn` e `reason`, então a resposta é 201 com o `id` novo, o novo registro tem `corrects_id` = o errado, o errado fica `corrected`, há uma auditoria `student.graduation_corrected` com motivo, e a linha do tempo mostra os dois (o novo com "Correção" e o motivo, o antigo riscado com "Corrigido").
- CA4 (R4): corrigir de novo o mesmo registro dá 409 (`CONFLICT`); corrigir a correção (registro novo) é aceito; nenhum `delete` ou `update` além de `corrected` acontece e o papel operacional continua sem DELETE na tabela.
- CA5 (R5): depois da correção, a graduação atual do aluno na modalidade é a nova; o registro errado não aparece na lista de Operação › Graduações, a "anterior" da seguinte é a nova (ou a anterior ao errado), o portal do aluno (Início e Informações) mostra a faixa corrigida e não mostra o errado, o Início e as turmas do Professor usam a corrigida, e o registro e o lote partem dela.
- CA6 (R6): corrigir não cria selo "Nova" nem e-mail `GRADUATION`, não altera matrícula nem cobrança; o selo "Nova" do registro corrigido some junto com ele.
- CA7 (R7): `levelId` de outra modalidade ou organização, grau acima do máximo ou negativo, data de amanhã (relógio fixo, fuso da unidade), motivo ausente, de fora da lista ou "Outro" sem texto de 3 a 200 caracteres, e correção igual ao registro (mesmo nível, grau e data) dão 400 apontando o campo; aluno sem matrícula ativa na modalidade ou modalidade com graduação desligada dão 400; a data de hoje e uma data anterior à graduação anterior são aceitas.
- CA8 (R8): Professor com a ficha do aluno lê a linha do tempo, sem o botão, e recebe 403 ao corrigir; Professor fora das turmas do aluno, 404; Aluno e Responsável, 403; sem sessão, 401; Administrador lê com o alcance da ficha e corrige só modalidade de unidade dele (outra, 404); aluno ou registro de outra organização, 404. O filtro no código e a RLS são provados por teste de isolamento entre organizações e entre perfis.
- CA9 (R10, R1, R2): na tela, a linha do tempo mostra as modalidades com a faixa (`GraduationBelt`) e os selos, o registro corrigido riscado com "Corrigido", a correção com o motivo; "Corrigir" abre a janela com a faixa e o grau (contador, RNF-48), a data e o motivo, grava, avisa e recarrega a aba.
- CA10 (R10): os quatro estados (carregando, "ainda sem graduações", erro com "Tentar de novo", sem permissão) aparecem; a aba passa no axe nos dois temas e funciona em 360 px; quem só consulta não vê "Corrigir".
- CA11 (R10): e2e `@critical` "Linha do tempo e correção": a gestão abre a aba Graduações da ficha dentro da moldura, corrige um registro e vê a linha nova e o registro riscado, também a 360 px; `shell.test.ts`, `noInternalAnchors.test.ts` e `routePattern.test.ts` verdes (segue o padrão de rotas e telas).

## 4. Plano técnico

**Banco** (migração Flyway, próximo número livre da `dev`; hoje `V90__graduation_correction.sql`, conferir com `bash infra/scripts/numeracao.sh`):
- `student_graduation` ganha `corrects_id uuid` (anulável, `foreign key (organization_id, corrects_id) references student_graduation(organization_id, id)`), `corrected boolean not null default false`, `correction_reason_code text` e `correction_reason_text text` (mesma regra de tamanho 3 a 200 do `skip_reason_text`, só quando o código é `OTHER`); índice único parcial em `(organization_id, corrects_id) where corrects_id is not null` (uma correção por registro, também sob concorrência). Sem novo `DELETE`; a migração traz o comentário de reversão. RLS e a revogação de DELETE já valem para a tabela (V36); a tabela só ganha `UPDATE` da coluna `corrected`, já permitido ao papel operacional.
- Seed: sem mudança (`infra/seed/06-graduacao.sql` não precisa de correção); se a construção quiser um exemplo para a revisão, um `01`-numerado novo com `on conflict do nothing`.

**Servidor** (`backend/src/main/java/br/com/ctcore`):
- `reason/Reasons.java`: novo contexto `CORRECT_GRADUATION("WRONG_LEVEL_OR_DEGREE", "WRONG_DATE", "DUPLICATE_RECORD")` (mais `OTHER`, que o catálogo já acrescenta) e espelho em `frontend/src/features/reasons/reasons.ts`. (D5)
- `graduation/GraduationRegistration.java` (existe): novo `correct(who, graduationId, CorrectionInput, ip)`: `requireAccess` (FULL), trava a linha do registro (`for update`), 404 se de outra organização ou fora do alcance do Administrador (mesma regra do `register`), 409 se `corrected`, valida como o `register` (reuso de `enrolled`, `levels`, `today`, `Reasons.validate(CORRECT_GRADUATION, ...)`), recusa correção sem mudança, insere o novo registro (`origin`, `has_proof`, `proof_file`, `teacher_id`, `note` e `notify = false` copiados ou definidos, D6 e D7) com `corrects_id`, marca o errado `corrected = true` e grava a auditoria `student.graduation_corrected` (antes: faixa, grau e data do errado; depois: os novos; motivo). Sem aviso. `current(...)` e `eligible(...)` passam a ignorar `corrected`.
- `graduation/Graduations.java` (existe): a CTE `WITH` filtra `not sg.corrected`; o resumo não muda de regra (continua por comparação com a anterior).
- `graduation/GraduationListController.java` (existe): `POST /api/v1/graduations/{id}/correction` → 201 `{id}`.
- `student/StudentGraduations.java` (a criar, `@Service`, mesmo pacote de `StudentRecords` para reusar `teacherReach`, `students.detail` e o 404 de fora do alcance): `timeline(who, studentId)` devolve `{canCorrect, modalities:[{modality{id,name}, items:[{id, level{id,name,color,secondaryColor}, degree, achievedOn, origin, hasProof, correction, corrected, reason{code,text}, teacher{id,name}, registeredBy{name}, note, createdAt}]}]}`. Só lê (sem auditoria); `items` na ordem de `current` (data decrescente, origem por último, criação decrescente). Gestão: `GRADUATION != NONE` e `students.detail` (alcance). Professor: `STUDENT_RECORD` e `GRADUATION != NONE`, com `teacherReach` (404 se fora). Só modalidades com `graduation_enabled`. `canCorrect` = `GRADUATION == FULL`.
- `student/StudentController.java` (existe): `GET /api/v1/students/{id}/graduations`.
- Consultas da faixa atual que passam a ignorar `corrected` (acrescentar `and not g.corrected`): `student/PortalHome.java` (`belts`), `student/PortalInfo.java` (`graduation`), `home/TeacherHome.java` (lateral de faixa), `trainingclass/TrainingClasses.java` (lateral de faixa). `student/EnrollmentConclusion.java` só insere origem e não muda. `graduation/Graduation.java` (nível usado impede apagar) continua contando também os corrigidos, de propósito.
- `docs/openapi.yaml`: as duas rotas, os esquemas `StudentGraduationTimeline`, `GraduationCorrection` e o contexto `CORRECT_GRADUATION` nas listas de motivos; `OpenApiContractTest` e `ContractRoutesTest` exigem.

**Front** (`frontend/src`):
- `features/students/RecordGraduations.tsx` (existe; hoje só texto e botão): passa a carregar a linha do tempo com `useStudentGraduations.ts` (a criar, no padrão de `useStudentHistory` em `useStudentRecord.ts`: estados `loading/ready/error/forbidden/notFound`), mostrar a lista por modalidade (nome da modalidade, linhas com `GraduationBelt`, data, professor, registrado por, selos pelo componente de selo já usado nas fichas, texto riscado no corrigido) e o botão "Registrar Graduação" que já existe; recarrega ao gravar (`reload`) e chama `onChanged`.
- `features/graduations/CorrectGraduationDialog.tsx` (a criar): janela do modelo de Janela, com a graduação errada ao lado da nova (nível, grau por contador, RNF-48), `DateField`, motivo pelo seletor de motivos do RNF-47 (`features/reasons`); reaproveita partes de `RegisterGraduationDialog.tsx` (existe) sem alterá-lo.
- `features/students/types.ts` (tipos da linha do tempo), `i18n/pt-BR.json` (`students.record.graduations.*`, ações do histórico `student_graduation_corrected`, motivos `CORRECT_GRADUATION`, régua de textos de `docs/design/textos.md`; sem `#` de issue em comentário do front), `mocks/handlers.ts` (as duas rotas, mesmas validações e perfis; a correção reflete em `/graduations`, no portal e no histórico) e `mocks/graduations.msw.test.ts`.
- Visual: o caso `ficha-aluno-graduacoes` (`frontend/visual/casos.ts`) já existe; ganha dados no MSW (origem, registros, uma correção) e as 4 referências dele são regeradas; caso novo `ficha-aluno-graduacoes-corrigir` (janela aberta) se a captura couber no mesmo teste.

**Segurança:** `GRADUATION` conferido no servidor em cada rota (FULL para corrigir); organização sempre a do vínculo (filtro no código e RLS); alcance do Administrador e do Professor pelas regras da ficha; registro travado (`for update`) e índice único contra correção dupla; `Clock` injetado para "hoje"; auditoria sem dado sensível; o texto "Outro" é texto livre exibido como texto (sem HTML).

**Telas que este item pode mudar:**
1. Pessoas › Alunos › Ficha › aba Graduações (`/alunos/:id?aba=graduacoes`): a linha do tempo e a janela de correção.
2. Operação › Graduações (`/graduacao`), Portal › Início e Informações, Início do Professor e turmas: só o dado (registro corrigido deixa de contar); sem mudança visual, sem referência regerada.

**Riscos:** esquecer uma consulta de faixa atual deixa o registro errado vivo em uma tela (por isso a lista fechada acima e o teste de cada uma: `GraduationListIT`, `PortalHomeIT`, `PortalInfoIT`, um IT novo para Professor e turmas); a "anterior" da CTE da lista depende do filtro dentro da janela, não depois; a correção de um registro de origem mantém `origin` para a ordem e o selo continuarem certos.

**Tamanho:** cerca de 22 arquivos contáveis; 3 etapas no mesmo item, cada uma com `lint`, `typecheck`, os testes dela verdes e um commit.

## 5. Tarefas

### Etapa 1: servidor

- [x] T1: migração (`corrects_id`, `corrected`, motivo), contexto `CORRECT_GRADUATION` e `GraduationRegistration.correct` com a rota `POST /graduations/{id}/correction`, e o filtro `corrected` em `current`/`eligible`/`Graduations` — cobre CA3 a CA7 (e CA8 da rota) — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test='GraduationCorrectionIT,GraduationRegistrationIT,GraduationBatchIT,GraduationListIT' -Djacoco.skip=true`
- [x] T2: filtro `corrected` em `PortalHome`, `PortalInfo`, `TeacherHome` e `TrainingClasses`, com os casos nos ITs delas — cobre CA5 e CA6 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test='PortalHomeIT,PortalInfoIT,GraduationCorrectionIT' -Djacoco.skip=true` (mais o IT de Professor e turmas que a construção achar)
- [x] T3: `StudentGraduations.timeline` e `GET /students/{id}/graduations`, com `StudentGraduationsIT` (ordem, selos, perfis, alcance, isolamento entre organizações) — cobre CA1, CA2 e CA8 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test='StudentGraduationsIT' -Djacoco.skip=true`
- [x] T4: `docs/openapi.yaml` das duas rotas e esquemas, e a regra em `docs/especificacao/04-modalidades-e-graduacao.md` (RN-GRA-12: quem corrige, uma correção por registro, sem aviso; RF-GRA-04: o que a linha mostra; D1 a D8) — não cobre critério: contrato e regra decidida vão para a especificação — prova: `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest'`

### Etapa 2: tela

- [x] T5: tipos, `useStudentGraduations`, handlers MSW das duas rotas (com a correção refletida em `/graduations`, portal e histórico) e testes do mock — cobre CA3 a CA8 (mock) — prova: em `frontend/`, `npx vitest run src/mocks/graduations.msw.test.ts`
- [x] T6: `RecordGraduations` com a linha do tempo, `CorrectGraduationDialog`, textos, motivos do front e testes (quatro estados, selos, riscado, corrigir, só consulta sem botão, erro do servidor, axe nos dois temas) — cobre CA9 e CA10 — prova: em `frontend/`, `npx vitest run src/features/students/RecordGraduations src/features/graduations src/features/reasons src/i18n`

### Etapa 3: fluxo crítico e visual

- [x] T7: e2e `@critical` "Linha do tempo e correção" (inclui 360 px) em `frontend/e2e/ficha.spec.ts` ou `graduacoes.spec.ts`, dados do MSW e regeração das 4 referências de `ficha-aluno-graduacoes` — cobre CA11 — prova: em `frontend/`, `npm run e2e -- graduacoes ficha` e `npm run test:visual:docker -- --update-snapshots --workers=2 -g "ficha-aluno-graduacoes"`

## 6. Decisões

- D1 (muda o comportamento): a linha do tempo é a aba Graduações da ficha, lida por uma rota nova `GET /students/{id}/graduations`; o portal e a lista da #105 não servem (são por faixa atual e por organização). Alternativa: reaproveitar `GET /graduations?q=`, que esconde a origem e filtra por modalidade ligada e não traz o corrigido.
- D2: aparecem as modalidades com graduação ligada em que o aluno tem registro, mesmo com matrícula encerrada (a RN-GRA-11 diz que o histórico continua consultável); modalidade com graduação desligada some (RN-GRA-01). Modalidades com registro e sem matrícula atual continuam, só sem ação de registrar.
- D3: a ordem é a de `current` (data decrescente, a origem depois dos demais do mesmo dia, criação decrescente), a mesma que decide a faixa atual, para a primeira linha ser sempre a faixa atual. "com comprovante" e "sem comprovante" só aparecem na origem (RN-GRA-09); graduação registrada não tem comprovante nesta fase.
- D4 (muda o comportamento): o RN-GRA-12 pede a correção, mas nenhum item a fazia (#106 deixou de fora); sem ela os selos "Correção" e "Corrigido" nunca existiriam (RNF-57). Por isso a correção entra neste item, em janela aberta da própria linha do tempo, só para a gestão (RN-GRA-03). Qualquer registro ainda não corrigido pode ser corrigido (inclusive a origem e uma correção), uma vez cada; a correção troca faixa, grau e data, não o aluno nem a modalidade. Alternativa: só a graduação atual, que deixaria erro antigo sem conserto.
- D5 (muda o comportamento): a correção não segue a RN-GRA-05 "não anterior à atual", porque ela repara história; vale só "não futura" (fuso da unidade), e precisa mudar nível, grau ou data. Motivo obrigatório da lista nova `CORRECT_GRADUATION` (Nível ou grau errado, Data errada, Registro em duplicidade, Outro) pelo RNF-47; a RN-GRA-12 pede "com motivo", e a lista é a prática do projeto. Alternativa: texto livre.
- D6: o registro corrigido é marcado (`corrected`) e as consultas de faixa atual o ignoram; o novo registro herda `origin`, comprovante, professor e observação do errado (a correção de uma origem continua "de origem"; sem aviso, então sem "Nova"). Alternativa: derivar "corrigido" por `exists` em cada consulta, mais lento e fácil de esquecer; a coluna é atualizada na mesma transação da correção.
- D7 (muda o comportamento): a correção não avisa o aluno (nem selo, nem e-mail): o registro errado "sai do portal" e a faixa certa aparece sem alarde (RN-GRA-12 não pede aviso). Alternativa: caixa "Avisar o aluno" na janela de correção.
- D8: quem lê a linha do tempo: gestão e o Professor que já vê a ficha do aluno (a RN-GRA-03 diz que o Professor consulta), nunca Aluno e Responsável (têm o portal). Professor não corrige. A rota exige `GRADUATION` e, para o Professor, `STUDENT_RECORD` e a turma do aluno.
- D9: a lista de Operação › Graduações e o resumo não ganham coluna nem selo de "Correção" nesta fase: a correção entra como uma linha comum (anterior = a graduação válida anterior) e o corrigido some. Se o dono quiser o selo na lista, é item de polimento.
- D10: sem recurso por organização (a correção é parte da RN-GRA-12, já em vigor), sem arquivo de notas de versão no repositório, sem `sozinho` e sem módulo novo (`módulo: alunos` e `módulo: graduações`, já na issue).
- Suposição: a ficha do Professor (`STUDENT_RECORD`) já esconde o que o Professor não vê; se a linha do tempo não deve aparecer a ele, basta trocar a regra da rota para FULL, sem outra mudança.

## Construção

- T1 — arquivos: `V91__graduation_correction.sql (renumerada na correção da entrega; ver abaixo)`, `Reasons.java`, `GraduationRegistration.java`, `GraduationListController.java`, `Graduations.java`, `GraduationCorrectionIT.java` — prova: `verify -Dit.test='GraduationCorrectionIT,GraduationRegistrationIT,GraduationBatchIT,GraduationListIT' -Djacoco.skip=true` → 5 + 7 + 9 + 5 testes, 0 falhas; `bash infra/scripts/numeracao.sh` → OK. `eligible` não lê graduações, então não precisou de mudança.
- T2 — arquivos: `PortalHome.java`, `PortalInfo.java`, `TeacherHome.java`, `TrainingClasses.java`, `PortalHomeIT`, `PortalInfoIT`, `TeacherHomeIT`, `TrainingClassStudentsCorrectionIT` (novo) — prova: `-Dit.test='PortalHomeIT,PortalInfoIT,GraduationCorrectionIT,TeacherHomeIT,TrainingClassStudentsCorrectionIT'` → 25 testes, 0 falhas.
- T3 — arquivos: `StudentGraduations.java` (novo), `StudentController.java`, `StudentGraduationsIT.java` — prova: `-Dit.test='StudentGraduationsIT'` → 2 testes, 0 falhas.
- T4 — arquivos: `docs/openapi.yaml`, `docs/especificacao/04-modalidades-e-graduacao.md` — prova: `test -Dtest='OpenApiContractTest,ContractRoutesTest'` → 7 testes OK.
- T5 — arquivos: `features/students/types.ts`, `useStudentRecord.ts` (`useStudentGraduations`), `mocks/handlers.ts`, `mocks/graduations.msw.test.ts` — prova: `npx vitest run src/mocks/graduations.msw.test.ts` → 17 testes OK (3 novos). O mock guarda professor, observação e motivo no registro; a correção reflete na lista, no portal, na faixa atual e no histórico.
- T6 — arquivos: `features/students/RecordGraduations.tsx` (+ teste), `features/graduations/CorrectGraduationDialog.tsx`, `features/reasons/reasons.ts`, `i18n/pt-BR.json` — prova: `npx vitest run src/features/students/RecordGraduations src/features/graduations src/features/reasons src/i18n src/components/ReasonSelect` → 59 testes OK; `npm run lint`, `npm run typecheck` limpos; `vitest run src/test src/routes src/features/students src/features/graduations src/mocks/graduations.msw.test.ts src/mocks/msw.test.ts` → 476 + 64 testes OK (inclui telasCanvas, tokens, baseComponentClasses, shell, noInternalAnchors, routePattern).
- T7 — arquivos: `e2e/graduacoes.spec.ts`, `visual/casos.ts` — prova: `npm run e2e -- graduacoes` → 5 OK (o novo `@critical` cobre 360 px); `npm run e2e -- alunos` → 4 OK; `npm run test:visual:docker -- --update-snapshots --workers=2 -g "ficha-aluno-graduacoes"` → 8 OK.

Testes do item: back-end (ITs acima), `graduations.msw.test.ts`, `RecordGraduations.test.tsx`, e2e `graduacoes.spec.ts`.

Desvios:
- O caso visual `ficha-aluno-graduacoes` passou do aluno 721 (sem graduações no mock) para o 701 (com a graduação de partida), para a referência mostrar a linha do tempo; foi criado o caso `ficha-aluno-graduacoes-corrigir` (janela aberta).
- O axe roda no tema claro no teste de unidade; o escuro é coberto pelo visual e pelo axe das referências dos dois temas no CI.
- O mock não tem o perfil do Professor com a chave de graduação; ele só consulta (`canCorrect` falso).

Referências visuais: `ficha-aluno-graduacoes-{1440,390}-{claro,escuro}.png` (regeradas: o aluno do caso mudou e a aba agora mostra a linha do tempo); `ficha-aluno-graduacoes-corrigir-{1440,390}-{claro,escuro}.png` (novas).

Não é do item: nada.
Pedido de ajuste: nenhum.

## Verificação

### Rodada 1 — OK — 2026-12-15, estado 6c40480995787865c189d453a7f80d1369283c4c

| Critério | Status | Evidência |
|---|---|---|
| CA1, CA2 | PASSOU | `StudentGraduationsIT` (ordem, selos, modalidade desligada, matrícula encerrada, vazio) verde |
| CA3, CA4 | PASSOU | `GraduationCorrectionIT` (201, `corrects_id`, `corrected`, auditoria, 409 na repetição, correção da correção) verde |
| CA5, CA6 | PASSOU | `GraduationListIT`, `PortalHomeIT`, `PortalInfoIT`, `TeacherHomeIT`, `TrainingClassStudentsCorrectionIT` verdes; `not corrected` lido no diff em PortalHome, PortalInfo, TeacherHome, TrainingClasses, Graduations e `current` |
| CA7 | PASSOU | validações 400 no `GraduationCorrectionIT`; `correct` lido no diff (nível da modalidade, grau, data não futura pelo fuso da unidade, sem mudança, motivo) |
| CA8 | PASSOU | `StudentGraduationsIT` e `GraduationCorrectionIT` (perfis, alcance, outra organização) |
| CA9, CA10 | PASSOU | `RecordGraduations.test.tsx` (quatro estados, selos, riscado, corrigir, só consulta sem botão, axe) dentro de `npm test`: 340 arquivos, 3935 testes OK |
| CA11 | PASSOU | `npm run e2e -- graduacoes`: 5 OK (inclui o @critical a 360 px); `shell`, `noInternalAnchors`, `routePattern` verdes em `npm test` |

Comandos:
- `numeracao.sh` → OK.
- `mvnw verify -Dit.test=<9 ITs do item e das telas tocadas> -Djacoco.skip=true` → exit 0, 0 falhas (146 s).
- `mvnw test` → 209 testes, 0 falhas.
- `npm run lint && typecheck && build` → OK; `npm test` → 3935 OK.
- `npm run e2e -- graduacoes` → 5 OK.
- `test:visual:docker -- -g "ficha-aluno-graduacoes" --workers=2` → 7 OK, 1 falha (1440 escuro: "Failed to take two consecutive stable screenshots", sem diferença de pixels); o caso isolado passou 2 de 2.
- Só do CI: `mvnw verify` completo, e2e inteiro, `test:cov`, visual inteiro.

Instáveis:
- visual `ficha-aluno-graduacoes 1440 escuro`: 1 falha em 3 execuções (captura não estabilizou com 2 workers; passou 2 de 2 isolado). Não é divergência de imagem.

Achados:
- sugestão, código, `RecordGraduations.tsx` e `CorrectGraduationDialog.tsx` — registro de modalidade com matrícula encerrada mostra "Corrigir", mas a janela só carrega modalidades com matrícula ativa (RN-GRA-11) e cai no estado de erro; esconder o botão ou explicar.

## Entrega

- O que muda: linha do tempo de graduações na aba Graduações da ficha do aluno (modalidades com `GraduationBelt`, data, professor, registrado por, selos, riscado no corrigido), com o botão Corrigir para quem pode (correção por nova linha, `corrects_id`, sem apagar a original) e a migração `V91__graduation_correction.sql`.
- Verificação: rodada 2 OK (estado `ba9b379b34cf8746d54bea3b0c853bc1fd21a51a`), CA1 a CA11 passaram; o único diff depois dela é este arquivo.
- Regressão local (verificação, rodada 2): `mvnw test` 210 OK; ITs do item 48 OK; front-end sem mudança desde a rodada 1 (`npm test` 3935 OK; `npm run e2e -- graduacoes` 5 OK; visual `ficha-aluno-graduacoes` 7 OK e 1 instável: 1440 escuro, captura não estabilizou com 2 workers).
- Decisões do agente: sem as decisões de produto em aberto no arquivo ("Decisões"; etiqueta `decidido pelo agente` na issue).
- Limitações: `mvnw verify` completo, e2e inteiro e visual inteiro ficam para o CI do PR.
- Achado da verificação (sugestão, não bloqueia): registro de modalidade com matrícula encerrada mostra "Corrigir", mas a janela só carrega modalidades com matrícula ativa (RN-GRA-11); ver "Achados" da rodada 1.

### Correção da entrega

- Causa (categoria `ambiente`, número repetido): depois de trazer a `dev`, a `V90__retention_audit_and_import_file.sql` (#113) usava o mesmo número que a migração do item; `numeracao.sh` reprovava. A do item foi renumerada para `V91__graduation_correction.sql` (`git mv`, sem mudar o conteúdo); a entrega passa a falar de `V91`.
- Prova: `bash infra/scripts/numeracao.sh` → OK; `mvnw verify -Dit.test='GraduationCorrectionIT,StudentGraduationsIT,GraduationListIT,PortalHomeIT,PortalInfoIT,TeacherHomeIT,TrainingClassStudentsCorrectionIT' -Djacoco.skip=true` → 32 testes, 0 falhas (a primeira execução falhou por `V90` velha em `backend/target/classes`, removida; não é do código).

### Rodada 2 — OK — 2026-12-15, estado ba9b379b34cf8746d54bea3b0c853bc1fd21a51a

Motivo: nova verificação depois da correção da entrega (renumeração `V90` para `V91` e merge da `dev`). Diff desde a rodada 1 (estado 6c40480): só o merge da #113 (auditoria, retenção, `V90__retention_audit_and_import_file.sql`, `AGENTS.md`), o `git mv` da migração do item sem mudar conteúdo e este arquivo; nenhum arquivo do front-end mudou.

| Critério | Status | Evidência |
|---|---|---|
| CA1, CA2 | PASSOU | `StudentGraduationsIT` 2 testes verdes |
| CA3, CA4, CA7 | PASSOU | `GraduationCorrectionIT` 5 testes verdes (migração V91 aplicada pelo Flyway) |
| CA5, CA6 | PASSOU | `GraduationListIT` 5, `PortalHomeIT` 7, `PortalInfoIT` 7, `TeacherHomeIT` 5, `TrainingClassStudentsCorrectionIT` 1, `GraduationRegistrationIT` 7, `GraduationBatchIT` 9 verdes |
| CA8 | PASSOU | `StudentGraduationsIT` e `GraduationCorrectionIT` verdes |
| CA9, CA10, CA11 | PASSOU (mantido da rodada 1) | front-end sem diff desde o estado da rodada 1 |

Comandos:
- `bash infra/scripts/numeracao.sh` → OK (V90 = #113, V91 = item).
- `mvnw verify -Dit.test=<9 ITs> -Djacoco.skip=true` → 48 testes, 0 falhas (171 s).
- `mvnw test` → 210 testes, 0 falhas (107 s).
- Front-end (lint, typecheck, build, `npm test`, e2e, visual): não rodou de novo, sem mudança de arquivo desde a rodada 1.
- Só do CI: `mvnw verify` completo, e2e inteiro, `test:cov`, visual inteiro.

Instáveis: nenhum.

Achados:
- sugestão (mantida da rodada 1): "Corrigir" aparece em registro de modalidade com matrícula encerrada, e a janela só carrega modalidades com matrícula ativa.
