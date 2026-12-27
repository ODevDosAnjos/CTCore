# 786 — Moldura: barra de cima, menu do avatar, portal só com Avisos e sem rodapé

Origem: issue #786 (Sprint 10.5, autor `ODevDosAnjos`), RF-ACE-10 (`docs/especificacao/02-contas-e-acesso.md`), RF-POR-01 (`14`), RNF-57 e decisão 40 de `docs/auditoria/decisoes-canvas.md`. Branch: `item/786-moldura-barra-menu-avatar`.
Tempos: especificar 2 min · construir 348 min (2 rodadas; visual local ≈ 50 min) · verificar 34 min (regressão 32) (2 rodadas) · entregar 6 min

## 1. Objetivo

Regra única: nenhuma função aparece em dois lugares da mesma moldura. O **menu do avatar** passa a ser o mesmo na gestão e no portal (Minha conta, Trocar academia ou área, Tema, Ajuda e Novidades só quando existirem, Sair). Na gestão, a barra de cima fica com trilha, unidade, sino e avatar (a busca só entra com a #125) e o rodapé do menu lateral fica só com o botão de recolher. No portal, sai o sino do topo (fica a aba Avisos com o contador) e sai o rodapé. No celular, o menu em tela cheia da gestão traz o mesmo conteúdo do menu do avatar.

Fora do escopo: a busca (#125), Ajuda e Novidades (#126, #175, #797), a retirada de "Em breve" de outras telas, incluindo a aba desabilitada de `MobileTabs` (#787), e o Professor no portal (#789). Back-end, contrato e MSW não mudam.

## 2. Requisitos

- R1 (RF-ACE-10): `UserMenu` é o único menu do avatar, usado nas duas molduras, com Minha conta, Trocar academia ou área (só com mais de um vínculo), Tema (claro/escuro) e Sair; Ajuda e Novidades não aparecem (não existem, RNF-57).
- R2: gestão, desktop: a barra de cima tem trilha, unidade, sino e avatar; saem o botão de tema, o botão de ajuda e a busca desabilitada ("Em breve"); o "Trocar organização ou área" sai da barra e vai para o menu do avatar.
- R3: o rodapé do menu lateral (desktop recolhido e expandido) tem só o botão de recolher/expandir; saem Ajuda, Novidades e "feito com ctcore".
- R4: gestão, celular: a barra de cima perde a lupa desabilitada; o menu em tela cheia traz Minha conta, Trocar academia ou área (só com mais de um vínculo), Tema e Sair, sem Ajuda e Novidades, e sem repetir o que já está na barra.
- R5 (RF-POR-01): portal: sai o sino do topo; o contador de não lidos fica só na aba Avisos (barra e abas de baixo).
- R6: portal: Tema, Trocar academia ou área e Sair vão para o menu do avatar (`UserMenu`), que substitui `PortalAccount` e os botões soltos da barra; Minha conta continua nele.
- R7: portal: sai o rodapé (`PortalFooter`, chaves `portalShell.footer.*`); endereço e WhatsApp continuam no cartão "Fale com a academia" de Minhas informações.
- R8: o texto "feito com ctcore" sai da gestão (`layout.madeWith`) e do rodapé do portal; o da carteirinha (RF-POR-03) fica.
- R9: teste de que nenhuma função da moldura aparece duas vezes (gestão e portal, desktop e celular).
- R10 (AGENTS.md, "Mudou a moldura"): as referências visuais afetadas pela moldura são regeradas e listadas no PR.
- R11: textos novos no pt-BR; a moldura segue com 360 px, foco por teclado (Enter, setas, Esc) e axe nos dois temas; segue o padrão de rotas e telas (RNF-56).

## 3. Critérios de aceite

- CA1 (R1, R6): dado o avatar da gestão ou do portal, quando abre, então o menu mostra Minha conta, Tema e Sair, mais "Trocar academia ou área" só se a conta tem 2 ou mais vínculos, e não mostra Ajuda nem Novidades; "Tema" alterna o tema e o rótulo reflete o estado; "Trocar academia ou área" abre a escolha e, ao trocar, leva ao Início.
- CA2 (R2): dado um perfil da gestão a 1440 px, quando a barra abre, então tem trilha, unidade, sino e avatar, e não tem botão de tema, de ajuda, de busca nem "Trocar organização ou área" fora do menu do avatar.
- CA3 (R3): dado o menu lateral expandido e recolhido, quando renderiza, então o rodapé tem só o botão Recolher/Expandir e nenhum texto "feito com ctcore", Ajuda, Novidades ou Tema.
- CA4 (R4): dado a gestão a 390 px, quando abre o menu em tela cheia, então há Minha conta, Tema, Sair (e Trocar academia ou área com 2 vínculos), nada desabilitado, e a barra de cima não tem lupa.
- CA5 (R5): dado o portal de aluno com avisos não lidos, quando a barra renderiza, então não há sino; a aba Avisos mostra o contador (e "99+" acima de 99); no portal reduzido a aba continua ausente (RN-POR-08).
- CA6 (R6): dado o portal a 1440 e 390 px, quando a barra renderiza, então Tema, Trocar academia ou área e Sair só existem dentro do menu do avatar; no celular, onde a barra não tinha tema, o menu do avatar também o oferece.
- CA7 (R7, R8): dado qualquer tela do portal, então não há `footer` da moldura nem "feito com ctcore" fora da carteirinha; "Fale com a academia" em Minhas informações segue com endereço e WhatsApp.
- CA8 (R9): dado cada moldura (gestão e portal) em desktop e celular, quando renderizada com perfil completo, então cada função (Tema, Sair, Minha conta, Trocar academia ou área, Notificações/Avisos, Recolher menu) aparece no máximo uma vez entre os controles visíveis; o teste falha se uma função voltar a ficar duplicada.
- CA9 (R10): dado `npm run test:visual:docker -- --update-snapshots`, então as referências de todas as telas com a moldura (menu lateral e portal) mudam só pelo que o item pede, e o menu do avatar aberto tem caso novo nas duas molduras.
- CA10 (R11): dada a moldura nos dois temas, então `a11y` passa, `shell.test.ts`, `noInternalAnchors.test.ts` e `routePattern.test.ts` ficam verdes e um e2e abre uma tela dentro de cada moldura e usa o menu do avatar.

## 4. Plano técnico

- Dados, API, contrato, MSW, segurança: não mudam (só front; as rotas de vínculo e logout já existem).
- Interface (arquivos vistos no repositório):
  - `components/layout/UserMenu.tsx`: ganha Tema (usa `useTheme`, como `ThemeRow` do `Sidebar`) e o item "Trocar academia ou área" (só com 2+ vínculos), em linha com o botão de avatar; `Sair` e `Minha conta` ficam. Aceita variação do botão para a barra escura do portal (`PortalShell` usa `bg-sidebar`); no portal mostra nome e perfil a partir de 768 px, como `PortalAccount`.
  - `features/auth/ChooseLinkTrigger.tsx`: separar a janela de escolha do botão (hoje o botão "Trocar organização ou área" abre o diálogo); o menu do avatar abre o mesmo diálogo (componente `ChooseLinkDialog`, extraído do mesmo arquivo; o botão solto sai das molduras). Mantém foco devolvido ao avatar ao fechar e `navigate("/")` ao trocar.
  - `components/layout/Topbar.tsx`: remove `ThemeToggle`, botão de ajuda, busca desabilitada (desktop e lupa do celular) e a prop `children`/`headerExtra` do "Trocar"; fica trilha, unidade, `bell` e `userMenu`; o avatar passa a aparecer também no celular só se o menu em tela cheia não o cobrir (decisão D2).
  - `components/layout/Sidebar.tsx`: rodapé só com o botão de recolher (`footer()` de Ajuda/Novidades, `madeWith` removidos); na variante `menu` (celular) mantém `ThemeRow`, Minha conta e Sair (é o conteúdo do menu do avatar) e passa a incluir "Trocar academia ou área" via `onSwitchLink`.
  - `components/layout/AppLayout.tsx` e `features/permissions/ManagementShell.tsx`: tiram `headerExtra`; passam o gatilho de troca ao `UserMenu` e ao menu do celular.
  - `features/portal/PortalShell.tsx`: remove sino, `ThemeToggle`, `LogoutButton`, `ChooseLinkTrigger` soltos e `PortalFooter`; usa `UserMenu`; `features/portal/PortalAccount.tsx` e `PortalFooter.tsx` (com os testes) são removidos; o `PortalTabs` mantém o contador na aba Avisos.
  - `i18n/pt-BR.json`: remove `layout.madeWith`, `portalShell.footer`, `portalShell.bell`, `layout.help`, `layout.news`, `layout.search*` e `layout.soon` se ficarem sem uso (`MobileTabs` ainda usa `layout.soon`: fica até a #787); troca `chooseLink.trigger` por "Trocar academia ou área"; adiciona os rótulos do tema no menu.
  - Fora de uso depois: `ThemeToggle` fica só em `PublicReceiptPage` e `AccountPage` (telas sem moldura), sem mudar.
  - `docs/design/README.md` e `dev/Vitrine.tsx`: o README já descreve a gestão; acrescentar a linha do portal e o menu do avatar aberto na vitrine nos dois temas (RNF-60).
  - Testes que mudam: `Topbar`/`AppLayout.test.tsx`, `Sidebar.test.tsx`, `UserMenu.test.tsx`, `PortalShell.test.tsx`, `portalPages.test.ts`, `mocks/portal-shell.msw.test.ts`, `i18n.test.ts`, e2e `portal-barra.spec.ts`, `moldura-fixa.spec.ts`, `sino-unidade.spec.ts`, `minha-conta.spec.ts`; a criar: `components/layout/moldura-sem-repeticao.test.tsx`.
  - Visual: `visual/casos.ts` ganha `moldura-menu-avatar` e `portal-menu-avatar` (passo: clicar no avatar); `moldura-celular-menu` e `portal-*` mudam pelo que o item pede.
- Reuso: `usePopover`, `Avatar`, `useTheme`, `ChooseLinkPage`, `useLogout`, `useAccountPhoto`, `BellButton`, `PortalTabs`.
- Riscos: muitas referências visuais mudam (o menu lateral aparece em toda tela da gestão e o portal perde o rodapé), é a exceção 2 do "Escopo das telas": conferir a imagem de diferença e listar no PR; menu aberto precisa de foco e Esc corretos (axe); o `ChooseLinkTrigger` hoje renderiza o diálogo por cima da moldura, a extração não pode perder o `navigate("/")`.

## 5. Tarefas

Item em uma etapa só (poucos arquivos de código; os de teste e as imagens do visual não contam).

- [x] T1: `UserMenu` com Tema e "Trocar academia ou área" (extrair `ChooseLinkDialog`), troca de texto em `chooseLink.trigger` — cobre CA1 — prova: em `frontend/`, `npx vitest run src/components/layout/UserMenu.test.tsx src/features/auth`
- [x] T2: gestão: `Topbar`, `Sidebar` (rodapé só com recolher; celular com Trocar), `AppLayout`, `ManagementShell` — cobre CA2, CA3, CA4 — prova: `npx vitest run src/components/layout src/features/permissions/ManagementShell.test.tsx`
- [x] T3: portal: `PortalShell` com `UserMenu`, sem sino nem rodapé; remover `PortalAccount` e `PortalFooter`; limpar chaves do pt-BR — cobre CA5, CA6, CA7 — prova: `npx vitest run src/features/portal src/mocks/portal-shell.msw.test.ts src/i18n`
- [x] T4: teste `moldura-sem-repeticao.test.tsx` (gestão e portal, desktop e celular) — cobre CA8 — prova: `npx vitest run src/components/layout/moldura-sem-repeticao.test.tsx`
- [x] T5: vitrine e `docs/design/README.md` (menu do avatar nos dois temas e portal sem rodapé) — cobre CA10 — prova: `npx vitest run src/components/design-readme.test.ts src/test/baseComponentClasses.test.ts src/test/a11y.test.tsx`
- [x] T6: e2e: ajustar `portal-barra`, `moldura-fixa`, `sino-unidade`, `minha-conta` e abrir o menu do avatar em cada moldura — cobre CA10 — prova: `npm run e2e -- e2e/portal-barra.spec.ts e2e/moldura-fixa.spec.ts`
- [x] T7: casos visuais `moldura-menu-avatar` e `portal-menu-avatar` e regeração local das referências afetadas (`npm run test:visual:docker -- --update-snapshots --workers=2`), com a lista caso a caso para o PR — cobre CA9 — prova: o mesmo comando sem `--update-snapshots` para `-g "moldura|portal"`

## 6. Decisões

- D1: o menu do avatar do portal é o próprio `UserMenu` da gestão, com variante de cor para a barra escura; motivo: RF-ACE-10 diz "o mesmo na gestão e no portal". Alternativa descartada: manter `PortalAccount` e acrescentar itens.
- D2: no celular da gestão, o avatar não ganha botão na barra; o conteúdo do menu do avatar fica dentro do menu em tela cheia (aba "Menu"), como o card pede. No celular do portal (sem menu em tela cheia) o avatar da barra abre o `UserMenu`. Alternativa descartada: avatar também na barra do celular da gestão (duplicaria Minha conta e Sair).
- D3 (muda o comportamento): o Professor com um vínculo só não vê "Trocar academia ou área"; a regra de 2+ vínculos é a de `ChooseLinkTrigger` hoje.
- D4: `layout.soon` continua porque `MobileTabs` ainda tem aba desabilitada; sai na #787.
- D5: "Ajuda" e "Novidades" não entram desabilitados (RNF-57); entram com as #126, #175 e #797.
- Suposição: o botão de tema do `AccountPage` e da recibo público não são "moldura" e ficam. Se o dono quiser tirá-los, é um ajuste de uma linha em cada.

## Construção

- T1 — arquivos: `components/layout/UserMenu.tsx` (Tema, "Trocar academia ou área" com `switchLink`, variante `bar`), `features/auth/ChooseLinkTrigger.tsx` (`ChooseLinkDialog`, `useHasManyLinks`; o botão fica só em Minha conta e no "sem acesso"), `i18n/pt-BR.json` (`chooseLink.trigger` = "Trocar academia ou área") — prova: `npx vitest run src/components/layout/UserMenu.test.tsx src/features/auth src/features/account` → passou
- T2 — arquivos: `Topbar.tsx`, `Sidebar.tsx` (rodapé só com Recolher; menu do celular com Trocar), `MobileMenu.tsx` (controlado, fecha ao trocar), `AppLayout.tsx`, `ManagementShell.tsx` e testes — prova: `npx vitest run src/components/layout src/features/permissions` → passou
- T3 — arquivos: `PortalShell.tsx` (UserMenu `bar`, sem sino, sem rodapé, `pb-20` no celular para as abas), removidos `PortalAccount` e `PortalFooter` (com testes), chaves `layout.help/news/search/searchKey/madeWith` e `portalShell.footer/bell` saíram do pt-BR — prova: `npx vitest run src/features/portal src/mocks src/i18n` → passou
- T4 — arquivo: `components/layout/moldura-sem-repeticao.test.tsx` (gestão: fechada, avatar aberto, menu do celular aberto; portal) — prova: `npx vitest run src/components/layout/moldura-sem-repeticao.test.tsx` → 2 passaram
- T5 — arquivos: `dev/Vitrine.tsx` (UserMenu normal e `bar`; o aberto é o caso visual), `docs/design/README.md`, `test/baseComponentClasses.excecoes.ts` (saiu a exceção do Topbar) — prova: `npx vitest run src/dev src/components/design-readme.test.ts src/test` → passou
- T6 — arquivos e2e: `portal-barra`, `moldura-fixa`, `minha-conta`, `smoke`, `escolha-organizacao`, `sair-da-conta`, `menu-lateral`, `portal-avisos`; `sino-unidade` não mudou — prova: `npx playwright test` dos 12 specs afetados → 8 + 59 passaram (primeira rodada teve 4 falhas de teste antigo, corrigidas)
- T7 — `visual/casos.ts` com `moldura-menu-avatar` (gestão, `seExistir`: no celular o avatar fica dentro do menu em tela cheia) e `portal-menu-avatar`; regeração: `npm run test:visual:docker -- --update-snapshots --workers=2` (728 casos) e conferência `-g "moldura|portal"` sem `--update-snapshots` → 152 passaram

Testes do item: `npm run lint` e `npm run typecheck` limpos; `npx vitest run src/components src/features/portal src/features/auth src/features/permissions src/features/account src/dev src/test src/mocks/portal-shell.msw.test.ts src/i18n visual/casos.test.ts` → 120 arquivos, 1399 testes; `npm test -- telasCanvas tokens` → 294 passaram.
Regressão: não rodou (é da verificação).
Contagem de arquivos contáveis (código, testes, i18n): ≈ 34 (só para medir).
Desvios: (1) `UserMenu` recebe `switchLink` (booleano da sessão) e ele mesmo abre a `ChooseLinkDialog`, em vez de receber um gatilho do shell: devolve o foco ao avatar sem estado no shell. (2) "Tema" no menu fica aberto ao alternar (item `menuitem`, rótulo "Usar tema escuro/claro"), para o rótulo refletir o estado. (3) Comentários e títulos de teste em `src/` escrevem "issue 786" (guarda de cor hexadecimal). (4) Em `docs/`, o texto "Trocar organização ou área" só mudou em `textos-maiusculas.md`; o canvas (histórico) ficou como estava.
Referências visuais: 387 arquivos em `frontend/visual/referencias/`. Novos: `moldura-menu-avatar` e `portal-menu-avatar` (1440 e 390, claro e escuro). Mudaram a 1440 (rodapé do menu lateral e barra de cima): todas as telas da gestão (`alunos`, `inicio`, `moldura-*`, `configuracoes-*`, `cobranca*`, `aula-*`, `turma*`, etc.), `vitrine` (peça nova, 1440 e 390). Mudaram nas duas larguras: todas as telas do portal (`portal-*`, sem rodapé, sem sino, menu do avatar), `conta-aluno*` e `moldura-celular-menu` (menu em tela cheia sem Ajuda e Novidades e com a ordem nova). A 390 as telas da gestão não regeraram: a lupa que saiu da barra do celular fica abaixo do limite de pixels do teste, então a referência antiga continua válida. Diferença conferida por imagem: `portal-menu-avatar-1440-escuro` e `moldura-menu-avatar-1440-claro`. Exceção 2 do "Escopo das telas" (mudança de moldura).
Não é do item: nenhuma.

## Verificação

### Rodada 1 — CORRIGIR_CODIGO — 2026-12-02, estado árvore da pasta de trabalho (sem commit)

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `UserMenu.test.tsx`, `ChooseLinkPage.test.tsx` e `npm test` (288 arquivos, 3284 testes) verdes; e2e `moldura-fixa` (troca de vínculo pelo menu) passou isolado |
| CA2 | PASSOU | `AppLayout.test.tsx`; visual `moldura-*` 1440 passou |
| CA3 | PASSOU | `Sidebar.test.tsx`; visual das molduras passou |
| CA4 | PASSOU | `AppLayout`/`Sidebar` testes; visual `moldura-celular-menu` passou |
| CA5 | PASSOU | `PortalShell.test.tsx`; e2e `portal-barra`/`portal-avisos` passaram |
| CA6 | PASSOU | `PortalShell.test.tsx`; visual `portal-*` passou |
| CA7 | PASSOU | `PortalShell.test.tsx`; visual `portal-*` passou |
| CA8 | PASSOU | `moldura-sem-repeticao.test.tsx` dentro do `npm test` |
| CA9 | PASSOU | `npm run test:visual:docker -- -g "moldura\|portal" --workers=2` sem `--update-snapshots`: 152 passaram, incluindo `moldura-menu-avatar` e `portal-menu-avatar` |
| CA10 | NÃO PASSOU | e2e `@critical` de `comprovantes` e `portal-pedidos` quebram (achado 1); `shell.test.ts`, `noInternalAnchors`, `routePattern` verdes e a11y verde no `npm test` |

Comandos: `npm run lint && typecheck && build` → ok; `npm test` → 3284 passaram; `npx playwright test` dos 11 specs afetados (portal-barra, moldura-fixa, minha-conta, smoke, escolha-organizacao, sair-da-conta, menu-lateral, portal-avisos, sino-unidade, comprovantes, portal-pedidos) → 49 passaram, 6 falharam; reexecução de `comprovantes` e `portal-pedidos` → 4 falharam de novo (determinístico); visual acima → 152 passaram.
Instáveis: `moldura-fixa.spec.ts:105` (troca de vínculo; `reads.n` ficou em 2) e `minha-conta.spec.ts:74` ("Foto salva." não apareceu) falharam na execução dos 11 specs em paralelo e passaram 2 de 2 isoladas. Possível carga; registrar para o maestro avaliar, não é achado do item.
Achados:
- obrigatório, código, `frontend/e2e/comprovantes.spec.ts` (`chooseLink`, linha ~46) e `frontend/e2e/portal-pedidos.spec.ts` (`chooseLink`, linha ~41) — esperado: o e2e troca de vínculo pelo menu do avatar, único lugar onde "Trocar academia ou área" existe agora; observado: o helper só trocou o texto do botão para "Trocar academia ou área" e procura um `button` que não existe mais na barra (agora é `menuitem` dentro do menu "Menu da conta"); evidência: 4 testes `@critical` (light e dark) estouram 60 s em `waitFor`/`click` nos dois specs, repetível; corrigir: nos dois helpers, abrir `getByRole("button", { name: /Menu da conta/ })` e clicar `getByRole("menuitem", { name: "Trocar academia ou área" })` (como em `moldura-fixa.spec.ts`). A 360 px a gestão não tem avatar na barra (D2): usar o menu em tela cheia, onde "Trocar academia ou área" é `button`.
- sugestão, código, `frontend/e2e/moldura-fixa.spec.ts:119` e `minha-conta.spec.ts:94` — instáveis sob carga (ver acima); se repetir no CI, abrir issue de instabilidade.

### Correção da rodada 1
- Achado 1 (e2e `chooseLink` de `comprovantes` e `portal-pedidos`) — arquivos: `frontend/e2e/comprovantes.spec.ts`, `frontend/e2e/portal-pedidos.spec.ts` — o helper agora abre o menu do avatar (`Menu da conta` → `menuitem` "Trocar academia ou área") e, na gestão a 360 px, que não tem avatar na barra, usa o menu em tela cheia (`Menu` → botão no diálogo) — prova: `npx playwright test e2e/comprovantes.spec.ts e2e/portal-pedidos.spec.ts --workers=2` → 4 passaram; `npm run lint` e `npm run typecheck` limpos. Causa da rodada: produto (teste antigo não acompanhou a mudança de lugar do botão).
- Sugestão (instáveis sob carga em `moldura-fixa` e `minha-conta`): não é obrigação; nada feito.

### Rodada 2 — OK — 2026-12-02, estado 6101a4a2c9b63de0012a77ffeee8041fd1796ac0 (árvore da pasta de trabalho, sem commit; hash anotado pelo maestro)

| Critério | Status | Evidência |
|---|---|---|
| CA1 a CA9 | PASSOU (mantido da rodada 1) | a correção só tocou `e2e/comprovantes.spec.ts` e `e2e/portal-pedidos.spec.ts`; `npm test` de novo: 3284 passaram |
| CA10 | PASSOU | achado 1 corrigido: os helpers `chooseLink` abrem o menu do avatar (`menuitem`) ou, a 360 px na gestão, o menu em tela cheia; 11 specs afetados: 55 passaram, 0 falharam (inclui `moldura-fixa` e `minha-conta`, sem as instáveis da rodada 1) |

Comandos: `npm run lint && typecheck && build` → ok; `npm test` → 3284 passaram; `npx playwright test` dos 11 specs afetados (`--workers=2`) → 55 passaram. Visual: não reexecutado (a correção não toca visual; rodada 1: 152 passaram).
Instáveis: nenhuma nesta rodada (as duas da rodada 1 passaram sob `--workers=2`).
Achados: nenhum obrigatório.

## Entrega

- Muda a barra de cima e o menu do avatar nas duas molduras. Gestão: o avatar abre um menu com Minha conta, Tema, "Trocar academia ou área" (só com 2 ou mais vínculos) e Sair; Ajuda e Novidades saem do menu. Menu lateral: o rodapé fica só com Recolher, e o menu do celular ganha "Trocar academia ou área". Portal: a barra tem só Avisos e o avatar (sem sino e sem rodapé); `PortalAccount` e `PortalFooter` foram removidos.
- Verificação: rodada 2 `OK` (estado `6101a4a2c9b63de0012a77ffeee8041fd1796ac0`). `npm test` com 3284 testes passando; 11 specs de e2e afetados com 55 passando; visual `-g "moldura|portal"` com 152 passando.
- Decisões que o leitor precisa saber: D2 (no celular da gestão o avatar não ganha botão na barra; o menu fica na aba Menu), D3 (Professor com um vínculo só não vê "Trocar academia ou área") e os desvios da construção.
- Limitações: Ajuda e Novidades não aparecem até as #126, #175 e #797 (RNF-57). A conferência do visual contra as referências commitadas foi feita só para `moldura|portal`; a suíte visual inteira e o `e2e` completo ficam para o CI.
- Instáveis observadas na rodada 1 (`moldura-fixa.spec.ts:105` e `minha-conta.spec.ts:74` sob carga) não voltaram na rodada 2.
