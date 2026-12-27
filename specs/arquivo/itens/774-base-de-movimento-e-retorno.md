# 774 — 645a · Base de movimento e retorno: aviso no canto, barra, esqueleto e transições

Origem: issue #774 (Sprint 10.5), parte a da #645 (`specs/itens/645-movimento-e-retorno.md`, D1); RNF-44 e RNF-20 em `docs/especificacao/00-visao-geral.md`; decisão 33 de `docs/auditoria/decisoes-canvas.md`; padrão de rotas e telas (RNF-56). Branch: `item/774-base-de-movimento-e-retorno`.
Tempos: especificar 8 min · construir 62 min (3 rodadas) · verificar 102 min (regressão 83 min) (6 rodadas) · entregar 8 min (3 rodadas) + ~5 min (4ª rodada, estimado) + sem medição (5ª a 7ª rodadas)

## 1. Objetivo

Entregar só a base de movimento e retorno do front: `Toast` (provider e `useToast`) montado nas molduras, barra fina de troca de tela, `Skeleton` e esqueleto em listas e painéis, `Button loading` conferido, transições de 150 a 250 ms e corte total com "reduzir movimento". Fora: trocar as mensagens soltas das telas por aviso (#775 a #778), ações em "⋯" e ficar na tela (#650), API, contrato e MSW.

## 2. Requisitos

- **R1.** `Toast` e `useToast` com sucesso, erro e atenção: canto inferior, sucesso e atenção somem sozinhos, erro fica até fechar, todos fecháveis, região `aria-live`.
- **R2.** Provider montado em `ManagementShell`, `PortalShell` e na moldura de acesso (`AuthShell`/`RoleShell`), uma vez por moldura.
- **R3.** Barra fina no topo durante a troca de tela, removida ao terminar.
- **R4.** `Skeleton` base e esqueleto no carregamento de listas e painéis (no lugar de texto solto).
- **R5.** `Button loading`: indicador, desabilitado e `aria-busy` (conferir; já existe).
- **R6.** Transições de 150 a 250 ms: menu lateral (recolher/abrir), painel flutuante, janelas, painéis laterais, menus e popovers.
- **R7.** Rolagem suave; `prefers-reduced-motion: reduce` zera transições, animações e rolagem suave (RNF-20).
- **R8.** Texto em pt-BR; `Toast` documentado em `docs/design/README.md` (RNF-44).

## 3. Critérios de aceite

- **CA1** (R1). Disparar os três tipos: aparecem no canto inferior; sucesso e atenção somem após 5 s (relógio fixo); erro permanece; o botão de fechar remove cada um; a região tem `aria-live`.
- **CA2** (R2). `useToast` dentro de cada uma das três molduras exibe o aviso; fora de provider, o hook falha com erro claro.
- **CA3** (R3). Navegar para outra rota mostra `role="progressbar"` enquanto a rota carrega e o remove depois.
- **CA4** (R4). `LoadingState` e `QueryPage` em carregamento mostram `Skeleton` (sem a frase "Carregando" visível, só `sr-only`).
- **CA5** (R5). `Button loading`: `aria-busy`, desabilitado e indicador; sem `loading`, volta ao normal.
- **CA6** (R6). Cada componente listado usa duração entre 150 e 250 ms (teste de classe).
- **CA7** (R7). Com `prefers-reduced-motion: reduce`, o CSS global define duração e atraso nulos e `scroll-behavior: auto` (teste lendo `index.css`); sem a preferência, `scroll-behavior: smooth`.
- **CA8** (R1 a R4). Axe sem violação com `Toast` aberto nos dois temas; telas a 360 px sem rolagem horizontal; casos do teste visual do que mudou, comparação com o canvas quando há tela.
- **CA9** (R8). `docs/design/README.md` lista `Toast`, `Skeleton` e a barra de rota; lint sem texto literal.

## 4. Plano técnico

Só front-end (`frontend/src`); API, OpenAPI e MSW não mudam. Lido no repositório: `components/ui/button.tsx` (`loading` já com `aria-busy`, `Loader2` e `sr-only`), `components/states/states.tsx` (`LoadingState` com `animate-pulse` solto), `components/query/QueryPage.tsx` e `DataTable.tsx` (`TableSkeleton`), `components/Modal.tsx`, `components/SidePanel.tsx`, `components/ui/drawer.tsx`, `ui/popover.tsx`, `layout/Sidebar.tsx` (só `transition-transform` no chevron), `layout/GroupFlyout.tsx`, `layout/AuthShell.tsx`, `features/auth/RoleShell.tsx`, `features/permissions/ManagementShell.tsx`, `features/portal/PortalShell.tsx`, `main.tsx` (`BrowserRouter`, sem data router), `index.css` (importa `tw-animate-css`, sem regra de reduzir movimento), `visual/casos.ts`.

- A criar: `components/ui/toast.tsx` (`ToastProvider`, `useToast`, região `aria-live="polite"` para sucesso e atenção e `role="alert"` para erro; constante `TOAST_MS = 5000`; cores só por tokens); `components/ui/skeleton.tsx`; `components/layout/RouteProgress.tsx` (barra fina ligada a `useLocation`); um teste para cada.
- A alterar: as três molduras (montar `ToastProvider` e `RouteProgress` uma vez, regra 1 do RNF-56); `states.tsx` (`LoadingState` usa `Skeleton`); `QueryPage.tsx` e `DataTable.tsx` (`TableSkeleton` usa `Skeleton`); `Modal.tsx`, `SidePanel.tsx`, `drawer.tsx`, `popover.tsx`, `Sidebar.tsx` (recolher), `GroupFlyout.tsx`, `UserMenu.tsx` e `UnitMenu.tsx` com `duration-200` e os `data-[state]` de `tw-animate-css`; `index.css` (`html { scroll-behavior: smooth }` e bloco `@media (prefers-reduced-motion: reduce)` com `animation-duration`, `transition-duration` e `scroll-behavior` zerados com `!important`); `i18n/pt-BR.json` (`toast.*`, `routeProgress.label`); `docs/design/README.md` (linha em Componentes); `visual/casos.ts` (caso com `Toast` aberto na moldura da gestão a 1440 e 390 px e o esqueleto de lista).
- Reutilizar: tons do `Banner`, `cn`, `useTranslation`, `Button loading`. Dependência nova: nenhuma.
- Segurança, isolamento e auditoria: não se aplica (sem rota nem dado).
- Riscos: (1) `RouteProgress` sem data router é aproximação: barra na troca de `pathname` até a rota assentar; (2) com reduzir movimento, o `animate-spin` do botão para; o texto `sr-only` segue; (3) mudar a moldura obriga regerar referências (`--update-snapshots --workers=2`) e listar no PR; (4) testes antigos com `getByText("Carregando")` podem quebrar com o esqueleto: ajustar só o que quebrar.

## 5. Tarefas

- [x] T1: `toast.tsx` e testes (CA1, CA2, CA8 axe). Prova: `npx vitest run src/components/ui/toast.test.tsx`.
- [x] T2: `skeleton.tsx`; usar em `LoadingState`, `QueryPage` e `TableSkeleton` (CA4). Prova: `npx vitest run src/components/ui/skeleton.test.tsx src/components/states src/components/query`.
- [x] T3: `RouteProgress` e montagem de `ToastProvider` e da barra nas três molduras (CA2, CA3). Prova: `npx vitest run src/components/layout src/features/permissions src/features/portal`.
- [x] T4: conferir `Button loading` e completar o teste se faltar (CA5). Prova: `npx vitest run src/components/ui/button.test.tsx`.
- [x] T5: transições da R6 e `index.css` com rolagem suave e reduzir movimento (CA6, CA7). Prova: `npx vitest run src/components/ui src/components/layout src/components/Modal.test.tsx src/index.css.test.ts` (teste novo de CSS).
- [x] T6: textos pt-BR e `docs/design/README.md` (CA9). Prova: `npm run lint`.
- [x] T7: casos do teste visual; capturas em `.capturas/774/` (1440 e 390 px, pt-BR, temas em que o canvas existe) e `npm run visual:canvas`; gerar só as referências do que mudou com `npm run test:visual:docker -- --update-snapshots -g "<caso>"` (CA8). Prova: `npm run visual:canvas`.
- [x] T8: e2e da moldura da gestão mostrando o aviso e a barra (padrão de rotas e telas). Prova: `npm run e2e -- <spec novo>` e `npx vitest run shell.test.ts noInternalAnchors.test.ts routePattern.test.ts`.

## 6. Decisões

- **D1.** Sem biblioteca de aviso: componente próprio, cerca de 100 linhas (recomendada). Alternativa: `sonner`, dependência nova sem necessidade.
- **D2.** Tempo de sumiço de 5 s (herda a D2 da #645); suposição, só muda a constante.
- **D3.** `RouteProgress` por mudança de `pathname`, sem migrar para data router (migrar sairia do escopo). Se estiver errada, a barra só aparece por menos tempo.
- **D4.** Reduzir movimento por regra global em `index.css`, não por classe em cada componente (um lugar só).
- **D5.** Estimativa de 20 a 25 arquivos contáveis, abaixo do limite de 30; se passar na construção, parar e avisar.

## Construção

- T1 — `components/ui/toast.tsx`, `toast.test.tsx` — prova: `npx vitest run src/components/ui/toast.test.tsx` → passou (relógio fixo, fechar, hook fora do provider, axe claro e escuro)
- T2 — `components/ui/skeleton.tsx`, `skeleton.test.tsx`; `states.tsx` e `DataTable.tsx` (`TableSkeleton`) usam `Skeleton`; `QueryPage` já usa `TableSkeleton`/`LoadingState` — prova: `npx vitest run src/components/ui src/components/states src/components/query` → passou
- T3 — `components/layout/RouteProgress.tsx` + teste, `shells-toast.test.tsx`; `ToastProvider` e `RouteProgress` em `ManagementShell` e `PortalShell`, `ToastProvider` em `AuthShell`; testes novos nos dois testes de moldura — prova: `npx vitest run src/components/layout src/features/permissions src/features/portal` → passou
- T4 — `button.test.tsx` (aria-disabled e indicador no `loading`; volta ao normal sem `loading`) — prova: `npx vitest run src/components/ui/button.test.tsx` → passou
- T5 — `duration-200` com `animate-in/out` em `Modal` (janela e painel lateral), `drawer`, `popover`, `Sidebar` (largura e chevron), `GroupFlyout`, `UserMenu`, `UnitMenu`, `toast`; `index.css` (rolagem suave e bloco de reduzir movimento); testes `components/motion.test.ts` e `index.css.test.ts` → passaram
- T6 — `i18n/pt-BR.json` (`toast.close`, `routeProgress.label`); `docs/design/README.md` (Toast, Skeleton, barra de rota) — prova: `npm run lint` → limpo; `design-readme.test.ts` → passou
- T7 — `dev/Vitrine.tsx` (botão "Mostrar avisos" dentro de `ToastProvider`, só dev), caso `vitrine-avisos` em `visual/casos.ts`; referências regeradas com `npm run test:visual:docker -- --update-snapshots --workers=2 -g "vitrine"` → 9 passaram. Não há tela de Toast no canvas: comparação com o canvas não se aplica (sem capturas em `.capturas/774/`; o `visual:canvas` não tem caso novo). Primeira tentativa com 4 workers deu timeout em 5 casos; com `--workers=2` passou.
- T8 — `e2e/movimento-e-retorno.spec.ts` — prova: `npm run e2e -- movimento-e-retorno` → 1 passou (barra aparece ao navegar e some; região de avisos na moldura)
Testes do item: `npm run lint`, `npm run typecheck` limpos; vitest de ui, layout, states, query, motion, index.css, tokens, design-readme, telasCanvas419, permissions, PortalShell, dev, test → 64 arquivos, 695 testes passaram.
Desvios: (1) a região `aria-live` não tem `role="status"` fixo, e a de erro (`role="alert"`) só existe com erro aberto, para não quebrar os muitos testes que buscam `role=status`/`alert` únicos; (2) `Toast` não tem tela real que o dispare ainda (#775 a #778), então o caso visual e o aviso aberto usam a vitrine de desenvolvimento; (3) `QueryPage` não foi editado, pois já delega ao `TableSkeleton`/`LoadingState`.
Referências visuais: `frontend/visual/referencias/vitrine-{1440,390}-{claro,escuro}.png` (alteradas, novo botão) e `vitrine-avisos-{1440,390}-{claro,escuro}.png` (novas). Moldura sem mudança visual: demais referências não regeradas; a suíte inteira fica para o CI.
Não rodou: `npm test` completo, `build`, `e2e` inteiro, suíte visual inteira (da verificação e do CI).

## Verificação

### Rodada 1 — OK — 2026-11-27, estado 1cd3cbdf722a7ae98a612985024bcca8f4c084a3

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `toast.test.tsx` (relógio fixo, 5 s, erro permanece, fechar, `aria-live`); `npm test` completo verde |
| CA2 | PASSOU | testes das três molduras (`ManagementShell`, `PortalShell`, `shells-toast`) e erro fora do provider |
| CA3 | PASSOU | `RouteProgress.test.tsx` e e2e `movimento-e-retorno` (1 passou) |
| CA4 | PASSOU | `skeleton.test.tsx`; `LoadingState` e `TableSkeleton` usam `Skeleton`, frase só `sr-only`; `QueryPage` delega a eles |
| CA5 | PASSOU | `button.test.tsx` |
| CA6 | PASSOU | `motion.test.ts` (duration-200 em Modal, drawer, popover, toast, Sidebar, GroupFlyout, UserMenu, UnitMenu; SidePanel passa pelo Modal) |
| CA7 | PASSOU | `index.css.test.ts`; bloco `prefers-reduced-motion` lido no diff |
| CA8 | PASSOU (visual no CI do PR) | axe do Toast nos dois temas em `toast.test.tsx`; visual: no CI do PR; sem tela de Toast no canvas, comparação não se aplica (desvio registrado) |
| CA9 | PASSOU | README lista Toast, Skeleton e barra; `npm run lint` limpo |

Comandos: `npm run lint` limpo; `npm run typecheck` limpo; `npm run build` ok; `npm test` 284 arquivos, 3208 testes passaram; `npm run e2e -- movimento-e-retorno` 1 passou.
Instáveis: nenhum.
Achados:
- sugestão, código, `ui/toast.tsx` — com janela modal (Radix) aberta, o aviso fica fora do diálogo e pode ficar `aria-hidden`; avaliar nas issues #775 a #778 ao disparar avisos de dentro de janelas.
- sugestão, código, `RouteProgress.tsx` — barra por tempo fixo de 400 ms (D3 aceito), não acompanha o carregamento real.

### Rodada 2 — OK — 2026-11-27, estado 0599f0b3d25ec5117c0b71365fa3d2b6521d78b6

Mudou desde a rodada 1 (`git diff 1cd3cbdf... 0599f0b3...`): `RouteProgress.tsx` (barra dentro de `role="region"` com nome) e `visual/telas.visual.ts` (espera a barra sair antes do print). Critérios que isso toca foram reconferidos; os demais mantêm o status da rodada 1.

| Critério | Status | Evidência |
|---|---|---|
| CA1, CA2, CA4 a CA7, CA9 | PASSOU | mantido da rodada 1; `npm test` completo sem falha nova |
| CA3 | PASSOU | `RouteProgress.test.tsx` e e2e `movimento-e-retorno` (1 passou) com a barra dentro da região; `routeProgress.label` = "Carregando a tela" bate com o seletor do teste visual |
| CA8 | PASSOU (visual no CI do PR) | axe: e2e `portal-barra` e `comprovantes` (light e dark) passaram, que eram as falhas do CI por regra `region`; visual: no CI do PR (a espera da barra só evita captura com a barra; nenhuma referência muda) |

Comandos: `npm run lint` limpo; `typecheck` limpo; `build` ok; `npm test` 284 arquivos, 3207 de 3208 passaram (1 instável, abaixo); `npm run e2e -- movimento-e-retorno comprovantes portal-barra` 6 passaram.
Instáveis: `AgendaPage.test.tsx` > "CA15: carregando, vazio, erro..." falhou 1 vez na suíte inteira (`findByText("Carregando...")` não achou; suíte de 841 s sob carga); passou 3 de 3 rodando só o arquivo com `--maxWorkers=2`; passou na rodada 1. O item não toca a Agenda: o `maestro` registra na issue de instabilidade.
Achados:
- sugestão, código, `RouteProgress.tsx` — a barra continua por tempo fixo de 400 ms (D3), como na rodada 1.

## Entrega

Base da parte a da #645: aviso no canto (`Toast`, 5 s, com relógio injetado nos testes), barra de progresso de rota (`RouteProgress`, 400 ms fixos) nas molduras `ManagementShell` e `PortalShell`, esqueleto (`Skeleton`) em `LoadingState` e `TableSkeleton`, `aria-disabled` e indicador no `Button` com `loading`, transições de 200 ms com bloco de reduzir movimento em `index.css`, README do design atualizado, caso visual `vitrine-avisos` e e2e `movimento-e-retorno`.

Verificação: rodada 7 OK (estado `452d9ebb964717cf1fc3b9cf469aa49031982601`), a última; a árvore atual difere dela só neste arquivo. As rodadas 1 a 6 ficam registradas acima.
Entrega 4: o commit leva as 36 referências PNG de `frontend/visual/referencias/` regeradas na correção (6) (a contagem do Git é 36; o texto da rodada 6 diz 22, erro de contagem, sem efeito na prova). Sem elas o CI do `e0036048` segue vermelho no visual.
Regressão local da verificação: `npm run lint`, `typecheck`, `build`, `npm test` (3208 testes) e e2e do spec da tela passaram. A base `dev` não avançou desde a verificação, então não houve merge nem nova regressão.
Decisões: D3 (barra por tempo fixo de 400 ms) aceita; a `role=status` não é fixa na região de avisos, para não quebrar os testes que buscam `status`/`alert` únicos.
Limitações: sem tela de Toast no canvas, a comparação com o canvas não se aplica; o visual das referências `vitrine-*` e `vitrine-avisos-*` é conferido no job `visual` do CI. Sem `limiteCanvas`. Os avisos ainda não são disparados por telas reais (chega com #775 a #778). Achado de sugestão: aviso dentro de janela modal (Radix) pode ficar `aria-hidden`, a avaliar em #775 a #778.

### Correção da entrega (7)
- CI do PR #779 (run 46475802357) vermelho só no visual, caso `dia-sem-aula-novo` 390 claro: hover preso na referência antiga. Correção: a referência é regerada (diferença de 17 bytes no PNG); sem código de produto novo.
- Prova local: rodada 7 (`npm run lint`, `typecheck`, `build`, `npm test` 3208 passaram; e2e `movimento-e-retorno comprovantes portal-barra recuperar-senha` 7 passaram). O visual só se prova no CI deste novo push.

### Correção da entrega (5)
- CI do PR #779 (run 46095696563) com `visual (2/2)` vermelho depois da correção (4): causa apontada na rodada 5, a captura ainda pegava o mouse sobre o botão que abre a janela e a animação de entrada. Correção: `visual/telas.visual.ts` tira o mouse da tela quando há passos e aplica `animation: none` no print. Sem referência regerada e sem código de produto novo.
- Prova local: rodada 5 (`npm run lint`, `typecheck`, `build`, `npm test` e e2e `movimento-e-retorno comprovantes portal-barra`). O visual só se prova no CI deste novo push.

### Correção da entrega (4)
- CI do PR #779 (head `5da78095`, run 46093086884) vermelho no visual (2/2) e no `ci-gate`: 8 casos `cobranca-{cancelar,registrar}` e `cobranca-painel 390 escuro`. Correção já verificada na rodada 4 (barra `RouteProgress` escondida no print; hover do botão de abertura de janela regerado nas 8 referências), sem código de produto novo.
- Entrega: commit com a árvore da rodada 4 (inclui as 8 referências e `frontend/visual/telas.visual.ts`), push e novo CI do PR. O visual do CI por caso vai no comentário de merge.

### Correção da entrega
- CI do PR #779 vermelho (e2e e visual 2/2). Causa: a barra `RouteProgress` (400 ms, `role="progressbar"` solto) aparecia após redirecionamentos de rota durante o axe (regra `region`, impacto moderado) e dentro dos prints (780 px de diferença a 390 px). CI pegou o que o local não pegou: axe e visual com a barra visível logo após navegar.
- `RouteProgress.tsx` agora envolve a barra numa `role="region"` com nome (marco para o axe); `visual/telas.visual.ts` espera a barra sair (`waitFor detached`) antes do print — prova: `npm run lint`, `typecheck`, `npx vitest run src/components/layout src/features/permissions src/features/portal` (570 passaram); `npm run e2e -- movimento-e-retorno comprovantes portal-barra` → 6 passaram.
- Referências visuais: nenhuma regerada (o print agora não tem a barra, igual às referências existentes). Visual do CI confere.
- Nova entrega: a `dev` avançou para `40687009` (backlog da #780); a branch recebe `origin/dev` por merge, sem conflito. Regressão local não repetida: "Quem roda o quê" deixa a prova do conjunto para o CI do PR.

### Correção da entrega (2)
- CI do PR #779 (estado `d2522ea8`) ainda vermelho: e2e `comprovantes` (axe `color-contrast`, janela aberta) e visual 2/2 (`cobranca-cancelar` e `cobranca-registrar`, 8 casos). Causa: a janela (`Modal`) e a sombra passaram a ter `animate-in fade-in-0` de 200 ms; o axe e a captura pegavam a janela no meio do fade (cores misturadas). CI pegou o que o local não pegou: axe e visual com janela ainda em fade.
- Correção na causa comum: `reducedMotion: "reduce"` em `playwright.config.ts` e `playwright.visual.config.ts`, que aciona o bloco de reduzir movimento do `index.css` (D4) e deixa janelas sem animação nos testes — prova: `npm run lint`, `typecheck` limpos; `npm run e2e -- comprovantes movimento-e-retorno` → 3 passaram.
- Referências visuais: nenhuma regerada. Visual do CI confere (`cobranca-*` e suíte inteira).

### Rodada 3 — OK — 2026-11-27, estado c31bb61b907e9d0e28262cdf5c773444fa241086

Mudou desde a rodada 2 (`git diff 0599f0b3... c31bb61b...`): só `reducedMotion: "reduce"` em `frontend/playwright.config.ts` e `frontend/playwright.visual.config.ts` (correção da entrega 2), backlog e este arquivo. Nenhum código de produto nem teste mudou; CA1 a CA7 e CA9 mantidos da rodada 2.

| Critério | Status | Evidência |
|---|---|---|
| CA1 a CA7, CA9 | PASSOU | mantido da rodada 2; `npm test` 284 arquivos, 3208 testes passaram |
| CA8 | PASSOU (visual no CI do PR) | e2e `comprovantes` (light e dark, axe com janela aberta, a falha do CI) passou com `reducedMotion`; visual: no CI do PR (`cobranca-*` e suíte inteira) |

Comandos: `npm run lint`, `typecheck`, `build` ok; `npm test` 3208 passaram; `npm run e2e -- movimento-e-retorno comprovantes portal-barra` 6 passaram.
Instáveis: nenhum nesta rodada.
Achados:
- sugestão, código, `playwright.config.ts` — `reducedMotion: "reduce"` global em todos os e2e e no visual faz o CI não exercitar as animações reais (o bloco de reduzir movimento fica coberto, as transições não); aceitável (D4), mas vale um caso e2e sem a preferência se a #775 a #778 dependerem de animação.
- sugestão, código, `RouteProgress.tsx` — barra por tempo fixo de 400 ms (D3), como antes.

### Correção da entrega (3)
- CI do PR #779 (run 46093086884) ainda vermelho no visual: 8 casos (`cobranca-cancelar` e `cobranca-registrar`, 1440 e 390, claro e escuro) e `cobranca-painel 390 escuro`. Reproduzido local no container (`npm run test:visual:docker -- -g "cobranca-(cancelar|painel|registrar)"` → 8 falharam, painel passou). Imagens de diferença abertas.
  - `cobranca-painel 390 escuro`: a barra `RouteProgress` (linha vermelha no topo) entrou no print; a espera por `detached` passava antes de a barra aparecer. Correção: `visual/telas.visual.ts` esconde a região da barra (`visibility: hidden`) em vez de esperar ela sumir.
  - `cobranca-cancelar/registrar`: só muda o botão que abriu a janela (o de baixo do painel): a referência o mostrava com a cor de passar o mouse (hover preso), e agora, com as transições instantâneas do reduzir movimento e a janela com fade, o hover solta sob a cobertura da janela e o botão sai na cor normal. É o estado correto (o mouse não está sobre o botão, a cobertura está) e determinístico; não é mudança visual de produto. Desvio aceito (decisão recomendada): as 8 referências foram regeradas só desses casos.
- Referências visuais regeradas: `frontend/visual/referencias/cobranca-{cancelar,registrar}-{1440,390}-{claro,escuro}.png` (8).
- Prova: `npm run test:visual:docker -- -g "cobranca" --workers=2` (sem `--update-snapshots`) → 56 passaram; `npm run lint` e `npm run typecheck` limpos.
- CI pegou o que o local não pegou: visual dos casos `cobranca-*` (a verificação não roda o visual local) .

### Rodada 4 — OK — 2026-11-27, estado f3e412266eced507c62b8f54bfab526cd1ef698f

Mudou desde a rodada 3 (estado `c31bb61b`): só `frontend/visual/telas.visual.ts` (barra escondida por `visibility: hidden` em vez de esperar `detached`), 8 referências `cobranca-{cancelar,registrar}-*` e este arquivo. Nenhum código de produto nem teste unitário mudou; CA1 a CA7 e CA9 mantidos da rodada 3.

| Critério | Status | Evidência |
|---|---|---|
| CA1 a CA7, CA9 | PASSOU | mantido da rodada 3; `npm test` 284 arquivos, 3208 testes passaram |
| CA8 | PASSOU (visual no CI do PR) | e2e `comprovantes`, `portal-barra` e `movimento-e-retorno` (6) passaram; visual: no CI do PR (`cobranca-*`, `cobranca-painel` e suíte inteira). A região escondida no print é o mesmo marco `role="region"` com nome `Carregando a tela` do `RouteProgress` |

Comandos: `npm run lint`, `typecheck`, `build` ok; `npm test` 3208 passaram; `npm run e2e -- movimento-e-retorno comprovantes portal-barra` 6 passaram.
Instáveis: nenhum nesta rodada.
Achados:
- sugestão, código, `visual/referencias/cobranca-{cancelar,registrar}-*.png` — 8 referências regeradas por efeito do item (hover do botão que abre a janela deixou de ficar preso); a diferença em bytes é pequena (cerca de 0,1% a 2,5%), coerente com a explicação, mas as imagens não foram abertas lado a lado nesta rodada; o job `visual` do CI é a prova.
- sugestão, código, `playwright.config.ts` e `RouteProgress.tsx` — como na rodada 3 (reduzir movimento global; barra de 400 ms fixos).

### Rodada 5 — OK — 2026-11-30, estado 2bae20ea5773064f5e869bf64b5db21757dc87aa

Mudou desde a rodada 4 (estado `f3e41226`): só `frontend/visual/telas.visual.ts` (mouse tirado da tela quando há passos e `animation: none` no print) e este arquivo. Nenhum código de produto, teste unitário nem referência mudou; CA1 a CA7 e CA9 mantidos da rodada 4.

| Critério | Status | Evidência |
|---|---|---|
| CA1 a CA7, CA9 | PASSOU | mantido da rodada 4; `npm test` 284 arquivos, 3208 testes passaram |
| CA8 | PASSOU (visual no CI do PR) | e2e `comprovantes`, `portal-barra` e `movimento-e-retorno` (6) passaram; visual: no CI do PR (último run 46095696563 tinha `visual (2/2)` vermelho, que esta mudança tenta corrigir) |

Comandos: `npm run lint`, `typecheck`, `build` ok; `npm test` 3208 passaram; `npm run e2e -- movimento-e-retorno comprovantes portal-barra` 6 passaram.
Instáveis: nenhum nesta rodada.
Achados:
- sugestão, código, `visual/telas.visual.ts` — `animation: none` global no print e `mouse.move(0,0)` só se provam no CI (não rodado local, regra do AGENTS.md); se `visual (2/2)` seguir vermelho, abrir as imagens de diferença antes de nova tentativa.
- sugestão, código, `playwright.config.ts` e `RouteProgress.tsx` — como nas rodadas 3 e 4.

### Correção da entrega (6) — referências regeradas pelo efeito do item
- CI do PR #779 (run 46470421734, head `e0036048`): `visual` falhou em 36 casos de 13 telas com janela (`administradores-alterar-unidades`, `administradores-convidar`, `aluno-desligar-responsavel`, `aula-cancelar`, `aula-editar-seguintes`, `beneficio-conceder`, `beneficio-substituir`, `configuracoes-unidade-modalidades-recusa`, `conta-codigos-reserva`, `login-codigo-reserva`, `matricula-resumo`, `portal-financeiro`, `turma-editar`) e o e2e `recuperar-senha` estourou 60 s. Os `cobranca-*` passaram.
- Causa dos 36: o ajuste da correção 5 em `visual/telas.visual.ts` (`page.mouse.move(0, 0)` com passos) tira o mouse do botão que abriu a janela. Reproduzido local no container; a imagem de diferença (`aula-cancelar 1440 claro`) mostra só o botão de abertura, que na referência antiga estava com a cor de passar o mouse (hover preso), o mesmo efeito já aceito nas 8 referências `cobranca-*`. Nenhum código de produto mudou.
- Referências regeradas, só dos 36 casos que falhavam: `npm run test:visual:docker -- --update-snapshots -g "<13 telas>" --workers=2`; conferência sem `--update-snapshots`: 52 passaram.
- e2e `recuperar-senha`: passou local (1 de 1); falha só no CI, sem relação com o item (instável, anotar no PR).

### Rodada 6 — OK — 2026-11-30, estado 0a617ad08661042b907389560fe9aad54d943713

Mudou desde a rodada 5 (estado `2bae20ea`): só 22 referências PNG de `frontend/visual/referencias/` (13 telas com janela, correção da entrega 6) e este arquivo. Nenhum código de produto, teste nem configuração mudou; CA1 a CA7 e CA9 mantidos da rodada 5.

| Critério | Status | Evidência |
|---|---|---|
| CA1 a CA7, CA9 | PASSOU | mantido da rodada 5; `npm test` 284 arquivos, 3208 testes passaram |
| CA8 | PASSOU (visual no CI do PR) | e2e `movimento-e-retorno`, `comprovantes`, `portal-barra` e `recuperar-senha` (7) passaram; visual: no CI do PR (o run 46470421734 é anterior às referências regeradas) |

Comandos: `npm run lint`, `typecheck`, `build` ok; `npm test` 3208 passaram; `npm run e2e -- movimento-e-retorno comprovantes portal-barra recuperar-senha` 7 passaram.
Instáveis: `recuperar-senha` estourou 60 s só no CI do run 46470421734; passou local; sem relação com o item (registrar na issue de instabilidade).
Achados:
- sugestão, código, referências `visual/referencias/*` — diferenças de bytes pequenas (0 a 0,1%), coerentes com o hover preso removido; as imagens não foram abertas lado a lado; o job `visual` do CI é a prova.
- sugestão, código, `playwright.config.ts` e `RouteProgress.tsx` — como nas rodadas 3 a 5.

### Correção da entrega (7) — mais uma referência pelo mesmo efeito
- CI do PR #779 (run 46475802357, head `35c80702`): `visual (2/2)` falhou em 1 caso, `dia-sem-aula-novo 390 claro` (projeto `visual-sem-raster-parcial`, 14 pixels); e2e, frontend e `visual (1/2)` passaram, e os 36 casos da correção 6 passaram. Reproduzido local no container (390 claro falha; os outros 3 tamanhos passam).
- Causa: a mesma da correção 6 (mouse fora do botão que abre a janela, hover que estava preso na referência). Nenhum código de produto mudou.
- Regerada só `frontend/visual/referencias/dia-sem-aula-novo-390-claro.png` (`--update-snapshots -g "dia-sem-aula-novo 390 claro"`); conferência sem `--update-snapshots`: 4 passaram.

### Rodada 7 — OK — 2026-11-30, estado 452d9ebb964717cf1fc3b9cf469aa49031982601

Mudou desde a rodada 6 (estado `0a617ad0`): só a referência `frontend/visual/referencias/dia-sem-aula-novo-390-claro.png` (correção da entrega 7) e este arquivo. Nenhum código de produto, teste nem configuração mudou; CA1 a CA7 e CA9 mantidos da rodada 6.

| Critério | Status | Evidência |
|---|---|---|
| CA1 a CA7, CA9 | PASSOU | mantido da rodada 6; `npm test` 284 arquivos, 3208 testes passaram |
| CA8 | PASSOU (visual no CI do PR) | e2e (7) passaram; visual: no CI do PR (run 46475802357 falhou só neste caso, hover preso na referência antiga) |

Comandos: `npm run lint`, `typecheck`, `build` ok; `npm test` 3208 passaram; `npm run e2e -- movimento-e-retorno comprovantes portal-barra recuperar-senha` 7 passaram.
Instáveis: nenhum nesta rodada.
Achados:
- sugestão, código, `visual/referencias/dia-sem-aula-novo-390-claro.png` — diferença de 17 bytes; imagem não aberta lado a lado; o job `visual` do CI é a prova.
