# 910 — Turma com um horário só para os dias escolhidos e nome gerado

Origem: issue #910 (Sprint 11.6 · Telas, item P23), RN-TUR-01, RF-TUR-01 a RF-TUR-03, RN-AGE-02 em `docs/especificacao/06-turmas-e-agenda.md` (já com o texto novo) e decisão 63 de `docs/auditoria/decisoes-canvas.md`. Branch: `item/910-turma-horario-unico-nome-gerado`.
Tempos: especificar 8 min · construir 11 min

## 1. Objetivo

A turma passa a ter um horário só (início e término) para todos os dias escolhidos; horário diferente é outra turma. A janela Nova turma e Editar turma pede os dias e um horário, o servidor recusa horários diferentes e as turmas existentes com horários diferentes são separadas, uma por horário, sem perder aluno nem aula. Para Coordenador e Administrador.

Fora do escopo: mudar o formato do contrato de leitura; mudar o horário de uma aula avulsa ou editada à mão; renomear as turmas fictícias antigas do MSW; a lista, a ficha da turma e o portal (continuam mostrando o horário como hoje).

## 2. Requisitos

- R1: A turma tem um início e um término só, iguais em todos os dias escolhidos (um ou mais, sem repetir); o servidor recusa horários diferentes com 400 em `schedule`, na criação e na edição (RN-TUR-01, RF-TUR-03).
- R2: Nova turma e Editar turma pedem os dias da semana e um horário só, no modelo Formulário (RF-TUR-03).
- R3: O nome é gerado no formato "Modalidade · Faixa · Variação · dias hora", como "Jiu-Jitsu · Infantil · Seg, Qua e Sex 18h", mostrado enquanto se preenche (RN-TUR-01, RNF-54).
- R4: Turma ativa existente com horários diferentes é separada em uma turma por horário, mantendo alunos e aulas (issue 910; D1, D2, D3).
- R5: O que já valia continua: mudar o horário refaz só as aulas futuras e mostra o aviso, os feriados e "Avisar a turma" (RN-AGE-02, RF-TUR-03); isolamento, permissão e auditoria como hoje.

## 3. Critérios de aceite

- CA1 (R1, R3): Coordenador cria turma com segunda, quarta e sexta, 18:00 a 19:00, modalidade Jiu-Jitsu e faixa Infantil: 201, três linhas de horário iguais e nome "Jiu-Jitsu · Infantil · Seg, Qua e Sex 18h".
- CA2 (R1, R3): editar os dias ou o horário muda o nome para o formato gerado e refaz as aulas futuras (R5).
- CA3 (R1): POST ou PUT com início ou término diferente entre os dias: 400 no campo `schedule`, nada gravado; o MSW responde igual.
- CA4 (R2): na tela há uma caixa por dia da semana e um campo de Início e um de Término; salvar sem dia marcado mostra "informe ao menos um horário" (texto atual, ajustado para dias); término não posterior ao início mostra o erro de horário; a edição abre com os dias marcados e o horário preenchido.
- CA5 (R4): antes da V110, turma ativa "Qua 17h, Sáb 9h" com um aluno (turma principal), outro com ela como outro horário, aulas nos dois dias, auxiliar e um Recesso só dessa turma. Depois: a original fica com um horário e a nova com o outro, ambas com nome no formato novo, mesma unidade, modalidade, faixa, variação, capacidade, titular e auxiliares; cada aula está na turma do seu dia, sem aula duplicada nem apagada; os dois alunos estão nas duas turmas (a principal não muda); o Recesso cobre as duas.
- CA6 (R4): turma já uniforme não muda (nem nome); turma desativada não é separada.
- CA7 (R4): se o nome gerado na separação já existe em outra turma ativa da unidade, a migração não falha e a turma recebe o sufixo " (2)".
- CA8 (R2, R5): telas a 360 px sem rolagem lateral, axe nos dois temas, dentro da moldura; `SeedDataIT` verde com o seed sem horários diferentes.

## 4. Plano técnico

**Banco.** `backend/src/main/resources/db/migration/V110__class_single_time.sql` (a criar; usar o próximo número livre da `dev`). Sem mudança de esquema: `training_class_schedule` continua com uma linha por dia. Só turmas `ACTIVE` com mais de um par (`starts_at`, `ends_at`):
- fica com o id original o par com mais dias (empate: o de menor dia da semana); cada outro par vira turma nova (`gen_random_uuid()`), copiando os dados e os auxiliares, e recebe as linhas de horário dele;
- aulas: `class_id` passa à turma nova quando `isodow(coalesce(original_date, lesson_date))` é um dos dias dela;
- alunos: em `enrollment_modality_class`, incluir a turma nova para toda matrícula `ACTIVE` que tem a original como principal ou como outro horário;
- `no_class_day_class`: copiar as linhas da original para as novas;
- nome e `name_key` regenerados nas turmas afetadas, com o mesmo SQL da V73; colisão com turma ativa da unidade ganha " (2)" (ou o próximo número) antes do índice único reclamar (as colisões só aparecem com o índice `training_class_unit_name`: calcular o nome final antes de gravar ou recriar o índice depois, como a V73); `raise notice` por turma criada e por sufixo.

**Back-end.** `trainingclass/TrainingClassWrite.slots`: recusar par (início, término) diferente entre os itens. `TrainingClasses.className` e o gerador de aulas não mudam.

**API.** `docs/openapi.yaml`: o formato não muda (`schedule` continua lista `{weekday, startsAt, endsAt}`); só a descrição de criar e editar turma diz que início e término são os mesmos em todos os itens.

**Interface.** `frontend/src/features/classes/ClassFormPage.tsx`: trocar a tabela de linhas e "Adicionar Horário" por caixas de dia (`Checkbox`, rótulo `classes.weekdaysLong.N`, em `fieldset`) e dois `Input type="time"` (Início, Término; nova turma começa em 19:00 e 20:00, D7); o envio monta a mesma lista `schedule`. Ajustar chaves em `src/i18n` (pt-BR) e remover as que sobrarem. `src/mocks/handlers.ts` (validação de turma): mesma recusa. `classText.ts` não muda (lista e ficha ainda mostram desativadas antigas com mais de um horário).

**Seed.** `infra/seed/10-turmas.sql`: a turma 1-4 vira "Jiu-Jitsu · Infantil · Qua 17h" só com quarta (D5); `SeedDataIT` passa de 21 para 20 horários.

**Testes existentes a ajustar.** `TrainingClassWriteIT` (casos com horários diferentes por dia, linhas ~191 e ~307), `ClassFormPage.test.tsx`, `e2e/turmas.spec.ts` (rótulos "Dia do Horário de …" e "Adicionar Horário"), `visual/casos.ts` (caso `turma-editar`: preencher "Término").

**Segurança e isolamento.** Nenhuma rota nova; os testes de perfil e organização de criar e editar turma continuam valendo. A migração cria as turmas com a mesma `organization_id` da original.

**Riscos.** Migração mexendo em aulas e matrículas: coberta pelo CA5 em `MigrationIT`. Não há produção ainda (#192); o efeito real é no staging.

**Telas que este item pode mudar:** Nova turma (`/turmas/nova`) e Editar turma (`/turmas/:id/editar`). Referências: `turma-nova` e `turma-editar`. `turma-titular-inativo` (visão compacta, sem horário) e `turmas` (lista) não devem mudar.

## 5. Tarefas

Etapa 1: servidor e dados

- [x] T1 Recusar horários diferentes em `TrainingClassWrite.slots`, descrever no OpenAPI e ajustar `TrainingClassWriteIT` (CA1, CA2, CA3). Prova: `TrainingClassWriteIT`.
- [x] T2 V110 com a separação e o teste em `MigrationIT` (CA5, CA6, CA7). Prova: `MigrationIT`.
- [x] T3 Seed 10-turmas e contagem no `SeedDataIT` (CA8). Prova: `SeedDataIT`.

Etapa 2: tela

- [x] T4 MSW recusa horários diferentes, com caso em `classes.msw.test.ts` (CA3). Prova: vitest do arquivo.
- [x] T5 `ClassFormPage` com dias e um horário, textos e testes (CA4, CA2, R5). Prova: `ClassFormPage.test.tsx`.
- [x] T6 `e2e/turmas.spec.ts` e caso visual `turma-editar`; regerar só `turma-nova` e `turma-editar` (CA8). Prova: `npm run e2e:full -- turmas.spec.ts`, `npm run test:visual:docker -- --update-snapshots -g "<caso>"` e `npm run test:estrutura`.

## 6. Decisões

- D1 (muda o produto): na separação, a turma original fica com o horário de mais dias (empate: o primeiro da semana); quem a tinha como principal continua com ela como principal e ganha as novas como outro horário, assim ninguém perde dia de treino. Alternativa: escolher a principal por aluno (não há dado para isso).
- D2 (muda o produto): nome repetido na separação ganha " (2)"; a turma segue ativa com alunos e aulas, e a próxima edição gera o nome normal (ou recusa a repetição). Alternativa, como a V73: desativar a turma, o que tiraria as aulas dos alunos.
- D3: turma desativada com horários diferentes não é separada: é histórico, não é editável nem gera aula.
- D4: o contrato mantém a lista de um item por dia e o banco não muda de forma; a regra é a igualdade dos horários. Alternativa (dias + um horário no contrato e nas colunas) mexeria em agenda, portal, matrícula e professores sem mudar o comportamento. Sem restrição no banco: só `TrainingClassWrite` grava horários.
- D5: no seed, a turma 1-4 fica só com quarta 17h, igual ao que a V110 deixa na original; reaplicar o seed não volta a misturar horários.
- D6: a issue pede as referências de Turmas e Nova turma regeradas; a lista não tem mudança visual (os horários fictícios já são uniformes), então só se regera o que de fato mudar. Os nomes fictícios antigos do MSW ficam.
- D7: dias como caixas de marcar; nova turma começa com 19:00 a 20:00, os mesmos valores que "Adicionar Horário" já usava.

## Construção

Etapa 1 (servidor e dados). Prova única das três tarefas: `./backend/mvnw -f backend/pom.xml verify -Dtest='OpenApiContractTest,ContractRoutesTest' -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=TrainingClassWriteIT,MigrationIT,SeedDataIT -Djacoco.skip=true` -> BUILD SUCCESS (contrato 7/7; IT 56/56: TrainingClassWriteIT 15, MigrationIT 12, SeedDataIT 29).

- T1: `TrainingClassWrite.java`, `docs/openapi.yaml`, `TrainingClassWriteIT.java` (caso novo `singleTime`; `create` e `scheduleText` passam a usar horários iguais).
- T2: `V110__class_single_time.sql`, `MigrationIT.java` (`v110ClassSingleTime`).
- T3: `infra/seed/10-turmas.sql`, `SeedDataIT.java` (20 horários).

Etapa 2 (tela). `npm run lint` e `npm run typecheck` sem erros; `npm run test:estrutura` 971/971.

- T4: `src/mocks/handlers.ts`, `src/mocks/classes.msw.test.ts`. `npx vitest run src/features/classes src/mocks/classes.msw.test.ts` -> 84/84.
- T5: `ClassFormPage.tsx`, `ClassFormPage.test.tsx`, `src/i18n/pt-BR.json`. Mesmo comando do T4.
- T6: `e2e/turmas.spec.ts`, `visual/casos.ts`. `npm run e2e:full -- turmas.spec.ts` -> 8/8. `npm run test:visual:docker -- --update-snapshots -g "turma-nova|turma-editar" --workers=2` -> 8/8; regeradas só `turma-nova` e `turma-editar` (1440 e 390, claro e escuro).

Arquivos contáveis: 14.

Desvios:
- V110: em vez de recriar o índice único, as turmas afetadas recebem o id como `name_key` provisório antes de gerar os nomes; o índice nunca sai.
- V110: a turma nova copia todas as colunas com `jsonb_populate_record`, e as linhas de horário mudam de `class_id` (em vez de inserir e apagar).
- A regressão completa não rodou (é da verificação e do CI). O `vitest related` de `handlers.ts` e das chaves de i18n ficou de fora (arquivos compartilhados).
