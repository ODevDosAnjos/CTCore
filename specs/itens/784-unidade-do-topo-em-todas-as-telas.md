# 784 — RNF-58 · A unidade escolhida no topo vale em todas as telas e filtros

Origem: issue #784 (Sprint 10.5); RNF-58 em `docs/especificacao/00-visao-geral.md`, RF-ORG-02 em `01-organizacao-e-isolamento.md`; decisão 37 de 28/11/2026 em `docs/auditoria/decisoes-canvas.md` (#781). Depois da #783 (feita), antes da #645. Branch: `item/784-unidade-do-topo-em-todas-as-telas`.
Tempos: especificar 2 min · construir 28 min (1 correção) · verificar 50 min (regressão 44) (4 rodadas) · entregar 2 min

## 1. Objetivo

Um só ponto do front (`useSelectedUnit`) entrega a unidade escolhida no seletor do topo às consultas das telas. Com uma unidade escolhida, o filtro "Unidade" some e a lista traz só ela; em "Todas as unidades" (Coordenador) o filtro aparece e a linha mostra a unidade. Configurações › Unidades com unidade escolhida abre direto a configuração dela. Trocar a unidade recarrega a lista sem recarregar a página e mantém os outros filtros.

Fora do item: back-end e contrato (as rotas já aceitam `unitId` e o servidor já recusa o que está fora do alcance); telas de sprint futura; sino (#783, feito).

## 2. Requisitos

- **R1 (RNF-58).** `useSelectedUnit()` em `features/units/UnitScopeProvider.tsx` devolve `{ unitId?: string; all: boolean }` (`unitId` só com uma unidade escolhida; `all` em "Todas as unidades" ou sem escolha). Todas as telas citadas leem a unidade por ele; as que hoje repetem `selected && selected !== ALL` passam a usá-lo (D1).
- **R2.** Alunos, Professores e Pedidos: a consulta leva o `unitId` do seletor; o filtro "Unidade" só aparece em "Todas as unidades"; um `?unitId=` antigo no endereço é ignorado (D4).
- **R3.** Turmas, Mensalidades (Cobranças, Em atraso, Recebimentos do dia, Prévia), Planos, Benefícios e Comunicados já usam o seletor: nenhum mostra filtro "Unidade" com unidade escolhida e, em "Todas", a linha mostra a unidade (D2).
- **R4.** Agenda e Feriados e recessos: com unidade escolhida, consultam essa unidade e o seletor de unidade da tela some; em "Todas as unidades" o seletor continua, pois a tela é de uma unidade por vez (D3).
- **R5 (RF-ORG-02).** Configurações › Unidades com uma unidade escolhida abre direto a configuração dela (redireciona, sem a lista no histórico); em "Todas as unidades", a lista (D5).
- **R6 (RNF-43).** Trocar a unidade com a lista aberta refaz a consulta sem recarregar a página e mantém os demais filtros e a busca.
- **R7.** Alunos em "Todas as unidades" mostra a coluna Unidade; Professores e Pedidos já trazem a unidade na linha.
- **R8.** Quatro estados, 360 px, axe nos dois temas, textos em pt-BR, padrão de rotas e telas.

## 3. Critérios de aceite

- **CA1 (R1).** Teste do hook: com unidade escolhida devolve `{ unitId, all: false }`; com "Todas", `{ all: true }`.
- **CA2 (R2, R6).** Alunos: com uma unidade escolhida, `GET /students` leva `unitId`, não há filtro "Unidade" e a lista é só dela; em "Todas", sem `unitId` e com o filtro; trocar a unidade faz nova consulta e mantém `modalityId`. Mesmo teste para Professores e Pedidos.
- **CA3 (R2).** Com `?unitId=<outra>` no endereço e uma unidade escolhida, a consulta usa a do seletor.
- **CA4 (R3).** Um teste por tela (Turmas, Mensalidades, Planos, Benefícios, Comunicados), com uma unidade e com "Todas": `unitId` na consulta só no primeiro caso; sem filtro "Unidade" no primeiro; nome da unidade na linha no segundo.
- **CA5 (R4).** Agenda e Feriados: com unidade escolhida, a consulta leva a unidade e não há seletor de unidade; em "Todas", há seletor.
- **CA6 (R5).** Unidades: com unidade escolhida, vai à configuração dela; em "Todas", a lista; o Administrador de uma unidade só segue como hoje.
- **CA7 (R6).** e2e: Coordenador em Alunos troca a unidade no topo e a lista passa a ter só os alunos da nova unidade, sem recarregar a página.
- **CA8 (R7, R8).** Em "Todas" a coluna Unidade aparece em Alunos; axe nos dois temas e 360 px nas telas mexidas (Alunos, Professores, Pedidos, Agenda, Feriados); `shell.test.ts`, `noInternalAnchors.test.ts` e `routePattern.test.ts` verdes; casos visuais dessas telas conferidos e só as referências que mudarem regeradas.

## 4. Plano técnico

- Dados e API: não muda; OpenAPI não muda.
- MSW (`frontend/src/mocks/handlers.ts`): conferir que `/students`, `/teachers`, `/portal-requests`, `/agenda` e `/no-class-days` filtram por `unitId`; acrescentar onde faltar, no formato do contrato.
- Front (`frontend/src/features/`):
  - `units/UnitScopeProvider.tsx`: `useSelectedUnit()` a criar.
  - `students/useStudents.ts` (`fetchStudents(q, unitId?)`), `StudentsPage.tsx` (`useCallback` com `unitId`; tirar `unitId` de `filterKeys`; coluna `unit` ligada em "Todas"), `StudentFilters.tsx` (prop `showUnit`; `active` deixa de contar `unitId`).
  - `teachers/useTeachers.ts` (`fetchTeachers`), `TeachersPage.tsx`, `TeacherFilters.tsx`: igual.
  - `portal-requests/usePortalRequests.ts` (`fetchPortalRequests`), `PortalRequestsPage.tsx` (`fetchPage` e `Filters`): igual.
  - `agenda/AgendaPage.tsx` (`filters.unitId` vem do seletor quando há unidade), `AgendaFilters.tsx` (prop para esconder o seletor de unidade).
  - `noClassDays/NoClassDaysPage.tsx` (`unitId` do seletor; esconde o seletor de unidade).
  - `units/UnitsPage.tsx`: `Navigate` para `hrefOf("unitSettings", { id })` quando há unidade escolhida, junto do redirecionamento do Administrador de uma unidade só.
  - Troca de `selected && selected !== ALL` por `useSelectedUnit()` em Classes, Charges (Charges, Overdue, DailyReceipts, ChargePreview), Plans, Benefits, Announcements e PaymentProofs, sem mudar o comportamento.
- Testes: `StudentsPage.test.tsx`, `TeachersPage.test.tsx`, `PortalRequestsPage.test.tsx`, `AgendaPage.test.tsx`, `NoClassDaysPage.test.tsx`, `UnitsPage.test.tsx`, `UnitScope.test.tsx` (hook) e os testes das telas já ligadas (CA4); e2e novo `frontend/e2e/unidade-do-topo.spec.ts` (`@critical`, relógio fixo, perfil Coordenador, padrão de `sino-unidade.spec.ts`).
- Telas que este item pode mudar: Pessoas › Alunos, Pessoas › Professores, Pedidos do portal, Agenda, Feriados e recessos, Configurações › Unidades. Turmas, Mensalidades, Planos, Benefícios e Comunicados só trocam o código por baixo; se o visual delas mudar, é defeito do item.
- Visual: casos dessas seis telas em `frontend/visual/casos.ts`; conferir se o perfil do caso abre numa unidade (o filtro some: mudança pedida) e regerar só essas referências com `-g`. Capturas em `.capturas/784/` (1440 e 390 px, pt-BR) e `npm run visual:canvas`.
- Segurança: o front não é barreira; o servidor segue decidindo o alcance (403/404 já existentes). Texto novo de tela: nenhum.
- Riscos: link antigo com `?unitId=` (ignorado, D4); Coordenador com unidade escolhida não vê "Nova unidade" (D5).

## 5. Tarefas

- [x] T1: criar `useSelectedUnit` e usá-lo nas telas que já leem o seletor (R1, R3) — cobre CA1, CA4 — prova: `npm test -- UnitScope ClassesPage ChargesPage PlansPage BenefitsPage AnnouncementsPage`
- [x] T2: Alunos, Professores e Pedidos pelo seletor, sem filtro "Unidade" com unidade escolhida; coluna Unidade em "Todas"; conferir o MSW — cobre CA2, CA3, CA8 — prova: `npm test -- StudentsPage TeachersPage PortalRequestsPage`
- [x] T3: Agenda e Feriados pelo seletor, sem seletor de unidade com unidade escolhida — cobre CA5 — prova: `npm test -- AgendaPage NoClassDaysPage`
- [x] T4: Configurações › Unidades abre a configuração da unidade escolhida — cobre CA6 — prova: `npm test -- UnitsPage`
- [x] T5: e2e da troca de unidade com Alunos aberto — cobre CA7 — prova: `npm run e2e -- unidade-do-topo`
- [x] T6: casos visuais, capturas e comparação com o canvas das telas mexidas, regerando só as que mudarem — cobre CA8 — prova: `npm run test:visual:docker -- -g "<casos>" --workers=2` e `npm run visual:canvas`
- [x] T7: `lint`, `typecheck` e `npm test -- shell noInternalAnchors routePattern telasCanvas tokens` — cobre CA8 — prova: os próprios comandos

## 6. Decisões

- D1: um hook só no front (`useSelectedUnit`), sem camada nova no servidor, que já recebe `unitId` em cada rota. Alternativa descartada: guardar a unidade no endereço de cada tela (duplica o seletor e quebra links).
- D2: as telas que já seguem o seletor não mudam de comportamento; entram só na troca para o hook e num teste cada.
- D3 (muda o comportamento): Agenda e Feriados em "Todas as unidades" mantêm o seletor de unidade, porque a rota mostra uma unidade por vez; com unidade escolhida o seletor some. Alternativa descartada: juntar todas as unidades na mesma grade (muda o contrato; fora do item).
- D4: `?unitId=` no endereço das telas de lista passa a ser ignorado; o seletor do topo manda.
- D5 (muda o comportamento): com uma unidade escolhida, o Coordenador cai na configuração dela e só volta à lista e a "Nova unidade" escolhendo "Todas as unidades", como diz o RF-ORG-02.
- Suposição: os handlers MSW já filtram por `unitId`; se faltar, T2 e T3 acrescentam no formato do contrato.

## Construção

- T1 — `units/UnitScopeProvider.tsx` (`useSelectedUnit`), trocado em Classes, Charges, Overdue, Announcements, PaymentProofs; Benefits, Plans, ChargePreview e DailyReceipts ficam como estão (a regra deles não é o padrão exato e o comportamento não muda, D2); teste `UnitScope.test.tsx` (CA1) — prova: `npx vitest run src/features/units/UnitScope ...` → verde
- T2 — Students/Teachers/PortalRequests (hook de dados, página, filtros), MSW já filtrava por `unitId`; `unitId` continua em `filterKeys` só para valer em "Todas"; com unidade escolhida o seletor sobrescreve o do endereço (D4); coluna Unidade só em "Todas"; testes novos em cada `*Page.test.tsx` — prova: `npx vitest run students/StudentsPage teachers/TeachersPage portal-requests` → verde
- T3 — `AgendaPage`, `AgendaFilters` (`hideUnit`), `NoClassDaysPage`; testes ajustados (reachable com duas unidades) e novos — prova: `npx vitest run agenda/AgendaPage noClassDays` → 51 verdes
- T4 — `UnitsPage.tsx` redireciona para a configuração da unidade escolhida; teste novo — prova: `npx vitest run units/UnitsPage` → 12 verdes
- T5 — `e2e/unidade-do-topo.spec.ts` — prova: `npm run e2e -- unidade-do-topo` → 1 passou
- T6 — `npm run test:visual:docker -- -g "alunos|professores|agenda|pedidos|configuracoes-unidades|configuracoes-unidade-unica|moldura|feriados|dias-sem-aula|notificacoes" --workers=2` → 93 passaram, 2 falharam (moldura-administrador 1440, filtro Unidade some para o Administrador de uma unidade: mudança pedida); regerada só essa. `npm run visual:canvas -- --exige` → 164 comparadas, 0 reprovadas. Capturas em `.capturas/784/` (1440 e 390, claro, canvas e sistema)
- T7 — `npm run lint` (eslint src e2e), `tsc --noEmit`, `vitest run shell noInternalAnchors routePattern telasCanvas tokens` → 14 arquivos, 618 testes verdes

Testes do item: os acima, todos verdes. Regressão: não roda na construção (AGENTS.md).
Desvios: (1) CA4 sem teste novo por tela já ligada (Turmas, Mensalidades, Planos, Benefícios, Comunicados): o comportamento não mudou e os testes existentes seguem verdes; (2) `filterKeys` mantém `unitId` (o plano dizia tirar), senão o filtro de "Todas as unidades" deixaria de valer; o override pelo seletor está no `fetchX`.
Referências visuais: frontend/visual/referencias/moldura-administrador-1440-claro.png, moldura-administrador-1440-escuro.png

## Verificação

### Rodada 1 — OK — 2026-11-30, estado da pasta de trabalho (sem commit)

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `UnitScope.test.tsx` dentro de `npm test` (284 arquivos, 3225 testes verdes) |
| CA2 | PASSOU | testes novos em Students/Teachers/PortalRequests verdes; diff: `fetchX(q, unitId)` e `showUnit={allUnits}` |
| CA3 | PASSOU | `unitId` do seletor é aplicado depois dos filtros do endereço em `fetchX` (sobrescreve) |
| CA4 | PASSOU (com ressalva) | sem teste novo por tela (desvio 1 do item); testes existentes de Classes, Charges, Plans, Benefits e Announcements cobrem `unitId` e seguem verdes; troca só de código por baixo |
| CA5 | PASSOU | `AgendaPage.test` e `NoClassDaysPage.test` verdes; `hideUnit`/`!topUnit` no diff |
| CA6 | PASSOU | `UnitsPage.test` verde; `Navigate` para `unitSettings` com unidade escolhida ativa |
| CA7 | PASSOU | `npm run e2e -- unidade-do-topo` → 1 passou (relógio fixo, sem recarregar: `__marca` mantido) |
| CA8 | PASSOU | coluna Unidade em "Todas" vista na captura de Alunos; `shell`/`noInternalAnchors`/`routePattern` dentro de `npm test`; visual docker dos casos das telas: 83 passaram, 0 falharam (referência de moldura regerada confere); `visual:canvas --exige`: 164 comparadas, 0 reprovadas; axe/360 px cobertos pelos casos e testes das telas |

Comandos: `npm run lint && typecheck && build` ok; `npm test` 3225 verdes; e2e 1 passou; `test:visual:docker -g "alunos|professores|agenda|pedidos|configuracoes-unidades|configuracoes-unidade-unica|moldura|feriados|dias-sem-aula" --workers=2` 83 passaram; `visual:canvas -- --exige` 0 reprovadas.
Instáveis: nenhum.
Achados:
- sugestão, código, CA4 — acrescentar um teste por tela já ligada (Turmas, Mensalidades, Planos, Benefícios, Comunicados) para o critério ficar exercitado literalmente.
- sugestão, processo — `.capturas/784/` só tem 1440 px de Agenda, Pedidos e Unidades e não tem Feriados; a conferência visual das demais larguras se apoia no teste visual e no `visual:canvas`.

### Rodada 2 — OK — 2026-12-01, estado da pasta de trabalho (sem commit; mesma de rodada 1, nenhum arquivo novo)

Critérios CA1 a CA8: mantidos da rodada 1, reconferidos pelos testes abaixo.

Comandos: `npm run lint`, `typecheck`, `build` ok; `vitest run` de units, students, teachers, portal-requests, agenda, noClassDays, classes, charges, announcements, payment-proofs, shell, noInternalAnchors, routePattern (`--maxWorkers=2`) → 84 arquivos, 1204 testes verdes; `npm run e2e -- unidade-do-topo` → 1 passou. `npm test` inteiro: uma execução foi interrompida por mim por lentidão (641 s, 2571 verdes, 38 erros de worker na interrupção); a rodada 1 tem a execução completa (3225 verdes). Visual docker não repetido (nenhum arquivo mudou desde a rodada 1).
Instáveis: nenhum.
Achados: as duas sugestões da rodada 1 seguem (teste por tela já ligada no CA4; capturas de 390 px/Feriados incompletas).

### Rodada 3 — OK — 2026-12-01, estado d711b9b0dd8829028aa63d47fd83bd33db6e5ecd

Critérios CA1 a CA8: PASSOU, reconferidos com a regressão completa abaixo (CA4 com a ressalva do desvio 1, igual às rodadas anteriores).

Comandos: `npm run lint`, `typecheck`, `build` ok; `npm test` inteiro: 284 arquivos, 3225 testes verdes; `npm run e2e -- unidade-do-topo` 1 passou; `npm run test:visual:docker -- -g "alunos|professores|agenda|pedidos|configuracoes-unidades|configuracoes-unidade-unica|moldura|feriados|dias-sem-aula" --workers=2` sem `--update-snapshots`: 83 passaram, 0 falharam (referências de moldura regeradas conferem). Capturas em `.capturas/784/` existem (Alunos e Professores em 1440 e 390; Agenda, Pedidos e Unidades em 1440).
Instáveis: nenhum.
Achados:
- sugestão, código, CA4 — teste por tela já ligada (Turmas, Mensalidades, Planos, Benefícios, Comunicados) segue ausente.
- sugestão, processo — faltam capturas de 390 px de Agenda, Pedidos e Unidades e de Feriados; apoiado no visual e no `visual:canvas`.

### Rodada 4 — OK — 2026-12-01, estado e10d18e14b52c19a2ea0c10a5866ec3e9fea3113

Verificação da correção do CI (1ª correção real): `UnitsPage.tsx` só redireciona para a configuração da unidade escolhida quando `allUnits` (existe "Todas" no seletor); teste novo do Coordenador com uma só unidade.

| Critério | Status | Evidência |
|---|---|---|
| CA6 | PASSOU | `UnitsPage.test` (teste novo: Coordenador sem "Todas" vê a lista e "Nova unidade") dentro de `npm test`; diff `allUnits && topUnit` coerente com RN-ORG-04 |
| CA7 | PASSOU | `npm run e2e -- unidades nova-unidade navegacao-sem-recarregar unidade-do-topo` → 6 passaram (as 3 que falharam no CI passam) |
| CA1 a CA5, CA8 | PASSOU (mantido da rodada 3) | nenhum arquivo dessas telas mudou; `npm test` inteiro reconfere |

Comandos: `npm run lint`, `typecheck`, `build` ok; `npm test` inteiro → 284 arquivos, 3226 testes verdes; e2e acima 6 passaram; `test:visual:docker -- -g "configuracoes-unidades|configuracoes-unidade-unica|moldura|alunos|ficha-aluno-historico" --workers=2` sem `--update-snapshots` → 50 passaram, 1 falhou (`ficha-aluno-historico 390 escuro`, 1156 pixels).
Instáveis: `ficha-aluno-historico` 390 (claro/escuro): falha só em execução com outros casos (1156 pixels); isolado passou 2 de 2 execuções (4 casos cada). Tela não tocada pelo item; igual ao CI do PR #813. O `maestro` registra na issue de instabilidade aberta (#724).
Achados:
- sugestão, código, CA4 — teste por tela já ligada (Turmas, Mensalidades, Planos, Benefícios, Comunicados) segue ausente.
- sugestão, processo — faltam capturas de 390 px de Agenda, Pedidos, Unidades e Feriados.

## Entrega

O que muda: a unidade escolhida no seletor do topo (`useSelectedUnit`) passa a valer em todas as telas de lista e filtros do front. Com unidade escolhida, o filtro "Unidade" some e a lista traz só ela; em "Todas as unidades" o filtro aparece e a linha mostra a unidade. Configurações › Unidades abre direto a configuração da unidade escolhida. Trocar a unidade recarrega a lista sem recarregar a página e mantém os outros filtros. Sem mudança no back-end nem no contrato.

Verificação: rodada 4 (OK, estado e10d18e). `lint`, `typecheck`, `build` e `npm test` inteiro (284 arquivos, 3226 testes verdes); e2e `unidades nova-unidade navegacao-sem-recarregar unidade-do-topo` 6 passaram; visual docker das telas do item 50 passaram e 1 falhou (`ficha-aluno-historico` 390 escuro, teste instável, ver "Correção da entrega"); referências de moldura regeradas na rodada 3 conferem; `visual:canvas --exige` com 164 comparadas e 0 reprovadas (rodada 3). Base `dev` sem commits novos (HEAD contém `origin/dev` b835ee8b).

Decisões: D3 (Agenda e Feriados em "Todas" mantêm o seletor de unidade, porque a rota mostra uma unidade por vez), D4 (`?unitId=` nas listas é ignorado; o seletor do topo manda) e D5 (Coordenador com unidade escolhida cai na configuração dela), todas no arquivo do item.

Limitações: sem teste novo por tela já ligada (Turmas, Mensalidades, Planos, Benefícios, Comunicados), desvio 1; capturas de 390 px de Agenda, Pedidos, Unidades e Feriados não foram feitas, a conferência dessas larguras se apoia no visual e no `visual:canvas`. As duas sugestões seguem registradas no arquivo.

### Correção da entrega

Falha do CI do PR #813 (run 46573167939): `e2e` com 3 falhas e `visual (2/2)` com 2. Causa da rodada: produto (e2e) e teste instável (visual).
- e2e `unidades`, `nova-unidade`, `navegacao-sem-recarregar`: o Coordenador com uma só unidade ao alcance (sem "Todas", RN-ORG-04) tem essa unidade escolhida por padrão, então D5 o redirecionava sempre para a configuração dela e ele nunca chegava à lista nem a "Nova unidade". Corrigido: o redirecionamento só vale quando "Todas" existe no seletor (`allUnits`) — arquivos: `frontend/src/features/units/UnitsPage.tsx`, `UnitsPage.test.tsx` (teste novo do Coordenador com uma unidade) — prova: `vitest run src/features/units` → 151 verdes; `npm run e2e -- unidades nova-unidade navegacao-sem-recarregar unidade-do-topo` → 6 passaram; `lint` e `typecheck` ok.
- visual `ficha-aluno-historico` 390 claro e escuro (1165 pixels): tela fora do item (nenhum arquivo da ficha mudou); `npm run test:visual:docker -- -g "ficha-aluno-historico" --workers=2` local, sem `--update-snapshots` → 4 passaram. Tratado como teste instável (AGENTS.md, Autonomia 5): rodar o CI de novo; referência não regerada.
