# 648 — RNF-47 · Motivos em lista com "Outro" em todo o sistema

Origem: issue #648 (Sprint 10.5, autor `ODevDosAnjos`), RNF-47 em `docs/especificacao/00-visao-geral.md` (linha 235), regras que citam o motivo da lista (RN-COB-09, RN-COB-10, RN-CPG-05, RF-MAT-01) e decisões 33 e 34 de `docs/auditoria/decisoes-canvas.md`. Branch: `item/648-motivos-em-lista-com-outro`.
Tempos: especificar 8 min · construir 101 min (retomada: código já existia; conferido e provado; correção da entrega, 2 rodadas) · verificar 36 min (regressão 27 min; 3 rodadas) · entregar 3 min (1 rodada) + 1 min (rodada 2, correção da entrega; tempo até o push)

## 1. Objetivo

Todo campo de motivo das telas e das rotas que existem hoje deixa de ser texto livre e vira uma lista do contexto mais "Outro", que abre um texto de 3 a 200 caracteres. O servidor passa a guardar o código do motivo e, só no "Outro", o texto; a auditoria, o painel da cobrança, o histórico do aluno e os e-mails mostram o motivo escolhido. Para quem usa: motivos comparáveis entre si (relatórios por motivo) e sem digitar à toa.

Item grande, feito em etapas dentro do mesmo item (um branch, um PR): Etapa 1 base compartilhada (catálogo no servidor, componente no front, auditoria) com a cobrança como piloto; Etapa 2 financeiro e matrícula; Etapa 3 agenda, pessoas e pedidos; Etapa 4 varredura, vitrine, visual e limpeza do componente antigo.

Fora do escopo: contextos cuja função ainda não existe no sistema (estornar pagamento, inativar aluno, pular etapa e corrigir graduação). Cada um nasce com a lista deste item quando o item que cria a função for feito (RNF-57: não aparece antes); a lista deles já está em RNF-47 e na issue. Feriados automáticos e "aviso com 24 h" (#657). Telas de relatório (não existem; ver D7). Mensagem livre da recusa de pedido ao aluno além do motivo (sai: D4).

## 2. Requisitos

- R1 (RNF-47): novo componente `ReasonSelect` (substitui `ReasonField`): lista de motivos do contexto, com "Outro" por último; só "Outro" revela o texto (de 3 a 200 caracteres, com contador), logo abaixo da lista (RNF-49); trocar para um motivo da lista descarta o texto; erro só depois de usar (RNF-50).
- R2 (RNF-47): o servidor tem um catálogo único de motivos por contexto (`Reasons`) e uma validação única: `reason` é um código do contexto, `reasonText` é obrigatório (3 a 200, sem espaços nas pontas) só quando `reason` é `OTHER` e ignorado nos demais; código fora da lista ou texto fora dos limites devolve 400 no campo (`reason` ou `reasonText`).
- R3 (RNF-47): o servidor guarda o código e o texto do "Outro" em colunas separadas (D2); o texto guardado só existe com `OTHER`. Registros antigos de texto livre continuam legíveis (código nulo, texto como estava).
- R4 (RNF-47): a auditoria grava o código em `reason_code` e o texto do "Outro" em `reason` (nunca texto fora da lista); o histórico do aluno, o painel da cobrança, a lista de benefícios, o painel da aula e a tela de dias sem aula mostram o rótulo do motivo escolhido (ou o texto do "Outro"; ou o texto antigo).
- R5 (RNF-47): as listas por contexto são as da issue (D1): cancelar cobrança (inclui cancelar a próxima cobrança do mês); renegociar; isentar taxa de matrícula; conceder benefício; encerrar benefício; cancelar aula; recesso e dia sem aula; recusar comprovante; desligar professor.
- R6 (RNF-47): os motivos hoje digitados que a issue não lista também viram lista com "Outro", com listas propostas em D1: recusar pedido do portal, corrigir professor de aula concluída, ligar e desligar responsável, trocar turma, plano ou unidade da modalidade (opcional, como hoje).
- R7 (RNF-47): encerrar modalidade (RN-MAT-17) e o pedido de encerramento do portal já têm lista com "Outro"; passam a exigir o texto de 3 a 200 no "Outro" (D3) e usam o componente novo.
- R8 (RNF-47): os e-mails que citam o motivo (comprovante recusado, pedido recusado) mostram o rótulo em português do motivo escolhido, ou o texto do "Outro".
- R9: nenhum campo de motivo de texto livre sem lista fica nas telas existentes (varredura registrada no PR); o motivo opcional continua opcional, mas quando preenchido segue a mesma lista.
- R10: o contrato (`docs/openapi.yaml`) e os handlers MSW trazem `reason` como enum por rota e `reasonText`, com os mesmos erros do servidor; a vitrine e `docs/design/README.md` documentam o `ReasonSelect` nos dois temas.
- R11: toda tela mexida tem os quatro estados, funciona a partir de 360 px, passa no axe nos dois temas, tem textos em pt-BR e segue o padrão de rotas e telas.

## 3. Critérios de aceite

- CA1 (R1): dado `ReasonSelect` com a lista de "Cancelar cobrança", quando nada está escolhido, então mostra a lista com "Outro" por último e nenhum campo de texto; ao escolher "Outro" aparece o texto com contador "0/200"; ao escolher "Duplicada" o texto some e o valor digitado é descartado.
- CA2 (R1, R2): dado "Outro" escolhido, quando o texto tem 2 caracteres, tem 201 ou só espaços, então o erro "de 3 a 200 caracteres" aparece depois de sair do campo e o envio é barrado; com 3 e com 200 caracteres passa.
- CA3 (R2): dado `POST /charges/{id}/cancel` com `reason=OTHER` e `reasonText` de 2 caracteres, de 201 e ausente, então 400 em `reasonText` e a cobrança segue aberta; com 3 e com 200, 200 e cobrança cancelada; com `reason=DUPLICATE` e `reasonText` enviado, o texto é ignorado e não é gravado.
- CA4 (R2): dado `reason` fora da lista do contexto (ex.: `HOLIDAY` ao cancelar cobrança) ou texto livre antigo no lugar do código, então 400 em `reason` e nada é gravado.
- CA5 (R3, R4): dado cancelamento com `reason=AGREEMENT`, então a cobrança guarda o código `AGREEMENT` sem texto, o painel mostra "Acordo com o aluno" e a auditoria (`charge.canceled`) traz `reason_code=AGREEMENT` e `reason` nulo; com `OTHER`, a cobrança e a auditoria trazem o texto digitado; cobrança cancelada antes deste item mostra o texto antigo.
- CA6 (R5): dado cada contexto de R5, quando se chama a rota com um código válido, então grava e audita como em CA5; com um código de outro contexto, 400 (um teste parametrizado por contexto cobre a lista inteira de cada um).
- CA7 (R5): dado "Renegociar" com a lista e `reason=FINANCIAL_DIFFICULTY`, então as originais ficam `RENEGOTIATED` e as parcelas novas e a auditoria guardam o mesmo código; o texto só com "Outro".
- CA8 (R5): dado "Isentar taxa de matrícula" na conclusão da matrícula com a lista, quando `feeExempt=true` sem `feeExemptReason`, ou com `OTHER` sem texto, então 422 no campo (`feeExemptReason` ou `feeExemptReasonText`); com motivo válido grava e o resumo da matrícula mostra o rótulo; sem isenção, o motivo é ignorado.
- CA9 (R5): dado conceder benefício (rota própria e na matrícula) e encerrar benefício, então cada um valida contra a própria lista (concessão: bolsa atleta, professor da academia, família, parceria ou convênio, situação financeira, promoção, Outro; encerramento: fim do prazo combinado, mudança de condição, Outro); a lista de benefícios e o painel mostram o rótulo; benefício antigo mostra o texto antigo.
- CA10 (R5): dado cancelar aula, então segue com os quatro códigos (já é assim, RN-AGE-05) e a tela passa a usar o `ReasonSelect`; dado recesso ou dia sem aula, então a rota valida `reason` contra recesso de fim de ano, férias, evento, manutenção, feriado estadual ou municipal, Outro (texto de 3 a 200, em vez de 1 a 120); as aulas canceladas pelo dia continuam `HOLIDAY` para feriado e `OTHER` nos demais (RN-AGE-05); o aviso ao aluno usa o rótulo.
- CA11 (R5, R8): dado recusar comprovante, quando se recusa com um motivo da lista, então o comprovante fica `REFUSED` com o código, o e-mail à conta que enviou traz o rótulo em português ("Outro" traz o texto) e a cobrança volta a `OPEN` como hoje; motivo fora da lista ou "Outro" sem texto, 400 e o comprovante segue pendente.
- CA12 (R5, R6): dado desligar professor (o servidor valida a lista ou 400), recusar pedido do portal, corrigir professor de aula concluída, ligar e desligar responsável e trocar turma, plano ou unidade, então cada rota valida contra a lista do contexto (D1) e grava código mais texto na auditoria; nos três de troca o motivo segue opcional (ausente é válido; presente tem de ser válido).
- CA13 (R7): dado encerrar modalidade e pedido de encerramento do portal com `OTHER`, quando o texto de 3 a 200 falta ou está fora dos limites, então 400 no campo do texto; com outro código, o texto é ignorado.
- CA14 (R9): dado a varredura (`grep` por `ReasonField`, `CharCounter` de motivo e `reason` em `Input` de tela), então nenhum campo de motivo de texto livre sem lista resta nas telas existentes; o resultado vai na descrição do PR.
- CA15 (R10): dado `OpenApiContractTest` e `ContractRoutesTest`, então passam; os handlers MSW devolvem 400 igual ao servidor em código fora da lista e em "Outro" fora de 3 a 200.
- CA16 (R11): dado cada tela mexida, quando está carregando, vazia, com erro e sem permissão, a 360 px e nos dois temas, então mostra o estado certo e passa no axe; o e2e abre a tela dentro da moldura.
- CA17 (R4): dado usuário de outra organização ou de unidade fora do alcance, quando chama qualquer rota de motivo mexida, então 404 ou 403 como antes; o código gravado nunca aparece em outra organização (teste de isolamento por rota alterada, já existente, segue verde e ganha o caso novo onde faltar).

## 4. Plano técnico

- Dados: migração nova `V67__reason_codes.sql` (confirmar o próximo número em `backend/src/main/resources/db/migration`) acrescenta uma coluna `*_code text` ao lado de cada coluna de motivo que existe hoje, sem apagar nada: `audit_log.reason_code` (V5; a coluna `reason` passa a guardar só o texto do "Outro"); `charge.reason_code` (V39/V40, cancelamento e renegociação); `benefit.reason_code` e `benefit.end_reason_code` (V34; os `check` de 2 a 200 de `reason` passam a valer só com `OTHER`: `reason` anulável e `check (reason is null or char_length(btrim(reason)) between 3 and 200)`); `enrollment_unit.fee_exempt_reason_code` (V36); `no_class_day.reason_code` (V25, `reason` deixa de ser `not null`); `payment_proof.refusal_reason_code` (V50, ajustar o `check ((status='REFUSED') = (refusal_reason is not null))` para olhar o código); resposta do pedido do portal recusado (`portal_request`, V49) ganha `response_code`; `enrollment_modality.end_reason_text` (o texto do "Outro" de V37, no lugar de `end_note` quando houver `OTHER`; D3). Aula cancelada já tem `cancel_reason_code` (V26). Cada coluna nova é anulável; linhas antigas ficam com código nulo e o texto antigo. Reversão comentada no topo da migração, como as anteriores. Verificar cada nome de tabela e restrição no repositório antes de escrever.
- API: em todas as rotas de R5 a R7, `reason` passa a ser o código (enum por rota) e entra `reasonText` (3 a 200, só com `OTHER`); a lista de enums por rota fica em `docs/openapi.yaml` (parâmetros e schemas dos corpos: cancelar cobrança, cancelar próxima cobrança, renegociar, concluir matrícula/isenção (`feeExemptReason` + `feeExemptReasonText`), conceder e encerrar benefício, editar e cancelar aula, dia sem aula, recusar comprovante, recusar pedido (`message` sai, D4), desligar professor, ligar e desligar responsável, trocar turma, plano e unidade, encerrar modalidade, pedido de encerramento). As respostas que devolvem motivo passam a trazer `reason` (código ou nulo) e `reasonText` (texto ou nulo): cobrança (painel), benefício (linha), dia sem aula, histórico do aluno, comprovante. Erros 400 no campo `reason` ou `reasonText`. Permissões e escopo de unidade de cada rota não mudam.
- Interface: `ReasonSelect` troca `ReasonField` em: `CancelChargeDialog`, `CancelNextDialog`, `RenegotiateDialog`, `GrantBenefitDialog`, `EndBenefitDialog`, `ModalityPickers` (benefício, isenção da taxa e motivo opcional da troca), `NoClassDayDialog`, `CancelLessonDialog`, `CorrectTeacherDialog`, `EndModalityDialog`, `PortalRequestDialog` (recusa e encerramento), `ProofDialogs` e `ProofReviewDialog` (recusar comprovante), `RecordGuardians`/`GuardianLinkDialog` (responsável), o desligar do professor (tela de professores). As telas de leitura mostram o rótulo: `ChargePanel`, lista e painel de benefícios, dias sem aula, histórico do aluno. Rótulos e listas em `frontend/src/i18n/pt-BR.json` (`reasons.<contexto>.<CODIGO>`).
- Segurança: motivo só vem de lista e o texto é só do "Outro"; o texto livre continua sem senha, token nem dado de cartão e vai para a auditoria sem envio a fora. O texto é tratado como texto (escapado na tela e no e-mail). Nenhuma permissão muda.
- Arquivos (a alterar, vistos no repositório): backend `billing/ChargeActions.java` (`reason(...)`, `cancel`, `renegotiate`, `RenegotiateInput`), `billing/ChargeController.java` (`CancelInput`), `billing/MonthlyGeneration.java` (`CancelNext`, cancelar próxima), `benefit/BenefitWrite.java` (`Input`, `EndInput`, `text("reason", ...)`), `benefit/Benefits.java` (`Row`), `student/EnrollmentConclusion.java` (`BenefitInput`, `UnitRequest.feeExemptReason`), `student/Enrollments.java` (`ClassInput`, `PlanInput`, `TransferInput`, `EndInput`, `END_REASONS`), `student/StudentGuardians.java` (`reason(...)`), `student/StudentController.java` (`ReasonBody`), `student/StudentRecords.java` (`HistoryEntry`), `student/PortalRequests.java` (`REASONS`, recusa), `student/PortalRequestJob.java`, `agenda/LessonWrite.java` (`EditInput`, `CancelInput`), `agenda/NoClassDays.java` (`Input`, `Item`) e `NoClassDayWrite.java`, `agenda/Agenda.java` (`NoClassDay`), `teacher/TeacherDeactivation.java` (`Request`), `payment/PaymentProofs.java` (`refuse`, `mailRefused`) e `PaymentProofController.java` (`RefuseBody`), `audit/AuditEntry.java` e `audit/AuditService.java`, `communication/AnnouncementWrite.java` (`DayNotice`); a criar: `reason/Reasons.java` (catálogo `Context` com os códigos e `Clean validate(Context, String, String)`, mais `label(...)` em português só para os dois e-mails e o aviso de dia sem aula), `reason/ReasonsTest.java` (unitário por contexto) e a migração acima. Front: os arquivos de interface acima; a criar `frontend/src/components/ReasonSelect.tsx` (+ teste), `frontend/src/features/reasons/reasons.ts` (catálogo por contexto, espelho do servidor), `frontend/src/features/reasons/reasonLabel.ts`; alterar `frontend/src/mocks/handlers.ts` e `frontend/src/mocks/noClassDays.ts`, `frontend/src/dev/Vitrine.tsx`, `docs/design/README.md`, `docs/openapi.yaml`; remover `ReasonField.tsx` e `ReasonField.test.tsx` na última etapa.
- Reuso: `CharCounter` (contador e limite), `Select` base e `useFormErrors`/`FieldError` do item 647 (erro só depois de usar), `ApiValidationException`, o padrão `cancel_reason_code` + texto da aula (V26, RN-AGE-05) como modelo de armazenamento, o catálogo de rótulos de `i18n`.
- Riscos: (1) mudar o contrato de `reason` de texto para código quebra qualquer chamada antiga: o front, o MSW e os testes mudam juntos na mesma etapa de cada rota; (2) restrições `check`/`not null` antigas bloqueando linha só com código: conferir cada tabela na migração e rodar o IT de cada rota; (3) `NoClassDays` usa o motivo no aviso `{motivo}` e no texto das aulas canceladas: validar com o IT e o teste de aviso; (4) tamanho do item (muitos arquivos): etapas com commit; (5) teste de isolamento por rota continua verde.

## 5. Tarefas

<!-- Só as tarefas usam caixa de marcar neste arquivo: é por elas que o `maestro` sabe o que falta construir. -->

Etapa 1: base compartilhada e a cobrança como piloto
- [x] T1: criar `reason/Reasons` (catálogo por contexto das listas de D1, `validate`, `label`), a migração `V67` com as colunas de código, `reason_code` na auditoria (`AuditEntry`/`AuditService`) — cobre CA2, CA4, CA5 — prova: `./backend/mvnw -f backend/pom.xml test -Dtest=ReasonsTest` e `verify ... -Dit.test=<IT da auditoria alterado>`
- [x] T2: criar `ReasonSelect`, `reasons.ts`, `reasonLabel.ts` e os textos pt-BR; vitrine e `docs/design/README.md` (nos dois temas) — cobre CA1, CA2 — prova: `npm test -- ReasonSelect`
- [x] T3: cobrança: cancelar, cancelar próxima e renegociar no servidor, contrato, MSW e telas (`CancelChargeDialog`, `CancelNextDialog`, `RenegotiateDialog`, `ChargePanel` mostra o rótulo) — cobre CA3, CA4, CA5, CA7, CA15 — prova: `./backend/mvnw ... verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=<ChargeActionsIT e RenegotiationIT alterados> -Djacoco.skip=true` e `npm test -- charges`

Etapa 2: benefício, matrícula e modalidade
- [x] T4: benefício (conceder, encerrar, na matrícula), isenção da taxa de matrícula e troca de turma, plano e unidade: servidor, contrato, MSW, `GrantBenefitDialog`, `EndBenefitDialog`, `ModalityPickers`, lista e painel de benefícios — cobre CA8, CA9, CA12 — prova: ITs alterados (`BenefitWriteIT`, `EnrollmentConclusionIT`, `EnrollmentsIT`) e `npm test -- benefits students`
- [x] T5: encerrar modalidade e pedido de encerramento exigem texto no "Outro" (D3), `EndModalityDialog` e `PortalRequestDialog` — cobre CA13 — prova: IT de `Enrollments`/`PortalRequests` alterados e `npm test -- EndModalityDialog PortalRequestDialog`

Etapa 3: agenda, pessoas e pedidos
- [x] T6: aula (cancelar, corrigir professor de aula concluída) e dia sem aula (servidor, aviso, `NoClassDayDialog`, `CancelLessonDialog`, `CorrectTeacherDialog`, tela de dias sem aula) — cobre CA10, CA12 — prova: ITs de `LessonWrite` e `NoClassDays` alterados e `npm test -- agenda noClassDays`
- [x] T7: desligar professor, ligar e desligar responsável, recusar pedido do portal e recusar comprovante, com e-mail pelo rótulo — cobre CA11, CA12 — prova: ITs de `TeacherDeactivation`, `StudentGuardians`, `PortalRequests`, `PaymentProofs` alterados e `npm test -- portal-requests payment-proofs teachers`
- [x] T8: histórico do aluno e auditoria mostram o rótulo (`StudentRecords.HistoryEntry`, `RecordGuardians`) e o isolamento entre organizações e perfis nas rotas alteradas — cobre CA4, CA17 — prova: IT de isolamento por rota alterado e `npm test -- students`

Etapa 4: varredura, visual e limpeza
- [x] T9: varredura de campo de motivo sem lista (`grep`), remover `ReasonField` e seu teste, atualizar `OpenApiContractTest` e `ContractRoutesTest` — cobre CA14, CA15 — prova: `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest'`, `npm run lint`, `npm test -- baseComponentClasses telasCanvas`
- [x] T10: e2e das telas mexidas dentro da moldura, quatro estados, 360 px e axe nos dois temas; casos do teste visual das janelas mexidas e só as referências delas regeradas (`-- --update-snapshots -g "<caso>"`) — cobre CA16 — prova: `npm run e2e -- <specs das telas>` e `npm run test:visual:docker -- -g "<telas do item>" --workers=2`

## 6. Decisões

- D1: listas por contexto (códigos em inglês, rótulos em pt-BR), as da issue mais as propostas para o que a issue não lista, todas com `OTHER` por último. Cancelar cobrança: `ENTERED_BY_MISTAKE`, `NOT_OWED`, `AGREEMENT`, `DUPLICATE`. Renegociar: `FINANCIAL_DIFFICULTY`, `INSTALLMENT_AGREEMENT`, `VALUE_CORRECTION`, `DUE_DATE_CHANGE`. Isentar taxa: `PROMOTION`, `RETURNING_STUDENT`, `PARTNERSHIP`, `COURTESY`. Conceder benefício: `ATHLETE_SCHOLARSHIP`, `ACADEMY_TEACHER`, `FAMILY`, `PARTNERSHIP`, `FINANCIAL_SITUATION`, `PROMOTION`. Encerrar benefício: `AGREED_TERM_ENDED`, `CONDITION_CHANGED`. Cancelar aula: `TEACHER_UNAVAILABLE`, `HOLIDAY`, `ACADEMY_EVENT` (já existe). Recesso e dia sem aula: `YEAR_END_BREAK`, `VACATION`, `EVENT`, `MAINTENANCE`, `LOCAL_HOLIDAY`. Recusar comprovante (proposta): `UNREADABLE`, `WRONG_VALUE`, `WRONG_CHARGE`, `NOT_RECEIVED`. Recusar pedido do portal (proposta): `NOT_ELIGIBLE`, `HAS_OVERDUE`, `NO_VACANCY`, `SCHEDULE_CONFLICT`. Corrigir professor de aula concluída (proposta): `WRONG_TEACHER_RECORDED`, `SUBSTITUTE_NOT_RECORDED`. Desligar professor (proposta): `RESIGNED`, `DISMISSED`, `CONTRACT_ENDED`, `LEAVE`. Ligar responsável (proposta): `GUARDIAN_ADDED`, `GUARDIAN_REPLACED`, `DATA_CORRECTION`. Desligar responsável (proposta): `GUARDIAN_REMOVED`, `ADDED_BY_MISTAKE`, `NO_LONGER_RESPONSIBLE`. Trocar turma, plano ou unidade (proposta): `SCHEDULE_CHANGE`, `STUDENT_REQUEST`, `LEVEL_CHANGE`, `PLAN_CHANGE`, `MOVED`. A issue permite ao agente ajustar as listas registrando no PR. Motivo é escolha de produto reversível, então não vai ao dono.
- D2: armazenamento. Opção escolhida: coluna de código nova ao lado de cada coluna de motivo, com o texto antigo mantendo a coluna que já existe (guarda só o texto do "Outro"). Motivo: não perde registro antigo, não exige reescrever consultas e segue o modelo de V26 (RN-AGE-05). Alternativa descartada: mover tudo para uma tabela de motivos (migração grande e risco de dado antigo).
- D3 (muda o comportamento): encerrar modalidade e pedido de encerramento já têm lista com "Outro" mas o texto era opcional e de até 500; passa a ser obrigatório e de 3 a 200 no "Outro", como manda RNF-47. A observação separada (500) continua existindo e opcional. Alternativa: manter o texto opcional (contraria a regra).
- D4 (muda o comportamento): recusar pedido do portal troca a mensagem livre de 3 a 500 ao aluno por motivo da lista (mais texto no "Outro"); o e-mail ao aluno traz o rótulo. Motivo: RNF-47 lista "recusar pedido". Alternativa: manter a mensagem e acrescentar o motivo (duas digitações, contraria a regra).
- D5: código e texto vão por dois campos (`reason`, `reasonText`), como já faz o cancelamento de aula, para a validação ser uma só (`Reasons.validate`). Alternativa descartada: um campo `reason` com texto livre aceito quando não é código (volta ao texto livre sem lista).
- D6: contextos sem função hoje (estornar, inativar aluno, pular etapa, corrigir graduação) não ganham catálogo neste item: criar lista sem uso é código morto e quebraria RNF-57; o catálogo `Reasons` aceita um contexto novo em uma linha, e a lista de cada um já está em RNF-47 e na issue. Se estiver errado: o item que criar a função acrescenta o contexto (impacto pequeno).
- D7: "Relatórios mostram o motivo" (Pronto quando) é atendido pelo painel da cobrança, histórico do aluno, lista de benefícios, aula e dia sem aula e pelos e-mails; as telas de relatório não existem ainda e nascem com o motivo no dado (código e texto já saem da API). Se estiver errado: o relatório de "cancelado no período" (RN-COB-10) agrupa pelo código sem mudar este item.
- Suposição: as tabelas e as restrições citadas na seção Dados (V25, V34, V36, V37, V39, V40, V49, V50) existem com esses nomes; a construção confere antes de escrever a migração e anota qualquer diferença. Se alguma coluna estiver em outra tabela, só o nome muda, não o modelo.

## Construção

Retomada: o código das Etapas 1 a 4 já estava na pasta de trabalho, sem registro. Conferido por leitura do `git status`, grep e testes; nada refeito.

- T1 — `reason/Reasons.java`, `V67__reason_codes.sql`, `AuditEntry`/`AuditService` (`reason_code`), `ReasonsTest` — prova: `mvnw verify -Dtest=ReasonsTest,... -Dit.test=<ITs>` → ReasonsTest 17 ok
- T2 — `ReasonSelect.tsx` (+ teste), `features/reasons/{reasons,reasonLabel}.ts`, pt-BR, vitrine, `docs/design/README.md` — prova: `npm test` → ok
- T3 a T8 — servidor, `docs/openapi.yaml`, MSW (`mocks/reasons.ts`, `handlers.ts`, `noClassDays.ts`) e telas de cobrança, benefício, matrícula, modalidade, aula, dia sem aula, professor, responsável, pedido do portal, comprovante e histórico — prova: 29 ITs alterados do item → 152 testes, 0 falhas
- T9 — `ReasonField` e teste removidos; varredura: `grep ReasonField` em `frontend/src` sem resultado; `OpenApiContractTest` (4) e `ContractRoutesTest` (3) ok; `npm run lint` ok; `baseComponentClasses` e `telasCanvas` dentro do `npm test` ok
- T10 — e2e `agenda, alunos, comprovantes, matricula, portal-pedidos, professores` (`npm run e2e:full -- <specs>`) → 25 passed; referências visuais regeradas das janelas mexidas

Testes do item: `npm run lint`, `npm run typecheck`, `npm run build` ok; `npm test` → 287 arquivos, 3256 testes ok; backend `ReasonsTest`+`OpenApiContractTest`+`ContractRoutesTest` e os ITs alterados (AgendaLessonCancel/Edit, NoClassDay Read/Undo/Write, BenefitEnd/Grant/List, ChargeActionsIsolation, ChargeCancel, ChargePanel, ChargeRenegotiation, NextChargeAdjust/Isolation, ProofBlockDate, PaymentProofController, PaymentProofs, EmailProblems, EnrollmentChanges/Conclusion/EndCharges/End, PortalRequestClosure/Controller/Job/PortalRequestsIT, StudentGuardians, StudentRecord, TeacherDeactivation) → 152 testes, 0 falhas.
Desvios: nenhum. Conferência visual sem `--update-snapshots` fica para a verificação.
Referências visuais: `frontend/visual/referencias/` dos casos aluno-desligar-responsavel, aluno-encerrar-modalidade, aluno-transferir-modalidade, aluno-trocar-plano, aluno-trocar-turma, aula-cancelar, beneficio-conceder, beneficio-encerrar, beneficio-substituir, cobranca-cancelar, cobranca-renegociar, dia-sem-aula-novo, pedido-recusar, pedido-trocar-turma, portal-pedido-encerrar, professor-inativar (4 imagens cada).
Não é do item: nenhum identificado.

## Verificação

### Rodada 1 — OK — 2026-12-01, estado a836296fc1d5c1179258b63dc5157db94f9c5c12

| Critério | Status | Evidência |
|---|---|---|
| CA1, CA2 | PASSOU | `ReasonSelect.test.tsx` dentro de `npm test` (287 arquivos, 3256 testes) |
| CA3, CA4, CA5, CA7 | PASSOU | `ChargeCancelIT`, `ChargeRenegotiationIT`, `ChargePanelIT` + `ReasonsTest`; 144 ITs, 0 falhas |
| CA6, CA8, CA9, CA10, CA11, CA12, CA13 | PASSOU | ITs alterados (benefício, matrícula, agenda, dia sem aula, comprovante, pedido, responsável, professor), 144 testes, 0 falhas |
| CA14 | PASSOU | `grep ReasonField frontend/src`: só o `ReasonSelect` da vitrine; nenhum `ReasonField` restante |
| CA15 | PASSOU | `mvnw test` (179, inclui `OpenApiContractTest` e `ContractRoutesTest`); MSW tests dentro do `npm test` |
| CA16 | PASSOU | e2e das 6 specs: 24 de 25 na 1ª execução; o único que falhou (`agenda` 2026-11-25) passou 2 de 2 sozinho; visual dos 16 casos: 64 passed sem `--update-snapshots` |
| CA17 | PASSOU | `ChargeActionsIsolationIT`, `NextChargeIsolationIT` e demais ITs de isolamento verdes |

Comandos: `npm run lint`, `typecheck`, `build`, `npm test` ok; `mvnw test` 179 ok; ITs do item (`-Dit.test=<todos os alterados>`) 144 ok; `npm run e2e:full -- <6 specs>`; `npm run test:visual:docker -- -g "<16 casos>" --workers=2` 64 ok.
Instáveis: `e2e/agenda.spec.ts` "@critical Coordenador abre a Agenda (2026-11-25)" falhou 1 vez em 3 (timeout em "Editar aula" sob carga das 6 specs em paralelo; sozinho passou 2 de 2). Sugere item de instabilidade ao maestro; não é achado do item.
Achados:
- nenhum obrigatório
- sugestão, código, `Reasons.validate` — o código `END_MODALITY` mantém 5 códigos próprios; ok, só registrar na vitrine se vierem novos.

## Entrega

- O que muda: todo campo de motivo das telas e rotas existentes vira lista do contexto com "Outro" (texto de 3 a 200 caracteres só no "Outro"). O servidor guarda o código do motivo; auditoria, painel da cobrança, histórico do aluno e e-mails mostram o motivo escolhido. Catálogo `reason/Reasons.java`, migração `V67__reason_codes.sql`, componente `ReasonSelect` no front; `ReasonField` removido.
- Verificado: Verificação rodada 1 `OK` (estado a836296fc1d5c1179258b63dc5157db94f9c5c12). Back-end `mvnw test` 179 ok e 144 testes dos ITs do item ok; front `npm test` 3256 ok, lint, typecheck e build ok; e2e de 6 specs (25 de 25 na repetição) e visual de 16 casos (64 ok sem `--update-snapshots`). Depois, correções da entrega (e2e `comunicados` e referências de `vitrine` e `aula-corrigir`), verificadas nas rodadas 2 e 3 (`OK`, estado 95c37452b361e4b04dc08b05343cb916a4eb2f45). Código de produto igual ao da rodada 1.
- Instável, fora do item: `e2e/agenda.spec.ts` "Coordenador abre a Agenda (2026-11-25)" falhou 1 de 3 sob carga paralela; passou 2 de 2 isolado. Registrado como comentário na #736 (instabilidade do e2e sob carga, aberta).
- Limitações: as telas de relatório ainda não existem (D7 do item); estorno, inativação, pular etapa e corrigir graduação saem deste item (RNF-57).
- CI do PR #824 (run 46739361906, commit 75d1ac49), job `e2e` falhou: `e2e/comunicados.spec.ts:8` "Cancelamento de aula com aviso à turma", timeout de 60000 ms; primeira linha do erro: `waiting for getByRole('dialog', { name: 'Cancelar aula' }).getByRole('radio', { name: 'Feriado' })`. Repetiu no retry #1. Causa: este item trocou os motivos do diálogo "Cancelar aula" de radio para option (`ReasonSelect`) e a spec não foi atualizada. Falha do próprio item: volta para `construir --corrigir`. A spec não estava entre as 6 rodadas locais da verificação.
- Instável, CI do mesmo run: `e2e/estado-no-endereco.spec.ts:108` "Professores: filtro, painel, voltar e F5" falhou na 1ª tentativa e passou no retry #1 (`expect(listings.n).toBe(0)` em "fechar o painel não refaz a listagem"). Não é do item por si; fica para a issue de instabilidade do e2e.

### Correção da entrega
- CI `e2e/comunicados.spec.ts:8` falhava porque o diálogo "Cancelar aula" trocou radio por lista (`ReasonSelect`); causa: produto (spec não atualizada; não estava entre as 6 specs da regressão local). Corrigido na spec para `getByLabel("Motivo *", { exact: true }).selectOption("HOLIDAY")`, como em `agenda.spec.ts` — arquivos: `frontend/e2e/comunicados.spec.ts` — prova: `npm run e2e:full -- comunicados.spec.ts estado-no-endereco.spec.ts` → 6 passed (inclui o de professores que falhou 1x no CI e passou no retry).
- Varredura das demais specs por diálogos de motivo: só `alunos`, `comprovantes` e `portal-pedidos` os usam, já verdes na verificação.
- CI pegou o que o local não pegou: spec `comunicados` não estava entre as specs rodadas.

### Rodada 2 — OK — 2026-12-01, estado 7f258827d47ac3147db8a37b43dbf3f02c43fcc6

| Critério | Status | Evidência |
|---|---|---|
| CA1 a CA15, CA17 | PASSOU (mantido da rodada 1) | `git diff --stat a836296f 7f258827`: só `frontend/e2e/comunicados.spec.ts`, `specs/backlog.md` e este arquivo; nenhum código de produto nem teste do item mudou |
| CA16 | PASSOU | e2e `comunicados`, `estado-no-endereco`, `agenda`, `matricula`, `pagamento` (e `portal-agenda` por dependência): 19 passed, inclui `comunicados:8` que falhava no CI |
| Achado da entrega (CI `comunicados.spec.ts:8`) | corrigido | spec usa `getByLabel("Motivo *", { exact: true }).selectOption("HOLIDAY")`; varredura: `radio` restante em `matricula`/`pagamento` não é de motivo |

Comandos: `npm run lint` ok; `npm run typecheck` ok; `npm run e2e:full -- comunicados estado-no-endereco matricula pagamento agenda --workers=2` 19 passed. Backend, `npm test`, build e visual não reexecutados: sem mudança de código de produto desde a rodada 1 (OK, regressão completa); o CI do PR confere.
Instáveis: `estado-no-endereco:108` (Professores) falhou 1x no CI e passou no retry; nesta rodada passou; segue para a issue de instabilidade do e2e.
Achados:
- nenhum obrigatório

### Correção da entrega (2)
- CI do PR #824 (run 46742052418), jobs `visual (1/2)` e `visual (2/2)` falharam: `vitrine` (4 casos: altura 11650 esperada, 11533 recebida; a vitrine ganhou o `ReasonSelect`) e `aula-corrigir` (4 casos; `CorrectTeacherDialog` agora usa `ReasonSelect`). Causa: produto (referências das duas telas mexidas pelo item não foram regeradas; `aula-corrigir` e `vitrine` ficaram fora da lista dos 16 casos). Telas do próprio item, sem violar "Escopo das telas".
- Regeradas: `npm run test:visual:docker -- --update-snapshots -g "vitrine|aula-corrigir" --workers=2` → 13 passed; conferência sem `--update-snapshots` → 13 passed. Só mudaram 8 imagens.
- Referências visuais: `frontend/visual/referencias/` de vitrine-{1440,390}-{claro,escuro} e aula-corrigir-{1440,390}-{claro,escuro}.
- CI pegou o que o local não pegou: casos visuais `vitrine` e `aula-corrigir` fora da lista de casos da verificação.

### Rodada 3 — OK — 2026-12-01, estado 95c37452b361e4b04dc08b05343cb916a4eb2f45

| Critério | Status | Evidência |
|---|---|---|
| CA1 a CA15, CA17 | PASSOU (mantido da rodada 2) | `git diff --stat 7f258827 95c37452`: só 8 PNGs de `frontend/visual/referencias` e este arquivo; nenhum código de produto nem teste mudou |
| CA16 (visual) | PASSOU | `npm run test:visual:docker -- -g "vitrine\|aula-corrigir" --workers=2` sem `--update-snapshots`: 13 passed |
| Achado da entrega 2 (CI `visual`, vitrine e aula-corrigir) | corrigido | 8 referências regeradas só das duas telas do item (`vitrine-{1440,390}-{claro,escuro}`, `aula-corrigir-{1440,390}-{claro,escuro}`); escopo respeitado |

Comandos: `npm run lint` ok; `npm run typecheck` ok; visual 13 passed. Backend, `npm test`, build e e2e não reexecutados: sem mudança de código desde a rodada 2 (regressão completa da rodada 1 vale); o CI do PR confere.
Instáveis: nenhum nesta rodada.
Achados:
- nenhum obrigatório
