# 900 — Nova matrícula: aluno só nasce ao concluir, etapas por blocos e modalidades em cascata

Origem: issue #900. Branch: `item/900-nova-matricula-etapas-cascata`.
Tempos: especificar 3 min · construir 102 min (1 correção) · verificar 61 min (regressão 55 min) (2 rodadas) · entregar 2 min

## 1. Objetivo

A "Nova matrícula" passa a gravar tudo de uma vez na conclusão: o aluno novo não nasce mais na etapa 1, o rascunho é guardado e achado pelo CPF, e as etapas Aluno, Modalidades, Resumo e Conclusão ficam reveladas por blocos e em cascata (RF-MAT-01, RN-MAT-24, decisão 54), para quem matricula (Coordenador e Administrador).

Fora do escopo: foto, "Como conheceu" e gênero (entram pela ficha ou pelo portal); parentesco do responsável (está no canvas, não na especificação nem no cadastro); prazo de guarda de rascunho abandonado; apagar alunos já criados por matrículas abandonadas antes deste item; ficha do aluno (#901); limpeza de comprovantes não usados (#335).

## 2. Requisitos

- R1: o rascunho é identificado por organização e CPF, guarda etapa e dados (aluno, responsável, endereço, modalidades, taxa) e não cria aluno, matrícula nem cobrança; "Começar de novo" o apaga sem deixar nada (RN-MAT-24).
- R2: informado o mesmo CPF, "Continuar matrícula" reabre na etapa e com os dados guardados.
- R3: para aluno novo, "Concluir matrícula" cria aluno, responsáveis, matrícula, benefício, graduação de origem e primeira cobrança numa única transação (tudo ou nada) e apaga o rascunho; a unidade de cadastro é a da primeira modalidade (D3).
- R4: rotas novas exigem a permissão de gerir alunos, respeitam o alcance de unidade, isolam organizações e gravam auditoria sem CPF nem conteúdo do rascunho.
- R5: etapa Aluno: CPF primeiro, conferido sozinho; aluno existente aparece num cartão com nome, foto e situação (RN-ALU-06) e um só caminho de avanço na tela (D5).
- R6: etapa Aluno em blocos (R11 das regras de tela): dados (nome, nascimento, contato), responsável só para menor, endereço pelo CEP (RN-MAT-25); nascimento no futuro e e-mail inválido acusam na hora; sem foto, "Como conheceu" nem "Unidade de cadastro".
- R7: responsável já cadastrado mostra "Já cadastrada: nome" e o menor pode usar "Mesmo endereço de [responsável]" (RF-MAT-01) (D6).
- R8: "Adicionar modalidade" abre a cascata Unidade (pulada se houver uma só), Modalidade oferecida nela e ainda não adicionada, Turma que aceita a idade, Plano, Benefício (opcional) e Graduação de origem (opcional); trocar uma escolha limpa as seguintes; "Outros horários" como hoje.
- R9: cada modalidade adicionada é um cartão com a mensalidade, "Alterar" e "Remover"; some o bloco "Até aqui".
- R10: o Resumo mostra tudo o que foi preenchido, com "Alterar" em cada bloco.
- R11: a Conclusão tem texto em linhas curtas, cartões da mesma altura, sem "boleto", e os rótulos "Abrir ficha" e "Voltar aos alunos".
- R12: voltar guarda o que foi preenchido; avançar só com a etapa válida; duplo clique em "Continuar matrícula", "Começar de novo" ou "Concluir matrícula" não duplica nada.

## 3. Critérios de aceite

- CA1 (R1): dado um CPF sem aluno, quando o rascunho é salvo e lido pelo CPF, então volta a mesma etapa e dados e a contagem de `student`, `enrollment` e `charge` não muda.
- CA2 (R1): dado um rascunho, quando é descartado (uma ou duas vezes), então a leitura dá 404 e não resta aluno, matrícula nem cobrança.
- CA3 (R1): dado CPF inválido, etapa desconhecida, dados ausentes ou acima de 64 KB, então 400 e nada é gravado.
- CA4 (R2): dado o rascunho na etapa Modalidades, quando a pessoa sai, volta, informa o CPF e escolhe "Continuar matrícula", então está em Modalidades com os dados do aluno e os cartões, e conclui (jornada e2e).
- CA5 (R3): dado aluno novo válido, quando conclui, então existem um aluno, uma matrícula e a primeira cobrança, a unidade de cadastro é a da primeira modalidade, o rascunho sumiu e o convite sai como hoje (RN-MAT-08).
- CA6 (R3): dado um erro em qualquer parte (plano de outra unidade, turma fora da idade, comprovante exigido ausente), quando conclui, então a resposta é o erro no campo e não existe aluno, matrícula nem cobrança; o rascunho continua.
- CA7 (R3): dado CPF já cadastrado, quando conclui como aluno novo, então 409 `STUDENT_CPF_EXISTS` e nada é gravado; sem CPF, nome e nascimento iguais pedem confirmação (RN-ALU-04).
- CA8 (R4): Professor, aluno e responsável recebem 403 nas rotas novas; Administrador não conclui nem faz prévia em unidade fora do alcance, nem lê o rascunho de aluno existente fora dele (404); organização B não acha, altera nem apaga rascunho de A, nem usa unidade, turma ou plano de A.
- CA9 (R5): dado CPF de aluno existente sem rascunho, então há um cartão com um único botão e o rodapé não mostra "Continuar" nem "Cancelar"; com rascunho, o cartão tem "Continuar matrícula" e "Começar de novo" e nada mais.
- CA10 (R6): os blocos aparecem na ordem, cada um quando o anterior está válido; o de responsável só existe para menor; nascimento futuro e e-mail inválido mostram erro sem clicar em "Continuar"; CPF é obrigatório para adulto e opcional para menor; não há foto, "Como conheceu" nem "Unidade de cadastro"; CEP achado preenche o endereço e CEP não achado deixa digitar.
- CA11 (R7): dado CPF de responsável já cadastrado, então aparece "Já cadastrada: nome"; com aluno dele no alcance, e-mail e celular vazios são preenchidos e "Mesmo endereço de ..." copia o endereço; sem alcance, a rota devolve só o nome.
- CA12 (R8): com uma unidade só o campo Unidade não aparece e ela já vale; cada escolha filtra a seguinte (modalidade pela unidade, turma por modalidade e idade, plano por unidade e modalidade) e trocar uma limpa as de baixo.
- CA13 (R9): "Adicionar" cria o cartão com mensalidade; "Alterar" reabre com os valores; "Remover" tira; "Continuar" só habilita com ao menos um cartão e nenhuma edição aberta; no limite de 10 ativas o botão desabilita; não existe "Até aqui".
- CA14 (R10, R12): o Resumo lista aluno, responsável, endereço, modalidades e cobranças; "Alterar" leva à etapa do bloco e voltar ao Resumo mantém o resto.
- CA15 (R11): a Conclusão não contém "boleto", os dois cartões têm a mesma altura em tela larga e os botões são "Abrir ficha" e "Voltar aos alunos".
- CA16 (R12): duplo clique em "Continuar matrícula", "Começar de novo" e "Concluir matrícula" faz uma operação só e não duplica aluno, matrícula nem cartão (jornada e2e).
- CA17 (R6, R8, R10, R11): as quatro etapas têm carregando, vazio, erro e sem permissão onde carregam dado, funcionam em 360 px, passam no axe nos dois temas e seguem o padrão de rotas e telas.

## 4. Plano técnico

- Dados: migração `V115__enrollment_draft_by_cpf.sql` (usar o próximo número livre da `dev`): recria `enrollment_draft(id uuid pk, organization_id, cpf text not null, step, data jsonb, updated_at, updated_by, unique(organization_id, cpf))`, com RLS forçada e a mesma política da V74; copia da tabela antiga as linhas de aluno com CPF (tirar o `force row level security` de `enrollment_draft` e `student` só durante a cópia e repor) (D2).
- API (contrato em `docs/openapi.yaml`):
  - `GET /api/v1/enrollment-drafts?cpf=` (404 sem rascunho), `PUT /api/v1/enrollment-drafts` (`cpf`, `step`, `data`), `DELETE /api/v1/enrollment-drafts?cpf=` (204, idempotente). Saem as três rotas `/students/{id}/enrollment/draft`. `/students/lookup` continua devolvendo `draftStep`, agora juntando por CPF.
  - `POST /api/v1/enrollments/preview` (`birthDate`, `modalities`, `units`) e `POST /api/v1/enrollments/conclude` (`student`: campos de `StudentInput` sem `registeredUnitId` e `referral`; `modalities`, `units`) para aluno novo; 201 como a conclusão atual.
  - `POST /api/v1/enrollments/origin-proof` (multipart) para aluno novo.
  - `GET /api/v1/guardians/lookup?cpf=` → `name`, e `email`, `phone`, `address` (nulos fora do alcance); 404 sem responsável.
  - `EnrollmentConcluded` ganha `studentId`. As rotas `/students/{id}/enrollment/{preview,conclude,origin-proof,class-warnings}` continuam para aluno existente.
- Servidor:
  - `EnrollmentDrafts`: por CPF (validado com `StudentRegistration.cpf`); CPF de aluno existente exige `students.detail` (alcance), mantém o 409 para quem já tem modalidade ativa e o bloqueio de anonimizado; auditoria com entidade `enrollment_draft` e o `id` do rascunho, nas mesmas ações de hoje; `deleteFor(org, cpf)`.
  - `EnrollmentConclusion`: método para aluno novo que, numa transação, chama `StudentRegistration.clean/insert` (deixam de ser privados; unidade = primeira modalidade) e depois `concludeInside` (mesmo caminho do `StudentQuickRegistration`), envia os e-mails de responsável e do aluno após o commit e trata `DuplicateKeyException` como `StudentRegistration.create`. `compute` e a checagem de idade passam a aceitar aluno ainda inexistente (`Facts` vazio; `Enrollments.checkAges` com data de nascimento).
  - `OriginProof`: envio sem aluno gera chave `origin-proof-new-<uuid>`; `valid` aceita essa chave só na conclusão de aluno novo (D8).
  - `Students.lookup` e `StudentAnonymization` (apagar o rascunho pelo CPF antes de limpar o CPF). `StudentGuardians` ou classe nova ao lado para a consulta de responsável.
- Interface (`frontend/src/features/students/enrollment-wizard/`):
  - `EnrollmentWizardPage`: o aluno passa a ser "novo" (só dados) ou "existente" (id); tira `AssistantSummary`; rascunho pelo CPF; erro do servidor em campo do aluno ou `STUDENT_CPF_EXISTS` volta à etapa 1. `?aluno=` e a janela de Pedidos (`ApprovedFlow`) continuam abrindo em Modalidades.
  - `StepStudent`: sem `createStudent`, foto, referral e unidade; `FormBlock`, `OptionalBlock` (contato de emergência) e `AddressFields` de `components/forms` (#894); cartão do existente/rascunho sem rodapé; `GuardianCard` com a consulta de responsável.
  - `useEnrollmentDraft`: chave CPF; grava também na etapa Aluno (com espera), só depois de haver nome e da escolha "Continuar"/"Começar de novo"; sem CPF não grava.
  - `StepModalities`: cascata com `PickSelect`, `useClassChoices`, `usePlanChoices` (reuso), uma edição aberta por vez e cartões. `ClassWarnings`: aluno novo calcula a lotação pela própria turma escolhida (`activeStudents`, `capacity`); existente usa a rota.
  - `StepSummary` (blocos do aluno e "Alterar"), `StepDone` (textos e alturas), `api.ts`, `types.ts`, `request.ts`, `i18n/pt-BR.json`; apagar `AssistantSummary*`.
  - MSW `src/mocks/handlers.ts` (rotas novas, `mockDrafts` por CPF) e `src/mocks/enrollment-wizard.msw.test.ts`.
- Segurança: permissão e alcance no servidor em toda rota nova; o rascunho tem dado pessoal (mesmo isolamento por RLS, nunca no navegador, nunca em log ou auditoria); a consulta de responsável não entrega contato nem endereço fora do alcance.
- Reuso: `StudentRegistration.insert`, `concludeInside`, componentes de `components/forms`, `PickSelect`, `OtherClasses`, `OriginBlock`, `BenefitBlock`.
- Riscos: `StudentQuickRegistration` e a conclusão de aluno existente usam o mesmo `concludeInside` (ITs deles no CI); testes que usam as rotas antigas de rascunho (`EnrollmentDraftIT`, `EnrollmentAgeRangeIT`, `StudentAnonymizationBase/IT`, `StudentRecordIT`) mudam junto; o e2e de ficha em `matricula.spec.ts` não pode quebrar.

Telas que este item pode mudar: Nova matrícula (quatro etapas), inclusive embutida na janela "Aprovar nova modalidade" de Pedidos. Nenhum componente base muda.

Referências visuais: `matricula-aluno`, `matricula-modalidades`, `matricula-resumo`, `matricula-concluida` (`visual/casos.ts`, ajustando os `passos` à cascata).

## 5. Tarefas

Etapa 1: servidor e contrato. Etapa 2: etapa Aluno e rascunho. Etapa 3: cascata. Etapa 4: Resumo, Conclusão, jornadas e visual. Um commit por etapa; as rotas antigas de rascunho saem na etapa 2, junto com o último uso no front.

- [x] T1: (etapa 1) migração, `EnrollmentDrafts` por CPF com as rotas `/enrollment-drafts`, lookup e anonimização, contrato — cobre CA1, CA2, CA3, CA8 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false "-Dit.test=EnrollmentDraftIT,StudentAnonymizationIT" -Djacoco.skip=true`
- [x] T2: (etapa 1) prévia, conclusão e comprovante de aluno novo, `studentId` na resposta, consulta de responsável, contrato — cobre CA5, CA6, CA7, CA8, CA11 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false "-Dit.test=EnrollmentNewStudentIT" -Djacoco.skip=true` (classe a criar) e `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest'`
- [x] T3: (etapa 2) MSW, `StepStudent` em blocos, cartão do existente e do rascunho, `useEnrollmentDraft` por CPF, guarda de duplo clique, retirada das rotas antigas de rascunho — cobre CA4, CA9, CA10, CA11, CA16 — prova: `cd frontend && npx vitest run src/features/students/enrollment-wizard/StepStudent.test.tsx src/features/students/enrollment-wizard/GuardianCard.test.tsx src/features/students/enrollment-wizard/EnrollmentWizardPage.test.tsx src/mocks/enrollment-wizard.msw.test.ts`
- [x] T4: (etapa 3) `StepModalities` em cascata com cartões, `ClassWarnings` sem aluno, fim de `AssistantSummary` — cobre CA12, CA13 — prova: `cd frontend && npx vitest run src/features/students/enrollment-wizard/StepModalities.test.tsx src/features/students/enrollment-wizard/ClassWarnings.test.tsx`
- [x] T5: (etapa 4) Resumo com "Alterar" e Conclusão — cobre CA14, CA15 — prova: `cd frontend && npx vitest run src/features/students/enrollment-wizard/StepSummary.test.tsx src/features/students/enrollment-wizard/StepDone.test.tsx`
- [x] T6: (etapa 4) jornadas e2e (sair em Modalidades, retomar e concluir; duplo clique), tela dentro da moldura, axe e 360 px; casos visuais da matrícula regerados — cobre CA4, CA16, CA17 — prova: `cd frontend && npm run e2e:full -- matricula` e `npm run test:visual:docker -- --update-snapshots -g "matricula" --workers=2`

## 6. Decisões

Todas são decisão do agente (registrar na issue com `decidido pelo agente` as marcadas).

- D1 (muda o comportamento): menor sem CPF não tem rascunho, porque a RN-MAT-24 identifica o rascunho pelo CPF; a matrícula dele funciona, só não é retomável. Alternativa: chave por nome e nascimento, descartada (colide e não está na regra).
- D2: os rascunhos atuais de aluno com CPF são convertidos; os de aluno sem CPF se perdem (estado temporário, "apagado de verdade" desde a V74; não há produção). Os alunos já criados na etapa 1 ficam como estão.
- D3: unidade de cadastro = unidade da primeira modalidade (texto da issue); a unidade escolhida no menu não pesa.
- D4: rotas novas sem `{id}` para aluno novo; as de aluno existente ficam. Alternativa: criar o aluno oculto e promover, descartada (contraria a RN-MAT-24).
- D5 (muda o comportamento): com o cartão do aluno existente na tela, o rodapé some; a saída é a trilha ou o menu, e trocar o CPF volta ao cadastro. Com rascunho o cartão tem as duas ações que a RN-MAT-24 exige.
- D6 (muda o comportamento): "Já cadastrada" e "Mesmo endereço de" entram porque estão na RF-MAT-01; o endereço é o do aluno mais recente daquele responsável dentro do alcance, e fora do alcance só o nome aparece (minimização, RN-ALU-04). Parentesco não entra.
- D7: as escolhas seguem em listas (`PickSelect`), não nos botões e cartões de rádio do canvas: o canvas é só referência e a lista já traz ocupação e motivo de turma desabilitada. Sem modalidade ainda, a edição já abre.
- D8: comprovante de aluno novo usa chave sem aluno dentro da pasta da organização; o nome é um UUID do servidor. Alternativa: enviar o arquivo junto da conclusão, descartada (muda o anexo com prévia).
- D9 (muda o comportamento): o rascunho de pessoa nova é visível a quem tem a permissão de gerir alunos na organização e sabe o CPF (ele ainda não tem unidade); o de aluno existente segue o alcance. Sem prazo de expiração, como hoje.
- Suposição: a ocupação devolvida por `useClassChoices` basta para o aviso de lotação do aluno novo; se não bastar, a construção pede a lotação à turma em vez de criar rota.

## Construção

- T1 — arquivos: `V115__enrollment_draft_by_cpf.sql`, `EnrollmentDrafts`, `NewEnrollmentController`, `Students`, `StudentAnonymization`, `infra/seed/27-rascunho-matricula.sql`, `docs/openapi.yaml` — prova: `verify -Dit.test=EnrollmentDraftIT,StudentAnonymizationIT` → 4/4 e 6/6; `SeedDataIT` 29/29
- T2 — arquivos: `EnrollmentConclusion`, `OriginProof`, `StudentGuardians`, `StudentRegistration`, `Enrollments`, `ApiExceptionHandler`, `EnrollmentNewStudentIT` — prova: `verify -Dit.test=EnrollmentNewStudentIT` → 5/5; `test -Dtest='OpenApiContractTest,ContractRoutesTest'` → 4/4 e 3/3
- T3 — arquivos: `frontend/src/features/students/enrollment-wizard/{StepStudent,GuardianCard,EnrollmentWizardPage,useEnrollmentDraft,api,types,request}`, `src/mocks/handlers.ts`, `pt-BR.json` — prova: `npx vitest run` (pasta do assistente, MSW, `ApprovedFlow`, `baseComponentClasses`) → 13 arquivos, 113/113
- T4 — arquivos: `frontend/src/features/students/enrollment-wizard/{StepModalities,ClassWarnings}.tsx`; apagados `AssistantSummary*` — prova: a mesma execução acima → passou
- T5 — arquivos: `frontend/src/features/students/enrollment-wizard/{StepSummary,StepDone,EnrollmentWizardPage,types}`, `pt-BR.json` — prova: a mesma execução acima → passou
- T6 — arquivos: `e2e/matricula.spec.ts`, `e2e/pedidos-aprovar.spec.ts`, `visual/casos.ts`, `visual/referencias` — prova: `npm run e2e:full -- matricula pedidos-aprovar` → 9/9; `npm run test:visual:docker -- --update-snapshots` (casos abaixo) → passaram

Testes do item: ITs e testes de contrato acima; `lint` e `typecheck` sem erro; `test:estrutura` 961/961. Não rodaram (ficam para a verificação ou o CI): conferência visual sem `--update-snapshots`, `mvnw test` inteiro, `npm run build`.

Desvios:
- Etapas 2 e 3 num commit só; a etapa 4 em dois commits.
- As rotas antigas de rascunho saíram na etapa 1 (o plano dizia etapa 2).
- Rotas novas em classe própria (`NewEnrollmentController`); a migração altera a tabela no lugar, sem recriá-la; o seed 27 passou a ser o rascunho de um CPF sem aluno.
- O cartão de modalidade adicionada mostra também o aviso de lotação.
- "Concluir Matrícula" passou de `accent` para `primary`: no tema escuro o `accent` dá contraste 3,49 e reprovava o axe (CA17). Componente base não mudou.
- A jornada "matrícula interrompida" (aluno já cadastrado, pela ficha) foi trocada pela jornada da pessoa nova (claro e escuro) e pela de "Começar de Novo"; a retomada de aluno existente fica nos testes de unidade.
- Ajustes causados pelo próprio teste: o e2e afasta o ponteiro antes do axe (o hover ficava sobre o botão); `EnrollmentWizardPage.test.tsx` espera a gravação do rascunho em voo; o IT passou a criar o nível de graduação, para a asserção do comprovante não ser pulada.

Referências visuais: `matricula-aluno`, `matricula-modalidades`, `matricula-resumo`, `matricula-concluida` e `pedido-aprovar-modalidade` (o assistente embutido em Pedidos), cada uma em 1440 e 390, claro e escuro (20 imagens).

Arquivos contáveis: 43 (sem imagens).

Pendências para o dono:
- A variante `accent` do `Button` usa `text-destructive-foreground`: contraste 3,49 no tema escuro e 4,09 no hover claro. Depois deste item só a vitrine a usa; corrigir é mudança de componente base.
- O `AddressFields` consulta o CEP de novo ao montar e pode sobrescrever rua, bairro, cidade e estado digitados (ao voltar de etapa ou com CEP genérico). É comportamento anterior do componente compartilhado.

Não é do item: nada.

### Correção da rodada 1

Causa: `produto`.

- achado 1 (Continuar matrícula na etapa Aluno) — arquivos: `StepStudent.tsx`, `EnrollmentWizardPage.test.tsx` — prova: teste "R2 (issue 900)" → passou
- achado 2 (recusa do servidor sem mensagem) — arquivos: `StepModalities.tsx` (aviso da etapa com todas as mensagens quando não há cartão aberto, porque o campo do servidor não diz a modalidade), `EnrollmentWizardPage.test.tsx` — prova: "CA22: recusa em planId / origin.proofKey" → passaram
- achado 3 (cascata) — arquivos: `StepModalities.tsx`, `StepModalities.test.tsx` — prova: "CA12: trocar o plano ou a turma limpa..." → passou
- achado 4 (estados do cartão adicionado) — arquivos: `StepModalities.tsx` (carregando, erro com Tentar de Novo e sem permissão; erro e sem permissão seguram o "Continuar"), `StepModalities.test.tsx` — prova: "CA17: cartão adicionado com erro 500 / 403" → passaram

Testes do item: `npx vitest run` de `StepModalities`, `EnrollmentWizardPage` e `StepStudent` → 68/68; `npm run lint` e `npm run typecheck` sem erro. Não rodaram nesta correção: e2e e visual (ficam para a verificação; os estados mudados só aparecem com recusa, erro ou sem permissão). Sugestões opcionais da rodada 1 não aplicadas.

## Verificação

### Rodada 1 — CORRIGIR_CODIGO — 23/12/2026, estado 1680e71e3192d2e46c08759f139a0b7d62ffac75

| Critério | Status | Evidência |
|---|---|---|
| CA1, CA2, CA3 | PASSOU | `EnrollmentDraftIT` 4/4 |
| CA4 | PASSOU | e2e "Pessoa nova sai em Modalidades, retoma pelo CPF e conclui" (claro e escuro); a retomada na etapa Aluno falha (achado 1) |
| CA5, CA6, CA7 | PASSOU | `EnrollmentNewStudentIT` 5/5 |
| CA8 | PASSOU | `EnrollmentNewStudentIT`, `EnrollmentDraftIT` |
| CA9, CA10, CA11 | PASSOU | `StepStudent.test.tsx`; `EnrollmentNewStudentIT.guardianLookup` |
| CA12 | NÃO PASSOU | achado 3 |
| CA13 | PASSOU | `StepModalities.test.tsx`, e2e |
| CA14, CA15 | PASSOU | `StepSummary.test.tsx`, `StepDone.test.tsx`; visual `matricula-resumo` e `matricula-concluida` |
| CA16 | PASSOU | e2e (duplo clique em Continuar Matrícula, Concluir e Começar de Novo) |
| CA17 | NÃO PASSOU | achado 4 (360 px e axe nos dois temas passam no e2e) |

Comandos:
- `mvnw -f backend/pom.xml test` → exit 0.
- `mvnw verify -Dit.test=EnrollmentDraftIT,EnrollmentNewStudentIT,StudentAnonymizationIT` → 15/15.
- `npm run lint`, `typecheck`, `build` → sem erro; `test:estrutura` 961/961.
- `npx vitest related <arquivos de src/features/students> src/mocks/enrollment-wizard.msw.test.ts --run` → 110 arquivos, 1797/1797 (18 min, com outros agentes na máquina). `handlers.ts` ficou fora da lista por ser compartilhado.
- `npm run e2e:full -- matricula pedidos-aprovar` → 9/9.
- `npm run test:visual:docker -- -g "matricula|pedido-aprovar-modalidade" --workers=2` → 24/24. Visual por caso: `matricula-aluno`, `matricula-modalidades`, `matricula-resumo`, `matricula-concluida`, `pedido-aprovar-modalidade` e `ficha-aluno-matricula` (1440 e 390, claro e escuro) → passaram.
- Duas provas com teste temporário (criado, rodado e apagado; a árvore não mudou) para os achados 1 e 2: ambas falharam.

Instáveis: nenhum.

Achados:
1. obrigatório, código, `EnrollmentWizardPage.tsx` (`continueDraft`, ramo `pending`) e `StepStudent.tsx` (estado `card`) — esperado (R2, RN-MAT-24): "Continuar Matrícula" reabre na etapa e com os dados guardados; observado: com rascunho de pessoa nova salvo na etapa Aluno (`step: STUDENT`), o clique não muda nada: a etapa continua 0, o `StepStudent` não remonta, o cartão continua na tela e o formulário nunca aparece; a única saída é "Começar de Novo", que apaga os dados. É o caso de quem sai na etapa 1 e o do seed 27; evidência: teste temporário não achou "Nome Completo" depois do clique; corrigir: fechar o cartão ao retomar (como o `onRestart` já faz para `pending`) e cobrir com teste de página para `STUDENT`.
2. obrigatório, código, `StepModalities.tsx` (`AddedCard` não recebe `errors`) com `EnrollmentWizardPage.fail` — esperado: erro de regra do servidor volta à etapa do campo com a mensagem; observado: recusa em `planId` (também `primaryClassId`, `unitId`, `origin.proofKey`, da prévia ou da conclusão) volta a Modalidades com todos os cartões fechados e nenhuma mensagem; pela prévia, "Continuar" repete o ciclo sem explicar. Regressão: antes o cartão aberto mostrava o erro; evidência: teste temporário não achou "plano recusado pelo servidor" na etapa 2; corrigir: mostrar a mensagem no cartão fechado ou reabrir a modalidade recusada (inclusive `proofKey`), com teste.
3. obrigatório, código, `StepModalities.tsx` (`onChange` de Turma e de Plano) — esperado (R8, CA12): trocar uma escolha limpa as seguintes; observado: trocar o Plano não limpa Benefício nem Graduação de origem (`set({ planId: v })`), e trocar a Turma não limpa a Graduação; um desconto em valor maior que o novo plano permanece; corrigir: limpar `benefit` e `origin` nos dois pontos, com teste.
4. obrigatório, código, `StepModalities.tsx` (`AddedCard`) — esperado (CA17, "quatro estados" do AGENTS.md): carregando, erro e sem permissão onde carrega dado; observado: o cartão carrega oferta, turmas e planos e não trata nenhum estado: com erro fica só o título "Modalidade", sem "Tentar de novo", e "Continuar" segue habilitado; evidência: leitura do componente; corrigir: os mesmos estados do `ModalityCard`.
- sugestão, código, `EnrollmentWizardPage.restart` — a falha do `discardDraft` é engolida (`.catch(() => undefined)`).
- sugestão, código, `EnrollmentWizardPage.forget` — ao trocar o CPF depois de retomar rascunho de pessoa nova, as modalidades do anterior ficam.
- sugestão, código, `EnrollmentNewStudentIT` — a criança nascida em 2015 depende do relógio real (vira adulta em 2033); usar data relativa ou `Clock` fixo.
- nota para a entrega: `origin/dev` avançou (#920) depois do ponto de partida da branch.

### Rodada 2 — OK — 23/12/2026, estado b0a2b237e4569da317798dcc48dbe71725eba965

| Critério | Status | Evidência |
|---|---|---|
| CA1, CA2, CA3 | PASSOU | `EnrollmentDraftIT` 4/4 |
| CA4 | PASSOU | e2e de retomada pelo CPF; retomada na etapa Aluno: teste "R2 (issue 900)" (achado 1 corrigido) |
| CA5, CA6, CA7, CA8 | PASSOU | `EnrollmentNewStudentIT` 5/5, `EnrollmentDraftIT` 4/4 |
| CA9, CA10, CA11 | PASSOU | `StepStudent.test.tsx`; `EnrollmentNewStudentIT` |
| CA12 | PASSOU | "CA12: trocar o plano ou a turma limpa..." (achado 3 corrigido) |
| CA13, CA14, CA15 | PASSOU | testes de `StepModalities`, `StepSummary` e `StepDone`; e2e; visual |
| CA16 | PASSOU | e2e de duplo clique |
| CA17 | PASSOU | "CA17: cartão adicionado com erro 500 / 403" (achado 4 corrigido); 360 px e axe no e2e |

Achados da rodada 1: os quatro corrigidos (o 2 pelos testes "CA22: recusa em planId / origin.proofKey"). A mesclagem da `dev` (#920) não teve resolução manual.

Comandos:
- `npm run lint`, `typecheck`, `build` → sem erro; `test:estrutura` 955/955.
- `mvnw -f backend/pom.xml test` → exit 0.
- `mvnw verify -Dit.test=EnrollmentDraftIT,EnrollmentNewStudentIT,StudentAnonymizationIT,SeedDataIT` → 44/44.
- `npx vitest related <18 arquivos de src/features/students e src/mocks/enrollment-wizard.msw.test.ts> --run` em 3 partes (`--shard`) → 108 arquivos, 1778/1778. `handlers.ts` e i18n ficaram fora da lista por serem compartilhados.
- `npm run e2e:full -- matricula pedidos-aprovar` → 9/9.
- `npm run test:visual:docker -- -g "matricula|pedido-aprovar-modalidade" --workers=2` → 24/24. Visual por caso: `matricula-aluno`, `matricula-modalidades`, `matricula-resumo`, `matricula-concluida`, `pedido-aprovar-modalidade` e `ficha-aluno-matricula` (1440 e 390, claro e escuro) → passaram.
- `bash infra/scripts/numeracao.sh` → sem repetição.

Instáveis: nenhum.

Achados:
- sugestão, código, `StepModalities.tsx` (`ModalityCard`) — ao abrir "Alterar", o aviso da etapa some e a recusa em `proofKey` ou `unitId` não aparece no cartão.
- sugestões da rodada 1 seguem abertas (falha de `discardDraft` engolida; modalidades mantidas ao trocar o CPF após retomar pessoa nova; data de nascimento dependente do relógio no `EnrollmentNewStudentIT`).

## Entrega

O que muda: a "Nova matrícula" grava tudo na conclusão. O aluno novo não nasce mais na etapa 1; o rascunho é guardado e achado pelo CPF ("Continuar Matrícula" reabre na etapa certa, com os dados), e as etapas Aluno, Modalidades, Resumo e Conclusão aparecem em blocos e em cascata (RF-MAT-01, RN-MAT-24). Modalidades: trocar o plano ou a turma limpa as escolhas seguintes; cartão adicionado com erro 500 ou 403 mostra o estado; recusa do servidor em `planId`, `primaryClassId`, `unitId` ou `origin.proofKey` volta ao cartão com a mensagem.

Como foi verificado (rodada 2, OK, estado b0a2b237): `lint`, `typecheck`, `build`, `test:estrutura` 955/955, `mvnw test` exit 0, ITs de rascunho, aluno novo, cadastro e seed 44/44, `vitest related` de src/features/students 1778/1778, e2e `matricula` e `pedidos-aprovar` 9/9, visual dos casos da matrícula e de `pedido-aprovar-modalidade` 24/24. Referências visuais: nenhuma regerada nesta entrega.

Decisões: as D1 a D9 e a suposição de ocupação estão na seção "Decisões" acima.

Limitações: sugestões da rodada 1 que não bloqueiam seguem abertas (falha de `discardDraft` engolida em `restart`; modalidades mantidas ao trocar o CPF depois de retomar pessoa nova; `EnrollmentNewStudentIT` depende do relógio real; cartão de modalidade aberto por "Alterar" perde o aviso da etapa). Nota: `origin/dev` trouxe #917 (migração V114) depois do ponto de partida; a mesclagem é feita nesta entrega.

Renumeração: a migração do item virou `V115__enrollment_draft_by_cpf.sql` ao trazer a `dev` (que já usa V114 com #917); o número é o próximo livre da `dev`.
