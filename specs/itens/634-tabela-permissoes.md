# 634 — RF-ACE-09 · Tabela de permissões com selos em texto, por área e com o estado das chaves da unidade

Origem: issue #634 (Sprint 10.5 · Identidade visual), RF-ACE-09 e tabela "Permissões" de `docs/especificacao/02-contas-e-acesso.md`, decisão 27 de `docs/auditoria/decisoes-canvas.md` (19/11/2026). Ajusta o que foi entregue em #487; dependências #611 e #748 já fechadas. Branch: `item/634-tabela-permissoes`.
Tempos: especificar 3 · construir 8 · verificar 9 (regressão 7; 1 rodada) · entregar 1

## 1. Objetivo

Deixar a Tabela de permissões (`/configuracoes/unidades/:id/permissoes`, aberta pela aba Permissões do Professor) legível sem símbolos: linhas agrupadas por área, selos com texto no lugar de ● ○ — U T *, e, nas linhas do Professor que dependem de chave, o estado da chave na unidade aberta com link para a aba. Serve ao Coordenador e ao Administrador, que hoje precisam decifrar a legenda.

Fora do escopo: editar perfis ou chaves nesta tela (continua só consulta); mudar `PermissionTable`, o CSV de testes, a rota `GET /permissions` ou qualquer permissão no servidor; mudar a aba Permissões do Professor (o link "Ver tabela de permissões" já existe); os endereços antigos `/configuracoes/usuarios/permissoes` e `/configuracoes/unidade/permissoes`, que continuam levando à tabela como hoje.

## 2. Requisitos

- R1: a tabela tem uma linha por linha da tabela "Permissões" de `02` (30 linhas, na ordem dela), com o rótulo da primeira coluna sem o trecho entre parênteses, incluindo "Administradores" e "Exigir duas etapas dos Administradores"; a linha "Alunos: lista completa", que não está em `02`, sai (D1).
- R2: as linhas aparecem agrupadas por área, na ordem Alunos, Financeiro, Operação, Comunicação, Pessoas, Configurações, cada grupo com o nome da área como cabeçalho (D2).
- R3: cada célula mostra um selo com texto, "Tudo", "Só consulta", "Nas suas unidades", "Nas turmas dele" ou "Não acessa", tirado do nível e do escopo da linha no mesmo formato do CSV do servidor (D3); o complemento que `02` traz entre parênteses ou depois do símbolo aparece como texto curto ao lado do selo (D4).
- R4: nível e escopo de cada linha batem com `backend/src/test/resources/permission-table.csv` (que o `PermissionTableTest` já compara com `PermissionTable`), e os rótulos batem com a tabela de `02`; mudar um lado sem o outro reprova um teste do front.
- R5: nas cinco linhas do Professor que dependem de chave (ver ficha do aluno, ver contatos, editar e cancelar aulas, enviar comunicado, ver aulas experimentais), a célula do Professor mostra "Ligada nesta unidade" ou "Desligada nesta unidade" conforme `settings.teacherPermissions` da unidade do endereço, como link para a aba Permissões do Professor dessa unidade (D5).
- R6: não há mais legenda de símbolos nem "Voltar aos usuários"; o voltar ("Voltar à unidade") leva à aba Permissões do Professor da unidade (`/configuracoes/unidades/:id?aba=teacher`), e o subtítulo diz qual unidade está aberta (D6).
- R7: a tela tem os quatro estados: carregando enquanto lê a unidade, erro com "Tentar de novo", sem permissão (Professor, ou 403/404 da unidade) e, como a tabela é fixa, não há vazio (D7); abaixo de 640 px cada linha vira bloco com os três perfis, agrupado por área, sem rolagem horizontal a 360 px.
- R8: selos legíveis sem cor (o texto é a informação), axe sem violações nos dois temas, textos em `pt-BR.json`; caso visual `configuracoes-permissoes` atualizado e e2e da tela abrindo dentro da moldura.

## 3. Critérios de aceite

- CA1 (R1, R4): dado `02-contas-e-acesso.md`, quando o teste lê a tabela "Permissões", então a matriz do front tem 30 linhas, na mesma ordem, e cada rótulo em `pt-BR.json` é igual à primeira coluna sem o trecho entre parênteses; não existe linha `studentsFull`.
- CA2 (R4): dado o CSV do servidor, então as chaves da matriz, na ordem, são as 30 permissões do CSV (uma por linha) e os três níveis/escopos de cada linha são iguais aos do CSV.
- CA3 (R4, R5): dado `02`, então a célula do Professor tem `*` em `02` se e só se o nível da linha no CSV tem chave (`#n`).
- CA4 (R3): dado o Coordenador na tabela, então a linha "Unidades" mostra "Tudo", "Não acessa", "Não acessa"; "Configurações da organização" mostra "Tudo", "Só consulta", "Não acessa"; "Agenda: ver" mostra "Tudo", "Nas suas unidades", "Nas turmas dele"; "Assinatura e faturas" mostra para o Administrador "Não acessa" com o complemento "só a faixa de aviso"; "Relatórios" mostra para o Professor "Nas turmas dele" com "só o próprio resumo".
- CA5 (R2): dado a tela larga, então há seis grupos com os cabeçalhos Alunos, Financeiro, Operação, Comunicação, Pessoas e Configurações, nessa ordem, e cada linha está no grupo de D2.
- CA6 (R5): dado a unidade u1 com `studentRecord` desligada e as outras quatro chaves ligadas, e a u2 com `announcements` desligada, quando abre `/configuracoes/unidades/u1/permissoes`, então "Alunos: abrir a ficha" mostra "Desligada nesta unidade" e "Comunicados" mostra "Ligada nesta unidade"; em `/configuracoes/unidades/u2/permissoes`, "Comunicados" mostra "Desligada nesta unidade"; cada um é link para `/configuracoes/unidades/<id>?aba=teacher`.
- CA7 (R6): dado a tela, então não há o texto "● pode", não há "Voltar aos usuários", "Voltar à unidade" aponta para `/configuracoes/unidades/u1?aba=teacher` e o subtítulo traz o nome da unidade u1.
- CA8 (R7): dado `GET /units/u1` pendente, então aparece o carregando; dado 500, o erro com "Tentar de novo", que lê de novo e mostra a tabela; dado 403 ou 404, o estado sem permissão; dado o Professor, "Esta área não está disponível para o seu perfil".
- CA9 (R7): dado 360 px, então não há `table`, cada linha é um bloco com os três perfis sob o cabeçalho da área, e a página não rola na horizontal.
- CA10 (R8): axe sem violações nos temas claro e escuro, na tela larga e a 360 px; nenhum texto de tela fora de `pt-BR.json` (`npm run lint`).
- CA11 (R8): dado o Coordenador em Configurações › Unidades › unidade › aba Permissões do Professor, quando clica "Ver tabela de permissões", então a tabela abre dentro da moldura (menu visível), mostra os selos e o estado das chaves, e "Voltar à unidade" volta com a aba Permissões do Professor selecionada (e2e).
- CA12 (R8): o caso visual `configuracoes-permissoes` (1440 e 390, claro e escuro) tem a referência regerada e só ela.

## 4. Plano técnico

- Dados: não muda.
- API: não muda. A tela passa a ler `GET /api/v1/units/{id}` (já existe, já no contrato, `UnitDetail.settings.teacherPermissions`), com a permissão `UNIT_SETTINGS` que a rota já exige; o servidor continua a barreira (403/404 fora do alcance).
- Interface:
  - `permissionMatrix.ts`: `MATRIX` passa a ter 30 linhas, uma por permissão do CSV, na ordem de `02`: `{ id, key, area, grants }` (`key` única no lugar de `keys[]`; `plansBenefits` vira `benefits` e `plans`, `collections` vira `collections` e `chargeAdjustments`; `studentsFull` sai). Novas funções puras: `sealOf(grant)` → `"all" | "read" | "units" | "classes" | "none"` (regra em D3) e `teacherKeyOf(grant)` → `TeacherKey | null` (o `#n` é o índice em `TEACHER_KEYS`). `AREAS` com a ordem de R2.
  - `PermissionsTablePage.tsx`: lê `useUnitDetail(id)` e mostra `LoadingState`, `ErrorState` (com `retry`), `ForbiddenState` conforme `status`; `PageHeader` com subtítulo da unidade e o "Voltar à unidade" para `hrefOf("unitSettings", { id }) + "?aba=teacher"`; sem a legenda. Tela larga: uma `table` em cartão, um `tbody` por área com a primeira linha `th colSpan={4} scope="rowgroup"` com o nome da área; cada célula com `Badge` (tom em D3) + complemento opcional em texto pequeno; na célula do Professor com chave, abaixo do selo, `Link` "Ligada/Desligada nesta unidade" para a aba. Abaixo de 640 px (`useBelowSm`): um bloco por área (cabeçalho `h2`) com a lista atual de `dl` por linha, agora com selos.
  - `pt-BR.json` (`permissionsTable`): rótulos de `02` em `rows.<id>.label`; `seals.{all,read,units,classes,none}`; `notes.<id>.<PERFIL>` só onde houver complemento (D4); `areas.<area>`; `keyOn`, `keyOff`, `subtitle`; saem `legend`, `area` antigo (cabeçalho da 1ª coluna vira "Área ou ação" mantido) e os textos de símbolo por célula.
  - Quatro estados, 360 px e axe nos dois temas; regras de rotas (RNF-56) inalteradas: a rota já está em `routes.ts` e a moldura é da rota-pai.
- Telas que este item pode mudar: só a Tabela de permissões (caso visual `configuracoes-permissoes`, 1440 e 390, claro e escuro). A aba Permissões do Professor (`configuracoes-unidade-professor`) não muda; se o visual dela reprovar, é defeito do item.
- Segurança: não se aplica além do que existe — a tela só lê; a rota exige `UNIT_SETTINGS` no front (`RequireArea`) e no servidor; o Administrador só lê unidades do seu alcance (403/404 vira sem permissão).
- Arquivos (vistos no repositório):
  - `frontend/src/features/users/permissionMatrix.ts` — `MATRIX`, `MatrixRow`, novas `sealOf`, `teacherKeyOf`, `AREAS`.
  - `frontend/src/features/users/permissionMatrix.test.ts` — testes contra o CSV e contra `docs/especificacao/02-contas-e-acesso.md` (lida com `readFileSync` como o CSV já é).
  - `frontend/src/features/users/PermissionsTablePage.tsx` — `Content`.
  - `frontend/src/features/users/PermissionsTablePage.test.tsx` — casos novos e atualização dos de "29 linhas", "Dias sem aula", "● — —", "Voltar à unidade" (href com `?aba=teacher`).
  - `frontend/src/i18n/pt-BR.json` — bloco `permissionsTable`.
  - `frontend/e2e/configuracao-unidade.spec.ts` — teste novo (CA11).
  - `frontend/visual/referencias/configuracoes-permissoes-{1440,390}-{claro,escuro}.png` — regeradas.
- Reuso: `useUnitDetail` e `TEACHER_KEYS` (`features/units/useUnitSettings.ts`), `Badge` e `TONE_CLASS` (`components/ui/badge.tsx`, `status-tone.ts`), `LoadingState`/`ErrorState`/`ForbiddenState` (`components/states`), `PageHeader`, `useBelowSm`, `hrefOf`; caso visual existente `configuracoes-permissoes` em `visual/casos.ts` (unidade `...0023` do MSW, `studentRecord` desligada, as outras ligadas: já mostra os dois estados). MSW e OpenAPI não mudam.
- Riscos: (1) o teste que lê `02` quebra se alguém reescrever a tabela da especificação — é o objetivo (R4), mas a leitura deve achar a tabela pelo cabeçalho "| Área / ação |", não por número de linha; (2) `Badge` dentro de célula a 390 px pode estourar a largura — o bloco a 360 px tem prova (CA9); (3) testes de outras telas que buscam "Tabela de permissões" ou o texto "Voltar à unidade" (`UnitTeacherTab.test.tsx`, `routes.test.ts`) — rodar os testes de `features/users` e `features/units` na construção.

## 5. Tarefas

- [x] T1: reescrever `permissionMatrix.ts` (30 linhas, `key`, `area`, `sealOf`, `teacherKeyOf`, `AREAS`) e os textos de `permissionsTable` em `pt-BR.json` (rótulos de `02`, selos, complementos, áreas, chaves, subtítulo); reescrever `permissionMatrix.test.ts` com as comparações contra o CSV e contra `02` e os casos de `sealOf` — cobre CA1, CA2, CA3, parte de CA4 — prova: `cd frontend && npx vitest run src/features/users/permissionMatrix.test.ts`
- [x] T2: refazer `PermissionsTablePage.tsx`: leitura da unidade e quatro estados, subtítulo, voltar para `?aba=teacher`, sem legenda, grupos por área, selos com complemento, estado da chave como link; bloco por área abaixo de 640 px; atualizar `PermissionsTablePage.test.tsx` (selos, grupos, chaves em u1 e u2 com `server.use`, estados, 360 px, axe nos dois temas) — cobre CA4, CA5, CA6, CA7, CA8, CA9, CA10 — prova: `cd frontend && npx vitest run src/features/users src/features/units/UnitTeacherTab.test.tsx src/routes.test.ts`
- [x] T3: teste e2e em `e2e/configuracao-unidade.spec.ts`: Coordenador abre a aba Permissões do Professor, clica "Ver tabela de permissões", vê a tela na moldura, um selo, "Desligada nesta unidade" na ficha, e "Voltar à unidade" volta com a aba selecionada — cobre CA11 — prova: `cd frontend && npm run e2e -- e2e/configuracao-unidade.spec.ts`
- [x] T4: regerar só a referência visual da tela (mudança visual pedida) — cobre CA12 — prova: `cd frontend && npm run test:visual:docker -- --update-snapshots -g "configuracoes-permissoes" --workers=2`

## 6. Decisões

- D1 (muda o comportamento): as linhas seguem 1 a 1 a tabela de `02` (30 linhas, uma por permissão do servidor, mesma ordem do CSV); "Planos e benefícios" e "Cobranças, pagamentos, estorno, renegociação" se dividem como em `02`, e "Alunos: lista completa" sai, porque `02` não a tem e o servidor não tem permissão própria para ela. Rótulos de `02` sem o trecho entre parênteses (ex.: "Feriados e recessos" no lugar de "Dias sem aula"). Motivo: a issue manda bater com `02` e com o servidor, e a especificação vence o texto anterior. Alternativa descartada: manter as 29 linhas do canvas.
- D2: áreas por onde a tela fica no menu ou pelo assunto: **Alunos** — lista simples, abrir a ficha, contatos e emergência, cadastrar/editar/matricular/encerrar, Graduação, Aulas experimentais; **Financeiro** — Benefícios, Planos, Cobranças e pagamentos, Estorno/renegociação/cancelar cobrança; **Operação** — Início da unidade, "Todas as unidades" (consolidado), Turmas, Agenda: ver, Agenda: editar e cancelar aula, Feriados e recessos, Relatórios; **Comunicação** — Comunicados; **Pessoas** — Professores, Administradores; **Configurações** — Configurações da unidade, Configurações da organização, Unidades, Assinatura e faturas, Auditoria, Exportar listas, Exportação completa, Importar, Liberar acesso de suporte, Exigir duas etapas dos Administradores. Dentro da área, a ordem de `02`. Motivo: a issue lista as seis áreas sem dizer onde fica cada linha; Assinatura vai para Configurações porque é onde fica no menu (RF-ORG-09). Alternativa: um grupo "Relatórios" próprio, descartado porque a issue não o lista.
- D3: o selo sai do nível e do escopo (formato do CSV), não de texto por célula: `NONE` e `NOTICE` → "Não acessa"; `READ` → "Só consulta"; `FULL` ou `OWN` com escopo `ALL` → "Tudo", `UNITS` → "Nas suas unidades", `CLASSES` → "Nas turmas dele". Tom do `Badge`: "Tudo", "Nas suas unidades" e "Nas turmas dele" em `ok`, "Só consulta" em `info`, "Não acessa" em `neutral`; o texto é a informação (sem depender da cor). Motivo: um teste prova o selo direto contra o CSV/servidor. Alternativa: selo escrito à mão por célula em `pt-BR.json`, descartada porque não dá para provar contra o servidor.
- D4: o complemento de `02` vira texto curto ao lado do selo, só onde existe: Coordenador "várias unidades de uma vez" (Feriados), "todas as unidades" (Comunicados), "consolidado" (Relatórios); Administrador "só a faixa de aviso" (Assinatura); Professor "sempre, sem chave" (lista simples), "sem valores, plano, benefício, CPF, endereço nem situação financeira" (ficha), "nas turmas dele" (contatos, Aulas experimentais, Graduação — onde o nível é `READ` com escopo `CLASSES`), "só o próprio resumo" (Relatórios), "vê as suas pela Agenda" (Turmas); e na linha Planos, "unidade fora do alcance: lista vazia, não erro" fica fora por ser regra de API, não de quem acessa. Motivo: mantém a informação de `02` sem os símbolos. Alternativa: descartar os complementos, o que perde informação da especificação.
- D5 (muda o comportamento): o estado da chave aparece abaixo do selo do Professor, como link com o próprio texto ("Ligada nesta unidade"/"Desligada nesta unidade") para a aba Permissões do Professor; a unidade é a do endereço (`:id`), lida de `GET /units/{id}`. A tela, que era estática, passa a depender dessa leitura. Motivo: RF-ACE-09 pede o estado "na unidade aberta" com link para a aba. Alternativa: link separado "Alterar", descartado por duplicar alvo de clique.
- D6: sai a legenda de símbolos (os selos já são texto) e o subtítulo passa a ser o nome da unidade aberta, para o estado das chaves ter referência. O voltar mantém o texto "Voltar à unidade" e passa a abrir a aba Permissões do Professor (`?aba=teacher`). Alternativa: texto "Voltar às permissões do Professor", descartada por ser longa no celular.
- D7: a tela não tem estado vazio: a tabela é fixa e sempre tem 30 linhas; os outros três estados vêm da leitura da unidade (403 e 404 viram sem permissão, como em `useUnitDetail`).
- Suposição: o caso visual `configuracoes-permissoes` já usa a unidade `...0023` do MSW com `studentRecord` desligada e as outras quatro ligadas, então mostra os dois estados de chave sem mudar o MSW; se não mostrar, a construção ajusta só o dado dessa unidade no caso, sem mexer em outros casos.

## Construção

- T1 — arquivos: `frontend/src/features/users/permissionMatrix.ts` (30 linhas com `key` e `area`, `AREAS`, `sealOf`, `teacherKeyOf`), `frontend/src/i18n/pt-BR.json` (bloco `permissionsTable`: rótulos de `02`, `areas`, `seals`, `notes`, `keyOn`/`keyOff`, `subtitle`; saem `legend` e os textos de símbolo), `frontend/src/features/users/permissionMatrix.test.ts` (lê a tabela de `02` pelo cabeçalho "| Área / ação |" e o CSV) — prova: `npx vitest run src/features/users/permissionMatrix.test.ts` → 6 de 6 passaram
- T2 — arquivos: `frontend/src/features/users/PermissionsTablePage.tsx` (lê `useUnitDetail`, carregando/erro/sem permissão, subtítulo "Unidade aberta: <nome>", voltar para `?aba=teacher`, um `tbody` por área com `th scope="rowgroup"`, `Badge` com complemento e link do estado da chave; abaixo de 640 px uma `section` com `h2` por área), `frontend/src/features/users/PermissionsTablePage.test.tsx` (CA4 a CA10, chaves em u1 e u2, 403/404, 500 com "Tentar de novo", 360 px, axe nos dois temas) — prova: `npx vitest run src/features/users src/features/units/UnitTeacherTab.test.tsx src/routes.test.ts` → 5 arquivos, 86 de 86 passaram
- T3 — arquivos: `frontend/e2e/configuracao-unidade.spec.ts` (teste `@critical` novo: aba Permissões do Professor › "Ver tabela de permissões" › moldura, selo, "Desligada nesta unidade" na ficha, "Ligada nesta unidade" em Comunicados, 360 px sem rolagem horizontal, "Voltar à unidade" com a aba selecionada) — prova: `npm run e2e -- e2e/configuracao-unidade.spec.ts` → 4 de 4 passaram
- T4 — prova: `npm run test:visual:docker -- --update-snapshots -g "configuracoes-permissoes" --workers=2` → 4 de 4 passaram; imagem 390 escuro conferida: grupos por área, selos, complementos e os dois estados de chave (unidade Sul do MSW, `studentRecord` desligada), sem mudar o MSW
Testes do item: os de T1 a T3 acima, verdes; também `npm run lint` e `npm run typecheck` → sem erros; `npx vitest run src/test src/i18n src/components/ui/status-tone.test.ts src/shell.test.ts src/features/telasCanvas src/components/tokens.test.ts` → todos passaram (baseComponentClasses, rotas, telasCanvas e tokens). Regressão: não roda nesta fase (AGENTS.md, "Quem roda o quê").
Desvios: (1) o complemento opcional usa `i18n.exists` antes do `t`, porque fora de produção chave ausente lança erro (`src/i18n/index.ts`); (2) nos testes, o `server.use` de cada estado usa `/api/v1/units/u1`, porque `/api/v1/units/:id` também casa com `/units/reachable`; (3) a suposição do caso visual valeu (a unidade do caso já tem `studentRecord` desligada), nenhum dado do MSW mudou.
Referências visuais: `frontend/visual/referencias/configuracoes-permissoes-1440-claro.png`, `-1440-escuro.png`, `-390-claro.png`, `-390-escuro.png` (só a tela do item).
Contagem de arquivos contáveis: 6 (código, testes, i18n e e2e).
Não é do item: nenhum.

## Verificação

### Rodada 1 — OK — 04/12/2026, estado 6c00e4e95c9a8848a1256b3e6642b7ffe49c6c37

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `permissionMatrix.test.ts` "CA1" lê a tabela de `02` pelo cabeçalho e compara os 30 rótulos na ordem; `studentsFull` ausente; conferido à mão contra `02` (linhas 81–110) |
| CA2 | PASSOU | "CA2" compara `[key, ...grants]` com o CSV inteiro, na ordem |
| CA3 | PASSOU | "CA3": `*` no Professor em `02` ⇔ `teacherKeyOf` não nulo; índices `#n` batem com `TEACHER_KEYS` (announcements, agendaEdit, studentContacts, trialClasses, studentRecord) |
| CA4 | PASSOU | `PermissionsTablePage.test.tsx` "CA4" (Unidades, Configurações da organização, Agenda: ver, Assinatura/Adm, Relatórios/Professor) e referência 1440 claro conferida |
| CA5 | PASSOU | "CA5": seis `rowgroup` com cabeçalhos na ordem e 30 linhas; linhas de D2 conferidas em `permissionMatrix.ts` |
| CA6 | PASSOU | "CA6" para u1 e u2 (ficha e Comunicados, link `/configuracoes/unidades/<id>?aba=teacher`); e2e mostra "Desligada"/"Ligada" |
| CA7 | PASSOU | "CA7": sem "● pode" nem "Voltar aos usuários", voltar com `?aba=teacher`, subtítulo "Unidade aberta: Unidade Centro" |
| CA8 | PASSOU | casos "CA8": carregando (delay infinito), 500 → "Tentar de novo" → tabela, 403 e 404 → sem permissão, Professor → área indisponível |
| CA9 | PASSOU | "CA9" (sem `table`, h2 por área, 90 `dd`) e e2e a 360 px com `scrollWidth ≤ 360` |
| CA10 | PASSOU | axe nos dois temas, larga e 360 px (vitest); `npm run lint` sem erros |
| CA11 | PASSOU | `npm run e2e -- e2e/configuracao-unidade.spec.ts` → 4 de 4, inclui o teste novo da tabela dentro da moldura |
| CA12 | PASSOU | só as 4 referências `configuracoes-permissoes-*` mudaram (`git diff --stat`); visual local sem `--update-snapshots` passou |

Comandos (em `frontend/`):
- `npm run lint` → 0; `npm run typecheck` → 0; `npm run build` → 0
- `npm test` → 289 arquivos, 3351 testes, todos passaram (inclui `shell.test.ts`, `noInternalAnchors.test.ts`, `routePattern.test.ts`, `baseComponentClasses.test.ts`)
- `npm run e2e -- e2e/configuracao-unidade.spec.ts` → 4 de 4 passaram
- `npm run test:visual:docker -- -g "configuracoes-permissoes|configuracoes-unidade-professor" --workers=2` → 8 de 8: configuracoes-permissoes 1440/390 claro/escuro → passou; configuracoes-unidade-professor 1440/390 claro/escuro → passou (tela que não pode mudar, conferida)
- Back-end não tocado: sem `mvnw test`. Visual inteiro, `test:cov` e `e2e` inteiro: só no CI.

Segue o padrão de rotas e telas: testes de rotas verdes e e2e da tela abrindo dentro da moldura.

Achados:
- sugestão, código, `PermissionsTablePage.tsx` (`th scope="row"` sem `align-top`) — o rótulo da linha fica centralizado na vertical enquanto as células ficam no topo; nas linhas com complemento o rótulo desce em relação ao selo (ver referência 1440). Opcional: `align-top` no `th`.

Instáveis: nenhum.

## Entrega

Tabela de permissões (`/configuracoes/unidades/:id/permissoes`) refeita: linhas agrupadas por área (seis grupos), selos em texto no lugar de ● ○ — U T * (com complemento, como "pode" e "Ligada nesta unidade"), sem legenda de símbolos. Nas linhas do Professor que dependem de chave, o estado da chave na unidade aberta (lida de `GET /units/{id}`) aparece como link para a aba Permissões do Professor. Voltar leva a `?aba=teacher`. Abaixo de 640 px, cada área vira um bloco, sem rolagem horizontal a 360 px. Os quatro estados (carregando, erro com "Tentar de novo", sem permissão e sem vazio, D7) estão cobertos.

Verificação: rodada 1 OK (estado `6c00e4e95c9a8848a1256b3e6642b7ffe49c6c37`), CA1 a CA12 passaram. Referências `configuracoes-permissoes-*` (1440/390, claro/escuro) regeradas por ser mudança visual pedida pela issue; o caso `configuracoes-unidade-professor` segue igual.

Decisões: D5 (estado da chave como link na própria linha), D6 (subtítulo com o nome da unidade e voltar para a aba do Professor), D7 (sem estado vazio). Sem mudança no MSW nem no OpenAPI.

Limitações: o `align-top` no rótulo da linha (achado opcional da verificação) não foi aplicado; fica como ajuste visual futuro, sem regra afetada.
