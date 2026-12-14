# 785 — RNF-60 · Padrão do sistema acima do canvas: vitrine, variantes e fim do visual:canvas

Origem: issue #785 (Sprint 10.5, etiqueta `técnica` e `front-end`; autor `ODevDosAnjos`; "fazer antes da #645"). Branch: `item/785-padrao-acima-do-canvas`.
Tempos: especificar 2 min · construir 27 min (1 correção) · verificar 14 min (regressão 10; 2 rodadas) · entregar 3 min

## 1. Objetivo

Tornar o padrão do sistema (`docs/design/README.md` mais a vitrine `frontend/src/dev/Vitrine.tsx`) a única referência de visual, como decidiu o dono em 28/11/2026 (RNF-60, decisão 39 de `docs/auditoria/decisoes-canvas.md`). Entrega: (1) a vitrine cobre todo componente base, nos dois temas, e é citada no README de design; (2) um teste reprova classe de cor ou espaçamento passada a componente base fora da pasta dele, com os usos de hoje numa lista de exceções com motivo e issue; (3) a comparação com o canvas (`visual:canvas`, `limiteCanvas`, `.capturas/<ID>/`) sai do código, do CI e do AGENTS.md; o teste visual continua, cada tela contra a própria referência.

Fora do escopo: converter os usos atuais em variantes (vai para a issue de dívida técnica, D2); mudar visual de qualquer tela (nenhuma referência é regerada); apagar `docs/design/canvas/` e `scripts/canvas-shot.mjs` (o canvas fica como histórico, D3); criar os modelos de tela (#788, #650).

## 2. Requisitos

- R1: a vitrine mostra cada componente base exportado de `frontend/src/components/ui/` com suas variantes, nos dois temas; um teste reprova componente novo que não apareça nela (D4).
- R2: `docs/design/README.md` cita `frontend/src/dev/Vitrine.tsx` (rota `/dev/vitrine`) como a referência viva do padrão.
- R3: um teste do `npm test` reprova `className` com classe de cor ou de espaçamento (`bg-*`, `text-<cor>`, `border-<cor>`, `ring-*`, `shadow-*`, `p*-*`, `m*-*`, `gap-*`, `space-*`) em componente base usado fora da pasta dele (D1, D5).
- R4: cada uso atual que o teste acha vira variante do componente ou entra numa lista de exceções com motivo e a issue que a remove; a lista só pode diminuir (D2).
- R5: `npm run visual:canvas`, `limiteCanvas`, o passo do CI e a comparação de `visual/comparar.mjs` deixam de existir; o teste visual (`npm run test:visual`) segue igual.
- R6: o AGENTS.md não exige comparação com o canvas, `visual:canvas`, `limiteCanvas`, capturas em `.capturas/<ID>/` nem o tempo da comparação (regra "Canvas e decisões do dono", autonomias 3 e 4, "Tempo da comparação com o canvas", "Quem roda o quê" e "Comandos" nos trechos que os citam).
- R7: AGENTS.md e `docs/design/README.md` dizem que tela nova nasce de um modelo de tela (#788, #650) e segue a vitrine, e que `docs/design/canvas/` é só histórico.

## 3. Critérios de aceite

- CA1 (R1): dado `components/ui/*.tsx`, quando o teste lê os componentes exportados (nome em maiúscula), então todos aparecem em `Vitrine.tsx` ou estão na lista de dispensados do teste com motivo (`ComingSoon`, que será retirado; `TOAST`, que é constante); o teste existente da vitrine continua verde nos dois temas, com axe.
- CA2 (R2): dado `docs/design/README.md`, então existe o texto `frontend/src/dev/Vitrine.tsx` e `/dev/vitrine`; um teste em `design-readme.test.ts` confere.
- CA3 (R3): dado um JSX `<Button className="mt-3">` fora de `components/ui`, quando o teste roda, então reprova citando arquivo e linha; `<Button className="min-h-11 w-full">` (tamanho e posição) não reprova; arquivos de teste e `src/dev/` ficam de fora.
- CA4 (R4): dado o repositório, então o teste passa com a lista de exceções, cada entrada com arquivo, componente, classes, `motivo` e `issue`; uma exceção que não é mais achada reprova ("remova da lista"), e um uso novo fora da lista reprova.
- CA5 (R5): dado o repositório, então `grep -rn "visual:canvas\|limiteCanvas\|visual-canvas\|comparar.mjs" frontend .github AGENTS.md docs/design/README.md` não acha nada vivo; `npm run test:visual:docker -- -g "entrar"` segue rodando (conferir só `casos.test.ts` e a listagem do Playwright).
- CA6 (R6): dado `AGENTS.md`, então `grep -n -i "visual:canvas\|limiteCanvas\|\.capturas\|Comparação com o canvas" AGENTS.md` não acha nada.
- CA7 (R7): dado `AGENTS.md` e o README de design, então ambos dizem "modelo de tela" e "vitrine", e `docs/design/canvas/` aparece só como histórico.

## 4. Plano técnico

- Dados, API, back-end, segurança: não mudam.
- Interface:
  - `frontend/src/dev/Vitrine.tsx` (existe, 268 linhas): acrescentar `BlockedNotice`, `Skeleton` e `PersonAvatar`, que faltam (conferido por busca dos exports de `components/ui` no arquivo); trocar o subtítulo "Peças do canvas nos dois temas" por texto do padrão (textos de dev ficam fixos, como o arquivo já faz).
  - `frontend/src/dev/Vitrine.test.tsx` (existe): acrescentar o teste de cobertura (lê `components/ui/*.tsx` com `readdirSync`, como `noInternalAnchors.test.ts`).
  - Teste novo `frontend/src/test/baseComponentClasses.test.ts`, no modelo de `noInternalAnchors.test.ts`: percorre `src/**/*.tsx` fora de `*.test.*`, `test/`, `dev/` e `components/ui/`; acha `<Nome ... className="..."|{`...`}>` onde `Nome` é componente base (exports de `components/ui` mais `Card`, `Section`, `Modal`, `ConfirmDialog`, `SidePanel`, `Stepper`, `ReasonField`); reprova se alguma classe casa com o padrão de cor ou espaçamento (prefixos de variante como `md:` contam). Já medido por um script igual (rascunho): 61 usos em 41 arquivos, entre eles `Button` com `mt-3`, `ml-auto`, `px-3`; `Input` com `pr-20`, `bg-muted`; `Card` com `px-4 py-3`; `Select` com `mt-1`; `Banner` com `mb-4`; `SegmentedChoice` com `bg-surface-soft p-[3px]`. Fica de fora o que é tamanho ou posição (`w-*`, `h-*`, `min-*`, `order-*`, `self-*`, `rounded-*`, `flex*`).
  - Lista de exceções em `frontend/src/test/baseComponentClasses.excecoes.ts` (a criar): gerada do rascunho, uma entrada por arquivo e componente, com `motivo` ("espaçamento ao lado do vizinho; vira variante ou `gap` do pai") e `issue`. Limite do teste: o `className` montado por `cn(...)` ou variável não é visto (D5).
  - `frontend/package.json`: sai o script `visual:canvas`. `frontend/scripts/visual-canvas.mjs` e `frontend/visual/comparar.mjs` com `comparar.test.ts` saem. `frontend/visual/casos.ts`: saem os campos `canvas`, `canvasEscuro`, `canvasCelular`, `limiteCanvas`, a lista `semCaso` e seus valores nos casos (as chaves `...Canvas` de cenário, como `unidadeCanvas`, são dados do MSW e ficam, D6). `frontend/visual/casos.test.ts`: saem os testes de canvas, limite e `semCaso`; ficam os que valem para o caso sem canvas.
  - `frontend/README.md`: tirar as linhas 20 e 103 a 105 e o `canvas` do parágrafo "Tela nova" (linha 101); `canvas-shot.mjs` continua descrito como ferramenta de histórico.
- Infra: `.github/workflows/ci.yml`, job `visual`: sai o passo "Comparar com o canvas (relatório)" e o upload `canvas-resultado`. `.gitignore`: sai `.capturas/` (e os dois comentários de canvas só se não houver mais nada que os use; `docs/design/prints` fica). Conferir `infra/scripts/changed-areas.test.sh` (não cita o canvas, conferido por busca).
- Documentos: `AGENTS.md` (trechos em R6 e R7; nada de apagar `canvas-shot` da linha "Visual", só marcar histórico); `docs/design/README.md` (linhas 3 a 21 passam a tratar o canvas como histórico, cita a vitrine, tabela com cabeçalho "No canvas" intacto porque `design-readme.test.ts` o lê); `docs/auditoria/decisoes-canvas.md` ganha a nota "executada pela #785" na decisão 39; `specs/projeto.md` e `docs/auditoria/568-*.md` são histórico e não mudam.
- Riscos: (a) lista de exceções tem de ser exata: o rascunho é guia, o teste é a prova. (b) Regex de JSX com `className` multilinha falha para `{...}` aninhado: o padrão do rascunho já cobre um nível de chaves. (c) O CI exige o `ci-gate`; a remoção do passo não altera os jobs exigidos (conferir `needs`). (d) As referências visuais não mudam: nada de CSS ou JSX de tela é tocado.

## 5. Tarefas

- [x] T1: `Vitrine.tsx` com `BlockedNotice`, `Skeleton`, `PersonAvatar` e subtítulo novo; teste de cobertura em `Vitrine.test.tsx` — cobre CA1 — prova: `npm test -- src/dev/Vitrine.test.tsx`.
- [x] T2: `baseComponentClasses.test.ts` e `baseComponentClasses.excecoes.ts`, com casos de prova do padrão (reprova `mt-3`, aceita `min-h-11 w-full`) e a regra de exceção que sobra reprova — cobre CA3, CA4 — prova: `npm test -- src/test/baseComponentClasses.test.ts`.
- [x] T3: abrir uma issue `técnica` no marco "Manutenção · Dívida técnica" (procurar antes issue aberta do mesmo assunto) para converter as exceções em variantes, e pôr o número em cada entrada da lista — cobre CA4 — prova: `gh issue view <N>` e o teste da T2 verde.
- [x] T4: tirar o `visual:canvas`: `package.json`, `scripts/visual-canvas.mjs`, `visual/comparar.mjs` e `comparar.test.ts`, campos e `semCaso` em `casos.ts`, testes em `casos.test.ts`, passo e artefato no `ci.yml`, `.gitignore`, `frontend/README.md` — cobre CA5 — prova: `npm test -- visual/casos.test.ts` (conferir no `vitest` se a pasta `visual` entra; se não entrar, `npx vitest run visual`), `npm run typecheck`, `npm run lint` e o `grep` do CA5.
- [x] T5: `AGENTS.md`: tirar a comparação com o canvas, autonomias 3 e 4 (renumerar as seguintes, que são citadas por número só no próprio arquivo; conferir com `grep -n "[Aa]utonomia" -r AGENTS.md specs docs`), o tempo da comparação, as capturas em "Quem roda o quê" e em "Comandos"; acrescentar R7 — cobre CA6, CA7 — prova: o `grep` do CA6.
- [x] T6: `docs/design/README.md` cita a vitrine e o canvas como histórico; teste em `design-readme.test.ts`; nota na decisão 39 — cobre CA2, CA7 — prova: `npm test -- src/components/design-readme.test.ts`.
- [x] T7: conferir `infra/scripts/changed-areas.test.sh` e o `ci.yml` sem o passo (`actionlint` por Docker só se existir imagem local; senão o CI do PR vale) — cobre CA5 — prova: `bash infra/scripts/changed-areas.test.sh`.

Capturas e comparação com o canvas não são tarefa: a regra que as pedia sai neste item.

## 6. Decisões

- D1 (muda o comportamento): o teste vale para cor e espaçamento, como a issue diz ("e afins"), e não para tamanho e posição (`w-*`, `h-*`, `min-*`, `self-*`, `order-*`, `rounded-*`). Motivo: `min-h-11` (alvo de toque) e `w-full` são do encaixe da tela; incluí-los levaria o número de exceções a mais de 300. Alternativa: proibir tudo; descartada por ruído.
- D2 (muda o comportamento): os 61 usos de hoje entram na lista de exceções com `issue` apontando para uma issue de dívida técnica aberta na T3, em vez de serem convertidos neste item. Motivo: converter exige criar variantes (`Button` compacto, `Input` com adorno, `Card` em linha) e conferir pixel a pixel 41 arquivos, o que pesa mais que o item e mistura criar o teste com redesenhar peças. A regra "tamanho nunca é motivo de issue nova" não se aplica: a issue nasce de achado que "não pode ficar sem dono" e a lista faz o teste reprovar uso novo desde já. O critério da issue ("a lista termina vazia ou com cada exceção apontando a issue que a remove") fica atendido pela segunda metade. Se o dono quiser a lista vazia neste item, é só pedir (o plano passa a ter uma etapa por componente).
- D3: `docs/design/canvas/`, `docs/design/prints/` e `scripts/canvas-shot.mjs` ficam: o AGENTS.md já os trata como histórico e o dono pode querer abrir uma tela antiga. Só a comparação automática sai.
- D4: "toda peça base na vitrine" é conferido por nome de export, não por variante: variante nova de peça já presente cabe ao revisor, o teste só pega o componente que esqueceu de entrar.
- D5 (suposição): o teste olha `className` literal ou `{`...`}` direto no JSX do componente base. Uso por `cn()` ou variável escapa. Se estiver errada e houver muito uso assim, a dívida técnica da T3 cobre.
- D6: as chaves `...Canvas` de cenário de `casos.ts` (por exemplo `planosCanvas`) são dados que o MSW lê; renomeá-las tocaria dezenas de arquivos sem mudar comportamento, então ficam.
- D7: `ComingSoon` ainda existe e é usado em `portal-requests/PortalRequestsPage.tsx`, embora a decisão 36 o retire. Não é deste item; entra na dispensa da vitrine até sair.
- D8: as autonomias do AGENTS.md 3 e 4 saem juntas porque só existem por causa do canvas; é mudança de regra do agente pedida pelo dono na issue (autor `ODevDosAnjos`, conferido).

Telas que este item pode mudar: nenhuma. Nenhuma referência visual é regerada; se o visual reprovar alguma tela, é defeito do item.

## Construção

- T1 — arquivos: `frontend/src/dev/Vitrine.tsx` (BlockedNotice, Skeleton, PersonAvatar, subtítulo), `frontend/src/dev/Vitrine.test.tsx` (teste de cobertura por export) — prova: `npm test -- src/dev/Vitrine.test.tsx` → 3 passaram (axe claro e escuro e cobertura)
- T2 — arquivos: `frontend/src/test/baseComponentClasses.test.ts`, `frontend/src/test/baseComponentClasses.excecoes.ts` (47 entradas) — prova: `npm test -- src/test/baseComponentClasses.test.ts` → 3 passaram (padrão, lista exata, motivo e issue)
- T3 — issue técnica #817 no marco "Manutenção · Dívida técnica" (busca prévia sem issue do mesmo assunto); todas as entradas apontam `817` — prova: `gh issue create` → #817 e o teste da T2 verde
- T4 — arquivos: `frontend/package.json`, `frontend/visual/casos.ts` (campos de canvas, `limiteCanvas` e `semCaso` fora), `frontend/visual/casos.test.ts`, `frontend/README.md`, `.github/workflows/ci.yml`, `.gitignore`; removidos `frontend/scripts/visual-canvas.mjs`, `frontend/visual/comparar.mjs`, `comparar.test.ts` — prova: `npx vitest run visual` → 176 passaram; `npm run typecheck` e `npm run lint` limpos; `playwright test -c playwright.visual.config.ts --list -g entrar` → 4 casos; o `grep` do CA5 não acha nada
- T5 — arquivo: `AGENTS.md` (autonomias 3 e 4 fora e 5 a 8 renumeradas 3 a 6; regra "Padrão do sistema e decisões do dono" no lugar da do canvas; tempo da comparação fora; comando `visual:canvas` fora; R7 dito) — prova: `grep -n -i "visual:canvas|limiteCanvas|.capturas|Comparação com o canvas" AGENTS.md` → nada
- T6 — arquivos: `docs/design/README.md`, `frontend/src/components/design-readme.test.ts`, `docs/auditoria/decisoes-canvas.md` (nota na decisão 39) — prova: `npm test -- src/components/design-readme.test.ts` → 2 passaram
- T7 — `infra/scripts/changed-areas.test.sh` não cita o canvas; `ci.yml` sem o passo e o artefato, jobs exigidos intactos — prova: `bash infra/scripts/changed-areas.test.sh` → ok. `actionlint` não rodou (sem imagem local; vale o CI do PR).

Testes do item: `npm test -- src/dev src/test src/components/design-readme.test.ts visual` → 8 arquivos, 212 testes passaram; `npm run lint` e `npm run typecheck` limpos.
Desvios: as 47 entradas da lista são por arquivo e componente (o rascunho do plano contava 61 usos em 41 arquivos); o scanner lê só o `className` do próprio componente, fora de chaves, para não atribuir ao `Modal` o `className` de um `Button` passado em `footer`. As autonomias renumeradas continuam citadas pelo número antigo nos arquivos de item antigos (histórico, não alterados).
Referências visuais: nenhuma regerada (nenhuma tela mudou).
Não é do item: pasta `.capturas/` (capturas de itens antigos) aparece como não rastreada porque saiu do `.gitignore` por pedido do item; não foi tocada nem entra no commit do item.

### Correção da entrega

- CI do PR #818 falhou em `e2e` e `visual (1/2)`.
- Visual: os 8 casos `vitrine` e `vitrine-avisos` reprovaram porque a vitrine ganhou `BlockedNotice`, `Skeleton`, `PersonAvatar` e subtítulo (mudança pedida pelo item, T1; "Telas que este item pode mudar: nenhuma" estava errado, a vitrine é tela do item). Causa: `especificação`. Referências regeradas só desses 8 casos (`npm run test:visual:docker -- --update-snapshots -g "vitrine"`); conferência sem `--update-snapshots` → 9 passaram. Referências visuais: `frontend/visual/referencias/vitrine-{1440,390}-{claro,escuro}.png` e `vitrine-avisos-{1440,390}-{claro,escuro}.png`.
- E2E `estado-no-endereco.spec.ts:108` (Professores, "fechar o painel não refaz a listagem", recebido 1): o item não toca em professores nem em listagens (só `dev/Vitrine`, testes e docs); a `dev` está verde; local `npm run e2e -- e2e/estado-no-endereco.spec.ts` → 4 passaram. Causa: `teste instável` (falhou no CI e no retry, passa local). Nenhum código alterado; o CI do novo push vale como prova (se repetir, issue `técnica`).

## Verificação

### Rodada 1 — OK — 2026-12-01, estado 4b8ce363ef7b525c98220045c127f2f0bb9313aa

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `Vitrine.test.tsx` (axe claro e escuro e cobertura por export) verde em `vitest run src/dev` |
| CA2 | PASSOU | `grep` acha `frontend/src/dev/Vitrine.tsx` e `/dev/vitrine` em `docs/design/README.md` (linha 3); `design-readme.test.ts` verde |
| CA3 | PASSOU | `baseComponentClasses.test.ts` verde (casos de prova: reprova `mt-3`, aceita `min-h-11 w-full`) |
| CA4 | PASSOU | mesmo teste: lista exata, motivo e issue; issue #817 aberta no marco "Manutenção · Dívida técnica" |
| CA5 | PASSOU | `grep -rn "visual:canvas\|limiteCanvas\|visual-canvas\|comparar.mjs" frontend .github AGENTS.md docs/design/README.md` (sem node_modules) → nada; `playwright --list -g entrar` → 4 casos; `vitest run visual` verde |
| CA6 | PASSOU | `grep -n -i` do CA6 em `AGENTS.md` → nada |
| CA7 | PASSOU | AGENTS.md (linha 80) e README de design dizem "modelo de tela" e "vitrine"; `docs/design/canvas/` só como histórico |

Comandos (em `frontend/`): `npm run lint` limpo; `npm run typecheck` limpo; `npm run build` ok; `npm test` → 284 arquivos, 3222 testes passaram; `vitest run visual src/test/baseComponentClasses.test.ts src/dev src/components/design-readme.test.ts` → 4 arquivos, 184 passaram; `bash infra/scripts/changed-areas.test.sh` → ok.
Não rodou: e2e e visual das telas (o item não muda tela nem referência; suíte visual e `actionlint` do `ci.yml` ficam no CI do PR).
Instáveis: nenhum.
Achados:
- sugestão, código, `.capturas/` — pasta de itens antigos sai do `.gitignore` por pedido do item, mas não aparece no `git status` (ignorada por outra regra local); conferir antes do commit que não entra.

### Rodada 2 — OK — 2026-12-01, estado 0faefc5fdc8ad3fbd05bae769408e66eb379265d

Mudança desde a rodada 1 (estado 4b8ce363): só as 8 referências `vitrine-*` e `vitrine-avisos-*` regeradas e este arquivo; nenhum código tocado. CA1 a CA7: mantidos da rodada 1 (código inalterado).

| Achado da correção | Status | Evidência |
|---|---|---|
| Visual `vitrine` e `vitrine-avisos` (8 casos) | PASSOU | `npm run test:visual:docker -- -g "vitrine" --workers=2`, sem `--update-snapshots` → 9 passaram (8 casos mais `css /dev/vitrine depois /alunos`) |
| e2e `estado-no-endereco.spec.ts:108` | PASSOU (local) | `npm run e2e -- e2e/estado-no-endereco.spec.ts` → 4 passaram; item não toca professores; o CI do novo push vale como prova |

Comandos (em `frontend/`): `npm run lint` e `npm run typecheck` limpos; `vitest run src/dev src/test/baseComponentClasses.test.ts src/components/design-readme.test.ts visual` → 4 arquivos, 184 passaram.
Não rodou: suíte visual inteira e e2e inteiro (só do CI do PR).
Instáveis: `estado-no-endereco.spec.ts:108` falhou no CI e no retry, passa local (já registrado na correção da entrega como `teste instável`); se repetir no CI do novo push, issue `técnica`.
Achados: nenhum.

## Entrega

- O que muda: a vitrine (`/dev/vitrine`) passa a mostrar todas as peças base (`BlockedNotice`, `Skeleton` e `PersonAvatar` entraram), com teste que reprova peça nova sem entrada; `baseComponentClasses.test.ts` reprova cor ou espaçamento passado a componente base fora da pasta dele, com a lista de exceções (47 entradas, todas apontando a #817); o `visual:canvas`, o `comparar.mjs`, os campos `canvas`/`limiteCanvas`/`semCaso` e as capturas saem do repositório, do CI e do `AGENTS.md`; o `docs/design/README.md` passa a tratar o canvas como histórico e a vitrine como padrão; regra R7 no `AGENTS.md`.
- Como foi verificado: rodada 2 `OK` (estado 0faefc5f), CA1 a CA7 passaram; `npm run lint`, `npm run typecheck`, `npm run build` e `npm test` na verificação; `bash infra/scripts/changed-areas.test.sh` ok. Referências `vitrine-*` e `vitrine-avisos-*` (8 PNGs) regeradas na rodada 2 (o CI do primeiro push as reprovou por causa das peças novas da vitrine); nenhuma tela mudou.
- CI do primeiro push (run 46581412984): `visual (1/2)` e `e2e` falharam; o visual é o que a rodada 2 corrige; o e2e `estado-no-endereco.spec.ts:108` é o `teste instável` já registrado acima.
- Decisões que quem lê precisa saber: D1 (teste cobre cor e espaçamento, não tamanho e posição), D2 (os 61 usos atuais viram exceções com a #817, em vez de conversão neste item), D8 (autonomias 3 e 4 do `AGENTS.md` saíram e as seguintes foram renumeradas).
- Limitações: o `actionlint` do `ci.yml` não rodou localmente (sem imagem); vale o CI do PR. O teste de classes não vê `className` montado por `cn()` ou variável (D5).
- Base `dev` em 92715dac, sem avanço desde o início: regressão local não rodou aqui (a da verificação vale).
