# 1022 — Técnica: CI da dev reprova no e2e filtros-lista (botões da lista de Alunos com 44 px em vez de 40)

Origem: issue #1022. Branch: `item/1022-e2e-filtros-lista`.
Tempos: especificar 2 · construir 40 · verificar 53 (regressão 45) (1 rodada)

## 1. Objetivo

Fazer "Cadastro rápido" e "Nova Matrícula" terem 40 px na lista de Alunos, na mesma linha da busca e do Filtros, para o e2e `filtros-lista.spec.ts` ("Alunos: busca, Filtros e a ação principal numa linha só") passar sem mudar o valor esperado e o job `e2e` da `dev` voltar a ficar verde.

Fora do escopo: mudar a altura esperada no teste; mexer em outras telas além do que o ajuste do contêiner afeta.

## 2. Requisitos

- R1: os dois links da ação principal da lista de Alunos têm 40 px de altura, como a busca e o Filtros.
- R2: o espaço de 8 px entre os dois links se mantém, vindo do contêiner da ação principal do `ListPage`.
- R3: `filtros-lista.spec.ts` passa com o valor de 40 px, sem alteração no teste.

## 3. Critérios de aceite

- CA1 (R1, R3): na lista de Alunos a 1440 px, busca, Filtros e "Nova Matrícula" medem 40 px e ficam na mesma linha; o spec passa sem alteração.
- CA2 (R1): "Cadastro rápido" também mede 40 px.
- CA3 (R2): os dois links continuam separados por 8 px; as demais listas com uma só ação principal não mudam de aparência.

## 4. Plano técnico

- Causa (lida no código, confirmada): `ListPage.tsx:89` aplica `[&>*]:h-10! [&>*]:min-h-10!` só aos filhos diretos do contêiner da ação principal; `StudentsPage.tsx:161` embrulha os dois links num `<div className="flex gap-2">`, que vira o único filho direto e recebe os 40 px, enquanto os links voltam ao `min-h-11`.
- `frontend/src/components/query/ListPage.tsx` (linha 89): acrescentar `gap-2` ao contêiner (`flex items-center gap-2 [&>*]:h-10! [&>*]:min-h-10!`). Com uma só ação o gap não tem efeito.
- `frontend/src/features/students/StudentsPage.tsx` (linhas 160-165): trocar o `<div className="flex gap-2">` por fragmento (`<>...</>`), de modo que os links sejam filhos diretos.
- Dados, API, segurança, texto: não mudam.
- Telas que este item pode mudar: Alunos (lista). As demais listas com `primaryAction` (Cobranças, Turmas, Contas a pagar, Planos, Professores, Unidades, Administradores, Avisos, Benefícios, Graduações, Faixas etárias) têm uma ação só, então o `gap-2` não muda nada nelas; se o visual acusar diferença nelas, é defeito do item.
- Referências visuais: regerar só as da lista de Alunos se o visual mudar (a medida real passa de 44 para 40 px nos dois links).
- Risco: a #899 (`em andamento`) mexe em `StudentsPage.tsx`; se houver conflito, vale "Conflito com a base" do AGENTS.md.

## 5. Tarefas

- [x] T1: aplicar as duas mudanças (fragmento em `StudentsPage.tsx`, `gap-2` em `ListPage.tsx`) — cobre CA1, CA2, CA3 — prova: `cd frontend && npm run lint && npm run typecheck && npx vitest related src/components/query/ListPage.tsx src/features/students/StudentsPage.tsx --run`
- [x] T2: rodar o e2e do caso — cobre CA1 — prova: `cd frontend && npm run e2e:full -- e2e/filtros-lista.spec.ts -g "Alunos: busca"` (o `npm run e2e` só roda `@critical` e o caso não é crítico)
- [x] T3: conferir o visual da lista de Alunos e regerar só as referências dela se mudarem — cobre CA3 — prova: `cd frontend && npm run test:visual:docker -- -g "alunos" --workers=2`; se divergir pela altura dos botões, `-- --update-snapshots -g "<caso>"` e listar no PR

## 6. Decisões

- D1: seguir o caminho sugerido na issue (fragmento + `gap-2` no contêiner do `ListPage`), em vez de ampliar o seletor para netos (`[&_a]`, `[&_button]`). Motivo: menor mudança e mantém a regra "filhos diretos" que as demais listas já usam. Alternativa descartada: seletor mais amplo, que pegaria elementos internos não desejados.

## Construção

- T1 — arquivos: `frontend/src/components/query/ListPage.tsx` (`gap-2` no contêiner), `frontend/src/features/students/StudentsPage.tsx` (fragmento) — prova: `npm run lint && npm run typecheck && npx vitest related <2 arquivos> --run` → lint e typecheck verdes; 100 arquivos, 1726 testes passaram (699 s).
- T2 — prova: `npm run e2e:full -- e2e/filtros-lista.spec.ts -g "Alunos: busca"` → 1 passou (spec inalterado).
- T3 — `npm run test:visual:docker -- -g "alunos" --workers=2` → diferença real (~1750 px, botões 44 → 40 px) em alunos 1440 escuro, alunos-filtros 1440 claro/escuro; os demais casos falharam só por espera de `[data-vitrine]` (5 s, carga do container), sem diferença de imagem. Regeradas com `--update-snapshots --workers=1` (alunos 1440 claro/escuro, 390 claro/escuro, alunos-filtros 1440 claro/escuro); `cobrancas-previa-alunos` e `turma-painel-alunos` 1440 claro passaram sem regerar.
Testes do item: todos passam; regressão não roda nesta fase.
Desvios: nenhum.
Referências visuais: `frontend/visual/referencias/alunos-1440-claro.png`, `alunos-1440-escuro.png`, `alunos-390-claro.png`, `alunos-390-escuro.png`, `alunos-filtros-1440-claro.png`, `alunos-filtros-1440-escuro.png` (botões da ação principal de 44 para 40 px).

## Verificação

### Rodada 1 — NAO_CONFERIDO — 2026-12-22, estado (árvore da pasta de trabalho, sem commit)

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `npm run e2e:full -- e2e/filtros-lista.spec.ts`: 4 passaram, incluindo "Alunos: busca, Filtros e a ação principal numa linha só"; spec sem alteração no diff |
| CA2 | PASSOU | diff: links viram filhos diretos de `[&>*]:h-10!`; mesmo caminho do "Nova Matrícula" que o e2e mede (40 px); referências regeradas mostram os dois botões com a nova altura |
| CA3 | PASSOU | `gap-2` no contêiner restaura os 8 px; visual `-g alunos`: alunos 1440/390 claro/escuro, alunos-filtros (3 de 4 na 1ª rodada, o 4º passou ao repetir), cadastro-rapido e cadastro-rapido-sem-unidade passaram contra as referências commitadas; demais listas têm ação única (gap sem efeito) |

Comandos:
- `npm run lint && npm run typecheck && npm run build` → verdes.
- `npm test` (suíte rápida inteira) → NÃO TERMINOU: passou do limite de 20 min (`timeout` 1200, exit 124), só saída de ruído do jsdom (canvas), sem falha vista. Não repetido (regra "Como rodar teste local"). A construção já rodou `vitest related` dos 2 arquivos: 100 arquivos, 1726 testes passaram.
- e2e do spec: 4 passaram (55 s).
- Visual `npm run test:visual:docker -- -g "alunos" --workers=1`: interrompido pelo limite (1000 s) no caso 17 de ~; 1440 claro de alunos-filtros e os 4 casos de cadastro-rapido-sem-unidade falharam na 1ª execução por carga e passaram ao repetir só eles (5 passaram, sem `--update-snapshots`). Casos depois do 17º do filtro "alunos" (ex.: cobrancas-previa-alunos, turma-painel-alunos) não rodaram aqui; a construção os viu passar.
Instáveis: visual sob carga (5 casos falharam e passaram ao repetir isolados); sem diferença de imagem reproduzível.
Achados:
- nenhum obrigatório. Diff pequeno e restrito ao que a especificação lista (fragmento em `StudentsPage.tsx`, `gap-2` em `ListPage.tsx`, 6 referências de Alunos).

RESULTADO: regressão parcial — falta `npm test` inteiro (estourou 20 min) e o fim do visual do filtro "alunos"; pela regra 2 de Autonomia, o CI do PR é a prova.

### Rodada 2 — NAO_CONFERIDO — 2026-12-22, estado (árvore da pasta de trabalho, sem commit; diff igual ao da rodada 1)

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | mantido da rodada 1 |
| CA2 | PASSOU | mantido da rodada 1 |
| CA3 | PASSOU | mantido da rodada 1; agora também `cobrancas-previa-alunos` e `turma-painel-alunos` (7 passaram, `cobrancas-previa-alunos 390 claro` falhou na espera de `[data-vitrine]` e passou ao repetir isolado), sem diferença de imagem |

Comandos: `npm run test:visual:docker -- -g "cobrancas-previa-alunos|turma-painel-alunos" --workers=1` → 7 de 8 passaram; o 1 restante passou ao repetir. Não repetido `npm test` inteiro (estourou 20 min na rodada 1; regra "Como rodar teste local").
Instáveis: visual sob carga (espera de `[data-vitrine]`), sem diferença de imagem.
Achados: nenhum obrigatório.

RESULTADO: regressão parcial — falta só `npm test` inteiro (travou no limite de 20 min); a construção rodou `vitest related` (1726 passaram). Pela regra 2 de Autonomia o CI do PR é a prova.

### Correção pelo CI do PR 1027 (rodada 1 de correção, causa: especificação)

Sessão anterior encerrada; reserva assumida com autorização do dono.
CI pegou o que o local não pegou: o visual das telas que mostram a ação principal das listas fora do filtro "alunos".
- Telas que este item pode mudar (acréscimo, exceção 2 do "Escopo das telas"): moldura (mostra a lista de Alunos), Notificações (painel sobre a lista de Alunos) e Graduações e Registrar Graduação (ação principal com dois botões, que o `gap-2` do `ListPage` passa a separar por 8 px).
- Diferenças conferidas nas imagens: altura 44 → 40 px nos botões de Alunos; 8 px entre "Graduar Vários Alunos" e "Registrar Graduação".
- Referências regeradas com `npm run test:visual:docker -- --update-snapshots` (`graduacoes`, `moldura-*`, `notificacoes` 1440).
- `image-backend`: falha de rede ao baixar o Maven; roda de novo com o push.
