# 844 — Visual instável: portal-reduzido acha dois títulos 'Dados pessoais' da vitrine

Origem: issue #844 (corpo e comentários até 15/12/2026). Branch: `item/844-visual-portal-reduzido`.
Tempos: especificar 2 · construir 3 · verificar 6 (regressão 4, 1 rodada) · entregar 1

## 1. Objetivo

Fechar a instabilidade do caso visual `portal-reduzido`, que reprovava PR alheio por achar dois títulos "Dados pessoais" da vitrine. A correção já está na `dev` (PR #964, commit `4a29f1d6`); falta registrar a causa e provar as 10 execuções que a issue pede.

Fora do escopo: a espera de `[data-vitrine]` em `sairDaMoldura` (#1120); mudar tela, componente, MSW, referência, tolerância, timeout ou retry.

## 2. Requisitos

- R1: a causa é identificada e está corrigida no teste, por espera da navegação ou seletor exato.
- R2: o caso `portal-reduzido` passa em 10 execuções seguidas no container do CI, com o resultado registrado aqui e na issue.

## 3. Critérios de aceite

- CA1 (R1): dado o caso com `reduzidoCanvas` em `frontend/visual/telas.visual.ts`, quando a busca do título é conferida, então ela casa só com o `h2` "Dados pessoais" da tela, nunca com "Dados pessoais (Tema claro|escuro)" da vitrine.
- CA2 (R2): dado o container do CI, quando as 4 variantes do caso (390 e 1440, claro e escuro) rodam com `--repeat-each 10`, então passam 40 de 40. Faixa aceitável: falha só na espera de `[data-vitrine]` (#1120, fora do item) não reprova, desde que não haja erro de `strict mode` nem diferença de imagem; plano B: repetir uma vez com a máquina sem outros testes, registrar as duas contagens e comentar na #1120.
- CA3 (R1, R2): quando o diff do item contra `origin/dev` é conferido, então muda só este arquivo, salvo se a CA2 achar falha deste caso (D2).

## 4. Plano técnico

- Dados: não muda.
- API: não muda.
- Interface: não muda. Telas que este item pode mudar: nenhuma. Referências a regerar: nenhuma.
- Segurança: não se aplica.
- Causa: o caso `portal-reduzido` (`frontend/visual/casos.ts`, `reduzidoCanvas: true`) sai da moldura por `/dev/vitrine` (`sairDaMoldura`) e navega para `/conta?aba=meus-dados`. A busca `getByRole('heading', { name: 'Dados pessoais' })` não era exata e, com a vitrine ainda montada, achava os dois títulos dela (`strict mode violation`).
- Correção já feita: `frontend/visual/telas.visual.ts`, função `abrir`, bloco `reduzidoCanvas`, usa `getByRole("heading", { name: /^Dados pessoais$/i, level: 2 })`, que também serve de espera da navegação.
- Arquivos: só este.
- Riscos: a máquina carregada pode derrubar a espera de `[data-vitrine]` (#1120); percebe-se pela mensagem de erro, e vale a faixa da CA2.

## 5. Tarefas

- [x] T1: conferir o seletor e medir o caso, registrando em "Construção" a contagem de execuções e o texto de cada falha — cobre CA1, CA2 — prova: em `frontend/`, `npm run test:visual:docker -- -g "portal-reduzido (390|1440) " --repeat-each 10 --workers=2` (40 testes, sem `--update-snapshots`)
- [x] T2: comentar na issue #844 a causa, o PR que corrigiu (#964) e o resultado da T1 — cobre CA2 ("registradas aqui" na issue) — prova: `gh issue view 844 --json comments`

## 6. Decisões

- D1: aceitar a correção do PR #964 como a deste item, sem trocar o seletor nem acrescentar espera. Motivo: o seletor ancorado com `level: 2` não casa com os títulos da vitrine e não há ocorrência registrada na issue depois do merge. Alternativa descartada: `exact: true` ou esperar a vitrine sair, que não mudam o resultado.
- D2: se a T1 mostrar falha deste caso diferente da de `[data-vitrine]` (erro de `strict mode` ou diferença de imagem), a correção é em `frontend/visual/telas.visual.ts`, no bloco `reduzidoCanvas`, e a T1 roda de novo.
- D3: a #1120 fica fora, porque é issue própria, sem `liberada`, e atinge também outros casos.

## Construção

- T1 — arquivos: nenhum código alterado; seletor conferido em `frontend/visual/telas.visual.ts` linha 628 (`/^Dados pessoais$/i`, `level: 2`, do commit `4a29f1d6`, já na `origin/dev`) — prova: em `frontend/`, `npm run test:visual:docker -- -g "portal-reduzido (390|1440) " --repeat-each 10 --workers=2` → 40 de 40 passaram (10 por variante), nenhuma falha, sem `--update-snapshots`
- T2 — arquivos: nenhum — prova: `gh issue view 844 --json comments` → comentário com causa, PR #964 e resultado: https://github.com/ODevDosAnjos/CTCore/issues/844#issuecomment-8061945558
Testes do item: o caso visual acima → 40 passed (1.5m). `lint` e `typecheck` não rodaram: o diff não tem código.
Desvios: a T1 rodou em primeiro plano com `FILA_ESPERA_MIN=0.5 FILA_LIMITE_MIN=9` (porta da fila livre), para o limite da fila caber no tempo máximo da ferramenta (10 min).
Referências visuais: nenhuma

## Verificação

### Rodada 1 — OK — 25/12/2026, estado 2bda67a749bff8ca6d33000af1ffe52051e67afd

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `frontend/visual/telas.visual.ts:628`: `name: /^Dados pessoais$/i, level: 2`, ancorado nas duas pontas, não casa com "Dados pessoais (Tema ...)" (`frontend/src/dev/Vitrine.tsx:483`); 40 execuções sem `strict mode violation` |
| CA2 | PASSOU | `npm run test:visual:docker -- -g "portal-reduzido (390\|1440) " --repeat-each 10 --workers=2` → 40 passed (2.0m), saída 0, sem `--update-snapshots`; comentário na issue #844 conferido |
| CA3 | PASSOU | `git diff --stat ebfb7f15 2bda67a7` → só este arquivo (51 linhas) |

Comandos (em `frontend/`): o visual acima (com `FILA_ESPERA_MIN=3 FILA_LIMITE_MIN=6`, para caber no tempo da ferramenta) → 40 passed; `npm run lint`, `npm run typecheck`, `npm run build` → saída 0; `npm run test:estrutura` → 980 passed. `vitest related`, `mvnw test` e e2e não se aplicam: o diff não tem código nem muda tela.
Achados: nenhum

## Entrega

- O que muda: só este arquivo de especificação. Nenhum código, teste, tela ou referência visual muda: a correção do caso `portal-reduzido` já está na `dev` (PR #964, `4a29f1d6`), e este item registra a causa, a prova de 40 execuções e o comentário na #844.
- Como foi verificado: rodada 1 da verificação, `OK`, com as 40 execuções do caso `portal-reduzido` (390 e 1440, claro e escuro, `--repeat-each 10`) no container do visual, sem `--update-snapshots`, e a conferência de que o diff contra `origin/dev` é só este arquivo.
- Decisões: D1 (aceitar a correção do #964 sem mudar o seletor), D2 (nenhuma falha de `strict mode` nem de imagem apareceu) e D3 (a #1120 fica fora).
- Limitações: a espera de `[data-vitrine]` (#1120) não foi tocada; a prova roda na máquina local, e a suíte visual inteira fica para o CI do PR, como o `AGENTS.md` define.
