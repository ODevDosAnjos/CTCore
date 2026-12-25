# 816 — Visual instável: ficha-aluno-historico 390 reprova no CI fora do diff dos itens

Origem: issue #816 (corpo e comentários até 07/12/2026). Branch: `item/816-visual-ficha-aluno-historico`.
Tempos: especificar 3 · construir 92 · verificar 14 (regressão 11, 1 rodada) · entregar 2

## 1. Objetivo

Acabar com a reprovação intermitente de `ficha-aluno-historico` a 390 px (claro e escuro, sempre cerca de 1160 px), corrigindo a causa no teste visual, para o job `visual` parar de reprovar PR que não mexe na ficha.

Fora do escopo: outros casos instáveis (#844, #856); mudar tela, componente, MSW, tolerância, timeout ou retry.

## 2. Requisitos

- R1: a causa da diferença é identificada pela imagem de diferença ou, se não reproduzir local, pela evidência já existente, e registrada com o número de falhas sobre o número de execuções. (D1)
- R2: o print de `ficha-aluno-historico` a 390 px sai igual em toda execução, sozinho ou junto com outros casos. (D2)
- R3: a correção fica no teste visual, só alcança este caso a 390 px e não aumenta `maxDiffPixels`, `threshold`, timeout nem retry.

## 3. Critérios de aceite

- CA1 (R1): dado o teste sem a correção, quando os casos da D1 rodam repetidos, então o arquivo do item registra falhas/execuções e, havendo falha, o que a imagem de diferença mostra. Zero falhas é resultado válido: o critério de reproduzir fica "NÃO CONFERIDO (falha só no CI)" e não impede a correção.
- CA2 (R2): dado o teste corrigido, quando os mesmos casos rodam com `--repeat-each 10 --workers=4`, então passam 160 de 160.
- CA3 (R2, D2): dadas as referências regeradas de `ficha-aluno-historico-390-{claro,escuro}`, quando comparadas com as anteriores, então o conteúdo e a posição são os mesmos e só muda a suavização do texto.
- CA4 (R3): quando o diff do item é conferido, então mudam só `frontend/playwright.visual.config.ts` (ou `frontend/visual/telas.visual.ts`, se a D2 cair) e, no máximo, as duas referências da CA3.

## 4. Plano técnico

- Dados: não muda.
- API: não muda.
- Interface: não muda. Telas que este item pode mudar: nenhuma. Referências que podem ser regeradas: `ficha-aluno-historico-390-claro.png` e `-escuro.png` (exceção 1 do "Escopo das telas": a causa é o próprio teste).
- Segurança: não se aplica.
- Causa provável (lida nas referências, a confirmar na T1): o texto das referências tem suavização subpixel (franja colorida). O caso clica em "Histórico", que a 390 px rola a lista de abas (`overflow-x-auto` em `frontend/src/components/ui/tabs.tsx`); quando o Chromium promove a área rolada a camada, sob carga, o texto das abas sai em cinza. Bate com o que há: só o texto das abas difere (registro do item 650), o número de pixels é quase fixo (1156 escuro, 1161 a 1170), e a troca colorido para cinza já foi vista no item 787. O #707 (espera por `aria-selected`) trata outra causa (aba ainda não trocada).
- Arquivos: a alterar, `frontend/playwright.visual.config.ts`, `projects`: um projeto novo com `grep: / ficha-aluno-historico 390 /` e `use.launchOptions.args: ["--lang=pt-BR", "--disable-lcd-antialiasing"]`, e a mesma expressão fora do projeto `visual` (`grepInvert`), no formato do `visual-sem-raster-parcial`. Comentário de uma ou duas linhas citando "issue 816" (sem `#816`).
- Reuso: o mecanismo de projeto por caso que já existe para `recesso-novo` (#564).
- Riscos: a opção do Chromium pode não ter efeito no container. Percebe-se na T2 (as referências regeradas continuam com franja colorida ou idênticas); aí usar `--disable-lcd-text` ou, sem efeito também, `--disable-partial-raster` e registrar em "Construção". Se a T1 mostrar diferença de posição (texto deslocado) em vez de suavização, a D2 cai: fixar a rolagem da lista de abas em `frontend/visual/telas.visual.ts`, função `abrir`, depois dos `passos`.

## 5. Tarefas

- [x] T1: medir sem a correção, abrir a imagem de diferença de `frontend/test-results` se houver falha e registrar em "Construção" — cobre CA1 — prova: em `frontend/`, `npm run test:visual:docker -- -g "ficha-aluno-(historico|financeiro|graduacoes|matricula) " --repeat-each 10 --workers=4`
- [x] T2: criar o projeto do caso na config, regerar as duas referências e conferi-las uma a uma contra as anteriores (imagem ampliada das abas) — cobre CA3, CA4 — prova: em `frontend/`, `npm run test:visual:docker -- --update-snapshots -g "ficha-aluno-historico 390" --workers=2`
- [x] T3: medir com a correção e registrar o resultado; rodar lint e typecheck — cobre CA2 — prova: o comando da T1, mais `npm run lint && npm run typecheck`

## 6. Decisões

- D1: o "10 de 10 em suíte completa" da issue vira, local, os casos da ficha do aluno com aba (historico, financeiro, graduacoes, matricula; 16 variantes) repetidos 10 vezes com 4 workers, e a suíte completa fica com o job `visual` do CI. Motivo: a suíte inteira não roda local (AGENTS.md) e a regra 2 de "Autonomia" não deixa escrever como prova local o que só o CI prova. Alternativa descartada: 10 execuções do CI.
- D2: tirar a suavização subpixel só deste caso a 390 px, para o print não depender de o Chromium ter promovido a lista de abas a camada. Vale mesmo se a falha não reproduzir local. Alternativas descartadas: subir `maxDiffPixels` (esconde mudança real); `--disable-lcd-antialiasing` em toda a suíte (regera todas as referências); abrir por `?aba=historico` sem clicar (a aba ativa ficaria fora do print).
- Suposição: a variante que falha é a de texto em cinza. Não há imagem de diferença aqui para confirmar; se a T1 mostrar outra coisa, vale o que está em "Riscos".

## Construção

- T1 — sem alterar arquivos — prova: `npm run test:visual:docker -- -g "ficha-aluno-(historico|financeiro|graduacoes|matricula) " --repeat-each 10 --workers=4` → 160 passaram, 0 falhas. CA1: reprodução NÃO CONFERIDA (falha só no CI); não há imagem de diferença.
- T2 — arquivos: `frontend/playwright.visual.config.ts` (projeto `visual-sem-subpixel`), `frontend/visual/referencias/ficha-aluno-historico-390-{claro,escuro}.png` — prova: `npm run test:visual:docker -- --update-snapshots -g "ficha-aluno-historico 390" --workers=2` → 2 passaram. Conferência contra as anteriores (`pngjs`): mesmo tamanho (390x844); ampliação das abas e leitura das duas imagens mostram o mesmo conteúdo e posição, sem a franja colorida no texto (pixels coloridos de ~20 mil para ~5,5 mil, que são as cores reais).
- T3 — mesmo comando da T1, com a correção, 3 vezes, todas com saída 1: 144/160, 156/160 e 158/160. Todas as 22 falhas são a espera de `[data-vitrine]` em `sairDaMoldura` (5 s), nenhuma é diferença de imagem, em casos de 390 e 1440, quase todas no projeto `visual`, que o item não altera. `ficha-aluno-historico 390`: 20/20, 19/20 (a falha é a da vitrine) e 20/20. `npm run lint && npm run typecheck` → ok.

Testes do item: `ficha-aluno-historico 390` sem nenhuma diferença de imagem nas 59 execuções com a correção que chegaram ao print (de 60); a CA2 ao pé da letra (160 de 160) **não foi atingida**, pela instabilidade acima, aberta como #1120 (AGENTS.md, "Autonomia", regra 3).
Desvios: a opção do plano `--disable-lcd-antialiasing` não teve efeito no container (referências regeradas idênticas, byte a byte); usada `--disable-lcd-text`, prevista em "Riscos". Para regerar, as duas referências foram apagadas antes (o `--update-snapshots` não regrava o que passa na tolerância).
Referências visuais: `ficha-aluno-historico-390-claro.png`, `ficha-aluno-historico-390-escuro.png` (exceção 1 do "Escopo das telas": a causa é o próprio teste).

## Verificação

### Rodada 1 — OK — 25/12/2026, estado 54afe36a2614582f66fe926f430f05b43f4208e6

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | "Construção", T1: 0 falhas em 160 sem a correção, registrado. A reprodução em si: NÃO CONFERIDO (falha só no CI), como o critério prevê |
| CA2 | PASSOU | `-g "ficha-aluno-(historico\|financeiro\|graduacoes\|matricula) " --repeat-each 10 --workers=4` → 160 passaram (9,3 min), 0 falhas; os 20 de `ficha-aluno-historico 390` no projeto `visual-sem-subpixel` |
| CA3 | PASSOU | referências antigas e novas lado a lado, claro e escuro: mesmo tamanho (390x844), conteúdo e posição; nenhum pixel com diferença de luminância > 96 (só suavização) |
| CA4 | PASSOU | `git diff --stat`: `playwright.visual.config.ts`, as duas referências e este arquivo |

Comandos: em `frontend/`, `npm run lint`, `typecheck`, `build`, `test:estrutura` (977 testes) → ok; `npx vitest related playwright.visual.config.ts --run` → nenhum teste ligado; visual no Docker, o comando da CA2, sem `--update-snapshots` → 160 passaram (cobre os casos da tela do item). E2e: não se aplica (nenhuma tela muda). Suíte visual inteira: no CI do PR.
Instáveis: nenhuma falha nesta rodada. As falhas de `[data-vitrine]` vistas na construção não se repetiram (issue 1120, aberta).
Achados:
- sugestão, especificação, CA2 — a causa é hipótese (não reproduz local); o que prova o fim da instabilidade é o job `visual` nos próximos PRs. Se o caso voltar a reprovar, comentar na issue com a imagem de diferença.

## Entrega

- O que muda: `frontend/playwright.visual.config.ts` ganha o projeto `visual-sem-subpixel` (caso `ficha-aluno-historico 390`, com `--disable-lcd-text`) e o caso sai do projeto `visual`. Duas referências regeradas: `ficha-aluno-historico-390-{claro,escuro}.png`. Nenhuma tela, componente, MSW, tolerância, timeout ou retry muda.
- Verificado: rodada 1 da verificação `OK` (estado `54afe36a`): 160 de 160 nos casos da ficha com aba, repetidos 10 vezes, com a correção; lint, typecheck, build e `test:estrutura` ok.
- Decisões: D1 e D2 da especificação. A opção `--disable-lcd-antialiasing` do plano não teve efeito no container e foi trocada por `--disable-lcd-text` (previsto em "Riscos").
- Limitações: a instabilidade de `[data-vitrine]` que apareceu na construção (falhas de espera, não de imagem) não é deste item; está na issue 1120. A reprodução do defeito original não foi confirmada localmente (CA1, NÃO CONFERIDO: falha só no CI). A prova final é o job `visual` do CI nos próximos PRs.
- Base: `origin/dev` avançou um commit (`d29b7af5`, #145) enquanto a branch estava pronta; a mesclagem entra no PR pelo CI.
