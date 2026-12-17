# 653 — RN-PLA-07 · Planos com nome gerado e tela só de planos

Origem: issue #653 (Sprint 10.5), `docs/especificacao/07-planos-e-beneficios.md` (RN-PLA-07, RN-PLA-06, RF-PLA-01, RF-PLA-02, RF-PLA-03; alterações de 20/11/2026), RNF-48 e RNF-54 de `docs/especificacao/00-visao-geral.md`, decisões 33 e 34 de `docs/auditoria/decisoes-canvas.md`. Branch: `item/653-planos-nome-gerado`.
Tempos: especificar 4 min · construir 28 min (3 rodadas) · verificar 44 min (regressão 40 min; 3 rodadas) · entregar 3 min

<!-- Fase 2: especificação. Escrita por `especificar`, que grava só as seções 1 a 6. -->

## 1. Objetivo

O nome do plano deixa de ser digitado: passa a ser gerado da modalidade, da frequência e da faixa etária (campo novo, opcional), e o servidor recusa dois planos ativos iguais nessa combinação na mesma unidade. A frequência ganha "1x". Financeiro › Planos mostra só planos (sem o resumo "Planos e benefícios" e com um só "Novo plano"), com as colunas "Faixa etária" e "Outras unidades" (Sim/Não) e o filtro "Outras unidades"; a janela de plano mostra o nome gerado no lugar do campo de nome. Serve ao Coordenador e ao Administrador, que cadastram os planos, e evita nome que descreve algo que o plano não é (RNF-54).

Fora do escopo: usar a faixa etária do plano para habilitar ou não o plano no portal e na matrícula (RN-MAT-16, `unavailableReason`; ver #659); retirar a rota `GET /plans/summary`, que fica sem uso na tela (D6); mudar os nomes dos planos fictícios do MSW fora do cenário da tela de planos (D7); Financeiro › Benefícios (#654).

## 2. Requisitos

- R1 (RN-PLA-07): o servidor gera o nome do plano ao criar e ao editar, no formato "<Modalidade> · <n>x por semana" ou "<Modalidade> · Livre", acrescido de " · <Faixa etária>" quando há faixa; o nome enviado pelo cliente é ignorado (D1).
- R2 (RN-PLA-07): o plano tem faixa etária opcional, escolhida entre as faixas etárias da organização; faixa de outra organização ou inexistente é recusada com 400.
- R3 (RN-PLA-07): a frequência aceita 1, 2, 3 ou vazia (livre); outro valor é recusado com 400.
- R4 (RN-PLA-07, RN-PLA-06): na unidade não existem dois planos ativos com a mesma modalidade, frequência e faixa etária: criar, editar ou reativar plano que repetiria a combinação é recusado com 409 e nada muda.
- R5 (RN-PLA-07): migração: os nomes dos planos existentes são recalculados; planos ativos que colidirem recebem a faixa etária cujo nome aparece no nome antigo e, se ainda colidirem, só o mais antigo fica ativo e os demais são desativados e listados no PR (D3).
- R6 (RNF-54, D2): renomear uma faixa etária recalcula o nome dos planos que a usam.
- R7 (RF-PLA-01): Financeiro › Planos tem o título "Planos", sem o resumo "Planos e benefícios" (cartões de Planos e Benefícios e as pílulas do celular), sem subtítulo nem notas de regra, e com um só botão "Novo plano" (no cabeçalho; no celular, no rodapé).
- R8 (RF-PLA-02): a tabela mostra nome (gerado), modalidade, faixa etária ("—" quando não há), valor, frequência, "Outras unidades" (Sim ou Não), alunos e situação, com "Editar" como botão visível em cada linha; filtros por modalidade e por "Outras unidades".
- R9 (RF-PLA-03): a janela de plano não tem campo de nome: mostra o nome gerado enquanto se preenche (na edição, o nome atual até mudar frequência ou faixa); tem faixa etária opcional, frequência com "1x por semana", valor com "R$ 0,00" no campo vazio (RNF-48) e "Vale em outras unidades" como Sim/Não.
- R10 (RF-PLA-03, RN-ORG-13): com "Treinar em outra unidade" diferente de "Depende do plano", a janela não oferece "Vale em outras unidades", a tabela não mostra a coluna nem o filtro "Outras unidades", e o servidor grava falso (D5).
- R11: o contrato (`docs/openapi.yaml`), os handlers MSW e o seed refletem R1 a R4 e R8.

## 3. Critérios de aceite

- CA1 (R1): dado Coordenador, quando cria plano de Jiu-Jitsu com frequência 2 e sem faixa (sem `name` no corpo), então a resposta 201 traz `name` "Jiu-Jitsu · 2x por semana" e a auditoria `plan.created` traz esse nome.
- CA2 (R1, R2): dado plano de Judô livre com a faixa "Infantil" da organização, quando é criado, então `name` é "Judô · Livre · Infantil" e `ageRange` é `{id, name: "Infantil"}`; quando é editado para frequência 3, então `name` passa a "Judô · 3x por semana · Infantil" e `plan.updated` guarda o nome antes e depois.
- CA3 (R1): dado corpo com `name` "Qualquer coisa", quando cria ou edita, então o nome salvo é o gerado.
- CA4 (R2): dado `ageRangeId` de outra organização ou inexistente, quando cria ou edita, então 400 com campo `ageRangeId` e nada é gravado.
- CA5 (R3): dado `weeklyFrequency` 1, quando cria, então 201 e nome "… · 1x por semana"; dado 4 ou 0, então 400 com campo `weeklyFrequency`.
- CA6 (R4): dado plano ativo Jiu-Jitsu 2x sem faixa na unidade A, quando cria outro igual na unidade A, então 409 e nada é gravado; quando cria igual com faixa "Infantil", ou igual na unidade B, então 201.
- CA7 (R4): dado plano ativo e outro desativado com a mesma combinação, quando reativa o desativado, então 409; quando edita um terceiro plano para a mesma combinação do ativo, então 409 e o terceiro fica como estava.
- CA8 (R5): dado banco na V70 com, na mesma unidade e modalidade, planos ativos "Jiu-Jitsu 2x" e "Jiu-Jitsu Infantil 2x" (frequência 2) e um terceiro "Jiu-Jitsu Turma B 2x" (frequência 2, mais novo), quando a V71 roda, então o primeiro vira "Jiu-Jitsu · 2x por semana", o segundo ganha a faixa "Infantil" e vira "Jiu-Jitsu · 2x por semana · Infantil", o terceiro fica desativado, e o banco passa a recusar dois ativos na mesma combinação e frequência 4.
- CA9 (R6): dado plano com a faixa "Infantil", quando a faixa é renomeada para "Kids", então o plano passa a se chamar "… · Kids".
- CA10 (R7): dado Coordenador em `/planos`, então o título é "Planos", não há região "Planos e benefícios", nem cartão ou pílula de Benefícios, e existe exatamente um botão "Novo plano" (a 1440 px e a 390 px).
- CA11 (R8): dado o cenário da tela com planos com e sem faixa, então cada linha mostra a faixa (ou "—"), "Sim" ou "Não" em "Outras unidades" e o botão "Editar" visível; o filtro "Outras unidades: Sim" deixa só os planos que valem em outras unidades.
- CA12 (R9): dado "Novo plano", quando escolhe unidade, modalidade "Judô", frequência "Livre" e faixa "Infantil", então a janela mostra "Judô · Livre · Infantil" e não há campo "Nome"; o campo de valor vazio mostra "R$ 0,00"; "Vale em outras unidades" tem as opções Sim e Não; a frequência oferece "1x por semana".
- CA13 (R9, R4): dado a API responde 409 ao salvar, então a janela mostra "Já existe um plano ativo com esta modalidade, frequência e faixa etária nesta unidade. Nada foi alterado." e continua aberta.
- CA14 (R10): dado organização com "Treinar em outra unidade" em "Sim", então a tabela não tem a coluna nem o filtro "Outras unidades" e a janela não oferece o controle; o servidor grava `validOtherUnits` falso mesmo se o corpo mandar verdadeiro (teste existente continua verde).
- CA15 (acesso): dado Professor, quando chama `POST /plans` ou `PUT /plans/{id}` com faixa etária, então 403; dado Administrador, quando cria em unidade fora do alcance, então 403 (testes existentes de acesso e isolamento continuam verdes com o corpo novo).
- CA16 (R11): o teste de contrato passa com `PlanRow`/`PlanDetail` com `ageRange`, `PlanInput` sem `name` e com `ageRangeId`, frequência 1 a 3, `PlanOptions` com `ageRanges` e o parâmetro `validOtherUnits` em `GET /plans`; o `SeedDataIT` aplica o seed sem colisão.
- CA17 (padrão de rotas e telas): `shell.test.ts`, `noInternalAnchors.test.ts` e `routePattern.test.ts` verdes e o e2e de `/planos` abrindo dentro da moldura com o título "Planos".

## 4. Plano técnico

- Dados: migração `V71__plan_generated_name.sql` (a criar): `plan.age_range_id uuid references age_range(id)` (opcional); troca o check de `weekly_frequency` para `in (1, 2, 3)`; troca o check de `name` para 2 a 200 caracteres (modalidade + frequência + faixa de até 40); para cada grupo de ativos que colide em (unidade, modalidade, frequência), dá a faixa etária da organização cujo `name_key` aparece como palavra no `name_key` antigo (só quando é uma só); recalcula `name` e `name_key` de todos os planos; nos grupos que ainda colidem, mantém ativo o mais antigo (`created_at`, `id`) e desativa os demais com `raise notice` de cada id; troca o índice `plan_unit_modality_name` por `plan_unit_offer` único em `(unit_id, modality_id, coalesce(weekly_frequency, 0), coalesce(age_range_id, '00000000-0000-0000-0000-000000000000'::uuid)) where status = 'ACTIVE'`. Reversão manual comentada no topo, como nas outras migrações. `name`/`name_key` continuam guardados (os 17 leitores de `plan.name` fora do pacote não mudam). Excluir faixa etária usada por plano cai na chave estrangeira e responde 409, como já acontece com turma.
- API: `POST /plans` e `PUT /plans/{id}`: corpo sem `name` (ignorado se vier), com `ageRangeId` opcional; `weeklyFrequency` 1, 2, 3 ou nulo; 409 `CONFLICT` sem campo quando a combinação já está ativa (também em `POST /plans/{id}/activate`). `PlanRow` e `PlanDetail` ganham `ageRange: {id, name} | null`. `GET /plans/options` ganha `ageRanges: [{id, name}]` (faixas da organização, por idade mínima). `GET /plans` ganha `validOtherUnits` (`true`/`false`, opcional; outro valor 400). Quem pode: igual (Permissão PLANS; Administrador nas suas unidades).
- Interface: `PlansPage` no padrão da lista de Benefícios (`PageHeader` com o botão no `header` do `ListPage`; no celular, botão de largura total abaixo da lista); sai `SummaryCard`, as pílulas e o `usePlanSummary`; sem `emptyAction` (um só "Novo plano", D4). Colunas: modalidade, nome (com a unidade embaixo quando "todas"), faixa etária, valor, frequência, alunos, "Outras unidades" (Badge "Sim"/"Não", só com `crossUnitTraining === "plan"`), situação, "Editar". Cartão do celular com a faixa na linha de detalhe. `PlanFormDialog`: sai o campo de nome; entram o seletor de faixa etária ("Nenhuma" + faixas de `options.ageRanges`), "1x por semana" na frequência, o nome gerado só para leitura (texto com rótulo "Nome do plano"; vazio até escolher modalidade) e "Vale em outras unidades" com `SegmentedChoice` Sim/Não no lugar do `Switch`; 409 mostra o texto novo em `Banner`. Quatro estados, 360 px e axe nos dois temas seguem os testes existentes da tela.
- Segurança: sem mudança de permissão; a faixa etária é conferida na organização da sessão (filtro no código + RLS de `age_range`); a auditoria segue em `plan.created`/`plan.updated` com `ageRangeId` e o nome gerado no retrato.
- Arquivos (back-end, vistos):
  - `backend/src/main/java/br/com/ctcore/plan/PlanWrite.java`: `Input` troca `name` por `ageRangeId`; `clean` valida frequência 1 a 3 e deixa de validar nome; `create`/`update` buscam o nome da modalidade e da faixa (faixa da organização ou 400 `ageRangeId`), gravam `age_range_id`, `name = Plans.planName(...)` e `name_key`; `nameTaken()` vira 409 sem campo; `snapshot` ganha `ageRangeId`; `options` devolve `ageRanges`; `Options` ganha `List<AgeRangeOption> ageRanges`.
  - `backend/src/main/java/br/com/ctcore/plan/Plans.java`: `Row` e `Detail` ganham `Ref ageRange`; as consultas de `list`, `get` e `detail` fazem `left join age_range`; `Filter` ganha `Boolean validOtherUnits`; novo `public static String planName(String modality, Integer weeklyFrequency, String ageRange)` (formato do R1).
  - `backend/src/main/java/br/com/ctcore/plan/PlanController.java`: `list` recebe `@RequestParam(required = false) String validOtherUnits` (validação em `Plans.list`).
  - `backend/src/main/java/br/com/ctcore/agerange/AgeRanges.java`: `update` recalcula `name`/`name_key` dos planos com a faixa, usando `Plans.planName`.
  - `backend/src/main/resources/db/migration/V71__plan_generated_name.sql` (a criar).
  - `infra/seed/13-planos.sql`: nomes gerados, coluna `age_range_id`; o "Jiu-Jitsu Kids 2x" da unidade 1 ganha a faixa "Infantil" de `08-faixas-etarias.sql` (senão colide com o "Jiu-Jitsu 2x"); frequências e valores iguais.
  - Testes: `PlanWriteIT` (CA1 a CA7, CA15), `PlanListIT` (`ageRange` na linha e filtro `validOtherUnits`, CA11), `AgeRangeIT` (CA9), `MigrationIT` (CA8, `target("70")` → V71), `PlanDetailIT` (`ageRange` no detalhe). Fixtures de outros ITs que inserem planos (`BillingFixtures`, `EnrollmentFixtures`, `PortalRequestBase` e os `*IT` listados por `grep -rln "insert into plan " backend/src/test/java`) só mudam se inserirem dois ativos com a mesma combinação; cada fixture alterada entra na prova da tarefa.
- Contrato: `docs/openapi.yaml` — `PlanRow`, `PlanDetail` (`ageRange`), `PlanInput` (sem `name`, com `ageRangeId`, `weeklyFrequency` enum 1/2/3 nulo), `PlanOptions` (`ageRanges`), parâmetro `validOtherUnits` em `GET /plans`, descrição do 409.
- Arquivos (front-end, vistos):
  - `frontend/src/features/plans/usePlans.ts`: `PlanRow` com `ageRange` e `weeklyFrequency: 1 | 2 | 3 | null`; `PlanInput` sem `name`, com `ageRangeId`; `PlanOptions` com `ageRanges`; sai `usePlanSummary` e `PlanSummary`.
  - `frontend/src/features/plans/PlansPage.tsx`: `Content` sem resumo; colunas e cartão novos; botão único.
  - `frontend/src/features/plans/PlanFilters.tsx`: `usePlanSections(crossUnit)` com a seção `validOtherUnits` (Sim/Não) quando `crossUnit`; `filterKeys` da página ganha `validOtherUnits`.
  - `frontend/src/features/plans/PlanFormDialog.tsx`: `Form` sem `name`, com `ageRangeId`, prévia do nome (`planName` local com as chaves de i18n), `SegmentedChoice`; `FIELD` ganha `ageRangeId`; sai `nameInvalid`.
  - `frontend/src/i18n/pt-BR.json` (`plans.*`): `title` "Planos"; colunas `ageRange` "Faixa etária"; `otherYes` "Sim", `otherNo` "Não"; `noAgeRange` "—"; filtro `otherUnits` "Outras unidades"; `form.ageRange` "Faixa etária", `form.ageRangeNone` "Nenhuma", `form.generatedName` "Nome do plano", `form.namePending` "Escolha a modalidade para ver o nome", `form.frequencyOptions.1` "1x por semana", `form.validOtherUnits` "Vale em outras unidades", `form.conflict` (texto do CA13); `plans.name.base` "{{modality}} · {{frequency}}", `plans.name.withAge` "{{base}} · {{ageRange}}"; saem `cards.*`, `summaryLabel`, `tabsLabel`, `tabPlans`, `tabBenefits`, `form.name`, `form.nameInvalid`, `form.validOtherUnitsNote` (se nenhum outro arquivo usar).
  - `frontend/src/mocks/handlers.ts`: `MockPlan` com `ageRangeId`; `planRow` com `ageRange` (das `ageRanges` do mock); `planFields` sem nome, frequência 1 a 3, `ageRangeId` válido; nome gerado em `POST`/`PUT`; `planTaken` pela combinação; `planConflict` sem campo; `GET /plans` com `validOtherUnits`; `/plans/options` com `ageRanges`; `activate` com a mesma colisão; cenário `planosCanvas` (`canvasPlans`) com faixas e nomes gerados: "Jiu-Jitsu · 3x por semana · Adulto", "Jiu-Jitsu · Livre · Adulto", "Jiu-Jitsu · 2x por semana · Infantil", "Muay Thai · 2x por semana · Adulto" e o desativado "Jiu-Jitsu · 2x por semana · Adulto" (não colide com nenhum ativo).
  - Testes: `PlansPage.test.tsx` (CA10, CA11, CA14), `PlanFormDialog.test.tsx` (CA12, CA13), `src/mocks/plans.msw.test.ts` e `src/mocks/cenarios-listas.msw.test.ts` (nomes do cenário e colisão no MSW).
  - `frontend/visual/casos.ts`: passos de `plano-editar` ("Editar o plano Jiu-Jitsu · 3x por semana · Adulto"), `plano-desativar` ("… Jiu-Jitsu · Livre · Adulto") e `plano-desativado` ("… Jiu-Jitsu · 2x por semana · Adulto"), com os caracteres especiais escapados como já se faz no arquivo.
  - `frontend/e2e/listas-modelo.spec.ts`: título de `/planos` "Planos".
- Telas que este item pode mudar (referências que podem ser regeradas, 1440 e 390, claro e escuro): `planos`, `plano-novo`, `plano-editar`, `plano-desativar`, `plano-desativado` (a lista fica atrás da janela e do painel). Qualquer outra referência que mude é defeito.
- Reuso: `Modalities.normalize` (chave), `SegmentedChoice`, `Badge`, `MoneyField` (já mostra "R$ 0,00" como placeholder), `PageHeader`/`ListPage` como em `BenefitsPage`, `MultiFilter`, `ApiStatusException(ErrorCode.CONFLICT)`, o padrão de `MigrationIT` (`config.target(...)`).
- Riscos: (1) o índice novo reprova fixture de IT que insere dois ativos iguais — percebido pelos ITs da T2 e, nos demais, pelo CI; a T2 procura antes com grep. (2) Divergência entre o formato do nome no Java e na prévia do front — coberta pelo CA1/CA12 com o mesmo texto esperado. (3) Mudança dos nomes no MSW atingir outra tela — mitigada pela D7 (só o cenário `planosCanvas`, usado só na tela de planos).
- Contagem de arquivos contáveis prevista: 23 (back 11, front 11, seed 1). Divisão em etapas abaixo.

## 5. Tarefas

Etapa 1: servidor, banco e contrato

- [x] T1: migração `V71__plan_generated_name.sql` e caso em `MigrationIT` — cobre CA8 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=MigrationIT -Djacoco.skip=true`
- [x] T2: `PlanWrite`, `Plans`, `PlanController` (nome gerado, faixa etária, 1x, colisão 409, filtro `validOtherUnits`, `ageRanges` nas opções) e `AgeRanges.update` (renomeia planos); procurar com `grep -rln "insert into plan " backend/src/test/java` fixtures que inserem dois ativos na mesma combinação e corrigi-las — cobre CA1 a CA7, CA9, CA14, CA15 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test='PlanWriteIT,PlanListIT,PlanDetailIT,AgeRangeIT' -Djacoco.skip=true` (mais cada IT cuja fixture mudou)
- [x] T3: `docs/openapi.yaml` e `infra/seed/13-planos.sql` — cobre CA16 — prova: `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest'` e `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=SeedDataIT -Djacoco.skip=true`

Etapa 2: MSW e telas

- [x] T4: MSW (`handlers.ts`: nome gerado, faixa, 1x, colisão, filtro, opções, cenário `planosCanvas`) e `usePlans.ts` — cobre CA16 (lado MSW) — prova: `cd frontend && npx vitest run src/mocks/plans.msw.test.ts src/mocks/cenarios-listas.msw.test.ts`
- [x] T5: `PlansPage.tsx`, `PlanFilters.tsx` e textos em `pt-BR.json` (tela só de planos, colunas, filtro, botão único) — cobre CA10, CA11, CA14 — prova: `cd frontend && npx vitest run src/features/plans/PlansPage.test.tsx`
- [x] T6: `PlanFormDialog.tsx` e textos (sem nome, prévia, faixa, 1x, Sim/Não, 409) — cobre CA12, CA13 — prova: `cd frontend && npx vitest run src/features/plans/PlanFormDialog.test.tsx src/features/plans/PlanInspectDrawer.test.tsx`

Etapa 3: ponta a ponta e referências

- [x] T7: `e2e/listas-modelo.spec.ts` (título "Planos") — cobre CA17 — prova: `cd frontend && npx vitest run src/components/layout/shell.test.ts src/test/noInternalAnchors.test.ts src/test/routePattern.test.ts` e `npm run e2e -- e2e/listas-modelo.spec.ts`
- [x] T8: passos de `plano-editar`, `plano-desativar` e `plano-desativado` em `visual/casos.ts` e regerar só as referências de "Telas que este item pode mudar", conferindo a imagem de diferença de cada uma — não cobre critério: passo 4 do fluxo da issue (casos visuais das telas mexidas) — prova: `npm run test:visual:docker -- --update-snapshots -g "planos|plano-novo|plano-editar|plano-desativar|plano-desativado" --workers=2` e `git status frontend/visual/referencias` só com esses casos.

## 6. Decisões

- D1: o servidor gera e guarda o nome em `plan.name` (e `name_key`) ao criar e editar, em vez de calcular na leitura. Motivo: 17 consultas fora do pacote leem `plan.name` (matrícula, cobranças, portal) e continuam iguais. Alternativa descartada: montar o nome em cada consulta. O campo `name` enviado pelo cliente é ignorado, não recusado, para não quebrar cliente antigo.
- D2 (muda o comportamento): renomear uma faixa etária recalcula o nome dos planos que a usam (R6). Motivo: RNF-54 ("nunca descreva algo que o registro não é"). Alternativa descartada: nome congelado na criação. O nome da modalidade não é editável hoje (só ativação), então não precisa do mesmo tratamento.
- D3 (muda o comportamento): na migração, o plano ativo que ainda colidir depois de tentar a faixa etária pelo nome antigo é desativado (fica o mais antigo) e listado no PR e no `raise notice`. Motivo: o índice único exige; plano desativado continua nas matrículas que já o usam (RN-PLA-06), então nenhuma cobrança muda; e não há ambiente publicado até a Sprint 22, só dados locais e seed. Alternativa descartada: deixar a migração falhar e pedir decisão ao dono a cada base. A desativação pela migração não grava auditoria (não há pessoa nem sessão).
- D4: um só botão "Novo plano" também com a lista vazia (sem botão no estado vazio). Motivo: RF-PLA-01 ("um só botão"). Alternativa: botão no vazio além do cabeçalho.
- D5: a coluna e o filtro "Outras unidades" só aparecem quando a organização usa "Depende do plano", como a coluna já fazia. Motivo: nos outros casos o plano sempre guarda falso (RF-PLA-03) e a coluna diria "Não" para todos. Alternativa: coluna sempre visível.
- D6: a rota `GET /plans/summary` fica (contrato, MSW e `PlanSummaryIT` sem mudança); só a tela deixa de chamá-la. Motivo: retirar rota não é pedido do item. Alternativa: remover rota, contrato e teste.
- D7: no MSW, só os planos do cenário `planosCanvas` (unidade Sul, usados só na tela de planos) passam a ter nome gerado; os planos de `initialPlans` mantêm o nome atual. Motivo: eles aparecem em matrícula, troca de plano e portal, e mudar o nome mudaria referências de telas fora do item (regra "Escopo das telas"). Planos criados ou editados no MSW recebem o nome gerado.
- D8: o conflito (409) não aponta campo: a janela mostra a mensagem num aviso. Motivo: a colisão é da combinação (modalidade, frequência e faixa), não de um campo só. Alternativa: apontar o erro em "Frequência".
- D9: o nome gerado é guardado com até 200 caracteres (antes 60), porque a modalidade e a faixa etária (até 40) somam mais que 60.
- Suposição: o nome da faixa etária aparece como está cadastrado ("Infantil", "Juvenil", "Adulto"), sem as idades. Se o dono quiser as idades no nome, muda só `Plans.planName` e a prévia do front.
- Suposição: "Editar como botão visível" já é atendido pelo botão "Editar" da coluna de ações; ele continua, com o rótulo acessível "Editar o plano <nome gerado>".

## Construção

Rodada 1 (construir, 04/12/2026).

- T1: `V71__plan_generated_name.sql` (coluna `age_range_id`, frequência 1 a 3, nome até 200, nomes gerados para os existentes, faixa atribuída quando o nome antigo cita exatamente uma faixa da organização, desativa os repetidos com `raise notice`, índice único `plan_unit_offer`) e `MigrationIT.v71PlanGeneratedName` — prova: `MigrationIT` 9/9 verde.
- T2: `Plans` (linha e detalhe com `ageRange`, `planName`, filtro `validOtherUnits` com 400), `PlanWrite` (nome gerado, faixa da organização ou 400, 1x, colisão 409 sem campo, `ageRanges` nas opções), `PlanController` e `AgeRanges.update` (renomeia os planos da faixa). Testes: `PlanWriteIT`, `PlanListIT`, `PlanDetailIT`, `AgeRangeIT` (CA9). Fixtures que inseriam planos na mesma combinação ganharam faixa própria (`EnrollmentFixtures.planAgeRange`): `BillingFixtures`, `EnrollmentFixtures`, `PortalRequestBase`, `PlanSummaryIT`, `BenefitEndIT`, `BenefitGrantIT`, `BenefitListIT`, `EnrollmentChangesIT`, `EnrollmentEndIT`, `StudentReachIT`; `PlanRateNoticeIT` passou a colidir pela frequência — prova: os 85 ITs que usam plano (lista de `grep -rln "plan" backend/src/test/java` com fixtures de plano, mais `SeedDataIT`, `HomologationSeedIT`, `MigrationIT`) com `OpenApiContractTest` e `ContractRoutesTest`; 9 falharam na 1ª passada por fixture, corrigidos, e os 10 (com `RepricingIT`) rodados de novo, todos verdes.
- T3: `docs/openapi.yaml` (`ageRange`, `PlanInput` sem `name`, `ageRangeId`, frequência `[1, 2, 3]`, `PlanOptions.ageRanges`, parâmetro `validOtherUnits`) e `infra/seed/13-planos.sql` (nomes gerados, uma faixa Infantil) — prova: `OpenApiContractTest` 4/4, `ContractRoutesTest` 3/3, `SeedDataIT` 28/28, `HomologationSeedIT` 8/8.
- T4: MSW (`handlers.ts`: `planName` igual ao servidor, `ageRange` na linha, colisão pela combinação sem campo, 1x, faixa inválida 400, filtro `validOtherUnits`, `ageRanges` nas opções, renomeia ao renomear faixa; cenário `planosCanvas` com nomes gerados), `cenarios/alunos.ts` e `usePlans.ts` (sai `PlanSummary`) — prova: `plans.msw.test.ts` e `cenarios-listas.msw.test.ts` 18/18.
- T5: `PlansPage.tsx` (título "Planos", sem cartões nem pílulas, um só "Novo plano", coluna Faixa etária, Sim/Não), `PlanFilters.tsx` (filtro "Outras unidades" só com "Depende do plano") e `pt-BR.json` — prova: `PlansPage.test.tsx` 16/16 (CA10, CA11, CA14).
- T6: `PlanFormDialog.tsx` (sem Nome, prévia do nome gerado, Faixa etária, 1x, Sim/Não, 409 com o texto do CA13) — prova: `vitest run src/features/plans` 43/43 (`PlanFormDialog`, `PlanInspectDrawer`, `DeactivatePlanDialog`, `PlansPage`).
- T7: `e2e/listas-modelo.spec.ts` (título "Planos") e `ManagementShell.test.tsx` (título de `/planos`) — prova: `shell.test.ts`, `noInternalAnchors.test.ts`, `routePattern.test.ts`, `ManagementShell.test.tsx`, `baseComponentClasses.test.ts` 286/286; `npx playwright test e2e/listas-modelo.spec.ts` 2/2 (a tela abre dentro da moldura). Observação: `npm run e2e -- e2e/listas-modelo.spec.ts` filtra `@critical` e não acha teste nesse spec; rodado direto pelo Playwright.
- T8: passos de `plano-editar`, `plano-desativar` e `plano-desativado` em `visual/casos.ts` com os nomes gerados — prova: `npm run test:visual:docker -- --update-snapshots -g "planos|plano-novo|plano-editar|plano-desativar|plano-desativado" --workers=2` 20/20; `git status frontend/visual/referencias` só com esses 5 casos (1440 e 390, claro e escuro). Conferidas `planos-1440-claro` e `plano-novo-1440-claro`. Docker: nenhuma imagem nova nem container sobrando.
- Lint e tipos: `npm run lint` e `npm run typecheck` verdes.

Referências visuais regeradas: `planos`, `plano-novo`, `plano-editar`, `plano-desativar`, `plano-desativado` (4 cada). Motivo: tela só de planos, coluna Faixa etária, Sim/Não, nomes gerados e janela sem Nome.

Arquivos contáveis: 39 (back 21 com a migração, front 16, contrato 1, seed 1); previstos 23. A diferença são as fixtures de IT e testes de tela que citavam os nomes antigos.

Desvios:
- Fixtures de ITs fora da lista da T2 mudaram (faixa etária própria por plano) porque inseriam dois planos ativos na mesma combinação; nenhuma regra mudou.
- `PlanWriteIT.clean` trocou o `delete` tabela a tabela por `PostgresIT.truncateCascade`: na passada conjunta, o `delete from plan` quebrava quando outro IT deixava matrícula apontando para um plano (regra "Testes e banco").
- `PlanRateNoticeIT` deixou de trocar o nome (não existe mais) e prova a colisão pela frequência.
- `ManagementShell.test.tsx` (fora da lista de testes da especificação) esperava o título antigo "Planos e benefícios"; passou a "Planos".
- Textos `deactivateDialog.items.reactivate` e `activateConflict` passaram a citar a combinação, como o 409 (testes de `DeactivatePlanDialog` e `PlanInspectDrawer` ajustados).
- `Plans` ganhou um mapeador de linha comum a lista e detalhe.

### Correção da rodada 1

Causa: `produto` (o MSW passou a recusar a combinação repetida e um teste antigo criava plano igual ao ativo).

- `enrollment.msw.test.ts` ("agenda o plano novo…") criava no MSW um Jiu-Jitsu livre sem faixa no Centro, que agora colide com o "Jiu-Jitsu Livre" ativo (409) — arquivos: `frontend/src/mocks/enrollment.msw.test.ts` (corpo do `POST /plans` com `weeklyFrequency: 2`, sem `name`; o que o teste prova não muda) — prova: `npx vitest run src/mocks/enrollment.msw.test.ts` → 12/12; `npm run lint` e `npm run typecheck` → verdes.
- Sugestões opcionais da verificação (auditoria `plan.updated` no rename da faixa, espaço depois da vírgula) não aplicadas.

### Correção da entrega

Causa: `produto` (rodada de CI 1; o e2e criava plano com `name`, que agora é gerado).

- `e2e/matricula.spec.ts` "Coordenador troca a turma e transfere a modalidade pela ficha": o `POST /plans` deixa de mandar `name` e a transferência escolhe o plano pelo nome gerado "Jiu-Jitsu · Livre" (único plano da Unidade Leste criada no teste); o que o teste prova não muda — arquivos: `frontend/e2e/matricula.spec.ts` — prova: `npm run e2e -- e2e/matricula.spec.ts` → 3/3; `npm run lint` e `npm run typecheck` → verdes. Outros specs de `e2e/` e `visual/` que tocam planos (`listas-modelo`, `moldura-fixa`, `casos.ts`, `telas.visual.ts`) não criam plano com nome; nenhum outro cita "Leste Mensal".

## Verificação

### Rodada 1 — CORRIGIR_CODIGO — 04/12/2026, estado f2c1e72e2983797b25cffe6535e386766550347c

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `PlanWriteIT.create` (nome "Jiu-Jitsu · 2x por semana", `plan.created` com o nome); IT verde |
| CA2 | PASSOU | `PlanWriteIT.ageRangeName` ("Judô · Livre · Infantil" → "Judô · 3x por semana · Infantil", antes e depois em `plan.updated`) |
| CA3 | PASSOU | `PlanWriteIT.valid` manda `name` "Qualquer coisa" em todos os casos; `create` confere que o texto não aparece na resposta nem na auditoria |
| CA4 | PASSOU | `PlanWriteIT.invalid` (faixa de outra organização e inexistente, no POST e no PUT, 400 `ageRangeId`, nada gravado) |
| CA5 | PASSOU | `PlanWriteIT.create` (1x → "… · 1x por semana") e `invalid` (0 e 4 → 400 `weeklyFrequency`) |
| CA6 | PASSOU | `PlanWriteIT.uniqueOffer` (409 `CONFLICT` sem campo, nada gravado; com faixa, outra unidade e outra modalidade 201) |
| CA7 | PASSOU | `PlanWriteIT.activation` (reativar 409) e `update` (terceiro editado para a combinação do ativo 409 e fica como estava) |
| CA8 | PASSOU | `MigrationIT.v71PlanGeneratedName` 9/9 verde |
| CA9 | PASSOU | `AgeRangeIT.renameUpdatesPlans` |
| CA10 | PASSOU | `PlansPage.test.tsx` (CA10 a 1440 e a 390); referência `planos` conferida no Docker |
| CA11 | PASSOU | `PlanListIT.ageRangeAndOtherUnits` e `PlansPage.test.tsx` (CA11, coluna e filtro) |
| CA12 | PASSOU | `PlanFormDialog.test.tsx` (CA12); `plano-novo-1440-claro.png` aberta: sem "Nome", "Nome do plano", "R$ 0,00", Sim/Não |
| CA13 | PASSOU | `PlanFormDialog.test.tsx` (CA13) |
| CA14 | PASSOU | `PlansPage.test.tsx` (CA14 allowed/denied), `PlanFormDialog.test.tsx` (CA14), `PlanWriteIT.crossUnit` |
| CA15 | PASSOU | `PlanWriteIT.permissions` e `isolation` |
| CA16 | PASSOU | `OpenApiContractTest` 4/4 e `ContractRoutesTest` 3/3 (dentro de `mvnw test`), `SeedDataIT` 28/28, `plans.msw.test.ts` verde |
| CA17 | PASSOU | `shell.test.ts`, `noInternalAnchors.test.ts`, `routePattern.test.ts` verdes em `npm test`; `npx playwright test e2e/listas-modelo.spec.ts` 2/2 (e `moldura-fixa.spec.ts` 8/8, que abre `/planos`) |

Comandos (logs fora do repositório, na pasta temporária da sessão, prefixo `v653-`):
- `./backend/mvnw -f backend/pom.xml test` — verde (inclui `OpenApiContractTest` 4/4, `ContractRoutesTest` 3/3).
- `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=<101 ITs> -Djacoco.skip=true` — 533 testes, 0 falhas. Lista: os ITs alterados pelo item, todos os `Plan*IT`, `AgeRangeIT`, `MigrationIT`, `SeedDataIT`, `HomologationSeedIT` e todo IT que usa `BillingFixtures`, `EnrollmentFixtures`, `PortalRequestBase` (e bases derivadas) ou insere em `plan`/`age_range`.
- `npm run lint` — verde; `npm run typecheck` — verde; `npm run build` — verde.
- `npm test` — **1 falha** em 3268 (286 de 287 arquivos verdes): `src/mocks/enrollment.msw.test.ts` › "agenda o plano novo, mantém o atual, limpa ao pedir o atual e recusa o atual sem agendamento". Rodado o arquivo sozinho 3 vezes (`npx vitest run src/mocks/enrollment.msw.test.ts --maxWorkers=2`): falhou nas 3 — falha real.
- `npx playwright test e2e/listas-modelo.spec.ts` 2/2; `npx playwright test e2e/moldura-fixa.spec.ts` 8/8 (`npm run e2e -- <spec>` filtra `@critical` e não acha teste no primeiro).
- `npm run test:visual:docker -- -g "planos|plano-novo|plano-editar|plano-desativar|plano-desativado" --workers=2` (sem `--update-snapshots`) — 20/20 passaram: `planos`, `plano-novo`, `plano-editar`, `plano-desativar`, `plano-desativado` (1440 e 390, claro e escuro) → passou. Docker: nenhuma imagem nova nem container sobrando (comparado `docker images` antes e depois).

Achados:
- obrigatório, código, `frontend/src/mocks/enrollment.msw.test.ts` linha 120 (teste "agenda o plano novo…") — esperado: `npm test` verde; observado: `TypeError: Cannot read properties of undefined (reading '0')` na linha 121, porque o `POST /plans` da linha 120 (unidade Centro, modalidade `…0103` = Jiu-Jitsu, sem `weeklyFrequency`, sem faixa) agora colide com o "Jiu-Jitsu Livre" ativo (`…0602`) pela regra nova do MSW (`planTaken` por modalidade, frequência e faixa) e recebe 409, então `created.id` é indefinido; evidência: log de `npm test` e 3 de 3 falhas rodando o arquivo sozinho; o teste não falha na base (o item mudou o MSW). Corrigir: no corpo do `POST /plans` desse teste, mandar uma combinação livre (ex.: `weeklyFrequency: 2`, sem `name`), mantendo o que o teste prova (agendar o plano novo). Regra violada: regressão reduzida vermelha (AGENTS.md, "Quem roda o quê").
- sugestão, código, `backend/src/main/java/br/com/ctcore/agerange/AgeRanges.java` `renamePlans` — o nome dos planos muda sem `plan.updated` na auditoria (só `age_range.updated`); avaliar registrar, ou anotar no PR que a mudança é derivada do rename auditado.
- sugestão, código, `backend/src/main/java/br/com/ctcore/plan/PlanController.java` linha do `list` — falta espaço depois da vírgula em `validOtherUnits),PageRequest`; em `PlanWrite.update`, `before.name(),before.valueCents()` idem.

Instáveis: nenhum.

### Rodada 2 — OK — 04/12/2026, estado 04f7588790c6c33618a3869f51b3632951d4c080

Diff desde a rodada 1 (`f2c1e72e…`): só `frontend/src/mocks/enrollment.msw.test.ts` (corpo do `POST /plans` com `weeklyFrequency: 2`, sem `name`) e este arquivo. Nenhum código de produção, contrato, MSW ou tela mudou.

| Critério | Status | Evidência |
|---|---|---|
| CA1 a CA9 | PASSOU | mantido da rodada 1; reconfirmado: `PlanWriteIT` 11/11, `AgeRangeIT` 8/8, `MigrationIT` 9/9 |
| CA10 a CA14 | PASSOU | mantido da rodada 1; `npm test` verde (inclui `PlansPage.test.tsx`, `PlanFormDialog.test.tsx`); visual das 5 telas 20/20 |
| CA15 | PASSOU | mantido da rodada 1; `PlanWriteIT` 11/11 |
| CA16 | PASSOU | `mvnw test` 180/180 (inclui `OpenApiContractTest`, `ContractRoutesTest`), `SeedDataIT` 28/28, `plans.msw.test.ts` verde em `npm test` |
| CA17 | PASSOU | `shell.test.ts`, `noInternalAnchors.test.ts`, `routePattern.test.ts` verdes em `npm test`; `npx playwright test e2e/listas-modelo.spec.ts` 2/2 |

Achado obrigatório da rodada 1: corrigido. `npx vitest run src/mocks/enrollment.msw.test.ts --maxWorkers=2` → 12/12; o teste continua provando o agendamento do plano novo (`nextPlan.id` = plano criado).

Comandos (logs na pasta temporária da sessão, prefixo `v653-r2-`):
- `./backend/mvnw -f backend/pom.xml test` — 180 testes, 0 falhas, BUILD SUCCESS.
- `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=PlanWriteIT,PlanListIT,PlanDetailIT,PlanSummaryIT,PlanRateNoticeIT,AgeRangeIT,MigrationIT,SeedDataIT -Djacoco.skip=true` — 72 testes, 0 falhas. O back-end não mudou desde a rodada 1, em que os 101 ITs do item e das fixtures alteradas passaram (533 testes).
- `npm run lint`, `npm run typecheck`, `npm run build` — verdes.
- `npm test` — 287/287 arquivos, 3268/3268 testes.
- `npx playwright test e2e/listas-modelo.spec.ts` — 2/2 (`npm run e2e -- <spec>` filtra `@critical` e não acha teste nesse spec).
- `npm run test:visual:docker -- -g "planos|plano-novo|plano-editar|plano-desativar|plano-desativado" --workers=2` (sem `--update-snapshots`) — 20/20: `planos`, `plano-novo`, `plano-editar`, `plano-desativar`, `plano-desativado` (1440 e 390, claro e escuro) → passou. Docker: `docker images` igual antes e depois, nenhum container sobrando.

Achados:
- sugestão, código, `backend/src/main/java/br/com/ctcore/agerange/AgeRanges.java` `renamePlans` — mantida da rodada 1 (nome dos planos muda sem `plan.updated`; anotar no PR que é derivado do `age_range.updated`).
- sugestão, código, `PlanController.list` e `PlanWrite.update` — mantida da rodada 1 (espaço depois da vírgula).

### Rodada 3 — OK — 04/12/2026, estado 9c68674cb990878513f0f29c4239a0dfb34dfcdd

Diff desde a rodada 2 (`04f7588…`): só `frontend/e2e/matricula.spec.ts` (o `POST /plans` sem `name`; a transferência escolhe "Jiu-Jitsu · Livre", único plano da Unidade Leste criada no teste), `specs/backlog.md` (situação "feito", do commit da entrega) e este arquivo. Nenhum código de produção, contrato, MSW ou tela mudou. Os demais e2e que escolhem plano (`matricula.spec.ts` linhas 133, 138 e 188, "Jiu-Jitsu Livre") usam `initialPlans` do MSW, que mantêm o nome (D7).

| Critério | Status | Evidência |
|---|---|---|
| CA1 a CA9, CA15 | PASSOU | mantido da rodada 2; reconfirmado: ITs do item 72/72 |
| CA10 a CA14 | PASSOU | mantido da rodada 2; `PlansPage.test.tsx` e `PlanFormDialog.test.tsx` verdes em `npm test`; visual das 5 telas 20/20 |
| CA16 | PASSOU | `mvnw test` 180/180 (inclui `OpenApiContractTest`, `ContractRoutesTest`), `SeedDataIT` verde |
| CA17 | PASSOU | `shell.test.ts`, `noInternalAnchors.test.ts`, `routePattern.test.ts` verdes em `npm test`; `npx playwright test e2e/listas-modelo.spec.ts` 2/2 |

Achado da rodada de CI 1 (e2e `matricula.spec.ts:37`): corrigido. `npm run e2e -- e2e/matricula.spec.ts` → 3/3, incluindo "Coordenador troca a turma e transfere a modalidade pela ficha"; o teste continua provando a transferência para o plano da Unidade Leste.

Comandos (logs na pasta temporária da sessão, prefixo `v653-r3-`):
- `./backend/mvnw -f backend/pom.xml test` — 180 testes, 0 falhas.
- `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=PlanWriteIT,PlanListIT,PlanDetailIT,PlanSummaryIT,PlanRateNoticeIT,AgeRangeIT,MigrationIT,SeedDataIT -Djacoco.skip=true` — 72 testes, 0 falhas.
- `npm run lint`, `npm run typecheck`, `npm run build` — verdes.
- `npm test` — 3267/3268; 1 falha em `src/features/announcements/NewAnnouncementPage.test.tsx` › "CA25: o campo de agendamento só aparece em Agendar…" (indicador "Carregando…" ainda na tela). Rodado o arquivo sozinho 3 vezes (`npx vitest run … --maxWorkers=2`): 23/23 nas 3 — instável, fora do item (comunicados; o diff desta rodada é só um spec e2e).
- `npm run e2e -- e2e/matricula.spec.ts` — 3/3; `npx playwright test e2e/listas-modelo.spec.ts` — 2/2.
- `npm run test:visual:docker -- -g "planos|plano-novo|plano-editar|plano-desativar|plano-desativado" --workers=2` (sem `--update-snapshots`) — 20/20: `planos`, `plano-novo`, `plano-editar`, `plano-desativar`, `plano-desativado` (1440 e 390, claro e escuro) → passou. Docker: `docker images` igual antes e depois, nenhum container sobrando.

Achados:
- sugestão, código, `AgeRanges.renamePlans` e espaço depois da vírgula em `PlanController.list`/`PlanWrite.update` — mantidas da rodada 1.

Instáveis:
- `src/features/announcements/NewAnnouncementPage.test.tsx` › "CA25: o campo de agendamento só aparece em Agendar; enviar leva a /comunicados com a confirmação" — 1 falha em 4 execuções (1 na suíte `npm test`, 0 em 3 do arquivo sozinho). Fora do item; para o `maestro` registrar na issue de instabilidade aberta ou abrir uma.

## Entrega

O que muda: o nome do plano é gerado pelo servidor (modalidade, frequência e faixa etária opcional) e não é mais digitado; a frequência aceita "1x"; cada unidade não aceita dois planos ativos com a mesma modalidade, frequência e faixa (409); a faixa etária entra no plano e renomear a faixa renomeia os planos; Financeiro › Planos vira tela só de planos (título "Planos", sem resumo, um só "Novo plano", colunas Faixa etária e Outras unidades, filtro Outras unidades) e a janela de plano não tem mais campo de nome.

Verificação: rodada 3 `OK` (estado `9c68674c…`), que inclui a correção do e2e `matricula.spec.ts` da rodada de CI 1. Back-end: `mvnw test` 180/180; ITs de plano, faixa, migração e seed verdes (72 na rodada 2; 533 testes dos 101 ITs do item e das fixtures alteradas na rodada 1, e o back-end não mudou depois); `SeedDataIT` 28/28. Front-end: `npm test` 287/287 arquivos, lint, typecheck e build verdes; e2e `listas-modelo` 2/2; visual local das 5 telas (`planos`, `plano-novo`, `plano-editar`, `plano-desativar`, `plano-desativado`) 20/20 sem `--update-snapshots`.

Decisões que quem lê precisa saber (ver seção 6): o nome é guardado em `plan.name` (D1); renomear faixa recalcula os nomes (D2); a migração V71 desativa planos ativos que continuarem colidindo, mantendo o mais antigo, com `raise notice` (D3); o 409 mostra um aviso sem apontar campo (D8); o nome gerado vai até 200 caracteres (D9).

Limitações: o nome da faixa aparece sem as idades (suposição, muda só `Plans.planName` e a prévia do front). A auditoria de `renamePlans` grava só `age_range.updated`, sem `plan.updated` por plano (sugestão da verificação, não aplicada). A migração V71 não grava auditoria porque não há sessão. A visual do CI de cada caso sai no comentário de merge.

Instáveis: nenhum.

**Rodada de CI (04/12/2026, run 47286087395, `--ci 1`): CORRIGIR_CODIGO.** O `ci-gate` falhou por `e2e`: 126 passaram, 3 instáveis (passaram no retry: `portal-pedidos` strict mode, `recuperar-senha` espera de resposta, `sair-da-conta` axe) e 1 falha de produto causada por este item:
- `e2e/matricula.spec.ts:37` "Coordenador troca a turma e transfere a modalidade pela ficha": timeout de 60 s em `pick(... "Jiu-Jitsu Leste Mensal")`, porque o seletor "Plano na..." não tem essa opção. A causa é o `POST /plans` do próprio teste com `name` (linha 57): o nome agora é gerado (RN-PLA-07), então o plano criado não tem esse nome.
- CI pegou o que o local não pegou: o e2e de `matricula` não foi rodado localmente (a verificação rodou só `listas-modelo`, que não usa planos nomeados). Mudança de tipo de prova: e2e, não back-end.
- Correção prevista para `construir --corrigir`: ajustar o teste para achar o plano pelo nome gerado (ou pela modalidade) e rodar `npm run e2e -- matricula.spec.ts` local antes de nova verificação. Rodada de correção (1 de 3), categoria `produto`.
