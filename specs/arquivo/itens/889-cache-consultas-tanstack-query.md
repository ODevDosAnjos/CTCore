# 889 — Técnica · Cache de consultas no navegador (TanStack Query)

Origem: issue #889 (Sprint 11.5 · Moldura e modelos, item P2 do plano de 10/12/2026; módulo: base; depois de #888) e decisão 69 de `docs/auditoria/decisoes-canvas.md`. Branch: `item/889-cache-consultas-tanstack-query`.

Tempos: especificar 2 · construir 47 + 30 + 41 + 25 (3 correções) · verificar 125 (regressão 90) (6 rodadas) · entregar 4

## 1. Objetivo

Hoje toda tela busca tudo de novo ao abrir (hooks com `useEffect` + `api()` e a `QueryPage` com estado próprio). Este item põe o TanStack Query na camada de dados comum do front: voltar a uma tela mostra na hora o que já foi carregado e atualiza por trás; salvar invalida o que ficou velho; trocar de vínculo ou sair limpa tudo. Meta: usabilidade, principalmente no staging gratuito. Nenhuma tela muda de aparência nem de regra de negócio.

Fora do escopo: cache no servidor (Redis); prefetch, otimismo em mutações, persistência do cache em disco ou `localStorage`; reescrever tela por tela (a tela só muda se busca por fora da camada comum); devtools; mudar contrato, OpenAPI ou MSW.

Telas que este item pode mudar: nenhuma em aparência. Comportamento muda (volta a lista com dado guardado, sem esqueleto) em todas as telas que usam `ListPage`/`QueryPage` (Alunos, Professores, Turmas, Planos, Benefícios, Cobranças, Em atraso, Comprovantes, Comunicados, Pedidos do portal, Unidades, Administradores, Faixas etárias) e nas fichas e hooks migrados (T5 a T7). Nenhuma referência visual é regerada.

## 2. Requisitos

- R1: o front tem um `QueryClient` único (`@tanstack/react-query` v5) e um hook comum `useApiQuery` sobre `api()`; as consultas de tela passam por ele.
- R2: voltar a uma lista (ou ficha) já carregada mostra os dados guardados na hora, sem esqueleto, e refaz a busca por trás (dado velho desde o início: `staleTime` 0).
- R3: o esqueleto de carregamento só aparece quando não há nada guardado para aquela consulta; o carregamento continua só na área central (regra 6 de "Rotas e telas").
- R4: toda escrita (`api()` com método diferente de GET) que termina com sucesso invalida as consultas guardadas, para a lista e a ficha afetadas serem buscadas de novo (D2).
- R5: a chave de toda consulta começa pelo escopo `[vínculo ativo, unidade escolhida]`; nenhuma consulta é reaproveitada entre vínculos ou unidades (D3).
- R6: trocar de vínculo e sair da conta (e sessão substituída) limpam o cache inteiro (`queryClient.clear()`).
- R7: erro de consulta mantém o contrato atual das telas: 403 vira "sem permissão", 404 "não encontrado" (ficha), demais erros viram o estado de erro com "tentar de novo"; sem tentativas automáticas (`retry: false`), para o estado de erro aparecer na hora como hoje.
- R8: sem mudança de contrato, de OpenAPI, de MSW, de texto de tela nem de referência visual; `npm test`, e2e e visual passam sem regerar referência.

## 3. Critérios de aceite

- CA1 (R2, R3): dado uma lista aberta e depois outra tela, quando se volta à lista com o mesmo endereço (busca, página, filtros), então as linhas aparecem sem esqueleto e o GET é repetido por trás; a resposta nova substitui as linhas.
- CA2 (R3): dado uma lista nunca aberta, quando abre, então aparece o esqueleto/estado de carregamento atual, e só ele.
- CA3 (R2): dado uma ficha de aluno já aberta, quando se volta a ela, então o conteúdo aparece na hora e é atualizado por trás.
- CA4 (R4): dado a lista de alunos e a ficha de um aluno guardadas, quando se salva a edição do aluno (PUT), então as duas consultas são marcadas como velhas e a que está na tela é buscada de novo; ao voltar à outra, ela mostra o dado novo depois da busca por trás.
- CA5 (R4): dado uma escrita que falha (4xx/5xx/rede), então nada é invalidado.
- CA6 (R5): dado a mesma lista em duas unidades (ou dois vínculos), quando se troca a unidade, então a lista da outra unidade nunca aparece como dado guardado: mostra o esqueleto até chegar a sua.
- CA7 (R6): dado consultas guardadas, quando o usuário troca de vínculo, então o cache fica vazio e a primeira tela do novo vínculo mostra o esqueleto.
- CA8 (R6): dado consultas guardadas, quando o usuário sai (logout, sessão substituída), então o cache fica vazio; entrar com outra conta não mostra nada da anterior.
- CA9 (R7): dado 403, 404 e 500 numa consulta migrada, então a tela mostra "sem permissão", "não encontrado" e o erro com "tentar de novo" como antes; "tentar de novo" refaz a busca.
- CA10 (R8): `npm run lint`, `typecheck`, `build`, `npm test`, e2e das telas tocadas e o visual das telas de lista passam sem `--update-snapshots`.

## 4. Plano técnico

- Dados: não muda. API: não muda (nenhuma rota nova; `docs/openapi.yaml` e MSW intactos). Segurança: o isolamento entre organizações e perfis continua no servidor; o cache do navegador só pode ser reaproveitado dentro do mesmo vínculo e unidade (R5, R6), e some ao sair. O cache fica só em memória (nada em `localStorage`).
- Interface: nenhuma tela nova nem visual novo; só o momento em que o esqueleto aparece.
- Arquivos (todos em `frontend/`):
  - `package.json`: dependência `@tanstack/react-query` (a criar; o lockfile entra junto). Rodar `npm run audit`.
  - `src/lib/queryClient.ts` (a criar): `export const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 0, gcTime: 5 min, retry: false, refetchOnWindowFocus: false } } })`; `export function invalidateAll()` (`queryClient.invalidateQueries()`); `export function clearQueries()` (`queryClient.clear()`). O cliente é passado explícito ao `useQuery(opts, queryClient)`, então não há `QueryClientProvider` e os ~100 testes que renderizam sem provedor seguem funcionando (D1).
  - `src/lib/useApiQuery.ts` (a criar): `useApiQuery<T>(path | null, { enabled })` = `useQuery({ queryKey: [...scope, "get", path], queryFn: () => api<T>(path), enabled })`, devolvendo `data`, `status`, `error` (ApiError) e `reload` (`refetch`). `useQueryScope()` (a criar, no mesmo arquivo): `[activeLinkId, unidade escolhida]` lendo `useSession` e o contexto de `UnitScopeProvider` (leitura opcional, vazio fora dele, p.ex. em páginas públicas). Também exporta `useScopedQuery(keyParts, fn)` para o `QueryPage` (fetch por função) .
  - `src/lib/api.ts`: `api()` chama `onWriteDone?.()` quando `method !== "GET"` e a resposta é ok (mesmo padrão do `setSessionReplacedHandler`); `queryClient.ts` registra `invalidateAll` nesse gancho. `apiBlob` não muda.
  - `src/features/auth/SessionProvider.tsx`: efeito que chama `clearQueries()` quando o `activeLinkId` muda e quando o estado sai de `ready` (anon/saída/sessão substituída). Cobre `clear`, `setSession` com outro vínculo e `SESSION_REPLACED`.
  - `src/components/query/QueryPage.tsx`: troca o `useEffect` + `done`/`tick` por `useQuery` com chave `[...scope, "list", cacheKey, q, pagina, ordem, filtros, tamanho]`; `placeholderData`/dado guardado mostra a lista sem esqueleto; "página fora do intervalo" (volta à 1) e `lastCounts`/`lastTotal` mantidos; "tentar de novo" = `refetch`. Nova prop `cacheKey: string` (obrigatória; identifica a consulta da tela, pois `fetchPage` muda de identidade a cada montagem).
  - `src/components/query/ListPage.tsx`: repassa `cacheKey` (o tipo `Base<T>` já vem de `QueryPage`).
  - As 13 telas que usam `ListPage` (`AgeRangesTab`, `AnnouncementsPage`, `BenefitsPage`, `ChargesPage`, `OverduePage`, `ClassesPage`, `PaymentProofsPage`, `PlansPage`, `PortalRequestsPage`, `StudentsPage`, `TeachersPage`, `UnitsPage`, `AdministratorsPage`): uma linha, `cacheKey="students"` etc. Também as demais chamadas diretas de `QueryPage`/`ListPage` que a busca achar (`DailyReceiptsPage`, `NoClassDaysPage` se usarem).
  - `src/features/students/useStudentRecord.ts`: `useResource` passa a usar `useApiQuery`, mantendo a assinatura `{ status, data, reload }` e os valores `idle | loading | ready | forbidden | notFound | error` (todos os `use*` da ficha herdam). Etapa 2.
  - Hooks de dados restantes com `useEffect` + `api()` (lista abaixo, T6 e T7): `useAccount`, `useNotificationPrefs`, `useAgeRanges`, `useAgenda`, `useLesson`, `useAnnouncements`, `useClasses`, `useGraduation`, `useModalities`, `useNoClassDays`, `useNotifications`, `useOrganization`, `usePendingRequests`, `usePermissions`, `usePlans`, `usePortalCard`, `usePortalShell`, `usePortalTerm`, `usePortalRequests`, `useStudents` (opções dos filtros), `useTeachers`, `useTerms`, `useTexts`, `useUnitModalities`, `useUnits`, `useUnitSettings`, `useUsers`, `UnitScopeProvider` (`/units/reachable`), `StudentSimpleList`, `SettingsOverviewPage`, `PaymentBanners`, `DataSecurityPage`, `ModalityConfirmations`. Ficam como estão os que não são consulta de tela: fluxo de login, convite, 2FA, backup codes, transferência de coordenação, recibo público (sem sessão) e os `use*Actions` de escrita.
  - `src/test/setup.ts`: `afterEach(() => queryClient.clear())` para um teste não herdar o cache do outro.
  - Testes: `src/lib/queryCache.test.tsx` (a criar) com os comportamentos novos; ajustar os testes existentes que dependiam de "esqueleto a cada abertura".
- Reuso: `api()`, `ApiError`, `useSession`, `useSelectedUnit`/`UnitScopeProvider`, o MSW e os handlers existentes. Nada de lib de cache própria.
- Riscos: (1) testes que renderizam a mesma tela duas vezes no mesmo teste passam a ver dado guardado; o `afterEach` do setup e `queryClient.clear()` nos casos que reabrem resolvem. (2) Escrita invalida tudo e refaz as consultas ativas: um GET a mais por escrita, aceito (D2). (3) `fetchPage` com identidade nova a cada render deixa de ser problema (a chave é o `cacheKey`), mas `cacheKey` repetido em telas diferentes misturaria listas: o escopo é por tela e o teste de T3 reprova duplicata. (4) Tela com dado sensível aberta por outro vínculo: coberto por R5/R6 e CA6 a CA8.

## 5. Tarefas

Etapa 1: camada comum, escopo, limpeza e a `QueryPage` (as listas). Etapa 2: fichas. Etapa 3: demais hooks. Cada etapa termina com `lint`, `typecheck` e os testes do item verdes e um commit no branch.

- [x] T1: instalar `@tanstack/react-query`; criar `lib/queryClient.ts` e `lib/useApiQuery.ts` (`useQueryScope`, `useApiQuery`); gancho de escrita em `api()` ligado a `invalidateAll`; `afterEach` do `setup.ts` — cobre CA4 (parte), CA5 — prova: `npx vitest run src/lib/api.test.ts src/lib/queryCache.test.tsx`
- [x] T2: limpar o cache ao trocar de vínculo e ao sair, em `SessionProvider` — cobre CA7, CA8 — prova: `npx vitest run src/lib/queryCache.test.tsx src/features/auth/SessionReplaced.test.tsx src/features/auth/LogoutButton.test.tsx`
- [x] T3: `QueryPage` com `useQuery` e prop `cacheKey`; `ListPage` repassa; as 13 telas passam o `cacheKey`; teste de que nenhum `cacheKey` se repete — cobre CA1, CA2, CA6, CA9 (listas) — prova: `npx vitest run src/components/query src/lib/queryCache.test.tsx src/features/students/StudentsPage.test.tsx`
- [x] T4: `UnitScopeProvider` (`/units/reachable`) em `useApiQuery`, com a chave só do vínculo (a unidade ainda não existe nesse nível) — cobre CA6, CA7 — prova: `npx vitest run src/features/units`
- [x] T5: `useResource` (ficha do aluno) em `useApiQuery`, mesma assinatura — cobre CA3, CA4, CA9 (ficha) — prova: `npx vitest run src/features/students/StudentRecordPanel.test.tsx src/features/students/StudentEditPage.test.tsx src/lib/queryCache.test.tsx`
- [x] T6: migrar os hooks de lista e de ficha dos módulos de gestão (Etapa 3, parte 1: agenda, anúncios, turmas, modalidades, dias sem aula, organização, permissões, planos, professores, termos, textos, unidades, usuários, opções dos filtros de alunos) — cobre CA9 — prova: `npx vitest run src/features/agenda src/features/announcements src/features/classes src/features/modalities src/features/noClassDays src/features/organization src/features/permissions src/features/plans src/features/teachers src/features/terms src/features/texts src/features/units src/features/users`
- [x] T7: migrar os hooks restantes (Etapa 3, parte 2: conta, preferências, notificações, faixas etárias, portal: card, shell, termo, pedidos, confirmações; `StudentSimpleList`, `SettingsOverviewPage`, `PaymentBanners`, `DataSecurityPage`) — cobre CA9 — prova: `npx vitest run src/features/account src/features/age-ranges src/features/notifications src/features/portal src/features/portal-requests src/features/students src/features/data-security`
- [x] T8: teste de comportamento do item em `queryCache.test.tsx` (voltar à lista sem esqueleto e com busca por trás; salvar invalida lista e ficha; troca de vínculo e de unidade e sair não reaproveitam nem deixam cache) e ajuste dos testes antigos afetados — cobre CA1 a CA8 — prova: `npx vitest run src/lib/queryCache.test.tsx`
- [x] T9: conferir o padrão de rotas e telas e a ausência de mudança visual: `npm run lint && npm run typecheck`, `npm test -- shell noInternalAnchors routePattern baseComponentClasses` e e2e de uma lista e uma ficha tocadas — cobre CA10 — prova: `npm run e2e -- <spec da lista de alunos>`

## 6. Decisões

- D1: `QueryClient` singleton passado explícito ao `useQuery`, sem `QueryClientProvider`. Motivo: os testes existentes renderizam telas sem provedor; o singleton evita mexer em todos. Alternativa descartada: provedor em `main.tsx` + helper de teste em cada arquivo.
- D2: toda escrita bem-sucedida invalida todas as consultas guardadas, no gancho de `api()`. Motivo: "salvar invalida as consultas afetadas" sem reescrever cada tela e sem risco de esquecer uma chave; as consultas ativas refazem a busca e as demais ficam velhas. Custo: um GET extra por escrita. Alternativa descartada: invalidação por prefixo de rota em cada mutação (precisa mapear recurso a recurso e erra por omissão); pode refinar depois se medir peso.
- D3: a chave leva `[activeLinkId, unidade]` como prefixo, e o cache é limpo ao trocar de vínculo e ao sair. Motivo: duas camadas de proteção (chave e limpeza) contra mostrar dado de outra academia ou perfil. A unidade escolhida é lida do `UnitScopeProvider`; nas telas fora dele a unidade é vazia.
- D4: `staleTime` 0, `gcTime` 5 min, `retry: false`, sem refetch ao focar a janela. Motivo: sempre atualiza por trás ao voltar (pedido da issue), mantém o estado de erro imediato de hoje e não cria tráfego novo. Alternativa: `staleTime` maior (menos GETs, mas dado velho por mais tempo).
- D5: `QueryPage` ganha a prop obrigatória `cacheKey`. Motivo: `fetchPage` é recriado a cada montagem, então não serve de chave; uma linha por tela (13). Alternativa descartada: derivar a chave do código da função (frágil).
- D6: opções de filtro, listas pequenas e ficha migram junto, em etapas (T5 a T7); fluxos de autenticação, recibo público e escritas ficam fora, por não serem consulta de tela com sessão.
- Suposição: o escopo de unidade nos hooks de ficha (que não dependem da unidade do topo) não causa erro, só um miss de cache extra ao trocar de unidade; se a ficha for lida por link direto, a chave inclui a unidade vigente e tudo continua correto.
- Suposição: a lista de hooks do plano foi levantada por `useEffect` + `api()`; a construção confirma com busca e migra os que faltarem na T7, sem mudar o escopo.

## Construção

- T1 — `frontend/package.json` + lockfile, `src/lib/queryClient.ts`, `src/lib/useApiQuery.ts`, `src/lib/api.ts` (`setWriteDoneHandler`), `src/test/setup.ts` — prova: `npx vitest run src/lib` → 31 passaram. `npm run audit` → só moderadas, nenhuma alta nem do pacote novo.
- T2 — `SessionProvider.tsx` (esvazia o cache na troca de vínculo, saída e sessão substituída; a primeira entrada e o "carregando" do refresh não esvaziam) — prova: `queryCache.test.tsx` (CA7, CA8) → passou.
- T3 — `QueryPage.tsx`, `ListPage.tsx`, 13 telas com `cacheKey`, `src/test/cacheKeys.test.ts` — prova: `npx vitest run src/components/query src/features/students` → passou.
- T4 — `UnitScopeProvider.tsx` — prova: `npx vitest run src/features/units` → passou.
- T5 — `useStudentRecord.ts` (`useResource`) — prova: `src/features/students` → passou.
- T6, T7 — hooks migrados (conta, preferências, notificações, faixas etárias, agenda, anúncios, turmas, modalidades, dias sem aula, organização, permissões, planos, portal, professores, termos, textos, unidades, usuários, `PaymentBanners`, `SettingsOverviewPage`, `DataSecurityPage`, `ModalityConfirmations`, `StudentSimpleList`) — prova: `npx vitest run` das pastas → passou. Ficam fora, como previsto: login, convite, 2FA, backup codes, transferência de coordenação, recibo público, `use*Actions`, `useLessonActions`, `useGrantBenefit`, `usePixProof`, `usePortalPayment`, `usePortalCard`.
- T8 — `src/lib/queryCache.test.tsx` (9 casos, CA1 a CA9 e o caso do erro abaixo) — prova: `npx vitest run src/lib/queryCache.test.tsx` → 9 passaram.
- T9 — prova: `npm run lint`, `typecheck`, `build` → 0; `npx vitest run` (inclui `shell`, `noInternalAnchors`, `routePattern`, `baseComponentClasses`, `cacheKeys`); `npm run e2e -- e2e/alunos.spec.ts e2e/listas-modelo.spec.ts e2e/estado-no-endereco.spec.ts` → 8 passaram.

Testes do item: suíte `npx vitest run` inteira → 3724 de 3727 passaram. As 3 falhas: `permissionMatrix.test.ts` CA1 e CA3 (falha anterior: o teste lê `docs/especificacao/02` e o CSV do back-end, arquivos que o item não toca) e `StepStudent.test.tsx` CA4 do item 659 (instável sob carga, arquivo não tocado; passou 2 de 2 sozinho). O visual não rodou aqui (é da verificação).
Desvios:
- `invalidateAll` invalida só consultas que têm dado (`predicate: state.data !== undefined`). Motivo: consulta guardada só com erro (ex.: `/portal/term` 403) voltava a "pending" ao ser refeita e a tela abaixo da `PortalGate` remontava, o que fez dois testes de `AccountPage` falharem de forma intermitente (provado: sem o gancho, 5 de 5 passavam; com ele, cerca de metade falhava). Teste novo em `queryCache.test.tsx`.
- `useApiQuery` ganhou `keep`, `last`, `refresh` e `setData`, e `useScopedQuery` existe como no plano; `setData` ajusta o dado guardado depois de gravar (ex.: `ModalityConfirmations`, preferências).
- Testes antigos ajustados: `queryClient.clear()` entre aberturas no mesmo teste (SettingsOverview, PortalFinance, PortalAgenda, PortalShell) e mocks que passam a devolver o dado gravado depois da escrita (ModalityConfirmations, AccountPage), porque a escrita agora refaz a busca (D2).
Não é do item: `permissionMatrix.test.ts` vermelho na `dev` (ver acima).
Referências visuais: nenhuma regerada.

### Correção da entrega
CI do PR #940 vermelho: `frontend` (só `permissionMatrix.test.ts` CA1/CA3, falha da base, #938, não volta ao item), `e2e`, `visual (1/2)` e `visual (2/2)`. Causa da rodada: produto (cache), com os ajustes de harness abaixo (exceção 1 do "Escopo das telas": a causa é como o teste tira o print).
- Modalidades (`modalidades-aviso`, 4 casos): depois de ativar, a escrita refazia a lista e o MSW (lista fixa do caso) desfazia o ajuste local; a lista fica como estava (opção `quiet`, igual a Pedidos) — arquivos: `src/features/modalities/useModalities.ts` — prova: `npm run test:visual:docker -- -g "modalidades" --workers=2` → 36 passaram, sem `--update-snapshots`.
- Casos que saem da moldura para relê-la (`portal-reduzido`, `conta-*`, `inicio-professor`, `portal-*` a 390 etc., cerca de 40 casos): com o cache a moldura volta com o dado antigo (override do caso não valia) e sem a tela curta de "carregando" que zerava a rolagem da vitrine (diferença de 100 px de rolagem na imagem de diferença de `conta-perfil-390-claro`). `sairDaMoldura` agora descarta as consultas inativas (`window.__queryDropInactive`, gancho do MSW só em dev) e rola para o topo — arquivos: `src/mocks/browser.ts`, `visual/telas.visual.ts` — prova: `-g "(inicio-administrador|portal|conta|configuracoes-unidade-nova|inicio-professor)"` → 216 passaram, 4 falharam (`portal-termo-filhos`, tratado abaixo).
- `portal-termo-filhos` (4 casos): o aceite antes refazia a tela do zero e a rolagem do clique voltava a 0; com o cache a tela fica 20 px acima. O caso rola para o topo depois dos passos — arquivo: `visual/telas.visual.ts` — prova: `-g "portal-termo"` → 8 passaram.
- E2E `agenda.spec.ts` (3 falhas): depois de salvar, a agenda atrás do painel já mostra o horário novo (cache refeito pela escrita), e `getByText(/6h15–7h15/)` pegava dois elementos; o teste agora confere o texto do painel (`· 6h15–7h15 ·`) — arquivo: `e2e/agenda.spec.ts` — prova: `npm run e2e -- e2e/agenda.spec.ts e2e/modalidades.spec.ts e2e/alunos.spec.ts` → 9 passaram e 1 falhou (`alunos.spec.ts:199` filtro de faixas, passou 2 de 2 depois sozinho e nas rodadas anteriores).
- `modalidades.spec.ts` (marcar na unidade) e `sair-da-conta.spec.ts` (axe a 360 px em /alunos): passaram na repetição do CI (instáveis); `modalidades.spec.ts` passou local. Não alterados.
- Testes: `npm run lint` e `npm run typecheck` → 0; `npx vitest run src/features/modalities src/lib` → 70 passaram. Referências visuais: nenhuma regerada.

## Verificação

### Rodada 1 — NAO_CONFERIDO — 2026-12-12, estado ad2478ef081706d96ece45760030d5c478b5da7e

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `queryCache.test.tsx` + diff de `QueryPage` (dado guardado sem esqueleto, refetch por trás); vitest completo verde |
| CA2 | PASSOU | `QueryPage.test.tsx`/`ListPage.test.tsx` verdes (esqueleto só sem dado) |
| CA3 | PASSOU | `queryCache.test.tsx` (ficha) |
| CA4 | PASSOU | gancho `setWriteDoneHandler` em `api()` + teste em `queryCache.test.tsx` |
| CA5 | PASSOU | gancho só após `res.ok`; teste em `api.test.ts`/`queryCache.test.tsx` |
| CA6 | PASSOU | chave `[vínculo, unidade]` em `useQueryScope`; teste de cache |
| CA7 | PASSOU | `SessionProvider.setState` chama `clearQueries()` na troca de vínculo |
| CA8 | PASSOU | idem na saída/sessão substituída |
| CA9 | PASSOU | `useApiQuery` mapeia 403/404/erro; testes das telas verdes |
| CA10 | NÃO CONFERIDO | lint, typecheck, build, vitest e e2e passaram; visual não rodou (Docker engine parado) |

Comandos: `npm run lint && typecheck && build` → 0; `npx vitest run` → 3725 de 3727 passaram (2 falhas em `permissionMatrix.test.ts` CA1/CA3: arquivo não tocado pelo item, nem `docs/` nem `backend/` mudaram em relação à `dev`; falha da base, já registrada na Construção); `npm run e2e -- e2e/alunos.spec.ts e2e/listas-modelo.spec.ts e2e/estado-no-endereco.spec.ts` → 8 passaram; `npm run test:visual:docker`: NÃO RODOU, `docker info` sem servidor (Docker Desktop parado).
Instáveis: nenhum visto nesta rodada.
Falha da base: `permissionMatrix.test.ts` CA1 e CA3 (announcements) vermelho sem o diff do item; o maestro deve abrir a issue `técnica` (`liberada`, `urgente`) conforme Autonomia 6 / regressão vermelha.
Achados:
- sugestão, código, `useApiQuery.ts` `setData` usa a chave sem `scope[1]===null` — sem impacto observado.
Faltou: visual das telas de lista (`npm run test:visual:docker -- -g "<telas>" --workers=2`) por Docker parado; ligar o Docker e rodar, ou o dono dizer "sim" para aceitar o CI.

### Rodada 2 — NAO_CONFERIDO — 2026-12-12, estado 8230d44206a66b877587b9485e7a9980b4678528

Código idêntico ao da rodada 1 (`git diff` entre os dois estados mexe só neste arquivo); critérios CA1 a CA9 mantidos da rodada 1, e lint, typecheck, build, vitest e e2e não foram repetidos por isso.

| Critério | Status | Evidência |
|---|---|---|
| CA1 a CA9 | PASSOU | mantido da rodada 1 |
| CA10 | NÃO CONFERIDO | visual das telas de lista não rodou: `docker info` ainda sem servidor (Docker Desktop parado) |

Comandos: `docker info` → falha ao conectar em `dockerDesktopLinuxEngine`.
Instáveis: nenhum.
Falha da base: `permissionMatrix.test.ts` CA1 e CA3 (ver rodada 1).
Achados: nenhum novo (sugestão da rodada 1 mantida).
Faltou: `npm run test:visual:docker -- -g "<telas de lista>" --workers=2` sem `--update-snapshots`; ligar o Docker Desktop e verificar de novo, ou o dono dizer "sim" para aceitar o CI.

### Rodada 3 — CORRIGIR_CODIGO — 2026-12-12, estado 6dfe983a4ec8fca89573d43e1ad624141354f1dd

Código idêntico ao da rodada 2 (`git diff` entre os estados mexe só neste arquivo); CA1 a CA9 mantidos da rodada 1; lint, typecheck, build, vitest e e2e não foram repetidos por isso. Docker Desktop ligado: o visual rodou.

| Critério | Status | Evidência |
|---|---|---|
| CA1 a CA9 | PASSOU | mantido da rodada 1 |
| CA10 | NÃO PASSOU | visual das telas de lista: 129 passaram, 6 falharam (todos os casos de aviso depois de escrita); ver achados |

Comandos: `npm run test:visual:docker -- -g "(alunos|professores|turmas|planos|beneficios|cobrancas|pedidos|comunicados|unidades|administradores|faixas)" --workers=2` (sem `--update-snapshots`) → 129 passaram, 6 falharam: `pedidos-aviso` 1440 claro e escuro (23 e 22 px); `configuracoes-faixas-aviso` 1440 claro e escuro (cerca de 102 mil px) e 390 claro e escuro (cerca de 31,7 mil px). Log: `C:\Users\natha\AppData\Local\Temp\claude\s\602342246955\scratchpad\visual.log`.
Instáveis: nenhum.
Falha da base: `permissionMatrix.test.ts` CA1 e CA3 (ver rodada 1).
Achados:
- obrigatório, código, `src/features/age-ranges/useAgeRanges.ts` (`create`/`update`/`remove` + `setData`) e o gancho `invalidateAll` — esperado: depois de criar a faixa "Master" a lista mostra as 4 faixas ("1-4 de 4"), como na referência `configuracoes-faixas-aviso-*`; observado: a lista fica com 3 faixas ("1-3 de 3"), sem a "Master", e o rodapé sobe. Evidência: diff e imagem atual de `configuracoes-faixas-aviso-1440-claro`. Causa provável: a escrita agora refaz o GET da lista inteira e o MSW devolve a lista fixa, sobrescrevendo o `setData` local (antes só `lastChange` vinha da nova busca). Corrigir: manter o resultado visível igual ao de antes (por exemplo, a busca disparada pela escrita não substituir `items`, só `lastChange`) sem mudar o MSW, e sem regerar a referência (exceção 1 ou 2 do "Escopo das telas" não se aplica).
- obrigatório, código, `src/lib/queryClient.ts` `invalidateAll` + tela de Pedidos (`PortalRequestsPage`/contagem do menu) — esperado: `pedidos-aviso` igual à referência; observado: 22 a 23 px diferentes na marca vermelha de pendências ao lado de "Pedidos" no menu lateral (imagem de diferença de `pedidos-aviso-1440-claro`), porque a recusa agora refaz a busca da contagem. Corrigir: igualar o estado final ao da referência (investigar qual busca mudou o contador; se a mudança for o comportamento correto da D2 e o MSW não reflete a recusa, o ajuste é no código para não alterar o visual, não regerar a referência).
- sugestão, código, `useApiQuery.ts` `setData` usa a chave sem `scope[1]===null` — sem impacto observado (da rodada 1).
Faltou: nada.

### Correção da rodada 3
- Faixas etárias: depois de gravar, a busca que a escrita dispara não substitui `items` (só `lastChange`/`canManage`), como antes — arquivos: `src/lib/useApiQuery.ts` (opção `merge` via `structuralSharing`), `src/features/age-ranges/useAgeRanges.ts` — prova: `npm run test:visual:docker -- -g "(pedidos|faixas)" --workers=2` sem `--update-snapshots` → 20 passaram (inclui `configuracoes-faixas-aviso` nos 4 casos).
- Pedidos: a contagem do menu (`usePendingRequests`) fica velha com a escrita sem refazer a busca na hora (opção `quiet`, `meta.quiet` + `refetchType: "none"` em `invalidateAll`), como antes da camada de cache — arquivos: `src/lib/queryClient.ts`, `src/lib/useApiQuery.ts`, `src/features/permissions/usePendingRequests.ts`, teste novo em `src/lib/queryCache.test.tsx` — prova: visual `pedidos-aviso` passou; `npx vitest run src/lib` → passou.
- Testes: `npx vitest run` inteiro → 3726 de 3728 (só `permissionMatrix.test.ts` CA1/CA3, falha da base); `npm run lint` e `typecheck` → 0. Referências visuais: nenhuma regerada. Causa da rodada: produto.

### Rodada 4 — OK — 2026-12-12, estado 6d089f8795d4431ca64bcd1567f7159ee9693cc3

Nova rodada depois da correção da rodada 3: li o diff desde o estado da rodada 3 (`useAgeRanges`, `usePendingRequests`, `queryClient.invalidateAll`, `useApiQuery`, `queryCache.test.tsx`).

| Critério | Status | Evidência |
|---|---|---|
| CA1 a CA9 | PASSOU | `queryCache.test.tsx` e testes das telas verdes na suíte inteira |
| CA10 | PASSOU | lint, typecheck, build, vitest, e2e e visual das telas de lista sem `--update-snapshots` |

Comandos: `npm run lint && typecheck && build` → 0; `npx vitest run` → 3726 de 3728 (só `permissionMatrix.test.ts` CA1/CA3, falha da base); `npm run e2e -- e2e/alunos.spec.ts e2e/listas-modelo.spec.ts e2e/estado-no-endereco.spec.ts` → 8 passaram (a primeira execução teve 3 falhas de `ENOENT` em `test-results` por duas execuções do e2e ao mesmo tempo na mesma pasta, erro meu de ambiente, não do item); `npm run test:visual:docker -- -g "(alunos|professores|turmas|planos|beneficios|cobrancas|pedidos|comunicados|unidades|administradores|faixas)" --workers=2` → 135 passaram, 0 falharam.
Instáveis: nenhum.
Falha da base: `permissionMatrix.test.ts` CA1 e CA3 (ver rodada 1).
Achados:
- sugestão, código, `useApiQuery.ts` `setData` usa a chave sem `scope[1]===null` — sem impacto observado.
- sugestão, código, `useAgeRanges.ts` depende da ordem `setData` e `edited.current = true` e de a escrita terminar antes da busca disparada; frágil, mas coberto por teste e visual.
Faltou: nada.

### Rodada 5 — CORRIGIR_CODIGO — 2026-12-12, estado a3eb8423428d8c497e51b92bb7005b7d256ea010

Nova rodada depois da "Correção da entrega" (CI do PR #940). Li o diff desde o estado da rodada 4 (`useModalities`, `agenda.spec.ts`, `mocks/browser.ts`, `telas.visual.ts`; o resto é o `AGENTS.md` trazido da `dev`). CA1 a CA9 mantidos da rodada 4.

| Critério | Status | Evidência |
|---|---|---|
| CA1 a CA9 | PASSOU | mantido da rodada 4; vitest inteiro verde fora a falha da base |
| CA10 | NÃO PASSOU | e2e `modalidades.spec.ts:65` falha; visual não concluído (ver Faltou) |

Comandos: `npm run lint && typecheck && build` -> 0; `npx vitest run` -> 3726 de 3728 (só `permissionMatrix.test.ts` CA1/CA3, falha da base); `npm run e2e -- e2e/agenda.spec.ts e2e/modalidades.spec.ts e2e/alunos.spec.ts` -> 9 passaram, 1 falhou (`modalidades.spec.ts:65` "Coordenador marca uma modalidade na unidade"); só `modalidades.spec.ts` repetido 3 vezes -> falhou nas 3 (4 de 4 no total, determinístico). O mesmo spec numa cópia da `origin/dev` (sem o diff do item) -> 3 passaram: é regressão do item, não instável.
Instáveis: nenhum (no CI esse spec passou na repetição por sorte de tempo; aqui falha sempre).
Falha da base: `permissionMatrix.test.ts` CA1 e CA3 (ver rodada 1).
Achados:
- obrigatório, código, `src/features/units/useUnitModalities.ts` (`setOffered` + `setData`) com o gancho `invalidateAll` em `src/lib/queryClient.ts` — esperado: marcar "Jiu-Jitsu" na unidade deixa a caixa marcada (como na `dev`); observado: `locator.check: Clicking the checkbox did not change its state` em `e2e/modalidades.spec.ts:79`; evidência: 4 de 4 execuções com o item, 0 de 3 na `dev`; corrigir: dar o mesmo tratamento de `useModalities` (opção `quiet`) ou outra forma de a busca disparada pela escrita não desfazer a marcação, e rodar `npm run e2e -- e2e/modalidades.spec.ts` várias vezes; conferir se outros hooks com `setData` + escrita têm o mesmo problema.
- sugestão, código, `useApiQuery.ts` `setData` usa a chave sem `scope[1]===null` — sem impacto observado.
Faltou: visual dos casos do ajuste de harness (`modalidades|portal|conta|inicio|alunos|pedidos|faixas`, 295 casos): interrompido por mim por demora (os 16 primeiros passaram, nenhum falhou); rodar de novo na próxima rodada, depois da correção.


### Correção da rodada 5
- `modalidades.spec.ts:65` (marcar na unidade): o cache só avisa a tela depois do clique (agendador do TanStack), e a caixa controlada ainda aparecia desmarcada quando o navegador a conferia. `useUnitModalities` guarda o valor novo num estado local até a escrita terminar (a rede de segurança `quiet` não era a causa) — arquivos: `src/features/units/useUnitModalities.ts` — prova: `npm run e2e -- e2e/modalidades.spec.ts` x3 → 3 passaram em cada; `e2e/modalidades.spec.ts e2e/agenda.spec.ts` → 6 passaram; `npx vitest run src/features/units` → 205 passaram; `npm run lint` e `typecheck` → 0. Tentativa descartada: trocar o agendador do cache para microtarefa quebrou 21 testes (StudentFinancialTab, StepModalities, StepStudent), revertida.
- Outros hooks com `setData` gravam o que o servidor devolveu (sem caixa controlada otimista); `useModalities` já passou no e2e. Visual dos casos do harness (295) não rodado nesta correção (demora); fica para a verificação. Referências visuais: nenhuma regerada. Causa da rodada: produto.

### Rodada 6 — OK — 2026-12-12, estado 7ac041d8773a12bd3f561b94217b8156da0371d6

Nova rodada depois da "Correção da rodada 5". Li o diff desde o estado da rodada 5: só `useUnitModalities.ts` (estado local com o valor novo até a escrita terminar). CA1 a CA9 mantidos da rodada 4.

| Critério | Status | Evidência |
|---|---|---|
| CA1 a CA9 | PASSOU | mantido da rodada 4; vitest inteiro verde fora a falha da base |
| CA10 | PASSOU | lint, typecheck, build, vitest, e2e e visual sem `--update-snapshots` |

Comandos: `npm run lint && typecheck && build` -> 0; `npx vitest run` -> 3726 de 3728 (só `permissionMatrix.test.ts` CA1/CA3, falha da base); `npm run e2e -- e2e/modalidades.spec.ts` x3 -> passou nas 3; `npm run e2e -- e2e/agenda.spec.ts e2e/alunos.spec.ts e2e/listas-modelo.spec.ts e2e/estado-no-endereco.spec.ts` -> 11 passaram; `npm run test:visual:docker -- -g "(modalidades|portal|conta|inicio|alunos|pedidos|faixas)" --workers=2` (sem `--update-snapshots`) -> 291 passaram, 0 falharam.
Instáveis: nenhum.
Falha da base: `permissionMatrix.test.ts` CA1 e CA3 (ver rodada 1; #938).
Achados:
- sugestão, código, `useApiQuery.ts` `setData` usa a chave sem `scope[1]===null` — sem impacto observado.
- sugestão, código, `useUnitModalities.ts` guarda o valor otimista em dois lugares (`local` e `setData`); redundante, mas coberto por e2e.
Faltou: nada.

## Entrega

- O que muda: o TanStack Query vira a camada de dados comum do front (`src/lib/queryClient.ts`, `src/lib/useApiQuery.ts`). Voltar a uma tela mostra o dado guardado e atualiza por trás; escrita bem-sucedida invalida o cache (D2); troca de vínculo, saída e sessão substituída esvaziam o cache (T2); a chave leva vínculo e unidade (D3). Nenhuma tela muda de aparência nem de regra de negócio.
- Verificação: rodada 6 `OK` (estado `7ac041d8773a12bd3f561b94217b8156da0371d6`). `lint`, `typecheck`, `build` → 0; `vitest` 3726 de 3728 (só `permissionMatrix.test.ts` CA1 e CA3, falha da base); `e2e` (`modalidades` x3, `agenda`, `alunos`, `listas-modelo`, `estado-no-endereco`) → passaram; visual dos casos de modalidades, portal, conta, início, alunos, pedidos e faixas (Docker, sem `--update-snapshots`) → 291 passaram, 0 falharam.
- Correção da entrega: o CI do PR #940 falhou em `modalidades.spec.ts:65` (marcar modalidade na unidade). Corrigido na rodada 5 com estado local em `useUnitModalities.ts` até a escrita terminar; verificado na rodada 6 (3 de 3 execuções do spec).
- Base: `origin/dev` trouxe só o `AGENTS.md` (`3c5e7c8c`, `5512e10e`), por merge simples na branch. Sem conflito.
- Regressão nesta fase: não rodada local; o CI do PR roda sobre a branch já com a base. Falha da base, já registrada: `frontend/src/features/users/permissionMatrix.test.ts`, CA1 (`AssertionError: expected [ 'início da unidade', …(29) ] to deeply equal`) e CA3 (`announcements: expected false to be true`). Reproduzida isolada nesta fase; a issue #938 (dev vermelha) cobre; comentário lá com a evidência.
- Decisões que o revisor precisa saber: D1 a D6 e os desvios da Construção (`invalidateAll` só em consultas com dado; `useApiQuery` ganhou `keep`, `last`, `refresh` e `setData`).
- Limitações: cache só em memória (sem `localStorage` nem prefetch); cada escrita gera um GET extra (D2); login, convite, 2FA, recibo público e escritas ficam fora (D6).
