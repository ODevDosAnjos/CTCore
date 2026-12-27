# 107 — RF-GRA-03 · Graduar vários alunos

Origem: issue #107, `docs/especificacao/04-modalidades-e-graduacao.md` (RF-GRA-03, RN-GRA-13, e as regras do registro: RN-GRA-05, 06, 10, 11, 14) e canvas `GraduacaoLote.dc.html` (histórico). Branch: `item/107-graduar-varios-alunos`.
Tempos: especificar 9 · construir 17 (2 rodadas) · verificar 25 (regressão 19) (2 rodadas) · entregar 3 (estimado: o início da fase não foi marcado)

## 1. Objetivo

Permitir que a gestão gradue de uma vez vários alunos de uma turma: escolhe a turma, marca os alunos, define para cada um "mais um grau" ou "próximo nível" e grava tudo com a mesma data, o mesmo professor que graduou e a mesma escolha de aviso. Se um registro falhar, nenhum é gravado.

Fora do escopo: pular etapas ou voltar de nível (isso é o registro individual, #106), graduar aluno sem graduação anterior, observação e motivo por aluno, "Correção" (RN-GRA-12), linha do tempo da ficha (#108), exportar e importar.

## 2. Requisitos

- R1: o Coordenador gradua em lote qualquer turma da organização; o Administrador, só turma de unidade dele; Professor, Aluno e Responsável não (RN-GRA-03, mesma regra do registro).
- R2: a tela "Graduar vários alunos" tem a turma, o filtro "Nível atual", a lista de alunos da turma com a graduação atual, a escolha por aluno ("Mais um grau", "Próximo nível" ou "Não graduar") e a graduação que o aluno fica; abaixo, data, professor que graduou e "Avisar os alunos"; o botão diz quantos registros grava ("Registrar 4 graduações") (RF-GRA-03). (D1, D2, D3)
- R3: "Mais um grau" fica indisponível para quem está no grau máximo do nível, e "Próximo nível" para quem está no último nível; "Próximo nível" vale para qualquer grau e leva ao nível seguinte pela ordem com "Nenhum" grau (RN-GRA-06). (D4)
- R4: a data não pode ser futura (no fuso da unidade da turma) nem anterior à da graduação atual de qualquer aluno marcado (RN-GRA-05). (D6)
- R5: o professor que graduou é obrigatório, escolhido entre os professores ativos da modalidade da turma, de qualquer unidade (RN-GRA-14). (D2)
- R6: só entram na lista os alunos com matrícula ativa na modalidade da turma, tendo essa turma como principal, e com graduação anterior; a modalidade tem de estar com graduação ligada (RN-GRA-11). (D3)
- R7: o registro em lote grava tudo ou nada: qualquer falha em qualquer aluno desfaz o lote inteiro e a resposta diz qual aluno e por quê (RN-GRA-13).
- R8: o envio repetido, ou de uma tela desatualizada, não graduar duas vezes: cada item leva a graduação atual vista na tela e é recusado se ela mudou (D5).
- R9: com "Avisar os alunos" marcado, cada aluno tem o selo "Nova" no portal e o e-mail `GRADUATION` (adulto ou responsável financeiro do menor); desmarcado, nenhum dos dois; a marcação já vem pela chave "Avisar o aluno ao registrar graduação" da organização (RN-GRA-10). Falha de envio não desfaz o lote.
- R10: cada graduação do lote grava na auditoria (`student.graduation_registered`, no aluno) e não altera matrícula, mensalidade nem cobrança (RN-GRA-08).
- R11: a tela é uma rota-filha de Graduações (`/graduacao/lote`), dentro da moldura, com os quatro estados, funcionando a partir de 360 px e passando no axe nos dois temas (padrão de rotas e telas). (D1)

## 3. Critérios de aceite

- CA1 (R2, R6, R10): dada uma turma de Jiu-Jitsu com 3 alunos ativos com graduação, quando o Coordenador escolhe "Mais um grau" para dois e "Próximo nível" para um e registra, então a resposta é 201, cada aluno tem uma linha nova em Graduações (anterior = a que tinha, nova = grau seguinte ou o nível seguinte com "Nenhum"), com `registeredBy` a pessoa logada e o professor escolhido, há 3 entradas `student.graduation_registered` na auditoria, e matrícula, plano e cobranças ficam iguais.
- CA2 (R7): dado um lote em que o 3º aluno já está no grau máximo e recebeu "Mais um grau" (ou a data é anterior à graduação atual dele), quando se registra, então a resposta é 400 apontando o aluno (`items[2]`) e **nenhum** aluno, inclusive os dois primeiros, ganha graduação, auditoria ou e-mail.
- CA3 (R3): "Mais um grau" no grau máximo e "Próximo nível" no último nível dão 400 no servidor e aparecem desabilitados na tela, com a razão.
- CA4 (R4): data de amanhã (fuso da unidade da turma, relógio fixo) ou anterior à da graduação atual de qualquer marcado dá 400 em `achievedOn`; a de hoje é aceita; a tela mostra o erro no campo na hora e desabilita o envio.
- CA5 (R5): professor ausente, inativo, de outra modalidade ou de outra organização dá 400 em `teacherId`; sem nenhum professor disponível a tela diz que é preciso cadastrar um na modalidade e não envia.
- CA6 (R6): aluno de outra turma, sem matrícula ativa na modalidade, sem graduação anterior, ou repetido no lote dá 400 no item; turma de modalidade com graduação desligada dá 400 em `classId`; a lista da turma não traz esses alunos (os sem graduação anterior não aparecem, D3).
- CA7 (R8): enviar o mesmo lote duas vezes cria os registros uma vez só: o segundo dá 409 (`CONFLICT`) com o nome do primeiro aluno que mudou; item com graduação atual diferente da informada dá 409 e nada é gravado.
- CA8 (R1): Administrador grava na turma da unidade dele e recebe 404 em turma de fora; Professor, Aluno e Responsável recebem 403, sem sessão 401, turma de outra organização 404. Vale para a consulta da turma e para o registro, e para o filtro no código e a RLS.
- CA9 (R9): marcado, o portal de cada aluno (ou responsável) mostra "Nova" e há um e-mail `GRADUATION` por aluno (menor: responsável financeiro; sem endereço: grava sem e-mail; falha de envio não desfaz); desmarcado, nem selo nem e-mail. A marcação abre pela chave da organização e pode ser mudada.
- CA10 (R2): na tela, "N de M marcados" e o botão "Registrar N graduações" acompanham as marcações; sem nenhuma marcação o botão fica desabilitado; o filtro "Nível atual" mostra só os alunos daquele nível, sem desmarcar os que saíram da vista; "Não graduar" desmarca.
- CA11 (R11, R2): o botão "Graduar vários alunos" aparece em Graduações só para quem tem a permissão; a tela tem os quatro estados (carregando, turma sem alunos graduáveis, erro com tentar de novo, sem permissão), funciona em 360 px, passa no axe nos dois temas, mostra o erro do servidor (inclusive o aluno apontado) e, ao gravar, avisa e volta à lista recarregada.
- CA12 (R11): e2e `@critical` "Graduar vários alunos": a gestão abre pela lista, marca e registra dentro da moldura (inclui 360 px) e o aluno vê o selo "Nova"; `shell.test.ts`, `noInternalAnchors.test.ts` e `routePattern.test.ts` verdes (segue o padrão de rotas e telas).

## 4. Plano técnico

**Banco:** não muda (usa `student_graduation` e a chave `notify_graduation` da #106; sem migração).

**Servidor** (`backend/src/main/java/br/com/ctcore/graduation`):
- `GraduationRegistration.java` (já existe): extrair do `register` o trecho que insere a graduação, grava a auditoria e monta o aviso para um método privado reutilizado pelo lote; o `register` continua igual por fora. Novos métodos `batchContext(who, classId)` e `registerBatch(who, BatchInput, ip)`, ou classe nova `GraduationBatch.java` que reutilize os helpers (`current`, `levels`, `teachers`, `student`, `notify`) tornados package-private — escolha de quem constrói, sem duplicar SQL.
- `GET /api/v1/graduations/batch-context?classId=` → `{class{id,name,unitId}, modality{id,name}, today, notifyDefault, levels[], teachers[], students[{id,name,current{levelId,degree,achievedOn}}]}`. Alunos: `enrollment_modality` `ACTIVE` na modalidade da turma com `primary_class_id = classId`, com graduação atual (`current`), ordenados por nome. `today` no fuso da unidade da turma. Turma fora do alcance (`Plans.reach`) ou de outra organização: 404.
- `POST /api/v1/graduations/batch` `{classId, achievedOn, teacherId, notify, items:[{studentId, fromLevelId, fromDegree, action: NEXT_DEGREE|NEXT_LEVEL}]}` → 201 `{ids:[…]}`. Uma só transação do `OrganizationTransactions` (tudo ou nada), travando as linhas dos alunos em ordem de id (`for update`); de 1 a 200 itens, sem aluno repetido; a ordem do envio é a das mensagens (`items[i]`). O destino sai da ação: `NEXT_DEGREE` = mesmo nível, grau + 1 (recusa no grau máximo); `NEXT_LEVEL` = nível seguinte pela ordem, grau 0 (recusa no último). Nunca pede motivo (o próximo passo é sempre o do RN-GRA-06; `reason` não existe aqui). Falha: `ApiValidationException("items[i]", "<nome>: …")`; atual diferente da informada: `ApiStatusException(CONFLICT)` com o nome. Datas: mesma regra do registro, por aluno. E-mails depois do commit, um por aluno, falha só vira log.
- Rotas em `GraduationListController`; `docs/openapi.yaml` (as duas rotas, esquemas e erros); `ContractRoutesTest` exige a rota no contrato.

**Front** (`frontend/src`):
- `routes.ts`: `sub("graduationBatch", "/graduacao/lote", "graduation", "GRADUATION", { trail: "graduationBatch.trail" })`; `App` registra a tela como irmã de Graduações (modelo de Formulário e tela de lote, ver `features/charges/ChargePreviewPage.tsx` e `components/forms/FormPage.tsx`, rodapé `FormFooter`).
- `features/graduations/GraduationBatchPage.tsx` (a criar) e `useGraduationBatch.ts` (a criar, consulta e envio); `graduationStep.ts` ganha a função `nextOf(levels, current, action)` (espelho do servidor, usada pela tela e pelo MSW); botão "Graduar vários alunos" no `primaryAction` de `GraduationsPage.tsx`. Reaproveita `GraduationBelt`, `Checkbox`, `DateField`, `Field`, `PickSelect`, `Banner`, estados de `components/states`; o filtro "Nível atual" e a turma usam `/graduations/options`.
- `mocks/handlers.ts` (as duas rotas, mesmas validações e perfis; o lote aparece em `/graduations` e no Início do portal), `mocks/graduations.msw.test.ts`, `i18n/pt-BR.json` (`graduationBatch.*`, régua de textos e M1/M2 de `docs/design/textos.md`; sem `#` de issue em comentário do front).
- Casos visuais novos `graduacoes-lote` (lista com marcações); referência de `graduacoes` (botão novo) regerada.

**Segurança:** `Permission.GRADUATION == FULL` em toda rota, alcance por `Plans.reach`, linha do aluno travada, `Clock` injetado, auditoria sem dados sensíveis, organização sempre a da sessão (RLS).

**Telas que este item pode mudar:**
1. Operação › Graduações (`/graduacao`): só o botão novo.
2. Operação › Graduações › Graduar vários alunos (`/graduacao/lote`): tela nova.
3. Portal › Início: só o dado do selo "Nova" (sem mudança visual).

**Riscos:** lote grande segurando travas (limite de 200 itens, ordem fixa das travas evita impasse); o `register` da #106 não pode mudar de comportamento ao extrair o método (os testes de `GraduationRegistrationIT` provam); `GraduationListIT` dá 405 hoje para métodos não previstos, conferir ao acrescentar a rota.

**Tamanho:** cerca de 20 arquivos contáveis; 3 etapas no mesmo item, cada uma com `lint`, `typecheck`, os testes dela verdes e um commit.

## 5. Tarefas

### Etapa 1: servidor

- [x] T1: extrair o insert/auditoria do `register` e criar `batchContext` e `registerBatch` com as duas rotas, OpenAPI e `GraduationBatchIT` — cobre CA1 a CA8 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest='OpenApiContractTest,ContractRoutesTest' -Dsurefire.failIfNoSpecifiedTests=false -Dit.test='GraduationBatchIT,GraduationRegistrationIT,GraduationListIT' -Djacoco.skip=true`
- [x] T2: aviso do lote (selo "Nova" e e-mail por aluno, só se `notify`), com os casos no `GraduationBatchIT` — cobre CA9 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test='GraduationBatchIT,PortalHomeIT' -Djacoco.skip=true`
- [x] T3: registrar D1 a D8 em `docs/especificacao/04-modalidades-e-graduacao.md` (RF-GRA-03, RN-GRA-13) — não cobre critério: o AGENTS.md manda a regra decidida ir para a especificação — prova: `git diff --stat docs/especificacao`

### Etapa 2: tela

- [x] T4: handlers MSW das duas rotas, `nextOf` em `graduationStep.ts` e testes — cobre CA2 a CA8 (mock) e CA9 (mock) — prova: em `frontend/`, `npx vitest run src/mocks/graduations.msw.test.ts src/features/graduations/graduationStep`
- [x] T5: rota `graduationBatch`, `GraduationBatchPage`, botão em Graduações, textos e testes (quatro estados, marcações e contador, filtro de nível, opções desabilitadas com razão, data e professor, erro do servidor com o aluno, axe nos dois temas, permissão) — cobre CA3 a CA5, CA10, CA11 — prova: em `frontend/`, `npx vitest run src/features/graduations src/routes src/test/shell src/i18n`

### Etapa 3: fluxo crítico e visual

- [x] T6: e2e `@critical` "Graduar vários alunos" (inclui 360 px), caso visual `graduacoes-lote` e referências de `graduacoes` e `graduacoes-lote` — cobre CA11, CA12 — prova: em `frontend/`, `npm run e2e -- graduacoes` e `npm run test:visual:docker -- --update-snapshots --workers=2 -g "graduacoes"`

## 6. Decisões

- D1 (muda o comportamento): é tela (rota-filha `/graduacao/lote`, com trilha e rodapé fixo), não janela, porque o canvas é uma tela com migalhas e lista de dezenas de alunos (RNF-59). Entrada: botão "Graduar vários alunos" ao lado de "Registrar graduação" em Graduações. Alternativa: janela, que não comporta a tabela no celular.
- D2 (muda o comportamento): o campo do canvas "Decidido por" é "Professor que graduou", obrigatório e escolhido entre os professores ativos da modalidade, igual ao registro individual (RF-GRA-03 e RN-GRA-14 são mais novos que o texto do canvas). Quem registra é a pessoa logada. Alternativa: campo livre.
- D3 (muda o comportamento): entram na lista só alunos com matrícula ativa na modalidade da turma, com essa turma como principal e com graduação anterior; quem não tem graduação não aparece (não há "mais um grau" sem ponto de partida; a primeira graduação é pelo registro individual). Alternativa: mostrá-los desabilitados com aviso, o que enche a tela de linhas sem ação.
- D4 (muda o comportamento): "Mais um grau" no grau máximo e "Próximo nível" no último nível são recusados (tela e servidor). "Próximo nível" leva ao nível seguinte pela ordem com "Nenhum" grau, qualquer que seja o grau atual (o canvas mostra "Faixa branca · 4 graus" → "Faixa azul"). O lote só faz o próximo passo da RN-GRA-06, por isso nunca pede motivo; pular etapa continua só no registro individual. Alternativa: aceitar pulos com um motivo por aluno.
- D5 (muda o comportamento): cada item leva a graduação atual vista na tela (`fromLevelId`, `fromDegree`) e o servidor responde 409 se ela mudou. Motivo: ação relativa ("mais um grau") não é idempotente como o registro individual, que se defende por recusar a repetição; assim o duplo clique e a tela velha não graduam duas vezes (RNF de operações idempotentes). Alternativa: chave de idempotência, mais código para o mesmo efeito.
- D6 (muda o comportamento): a data segue a RN-GRA-05 por aluno (não futura, não anterior à atual dele); a falha de um aluno recusa o lote (RN-GRA-13). A tela já calcula a data mínima como a maior atual entre os marcados e mostra o erro no campo. Alternativa: pular o aluno com problema, o que contraria "tudo ou nada".
- D7: a turma é obrigatória e única por lote (como no canvas); o "Nível atual" é filtro de tela, e as marcações dos alunos fora da vista são mantidas e contadas ("4 de 31 marcados" é sobre a turma toda). Máximo de 200 alunos por lote (acima disso a turma é recusada com 400, não truncada). Alternativa: desmarcar ao filtrar.
- D8: o aviso do lote é um só ("Avisar os alunos") para todos; já vem marcado pela chave da organização da #106 e pode mudar; o e-mail e o selo seguem as regras do registro individual (D6 da #106).
- D9: a auditoria é a mesma ação do registro, `student.graduation_registered`, uma por aluno, com `batch: true` nos dados novos, para a revisão distinguir; não há entrada única do lote. Alternativa: entrada própria do lote, que esconderia o aluno do histórico dele.
- D10: sem migração, sem recurso a desligar por organização e sem arquivo de notas de versão no repositório; a issue já tem `módulo: graduações`, sem outro módulo e sem `sozinho` (não muda moldura nem componente base).
- Suposição: "turma" é a turma principal da matrícula (`enrollment_modality.primary_class_id`), como na lista da #105; se uma matrícula puder ter várias turmas e o dono quiser listar por todas, a consulta do contexto muda e nada mais.

## Construção

Retomada: o código das etapas 1 e 2 já existia sem marcas; conferido contra o plano e provado de novo.

- T1 — arquivos: `GraduationRegistration.java` (insert extraído, `batchContext`, `registerBatch`), `GraduationListController.java`, `docs/openapi.yaml`, `GraduationBatchIT.java` — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest='OpenApiContractTest,ContractRoutesTest' -Dsurefire.failIfNoSpecifiedTests=false -Dit.test='GraduationBatchIT,GraduationRegistrationIT,GraduationListIT,PortalHomeIT' -Djacoco.skip=true` → BUILD SUCCESS, 28 testes, 0 falhas (GraduationBatchIT 9, GraduationRegistrationIT 7, GraduationListIT 5, PortalHomeIT 7, contrato 7)
- T2 — o aviso (selo e e-mail por aluno, só com `notify`) está no `GraduationBatchIT` (`registers`, `notice`) — prova: mesma execução da T1, que já inclui `PortalHomeIT` → verde
- T3 — `docs/especificacao/04-modalidades-e-graduacao.md` (RF-GRA-03, RN-GRA-13) — prova: `git diff --stat docs/especificacao` → 1 arquivo, 2 linhas alteradas
- T4 — `mocks/handlers.ts`, `mocks/graduations.msw.test.ts`, `graduationStep.ts` (`nextOf`), `graduationStep.test.ts` — prova: `npx vitest run src/mocks src/features/graduations src/routes src/test/shell src/i18n src/test/noInternalAnchors src/test/baseComponentClasses src/test/telasCanvas src/test/tokens` → 78 arquivos, 578 testes verdes
- T5 — `routes.ts`, `App.tsx`, `GraduationBatchPage.tsx`, `useGraduationBatch.ts`, `GraduationsPage.tsx`, `pt-BR.json`, `GraduationBatchPage.test.tsx` — mesma prova da T4; `npm run lint && npm run typecheck` → verdes
- T6 — `e2e/graduacoes.spec.ts` (novo teste `@critical`, com 360 px e o selo "Nova" no portal), `visual/casos.ts` (caso `graduacoes-lote`) — prova: `npm run e2e -- graduacoes` → 4 passed; `npm run test:visual:docker -- -g "graduacoes" --workers=2` → 16 passed (sem `--update-snapshots`, depois de regerar)

Testes do item: back-end e front-end acima, todos verdes.

Desvios:
- Correções feitas nesta sessão: o botão do lote segue a M1 (`Registrar 4 Graduações`, com inicial maiúscula; a régua de textos reprovava a minúscula); o teste do CA10 passou a escolher o professor antes de esperar o botão habilitado (o professor é obrigatório, não vem pré-escolhido); a linha do aluno na tela espremia o nome (select e graduação final agora com largura fixa em telas largas).
- O texto "Registrar 4 graduações" da especificação aparece com a inicial maiúscula na tela, por causa da M1.
- `GraduationBatchPage.tsx` foi reformatado com o Prettier padrão (rodado sem querer pelo `npx`); a formatação é só de estilo e o lint passa.

Referências visuais: criadas `graduacoes-lote-{1440,390}-{claro,escuro}.png`; regeradas `graduacoes-{1440,390}-{claro,escuro}.png` (botão novo no cabeçalho) e `graduacoes-registrar-{1440,390}-{claro,escuro}.png` (é a mesma lista ao fundo da janela, com o botão novo; mudança vinda só do botão).
Visual do CI: a anotar na entrega.
Não é do item: nada.

## Verificação

### Rodada 1 — CORRIGIR_CODIGO — 2026-12-15, estado 9441d31132e8e3f822e8fed4a673bae19dc5b3a6

| Critério | Status | Evidência |
|---|---|---|
| CA1 a CA9 | PASSOU | `GraduationBatchIT` 9 testes, `GraduationRegistrationIT` 7, `GraduationListIT` 5, `PortalHomeIT` 7, contrato 7: verde (28, 0 falhas) |
| CA10, CA3 a CA5 (tela) | PASSOU | `GraduationBatchPage.test.tsx`, `graduationStep.test.ts`, `graduations.msw.test.ts` dentro de `npm test` (340 arquivos, 3925 testes verdes) |
| CA11 | PASSOU | testes da tela (quatro estados, axe, permissão) verdes; visual `graduacoes` 16 de 16 contra as referências commitadas |
| CA12 | PASSOU | e2e `graduacoes` 4 passed (inclui o de lote, 360 px e selo "Nova"); `shell`, `noInternalAnchors`, `routePattern` verdes no `npm test` |

Comandos: `npm run lint && typecheck && build` verde; `npm test` verde; `npm run e2e -- graduacoes` 4 passed; `npm run test:visual:docker -- -g graduacoes --workers=2` 16 passed; `mvnw test` 208 verdes; `mvnw verify -Dtest='OpenApiContractTest,ContractRoutesTest' -Dit.test='GraduationBatchIT,GraduationRegistrationIT,GraduationListIT,PortalHomeIT' -Djacoco.skip=true` 28 verdes.
Instáveis: nenhum.
Achados:
- obrigatório, código, `frontend/src/mocks/graduations.msw.test.ts` linha 129 (teste novo do lote) — esperado: relógio fixo (`vi.setSystemTime`), pelo AGENTS.md "Testes e relógio"; observado: `const today = () => new Date().toISOString().slice(0, 10)` lê a data real; evidência: o diff acrescenta essa linha (a da linha 68 já existia); corrigir: fixar o relógio no teste novo e derivar as datas dele (o handler MSW também usa a data real; fixar com `vi.useFakeTimers({ toFake: ['Date'] })` ou `vi.setSystemTime` no `beforeEach`).
- sugestão, código, `GraduationRegistration.registerBatch` — a data anterior à graduação atual de um aluno é apontada em `achievedOn` (com o nome), não em `items[i]`; o CA2 aceita os dois, mas apontar o item facilitaria a tela.

### Correção da rodada 1
- achado obrigatório (relógio fixo no teste novo do lote) — arquivos: `frontend/src/mocks/graduations.msw.test.ts` (o `describe` do RF-GRA-03 fixa `Date` em 2026-12-15 com `vi.useFakeTimers({ toFake: ["Date"] })` e `vi.setSystemTime`, restaurado no `afterEach`; `today()` e o handler MSW passam a ler esse relógio) — prova: `npx vitest run src/mocks/graduations.msw.test.ts` → 14 testes verdes; `npm run lint && npm run typecheck` → verdes
- sugestão (apontar o item na data anterior à atual) — não feita: achado opcional, CA2 aceita os dois.
- Causa da rodada: `produto` (teste novo sem relógio fixo).

### Rodada 2 — OK — 2026-12-15, estado 1715f81883b6c32b1aee0fb2c301d75917b4c2ae

| Critério | Status | Evidência |
|---|---|---|
| Achado obrigatório da rodada 1 (relógio fixo) | PASSOU | `graduations.msw.test.ts`: `beforeEach` com `vi.useFakeTimers({ toFake: ["Date"] })` e `vi.setSystemTime`, `afterEach` restaura; 14 testes verdes |
| CA1 a CA9 | PASSOU (mantido da rodada 1) | o diff desde a rodada 1 só toca o teste do MSW; back-end inalterado |
| CA10, CA3 a CA5, CA11, CA12 | PASSOU | `npm test` 340 arquivos, 3925 testes verdes (inclui `GraduationBatchPage.test.tsx`, `shell`, `noInternalAnchors`, `routePattern`); e2e e visual mantidos da rodada 1 (nenhum arquivo de tela ou referência mudou) |

Comandos: `npx vitest run src/mocks/graduations.msw.test.ts src/features/graduations` 49 verdes; `npm run lint`, `npm run typecheck`, `npm run build` verdes; `npm test` 3925 verdes.
Instáveis: nenhum.
Achados: nenhum obrigatório. Sugestão (mantida): `registerBatch` aponta data anterior à atual em `achievedOn`, não em `items[i]`.

## Entrega

- **O que muda:** lote de graduações (RF-GRA-03). Nova tela `/graduacao/lote` (rota-filha da lista, com trilha e rodapé fixo), e botão "Graduar vários alunos" ao lado de "Registrar graduação" em Graduações. Entram só alunos com matrícula ativa na modalidade da turma, com essa turma como principal e com graduação anterior. Cada item leva a graduação vista na tela (`fromLevelId`, `fromDegree`); o servidor responde 409 se ela mudou. Lote tudo ou nada (RN-GRA-13), máximo de 200 alunos. Auditoria `student.graduation_registered`, uma por aluno, com `batch: true`. O aviso (selo e e-mail) só sai com `notify`.
- **Como foi verificado:** rodada 2 `OK` (estado `1715f818`). `GraduationBatchIT` 9, `GraduationRegistrationIT` 7, `GraduationListIT` 5, `PortalHomeIT` 7 e contrato 7, todos verdes. `npm test` com 340 arquivos e 3925 testes verdes. e2e `graduacoes` com 4 passed. Visual `graduacoes` 16 de 16 contra as referências commitadas.
- **Decisões que quem lê precisa saber** (seção 6, D1 a D10): tela e não janela (D1); professor obrigatório, igual ao registro individual (D2); só alunos com graduação anterior (D3); "Mais um grau" no máximo e "Próximo nível" no último nível são recusados (D4); cada item leva a graduação vista (D5); data por aluno, e a falha de um recusa o lote inteiro (D6).
- **Limitações:** a sugestão de apontar a data anterior em `items[i]`, e não em `achievedOn`, não foi feita (o CA2 aceita os dois). As referências visuais `graduacoes-{1440,390}-{claro,escuro}` e `graduacoes-registrar-{1440,390}-{claro,escuro}` foram regeradas só pelo botão novo no cabeçalho. As `graduacoes-lote-*` são novas.
- **Regressão local:** não rodada nesta fase. A base não andou desde a verificação (`origin/dev` igual ao `HEAD`), então vale a regressão da verificação, sem falha.
- **Visual do CI:** a anotar no comentário de merge do PR.
