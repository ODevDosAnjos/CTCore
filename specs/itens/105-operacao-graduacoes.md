# 105 — RF-GRA-01 · Operação › Graduações (lista)

Origem: issue #105 e `docs/especificacao/04-modalidades-e-graduacao.md` (RF-GRA-01, RN-GRA-02, 03, 04, 08, 11). Branch: `item/105-operacao-graduacoes`.
Tempos: especificar 3 · construir 56 (2 rodadas) · verificar 67 (regressão 61, 2 rodadas) · entregar 1

## 1. Objetivo

Dar à gestão (Coordenador e Administrador) a tela Operação › Graduações: as graduações registradas, o resumo do período e os filtros. Inclui o que a nota herdada da issue pede: mensagem própria ao tentar excluir um nível usado por aluno.

Fora do escopo: registrar graduação (#106), em lote (#107), linha do tempo na ficha (#108), exportar e importar, correção e aviso ao aluno, professor que graduou.

## 2. Requisitos

- R1: a gestão vê a lista de graduações com aluno, unidade (só em "Todas as unidades"), modalidade, turma, graduação anterior, nova, data e quem registrou, a criada mais recentemente primeiro (RF-GRA-01, RNF-51). (D1, D2, D3)
- R2: a lista mostra o resumo do filtro inteiro: graduações, novos graus e trocas de faixa (RF-GRA-01). (D4)
- R3: a lista filtra por aluno (busca), modalidade, turma, nível e período da data da graduação (RF-GRA-01).
- R4: não há sugestão de aptidão, progresso, tempo mínimo, contagem de aulas nem sugestão de grau (RN-GRA-02).
- R5: o Coordenador vê todas as unidades; o Administrador, só alunos cuja matrícula naquela modalidade é de uma unidade dele; Professor, Aluno e Responsável não acessam a lista (RN-GRA-03, D5).
- R6: a graduação anterior vem do registro imediatamente antes pela data da graduação, um histórico único por aluno e modalidade, mesmo que a unidade mude (RN-GRA-04).
- R7: nada nesta entrega altera valor de mensalidade, matrícula ou cobrança (RN-GRA-08).
- R8: a lista não cria graduação; o histórico de aluno inativo ou de matrícula encerrada continua listado (RN-GRA-11). (D6)
- R9: excluir um nível usado por graduação de aluno é recusado com mensagem que diz o nível e quantos alunos o usam. (D7)

## 3. Critérios de aceite

- CA1 (R1): dado um aluno com graduação de origem e duas posteriores, quando o Coordenador abre a lista, então vêm só as duas posteriores, cada uma com nível e grau anteriores e novos, data, turma principal da matrícula, unidade e nome de quem registrou; a de origem não é linha.
- CA2 (R1): dada uma modalidade com graduação desligada, quando a lista é consultada, então as graduações dela não vêm e não entram no resumo nem nas opções; religada, voltam.
- CA3 (R2): dado um filtro com um novo grau (mesmo nível, grau maior), uma troca de faixa (nível diferente) e uma primeira graduação sem anterior, então o resumo é graduações 3, novos graus 1, trocas de faixa 1, igual em qualquer página.
- CA4 (R3): quando filtra por nome do aluno (sem acento), modalidade, turma, nível novo ou período (um ou vários valores), então linhas e resumo refletem o filtro; `to` antes de `from`, intervalo acima de 366 dias ou mais de 50 valores dão 400.
- CA5 (R4): a linha da API tem só os campos de CA1 (mais `id`), e a tela não mostra aptidão, progresso nem sugestão.
- CA6 (R5): o Administrador de uma unidade vê só as linhas da unidade dele, também nas opções dos filtros; `unitId` ou `classId` de fora do alcance devolve vazio.
- CA7 (R5): Professor, Aluno e Responsável recebem 403 nas duas rotas, sem sessão 401; outra organização não vê linha nem opção; o Professor que abre `/graduacao` vai ao Início.
- CA8 (R6): dado um registro lançado depois mas com data anterior, e um aluno que mudou de unidade, então a "anterior" de cada linha segue a data da graduação num histórico só.
- CA9 (R7): dado um aluno com mensalidade definida, quando há graduações e a lista é consultada, então matrícula, plano e cobranças ficam iguais e a resposta não traz valor.
- CA10 (R8): dado um aluno com matrícula encerrada, as graduações dele continuam na lista; as rotas de graduações só aceitam GET.
- CA11 (R9): dado um nível usado pela graduação de 2 alunos, quando o Coordenador salva o sistema sem ele, então 400 no campo `levels` com o nome do nível e "2 alunos", a janela mostra a mensagem e nada é gravado; nível sem uso é excluído como antes.
- CA12 (R1, R3): o menu Operação mostra "Graduações"; a tela abre na moldura, tem carregando, vazio, erro e sem permissão, funciona em 360 px, passa no axe nos dois temas, guarda os filtros no endereço, segue a unidade escolhida e a linha abre a ficha do aluno.

## 4. Plano técnico

- Dados: não muda (sem migração). "Anterior" é calculada na consulta com `lag` sobre `student_graduation` particionado por `student_id, modality_id`, ordenado por `achieved_on nulls first, origin desc, created_at, id`; depois se descartam as linhas `origin` e as de modalidade sem `organization_modality.graduation_enabled`. Unidade e turma vêm de um `left join lateral` na `enrollment_modality` do aluno e modalidade (ativa primeiro, senão a mais nova), com `training_class` de `primary_class_id`. O seed 16 já tem graduações que não são de origem.
- API (`docs/openapi.yaml`):
  - `GET /api/v1/graduations`: `q`, `modalityId`, `classId`, `levelId`, `unitId` (listas), `from`, `to`, `page`, `size`. Saída `{items, page, size, total, summary:{graduations, degrees, beltChanges}}`; item `{id, student{id,name}, unit{id,name}|null, modality{id,name}, trainingClass{id,name}|null, previous{name,color,secondaryColor,degree}|null, current{...}, achievedOn, registeredBy}`. Ordem `created_at desc, id desc`.
  - `GET /api/v1/graduations/options`: `unitId` opcional. Saída `{modalities:[{id,name,levels:[{id,name}]}], classes:[{id,name,modalityId}]}`, só modalidades com graduação ligada e turmas no alcance.
  - `PUT /api/v1/modalities/{id}/graduation`: passa a recusar com 400 (`levels`) a exclusão de nível em uso (hoje 409 genérico).
- Interface: rota `graduation` (`/graduacao`) sai de `"off"`; item de menu passa a "Graduações". Tela no modelo de Lista (`ListPage`): `PageHeader`, busca de aluno, `FilterMenu` (modalidade, turma, nível; o nível lista os das modalidades marcadas) com `period`, `ListSummary` com os três totais, `DataTable` (R1: modalidade e turma em colunas separadas), `GraduationBelt` com rótulo "Azul · 2 graus" (anterior ausente: "—"), `RowCard` no celular, linha abre `/alunos/:id`. Sem botão de registrar, graduar vários ou exportar (RNF-57); texto do vazio não cita função futura. Textos em `pt-BR.json`.
- Segurança: exige `Permission.GRADUATION` com `Access.FULL` (Professor tem `READ`: 403); alcance por `Plans.reach(who, unitIds)`, como em `Benefits.list`; filtro por `organization_id` no SQL e RLS. Só leitura, sem auditoria. Resposta sem dado pessoal além do nome.
- Arquivos:
  - a criar: `backend/src/main/java/br/com/ctcore/graduation/Graduations.java` (`list`, `options`) e `GraduationListController.java`; `backend/src/test/java/br/com/ctcore/graduation/GraduationListIT.java`; `frontend/src/features/graduations/GraduationsPage.tsx`, `useGraduations.ts`, `GraduationsPage.test.tsx`; `frontend/src/mocks/graduations.msw.test.ts`; `frontend/e2e/graduacoes.spec.ts`.
  - a alterar: `backend/.../graduation/Graduation.java` (`write`: contar alunos do nível antes do `delete`); `backend/src/test/java/br/com/ctcore/modality/GraduationIT.java`; `docs/openapi.yaml`; `docs/especificacao/04-modalidades-e-graduacao.md` (D1, D6, D7 em RF-GRA-01 e RN-GRA-01); `frontend/src/routes.ts`; `frontend/src/App.tsx` (`screens.graduation`); `frontend/src/i18n/pt-BR.json`; `frontend/src/mocks/handlers.ts` (as duas rotas); `frontend/visual/casos.ts` e `referencias`.
- Reuso: `ListPage`, `PeriodFilter`, `ListSummary`, `GraduationBelt`, `useUnitScope`, `MultiFilter`, `PageRequest`, `Plans.reach`, `Modalities.normalize`, `student.name_key`; `features/benefits/BenefitsPage.tsx` como exemplo de tela. A janela `GraduationDialog` já mostra o erro do campo `levels`: não muda.
- Riscos: o item novo no menu muda as referências visuais com o grupo Operação aberto (regerar e conferir caso a caso); testes de menu e de rotas (`buildMenu.test.ts`, `shell.test.ts`, `routePattern.test.ts`, `e2e/menu-*.spec.ts`) podem esperar o item fora do menu; a lista fica vazia em uso real até a #106.

Telas que este item pode mudar:
- Operação › Graduações (nova).
- Menu lateral (item novo no grupo Operação): referências de Agenda, Turmas, Pedidos, Comunicados, Feriados e Recessos, seus painéis e janelas, `moldura-painel-grupo` e os casos com o menu inteiro aberto.
- Configurações › Organização › Modalidades, janela Graduação: só a mensagem de erro nova, sem mudança visual de referência.

## 5. Tarefas

### Etapa 1: servidor e contrato

- [x] T1: rotas `GET /graduations` e `/graduations/options` (`Graduations`, `GraduationListController`), OpenAPI e `GraduationListIT` (linhas, anterior, resumo, filtros, alcance, perfis, isolamento, sem efeito em valores) — cobre CA1 a CA10 (servidor) — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=GraduationListIT -Djacoco.skip=true` e `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest'`
- [x] T2: recusar a exclusão de nível em uso em `Graduation.write`, com a descrição no OpenAPI — cobre CA11 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=GraduationIT -Djacoco.skip=true`
- [x] T3: registrar D1, D6 e D7 em `docs/especificacao/04-modalidades-e-graduacao.md` — não cobre critério: o AGENTS.md manda a regra decidida ir para a especificação — prova: `git diff --stat docs/especificacao`

### Etapa 2: tela

- [x] T4: handlers MSW das duas rotas (mesmas regras de perfil, filtro e resumo) e teste — cobre CA3, CA4, CA6, CA7 (mock) — prova: em `frontend/`, `npx vitest run src/mocks/graduations.msw.test.ts`
- [x] T5: `GraduationsPage`, rota, menu, textos e teste (quatro estados, axe nos dois temas, filtros no endereço, unidade escolhida, clique na linha) — cobre CA1, CA5, CA12 — prova: em `frontend/`, `npx vitest run src/features/graduations src/features/permissions src/components/layout`
- [x] T6: e2e da tela dentro da moldura (inclui 360 px e Professor indo ao Início) e, no teste visual, o caso `graduacoes`; gerar a referência dele e regerar as afetadas pelo menu, listando quais mudaram — cobre CA7, CA12 — prova: em `frontend/`, `npm run e2e -- graduacoes` e `npm run test:visual:docker -- --update-snapshots --workers=2`

## 6. Decisões

- D1 (muda o comportamento): a graduação de origem não é linha da lista nem entra no resumo; aparece como "anterior" da seguinte (e na ficha, #108). Motivo: é o ponto de partida informado na matrícula, não uma graduação feita no período. Alternativa: listar com selo "de origem".
- D2 (muda o comportamento): "Turma" e "Unidade" são as da matrícula atual do aluno naquela modalidade (turma principal; matrícula encerrada: a última), e o filtro de turma usa o mesmo. Motivo: a turma da época não é guardada. Alternativa: coluna nova gravada no registro.
- D3: graduações de modalidade com graduação desligada não aparecem (RN-GRA-01: os dados ficam, mas saem das telas).
- D4 (muda o comportamento): novos graus = mesmo nível com grau maior; troca de faixa = nível diferente; sem anterior conta só em "graduações". Sem filtro de período o resumo cobre tudo, e a tela abre sem período (o canvas mostra "últimos 3 meses", que os atalhos da RNF-51 não têm).
- D5 (muda o comportamento): o Professor não tem esta tela nem a rota. A consulta dele (RN-GRA-03) é a faixa atual nas turmas e no Início, que já existe, e a ficha (#108). Motivo: a moldura do Professor não tem Operação (#789). Alternativa: lista restrita às turmas dele.
- D6 (muda o comportamento): a RN-GRA-11 (não graduar modalidade bloqueada nem aluno inativo) vale no registro (#106/#107); aqui o histórico continua visível e não há escrita. Alternativa: esconder o histórico de inativos.
- D7 (muda o comportamento): nível usado por graduação de aluno não pode ser excluído; a mensagem diz o nível e o número de alunos (nota P2 da issue). Alternativa: permitir e apagar ou remapear o histórico, contra a RN-GRA-12.
- D8: a ordem é pela criação (RNF-51), não pela data da graduação.
- D9: a issue leva `sozinho` (item novo no menu muda a moldura) e `módulo: configurações` (a recusa de D7 aparece na janela de graduação).
- D10: não há arquivo de notas de versão no repositório e a issue não pede recurso desligado por organização: nada a fazer nos dois itens do "Pronto quando".

## Construção

- T1: `Graduations.java`, `GraduationListController.java`, `GraduationListIT.java`, `docs/openapi.yaml` · `verify -Dit.test=GraduationListIT,GraduationIT` e `test -Dtest='OpenApiContractTest,ContractRoutesTest'` · passou (GraduationListIT 5/5; contrato 7/7).
- T2: `Graduation.java`, `GraduationIT.java`, `docs/openapi.yaml` · mesmo `verify` · passou (GraduationIT 8/8).
- T3: `docs/especificacao/04-modalidades-e-graduacao.md` · `git diff --stat docs/especificacao` · 1 arquivo, 3 linhas.
- T4: `mocks/handlers.ts`, `mocks/graduations.msw.test.ts` · `npx vitest run src/mocks/graduations.msw.test.ts` · passou (4/4).
- T5: `features/graduations/{GraduationsPage.tsx,useGraduations.ts,GraduationsPage.test.tsx}`, `routes.ts`, `App.tsx`, `pt-BR.json`; testes de menu e rotas ajustados (`buildMenu.test.ts`, `routes.test.ts`, `routes.redirects.test.tsx`) · `npx vitest run` em `src/features/graduations`, `src/mocks/graduations.msw.test.ts`, `src/features/permissions`, `src/components/layout`, `src/test`, `src/routes`, `src/i18n`, `RequireArea`, `permissionMatrix` · passou (41 arquivos, 555 testes).
- T6: `e2e/graduacoes.spec.ts`, `visual/casos.ts`, `visual/referencias` · `npm run e2e -- graduacoes` passou (2/2); visual no Docker com `--update-snapshots` · 214 casos passaram e 6 falharam por tempo (4 workers; `agenda`, `agenda-painel`, `aula-cancelar`), repetidos com 2 workers: 16/16.

Testes do item: os acima, mais `npm run lint` e `npm run typecheck` verdes. Não rodaram nesta fase: regressão, suíte visual inteira e os `e2e/menu-*.spec.ts`.

Desvios:
- Visual regerado só nos casos filtrados por `-g "moldura|agenda|feriados|turma|pedido|comunicados|graduacoes|aula|recesso|ficha-professor"` (e não na suíte inteira), com 4 workers; a suíte inteira fica para o job `visual` do CI.
- Uma execução de `vitest related` em arquivos compartilhados puxou quase toda a suíte, passou de 10 minutos e foi encerrada; substituída pelas pastas listadas em T5.
- `buildMenu.test.ts`: o catálogo passa a dar "Graduações" também ao Professor (leitura); ele não usa esse menu e a rota o leva ao Início.
- O filtro de nível mostra "Azul (Jiu-Jitsu)" quando há mais de uma modalidade em jogo; marcar modalidade limpa o nível.

Referências visuais:
- Novas: `graduacoes` (1440 e 390, claro e escuro).
- Regeradas, só pelo item novo no menu (diferença conferida por pixel, restrita ao menu): em 1440, claro e escuro, `agenda`, `agenda-aula-avulsa`, `agenda-painel`, `aula-avisar-turma`, `aula-cancelar`, `aula-corrigir`, `aula-editar`, `aula-editar-seguintes`, `comunicados`, `comunicados-cancelar`, `comunicados-celular`, `comunicados-limite`, `comunicados-novo`, `comunicados-novo-celular`, `feriados-e-recessos`, `moldura-painel-grupo`, `pedido-aprovar-modalidade`, `pedido-aprovar-plano`, `pedido-aprovar-turma`, `pedido-recusar`, `pedidos`, `pedidos-aviso`, `recesso-novo`, `turma-desativar`, `turma-editar`, `turma-nova`, `turma-painel`, `turma-painel-alunos`, `turma-titular-inativo`, `turmas`; em 390, `moldura-celular-menu`.

Não é do item: nada.

### Correção da rodada 1

Causa: produto.

- `unit`, `trainingClass` e `achievedOn` tipados como anuláveis, como no contrato; a tabela mostra "—" e o cartão omite — arquivos: `features/graduations/{useGraduations.ts,GraduationsPage.tsx,GraduationsPage.test.tsx}` — prova: em `frontend/`, `npx vitest run src/features/graduations` com o teste novo falhou antes da correção (`TypeError`, 1 de 10); depois `npx vitest run src/features/graduations src/test` → 74 passaram; `npm run lint` e `npm run typecheck` verdes.
- Referências visuais: nenhuma regerada (os dados das referências não têm nulos). Back-end não mudou. Sugestões da verificação não feitas (opcionais).
- Arquivos contáveis (código, testes e i18n): 18.

## Verificação

### Rodada 1 — CORRIGIR_CODIGO — 15/12/2026, estado 2dc960e12fa0d21b83b6d254f82b1b069439545e

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `GraduationListIT.rows`; `GraduationsPage.test.tsx` (campos da linha) |
| CA2 | PASSOU | `GraduationListIT.disabled` |
| CA3 | PASSOU | `GraduationListIT.summaryAndFilters` (3/1/1, também na página 2); `graduations.msw.test.ts` |
| CA4 | PASSOU | `GraduationListIT.summaryAndFilters` (filtros e inválidos 400) |
| CA5 | PASSOU | `GraduationListIT.rows` (conjunto de campos); tela sem aptidão nem progresso (diff e referência visual) |
| CA6 | PASSOU | `GraduationListIT.reachAndProfiles`; MSW CA6 |
| CA7 | PASSOU | `GraduationListIT.reachAndProfiles` (403, 401, outra organização); e2e "Professor que abre /graduacao vai ao Início" |
| CA8 | PASSOU | `GraduationListIT.rows` |
| CA9 | PASSOU | `GraduationListIT.readOnly` |
| CA10 | PASSOU | `GraduationListIT.readOnly` (matrícula encerrada; 405 nas escritas) |
| CA11 | PASSOU | `GraduationIT.levelInUse`; a janela mostra `errors.levels` (`GraduationDialog.tsx`, mesmo elemento provado pelo teste "Inclua ao menos um nível") |
| CA12 | PASSOU | `GraduationsPage.test.tsx` (estados, axe nos dois temas, endereço, unidade, linha); e2e (menu, moldura, 360 px); visual |

Comandos:
- `mvnw test`: 207 testes, 0 falhas.
- `mvnw verify -Dit.test=GraduationListIT,GraduationIT -Djacoco.skip=true`: 13 testes (5 + 8), 0 falhas.
- `npm run lint`, `npm run typecheck`, `npm run build`: passaram.
- `npm test`, em 3 partes (`vitest run --shard=N/3`): 337 arquivos, 3882 testes, 0 falhas.
- `npm run e2e -- graduacoes`: 2 passaram. Extra: `playwright test menu`: 6 passaram.
- `npm run test:visual:docker -- -g "graduacoes|moldura|agenda|aula|comunicados|feriados|recesso|pedido|turma" --workers=2` (sem atualizar): 216 passaram em 11,8 min (o limite de 10 min da ferramenta cortou o comando local; o container seguiu e o resultado saiu de `docker logs`).
- Segue o padrão de rotas e telas: `shell.test.ts`, `noInternalAnchors.test.ts` e `routePattern.test.ts` dentro do `npm test` verde; e2e abre a tela dentro da moldura.
- Regras de tela R1 a R14 conferidas nas referências `graduacoes` e no diff: sem achado.

Achados:
- obrigatório, código (causa: produto), `frontend/src/features/graduations/GraduationsPage.tsx` (colunas `unit` e `class`: `r.unit.name`, `r.trainingClass.name`; e `meta` do `card`) e `useGraduations.ts` (`GraduationRow`): esperado: a tela aceita a resposta do contrato, em que `unit` e `trainingClass` são `nullable` (`docs/openapi.yaml`, `GraduationRow`); observado: o tipo do front os declara obrigatórios e a tela lê `.name` sem proteção, então uma linha sem matrícula naquela modalidade lança `TypeError` e derruba a tela; evidência: `Graduations.ref` devolve `null` e `GraduationListIT.summaryAndFilters` prova `unit` e `trainingClass` nulos (linha "Pedro"), verde nesta rodada; nenhum fluxo atual do produto nem o seed gera esse caso, mas o servidor e o contrato o permitem; corrigir: tipar `unit` e `trainingClass` como `Choice | null` (e `achievedOn` como `string | null`, também `nullable` no contrato), mostrar "—" na tabela e omitir no cartão, e cobrir com um teste da tela com os dois nulos.
- sugestão, código, `Graduation.write`: a mensagem aparece na janela começando em minúscula ("o nível Azul é usado por 2 alunos…").
- sugestão, código, `frontend/src/mocks/handlers.ts`: o `PUT /modalities/{id}/graduation` simulado não recusa nível em uso, como o servidor passou a fazer.
- sugestão, especificação, arquivo do item: registrar a contagem de arquivos contáveis (nesta conferência, 18 entre código, testes e i18n).

Instáveis: nenhum.

### Rodada 2 — OK — 15/12/2026, estado b2bb0743bc24759af8b867cc57984c00b8c79683

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | reconferido: `GraduationListIT` 5/5 e `GraduationsPage.test.tsx`, com o caso novo dos nulos |
| CA2 | PASSOU | mantido da rodada 1; `GraduationListIT` verde nesta rodada |
| CA3 | PASSOU | mantido da rodada 1; `GraduationListIT` e `graduations.msw.test.ts` verdes |
| CA4 | PASSOU | mantido da rodada 1; `GraduationListIT` verde |
| CA5 | PASSOU | mantido da rodada 1; referência visual `graduacoes` sem divergência |
| CA6 | PASSOU | mantido da rodada 1; `GraduationListIT` e MSW verdes |
| CA7 | PASSOU | mantido da rodada 1; `GraduationListIT` e e2e `graduacoes` verdes |
| CA8 | PASSOU | mantido da rodada 1; `GraduationListIT` verde |
| CA9 | PASSOU | mantido da rodada 1; `GraduationListIT` verde |
| CA10 | PASSOU | mantido da rodada 1; `GraduationListIT` verde |
| CA11 | PASSOU | mantido da rodada 1; `GraduationIT` 8/8 |
| CA12 | PASSOU | reconferido: testes da tela, e2e `graduacoes` 2/2, `menu` 6/6 e visual |

Achado da rodada 1: corrigido. `unit`, `trainingClass` e `achievedOn` são anuláveis em `useGraduations.ts` (igual ao contrato), a tabela mostra "—", o cartão omite, e o teste "linha sem matrícula nem data" passa.

Comandos:
- `npm run lint`, `npm run typecheck`, `npm run build`: passaram.
- `mvnw test`: 207 testes, 0 falhas. `mvnw verify -Dit.test=GraduationListIT,GraduationIT -Djacoco.skip=true`: 13 testes, 0 falhas.
- `npm test`, em 3 partes (`vitest run --shard=N/3`): 337 arquivos, 3883 testes, 3882 passaram e 1 falhou (instável, abaixo).
- `npm run e2e -- graduacoes`: 2 passaram. `playwright test menu`: 6 passaram.
- Visual no Docker, sem `--update-snapshots`, `--workers=2`: `-g "graduacoes|moldura|agenda|aula"` 92 passaram; `-g "comunicados|feriados|recesso|pedido|turma|ficha-professor"` 132 passaram; nenhum caso falhou.
- Segue o padrão de rotas e telas: os três testes dentro do `npm test` e o e2e abrindo na moldura.

Achados:
- nenhum obrigatório.
- sugestão, código, `Graduation.write`: a mensagem aparece na janela começando em minúscula.
- sugestão, código, `frontend/src/mocks/handlers.ts`: o `PUT /modalities/{id}/graduation` simulado não recusa nível em uso, como o servidor passou a fazer.

Instáveis: `StepStudent.test.tsx`, "CA4 (item 659): o corte da foto tem só ampliação e arrastar, sem as posições" (fora do item, que não toca o arquivo): 1 falha na parte 3 do `npm test` (tela ainda carregando); 0 falhas em 3 execuções do arquivo com `--maxWorkers=2` (15/15 em cada).

## Entrega

- O que muda: a tela Operação › Graduações (rota `/graduacao`, para Coordenador e Administrador) lista as graduações registradas, com resumo do período e filtros no endereço (unidade, modalidade, turma, nível e período). É só leitura. O back-end ganha a listagem (`GraduationListController`, `Graduations.java`) e o contrato em `docs/openapi.yaml`. Excluir nível usado por aluno passa a recusar com mensagem própria, com o nível e o número de alunos (D7).
- Decisões que quem revisa precisa conhecer (detalhes em "Decisões"): a graduação de origem não entra na lista nem no resumo (D1); turma e unidade são as da matrícula atual (D2); o Professor não tem a tela, só a consulta pelas turmas e pelo Início (D5); o histórico de inativos continua visível, sem escrita (D6).
- Verificação: rodada 2, `OK`, no estado `b2bb0743`. A rodada 1 achou que `unit`, `trainingClass` e `achievedOn` são anuláveis no contrato e o front tratava como obrigatórios; corrigido e coberto por teste.
- Ficou para o CI: suíte visual inteira, `mvnw verify` completo, `e2e` inteiro e `test:cov`.
- Instável já visto nesta rodada: `StepStudent.test.tsx` (CA4 do item 659), 1 falha na parte 3 do `npm test`; passou em 3 execuções isoladas. Não é do item.
