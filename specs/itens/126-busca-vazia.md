# 126 — RF-BUS-02 · Busca vazia: telas e ações rápidas

Origem: issue #126, `docs/especificacao/15-inicio-atencao-e-busca.md` (RF-BUS-02), canvas `BuscaVazia.dc.html` e `GMBusca.dc.html` (histórico), decisão 77 de `docs/auditoria/decisoes-canvas.md`. Branch: `item/126-busca-vazia`. Etiquetas: `back-end`, `front-end`, `módulo: base`.
Tempos: especificar 6 · construir 12 · verificar 17 (regressão 14; 1 rodada) · entregar 3 (estimado; início não anotado)

<!-- Fase 2: especificação. Escrita por `especificar`, que grava só as seções 1 a 6. -->

## 1. Objetivo

Com a janela de busca aberta e o campo vazio, mostrar as **telas mais usadas** e as **ações rápidas** que a pessoa pode abrir, na mesma janela e com a mesma apresentação da #125 (grupos, teclado, tela cheia no celular). Assim a janela serve de atalho antes de a pessoa digitar. Vale para Coordenador e Administrador, os únicos com a busca.

Fora do escopo: ordenar por uso real (não há registro de uso); "Registrar pagamento" e "Nova aula avulsa" como ação rápida (abrem janela que depende de uma cobrança ou de uma aula já escolhida, sem rota própria); buscas recentes; servidor (nenhuma rota nova).

## 2. Requisitos

- R1: com o campo vazio (sem texto, ou só espaços), a janela mostra os grupos "Telas mais usadas" e "Ações rápidas", no lugar da dica de texto. (D1, D2)
- R2: só aparecem telas e ações que o perfil acessa (`canAccess` com as permissões da sessão); grupo sem item não aparece.
- R3: "Telas mais usadas" traz, nesta ordem, Cobranças, Alunos, Agenda e Graduações; "Ações rápidas" traz Nova matrícula, Novo comunicado, Nova turma e Novo professor (as que têm tela hoje; RNF-57). (D1, D2)
- R4: o teclado é o mesmo da busca (setas movem, Enter abre, Esc fecha), e escolher um item navega ao endereço dele (`hrefOf`) e fecha a janela. Digitar passa à busca normal; apagar o texto volta aos atalhos.
- R5: a janela com o campo vazio tem os quatro estados do modelo: não há carregamento nem erro (tudo é local); sem item acessível mostra a dica de texto; funciona a partir de 360 px (tela cheia), passa no axe nos dois temas e tem todo texto em `pt-BR.json`.
- R6: com 1 caractere (abaixo do mínimo da busca) a janela continua mostrando os atalhos. (D3)

## 3. Critérios de aceite

- CA1 (R1, R3): dado Coordenador, quando abre a busca (Ctrl+K ou clique) sem digitar, então vê "Telas mais usadas" (Cobranças, Alunos, Agenda, Graduações) e "Ações rápidas" (Nova matrícula, Novo comunicado, Nova turma, Novo professor), nessa ordem.
- CA2 (R2): dado perfil sem `GRADUATION` (ou sem `COLLECTIONS`), quando abre a busca vazia, então a tela correspondente não aparece; dado perfil sem nenhuma das quatro telas e ações, então aparece só a dica de texto.
- CA3 (R4): dado a janela vazia, quando aperta seta para baixo e Enter, então abre o primeiro item e a janela fecha; Esc fecha e o foco volta ao campo da barra.
- CA4 (R4): dado a janela vazia, quando digita `silva`, então os atalhos somem e vêm os resultados; quando apaga o texto, então os atalhos voltam.
- CA5 (R6): dado `a` (1 caractere), então os atalhos continuam e não há pedido ao servidor.
- CA6 (R5): a janela vazia em 360 px é tela cheia, sem rolagem horizontal, e não tem violação do axe nos dois temas.
- CA7 (R3): clicar em "Nova matrícula" abre `/alunos/nova-matricula` dentro da moldura.

## 4. Plano técnico

- Dados e API: não mudam (sem rota, sem migração, sem OpenAPI; MSW não muda).
- Interface: em `GlobalSearch.tsx`, a lista de itens (`entries`) passa a incluir, com `trimmed` vazio, os grupos `popular` e `quick`; o corpo da janela (`body`) deixa de mostrar só a dica nesse caso e usa a mesma lista com `role="listbox"`, grupos e navegação por teclado. A dica ("Digite ao menos 2 letras…") continua quando não há item acessível e com 1 caractere vem junto dos atalhos (R6). Sem `useGlobalSearch` (a consulta já não dispara abaixo de 2 caracteres; conferir).
- Catálogo: em `searchScreens.ts`, duas funções novas `popularScreens(role, permissions, t)` e `quickActions(role, permissions, t)`, com listas fixas de ids (`POPULAR = ["collections","students","agenda","graduation"]`, `QUICK = ["enrollment","newAnnouncement","classNew","teacherNew"]`), filtradas por `canAccess` e com rótulo de `menu.items.<id>` (telas) e `search.actions.<id>.label` (ações). Reusa `hrefOf`/`routeById`.
- Textos: `frontend/src/i18n/pt-BR.json`, `search.groups.popular` ("Telas mais usadas") e `search.groups.quick` ("Ações rápidas"); a dica `search.hint` ganha a frase curta do rodapé do canvas se necessário (texto só em pt-BR.json).
- Segurança: só cliente; o servidor continua conferindo o perfil de cada rota aberta. Nada de dado pessoal.
- Arquivos a alterar (vistos): `frontend/src/features/search/GlobalSearch.tsx`, `frontend/src/features/search/searchScreens.ts`, `searchScreens.test.ts`, `GlobalSearch.test.tsx`, `frontend/src/i18n/pt-BR.json`, `frontend/e2e/busca-global.spec.ts`, `frontend/visual/casos.ts`, `docs/especificacao/15-inicio-atencao-e-busca.md` (RF-BUS-02 "entregue na issue 126"), `docs/auditoria/decisoes-canvas.md` (decisão 77: incluir o campo vazio e D1 a D3). A criar: referências visuais do caso novo em `frontend/visual/referencias`.
- Reuso: `Modal`, `Avatar` não (sem foto), `canAccess`, `routes`, `hrefOf`, a lista `Entry` e o teclado já feitos na #125.
- Riscos: (1) testes da #125 que esperam a dica de texto com o campo vazio (`GlobalSearch.test.tsx`, e2e) mudam; (2) o visual `busca-global` parte da janela vazia só para digitar: a referência dele não muda (as capturas são tiradas depois de digitar), mas conferir; (3) a janela aberta mostra itens antes de qualquer digitação: o foco continua no campo.

## 5. Tarefas

- [x] T1: `popularScreens` e `quickActions` em `searchScreens.ts`, com teste de ordem e de perfil sem permissão — cobre CA1, CA2 — prova: `cd frontend && npx vitest run src/features/search/searchScreens.test.ts`
- [x] T2: `GlobalSearch` mostra os grupos com campo vazio (e com 1 caractere), com teclado, navegação e a dica quando não há item; textos em `pt-BR.json`; testes com axe nos dois temas — cobre CA1 a CA6 — prova: `cd frontend && npx vitest run src/features/search src/components/layout`
- [x] T3: e2e: abre pelo Ctrl+K, vê os atalhos, escolhe "Nova matrícula" e abre dentro da moldura; a 360 px sem rolagem horizontal ("segue o padrão de rotas e telas") — cobre CA3, CA6, CA7 — prova: `cd frontend && npm run e2e -- e2e/busca-global.spec.ts`
- [x] T4: caso visual `busca-global-inicial` (1440 e 390, claro e escuro) com as referências da própria tela; as de `busca-global` e `busca-global-vazia` só se mudarem, com a imagem de diferença conferida — cobre CA1, CA6 — prova: `cd frontend && npm run test:visual:docker -- --update-snapshots -g "busca-global-inicial"`
- [x] T5: documentação (especificação 15 e decisão 77 em `decisoes-canvas.md`) — não cobre critério: mantém a especificação igual ao sistema — prova: `cd frontend && npx vitest run src/components/design-readme.test.ts src/test/baseComponentClasses.test.ts`

## 6. Decisões

- D1 (muda o comportamento): "mais usadas" é uma **lista fixa por perfil** (Cobranças, Alunos, Agenda, Graduações, as do canvas), não um ranking por uso. Motivo: não existe registro de uso e criá-lo traria tabela, migração e dado de comportamento da pessoa, fora da issue. Alternativa descartada: registrar cliques por conta e ordenar (item futuro, se o dono quiser).
- D2 (muda o comportamento): "Ações rápidas" traz só as que têm tela: Nova matrícula, Novo comunicado, Nova turma e Novo professor. "Registrar pagamento" e "Nova aula avulsa" (do canvas) ficam fora: abrem janela dependente de cobrança ou aula escolhida, sem rota para a busca abrir (RNF-57, "o que não funciona não aparece"). Alternativa descartada: levar para a lista de Cobranças ou à Agenda, que enganaria a pessoa.
- D3: com 1 caractere os atalhos continuam, porque a busca só começa com 2 (R2 da #125); evita janela quase vazia a meio da digitação.
- D4: sem foto nem segunda linha nos atalhos (o canvas também não tem); só o nome, para ficar igual aos resultados de "Telas e ações".
- D5: recurso não nasce desligado nem leva nota de versão (mesma razão da D7 da #125, a janela é a da #125); auditoria não se aplica (só leitura, sem alteração de dado); isolamento entre organizações e perfis não muda (sem rota nova).
- Suposição: o rodapé do canvas ("↑↓ navegar · Enter abrir · Esc fechar") não entra: a janela da #125 não o tem e o item pede "mesma apresentação". Se o dono quiser, é um texto em `pt-BR.json`.

## Construção

- T1 — arquivos: `searchScreens.ts`, `searchScreens.test.ts` — prova: `npx vitest run src/features/search/searchScreens.test.ts` → 6 passaram
- T2 — arquivos: `GlobalSearch.tsx`, `GlobalSearch.test.tsx`, `pt-BR.json` (`search.groups.popular`, `.quick`) — prova: `npx vitest run src/features/search src/components/layout` → 393 passaram
- T3 — arquivo: `e2e/busca-global.spec.ts` (atalhos pelo Ctrl+K, Nova Matrícula na moldura, atalhos a 360 px sem rolagem lateral) — prova: `npm run e2e -- e2e/busca-global.spec.ts` → 5 passaram
- T4 — arquivos: `visual/casos.ts` + 4 PNG `busca-global-inicial-{1440,390}-{claro,escuro}` — prova: `test:visual:docker --update-snapshots -g busca-global-inicial` → 4 geradas; depois `-g busca-global` sem update → 12 passaram (referências de `busca-global` e `busca-global-vazia` não mudaram)
- T5 — arquivos: `docs/especificacao/15-inicio-atencao-e-busca.md`, `docs/auditoria/decisoes-canvas.md` (decisão 77) — prova: `npx vitest run src/test src/components/design-readme.test.ts` → 67 passaram
Testes do item: lint (eslint dos arquivos tocados) e `typecheck` limpos; testes acima verdes.
Desvios: (1) "com 1 caractere a dica vem junto dos atalhos" feito como parágrafo sob a lista; (2) o teste de componente de "sem permissão" (CA2) não entrou: o CA2 fica provado no teste unitário de `popularScreens` (perfil sem GRADUATION/COLLECTIONS); (3) nos testes de componente o foco inicial cai no botão de voltar (jsdom ignora `sm:hidden`), por isso o teste clica no campo; no navegador o e2e confirma o foco no campo.
Referências visuais: `frontend/visual/referencias/busca-global-inicial-{1440,390}-{claro,escuro}.png` (novas).

## Verificação

### Rodada 1 — OK — 2026-12-16, estado 2ca5e6facf7f2c615676494266fb75e821c37e26

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `GlobalSearch.test.tsx` (ordem dos 8 itens e grupos) e e2e `busca vazia mostra os atalhos` |
| CA2 | PASSOU | `searchScreens.test.ts` "some o que o perfil não acessa" (sem GRADUATION/COLLECTIONS); dica quando sem item: ramo `shortcuts && !entries.length` lido no diff (sem teste de componente, desvio 2 aceito) |
| CA3 | PASSOU | teste de componente (seta+Enter abre e fecha); e2e Esc existente da #125 mantém o foco na barra |
| CA4 | PASSOU | teste "digitar troca os atalhos pela busca, apagar os traz de volta" |
| CA5 | PASSOU | mesmo teste: 1 letra mantém atalhos, 0 chamadas ao servidor |
| CA6 | PASSOU | axe claro/escuro (vitest); e2e 360 px sem rolagem lateral; visual 390 |
| CA7 | PASSOU | e2e abre `/alunos/nova-matrícula` na moldura; teste de componente |

Comandos: `vitest run src/features/search src/components/layout src/test design-readme` 460 passaram; `lint`, `typecheck`, `build` limpos; `npm test` 351 arquivos, 4090 testes passaram; `npm run e2e -- e2e/busca-global.spec.ts` 5 passaram; `test:visual:docker -g busca-global --workers=2` 12 passaram (busca-global, busca-global-vazia, busca-global-inicial, claro/escuro, 1440/390). Back-end não tocado: `mvnw test` não rodou.
Instáveis: nenhum.
Achados:
- sugestão, código, `GlobalSearch.tsx` — sem teste de componente do CA2 (perfil sem as 4 telas mostra só a dica); coberto só no unitário.

## Entrega

Busca global com a tela vazia: sem texto digitado, a janela mostra os atalhos das telas que o perfil acessa (Nova Matrícula, Alunos, Graduação, Coleções, etc., conforme permissão). Digitar troca os atalhos pelos resultados; apagar traz os atalhos de volta. Com um caractere, os atalhos continuam; sem item acessível, aparece a dica de texto. Funciona a partir de 360 px e passa no axe nos dois temas.

Verificação: rodada 1 `OK` (todos os CA1 a CA7 passaram). Local: `vitest` das áreas tocadas (460 passaram), `npm test` (4090 testes), `lint`, `typecheck`, `build`, e2e `busca-global.spec.ts` (5 passaram), visual `busca-global` (12 passaram). Back-end não tocado.

Decisões que o revisor precisa saber: o teste de componente do CA2 (perfil sem as telas) ficou só no unitário de `popularScreens`; o foco inicial em teste de componente cai no botão de voltar (jsdom ignora `sm:hidden`), e o e2e confirma o foco no campo no navegador.

Referências visuais novas: `busca-global-inicial-{1440,390}-{claro,escuro}`. Nenhuma referência existente foi regerada.

Limitação: nenhuma conhecida.

Regressão local: a base (`origin/dev`) não avançou desde a construção; a regressão reduzida da verificação vale. Instáveis: nenhum. Sem falha nova.
