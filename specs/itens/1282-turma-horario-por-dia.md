# 1282 — Turma com horário por dia e sem limite de alunos

Origem: issue #1282. Branch: `item/1282-turma-horario-por-dia`.
Tempos: especificar 0 (plano aprovado antes da construção) · construir 20 · verificar 45 (regressão 45, quase todo o tempo na fila da trava) · entregar 0

As regras novas estão no PR #1262 (commit fa27561a), que ainda não entrou na `dev`. **Este item depende dele**: RN-TUR-01 (um horário por dia) e RN-TUR-02 (retirada: a turma não tem limite) vêm de lá. `docs/especificacao/` não foi editado aqui.

## 1. Objetivo

Cada dia da turma passa a ter o próprio início e término, e a turma deixa de ter limite de alunos (e o aviso de turma cheia).

Fora do escopo: check-in (#1284), aviso de faixa etária (#1281), choque de horário do professor, juntar turmas que a V110 separou por horário e apagar a coluna `capacity`.

## 2. Requisitos

- R1: a criação e a edição de turma aceitam um horário por dia; um item por dia, término depois do início.
- R2: mudar o horário de um dia (ou incluir e retirar dia) apaga e refaz só as aulas futuras daquele dia. As dos outros dias mantêm o `id`. Canceladas à mão, alteradas, com substituto e reabertas em feriado ficam. Nunca duas aulas da turma no mesmo dia. Salvar sem mudar horário não apaga nem cria.
- R3: o e-mail de mudança de horário traz o horário novo inteiro, agrupado por início e término, com "a partir de" num dia mudado.
- R4: em "esta e as seguintes", o horário novo vale só nas aulas cujo dia original tem na turma o mesmo horário do dia da aula editada; professor e data valem para todas.
- R5: a turma não tem capacidade em tela, aviso, contrato, mock, importação nem conta. A coluna do banco fica e a auditoria antiga continua legível.
- R6: tela antiga que ainda envia `capacity` não recebe erro.

## 3. Critérios de aceite

- CA1 (R1): turma com horários diferentes salva, com o nome agrupado (ex.: "Seg e Qua 19h, Sex 20h"); término antes do início, dia repetido e lista vazia dão 400 sem gravar.
- CA2 (R2): mudando só a sexta, segunda e quarta mantêm os mesmos `id`.
- CA3 (R2): no dia mudado e nos outros, cancelada à mão, alterada, com substituto, reaberta em feriado e levada para outra data ficam; uma aula por dia.
- CA4 (R2): salvar sem mudar horário não apaga nem cria; o gerador depois dá zero.
- CA5 (R3): texto agrupado; turma de um horário só com o texto de antes.
- CA6 (R4): trocar só o professor da segunda não muda a hora da sexta; mudar a hora vale só nos dias de mesmo horário.
- CA7 (R5, R6): a resposta não traz `capacity` nem `overCapacity`; enviado, é ignorado; 31 alunos ou mais sem aviso.
- CA8: isolamento entre organizações e perfis nas rotas de turma, com horários por dia.

## 4. Plano técnico

- Servidor: `TrainingClassWrite` (sai a trava "o mesmo horário"), `ClassScheduleChange` (apaga só os dias mudados), `ClassNotices` (horário agrupado), `LessonWrite` ("esta e as seguintes" por dia), `TrainingClasses`, `ClassWarnings`, `EnrollmentConclusion` e `ImportType` (sem capacidade).
- Front: `ClassFormPage` (uma linha por dia), `EditLessonDialog` (linha do resumo), `ClassesPage`, `ClassPanel`, `StepModalities`, `modalityDialogSummary`; `ClassWarnings.tsx` apagado; mock e textos.
- Contrato: `docs/openapi.yaml`. **Sem migração, sem seed, sem rota nova.**

## 5. Tarefas

- [x] Etapa 1: horário por dia no servidor — CA1 a CA6, CA8
- [x] Etapa 2: formulário e mock — CA1
- [x] Etapa 3: retirada da capacidade — CA7
- [x] Etapa 4: visual, e2e e registro

## 6. Decisões

Aprovadas no plano (P1 a P8), todas na opção recomendada. **P1 é decisão do agente, a confirmar pelo dono** (vai como `Decisão do agente:` na issue, com a etiqueta `decidido pelo agente`).

- P1: a RN-AGE-04 diz que o horário "vale para todas". Com horários por dia, isso apagaria a diferença entre os dias. Opções: (a) valer só nos dias de mesmo horário na turma; (b) valer para todas. Escolhida (a).
- P2: marcar um dia copia o horário do dia marcado mais próximo antes dele na semana; sem ele, o próximo depois; sem nenhum, 19:00 às 20:00. Desmarcar e marcar de novo recupera o horário.
- P3: a coluna `training_class.capacity` fica sem uso (tem `default 30`); apagar mudaria o seed e recriaria o banco do staging. A remoção física fica anotada no #1296.
- P4: a rota `class-warnings` fica, só com a faixa etária, mesmo sem uso na tela (a #1281 deve usar).
- P5: no lugar de "18 de 25", "18 alunos". Na tabela de turmas, só o número.
- P6: o e-mail traz o horário inteiro.
- P7: sem aviso de choque de horário do professor.
- P8: turmas separadas pela V110 não são juntadas.
- D9 (construção): turma com um horário só continua como antes em "esta e as seguintes", inclusive nas aulas de dia que já saiu da turma. O plano dizia "só o mesmo dia da semana" para dia retirado; isso vale só em turma com horários diferentes.
- D10 (construção): o texto "Nelas a data e o horário mudam" da janela de edição da aula ficou como está. Em turma com horários por dia ele é impreciso, e a linha nova ("O horário novo vale nos dias da turma que têm este mesmo horário.") explica; mudar o texto mudaria uma referência visual fora dos 10 casos.

### Frase proposta para a RN-AGE-04 (pendência: entra depois do #1262)

Trocar "e o horário vale para todas, mesmo as já trocadas à mão" por:

> e o horário vale para as seguintes cujo dia original tem na turma o mesmo horário do dia da aula editada (turma de um horário só: todas), mesmo as já trocadas à mão; em turma com horários diferentes, a aula editada de um dia que já saiu da turma leva o horário só às seguintes do mesmo dia da semana

No fim da regra, "nelas data e horário mudam" passa a "nelas a data muda (e o horário, nos dias de mesmo horário)".

## 7. Telas que este item pode mudar

Turmas (lista), ficha da turma, Nova e Editar Turma, Nova Matrícula › Modalidades, Trocar Turma, Transferir, matrícula rápida, troca de turma em lote, aprovar pedido de troca de turma e Editar Aula.

## 8. Construção

Um commit por etapa, mais dois de ajuste de teste. Sem Java na máquina: Maven num container JDK 21, sempre pela trava `pesada.sh`. Por decisão do dono, no meio da verificação, os testes locais pararam e o CI do PR roda todos.

Desvios do plano:

- `turma-painel-sem-professor` a 390 px: sem a seção Capacidade a imagem mudou e o "Desativar" continuava destacado pelo mouse do login. `visual/telas.visual.ts` tira o mouse da tela também nesse caso (exceção 1 do "Escopo das telas": causa no próprio teste).
- "0 aluno" apareceria no lugar de "0 de 20": entraram as chaves `_zero` ("0 alunos") no rótulo da turma e no cartão da lista.
- O cartão da lista usa `classes.cardStudents` ("18 alunos"); a tabela mostra só o número.

### Prova (só o que rodou local)

Servidor:

- `verify` com os IT do item (commit a7bccb3d): testes rápidos 382 de 382 (inclui contrato); IT 139, com 1 falha em `AgendaLessonEditIT.followingWithHoursPerDay`, um esperado errado no teste (a sexta já tinha substituto e o mantém). Corrigido em 05e768b9.
- `AgendaLessonEditIT` de novo (commit 5cabc09b): 12 de 12; testes rápidos 382 de 382. O código de produção do servidor não mudou depois da primeira execução.
- Prova de que os testes falham sem a mudança: com o filtro por dia desligado em `ClassScheduleChange` e o horário valendo para todas em `LessonWrite`, `ClassTimeChangeIT` teve 5 falhas em 12 (entre elas `onlyTheChangedDay` e `keptOnAndOffTheChangedDay`, testes 3 e 4 do plano) e `AgendaLessonEditIT`, 3 em 12 (entre elas `followingWithHoursPerDay`, teste 12).

Front (commit 5cabc09b, mais o ajuste do `telas.visual.ts`):

- `npm run lint`, `npm run typecheck`, `npm run build`: sem erro.
- `npm run test:estrutura`: 54 arquivos, 1058 testes.
- `npx vitest related` dos arquivos alterados: 133 arquivos, 2133 testes. Lista do plano mais os testes MSW alterados: 31 arquivos, 696 testes. A rodada anterior (05e768b9) teve falhas em testes que ainda esperavam a capacidade; esta confirmou a correção.
- `npm run e2e:full -- turmas.spec.ts matricula.spec.ts pedidos-aprovar.spec.ts portal-pedidos.spec.ts`: 26 de 26 no commit 05e768b9. No commit final **não rodou local** (não iniciou: `EACCES` em `test-results`, arquivos do container do visual); fica para o CI.

Visual:

- Regerados os 10 casos do plano (38 imagens; `turma-desativar` a 390 px não mudou) e conferidos lado a lado com as anteriores.
- `pedido-aprovar-turma` foi regerado de novo com `--update-snapshots=all` (4 imagens): a diferença de "0 aluno" para "0 alunos" cabe na tolerância de pixels e o Playwright não regravava.
- Conferência sem atualizar no commit 05e768b9: 88 de 88 casos (`turma|pedido-aprovar|aula-editar|aluno-trocar-turma|matricula-`).
- Depois do ajuste do "0 alunos": conferência sem atualizar interrompida com 52 casos aprovados e nenhuma falha; o resto **não rodou local**, fica para o CI.
- `mvnw verify` completo, `test:cov`, `e2e` e a suíte visual inteira: não rodaram local; ficam para o CI.

## 9. Pendências e avisos

- PR #1262 precisa entrar na `dev` antes; depois, aplicar a frase da RN-AGE-04.
- PR #1261 troca `turma-painel-sem-professor` a 390 px e tira o mouse da tela em todos os casos: conflito esperado nas duas imagens e na linha do mouse em `telas.visual.ts`. Na resolução, fica a versão do #1261 do teste e a imagem deste item (sem Capacidade), conferida de novo.
- #1284: `ClassScheduleChange` apaga aula futura do dia mudado; quando houver presença, terá de poupar aula com presença (a janela do check-in abre antes do início). Não resolvido aqui.
- #1281: deve usar a rota `class-warnings`, agora só com a faixa etária.
- Aula levada à mão para outro dia da turma pode conviver com a aula gerada desse dia (o gerador olha o dia original). Comportamento anterior ao item, não mudado.
- A issue mexe também em telas de `alunos` e `pedidos`: faltam essas etiquetas de módulo.
