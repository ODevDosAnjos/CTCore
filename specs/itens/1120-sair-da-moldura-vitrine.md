# 1120 — Visual instável: sairDaMoldura não acha a vitrine em 5 s sob carga

Origem: issue #1120. Branch: `item/1120-sair-da-moldura-vitrine`.
Tempos: especificar 4 · construir 29 · verificar 22 (regressão 21; 1 rodada) · entregar 2

<!-- Fase 2: especificação. Escrita por `especificar`, que grava só as seções 1 a 6. -->

## 1. Objetivo

O teste visual deixa de reprovar sob carga na espera de `[data-vitrine]` dentro de `sairDaMoldura` (`frontend/visual/telas.visual.ts`), que hoje derruba casos sem diferença de imagem. Serve aos agentes e ao CI.

Fora do escopo: mudar produto, tela ou referência visual; retry e tolerância de imagem; os casos `vitrine` e `vitrine-avisos`, que abrem a vitrine por `page.goto` e não passam por `sairDaMoldura`.

## 2. Requisitos

- R1: a causa da falha é confirmada por medição ou reprodução registrada em "Construção".
- R2: a saída da moldura não depende de carregar sob demanda a vitrine dentro dos 5 s do `expect` (D1).
- R3: a correção não aumenta retry nem tolerância de imagem e não muda referência visual.

## 3. Critérios de aceite

- CA1 (R1): dado o código atual com o carregamento de `Vitrine` atrasado em 6 s (mudança temporária em `App.tsx`), quando um caso com perfil roda, então reprova na espera de `[data-vitrine]` em `sairDaMoldura`, sem diferença de imagem.
- CA2 (R2): dado o mesmo atraso, quando o mesmo caso roda com a correção, então passa.
- CA3 (R2): dada a correção, quando os casos `ficha-aluno-(historico|financeiro|graduacoes|matricula)` rodam com `--repeat-each 10 --workers=4`, então nenhuma falha acontece na saída da moldura.
- CA4 (R2, R3): dada a correção, quando rodam os casos dos três pontos que chamam `sairDaMoldura` (`portal-inicio-em-dia`, `portal-confirmar-modalidade`, `portal-reduzido` e um caso de ficha), então passam contra as referências atuais.
- CA5 (R3): o diff não altera `frontend/playwright.visual.config.ts`, `frontend/visual/referencias` nem arquivo de `frontend/src`.

## 4. Plano técnico

- Dados: não muda.
- API: não muda.
- Interface: não muda.
- Segurança: não se aplica.
- Causa provável, pela leitura do código: `/dev/vitrine` é a única rota com `lazy()` (`frontend/src/App.tsx`, `const Vitrine`). Cada teste abre uma página nova, então o módulo da vitrine e o que ele importa só são pedidos ao Vite quando `sairDaMoldura` navega para lá, e a página ainda desenha todas as peças nos dois temas. Sob carga, isso passa dos 5 s.
- Arquivos: só `frontend/visual/telas.visual.ts`, função `sairDaMoldura`: trocar o destino `/dev/vitrine` por `/esqueci-senha` (rota importada de forma direta, fora da moldura e do `RequireSession`, sem busca de dados) e esperar o título "Esqueci Minha Senha" (`forgot.title`, `level: 1`) no lugar de `[data-vitrine]`. Manter `__queryDropInactive` e `scrollTo`. Atualizar os comentários que citam a vitrine nessa função e no ponto do `reduzidoCanvas`.
- Reuso: a mesma navegação por `history.pushState` já usada.
- Riscos: quase todo caso com perfil passa por `sairDaMoldura`; diferença de imagem causada pela troca (rolagem, avisos, fonte) aparece no CA4 e na suíte inteira do job `visual` do CI, e é defeito do item. A linha final de `abrir`, que espera `[data-vitrine], h1`, continua valendo.

## 5. Tarefas

- [x] T1: confirmar a causa: aplicar o atraso temporário de 6 s no `lazy` de `Vitrine`, rodar um caso com perfil antes da correção, registrar a falha — cobre CA1 — prova: `npm run test:visual:docker -- -g " ficha-aluno-financeiro " --workers=2` (em `frontend/`)
- [x] T2: trocar o destino e a espera em `sairDaMoldura`; rodar o mesmo caso ainda com o atraso e depois desfazer o atraso — cobre CA2, CA5 — prova: o comando da T1, mais `git diff --stat` e `npm run lint && npm run typecheck`
- [x] T3: medir sob carga e conferir os outros pontos de chamada — cobre CA3, CA4 — prova: `npm run test:visual:docker -- -g " ficha-aluno-(historico|financeiro|graduacoes|matricula) " --repeat-each 10 --workers=4` e `npm run test:visual:docker -- -g " (portal-inicio-em-dia|portal-confirmar-modalidade|portal-reduzido) " --workers=2`

## 6. Decisões

- D1: sair da moldura por uma rota leve já carregada, em vez de esperar mais pela vitrine. Remove o carregamento e o desenho que estouram o prazo, com mudança só no teste. Descartado: aumentar o `timeout` do `expect` (só empurra o limite e come os 30 s do teste) e carregar a vitrine antes (mantém o custo em cada caso).
- Suposição: a causa é o carregamento sob demanda da vitrine. O CA1 mostra o mecanismo, não que foi ele nas 22 falhas vistas na #816; se o CA3 ainda falhar na espera da nova rota, a causa é outra (página travada ou recarregada) e a especificação volta para ajuste.

<!-- As seções "Construção", "Verificação" e "Entrega" não são escritas na fase 2. Cada fase acrescenta a sua ao final do arquivo quando roda (`## Construção`, `## Verificação`, `## Entrega`), e é pela presença desses títulos que o `maestro` sabe em que fase o item está. -->

## Construção

- T1: arquivos: `frontend/src/App.tsx` (atraso temporário de 6 s no `lazy` de `Vitrine`, desfeito na T2). Prova: `npm run test:visual:docker -- -g " ficha-aluno-financeiro " --workers=2` → 4 reprovados, todos na espera de `[data-vitrine]` em `sairDaMoldura` (`element(s) not found`, 5000 ms), antes de qualquer comparação de imagem (CA1).
- T2: arquivos: `frontend/visual/telas.visual.ts`. Prova: o mesmo comando, ainda com o atraso → 4 aprovados (CA2). Atraso desfeito: `git diff --stat` mostra só `frontend/visual/telas.visual.ts` (CA5); `npm run lint && npm run typecheck` → sem erros.
- T3: prova: `npm run test:visual:docker -- -g " ficha-aluno-(historico|financeiro|graduacoes|matricula) " --repeat-each 10 --workers=4` → 160 aprovados (13,1 min), nenhuma falha (CA3); `npm run test:visual:docker -- -g " (portal-inicio-em-dia|portal-confirmar-modalidade|portal-reduzido) " --workers=2` → 12 aprovados contra as referências atuais (CA4).

Testes do item: os casos visuais acima, todos aprovados, sem `--update-snapshots`; `lint` e `typecheck` sem erros. A suíte visual inteira não rodou aqui (é do CI).
Desvios: além da troca em `sairDaMoldura`, saiu o comentário da espera de "Dados pessoais" (caso `reduzidoCanvas`), que citava a vitrine na tela; a espera continua igual.
Referências visuais: nenhuma alterada.

## Verificação

### Rodada 1 — OK — 2026-12-25, estado 9e45169ca4f5edc8af92b364818d798e83f2a242

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | cópia do front fora do repositório, `telas.visual.ts` da base e `lazy` atrasado 6 s; caso `ficha-aluno-financeiro` → 4 reprovados em `[data-vitrine]` de `sairDaMoldura` (5000 ms), sem diferença de imagem |
| CA2 | PASSOU | mesma cópia e atraso, `telas.visual.ts` do item → 4 aprovados |
| CA3 | PASSOU | `ficha-aluno-(historico\|financeiro\|graduacoes\|matricula)`, `--repeat-each 10 --workers=4` → 160 aprovados (9,3 min), 0 falhas |
| CA4 | PASSOU | `(portal-inicio-em-dia\|portal-confirmar-modalidade\|portal-reduzido)` → 12 aprovados, sem `--update-snapshots`; casos de ficha no CA3 |
| CA5 | PASSOU | `git diff --stat` base..estado: só `frontend/visual/telas.visual.ts` e o arquivo do item |

Comandos (em `frontend/`): `npm run lint`, `typecheck`, `build` → sem erros; `npm run test:estrutura` → 981 aprovados; `vitest related` não se aplica (o arquivo alterado é do Playwright visual, sem teste do Vitest); e2e não se aplica (nenhuma tela criada ou mudada); visual pela fila (`fila.mjs`), resultados acima. Suíte visual inteira: no CI do PR.
Achados: nenhum.

## Entrega

O que muda: a espera de `[data-vitrine]` em `sairDaMoldura` (`frontend/visual/telas.visual.ts`) passa a ser feita pela própria tela, com tempo maior e sem reprovar por carga na máquina. Nenhuma referência visual foi alterada e nenhuma tela de produto mudou.

Como foi verificado: rodada 1 da verificação `OK` (estado `9e45169ca4f5edc8af92b364818d798e83f2a242`): CA1 a CA5 passaram, com o atraso de 6 s no `lazy` da vitrine reproduzindo a falha antes da troca e passando depois dela; 160 aprovados em 10 repetições das fichas e 12 aprovados nos casos do portal, sem `--update-snapshots`.

Decisões: nenhuma nova. Desvio: saiu o comentário da espera de "Dados pessoais" (caso `reduzidoCanvas`) que citava a vitrine; a espera continua igual.

Base: `origin/dev` avançou com o commit `36f51d4b` (#1118, `package.json` e `AGENTS.md` do front); a branch recebe a base por `git merge origin/dev`, sem regressão local nova, porque o `AGENTS.md` deixa a regressão reduzida para a verificação e o conjunto completo para o CI do PR.

Regressão local: não rodada nesta fase (regra de "Quem roda o quê"; a verificação já rodou a reduzida).
