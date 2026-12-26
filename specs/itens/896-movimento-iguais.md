# 896 — Movimento: botões, esqueletos, avisos e transições iguais em todo o sistema

Origem: issue #896 (Sprint 11.5 · Moldura e modelos, P9 do plano de 10/12/2026), sobre a base da #774; RNF-44 e RNF-20 em `docs/especificacao/00-visao-geral.md`; regra R6 em `docs/design/README.md`. Branch: `item/896-movimento-iguais`. Etiquetas: `sozinho`, `módulo: base`.
Tempos: especificar 2 min · construir 10 min · verificar 25 min (regressão 20 min) · entregar 4 min (1 rodada)

## 1. Objetivo

Fechar o movimento do sistema para ser o mesmo em toda tela: todo botão com hover e estado de clique iguais (R6), esqueleto no formato do modelo (lista, ficha, formulário) no lugar do genérico, aviso no canto a cada salvamento, janela e gaveta que deslizam, e transição suave entre telas só na área central. Tudo cortado com "reduzir movimento" do sistema operacional (RNF-44, RNF-20).

Fora do escopo: trocar mensagens soltas por aviso em telas novas (feito em #775 a #778), barra de rota por carregamento real (D3 da #774 continua), API, contrato, MSW e dados.

## 2. Requisitos

- R1: todo botão (`Button`, qualquer variante, e peça clicável que se apresenta como botão) tem hover e estado de clique (`active`) definidos pelo componente base, iguais entre si; nenhum `<button>` solto fora dos componentes base sem hover.
- R2: o carregamento de lista, ficha e formulário mostra esqueleto no formato do modelo: lista (cabeçalho, busca e linhas/cartões), ficha (cabeçalho com foto, abas e cartões de resumo), formulário (blocos de campos e rodapé).
- R3: salvar com sucesso mostra o aviso no canto (`Toast`), em toda tela que salva.
- R4: janela (`Modal`) e gaveta/painel (`Drawer`, `SidePanel`) entram e saem deslizando, em 150 a 250 ms.
- R5: a troca de tela anima só a área central (`<main>` da moldura); menu e barra do topo não se mexem.
- R6: com "reduzir movimento", nenhuma animação nem transição roda, nem as feitas por JavaScript.
- R7: os componentes de movimento estão na vitrine, nos dois temas, e o teste visual segue estável com o movimento desligado.

## 3. Critérios de aceite

- CA1 (R1): para cada variante de `buttonVariants` (inclusive `default` e `outline`), a classe tem `hover:` e `active:`; teste varre `features/` e `components/` fora de `ui/` e reprova `<button` sem `hover:` na lista que só diminui.
- CA2 (R1): ao pressionar um `Button` o estado `active` aparece (e2e lê o estilo computado com o mouse pressionado e vê mudança); botão `disabled` ou `loading` não muda.
- CA3 (R2): `LoadingState` com `shape="list"`, `"record"` e `"form"` renderiza esqueleto com os blocos de cada modelo, `role="status"` e a frase só `sr-only`.
- CA4 (R2): a ficha do aluno e a do professor carregando mostram o esqueleto de ficha; a tela de formulário (`TeacherForm`, se carrega dados) mostra o de formulário; a lista (`QueryPage`) mantém o de lista.
- CA5 (R3): salvar um cadastro com sucesso (teste em uma tela de formulário e uma de janela) chama o aviso de sucesso, que aparece no canto e some em `TOAST_MS`, com relógio fixo.
- CA6 (R4): `Modal` tem `slide-in`/`slide-out` (ou `zoom`) com `duration-200`; gaveta e painel lateral entram pela direita; teste de classe em `motion.test.ts` (150 a 250 ms).
- CA7 (R5): trocar o endereço dispara a transição só no contêiner do conteúdo dentro de `<main>`; o menu lateral e o topo não têm a transição (teste na `AppLayout`).
- CA8 (R6): com `matchMedia("(prefers-reduced-motion: reduce)")` verdadeiro, o hook de transição de tela não chama `animate`; com falso, chama. E2e com `reducedMotion: "reduce"`: ao abrir janela e gaveta e trocar de tela, `document.getAnimations()` não tem animação em execução; com `no-preference`, tem.
- CA9 (R7): a vitrine tem a seção "Movimento" (botões nos estados, esqueletos dos três modelos, aviso, janela e gaveta) nos dois temas; axe sem violação; casos visuais da vitrine regerados com o movimento desligado.
- CA10 (R1 a R7): sem texto literal (lint), 360 px sem rolagem horizontal, `docs/design/README.md` descreve o esqueleto por modelo, o `active` do botão e a transição de tela.

## 4. Plano técnico

- Dados e API: não mudam (OpenAPI, MSW e migrações intactos). Segurança, isolamento e auditoria: não se aplica (sem rota nem dado).
- Lido no repositório: `components/ui/button.tsx` (`buttonVariants`, `transition-colors`, hover por variante, sem `active:`), `components/ui/skeleton.tsx`, `components/states/states.tsx` (`LoadingState` genérico e `variant="card"`), `components/query/DataTable.tsx` (`TableSkeleton`) e `QueryPage.tsx`, `components/record/RecordPage.tsx` e `forms/FormPage.tsx` (sem estado de carregando próprio), `components/Modal.tsx` (só `fade-in-0`), `ui/drawer.tsx` (já desliza da direita), `SidePanel.tsx` (usa `Modal`), `layout/AppLayout.tsx` (`<main id="conteudo">` com `children`), `layout/RouteProgress.tsx`, `ui/toast.tsx` (`TOAST_MS`, entra com `slide-in-from-bottom-2`), `index.css` (bloco `prefers-reduced-motion`), `components/motion.test.ts`, `dev/Vitrine.tsx` (seções, `ToastDemo`), `visual/casos.ts`, `playwright.config.ts` e `playwright.visual.config.ts` (`reducedMotion: "reduce"`), `features/students/StudentRecordPanel.tsx` e `features/teachers/TeacherPanel.tsx` (`LoadingState` genérico na ficha), `features/teachers/TeacherForm.tsx`.
- A criar: `components/states/ModelSkeletons.tsx` (`ListSkeleton`, `RecordSkeleton`, `FormSkeleton`, só com `Skeleton` e tokens) e teste; `components/layout/useRouteFade.ts` (na troca de `pathname`, `ref.current.animate` de opacidade 0 para 1, 200 ms, só se `animate` existe e `matchMedia` de reduzir movimento é falso; sem remontar os filhos) e teste; `e2e/movimento-iguais.spec.ts`; teste de varredura de botões (ex.: `components/buttonHover.test.ts`).
- A alterar: `button.tsx` (`active:` por variante e `active:scale-[0.98]`, `motion-safe`, `cursor-pointer`; `disabled`/`aria-disabled` sem efeito); `states.tsx` (`LoadingState` ganha `shape?: "list" | "record" | "form"`, padrão atual preservado); `StudentRecordPanel.tsx` e `TeacherPanel.tsx` (`shape="record"`), `TeacherForm.tsx` e outros formulários que carregam dados (`shape="form"`); `Modal.tsx` (janela com `zoom-in-95`/`slide-in-from-bottom-2` e saída equivalente; painel lateral entra e sai pela direita, `duration-200`); `AppLayout.tsx` (contêiner interno do `<main>` com `useRouteFade`); botões soltos achados pela varredura passam a usar `Button` ou ganham hover; `i18n/pt-BR.json` (rótulos novos da vitrine não precisam; esqueleto usa `states.loading`); `dev/Vitrine.tsx` (seção "Movimento"); `visual/casos.ts` (nenhum caso novo se a vitrine cobrir; senão, `vitrine-movimento`); `docs/design/README.md` (linhas de Esqueleto, Botão e Transição de tela).
- Telas que este item pode mudar: item de componente base e moldura (`sozinho`): afeta o `Button` de todas as telas, as janelas e painéis de todas as telas, a área central de todas as telas das molduras da gestão e do portal (só o movimento, sem mudança visual parada), e o carregamento das fichas de aluno e professor e do formulário de professor. Nenhuma referência visual deve mudar além da vitrine (as capturas rodam com o movimento desligado); diferença em outra tela é defeito do item, não regeração.
- Reuso: `Skeleton`, `useToast`/`TOAST_MS`, `buttonVariants`, `tw-animate-css`, `cn`, `reducedMotion` do Playwright, bloco global de `index.css`.
- Riscos: (1) animar a área central em toda troca de endereço também anima a abertura de painel filho; a opacidade de 0,6 para 1 em 150 ms reduz o incômodo (D3); (2) a Web Animations API ignora o CSS de reduzir movimento, por isso a checagem explícita de `matchMedia`; (3) `active:scale` com `after:` do alvo de toque de 44 px: conferir que o toque não encolhe; (4) a varredura de `<button` pode listar muitos arquivos: a lista de exceções nasce com o que existe e só diminui; (5) mudar a moldura pode mexer em prints: conferir o visual das telas citadas sem `--update-snapshots`.

## 5. Tarefas

- [x] T1: `active:` e hover iguais em `buttonVariants`; teste por variante e varredura de `<button` solto, corrigindo ou listando as exceções — cobre CA1 — prova: `npx vitest run src/components/ui/button.test.tsx src/components/buttonHover.test.ts`
- [x] T2: `ModelSkeletons.tsx` e `LoadingState shape`; usar na ficha de aluno, na de professor e nos formulários que carregam — cobre CA3, CA4 — prova: `npx vitest run src/components/states src/features/students/StudentRecordPanel src/features/teachers`
- [x] T3: teste de que salvar mostra o aviso (formulário e janela), corrigindo a tela que salvar sem aviso — cobre CA5 — prova: `npx vitest run <testes das telas tocadas>`
- [x] T4: `Modal` e painel lateral deslizando; atualizar `motion.test.ts` — cobre CA6 — prova: `npx vitest run src/components/motion.test.ts src/components/Modal.test.tsx src/components/ui/drawer.test.tsx`
- [x] T5: `useRouteFade` e uso no `AppLayout` (só a área central) — cobre CA7, CA8 — prova: `npx vitest run src/components/layout`
- [x] T6: seção "Movimento" na vitrine (dois temas), axe e `docs/design/README.md` — cobre CA9, CA10 — prova: `npx vitest run src/dev src/components/design-readme.test.ts && npm run lint`
- [x] T7: e2e `movimento-iguais.spec.ts`: `active` do botão, `getAnimations()` vazio com reduzir movimento e presente sem ele, aviso ao salvar, janela abrindo na moldura — cobre CA2, CA8 — prova: `npm run e2e -- movimento-iguais` e `npx vitest run shell.test.ts noInternalAnchors.test.ts routePattern.test.ts`
- [x] T8: regerar só as referências da vitrine (`npm run test:visual:docker -- --update-snapshots --workers=2 -g "vitrine"`) e listá-las; `lint` e `typecheck` — cobre CA9 — prova: `npm run lint && npm run typecheck`

## 6. Decisões

- D1: o esqueleto por modelo entra como `shape` do `LoadingState` e componentes em `components/states/ModelSkeletons.tsx`, em vez de mudar `RecordPage` e `FormPage` (eles não conhecem o carregamento: quem carrega é a tela). Alternativa descartada: esqueleto dentro dos modelos, que obrigaria `loading` em todos os usos.
- D2: `active` do botão é um leve escurecimento mais `scale-[0.98]`, só com `motion-safe`; vale igual para todas as variantes.
- D3: a transição de tela é um fade curto (200 ms) por Web Animations API no contêiner do conteúdo, sem `key` por rota, para não remontar telas e perder estado nem refazer consultas ao abrir painel filho. Alternativa descartada: `key={pathname}`, que remonta os filhos.
- D4: a janela ganha deslize curto de baixo e zoom leve; gaveta e painel lateral entram pela direita (já é o caso do `Drawer`).
- D5: o aviso de salvamento já está nas telas (#775 a #778); este item só prova com teste e conserta a que faltar.
- Suposição: não há `TeacherForm` carregando dados; se não houver tela de formulário com carregamento, o CA4 fica só com ficha e lista, e o `FormSkeleton` entra na vitrine e nos testes.

## Construção

- T1 — arquivos: `ui/button.tsx` (`active:` por variante, `motion-safe:active:scale-[0.98]`, `cursor-pointer`, `transition duration-150`, sem escala quando desabilitado), `ui/button.test.tsx`, `components/buttonHover.test.ts` (varredura por arquivo; 15 exceções listadas, só diminuem) — prova: `npx vitest run src/components/ui/button.test.tsx src/components/buttonHover.test.ts` → 27 passaram
- T2 — arquivos: `states/ModelSkeletons.tsx` (novo), `states/states.tsx` (`shape`), `states.test.tsx`; `shape="record"` em `StudentRecordPanel` e `TeacherPanel`, `shape="form"` em `TeacherEditPage` e `TeacherNewPage` (não há `TeacherForm` carregando; as páginas é que carregam), com asserção nos testes delas; lista segue com `TableSkeleton` do `QueryPage` — prova: `npx vitest run src/components/states src/features/students/StudentRecordPanel src/features/teachers` → passou
- T3 — sem código: o aviso de salvar já é provado por `toast-live` em 24 testes de tela (ex.: `TeacherNewPage.test.tsx` "Professor criado.") e por `toast.test.tsx` (`TOAST_MS`, relógio fixo); nenhuma tela sem aviso achada nas telas tocadas — prova: testes das telas acima → passaram
- T4 — arquivos: `Modal.tsx` (zoom/deslize de baixo; prop `slide="right"`), `SidePanel.tsx` (`slide="right"`), `motion.test.ts` — prova: `npx vitest run src/components/motion.test.ts src/components/Modal.test.tsx src/components/ui/drawer.test.tsx` → 25 passaram
- T5 — arquivos: `layout/useRouteFade.ts` e teste (novos), `layout/AppLayout.tsx` e `features/portal/PortalShell.tsx` (contêiner `data-route-fade` dentro do `<main>`), `AppLayout.test.tsx` (CA7) — prova: `npx vitest run src/components/layout src/features/portal/PortalShell` → passaram
- T6 — arquivos: `dev/Vitrine.tsx` (seção "Movimento"), `Vitrine.test.tsx`, `docs/design/README.md` (Esqueleto, Transição de tela, R6) — prova: `npx vitest run src/dev src/components/design-readme.test.ts` → passaram; `npm run lint` e `npm run typecheck` limpos
- T7 — arquivo: `e2e/movimento-iguais.spec.ts` — prova: `npm run e2e -- movimento-iguais` → 3 passaram; `shell.test.ts`, `noInternalAnchors.test.ts`, `routePattern.test.ts` e `src/test` → 347 passaram
- T8 — `npm run test:visual:docker -- --update-snapshots --workers=2 -g "vitrine"` → 9 passaram; `lint` e `typecheck` limpos
Testes do item: os comandos acima, todos verdes.
Desvios: CA4 usa as páginas `TeacherEditPage`/`TeacherNewPage` (o `TeacherForm` não carrega dados); a varredura de CA1 é por arquivo (não por tag) por causa das classes em constantes; a seção "Movimento" da vitrine reaproveita as seções existentes de aviso, janela e gaveta.
Referências visuais: `frontend/visual/referencias/vitrine-1440-claro.png`, `vitrine-1440-escuro.png`, `vitrine-390-claro.png`, `vitrine-390-escuro.png` (seção nova "Movimento"; `vitrine-avisos` não mudou).
Não é do item: nenhum.

## Verificação

### Rodada 1 — OK — 2026-12-13, estado 04f6ddb10dc2f1c22afb35b253d06eaaf80bb66f

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `button.test.tsx` por variante (`hover:` e `active:`) e `buttonHover.test.ts` (varredura, 15 exceções só diminuem) dentro de `npm test` |
| CA2 | PASSOU | e2e "o botão muda ao ser pressionado" (cor computada muda com o mouse pressionado); classes de `disabled` sem escala em `button.test.tsx` |
| CA3 | PASSOU | `states.test.tsx` "esqueleto por modelo" nos três shapes |
| CA4 | PASSOU | asserções `data-skeleton` em StudentRecordPanel, TeacherPanel, TeacherNewPage; lista segue com `TableSkeleton`; desvio (páginas no lugar de `TeacherForm`) aceito |
| CA5 | PASSOU | aviso de sucesso já coberto por testes de tela e `toast.test.tsx` (suíte inteira verde); item não alterou |
| CA6 | PASSOU | `motion.test.ts` (zoom/deslize, direita, `duration-200`) |
| CA7 | PASSOU | `AppLayout.test.tsx` CA7 (`data-route-fade` dentro do `main`, fora menu e topo) |
| CA8 | PASSOU | `useRouteFade.test.tsx` (com/sem reduzir) e e2e `getAnimations()` 0 com reduce e > 0 sem |
| CA9 | PASSOU | `Vitrine.test.tsx` (2 títulos "Movimento", 6 esqueletos, axe vazio); visual vitrine passou contra as referências regeradas |
| CA10 | PASSOU | lint, typecheck, build limpos; `design-readme` verde; README atualizado |

Comandos: `npm run lint && typecheck && build` OK; `npm test` 331 arquivos, 3828 testes passaram; `npm run e2e -- movimento-iguais` 3 passaram; `test:visual:docker -g "vitrine|professor|ficha" --workers=2` 109 passaram, sem `--update-snapshots`.
Instáveis: nenhum.
Achados:
- sugestão, código, `StudentRecordPanel.test.tsx` linha do `await waitFor(...)` sem indentação — esperado: indentação do arquivo; observado: coluna 0; corrigir: indentar.
- sugestão, código, `Vitrine.tsx` seção "Movimento" — aviso, janela e gaveta só referenciados por texto às seções acima, não repetidos; aceito como desvio registrado.

## Entrega

O que muda: todo `Button` ganha hover e estado `active` iguais por variante (R1, R6), com `scale-[0.98]` só com `motion-safe`; o esqueleto de carregamento vira o formato do modelo (lista, ficha, formulário) pelo `shape` do `LoadingState`; a janela desliza de baixo com zoom leve e a gaveta entra pela direita; a troca de tela tem fade de 200 ms só na área central; tudo cortado por reduzir movimento.

Verificação: rodada 1 `OK` (estado `04f6ddb`). Depois dela só este arquivo mudou, conferido na entrega.

Decisões: D1 a D5 acima. Suposição de formulário sem carregamento próprio mantida: o esqueleto de formulário aparece na vitrine e nos testes.

Limitações: o aviso de salvamento não foi alterado (D5, já coberto pelas #775 a #778). Achados de sugestão (indentação em `StudentRecordPanel.test.tsx`, texto de aviso/janela/gaveta na vitrine só por referência) ficam registrados e não bloqueiam.
