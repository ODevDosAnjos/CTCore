# 656 — RN-TUR-01/02 · Turmas com nome gerado, variação e capacidade de 1 a 30

Origem: issue #656 (Sprint 10.5), `docs/especificacao/06-turmas-e-agenda.md` (RN-TUR-01, RN-TUR-02, RF-TUR-03, RN-AGE-09; alterações de 20/11/2026), RN-MOD-05 de `docs/especificacao/04-modalidades-e-graduacao.md`, RNF-48 e RNF-54 de `docs/especificacao/00-visao-geral.md`, decisões 33 e 34 de `docs/auditoria/decisoes-canvas.md`. Branch: `item/656-turmas-nome-gerado`.
Tempos: especificar 6 min · construir 30 min (3 rodadas) · verificar 39 min (regressão 34 min) (3 rodadas) · entregar 4 min (até o push; 1ª entrega 11:57:56 a 11:58:10, correção do CI 12:25:54 a 12:29)

<!-- Fase 2: especificação. Escrita por `especificar`, que grava só as seções 1 a 6. -->

## 1. Objetivo

O nome da turma deixa de ser digitado: o servidor o gera da modalidade, da faixa etária, da variação (campo novo, lista fixa) e dos dias com o horário de início, e recusa duas turmas ativas com o mesmo nome na unidade. A capacidade passa a ser obrigatória, de 1 a 30. A janela de turma mostra o nome gerado enquanto se preenche e avisa os feriados das próximas 8 semanas que caem nos dias da turma. Serve ao Coordenador e ao Administrador, que cadastram turmas, e acaba com nomes como "adulto 10%" (RNF-54). Como o nome continua guardado em `training_class.name`, busca, agenda, portal e comunicados passam a mostrar o nome novo sem mudança nos leitores.

Fora do escopo: feriados automáticos na Agenda e em "Feriados e recessos" (#657); mudar os nomes das turmas fictícias do MSW que aparecem em outras telas (D6); mostrar a variação como coluna ou filtro na lista de turmas (a issue não pede); retirar os textos de "sem limite" de capacidade das telas que leem turmas (ficam como estão, sem caso alcançável).

## 2. Requisitos

- R1 (RN-TUR-01, RN-MOD-05): o servidor gera o nome da turma ao criar e ao editar, no formato "<Modalidade> · <Faixa etária> · <Variação> · <dias e hora de início>", sem a faixa e sem a variação quando não houver; o nome enviado pelo cliente é ignorado (D1, D2).
- R2 (RN-MOD-05): a turma tem variação opcional, de uma lista fixa (Gi, No-Gi, Iniciante, Intermediário, Avançado, Competição, Feminino); outro valor é recusado com 400 no campo `variation`.
- R3 (RN-TUR-01): na unidade não existem duas turmas ativas com o mesmo nome gerado (sem caixa nem acento): criar ou editar turma que repetiria o nome é recusado com 409 e nada muda (D3).
- R4 (RN-TUR-02, RNF-48): capacidade obrigatória, inteira, de 1 a 30; vazio, zero, negativo ou acima de 30 é recusado com 400 no campo `capacity`.
- R5 (RNF-54, D4): renomear uma faixa etária recalcula o nome das turmas que a usam.
- R6 (RF-TUR-03, RN-AGE-09): a janela de turma não tem campo de nome; mostra o nome gerado enquanto se preenche, tem o campo "Variação" e exige a capacidade.
- R7 (RF-TUR-03, RN-AGE-09): ao criar turma, e ao editar quando os horários mudam, a janela avisa os feriados nacionais das próximas 8 semanas que caem nos dias da turma; sem mudança de horário na edição, o aviso não aparece (D5).
- R8 (migração): os nomes das turmas existentes são recalculados, com a variação deduzida do nome antigo quando ele a cita (D7); capacidade vazia ou acima de 30 vira 30, e as turmas com mais de 30 alunos ativos são listadas no PR; turma ativa que ainda colidir fica desativada e listada no PR (D8).
- R9 (Pronto quando): busca da lista de turmas, agenda, portal e comunicados mostram o nome gerado (eles leem `training_class.name`).
- R10: o contrato (`docs/openapi.yaml`), os handlers MSW e o seed refletem R1 a R4 e R7.

## 3. Critérios de aceite

- CA1 (R1): dado Coordenador, quando cria turma de Jiu-Jitsu, faixa "Adulto", variação `NO_GI`, segunda e quarta das 19:00 às 20:30 (sem `name` no corpo), então 201 com `name` "Jiu-Jitsu · Adulto · No-Gi · Seg e Qua 19h", `variation` `NO_GI`, e a auditoria `class.created` traz esse nome e a variação.
- CA2 (R1): dado turma de Judô sem faixa nem variação, quarta 17:00 e sábado 09:30, quando é criada, então `name` é "Judô · Qua 17h, Sáb 9h30"; dado segunda, quarta e sexta às 19:00, então o trecho é "Seg, Qua e Sex 19h"; quando a turma é editada para começar às 20:00, então o nome muda e `class.updated` guarda antes e depois.
- CA3 (R1): dado corpo com `name` "adulto 10%", quando cria ou edita, então o nome salvo é o gerado.
- CA4 (R2): dado `variation` "KIDS" ou "", quando cria ou edita, então 400 com campo `variation` e nada é gravado; dado `variation` nulo ou ausente, então a turma fica sem variação.
- CA5 (R3): dado turma ativa "Jiu-Jitsu · Adulto · Seg e Qua 19h" na unidade A, quando cria outra com os mesmos dados (término diferente) na unidade A, então 409 sem campo e nada é gravado; quando cria igual com variação `GI`, ou igual na unidade B, então 201; quando edita uma terceira turma da unidade A para os mesmos dados da primeira, então 409 e a terceira fica como estava.
- CA6 (R4): dado `capacity` nulo, ausente, 0, -1 ou 31, quando cria ou edita, então 400 com campo `capacity`; dado 1 ou 30, então 201/200.
- CA7 (R5): dado turma com a faixa "Infantil", quando a faixa é renomeada para "Kids", então a turma passa a se chamar "… · Kids · …".
- CA8 (R6): dado "Nova turma", quando escolhe modalidade "Jiu-Jitsu", faixa "Adulto", variação "No-Gi" e segunda e quarta às 19:00, então a janela mostra "Jiu-Jitsu · Adulto · No-Gi · Seg e Qua 19h" e não há campo "Nome da turma"; antes de escolher a modalidade mostra "Escolha a modalidade e os horários para ver o nome"; com a capacidade vazia, salvar mostra "Informe um número de 1 a 30." no campo e não chama a API.
- CA9 (R3): dado a API responde 409 ao salvar, então a janela mostra "Já existe uma turma ativa com este nome na unidade. Mude a faixa etária, a variação ou o horário. Nada foi alterado." e continua aberta.
- CA10 (R7): dado as opções com o feriado Tiradentes numa terça dentro das 8 semanas, quando a janela de nova turma tem terça entre os dias, então aparece o aviso com "Tiradentes" e a data (dd/mm); sem terça, o aviso não aparece; na edição, só aparece depois de mudar os horários.
- CA11 (R7): dado `GET /classes/options`, então cada unidade traz `holidays` com `code` e `date` dos feriados nacionais de hoje (no fuso da unidade) até 56 dias depois; o cálculo das 8 semanas tem teste com data fixa (`HolidaysTest`).
- CA12 (R8): dado banco na V72 com, na mesma unidade, turmas ativas "Jiu-Jitsu Adulto" (Seg e Qua 19h, capacidade nula), "Jiu-Jitsu No-Gi" (Seg e Qua 19h, capacidade 40) e "Jiu-Jitsu Turma B" (mesma modalidade, sem faixa, Seg e Qua 19h, mais nova), quando a V73 roda, então a primeira vira "Jiu-Jitsu · Seg e Qua 19h" com capacidade 30, a segunda ganha a variação `NO_GI`, vira "Jiu-Jitsu · No-Gi · Seg e Qua 19h" e capacidade 30, a terceira fica desativada; e o banco passa a recusar capacidade nula, 0 ou 31 e variação fora da lista.
- CA13 (R9): dado turma criada pela API com o nome gerado, quando busca `GET /classes?q=No-Gi` e lê a agenda da semana dela, então a lista e as aulas (`class.name`) trazem o nome gerado.
- CA14 (acesso e isolamento): dado Professor, quando chama `POST /classes`, `PUT /classes/{id}` ou `GET /classes/options`, então 403; dado Administrador, quando cria em unidade fora do alcance, então 403; dado faixa etária de outra organização, então 400 (testes existentes de `permissions`, `isolation` e `optionsScope` continuam verdes com o corpo novo).
- CA15 (R10): o teste de contrato passa com `ClassInput` sem `name`, com `variation` (enum, nulo) e `capacity` obrigatória de 1 a 30, `ClassRow`/`ClassDetail` com `variation`, `ClassOptions` com `holidays` por unidade; o `SeedDataIT` aplica o seed com os nomes gerados.
- CA16 (padrão de rotas e telas): `shell.test.ts`, `noInternalAnchors.test.ts` e `routePattern.test.ts` verdes e o e2e de `/turmas` criando turma dentro da moldura sem preencher nome.

## 4. Plano técnico

- Dados: migração `V73__class_generated_name.sql` (a criar), com reversão manual comentada no topo, como as outras:
  - `training_class.variation text` com check `in ('GI','NO_GI','BEGINNER','INTERMEDIATE','ADVANCED','COMPETITION','WOMEN')`;
  - variação deduzida do `name_key` antigo (D7), na ordem: `no-gi`/`nogi`/`no gi` → `NO_GI`; palavra `gi` → `GI`; `iniciante` → `BEGINNER`; `intermediario` → `INTERMEDIATE`; `avancado` → `ADVANCED`; `competicao` → `COMPETITION`; `feminino` → `WOMEN`;
  - capacidade nula ou acima de 30 vira 30; `raise notice` com o id de cada turma cujo número de alunos ativos passa de 30 (mesma contagem de `TrainingClasses.activeStudents`); troca o check de `capacity` por `capacity is not null and capacity between 1 and 30` e `set not null`;
  - troca o check de `name` para 2 a 200 caracteres;
  - recalcula `name` e `name_key` de todas as turmas no formato do R1 (dias de `training_class_schedule` com os rótulos Seg…Dom, agrupados pela hora de início, "a, b e c" dentro do grupo e ", " entre grupos, hora como "19h"/"9h30"); antes, nos grupos de ativas que colidiriam, desativa as mais novas (`created_at`, `id`), mantendo a mais antiga, com `raise notice` de cada id (D8); o índice único `training_class_unit_name` existente passa a valer para o nome gerado.
- API: `POST /classes` e `PUT /classes/{id}`: corpo sem `name` (ignorado se vier), com `variation` opcional (enum acima; outro valor 400 `variation`) e `capacity` obrigatória de 1 a 30 (400 `capacity`); 409 `CONFLICT` sem campo quando o nome gerado já está ativo na unidade. `ClassRow` e `ClassDetail` ganham `variation` (código ou nulo). `GET /classes/options`: cada `UnitOption` ganha `holidays: [{code, date}]` (feriados nacionais de hoje, no fuso da unidade, até 56 dias depois). Quem pode: igual (Coordenador; Administrador nas suas unidades).
- Interface: `ClassFormDialog` sem o campo "Nome da turma"; entram o seletor "Variação" ("Nenhuma" + as sete) depois da faixa etária, o nome gerado só para leitura (rótulo "Nome da turma", texto de espera até haver modalidade e um horário completo), a capacidade obrigatória (dica "De 1 a 30. Só avisa; não impede matrícula") e o `Banner` de aviso dos feriados (tom de aviso, lista "Tiradentes · ter, 21/04"), na criação sempre que algum dia escolhido tem feriado e na edição só com `changed`; 409 mostra o texto do CA9 em `Banner`. Lista, painel e demais telas não mudam. Quatro estados, 360 px e axe nos dois temas seguem os testes existentes da janela.
- Segurança: sem mudança de permissão; a variação é validada no servidor contra a lista; a faixa continua conferida na organização da sessão (código + RLS); a auditoria `class.created`/`class.updated` ganha `variation` no retrato e traz o nome gerado; o link do grupo continua fora da auditoria.
- Arquivos (back-end, vistos):
  - `backend/src/main/java/br/com/ctcore/trainingclass/TrainingClassWrite.java`: `Input` troca `name` por `String variation`; `clean` valida variação e capacidade obrigatória (deixa de validar nome); `create`/`update` buscam os nomes da modalidade e da faixa e gravam `variation`, `name = TrainingClasses.className(...)` e `name_key`; `refuseTakenName` e `nameTaken()` usam o nome gerado e devolvem 409 sem campo; `snapshot` ganha `variation`; `options` lê `unit.timezone` e preenche `holidays`; `UnitOption` ganha `List<HolidayRef> holidays` (record novo `HolidayRef(String code, String date)`).
  - `backend/src/main/java/br/com/ctcore/trainingclass/TrainingClasses.java`: `Row`, `Detail` e `Head` ganham `String variation` (consultas de `list`, `get`/detalhe leem `c.variation`); novo `public static String className(String modality, String ageRange, String variation, List<Slot> schedule)` e o mapa fixo código → rótulo da variação.
  - `backend/src/main/java/br/com/ctcore/agenda/Holidays.java`: classe e `Holiday` públicas; novo `public static List<Holiday> between(LocalDate from, LocalDate to)` (de `from` inclusive a `to` exclusive), reaproveitado por `next12Months`.
  - `backend/src/main/java/br/com/ctcore/agerange/AgeRanges.java`: `update` chama também `renameClasses(who, id, name)`, que recalcula `name`/`name_key` das turmas com a faixa usando `TrainingClasses.className`.
  - `backend/src/main/resources/db/migration/V73__class_generated_name.sql` (a criar).
  - `infra/seed/10-turmas.sql`: nomes gerados (ex.: "Jiu-Jitsu · Adulto · Seg e Qua 19h", "Jiu-Jitsu · Infantil · Qua 17h, Sáb 9h", "Jiu-Jitsu · Adulto · Ter e Qui 7h"), a desativada "Jiu-Jitsu Avançado" com variação `ADVANCED` e capacidade 30; conferir com `grep -rn "Jiu-Jitsu Adulto\|Judô Infantil\|Muay Thai" infra/seed` os outros seeds que buscam turma pelo nome.
  - Testes: `TrainingClassWriteIT` (CA1 a CA6, CA11 forma, CA13, CA14; os corpos dos testes existentes trocam `name` por dados que gerem nomes distintos e ganham capacidade), `TrainingClassIT`/`TrainingClassDetailIT` (`variation` na linha e no detalhe), `AgeRangeIT` (CA7), `MigrationIT` (CA12, `target("72")` → V73), `HolidaysTest` (CA11, `between` com datas fixas). Fixtures de outros ITs que inserem turma com capacidade nula ou acima de 30 (`grep -rn "insert into training_class " backend/src/test/java`) passam a usar capacidade de 1 a 30; cada IT com fixture alterada entra na prova da tarefa.
- Contrato: `docs/openapi.yaml` — `ClassInput` (sem `name`, `variation` enum nulo, `capacity` obrigatória 1–30), `ClassRow` e `ClassDetail` (`variation`, `capacity` inteiro), `ClassOptions` (`holidays` em cada unidade), descrição do 409.
- Arquivos (front-end, vistos):
  - `frontend/src/features/classes/useClasses.ts`: `ClassRow`/`ClassDetail` com `variation`; `ClassInput` sem `name`, com `variation` e `capacity: number`; `ClassOptions` com `holidays` por unidade.
  - `frontend/src/features/classes/classText.ts`: novo `classNameText(t, { modality, ageRange, variation, schedule })` com `hourText` e `Intl.ListFormat` (mesmo formato do Java) e `holidaysOn(holidays, weekdays)` (filtra pelo dia da semana ISO).
  - `frontend/src/features/classes/ClassFormDialog.tsx`: `FieldName` troca `name` por `variation`; sai o estado `name` e a validação dele; entram `variation`, a prévia do nome, o aviso de feriados e a capacidade obrigatória; 409 com o texto novo.
  - `frontend/src/i18n/pt-BR.json` (`classes.*`): `variations.{GI,NO_GI,BEGINNER,INTERMEDIATE,ADVANCED,COMPETITION,WOMEN}` ("Gi", "No-Gi", "Iniciante", "Intermediário", "Avançado", "Competição", "Feminino"); `form.variation` "Variação", `form.noVariation` "Nenhuma", `form.namePending`, `form.holidays` ("Feriados nos dias da turma nas próximas 8 semanas: {{list}}"), `form.holidayItem` ("{{name}} · {{day}}, {{date}}"); `form.capacityHelp` e `form.conflict` com os textos novos; saem `form.nameHelp` e `form.nameInvalid` (se nenhum outro arquivo usar). Os nomes dos feriados vêm de `noClassDays.holidays.*`.
  - `frontend/src/mocks/handlers.ts`: `MockClass` com `variation`; `classRow`/`classDetail` com `variation`; `classFromInput` gera o nome (mesma função de `classText`, sem i18n: rótulos fixos do simulado), valida variação e capacidade obrigatória, 409 sem campo; `/classes/options` com `holidays` de `nextHolidays` (`mocks/noClassDays.ts`) limitados a 56 dias; turmas iniciais com capacidade 30 onde era nula (a desativada "Boxe Noturno"), mantendo os nomes (D6).
  - Testes: `ClassFormDialog.test.tsx` (CA8, CA9, CA10), `classText.test.ts` (formato do nome, igual aos textos do CA1/CA2), `src/mocks/classes.msw.test.ts` (nome gerado, variação, capacidade, 409).
  - `frontend/e2e/turmas.spec.ts`: o teste "Coordenador cria uma turma" deixa de preencher "Nome da turma", confere o nome gerado na janela e na lista.
  - `frontend/visual/casos.ts`: `turma-nova`, `turma-editar` e `turma-titular-inativo` continuam com os mesmos passos (nenhum preenche nome); só as referências mudam.
- Telas que este item pode mudar (referências que podem ser regeradas, 1440 e 390, claro e escuro): `turma-nova`, `turma-editar`, `turma-titular-inativo`. Qualquer outra referência que mude é defeito (a lista `turmas` e o `turma-painel` não mudam, pela D6).
- Reuso: `Modalities.normalize` (chave), `Holidays` (agenda), `nextHolidays` do MSW, `hourText` e `scheduleText` de `classText.ts`, `Banner`, `Field`/seletor como o de faixa etária na própria janela, `NumberField` da capacidade, `ApiStatusException(ErrorCode.CONFLICT)`, o padrão de `MigrationIT` (`config.target(...)`) e o de `AgeRanges.renamePlans`.
- Riscos: (1) formato do nome divergente entre Java, SQL da migração e front — coberto pelos mesmos textos esperados em `TrainingClassWriteIT`, `MigrationIT` e `classText.test.ts`. (2) Fixtures de ITs com capacidade nula ou nomes que passam a colidir — a T2 procura com grep; o resto o CI pega. (3) Seeds que buscam turma pelo nome antigo — conferidos na T3 com grep e pelo `SeedDataIT`. (4) O aviso de feriados depende de "hoje": a prova usa `vi.setSystemTime` no front e data fixa no `HolidaysTest`.
- Contagem de arquivos contáveis prevista: 21 (back 11, front 9, seed 1). Dividido em etapas abaixo.

## 5. Tarefas

Etapa 1: servidor, banco e contrato

- [x] T1: migração `V73__class_generated_name.sql` e caso em `MigrationIT` — cobre CA12 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=MigrationIT -Djacoco.skip=true`
- [x] T2: `TrainingClasses.className`, `TrainingClassWrite` (variação, capacidade obrigatória, nome gerado, 409 sem campo, feriados nas opções), `Holidays.between` e `AgeRanges.renameClasses`; procurar com `grep -rn "insert into training_class " backend/src/test/java` fixtures com capacidade nula ou acima de 30 e corrigi-las — cobre CA1 a CA7, CA11, CA13, CA14 — prova: `./backend/mvnw -f backend/pom.xml test -Dtest=HolidaysTest` e `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test='TrainingClassWriteIT,TrainingClassIT,TrainingClassDetailIT,AgeRangeIT' -Djacoco.skip=true` (mais cada IT cuja fixture mudou)
- [x] T3: `docs/openapi.yaml` e `infra/seed/10-turmas.sql` (e seeds que buscam turma pelo nome) — cobre CA15 — prova: `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest'` e `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=SeedDataIT -Djacoco.skip=true`

Etapa 2: MSW e janela

- [x] T4: `classText.ts` (`classNameText`, `holidaysOn`), `useClasses.ts` e MSW (`handlers.ts`: nome gerado, variação, capacidade, 409, feriados nas opções) — cobre CA15 (lado MSW) — prova: `cd frontend && npx vitest run src/features/classes/classText.test.ts src/mocks/classes.msw.test.ts`
- [x] T5: `ClassFormDialog.tsx` e textos em `pt-BR.json` (sem nome, prévia, variação, capacidade obrigatória, aviso de feriados, 409) — cobre CA8, CA9, CA10 — prova: `cd frontend && npx vitest run src/features/classes/ClassFormDialog.test.tsx`

Etapa 3: ponta a ponta e referências

- [x] T6: `e2e/turmas.spec.ts` (criar sem nome, conferir o nome gerado) — cobre CA16 — prova: `cd frontend && npx vitest run src/components/layout/shell.test.ts src/test/noInternalAnchors.test.ts src/test/routePattern.test.ts` e `npm run e2e -- e2e/turmas.spec.ts`
- [x] T7: regerar só as referências de "Telas que este item pode mudar", conferindo a imagem de diferença de cada uma — não cobre critério: passo 4 do fluxo da issue (prints das telas mexidas) — prova: `npm run test:visual:docker -- --update-snapshots -g "turma-nova|turma-editar|turma-titular-inativo" --workers=2` e `git status frontend/visual/referencias` só com esses casos.

## 6. Decisões

- D1: o servidor gera e guarda o nome em `training_class.name` (e `name_key`) ao criar e editar, em vez de montar na leitura. Motivo: mais de 20 classes fora do pacote leem `training_class.name` (agenda, portal, comunicados, alunos, cobranças) e passam a mostrar o nome novo sem mudança (R9). Alternativa descartada: montar o nome em cada consulta. O `name` enviado pelo cliente é ignorado, não recusado, como no #653.
- D2: formato do trecho de horário: dias agrupados pela hora de início, na ordem da semana; dentro do grupo "Seg, Qua e Sex", entre grupos ", " ("Qua 17h, Sáb 9h30"); hora sem zero à esquerda e sem ":00" ("7h", "19h30"), como o `hourText` da lista. O término não entra (RN-TUR-01 fala só do início). Alternativa: "e" entre grupos, menos legível com três ou mais grupos.
- D3: o conflito de nome (409) não aponta campo: a janela mostra a mensagem num aviso. Motivo: o nome não é mais um campo; a colisão vem da combinação. Mesma escolha do #653 (D8).
- D4 (muda o comportamento): renomear uma faixa etária recalcula o nome das turmas que a usam (RN-TUR-01: "muda sozinho quando esses dados mudam"; RNF-54). A modalidade da turma não muda na edição e o nome da modalidade não é editável, então não precisa do mesmo tratamento.
- D5: na edição, o aviso de feriados considera todos os dias do horário novo e aparece só quando os horários mudaram (RF-TUR-03: "sem mudança de horário nenhum dos dois aparece"). Na criação aparece assim que um dia escolhido tem feriado. Os feriados vêm do servidor em `GET /classes/options`, por unidade e no fuso dela, para a regra ter uma fonte só (`Holidays`). Alternativa descartada: calcular os feriados no navegador.
- D6: no MSW, as turmas fictícias iniciais mantêm os nomes atuais; só as turmas criadas ou editadas no simulado recebem o nome gerado. Motivo: elas aparecem na agenda, no portal, nos comunicados e na matrícula, e mudar o nome mudaria referências visuais de telas fora do item (regra "Escopo das telas"). O "Pronto quando" de busca, agenda, portal e comunicados é provado no servidor (CA13), onde todos leem a mesma coluna. Mesma escolha do #653 (D7).
- D7 (muda o comportamento): na migração, a variação de cada turma é deduzida do nome antigo quando ele cita uma das sete (ex.: "Jiu-Jitsu No-Gi" → No-Gi, "Jiu-Jitsu Avançado" → Avançado). Motivo: não perder a informação que estava no nome e reduzir colisões. Alternativa: todas sem variação.
- D8 (muda o comportamento): na migração, a turma ativa que ainda colidir depois da variação deduzida é desativada (fica a mais antiga) e listada no `raise notice` e no PR. Motivo: o índice único exige, e não há ambiente publicado até a Sprint 22 (só dados locais e o seed, que não colide). A turma desativada continua com o histórico e os alunos dela continuam listados (RN-TUR-03); a desativação pela migração não grava auditoria (sem pessoa nem sessão). Alternativa descartada: deixar a migração falhar.
- D9: capacidade acima de 30 (o banco aceitava até 200) também vira 30 na migração, porque o check novo exige; as turmas com mais de 30 alunos ativos ficam "Acima da capacidade" (RN-TUR-02, só avisa) e são listadas no PR. A issue fala "30 ou o número de alunos ativos, se maior, limitado a 30", que dá sempre 30.
- D10: o nome é guardado com até 200 caracteres (antes 80), porque modalidade, faixa (até 40), variação e sete dias com horas diferentes passam de 80.
- Suposição: o nome da faixa etária entra como está cadastrado ("Adulto", "Infantil"), sem as idades, como no #653. Se o dono quiser outro formato, muda só `TrainingClasses.className`, a migração e `classNameText`.
- Suposição: a variação não ganha coluna nem filtro na lista de turmas (ela já aparece no nome). Se o dono quiser filtrar por variação, é item novo.

## Construção

Etapa 1: servidor, banco e contrato
- T1 — arquivos: `backend/src/main/resources/db/migration/V73__class_generated_name.sql` (criado), `backend/src/test/java/br/com/ctcore/db/MigrationIT.java` (caso `v73ClassGeneratedName`) — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=MigrationIT -Djacoco.skip=true` → 11 testes, 0 falhas (rodado de novo depois do `default 30`, verde)
- T2 — arquivos: `TrainingClasses.java` (`variation` em `Row`/`Detail`/`Head`, `VARIATIONS`, `className`), `TrainingClassWrite.java` (`Input`/`Clean` com `variation`, capacidade obrigatória, `generatedName`, 409 sem campo, auditoria com `variation`, `HolidayRef` e `holidays` nas opções pelo fuso da unidade), `agenda/Holidays.java` (pública, `between`), `agerange/AgeRanges.java` (`renameClasses`); testes `HolidaysTest` (`eightWeeks`), `TrainingClassWriteIT` (novos `generatedName`, `scheduleText`, `holidaysAndReaders`; `uniqueName`, `validation`, `update`, `permissions`, `isolation`, `create` ajustados ao nome gerado e à capacidade obrigatória), `TrainingClassIT` (fixture com capacidade 30 por padrão, check 31, `variation` na linha), `TrainingClassDetailIT` (`variation` no detalhe), `AgeRangeIT` (CA7 em `renameUpdatesPlans`), `LessonGenerationIT` (corpo sem `name`, com capacidade) — prova: `./backend/mvnw -f backend/pom.xml test -Dtest=HolidaysTest` → 4 testes verdes; `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test='TrainingClassWriteIT,TrainingClassIT,TrainingClassDetailIT,AgeRangeIT' -Djacoco.skip=true` → 39 testes, 0 falhas; `-Dit.test='LessonGenerationIT,EnrollmentCountsIT'` → 5 testes, 0 falhas
- T3 — arquivos: `docs/openapi.yaml` (`ClassInput` sem `name`, com `variation` e `capacity` obrigatória; `ClassVariation`; `variation` em `ClassRow`; `holidays` em cada unidade de `ClassOptions`; 409 sem `fields`), `infra/seed/10-turmas.sql` (nomes gerados, `variation`, a desativada "Jiu-Jitsu · Avançado · Sex 20h" com `ADVANCED` e capacidade 30), `SeedDataIT` (confere que o nome e a chave de cada turma do seed são os de `TrainingClasses.className`) — prova: `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest'` → 7 testes verdes; `... -Dit.test=SeedDataIT ...` → 28 testes, 0 falhas. Os outros seeds só referenciam turma pelo id (`md5('ctcore-seed-class-…')`), nenhum pelo nome.

Etapa 2: MSW e janela
- T4 — arquivos: `frontend/src/features/classes/classText.ts` (`VARIATIONS`, `className`, `classNameText`, `holidaysOn`), `classText.test.ts`, `useClasses.ts` (`variation`, `ClassInput` sem `name`, `holidays` nas opções), `frontend/src/mocks/handlers.ts` (`variation`, nome gerado com `className` e rótulos fixos, capacidade obrigatória, 409 sem campo, `holidays` de `nextHolidays` até 56 dias), `src/mocks/classes.msw.test.ts` — prova: `npx vitest run src/features/classes/classText.test.ts src/mocks/classes.msw.test.ts` → verdes (rodados junto com T5: 3 arquivos, 37 testes)
- T5 — arquivos: `ClassFormDialog.tsx` (sem campo de nome; prévia `output` "Nome da turma"; seletor "Variação"; capacidade obrigatória; aviso de feriados em `Banner` de aviso, na edição só com `changed`; 409 com o texto novo), `frontend/src/i18n/pt-BR.json` (`classes.variations.*`, `form.variation`, `noVariation`, `namePending`, `holidays`, `holidayItem`, `capacityHelp` e `conflict` novos; saíram `nameHelp` e `nameInvalid`), `ClassFormDialog.test.tsx` (CA8, CA9, CA10 e os testes antigos sem nome), `ClassesPage.test.tsx` e `ClassPanel.test.tsx` (só `variation: null` no dado fictício) — prova: `npx vitest run src/features/classes/ClassFormDialog.test.tsx` → verde; `npm run lint` → 0; `npm run typecheck` → 0; `npx vitest run telasCanvas tokens src/i18n src/features/classes src/mocks/classes.msw.test.ts src/test/baseComponentClasses.test.ts` → 15 arquivos, 382 testes verdes

Etapa 3: ponta a ponta e referências
- T6 — arquivos: `frontend/e2e/turmas.spec.ts` ("Coordenador cria uma turma" sem preencher nome, confere a prévia "Judô · Sex 19h" e o painel) — prova: `npx vitest run src/components/layout/shell.test.ts src/test/noInternalAnchors.test.ts src/test/routePattern.test.ts` → 3 arquivos, 266 testes verdes; `npm run e2e -- e2e/turmas.spec.ts` → 3 passaram; `npm run e2e:full -- e2e/turmas.spec.ts` → 6 passaram
- T7 — prova: `npm run test:visual:docker -- --update-snapshots -g "turma-nova|turma-editar|turma-titular-inativo" --workers=2` → 12 passaram; `git status frontend/visual/referencias` só com os 12 arquivos desses três casos. Imagens conferidas: `turma-nova` mostra a prévia em espera, "Variação" e a dica da capacidade; `turma-editar` (término de segunda 21:00, relógio fixo em 29/10/2026) mostra "Jiu-Jitsu · Adulto · Seg e Qua 19h" e o aviso "Finados · seg, 02/11"; `turma-titular-inativo` mostra o nome atual "Jiu-Jitsu Manhã" na janela curta. A lista ao fundo não muda (D6). Nenhuma imagem nova no Docker; sem container de prova sobrando.

Testes do item: os de T1 a T7 acima, todos verdes. A regressão (`mvnw test` e `npm test` inteiros, `verify` completo) não rodou: é da verificação e do CI, pela divisão "Quem roda o quê" do `AGENTS.md`.
Desvios:
- Capacidade com `default 30` na V73, além de `not null`: as fixtures de cerca de 20 ITs que inserem turma sem capacidade continuam válidas sem mexer nelas (o plano mandava corrigir uma a uma). Valor nulo explícito continua recusado (CA12). Só o `klass` de `TrainingClassIT`, que passa nulo explicitamente, passou a `coalesce(?, 30)`.
- No front, `capacity` de `TrainingClass`/`ClassDetail` e de `MockClass` continua `number | null`, e a "Boxe Noturno" do MSW continua sem capacidade (o plano pedia 30): mudar a desativada mudaria a lista `turmas`, fora das telas do item, e os textos de "sem limite" ficam sem caso alcançável (fora do escopo, seção 1). Só `ClassInput.capacity` virou `number`.
- `generatedName` lê o nome da modalidade e da faixa numa consulta própria, depois de `checkReferences`, em vez de mudar `checkReferences`.
- Na edição, a prévia mostra o nome atual da turma enquanto faixa, variação e horários não mudam (como a janela de planos no #653), porque as turmas iniciais do MSW mantêm o nome antigo (D6).
- Títulos de teste do front com "issue 656" em vez de "#656" (os testes de cor fixa leem "#NNN" como cor).
- Sem commit por etapa: a skill de construção não faz commit (é da entrega), como no #788.
Referências visuais: `frontend/visual/referencias/turma-nova-{1440,390}-{claro,escuro}.png`, `turma-editar-{1440,390}-{claro,escuro}.png`, `turma-titular-inativo-{1440,390}-{claro,escuro}.png` (12 arquivos).
Não é do item: nada.

### Correção da rodada 1
- Causa: `produto` (fixtures de outras telas criavam turma com `name` e sem `capacity`, recusadas pelo MSW novo).
- `enrollment.msw.test.ts` e `portal-requests.msw.test.ts` sem `name` e com `capacity: 10` no `POST /classes` — arquivos: `frontend/src/mocks/enrollment.msw.test.ts`, `frontend/src/mocks/portal-requests.msw.test.ts` — prova: `npx vitest run src/mocks/enrollment.msw.test.ts src/mocks/portal-requests.msw.test.ts` → 2 arquivos, 18 testes verdes
- Busca pedida pela verificação (`POST /classes` em `frontend/src` e `frontend/e2e`) achou mais dois: `e2e/matricula.spec.ts` (`classBody` sem nome, capacidade 10; nomes gerados "Jiu-Jitsu · Ter 19h", "Jiu-Jitsu · Qui 19h" e "Jiu-Jitsu · Infantil · Sex 19h" nas escolhas e conferências) e `e2e/portal-pedidos.spec.ts` (sem nome, capacidade 10, "Jiu-Jitsu · Ter 19h") — prova: `npm run e2e -- e2e/matricula.spec.ts e2e/portal-pedidos.spec.ts` → 5 passaram; `npm run lint` → 0; `npm run typecheck` → 0
- Sugestões da verificação (`DuplicateKeyException` em `AgeRanges.renameClasses`; V73 e alunos com turma principal) não feitas: opcionais.

### Correção da entrega
- Causa: `produto` (fixture de `ClassWarningsIT` gravava capacidade nula, recusada pelo `not null` da V73; CI run 47359637853).
- `klass(...)` de `ClassWarningsIT` grava `capacity = coalesce(?, 30)`, como o `klass` de `TrainingClassIT`; o trecho "sem capacidade não avisa" de `capacity` (caso que a RN-TUR-02 tornou impossível) passou a "abaixo da capacidade não avisa", com capacidade 30 e um aluno ativo, sem aviso — arquivos: `backend/src/test/java/br/com/ctcore/student/ClassWarningsIT.java` — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=ClassWarningsIT -Djacoco.skip=true` → 4 testes, 0 falhas, BUILD SUCCESS
- Busca dos outros ITs que gravam `capacity` em `training_class` (`EnrollmentConclusionIT`, `EnrollmentCountsIT`, `TrainingClassDetailIT`, `TrainingClassIT`, `TrainingClassWriteIT`, `MigrationIT`): nenhum outro grava nulo fora dos casos de propósito do `MigrationIT`.

## Verificação

### Rodada 1 — CORRIGIR_CODIGO — 04/12/2026, estado 79d1590ccfd73ed360e8a1a5464869a6d91fdfb9

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `TrainingClassWriteIT.generatedName`: 201, nome "Jiu-Jitsu · Adulto · No-Gi · Seg e Qua 19h", `variation` NO_GI, auditoria com nome e NO_GI |
| CA2 | PASSOU | `TrainingClassWriteIT.scheduleText`: "Judô · Qua 17h, Sáb 9h30", "Judô · Seg, Qua e Sex 19h" → 20h, auditoria antes/depois |
| CA3 | PASSOU | `create` e `generatedName` enviam `name` "adulto 10%"; nome salvo é o gerado e a auditoria não tem "10%" |
| CA4 | PASSOU | `validation`: "KIDS" e "" → 400 `variation` (POST e PUT); ausente → `variation` nulo |
| CA5 | PASSOU | `uniqueName`: 409 sem `fields` com término diferente; GI e outra unidade 201; editar a terceira → 409 e nome mantido |
| CA6 | PASSOU | `validation`: nulo, ausente, 0, -1, 31, 201 → 400 `capacity` (POST); nulo, 0, 31 no PUT; 1 e 30 passam |
| CA7 | PASSOU | `AgeRangeIT.renameUpdatesPlans`: "Judô · Kids · Gi · Qua 17h, Sáb 9h" e a chave |
| CA8 | PASSOU | `ClassFormDialog.test.tsx` (prévia de espera, sem textbox "Nome da turma", prévia "Jiu-Jitsu · Adulto · No-Gi · Seg e Qua 19h", capacidade vazia com a mensagem e sem chamada) — arquivo verde na suíte |
| CA9 | PASSOU | `ClassFormDialog.test.tsx` "erro 400 … 409 de nome gerado aparece no aviso": texto novo e janela aberta |
| CA10 | PASSOU | `ClassFormDialog.test.tsx` dois casos CA10 (criação com terça; edição só depois de mudar o término) |
| CA11 | PASSOU | `TrainingClassWriteIT.holidaysAndReaders` (códigos e datas = `Holidays.between(hoje no fuso, +56)` com o `Clock` injetado); `HolidaysTest` verde em `mvnw test` |
| CA12 | PASSOU | `MigrationIT.v73ClassGeneratedName`: nomes, NO_GI, capacidade 30, "Turma B" INACTIVE, checks recusam nulo/0/31/KIDS |
| CA13 | PASSOU | `holidaysAndReaders`: `GET /classes?q=No-Gi` e `GET /agenda` com `class.name` "Judô · No-Gi · Seg e Qua 19h" |
| CA14 | PASSOU | `permissions`, `isolation` e `optionsScope` de `TrainingClassWriteIT` verdes (14 testes, 0 falhas) |
| CA15 | PASSOU | `OpenApiContractTest`/`ContractRoutesTest` verdes dentro de `mvnw test` (181, 0 falhas); `SeedDataIT` 28, 0 falhas (nome do seed = `className`) |
| CA16 | PASSOU | `shell.test.ts`, `noInternalAnchors.test.ts`, `routePattern.test.ts` verdes na suíte; e2e `turmas.spec.ts` 3 passaram ("Coordenador cria uma turma" sem nome, prévia "Judô · Sex 19h", dentro da moldura) |

Comandos:
- `./backend/mvnw -f backend/pom.xml test` → 181 testes, 0 falhas, BUILD SUCCESS
- `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=MigrationIT,TrainingClassWriteIT,TrainingClassIT,TrainingClassDetailIT,AgeRangeIT,LessonGenerationIT,SeedDataIT -Djacoco.skip=true` → 82 testes, 0 falhas
- `npm run lint` → 0; `npm run typecheck` → 0; `npm run build` → 0
- `npm test` → 287 arquivos, 4 falharam (7 testes de 3281)
- reexecução isolada (`npx vitest run <arquivo> --maxWorkers=2`, 3 vezes cada): `NewAnnouncementPage.test.tsx` 3/3 verde; `DailyReceiptsPage.test.tsx` 3/3 verde; `src/mocks/enrollment.msw.test.ts` 3/3 com 1 falha; `src/mocks/portal-requests.msw.test.ts` 3/3 com 4 falhas
- `npm run e2e -- e2e/turmas.spec.ts` → 3 passaram
- `npm run test:visual:docker -- -g "turma-nova|turma-editar|turma-titular-inativo" --workers=2` (sem `--update-snapshots`) → 12 passaram: turma-nova 1440/390 claro/escuro → passou; turma-editar 1440/390 claro/escuro → passou; turma-titular-inativo 1440/390 claro/escuro → passou. Nenhuma referência alterada pela conferência; nenhuma imagem nova nem container de prova sobrando.

Achados:
- obrigatório, código, `frontend/src/mocks/enrollment.msw.test.ts` linha 164 e `frontend/src/mocks/portal-requests.msw.test.ts` linha 27 — esperado: a regressão `npm test` verde (AGENTS.md: item não é verificado com a regressão vermelha); observado: as duas fixtures criam turma no MSW com `POST /classes` sem `capacity` (e com `name`), que o `classFromInput` novo de `handlers.ts` recusa com 400 `capacity`; daí `enrollment.msw.test.ts` "transfere a mesma linha para a unidade nova…" recebe 400 em vez de 422 e `portal-requests.msw.test.ts` falha em 4 testes ("as opções trazem turma…" recebe `classes: []`, etc.); evidência: falha determinística em 3 de 3 execuções isoladas de cada arquivo e na suíte; corrigir: incluir `capacity` de 1 a 30 (e tirar `name`) nos corpos de `POST /classes` desses dois testes, e procurar com `grep -rn '"/classes"' frontend/src --include=*.test.*` outros que façam o mesmo.
- sugestão, código, `backend/src/main/java/br/com/ctcore/agerange/AgeRanges.java` `renameClasses` — o `update` de `name_key` não trata `DuplicateKeyException`: renomear uma faixa para um rótulo de variação (ex.: "Gi") pode colidir com uma turma ativa sem faixa e com essa variação no mesmo horário e virar 500 em vez de 409. Caso raro; se tratar, devolver `CONFLICT`.
- sugestão, especificação, V73 (D8) — a desativação pela migração não confere alunos com a turma como principal, ao contrário de `TrainingClassDeactivation`; aceito pela D8 (só dados locais e seed), mas vale citar no PR com a lista do `raise notice`.

Instáveis:
- `src/features/announcements/NewAnnouncementPage.test.tsx` "CA25: o campo de agendamento só aparece em Agendar…": falhou 1 vez na suíte inteira, passou 3 de 3 isolado. Fora do item.
- `src/features/charges/DailyReceiptsPage.test.tsx` "CA7: com todas as unidades pede a unidade…": falhou 1 vez na suíte inteira, passou 3 de 3 isolado. Fora do item.

### Rodada 2 — OK — 04/12/2026, estado ae06267b89fa55df287e13a2bc231323debbf047

Diff desde a rodada 1 (`79d1590…` → `ae06267…`): só `enrollment.msw.test.ts`, `portal-requests.msw.test.ts`, `e2e/matricula.spec.ts`, `e2e/portal-pedidos.spec.ts` (corpos de `POST /classes` sem `name`, com `capacity`, e os nomes gerados nas escolhas) e o arquivo do item. Código de produção, contrato, migração e back-end sem mudança.

| Critério | Status | Evidência |
|---|---|---|
| CA1 a CA7 | PASSOU | mantido da rodada 1; ITs do item rodados de novo: 82 testes, 0 falhas |
| CA8 a CA10 | PASSOU | mantido da rodada 1; `ClassFormDialog.test.tsx` verde no `npm test` |
| CA11 | PASSOU | mantido da rodada 1; `HolidaysTest` e `TrainingClassWriteIT` verdes |
| CA12 | PASSOU | mantido da rodada 1; `MigrationIT` verde |
| CA13, CA14 | PASSOU | mantido da rodada 1; `TrainingClassWriteIT` 14, 0 falhas |
| CA15 | PASSOU | mantido da rodada 1; `OpenApiContractTest`/`ContractRoutesTest` dentro de `mvnw test` (181, 0 falhas), `SeedDataIT` verde |
| CA16 | PASSOU | `shell.test.ts`, `noInternalAnchors.test.ts`, `routePattern.test.ts` verdes no `npm test`; e2e `turmas.spec.ts` "Coordenador cria uma turma" passou |

Achado obrigatório da rodada 1 (fixtures de `POST /classes` sem `capacity` em `enrollment.msw.test.ts` e `portal-requests.msw.test.ts`): corrigido. Os dois arquivos passam no `npm test`; a busca por `POST /classes` em `frontend/src` e `frontend/e2e` não acha outro corpo sem `capacity` ou com `name` fora de `classes.msw.test.ts`, onde o `name` é de propósito (nome ignorado).

Comandos:
- `./backend/mvnw -f backend/pom.xml test` → 181 testes, 0 falhas
- `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=MigrationIT,TrainingClassWriteIT,TrainingClassIT,TrainingClassDetailIT,AgeRangeIT,LessonGenerationIT,SeedDataIT -Djacoco.skip=true` → 82 testes, 0 falhas, BUILD SUCCESS
- `npm run lint` → 0; `npm run typecheck` → 0; `npm run build` → 0
- `npm test` → 287 arquivos, 3281 testes, 0 falhas
- `npm run e2e -- e2e/turmas.spec.ts e2e/matricula.spec.ts e2e/portal-pedidos.spec.ts` → 8 passaram
- `npm run test:visual:docker -- -g "turma-nova|turma-editar|turma-titular-inativo" --workers=2` (sem `--update-snapshots`) → 12 passaram: turma-nova 1440/390 claro/escuro → passou; turma-editar 1440/390 claro/escuro → passou; turma-titular-inativo 1440/390 claro/escuro → passou. Nenhuma referência alterada pela conferência; nenhuma imagem nova nem container de prova sobrando.

Achados:
- nenhum obrigatório.
- sugestões da rodada 1 (`DuplicateKeyException` em `AgeRanges.renameClasses`; V73 e alunos com turma principal na desativação) continuam em aberto, opcionais.

Instáveis: nenhum nesta rodada (os dois da rodada 1 passaram na suíte inteira).

## Entrega

Turma passa a ter nome gerado (RN-TUR-01) e variação escolhida no formulário (RN-TUR-02), e a capacidade é obrigatória de 1 a 30 (RN-AGE-09; só avisa, não impede matrícula). Mudam: migração `V73__class_generated_name.sql`, contrato `docs/openapi.yaml`, `TrainingClass*`, `AgeRanges`, `Holidays`, `ClassFormDialog` (sem campo "Nome da turma"; seletor "Variação", prévia do nome, aviso de feriados e 409 novo), `classText`, `useClasses`, MSW, `pt-BR.json`, seed `infra/seed/10-turmas.sql`, testes unitários e ITs, e2e `turmas`, `matricula` e `portal-pedidos`, referências visuais `turma-nova`, `turma-editar` e `turma-titular-inativo` (12 arquivos, só delas, com mudança visual pedida).

Verificação: rodada 3 `OK` (estado `8f871255e55eb754f9bb4941ed2d0fef86209567`), que corrige a falha do CI da rodada 2 (ver abaixo). Regressão reduzida rodada: `lint`, `typecheck`, `build`, `npm test`, `mvnw test`, ITs do item incluindo `ClassWarningsIT` (86 verdes), e2e `turmas`, `matricula` e `portal-pedidos`, visual dos três casos com `-g` sem `--update-snapshots`. A suíte visual inteira, `mvnw verify`, `e2e` completo e `test:cov` ficam para o CI.

Decisões: nome gerado só leitura no formulário, com texto de espera até haver modalidade e horário completo; aviso de feriado na criação sempre que houver feriado no dia escolhido e na edição só quando algo mudou; 409 mostra o texto do CA9 em `Banner`.

Limitações: sugestões opcionais da verificação (`DuplicateKeyException` em `AgeRanges.renameClasses`; V73 e alunos com turma principal na desativação) ficam em aberto.

Instáveis: nenhum. Falhas da regressão local: nenhuma.

Falha do CI (run 47359637853, `backend` e `ci-gate` vermelhos; `frontend`, `e2e`, `visual` e `image-*` verdes): `ClassWarningsIT` (`access`, `age` e `capacity`), `DataIntegrityViolation` em `update training_class set age_range_id = ?, capacity = ? where id = ?`: `null value in column "capacity"`. Causa: a V73 deixou `capacity` obrigatória (RN-TUR-02) e o helper `klass(...)` do IT ainda grava capacidade nula quando o teste passa `null`. Causa do item, não de infraestrutura. CI pegou o que o local não pegou: a regressão local e os ITs do item não incluíam `ClassWarningsIT`. Correção: enviar capacidade em todo `klass(...)` do IT, sem mudar a regra.

### Rodada 3 — OK — 04/12/2026, estado 8f871255e55eb754f9bb4941ed2d0fef86209567

Diff desde a rodada 2 (`ae06267…` → `8f87125…`): só `backend/src/test/java/br/com/ctcore/student/ClassWarningsIT.java` (`klass(...)` grava `capacity = coalesce(?, 30)`; o trecho "sem capacidade não avisa" passou a "abaixo da capacidade não avisa", conferindo capacidade 30 e `overCapacity` falso), `specs/backlog.md` (656 "feito") e o arquivo do item. Código de produção, contrato, migração, MSW e telas sem mudança. A falha do CI (run 47359637853) foi só `ClassWarningsIT` (`access`, `age`, `capacity`; 3 erros em 1021 testes), causada pelo `not null` da V73; a correção não muda a regra (capacidade nula é impossível pela RN-TUR-02). A busca por outras fixtures que gravam capacidade nula em `training_class` não achou nenhuma fora dos casos de propósito do `MigrationIT`.

| Critério | Status | Evidência |
|---|---|---|
| CA1 a CA7 | PASSOU | mantido da rodada 1; ITs do item rodados de novo (86 testes, 0 falhas) |
| CA8 a CA10 | PASSOU | mantido da rodada 1; `ClassFormDialog.test.tsx` verde no `npm test` |
| CA11 | PASSOU | mantido da rodada 1; `HolidaysTest` (em `mvnw test`) e `TrainingClassWriteIT` verdes |
| CA12 | PASSOU | mantido da rodada 1; `MigrationIT` verde |
| CA13, CA14 | PASSOU | mantido da rodada 1; `TrainingClassWriteIT` verde |
| CA15 | PASSOU | mantido da rodada 1; `OpenApiContractTest`/`ContractRoutesTest` em `mvnw test` (181, 0 falhas), `SeedDataIT` verde |
| CA16 | PASSOU | mantido da rodada 2; `shell`, `noInternalAnchors`, `routePattern` verdes no `npm test`; e2e `turmas.spec.ts` passou |

Correção do CI conferida: `ClassWarningsIT` 4 testes, 0 falhas (antes 3 erros no CI).

Comandos:
- `./backend/mvnw -f backend/pom.xml test` → 181 testes, 0 falhas, BUILD SUCCESS
- `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=ClassWarningsIT,MigrationIT,TrainingClassWriteIT,TrainingClassIT,TrainingClassDetailIT,AgeRangeIT,LessonGenerationIT,SeedDataIT -Djacoco.skip=true` → 86 testes, 0 falhas, BUILD SUCCESS
- `npm run lint && npm run typecheck && npm run build` → 0
- `npm test` → 287 arquivos, 3281 testes, 0 falhas
- `npm run e2e -- e2e/turmas.spec.ts e2e/matricula.spec.ts e2e/portal-pedidos.spec.ts` → 8 passaram
- `npm run test:visual:docker -- -g "turma-nova|turma-editar|turma-titular-inativo" --workers=2` (sem `--update-snapshots`) → 12 passaram: turma-nova 1440/390 claro/escuro → passou; turma-editar 1440/390 claro/escuro → passou; turma-titular-inativo 1440/390 claro/escuro → passou. Nenhuma referência alterada; nenhum container de prova sobrando.

Achados:
- nenhum obrigatório.
- sugestões da rodada 1 (`DuplicateKeyException` em `AgeRanges.renameClasses`; V73 e alunos com turma principal na desativação) continuam em aberto, opcionais.

Rodadas de correção somadas: 2 (verificação 1 e CI 1), dentro do limite de 3.

Instáveis: nenhum nesta rodada.
