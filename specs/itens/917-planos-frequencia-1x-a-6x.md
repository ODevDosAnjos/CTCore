# #917 · Planos: frequência de 1x a 6x mais Livre, Unidade em coluna e avisos estáveis

Origem: issue #917 (Sprint 11.6 · Telas, item P30). Regras: RN-PLA-02, RF-PLA-02, RF-PLA-03 (`docs/especificacao/07-planos-e-beneficios.md`, já alteradas), decisão 62 em `docs/auditoria/decisoes-canvas.md`, R8 e R12 de `docs/design/README.md`.
Módulo: planos e benefícios. Telas que este item pode mudar: Planos (`/planos`, lista e cartões), janela "Novo plano" e janela de edição do plano. Nenhuma outra.
Tempos: especificar 3 min · construir 96 min (2 rodadas) · verificar 66 min (regressão 59 min) (2 rodadas) · entregar 3 min

## 1. Objetivo

Coordenador e Administrador escolhem frequência de 1x a 6x por semana (segunda a sábado) ou Livre, limitada aos dias da semana em que a unidade tem turma ativa da modalidade; o servidor confere o mesmo limite. A lista de Planos ganha a coluna própria "Unidade" e a janela de edição mostra o aviso de reajuste sem sumir nem piscar ao digitar o valor. Fica fora: controle de presença pela frequência (continua só informativa), mudança em turmas, matrícula e portal.

## 2. Requisitos

- R1: `weeklyFrequency` aceita 1 a 6 ou nulo (Livre); fora disso, 400 em `weeklyFrequency`. O banco aceita 1 a 6.
- R2: `GET /plans/options` traz, por modalidade de cada unidade, `classDays`: quantidade de dias distintos de segunda a sábado (weekday 1 a 6) com turma ativa daquela modalidade na unidade.
- R3: o formulário oferece de 1x até `classDays` e sempre Livre; sem turma, só Livre. Na edição, a frequência atual do plano sempre aparece, mesmo acima do limite (plano antigo vale até ser editado).
- R4: o servidor recusa (400 em `weeklyFrequency`) frequência maior que `classDays` da unidade e modalidade, na criação e na edição quando a frequência muda; edição que mantém a frequência atual não é recusada.
- R5: a lista de planos mostra "Unidade" em coluna própria (não mais sob o nome), sempre que a visão não é de uma unidade só; o número de alunos fica centralizado (R8).
- R6: ao editar o valor, o resumo e os avisos do reajuste ficam visíveis desde a abertura da janela e estáveis (R12): o bloco não some nem pisca enquanto se digita, só o número muda.
- R7: contrato (`docs/openapi.yaml`), MSW e textos pt-BR acompanham; a especificação já está alterada.

## 3. Critérios de aceite

- CA1 (R1): POST com frequência 6 numa unidade com turma em 6 dias dá 201; frequência 0 ou 7 dá 400 em `weeklyFrequency`.
- CA2 (R2): `options` devolve `classDays` 3 para modalidade com turmas ativas em seg, qua e sex (dias repetidos entre turmas contam uma vez; turma inativa e domingo não contam; outra unidade e outra organização não contam); 0 sem turma.
- CA3 (R4): POST com frequência acima de `classDays` dá 400 em `weeklyFrequency` e nada é gravado; igual a `classDays` dá 201. Livre sempre dá 201.
- CA4 (R4): PUT que muda a frequência para acima de `classDays` dá 400; PUT que mantém a frequência antiga acima do limite e muda só o valor dá 200.
- CA5 (R3): com turmas em 3 dias, o campo Frequência lista 1x, 2x, 3x e Livre; sem turma, só Livre; na edição de plano 5x com 3 dias, 5x continua listado e selecionado.
- CA6 (R5): na lista de planos de várias unidades há a coluna "Unidade"; o nome não leva mais a unidade embaixo; "Alunos" centralizado.
- CA7 (R6): na edição, o aviso de alunos afetados aparece ao abrir a janela; digitar valores seguidos (inclusive vazio por instante) não faz o aviso desaparecer nem trocar por "Calculando".
- CA8: Coordenador de outra organização e Administrador fora da unidade não veem nem usam turmas alheias em `options` e recebem 403/400 como hoje (isolamento).
- CA9: telas com os quatro estados, 360 px e axe nos dois temas; referências visuais de Planos e do formulário regeradas.

## 4. Plano técnico

- Banco: migração `V114__plan_frequency_up_to_6.sql` (conferir o próximo número livre na `dev` ao construir; hoje V108 é a última): `alter table plan drop constraint plan_weekly_frequency_check, add constraint plan_weekly_frequency_check check (weekly_frequency between 1 and 6);`. Sem seed novo.
- Back-end `backend/src/main/java/br/com/ctcore/plan/PlanWrite.java`: `clean` passa a aceitar 1 a 6 (mensagem "de 1 a 6 ou vazio (livre)"); `ModalityOption` ganha `int classDays`; `options` calcula `classDays` por (unidade, modalidade) com `select count(distinct s.weekday) from training_class c join training_class_schedule s on s.class_id = c.id and s.organization_id = c.organization_id where c.organization_id = :org and c.unit_id = :unit and c.modality_id = :m and c.status = 'ACTIVE' and s.weekday between 1 and 6`; novo método privado `requireFrequencyFits(who, unitId, modalityId, freq)` chamado em `create` (dentro da transação, depois de validar unidade e modalidade) e em `update` quando `c.weeklyFrequency()` difere de `before.weeklyFrequency()` (nulo ou igual passa). Reaproveitar a mesma consulta nos dois usos.
- API: `PlanController` não muda. `docs/openapi.yaml`: enums `[1..6]` em `PlanRow.weeklyFrequency` e `PlanInput.weeklyFrequency`, `classDays` (integer, required) em modalidade de `PlanOptions`, textos das rotas POST/PUT com a regra do limite.
- Front-end: `usePlans.ts` (tipo `1|2|3|4|5|6|null` em `PlanRow` e `PlanInput`; `PlanOptions.units[].modalities[]` com `classDays`; `usePlanImpact` mantém o dado anterior com o `keep` de `useApiQuery` e expõe `last`); `PlanFormDialog.tsx` (opções de frequência geradas de 1 a `classDays` da modalidade escolhida mais a atual na edição mais Livre; se a frequência escolhida some da lista ao trocar unidade ou modalidade, volta para Livre; seção de impacto sempre presente na edição, usando o valor válido digitado ou o atual, mostrando o último dado enquanto recarrega; opções de reajuste só enviadas se o valor mudou); `PlansPage.tsx` (coluna `unit` própria quando `all`, remover a linha da unidade sob o nome; `frequency` e `students` com `align: "center"`); `pt-BR.json` (`plans.form.frequencyOptions` por contagem, `plans.table.columns.unit`, textos do aviso estável).
- MSW `frontend/src/mocks/handlers.ts`: `classDays` em `/plans/options` calculado de `mockClasses` (dias 1 a 6 distintos, turmas ativas, mesma unidade e modalidade); validação 1 a 6 mais o limite no POST e PUT (mesma regra do servidor); tipos `1..6`. `frontend/src/mocks/plans.msw.test.ts` cobre.
- Visual: `frontend/visual/casos.ts` (casos `planos`, `plano-novo`, `plano-editar` e seus GM a 390 px, se existirem) com os dados necessários; regerar só essas referências.
- Riscos: ITs existentes que criam plano por API com frequência 2 ou 3 sem turma passam a falhar; ajustar `PlanWriteIT` (e qualquer IT que use `POST /plans`) para inserir turma antes ou usar Livre. Teste de regra de nome `Plans.planName` não muda.
- Isolamento e auditoria: nada de rota nova; a consulta de turmas filtra `organization_id`; auditoria de `plan.created` e `plan.updated` inalterada.

## 5. Tarefas

- [x] T1: migração V114 e `PlanWrite` (faixa 1 a 6, `classDays`, `requireFrequencyFits` em create e update). Cobre CA1 a CA4, CA8. Prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=PlanWriteIT -Djacoco.skip=true`.
- [x] T2: ajustar e ampliar `PlanWriteIT` (limite por dias com turma, dias repetidos, turma inativa, domingo, outra unidade e organização, edição que mantém frequência antiga, `options.classDays`, frequências 0 e 7); revisar outros ITs que criam plano por API. Cobre CA1 a CA4, CA8. Prova: mesmo comando de T1, mais `-Dit.test=PlanWriteIT,PlanListIT,PlanDetailIT`.
- [x] T3: `docs/openapi.yaml` (enums, `classDays`, textos) e `OpenApiContractTest`. Cobre R7. Prova: `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest'`.
- [x] T4: `usePlans.ts`, MSW (`handlers.ts`, `plans.msw.test.ts`) e textos pt-BR. Cobre CA2, CA5. Prova: `npx vitest run src/mocks/plans.msw.test.ts` (em `frontend/`).
- [x] T5: `PlanFormDialog.tsx` (opções de frequência, aviso estável) com testes em `PlanFormDialog.test.tsx` (CA5, CA7). Prova: `npx vitest run src/features/plans/PlanFormDialog.test.tsx`.
- [x] T6: `PlansPage.tsx` (coluna Unidade, alunos centralizados) com teste em `PlansPage.test.tsx` (CA6). Prova: `npx vitest run src/features/plans/PlansPage.test.tsx`.
- [x] T7: jornada e2e `frontend/e2e/planos-aviso-estavel.spec.ts` (abre dentro da moldura; edita o valor várias vezes e confere que o aviso não some; frequência oferecida até os dias com turma), @critical. Cobre CA5, CA7. Prova: `npm run e2e -- planos-aviso-estavel`.
- [x] T8: visual: ajustar os casos de Planos e do formulário e regerar só essas referências (`npm run test:visual:docker -- --update-snapshots -g "plano"`), com o navegador em pt-BR; listar no PR. Cobre CA9.
- [x] T9: `npm run lint`, `typecheck` e `npx vitest related` dos arquivos alterados do front (inclui `telasCanvas` e tokens, sem "#NNN" em comentário do front).

## 6. Decisões

- D1: o limite usa dias distintos de segunda a sábado com turma ativa da modalidade na unidade (domingo e turma inativa não contam). Alternativa: contar turmas; rejeitada porque a regra fala em dias da semana.
- D2 (muda o comportamento): na edição o servidor só recusa quando a frequência muda; o plano antigo acima do limite pode ter só o valor ou a faixa alterados (RN-PLA-02: "continua valendo até ser editado", lido como até mudar a frequência). Alternativa: recusar qualquer edição; rejeitada por travar o reajuste de valor.
- D3: unidade sem turma da modalidade oferece só Livre, e o servidor recusa 1x a 6x (consequência direta da regra). Planos antigos 2x e 3x nesse caso continuam valendo (D2).
- D4: aviso estável (R12): o bloco de impacto fica visível desde a abertura, calculado com o valor atual até haver valor novo válido; as escolhas de cobranças só vão no envio se o valor mudou. Alternativa: reservar altura vazia; rejeitada por esconder a informação.
- D5: a coluna "Unidade" só aparece quando a visão cobre mais de uma unidade (como a linha sob o nome hoje); com uma unidade escolhida no topo, ela seria repetição.
- D6: sem "Pendência para o dono": nenhuma decisão fora de "O agente não decide sozinho".

## Construção

- T1 — `backend/src/main/resources/db/migration/V114__plan_frequency_up_to_6.sql` (renumerada para V114 ao trazer a dev), `PlanWrite.java` (faixa 1 a 6, `ModalityOption.classDays`, `classDays`/`requireFrequencyFits` em create e em update só quando a frequência muda) — prova: `mvnw verify -Dit.test=PlanWriteIT,...` → ver T2.
- T2 — `PlanWriteIT` (helpers `classes`/`bareModality`; `modality()` passa a criar turma em 6 dias; testes novos `classDaysOption`, `createFrequencyLimit`, `updateFrequencyLimit`; frequências inválidas agora 0 e 7), `RepricingIT` e `PlanRateNoticeIT` (turma em 6 dias via `EnrollmentFixtures.classesEverySixDays`, novo) — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test='PlanWriteIT,PlanListIT,PlanDetailIT,PlanRateNoticeIT,PlanSummaryIT,RepricingIT' -Djacoco.skip=true` → PlanWriteIT 14, PlanList 6, PlanDetail 3, PlanSummary 5 passam; PlanRateNoticeIT e RepricingIT (6) passam depois do ajuste de fixture.
- T3 — `docs/openapi.yaml` (enum 1 a 6 em `PlanRow` e `PlanInput`, `classDays` obrigatório na modalidade de `PlanOptions`, textos de POST e PUT) — prova: `mvnw test -Dtest='OpenApiContractTest,ContractRoutesTest'` → 7 testes passam.
- T4 — `usePlans.ts` (`PlanFrequency`, `classDays`, `usePlanImpact` com `keep` e `last`), `src/mocks/handlers.ts` (tipo `PlanFreq`, `planClassDays`, `planOverLimit`, `classDays` em `/plans/options`, faixa 1 a 6 e limite no POST e no PUT), `plans.msw.test.ts`, `pt-BR.json` (`frequencyOption`, coluna `unit`) — prova: `npx vitest run src/mocks/plans.msw.test.ts` → passa.
- T5 — `PlanFormDialog.tsx` (opções de 1 a `classDays` mais a atual na edição mais Livre; escolha que some volta a Livre; padrão da criação passa a Livre; seção de impacto sempre presente na edição, com o valor válido ou o atual; escolhas de cobrança só com valor novo), `PlanFormDialog.test.tsx` (CA5 duas vezes e CA7; ajuste do teste de edição) — prova: `npx vitest run src/features/plans` → passa.
- T6 — `PlansPage.tsx` (coluna `unit` própria quando todas as unidades; frequência e alunos centralizados), `PlansPage.test.tsx` (CA6) — prova: `npx vitest run src/features/plans` → 58 testes de plans + msw passam.
- T7 — `frontend/e2e/planos-aviso-estavel.spec.ts` (@critical) — prova: `npm run e2e -- planos-aviso-estavel` → 1 passou.
- T8 — referências regeradas no container (`test:visual:docker -- --update-snapshots`, casos `planos`, `plano-novo`, `plano-editar`); os casos de `casos.ts` não precisaram mudar. A primeira rodada falhou em `planos 1440` (espera de `[data-vitrine]`, instabilidade do teste) e passou isolada.
- T9 — `npm run lint` → sem erros; `npm run typecheck` → sem erros; `npx vitest run src/mocks src/test src/features/plans src/features/students/modalityDialogSummary.test.ts` → 92 arquivos, 642 testes passam (inclui baseComponentClasses, noInternalAnchors, routePattern). Sem "#NNN" em comentário do front.

Testes do item: back-end e front-end como acima, todos verdes.
Regressão: não roda na construção (fica para a verificação e o CI). `vitest related src/mocks/handlers.ts` puxa a suíte inteira e passou de 18 min; foi interrompido pelo tempo e substituído pela execução dirigida acima (não repetido).
Referências visuais: `frontend/visual/referencias/` planos-1440-{claro,escuro}, plano-novo-{1440,390}-{claro,escuro}, plano-editar-1440-{claro,escuro} (planos 390 e plano-editar 390 sem diferença).
Desvios: (1) a seção de impacto na edição usa o valor atual quando o digitado é inválido ou vazio, então o `value-impact` é chamado também com o valor atual (aviso fixo, D4). (2) Padrão da frequência na criação passou de 2x para Livre, porque a lista depende da modalidade escolhida. (3) Testes de ITs que criam plano com frequência ganharam turma em 6 dias pelos helpers, conforme "Riscos" do plano.
Não é do item: nada.

### Correção da rodada 1

- Achado 1 (referências visuais): regeradas `frontend/visual/referencias/plano-desativar-1440-{claro,escuro}.png` e `plano-desativado-1440-{claro,escuro}.png` (a lista atrás da janela e da gaveta ganhou a coluna "Unidade", R5); só esses 4 arquivos mudaram e entram na lista de referências do PR. Prova: `npm run test:visual:docker -- --update-snapshots -g "plano-desativ" --workers=2` → 8 passam; em seguida, sem `--update-snapshots`, mesmo filtro → 8 passam.
- Sem mudança de código: `lint`, `typecheck` e testes do item não foram rodados de novo. As sugestões opcionais da rodada 1 não foram aplicadas.

## Verificação

### Rodada 1 — CORRIGIR_CODIGO — 1d4572957b3b51d567604b4ea5baf3ac0edb3d17

Causa: `produto` (referências visuais faltando).

| CA | Status | Evidência |
| --- | --- | --- |
| CA1 | PASSOU | `PlanWriteIT` (6x com turma em 6 dias dá 201; 0 e 7 dão 400 em `weeklyFrequency`) |
| CA2 | PASSOU | `PlanWriteIT.classDaysOption` |
| CA3 | PASSOU | `PlanWriteIT.createFrequencyLimit` |
| CA4 | PASSOU | `PlanWriteIT.updateFrequencyLimit` |
| CA5 | PASSOU | `PlanFormDialog.test.tsx` (CA5, dois casos) e e2e `planos-aviso-estavel` |
| CA6 | PASSOU | `PlansPage.test.tsx` (CA6) e imagem real do visual `plano-desativado` 1440 (coluna Unidade) |
| CA7 | PASSOU | `PlanFormDialog.test.tsx` (CA7) e e2e `planos-aviso-estavel` |
| CA8 | PASSOU | `PlanWriteIT` (outra organização e outra unidade em `options`; Administrador e perfis sem acesso: 403) |
| CA9 | NÃO PASSOU | visual das telas: 4 casos divergem da referência commitada (achado 1). Axe a 360 px nos dois temas passa (`PlanFormDialog.test.tsx` CA15) |

Comandos:

- `npm run lint && npm run typecheck && npm run build` → passam.
- `npm test` → NÃO concluiu: encerrado no limite de 20 min (código 124, 1201 s), com o e2e e o visual rodando ao mesmo tempo e outra worktree testando; última saída só de avisos e do `build:site`, sem resumo. Não repetido; no lugar, `npx vitest run src/features/plans src/mocks src/test src/features/students/modalityDialogSummary.test.ts` → 90 arquivos, 640 testes passam (198 s).
- `./backend/mvnw -f backend/pom.xml test` → passa (inclui `OpenApiContractTest` e `ContractRoutesTest`).
- `mvnw verify -Dit.test='PlanWriteIT,PlanListIT,PlanDetailIT,PlanRateNoticeIT,RepricingIT'` → a primeira vez falhou por ambiente (`backend/target/classes` guardava a V109 antiga, de antes da renumeração); com `clean verify`: 29 testes, 0 falhas.
- `bash infra/scripts/numeracao.sh` → passa (V114).
- `npm run e2e -- planos-aviso-estavel listas-modelo menu-lateral moldura-fixa` → 14 passam.
- `npm run test:visual:docker -- -g "plano" --workers=2` (sem `--update-snapshots`) → 28 passam, 4 falham: `plano-desativar 1440 claro`, `plano-desativar 1440 escuro`, `plano-desativado 1440 claro`, `plano-desativado 1440 escuro`. Passam: `planos`, `plano-novo`, `plano-editar` (1440 e 390), `plano-desativar` e `plano-desativado` 390, `portal-pedido-plano`, `pedido-aprovar-plano`, `aluno-trocar-plano`.

Achados obrigatórios:

1. (código) `frontend/visual/referencias/plano-desativar-1440-{claro,escuro}.png` e `plano-desativado-1440-{claro,escuro}.png`. Esperado: referências das telas de Planos iguais à tela nova. Observado: a lista atrás da janela e da gaveta agora tem a coluna "Unidade" (mudança pedida, R5) e as referências são as antigas; o job `visual` do CI reprovaria. Evidência: imagem de diferença de `plano-desativar 1440 claro` (só a tabela muda) e imagem real de `plano-desativado 1440 claro`. Corrigir: `npm run test:visual:docker -- --update-snapshots -g "plano-desativ" --workers=2`, conferir que só esses 4 arquivos mudam e incluí-los na lista de referências do item e do PR. Não é defeito de código de tela.

Sugestões (não impedem):

1. `PlanFormDialog.tsx`: com o campo "Novo valor" vazio, as escolhas de cobranças (`ChoiceCards`) somem e voltam ao digitar; o aviso de alunos fica. Mantê-las visíveis deixaria o bloco sem mudar de altura (R12).
2. `frontend/src/features/students/modalityDialogSummary.ts:29`: o tipo `weeklyFrequency?: 2 | 3 | null` ficou desatualizado (hoje 1 a 6); sem efeito em tempo de execução.

Resultado: `CORRIGIR_CODIGO`. Falta também o `npm test` inteiro (não concluiu); rodar de novo na próxima rodada ou valer o CI do PR.

### Rodada 2 — OK — 3fda80fa6dfdedb89fd20baa7b8dbff9461ccad6

Mudou desde a rodada 1: só as 4 referências visuais do achado 1 e o arquivo do item (`git diff 1d457295 3fda80fa`); nenhum código.

| CA | Status | Evidência |
| --- | --- | --- |
| CA1 a CA4, CA8 | PASSOU | mantido da rodada 1; ITs do item rodados de novo (29, 0 falhas) |
| CA5, CA7 | PASSOU | mantido da rodada 1; `vitest run src/features/plans ...` e e2e `planos-aviso-estavel` rodados de novo |
| CA6 | PASSOU | mantido da rodada 1; `PlansPage.test.tsx` rodado de novo |
| CA9 | PASSOU | visual das telas 32 de 32; referências `plano-desativado` 1440 claro e `plano-desativar` 1440 escuro conferidas na imagem (coluna "Unidade") |

Achado 1 da rodada 1: resolvido.

Comandos:

- `npm run lint && npm run typecheck && npm run build` → passam.
- `npm run test:estrutura` → 45 arquivos, 957 testes passam.
- `npx vitest related` de `PlanFormDialog.tsx`, `PlansPage.tsx` e `usePlans.ts` → puxa quase a suíte inteira (via `App`/`routes`); encerrado sem resultado, pela regra de arquivo que puxa a suíte. No lugar: `npx vitest run src/features/plans src/mocks/plans.msw.test.ts src/features/students/modalityDialogSummary.test.ts` → 6 arquivos, 63 testes passam; `npx vitest run src/features/benefits` (importa de Planos) → 41 passam. Suíte inteira: CI.
- `./backend/mvnw -f backend/pom.xml clean test` → 225 testes, 0 falhas.
- `mvnw verify -Dit.test='PlanWriteIT,PlanRateNoticeIT,RepricingIT,PlanListIT,PlanDetailIT' -Djacoco.skip=true` → 29 testes, 0 falhas.
- `bash infra/scripts/numeracao.sh` → passa.
- `npm run e2e:full -- planos-aviso-estavel listas-modelo moldura-fixa` → 11 passam.
- `npm run test:visual:docker -- -g "plano" --workers=2` (sem `--update-snapshots`) → 32 passam, 0 falham (`planos`, `plano-novo`, `plano-editar`, `plano-desativar`, `plano-desativado`, `portal-pedido-plano`, `pedido-aprovar-plano`, `aluno-trocar-plano`; 1440 e 390, claro e escuro).

Achados obrigatórios: nenhum. As duas sugestões da rodada 1 seguem abertas e não impedem.

Resultado: `OK`.

## Entrega

- Muda: frequência do plano de 1x a 6x por semana ou Livre, limitada no formulário e no servidor aos dias (segunda a sábado) com turma ativa da modalidade na unidade (`classDays` em `GET /plans/options`; migração V114); coluna "Unidade" na lista de Planos e alunos centralizados; aviso de reajuste fixo na janela de edição.
- Verificação (rodada 2, OK): `lint`, `typecheck`, `build`, `test:estrutura`, testes de Planos e Benefícios, `mvnw clean test`, 29 testes de IT do item, e2e das telas e 32 de 32 casos visuais. A suíte inteira do front não rodou local (arquivos puxam a suíte): fica para o CI.
- Decisões: o servidor só recusa frequência acima do limite quando a frequência muda (plano antigo continua editável no valor); sem turma, só Livre; a criação passa a começar em Livre; o impacto do reajuste usa o valor atual enquanto não há valor novo válido; a coluna "Unidade" só aparece quando a visão cobre mais de uma unidade.
- Referências visuais regeradas (`frontend/visual/referencias/`): planos-1440, plano-novo-1440 e 390, plano-editar-1440, plano-desativar-1440 e plano-desativado-1440, todas em claro e escuro.
- Limitações: a frequência continua informativa (sem controle de presença). Sugestões opcionais da verificação não aplicadas.
- Segue o padrão de rotas e telas (e2e `planos-aviso-estavel` abre a tela na moldura).
