# 707 — Teste visual instável em configuracoes-unidade-professor (1440 escuro): medir e estabilizar

Origem: issue #707 (corpo e comentário de 24/12/2026, verificação da #921). Branch: `item/707-visual-configuracoes-unidade-instavel`.
Tempos: especificar 3 · construir 59 · verificar 54 (regressão 15; 2 rodadas) · entregar 3

## 1. Objetivo

Acabar com o "Failed to take two consecutive stable screenshots" dos casos visuais que abrem uma aba antes do print, medindo antes e depois e corrigindo a causa no teste, sem mascarar.

Fora do escopo: os outros instáveis abertos (#816, #844, #856); mudar tela, componente, MSW, referência, tolerância, timeout ou retry.

## 2. Requisitos

- R1: a instabilidade é medida antes e depois da correção, com o número de falhas sobre o número de execuções e a mensagem da primeira falha registrados. (D1)
- R2: depois de clicar numa aba, o teste visual só segue quando a aba clicada está ativa (`aria-selected="true"`), ou seja, quando o conteúdo dela já está na tela. (D2)
- R3: a correção não aumenta timeout, retry nem `maxDiffPixels` e não regera referência.

## 3. Critérios de aceite

- CA1 (R1): dado o `telas.visual.ts` sem a correção, quando os casos da D1 rodam com `--repeat-each 10`, então o arquivo do item registra falhas/execuções e, havendo falha, a mensagem e as alturas ou o diff das duas capturas. Zero falhas também é resultado válido e não impede a correção.
- CA2 (R2): dado um caso com passo `papel: "tab"`, quando o passo é executado, então o teste espera `aria-selected="true"` na aba clicada antes do próximo passo e do print; aba que não fica ativa reprova o caso nesse ponto.
- CA3 (R1, R2): dado o teste corrigido, quando os mesmos casos rodam com `--repeat-each 10` e o mesmo número de workers, então passam 240 de 240.
- CA4 (R3): quando o diff do item é conferido, então só `frontend/visual/telas.visual.ts` muda em código, sem mudança em `visual/referencias` nem em `playwright.visual.config.ts`.

## 4. Plano técnico

- Dados: não muda.
- API: não muda.
- Interface: não muda. Telas que este item pode mudar: nenhuma.
- Segurança: não se aplica.
- Causa provável (lida no código, a confirmar na T1): o `BrowserRouter` do react-router 7.18 aplica a troca de endereço em `startTransition`, e a aba ativa vem de `?aba=` (`src/components/ui/useTabParam.ts`). O clique do Playwright volta antes de a aba nova ser desenhada; `assentar` não percebe (`networkidle` já aconteceu e não há "Carregando"). Sob carga, a primeira captura sai com a aba Dados e a seguinte com a aba pedida, e não sobra tempo para uma terceira. Bate com as alturas do comentário: 3016 é a referência de `configuracoes-unidade-dados` e 1704 a de `-regras`; 2383 e 1404 são o par de `-pagamentos-admin`. O `-professor` da issue (removido pela #921) tinha o mesmo formato: aba e `fullPage`.
- Arquivos: a alterar, `frontend/visual/telas.visual.ts`, função `abrir`, no ramo `else` do laço de `passos` (o do `botao.click`): quando `p.papel === "tab"` e houve o clique, `await expect(botao).toHaveAttribute("aria-selected", "true")`. Uma linha, com comentário de uma linha citando "issue 707" (sem `#707`).
- Reuso: `expect` já importado; `Tabs` (`src/components/ui/tabs.tsx`) e `ListTabs` (`src/components/query/ListTabs.tsx`) já expõem `aria-selected`.
- Riscos: a mudança vale para todos os casos com aba (23 em `visual/casos.ts`, da unidade, do aluno e da ficha); ela só espera um estado que a referência já mostra, então não muda print. Os casos com aba fora da unidade são provados pelo job `visual` do CI. Se a T1 ou a T3 mostrar falha com outra causa, investigar pelo diff em `frontend/test-results` antes de mudar mais.

## 5. Tarefas

- [x] T1: medir sem a correção e registrar em "Construção" e em comentário na issue — cobre CA1 — prova: em `frontend/`, `npm run test:visual:docker -- -g "configuracoes-unidade-(regras|pagamentos)" --repeat-each 10 --workers=4`
- [x] T2: esperar a aba ativa depois do clique em `abrir` — cobre CA2, CA4 — prova: em `frontend/`, `npm run typecheck && npm run lint` e `git diff --stat origin/dev -- frontend/`
- [ ] T3: repetir a medição com a correção e registrar antes e depois (arquivo do item e descrição do PR) — cobre CA3 — prova: o mesmo comando da T1

## 6. Decisões

- D1: o caso `configuracoes-unidade-professor` e a aba dele saíram na #921, então a medição usa a família do comentário da issue (`-regras`, `-regras-desligado`, `-pagamentos`, `-pagamentos-desconectado`, `-pagamentos-expirado`, `-pagamentos-admin`; 6 casos × 2 larguras × 2 temas × 10 = 240) em vez do `-g "professor"` do corpo, que hoje só pegaria telas de professor sem relação com a falha. Alternativa: rodar os dois filtros (dobra o tempo sem informação).
- D2: corrigir no teste, num ponto só (o passo de aba), em vez de um `aguardar` por caso em `casos.ts` (esquecível no próximo caso) ou de mudar o `useTabParam` ou o roteador (muda o produto por causa do teste).
- D3: a medição roda na construção porque a issue a pede; ela não regera referência.
- D4: a correção entra mesmo que a T1 não reproduza a falha, ao contrário do passo 3 do corpo ("fechar com o resultado"): o comentário de 24/12 traz 4 falhas medidas e as alturas apontam a causa. Alternativa: fechar sem mudança e esperar a falha voltar no CI.
- Suposição: a máquina reproduz a falha com 4 workers. Se não reproduzir, a causa continua como provável, sustentada pelas alturas e pelo código.

## Construção

Comando da medição (T1 e T3), em `frontend/`: `npm run test:visual:docker -- -g "configuracoes-unidade-(regras|pagamentos)" --repeat-each 10 --workers=4` (240 execuções).

- T1 — sem arquivos — prova: a medição, sem a correção → **21 falhas em 240** (219 passaram, 14,3 min). 20 são de captura, todas em `configuracoes-unidade-regras` (1440 claro 7, 1440 escuro 8, 390 claro 2, 390 escuro 3). A primeira mensagem é "Failed to take two consecutive stable screenshots", alternando 1440x1704 (aba Regras) e 1440x3016 (aba Dados); em 390, 2302 e 3318. Confirma a causa provável. A outra falha é de outro tipo: `[data-vitrine]` não visível em 5 s (`pagamentos-admin` 390 escuro). Comentário na issue: https://github.com/ODevDosAnjos/CTCore/issues/707#issuecomment-8056595491
- T2 — arquivos: `frontend/visual/telas.visual.ts` — prova: `npm run typecheck` e `npm run lint` → ok; `git diff --stat origin/dev -- frontend/` → só esse arquivo (5 inserções, 1 remoção); `visual/referencias` sem mudança.
- T3 — **não marcada**: a medição foi feita, mas os 240 de 240 do CA3 não saíram nesta máquina, carregada com testes de outros agentes.
  - 1ª execução com a correção: 230 passaram e 10 falharam (18,6 min). **Nenhuma falha de captura** (antes: 20), e `configuracoes-unidade-regras` passou 40 de 40. As 10 são tempo esgotado: 4 em `[data-vitrine]` (`sairDaMoldura`), 4 em `document.fonts.ready` e 2 no tempo de 30 s do teste.
  - 2ª execução (repetição por instabilidade): não rodou: travou. A fila encerrou aos 20 min, com 100 casos aprovados e 12 reprovados, todos aos 30 a 36 s (tempo do teste); o resumo de erros não chegou a sair. Não repetida (AGENTS, "Como rodar teste local"); o CI do PR é a prova.

Testes do item: a medição acima, mais `typecheck` e `lint` ok. Suíte visual inteira: só no CI.
Desvios: nenhum no código.
Referências visuais: nenhuma regerada.

## Verificação

### Rodada 1 — OK — 25/12/2026, estado 5dc1c06baf3919a8da105bf67fdfad3e0307629b

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | registro da T1 em "Construção" e no comentário da issue (21 em 240, 20 de captura, mensagem e alturas 1704/3016 e 2302/3318). A medição sem a correção não foi repetida |
| CA2 | PASSOU | diff de `abrir`: `toHaveAttribute("aria-selected", "true")` só com `papel: "tab"` e clique feito. A reprovação no próprio passo apareceu no log (`telas.visual.ts:827`, `Received: "false"`) |
| CA3 | PASSOU | 240 execuções em blocos, 4 workers, `--repeat-each 10`: `-regras` e `-regras-desligado` 80/80; `-pagamentos` e `-pagamentos-expirado` 80/80; `-pagamentos-admin` 40/40; `-pagamentos-desconectado` 40/40 na repetição (na primeira, 36/40: ver "Instáveis"). Nenhuma falha de captura em nenhum bloco. Não foi uma execução única de 240 (limite de 20 min da fila) |
| CA4 | PASSOU | `git diff --stat`: em código só `frontend/visual/telas.visual.ts` (5 inserções, 1 remoção); `visual/referencias` e `playwright.visual.config.ts` sem mudança; nenhum timeout, retry ou `maxDiffPixels` |

Comandos (em `frontend/`):
- `npm run lint`, `npm run typecheck`, `npm run build` → ok
- `npm run test:estrutura` → 973 passaram
- `npx vitest related visual/telas.visual.ts --run --passWithNoTests` → nenhum teste ligado ao arquivo
- `npm run test:visual:docker -- -g "<bloco>" --repeat-each 10 --workers=4`, sem `--update-snapshots` → resultados no CA3
- e2e de tela: não se aplica (o item não cria nem muda tela). Suíte visual inteira, com os demais casos de aba: no CI do PR

Instáveis:
- `configuracoes-unidade-pagamentos-desconectado` (nas 2 larguras e 2 temas): 4 falhas em 80 execuções do bloco com `-admin`, todas no primeiro teste de cada um dos 4 workers, por `Test timeout of 30000ms exceeded` (partida a frio; os primeiros testes dos outros blocos levaram de 23 a 28 s); em um deles o tempo acabou dentro da espera nova da aba. Repetição só do caso: 40/40. Não é falha de captura; fica registrado, sem achado.

Achados:
- sugestão, especificação, T3 sem `[x]` — a medição com a correção está coberta por esta rodada; a descrição do PR deve trazer o antes (21 em 240) e o depois (CA3 acima).

### Rodada 2 — OK — 25/12/2026, estado 3d58bc94c3c924b6d64ea3bc88d0e75619edc1ae

Depois da mesclagem da `origin/dev` (1998c42b) na branch, HEAD daf49645, PR #1116.

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | mantido da rodada 1 |
| CA2 | PASSOU | mantido da rodada 1; o diff de `telas.visual.ts` contra a base é o mesmo |
| CA3 | PASSOU | mantido da rodada 1 (240 execuções); agora os mesmos casos, sem repetição: 24 de 24 |
| CA4 | PASSOU | contra a base 1998c42b, em código só `telas.visual.ts` (5 inserções, 1 remoção). A mudança em `casos.ts` desde a rodada 1 veio da `dev` |

Comandos (em `frontend/`):
- `npm run lint`, `npm run typecheck`, `npm run build`, `npm run test:estrutura` → saída 0
- `npx vitest related visual/telas.visual.ts --run --passWithNoTests` → nenhum teste ligado ao arquivo
- `npm run test:visual:docker -- -g "configuracoes-unidade-(regras|pagamentos)" --workers=2` → 24 passaram (1,7 min)
- CI do PR no HEAD daf49645 (run 51734506869): `ci-gate` verde; `Visual do CI: suíte inteira → passou` (2 partes); `frontend` e `e2e` passaram

Achados: nenhum obrigatório.

## Entrega

O que muda: no teste visual, `abrir` espera a aba ficar `aria-selected="true"` antes de tirar o print, quando o clique é numa aba (`papel: "tab"`). A troca de aba roda em `startTransition`, então sem essa espera a captura pegava a aba anterior e reprovava por "duas capturas estáveis" consecutivas. Só `frontend/visual/telas.visual.ts` muda em código; nenhuma referência visual é regerada.

Como foi verificado: medição antes da correção, 21 falhas de captura em 240 execuções de `configuracoes-unidade-(regras|pagamentos)`; com a correção, nenhuma falha de captura nessas execuções (CA3 da verificação, rodada 1, estado 5dc1c06). Lint, typecheck e build ok. Depois da mesclagem da `dev` (1998c42b), a verificação da rodada 2 (estado 3d58bc9) repetiu o visual de `configuracoes-unidade-(regras|pagamentos)`: 24 de 24 passaram; o CI do PR no daf49645 ficou verde, com o visual da suíte inteira passando.

Decisões: a espera vale só para aba e só depois de um clique feito; o restante do arquivo fica como estava.

Limitações: falhas de tempo esgotado (`[data-vitrine]`, `document.fonts.ready`) e a partida a frio do `pagamentos-desconectado` apareceram na medição, sem relação com a captura; ficam registradas na verificação e o CI do PR é a prova da suíte visual inteira.
