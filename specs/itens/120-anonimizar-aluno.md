# 120 — RF-LGP-04 · Anonimizar aluno

Origem: issue #120, `docs/especificacao/03-auditoria-e-lgpd.md` (RF-LGP-04, RN-LGP-05, RN-LGP-06, "Pronto quando"), `02-contas-e-acesso.md` (RN-ACE-21), `08-alunos-e-responsaveis.md` (RN-ALU-08, RF-ALU-05) e canvas `AlunoAnonimizar.dc.html` (histórico). Branch: `item/120-anonimizar-aluno`.
Tempos: especificar 25 · construir 55 (3 rodadas) · verificar 22 (regressão 18) (1 rodada) + 32 (regressão 28) (rodada 2) · entregar 3

<!-- Fase 2: especificação. Escrita por `especificar`, que grava só as seções 1 a 6. -->

## 1. Objetivo

A gestão (Coordenador e Administrador, com o alcance da ficha) anonimiza um aluno pela ficha: o menu "⋯" ganha "Anonimizar aluno", que abre a janela do canvas com o resumo do que acontece, a palavra ANONIMIZAR digitada e a senha (RN-ACE-21). Nome, CPF, e-mail, telefone, endereço, nascimento (fica só o ano), foto e contatos viram valores sem identificação, de forma irreversível (RN-LGP-06). Só aluno inativo ou ex-aluno sem débito pode ser anonimizado (RN-LGP-05). Matrícula, cobranças, pagamentos e graduações ficam, sem identificação, e os totais financeiros continuam batendo. Se o aluno tem pedido de exclusão aberto pelo portal (#118), a janela mostra o prazo e o pedido é concluído quando não sobra ficha da conta por anonimizar, saindo do "Precisa de atenção" (#119).

Fora do escopo: apagar o login da conta quando não sobra vínculo (RN-LGP-05, última frase) e anonimizar o Responsável como pessoa; anonimização automática de aula experimental (RN-LGP-07); "Baixar dados do aluno" (#117, feito); alterar registros antigos da auditoria (D5); notas de versão (Novidades é da #175).

## 2. Requisitos

- R1: `GET /api/v1/students/{id}/anonymization-check` devolve o que a janela mostra: nome, `status` (`NONE`, `ACTIVE` ou `FORMER`), data do fim da última modalidade (`formerSince`, quando houver), `activeModalities` (quantidade), `openDebtCents`, o pedido de exclusão aberto da conta (`requestedAt`, `dueAt`) ou nulo, `anonymized` e `canAnonymize`. (RN-LGP-05, D2, D3)
- R2: `POST /api/v1/students/{id}/anonymization` com `confirmation` e o cabeçalho `X-Reauth-Token` (ação `ANONYMIZE_STUDENT`) anonimiza o aluno. A palavra é ANONIMIZAR, sem diferenciar maiúsculas nem espaços nas pontas; senão 400 no campo `confirmation`. Sem token válido, 403 `REAUTH_REQUIRED`. (RN-LGP-06, RN-ACE-21, RNF-26)
- R3: só se anonimiza aluno sem modalidade ativa e sem cobrança `OPEN` ou `IN_REVIEW`; senão 409 `ANONYMIZATION_BLOCKED` com `activeModalities` e `openDebtCents`, e nada muda. A regra é conferida de novo dentro da transação que grava. Aluno já anonimizado: 409 `STUDENT_ANONYMIZED`. (RN-LGP-05, D2)
- R4: a anonimização, numa transação só (tudo ou nada), troca nome (`Aluno anonimizado`), CPF, e-mail, telefone, contato de emergência e foto por nulo ou valor sem identificação, endereço por valor sem identificação, e nascimento por 1º de janeiro do mesmo ano; apaga o arquivo da foto do armazenamento; tira o vínculo com a conta (`account_id` nulo) e com os responsáveis; apaga o rascunho de matrícula; limpa a observação das solicitações do portal do aluno; marca `anonymized_at`. Matrícula, cobranças, pagamentos, comprovantes, graduações e aceites não mudam. (RN-LGP-06, RN-ALU-08, D1, D4, D6)
- R5: depois de anonimizado, o aluno não aparece em busca por nome, CPF, e-mail nem telefone, não gera aviso de maioridade, e a ficha dele não aceita mais alteração (editar dados, foto, responsáveis, matrícula, nova cobrança) nem nova anonimização: 409 `STUDENT_ANONYMIZED`. Lista, ficha e recibos mostram "Aluno anonimizado"; os totais e os relatórios financeiros somam o mesmo. (Pronto quando da `03`, D4)
- R6: grava `student.anonymized` na auditoria (conta, perfil, IP, aluno), sem dado pessoal nem antes e depois do cadastro; se o aluno tinha pedido de exclusão aberto, ele é concluído (`DONE`, `done_at`) quando a conta não tem mais ficha por anonimizar na organização, com `deletion_request.completed` na auditoria. O texto do histórico da ficha mostra os dois eventos em português. (RN-AUD-02, RN-AUD-03, D7)
- R7: as duas rotas valem só para a organização da sessão (RLS e filtro no código); só Coordenador e Administrador, este só com alcance do aluno; Professor, Aluno e Responsável recebem 403; aluno de outra organização ou fora do alcance recebe 404. (D8)
- R8: na ficha, "Anonimizar aluno" entra no "⋯" só para quem pode (RNF-57); a janela segue o canvas: resumo (nome, situação, débito, pedido do portal com prazo), aviso "Não dá para desfazer", campo "Digite ANONIMIZAR" e a senha pelo diálogo de reautenticação; o botão "Anonimizar" só habilita com a palavra certa e sem impedimento; com impedimento, a janela explica o que falta e não oferece o botão. Depois de anonimizar, a ficha mostra o selo "Anonimizado" e sem ações de alteração.
- R9: a janela tem os quatro estados (carregando, erro com nova tentativa, sem permissão, e o vazio como "já anonimizado"), funciona a partir de 360 px, passa no axe nos dois temas, tem os textos em pt-BR e segue o padrão de rotas e telas.
- R10: o OpenAPI e os handlers MSW descrevem as duas rotas, os dois códigos de erro e o campo `anonymizedAt` da ficha.

## 3. Critérios de aceite

- CA1 (R2, R4, R6): dado um ex-aluno adulto sem débito com CPF, e-mail, telefone, endereço, contato de emergência, foto, rascunho e observação em solicitação do portal, quando o Administrador envia ANONIMIZAR com token válido, então responde 200 e a linha do aluno tem nome `Aluno anonimizado`, nascimento em 01/01 do mesmo ano, CPF, e-mail, telefone, emergência e foto nulos, endereço sem identificação, `account_id` nulo, `anonymized_at` preenchido, o arquivo da foto sumiu do armazenamento, o rascunho não existe e a observação da solicitação é nula.
- CA2 (R4, R5): dado o aluno de CA1 com matrícula encerrada, cobranças pagas e pagamentos, quando anonimiza, então as mesmas cobranças e pagamentos continuam ligados a ele, a soma dos valores pagos por unidade e mês não muda e o recibo mostra "Aluno anonimizado".
- CA3 (R5): dado o aluno anonimizado, quando se busca pelo nome, CPF, e-mail ou telefone antigos, então a lista e a busca da matrícula não o trazem; a busca por "Aluno anonimizado" o traz sem dado pessoal.
- CA4 (R3): dado um aluno com modalidade ativa, quando consulta e quando tenta anonimizar, então `canAnonymize` é falso, o POST responde 409 `ANONYMIZATION_BLOCKED` com `activeModalities` e nada muda (token não é consumido).
- CA5 (R3): dado um ex-aluno com cobrança `OPEN` ou `IN_REVIEW`, quando tenta, então 409 `ANONYMIZATION_BLOCKED` com `openDebtCents` igual à soma e nada muda; com só cobrança paga ou cancelada, passa.
- CA6 (R2): dado um corpo com "anonimizar " (minúsculas e espaço), então passa; com "ANONIMIZAR AGORA" ou vazio, então 400 em `confirmation` e nada muda.
- CA7 (R2): dado POST sem `X-Reauth-Token`, com token de outra ação, de outra sessão, vencido ou já usado, então 403 `REAUTH_REQUIRED` e nada muda; com token válido o segundo POST com o mesmo token falha.
- CA8 (R3, R5): dado um aluno já anonimizado, quando o POST se repete, o PUT de dados, a foto, o vínculo de responsável, a matrícula e a cobrança avulsa são tentados, então 409 `STUDENT_ANONYMIZED` em todos.
- CA9 (R4): dado um menor com dois responsáveis, quando anonimiza, então os dois vínculos somem da ficha e o Responsável continua existindo e ligado a outros filhos; um aluno menor anonimizado não gera aviso de maioridade na rotina.
- CA10 (R6): dado o aluno de CA1, então existe uma linha `student.anonymized` com conta, perfil e IP, e nenhum campo do cadastro nem valor antes e depois; o histórico da ficha mostra "Aluno anonimizado" em português.
- CA11 (R6): dado um pedido de exclusão aberto de conta com um só aluno, quando ele é anonimizado, então o pedido fica `DONE` com `done_at`, sai de `deletionRequests` do Início do Coordenador e a auditoria tem `deletion_request.completed`; dada conta com dois filhos, anonimizar um mantém o pedido aberto e anonimizar o segundo o conclui.
- CA12 (R7): dado Professor, Aluno, Responsável e Administrador sem alcance, então 403 (404 para fora do alcance e para aluno de outra organização, nas duas rotas); um IT com duas organizações prova que nada da outra é lido nem alterado, e a RLS recusa a escrita fora do escopo.
- CA13 (R1): dada a consulta de um ex-aluno com pedido do portal aberto, então traz `requestedAt` e `dueAt`; sem pedido, nulo; de aluno que nunca se matriculou, `status` `NONE` e `canAnonymize` verdadeiro.
- CA14 (R8): dada a ficha do ex-aluno, quando abre o "⋯" e escolhe "Anonimizar aluno", então a janela mostra o resumo do canvas; o botão "Anonimizar" fica desabilitado até digitar ANONIMIZAR; ao enviar, pede a senha, anonimiza, avisa por aviso na tela e a ficha passa a mostrar "Aluno anonimizado" com o selo e sem "Editar dados" nem outras ações. Sem permissão ou com Professor, a ação não aparece.
- CA15 (R8): dado aluno com modalidade ativa ou débito, então a janela lista o que falta ("Encerre as modalidades", "Quite ou cancele R$ X") e não mostra o botão.
- CA16 (R9): a janela mostra carregando, erro com "Tentar de novo" e sem permissão; passa no axe nos dois temas e a 360 px; os textos vêm de `pt-BR.json`.
- CA17 (R10): `OpenApiContractTest` e `ContractRoutesTest` passam, e o handler MSW devolve os mesmos campos e códigos.

## 4. Plano técnico

**Dados.** Migração `V95__student_anonymization.sql` (próximo número livre da `dev`; conferir com `numeracao.sh`): `alter table student add column anonymized_at timestamptz;` com índice parcial opcional; `student` já tem RLS e o papel operacional não tem DELETE. A rotina de anonimização só faz `update`, e `delete` do rascunho (`enrollment_draft`, que já tem DELETE) e do vínculo pela função existente `unlink_student_guardian(student, guardian)` (V29, security definer, escopo da organização). Atualizar `notification`? Não muda. Sem outra tabela nova.

**Back-end** (`backend/src/main/java/br/com/ctcore/`):
- `student/StudentAnonymization.java` (a criar, `@Service`, molde `organization/UnitDeactivation`): `check(who, id)` e `anonymize(who, id, confirmation, reauthToken, ip)`. Permissão: `STUDENT_MANAGE` não `NONE` e papel Coordenador ou Administrador (D8); `students.detail(who, id)` dá o 404 de alcance. `anonymize` confere palavra, estado e impedimento numa transação, consome o token fora dela com `CriticalActionGuard.consume(who, CriticalAction.ANONYMIZE_STUDENT, token)` (mesma ordem do `UnitDeactivation`), e depois, numa segunda transação, trava o aluno (`select ... for update`), reconfere (`anonymized_at is null`, sem modalidade ativa, sem cobrança em aberto) e grava.
- A gravação: `update student set name = 'Aluno anonimizado', name_key = 'anonimizado-' || id, birth_date = make_date(extract(year from birth_date)::int, 1, 1), cpf = null, email = null, phone = null, postal_code = '00000000', street/number/district/city/state = '-', complement = null, photo = null, gender = null, referral = null, emergency_* = null, account_id = null, email_problem_at = null, majority_notice_at = null, anonymized_at = now()`; apagar o arquivo da foto pelo armazenamento já usado em `StudentEdit` (método de remoção da foto; dentro do mesmo fluxo, depois do commit para não perder o arquivo se a transação falhar, e falha de apagar o arquivo não desfaz a anonimização, só registra sem dado); `delete from enrollment_draft` do aluno; `update portal_request set note = null, response = null where student_id = :id`; para cada vínculo em `student_guardian` chamar `unlink_student_guardian`; no fim, concluir o pedido de exclusão (D7): juntar antes das mudanças as contas ligadas (`student.account_id` e `guardian.account_id` dos vínculos), e depois, para cada conta com `account_deletion_request` `OPEN` na organização que não tenha mais ficha por anonimizar (predicado `PortalShell.LINKED` com `anonymized_at is null`), `update ... set status = 'DONE', done_at = now()`.
- Auditoria por `AuditService.record` (`student.anonymized`, entidade `student`, unidade `registeredUnitId`, antes e depois `Map.of("anonymized", false/true)`; `deletion_request.completed`, entidade `deletion_request`, sem dado). Nunca nome, CPF ou valor antigo.
- `student/StudentAnonymizationController.java` (a criar, molde `StudentDataExportController`): `GET /api/v1/students/{id}/anonymization-check` e `POST /api/v1/students/{id}/anonymization` (corpo `{confirmation}`, cabeçalho `X-Reauth-Token`, IP de `request.getRemoteAddr()`).
- `api/error/ErrorCode.java`: acrescentar `ANONYMIZATION_BLOCKED` e `STUDENT_ANONYMIZED` (409 os dois); `docs/openapi.yaml` lista de códigos (perto da linha 5446).
- Recusa de escrita em aluno anonimizado: método `Students.requireNotAnonymized(org, id)` chamado em `StudentEdit` (dados e foto), `StudentGuardians` (vincular, editar, desvincular, convidar), `EnrollmentConclusion`/`Enrollments` (nova matrícula e modalidade), `EnrollmentDrafts` (salvar rascunho) e na criação de cobrança avulsa do aluno (achar o ponto no pacote de cobrança na construção).
- Leitura: `StudentRecords.RecordView` ganha `anonymizedAt`; `Students` (lista e ficha) lê `anonymized_at`; `MajorityNoticeJob` e `EmailBounces`/`EmailProblems` ignoram aluno com `anonymized_at` (conferir cada consulta que lê `student.email` ou `birth_date` e acrescentar o filtro); `StudentDataExport` segue como está (devolve os valores sem identificação).
- Texto do histórico: ação `student.anonymized` e `deletion_request.completed` no mapa de textos de auditoria do servidor, se houver (conferir `AuditActions`/equivalente).

**API** (`docs/openapi.yaml`, perto de `/students/{id}/data-export`, linha 3407): as duas rotas, o esquema `StudentAnonymizationCheck`, os erros 400, 403, 404 e 409, e `anonymizedAt` em `StudentRecord`. Handlers MSW em `frontend/src/mocks/handlers.ts` (perto de `/students/{id}/data-export`, linha 6366) com o mesmo contrato e um teste `*.msw.test.ts`.

**Interface** (`frontend/src/features/students/`): `AnonymizeStudentDialog.tsx` (a criar, molde `features/units/DeactivateUnitDialog.tsx` e `features/auth/ReauthDialog.tsx`, ação `ANONYMIZE_STUDENT` já existe no tipo); `StudentRecordPanel.tsx` (item "Anonimizar aluno" no `actions`, só `canEdit`; ficha anonimizada esconde edição e ações e mostra o selo); `useStudentRecord.ts`/`types.ts` (`anonymizedAt`); `RecordHistory.tsx` e `src/i18n/pt-BR.json` (`students.record.anonymize.*`, chaves do histórico, selo, "Aluno anonimizado"); `docs/design/textos-maiusculas.md` já tem `students.record.summary.anonymize`, conferir o uso. Rotas: sem rota nova (a janela abre dentro da ficha, estado local); e2e do fluxo em `frontend/e2e/alunos.spec.ts`. Visual: casos novos em `frontend/visual/casos.ts` (`ficha-aluno-anonimizar` com o passo de abrir a janela, e `ficha-aluno-anonimizado`), dados no MSW.

**Segurança e riscos.** Ação irreversível: a palavra e o token (RN-ACE-21) são conferidos no servidor; o token só é consumido depois de a validação passar, e a segunda transação reconfere o estado (corrida com nova matrícula ou cobrança). Cadastros duplicados por nome e nascimento (`name_key`) não casam com `anonimizado-<id>`. Risco: consulta antiga que lê `student.name`/`cpf`/`email` para outro fim e passa a ver o valor sem identificação (aceito). O arquivo da foto é apagado depois do commit; falha vira registro técnico. Telas que este item pode mudar: ficha do aluno (`ficha-aluno`, `ficha-aluno-acoes`, `ficha-aluno-menor`, `ficha-aluno-*` que abrirem o "⋯"), mais os casos novos; nenhuma outra tela (a ficha do Professor não ganha a ação). Contagem de arquivos contáveis estimada: cerca de 14, só para medir.

## 5. Tarefas

Item em duas etapas, com commit ao fim de cada uma (lint, typecheck e testes do item verdes).

**Etapa 1: servidor.**

- [x] T1: migração `V95__student_anonymization.sql` (coluna `anonymized_at`), `ErrorCode` e `Students.requireNotAnonymized`, ligado nas rotas de escrita listadas; preparação para as demais. Prova: `./backend/mvnw -f backend/pom.xml test -Dtest='StudentAnonymizationTest'` (unitário da palavra de confirmação e do conjunto de placeholders) e a compilação.
- [x] T2: `StudentAnonymization` (check e anonymize), controller, auditoria, conclusão do pedido, filtros de aluno anonimizado nas consultas de maioridade e e-mail e `anonymizedAt` na ficha. Cobre CA1 a CA11, CA13. Prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=StudentAnonymizationIT -Djacoco.skip=true`.
- [x] T3: `StudentAnonymizationIT` completo, com teste de isolamento entre organizações e entre perfis (CA12) e a escrita recusada em aluno anonimizado (CA8). Mesmo comando de T2.
- [x] T4: OpenAPI (rotas, esquema, erros, `anonymizedAt`) e `OpenApiContractTest`, `ContractRoutesTest`. Cobre CA17. Prova: `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest'`.

**Etapa 2: tela.**

- [x] T5: MSW (`handlers.ts`) das duas rotas com impedimento, token e já anonimizado, e `anonymization.msw.test.ts`. Cobre CA17. Prova: `npx vitest run src/mocks/anonymization.msw.test.ts` (de dentro de `frontend/`).
- [x] T6: `AnonymizeStudentDialog` com os quatro estados e o diálogo de senha, textos em `pt-BR.json`, teste de tela com axe nos dois temas e 360 px. Cobre CA14 a CA16. Prova: `npx vitest run src/features/students/AnonymizeStudentDialog.test.tsx`.
- [x] T7: `StudentRecordPanel` (item no "⋯", ficha anonimizada, selo), `RecordHistory` (textos dos dois eventos), tipos. Cobre CA10 (texto), CA14. Prova: `npx vitest run src/features/students/StudentRecordPanel.test.tsx src/features/students/RecordHistory.test.tsx`.
- [x] T8: e2e `@critical` do fluxo na ficha (abrir a janela, digitar, senha, ficha anonimizada, dentro da moldura) em `frontend/e2e/alunos.spec.ts`. Cobre CA14 e o padrão de rotas e telas. Prova: `npm run e2e -- e2e/alunos.spec.ts`.
- [x] T9: casos visuais `ficha-aluno-anonimizar` e `ficha-aluno-anonimizado`, e referências de `ficha-aluno-acoes` regeradas porque o "⋯" ganhou um item. Prova: `npm run test:visual:docker -- --update-snapshots -g "ficha-aluno-anonimiz|ficha-aluno-acoes" --workers=2`, conferindo a imagem de diferença.
- [x] T10: `npx vitest related` dos arquivos alterados, `npm run lint` e `npm run typecheck`; os testes `telasCanvas` e `tokens` que a memória do projeto manda rodar (sem "#NNN" em comentário de front-end, escrever "issue 120").

## 6. Decisões

- D1 (muda o comportamento): "contatos" da RN-LGP-06 são o contato de emergência do aluno e os responsáveis ligados a ele. A ficha perde os dois: a emergência vira nula e os vínculos com responsáveis são desfeitos, mas o Responsável continua existindo (é outra pessoa, com os próprios dados e outros filhos) e as cobranças que ele pagou continuam ligadas a ele. Alternativa descartada: anonimizar também o Responsável, que apagaria dado de quem não pediu.
- D2 (muda o comportamento): "inativo ou ex-aluno" da RN-LGP-05 é o aluno sem modalidade ativa (`NONE` ou `FORMER`, a situação calculada em `Students`); aluno com modalidade ativa não é anonimizado. "Sem débito" é nenhuma cobrança `OPEN` ou `IN_REVIEW`, como no #118 (D4 de lá). A regra vale para toda anonimização, venha de pedido do portal ou não. Alternativa: deixar o Coordenador forçar com motivo, descartada por ir contra a RN-LGP-05.
- D3: a consulta é uma rota própria (`anonymization-check`), como `deactivation-check` da unidade, para a janela abrir já com o resumo sem montar a regra no navegador; o servidor decide em `canAnonymize`.
- D4 (muda o comportamento): o aluno anonimizado continua na lista, na ficha e nos relatórios como "Aluno anonimizado", com `name_key` único e nascimento em 1º de janeiro do ano; endereço obrigatório recebe valor fixo sem identificação em vez de afrouxar o esquema. Ele não aceita mais alteração (409 `STUDENT_ANONYMIZED`) e a volta do mesmo aluno é cadastro novo (RN-MAT-19). O vínculo com a conta de acesso (`account_id`) é desfeito, o que tira o acesso dele ao portal; o login (a conta) não é apagado. Idade e faixa etária passam a sair do 1º de janeiro e podem mudar; aceito, pois a regra pede só o ano.
- D5: a auditoria não é editada (RN-AUD-01): os registros antigos de `student.created` e `student.updated` guardam o nome (e o nascimento) como foram gravados, porque o gatilho de inclusão só deixa apagar por prazo (V90). A anonimização grava só o evento novo, sem dado pessoal. Suposição: se o dono entender que a RN-LGP-06 cobre a auditoria, é um item novo que abre uma exceção no gatilho; sugerido em "Fora do item" abaixo. Os arquivos de comprovante de pagamento (`payment_proof`) e o e-mail já enviado (`email_message`) também ficam: são registro financeiro e envio, e não há como separar o dado pessoal que o arquivo contém. Mesma suposição.
- D6: o que é limpo além da lista da regra, por ser dado do próprio aluno e não financeiro: gênero e origem do cadastro, observação e resposta das solicitações do portal, rascunho de matrícula, aviso de e-mail com problema e de maioridade. Matrícula, graduação, cobrança, pagamento, aceite de termo (conta e IP, que não são o dado do cadastro) ficam: RN-ALU-08 e "o financeiro fica guardado sem identificação".
- D7 (muda o comportamento): o pedido de exclusão (#118) é concluído por este item, quando a conta não tem mais ficha por anonimizar na organização; o login só não é apagado (fora do item). Pedido de conta com vários filhos fica aberto até o último ser anonimizado. Alternativa: concluir ao anonimizar qualquer ficha da conta, descartada porque some do "Precisa de atenção" um pedido que ainda tem dado.
- D8 (muda o comportamento): quem anonimiza é o Coordenador e o Administrador (com o alcance da ficha), os mesmos de "Baixar dados do aluno"; a especificação não nomeia o perfil. Alternativa: só o Coordenador, por ser ação irreversível e o pedido aparecer no Início dele; descartada porque o Administrador que tem o alcance da unidade é quem acerta o débito e encerra a modalidade, e a senha e a palavra já protegem. O dono pode restringir depois mudando uma linha de permissão.
- D9: sem chave "recurso liberado aos poucos" por organização (obrigação da LGPD, como no #117 e no #118) e sem nota de versão (Novidades é da #175). Itens "Pronto quando" da issue que não se aplicam ficam registrados assim na verificação.
- D10: a senha vai pelo token de ação crítica (`ReauthDialog` e `X-Reauth-Token`), porque a RN-ACE-21 lista "anonimizar aluno" e o `CriticalAction.ANONYMIZE_STUDENT` já existe; é diferente do #118, em que a ação não está na lista.

## Construção

- T1 — arquivos: V95__student_anonymization.sql, ErrorCode, messages.properties, Students (requireNotAnonymized, Detail.anonymizedAt), StudentEdit, StudentGuardians, Enrollments, EnrollmentConclusion, EnrollmentDrafts, OneOffCharges — prova: `./backend/mvnw -f backend/pom.xml -o verify -Dit.test=StudentAnonymizationIT ...` → 6 testes, 0 falhas; `bash infra/scripts/numeracao.sh` → OK
- T2 — arquivos: StudentAnonymization, StudentAnonymizationController, StudentRecords (anonymizedAt, histórico), MajorityNoticeJob — prova: `-Dtest='StudentAnonymizationTest,StudentRecordsTest'` → passou; mesmo IT acima
- T3 — arquivos: StudentAnonymizationBase, StudentAnonymizationIT (anonimiza, impedimento, palavra e token, escrita recusada, responsáveis e pedido, acesso/isolamento) — prova: `-Dit.test=StudentAnonymizationIT` → 6 testes, 0 falhas
- T4 — arquivos: docs/openapi.yaml — prova: `-Dtest='OpenApiContractTest,ContractRoutesTest,StudentRecordsTest'` → 8 testes, passou
- T5 — arquivos: frontend/src/mocks/handlers.ts, anonymization.msw.test.ts — prova: `npx vitest run src/mocks/anonymization.msw.test.ts` → 4 testes, passou
- T6 — arquivos: AnonymizeStudentDialog.tsx e .test.tsx, i18n/pt-BR.json — prova: `npx vitest run src/features/students/AnonymizeStudentDialog.test.tsx` → 8 testes, passou (axe claro e escuro a 360 px)
- T7 — arquivos: StudentRecordPanel.tsx, types.ts, pt-BR.json (história), testes StudentRecordPanel, RecordHistory e StudentGuardiansTab — prova: `npx vitest run src/features/students` → passou
- T8 — arquivos: frontend/e2e/alunos.spec.ts — prova: `npm run e2e -- e2e/alunos.spec.ts` → 5 passaram
- T9 — arquivos: frontend/visual/casos.ts e referências — prova: `npm run test:visual:docker -- --update-snapshots -g "ficha-aluno-anonimiz|ficha-aluno-acoes" --workers=2` → gerados
- T10 — prova: `npm run lint` e `npm run typecheck` limpos; `npx vitest related src/mocks/handlers.ts src/features/students/StudentRecordPanel.tsx --run` → 348 arquivos, 4060 testes; `npx vitest run src/test` → 64 testes; telasCanvas419-423 e tokens → 323 testes

Referências visuais: ficha-aluno-acoes (4 arquivos, "⋯" ganhou "Anonimizar Aluno", diferença conferida); ficha-aluno-anonimizar e ficha-aluno-anonimizado (novas, 4 arquivos cada, na ficha da Elisa, ex-aluna sem débito).

Testes do item: StudentAnonymizationTest, StudentAnonymizationIT, StudentRecordsTest, OpenApiContractTest, ContractRoutesTest; anonymization.msw.test.ts, AnonymizeStudentDialog.test.tsx, StudentRecordPanel.test.tsx, RecordHistory.test.tsx, e2e alunos.spec.ts.

Desvios:
- Sem commit por etapa: o commit é da fase de entrega (passo 8 da skill).
- O campo do pedido de exclusão na resposta do check se chama `deletionRequest { requestedAt, dueAt }`.
- `majority_notice_at` não é zerado; o job de maioridade filtra `anonymized_at is null`.
- Dois testes antigos (StudentRecordPanel CA9 e StudentGuardiansTab 893 CA6) procuravam o nome por texto e viram duas ocorrências (trilha e título) com o novo componente montado; passaram a procurar o título (heading nível 1). A asserção é a mesma.
- Menu "⋯" do teste 893 CA2 ganhou o item "Anonimizar Aluno" na lista esperada.

## Verificação

### Rodada 1 — CORRIGIR_CODIGO — 2026-12-16, estado ef5eaa85073d5a23b0cd8282fd726aed9644083b

| Critério | Status | Evidência |
|---|---|---|
| CA1, CA2, CA4 a CA9, CA11, CA12 | PASSOU | `StudentAnonymizationIT` 6 testes, 0 falhas (cobre anonimiza, impedimento, palavra e token, escrita recusada, responsáveis e pedido, acesso e isolamento) |
| CA3, CA10, CA13 | PASSOU | mesmo IT e `StudentRecordsTest`; texto do histórico em `RecordHistory.test.tsx` (suíte inteira do front verde) |
| CA14, CA15 | PASSOU | e2e `@critical Coordenador anonimiza um aluno` e `AnonymizeStudentDialog.test.tsx`/`StudentRecordPanel.test.tsx` (npm test: 348 arquivos, 4060 testes) |
| CA16 | PASSOU | `AnonymizeStudentDialog.test.tsx` (axe nos dois temas, 360 px) |
| CA17 | PASSOU | `mvnw test` completo (218 testes, inclui OpenApiContractTest e ContractRoutesTest) e `anonymization.msw.test.ts` |
| Visual (R9, "Escopo das telas") | NÃO PASSOU | ver achado 1; `ficha-aluno-acoes` e `ficha-aluno-anonimizar` passaram em todos os casos |

Comandos:
- `mvnw test` → 218 testes, 0 falhas; `mvnw verify -Dit.test=StudentAnonymizationIT -Djacoco.skip=true` → 6 testes, 0 falhas; `bash infra/scripts/numeracao.sh` → ok.
- `npm run lint && npm run typecheck && npm run build` → ok; `npm test` → 348 arquivos, 4060 testes, 0 falhas.
- `npm run e2e -- e2e/alunos.spec.ts` → 5 passaram.
- `npm run test:visual:docker -- -g "ficha-aluno" --workers=2` → 42 passaram, 2 falharam (`ficha-aluno-anonimizado` 1440 escuro e 390 claro). Repetido só `-g "ficha-aluno-anonimizado"`: 2 falharam de novo (390 claro e outro do 1440, 74% dos pixels).
Visual: ficha-aluno-acoes → passou (4); ficha-aluno-anonimizar → passou (4); ficha-aluno-anonimizado → falhou (4 de 8 execuções).

Achados:
- obrigatório, código, `frontend/visual/casos.ts` (caso `ficha-aluno-anonimizado`), referências `frontend/visual/referencias/ficha-aluno-anonimizado-*.png` e `AnonymizeStudentDialog.tsx` (`close()` faz `setTick(n+1)`) — esperado: a referência mostra a ficha já anonimizada com o selo, sem a janela, e reproduz sempre; observado: a referência commitada 390 claro foi tirada com a janela "Anonimizar aluno" ainda aberta em carregamento (esqueleto) sobre a ficha anonimizada, e a captura atual (janela fechada) difere em ~74% dos pixels; o resultado alterna entre execuções (primeira rodada falharam 1440 escuro e 390 claro, na segunda 390 claro e mais um do 1440). Causa provável: ao confirmar, `close()` muda a chave (`tick`) e a janela volta ao `LoadingState` enquanto fecha, então o caso captura um estado transitório; evidência: imagens `expected` e `actual` em `frontend/test-results/telas.visual.ts-ficha-aluno-anonimizado-390-claro-visual/`; corrigir: não trocar a chave ao fechar depois de sucesso (reiniciar o estado ao abrir, não ao fechar) ou esperar a janela sumir no caso (passo de espera pelo selo "Anonimizado"/janela fechada), e regerar só as quatro referências `ficha-aluno-anonimizado`, conferindo a imagem; rodar o caso 3 vezes seguidas sem falha.
- sugestão, código, `backend/.../billing/OneOffCharges.java` — a conferência `anonymized_at is not null` foi colada duas vezes seguidas (mesmo `if`); remover uma.

Instáveis: nenhum teste do item além do caso visual acima (tratado como achado).
Sugestões: 1

## Construção (correção)

### Correção da rodada 1
- Achado 1 (visual `ficha-aluno-anonimizado` instável; causa: `produto`/`teste instável`, o caso capturava a janela ainda aberta) — arquivos: `AnonymizeStudentDialog.tsx` (`close()` não troca mais a chave; a chave muda ao abrir, ajuste de estado na renderização), `frontend/visual/casos.ts` (o caso espera o título "Aluno anonimizado" da ficha antes do print), 4 referências `ficha-aluno-anonimizado-*.png` regeradas (janela fechada, selo "Anonimizado", conferido) — prova: `npm run test:visual:docker -- -g "ficha-aluno-anonimiz" --workers=2` 3 vezes seguidas → 8 passaram em todas; `vitest run src/features/students` → 301 passaram
- Sugestão (opcional) — `OneOffCharges.java`: conferência `anonymized_at` duplicada removida — prova: `mvnw -o compile` ok
Testes do item: `npm run lint`, `npm run typecheck`, `npx vitest run src/test` (64) → ok
Tempos: construir +8 (correção, rodada 1)

### Rodada 2 — OK — 2026-12-16, estado 1b7fb60b40c66a0778b4876d76445643254a5916

| Critério | Status | Evidência |
|---|---|---|
| CA1 a CA13 | PASSOU | mantido da rodada 1; `mvnw test` 218 testes, 0 falhas; `StudentAnonymizationIT` 6 testes, 0 falhas (a correção só removeu a conferência duplicada em `OneOffCharges`) |
| CA14 a CA16 | PASSOU | `npm test` 348 arquivos, 4060 testes; e2e `alunos.spec.ts` 5 passaram |
| CA17 | PASSOU | `mvnw test` completo (inclui OpenApiContractTest e ContractRoutesTest) |
| Visual (R9) | PASSOU | `-g "ficha-aluno"` 3 execuções seguidas: 44 passaram em todas (inclui `ficha-aluno-anonimizado`, 8 casos) |

Comandos: `npm run lint`, `typecheck`, `build` ok; os acima.
Achado 1 da rodada 1: corrigido (`close()` não troca mais a chave, caso espera o título; sem falha em 3 execuções). Sugestão da rodada 1 (`OneOffCharges` duplicado): corrigida.
Achados: nenhum. Instáveis: nenhum. Sugestões: 0

## Entrega

Anonimização irreversível de aluno (RF-LGP-04): ação na ficha, para Coordenador ou Administrador, com palavra de confirmação e reautenticação (token de ação crítica, RN-ACE-21). O servidor confere permissão, alcance, palavra, estado e impedimentos (matrícula ativa ou cobrança em aberto) numa transação, consome o token depois da validação e reconfere o estado sob trava na segunda transação. Os dados identificadores vão para `anonimizado-<id>`, a foto é apagada depois do commit, e a ação grava na auditoria sem dado identificador. A ficha anonimizada esconde edição e ações e mostra o selo.

Verificado na rodada 2 (estado `1b7fb60b40c66a0778b4876d76445643254a5916`): `mvnw test` 218 testes; `StudentAnonymizationIT` 6 testes; `npm test` 348 arquivos; e2e `alunos.spec.ts` 5 passaram; visual `ficha-aluno` 3 execuções seguidas sem falha.

Decisões: a janela abre dentro da ficha com estado local (sem rota nova). Cadastros duplicados por nome e nascimento não casam com `anonimizado-<id>` (aceito). Consultas antigas que lessem nome, CPF ou e-mail passam a ver o valor sem identificação (aceito, risco registrado na especificação).

Limitações: nenhuma conhecida.

### Correção da entrega
- CI (job backend) reprovou `StudentRecordTeacherIT.allowedFields`: o campo novo `anonymizedAt` de `RecordView` não estava classificado (R17). Causa: `produto` (teste do item vizinho não atualizado). Decisão do agente: `anonymizedAt` é campo do Professor (a ficha anonimizada precisa mostrar o estado; sai nulo, e some do JSON, em aluno não anonimizado, e não expõe dado pessoal). — arquivos: `backend/src/test/java/br/com/ctcore/student/StudentRecordTeacherIT.java` — prova: `mvnw verify -Dit.test=StudentRecordTeacherIT -Djacoco.skip=true` → 3 testes, 0 falhas.
