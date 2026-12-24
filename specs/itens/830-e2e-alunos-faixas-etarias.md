# 830 — Teste instável: e2e alunos.spec.ts:147 (faixas etárias no endereço) falha sob carga

Origem: issue #830. Branch: `item/830-e2e-alunos-faixas-etarias`.
Tempos: especificar 2 · construir 54 · verificar 18 (regressão 15) · entregar 3 (1 rodada)

<!-- Fase 2: especificação. Escrita por `especificar`, que grava só as seções 1 a 6. -->

## 1. Objetivo

O caso "Coordenador combina faixas etárias no endereço e limpa os filtros", de `e2e/alunos.spec.ts` (linha 147 na época da issue, hoje 225), deixa de falhar sob carga, para o CI dos PRs não parar por ele.

Fora do escopo: código de produção e MSW; os outros casos de `alunos.spec.ts` e os outros specs.

A falha foi vista 1 vez em 4 (03/12, lista de 21 specs, `--workers=2`) e o log não foi guardado. Desde então o caso ganhou `openAllSections` (#892). Hipóteses lidas no código, a confirmar na T1:

- H1: os passos que esperam carga usam o prazo padrão de 5 s do `expect` (título "Olá, Ana" depois do login; linhas da lista depois de abrir `/alunos` e de trocar o filtro), que estoura com a máquina carregada. Mesma causa da #736 e da #927.
- H2: o `BrowserRouter` (react-router 7) aplica a mudança de endereço em `startTransition`, então a URL muda antes de a tela redesenhar. Clicar em "Infantil" logo depois do `toHaveURL` pode usar o valor antigo do filtro (`toggle` em `FilterMenu.tsx`) e gravar só "Infantil", sem o `%2C`.

## 2. Requisitos

- R1: a taxa de falha sob carga é medida e a causa é demonstrada, com o resultado neste arquivo.
- R2: o caso espera o estado (login concluído, resposta da lista, caixa marcada) antes do passo seguinte, em vez de um prazo curto.
- R3: nenhuma asserção é removida ou afrouxada; sem `retry`, timeout maior ou espera fixa nova.
- R4: o caso passa 10 de 10 sob carga.

## 3. Critérios de aceite

- CA1 (R1): dado o spec atual, quando roda 10 vezes com `--workers=2` junto de outro spec, então o número de falhas e o passo que falhou ficam registrados (0 falhas também é resultado).
- CA2 (R1, R2): dado `/api/v1/auth/login` ou `/api/v1/students` atrasado em 6 s (prova temporária, não commitada), quando o caso roda, então antes da correção falha e depois passa.
- CA3 (R3): dado o diff, então só o caso citado (e um auxiliar dele, se houver) muda, só com esperas novas; as asserções existentes continuam as mesmas.
- CA4 (R4): dado o caso corrigido, quando roda 10 vezes com `--workers=2` junto de outro spec, com `--retries=0`, então 0 falhas.

A prova na suíte completa é o job de e2e do CI do PR.

## 4. Plano técnico

- Dados: não muda.
- API: não muda.
- Interface: não muda. Telas que este item pode mudar: nenhuma.
- Segurança: não se aplica.
- Arquivos: só `frontend/e2e/alunos.spec.ts`, no caso "Coordenador combina faixas etárias no endereço e limpa os filtros":
  - depois de "Entrar": `page.waitForURL` para fora de `/entrar`, antes do título;
  - ao abrir `/alunos` e depois de marcar "Infantil": registrar `page.waitForResponse` de `GET /api/v1/students` (pelo `pathname`, para não casar com outra rota) antes da ação e aguardar antes de conferir os nomes;
  - depois de cada clique na faixa: `await expect(<caixa>).toBeChecked()`, que só vale depois de a tela redesenhar (a caixa é controlada).
- Reuso: o padrão de espera da #736 (`specs/itens/736-e2e-portal-minhas-informacoes.md`); `open` e `openAllSections` já usados no spec.
- Prova temporária do atraso: `page.addInitScript` no spec, embrulhando o `fetch` para atrasar a URL (como na #736). Não editar `src/mocks/handlers.ts`. No Git Bash, a URL passada por variável vai sem a barra inicial.
- Riscos: se a medição falhar depois da correção, olhar o trace (`npx playwright show-trace`) e corrigir o passo que estourar, ainda só neste caso. Comando de e2e que sair com 75 ou 124 (fila) segue o `AGENTS.md`.

## 5. Tarefas

<!-- Só as tarefas usam caixa de marcar neste arquivo: é por elas que o `maestro` sabe o que falta construir. -->

- [x] T1: medir o spec atual sob carga e reproduzir a falha com os atrasos temporários; para H2, tentar com a CPU lenta (CDP `Emulation.setCPUThrottlingRate`) e registrar se reproduz ou não — cobre CA1, CA2. Prova, de dentro de `frontend/`: `npm run e2e:full -- e2e/alunos.spec.ts e2e/portal-minhas-informacoes.spec.ts --repeat-each=5 --workers=2 --retries=0`, duas vezes (10 execuções do caso); com atraso, `npm run e2e:full -- e2e/alunos.spec.ts -g "faixas etárias" --retries=0` (falha esperada).
- [x] T2: acrescentar as esperas do plano, rodar com os atrasos (passa) e retirá-los — cobre CA2, CA3. Prova: `npm run e2e:full -- e2e/alunos.spec.ts -g "faixas etárias" --retries=0`.
- [x] T3: medir o spec corrigido sob carga e registrar comando e falhas/execuções — cobre CA4. Prova: o primeiro comando da T1, duas vezes; `npm run lint` e `npm run typecheck`.

## 6. Decisões

- D1: esperar o estado em vez de aumentar o prazo do `expect`, que só moveria o limite (mesma linha da #736 e da #927).
- D2: a carga é `alunos.spec.ts` mais `portal-minhas-informacoes.spec.ts` com `--workers=2`, em dois blocos de 5 repetições para caber no tempo máximo, e não a lista de 21 specs da ocorrência, que passaria de 20 minutos. A suíte inteira é do CI (`AGENTS.md`).
- D3: se a medição atual não falhar e a corrida H2 não reproduzir, a espera da caixa marcada entra mesmo assim (é uma asserção a mais, sem custo), e a causa registrada é a demonstrada pelos atrasos (H1).
- D4: H2 não vira mudança de produção: exige dois cliques no intervalo de um redesenho, o que só um robô faz.
- Suposição: a falha original é H1 ou H2; o log não existe. Se o CI voltar a falhar nesse caso, a ocorrência volta à issue.

## Construção

Arquivo alterado: só `frontend/e2e/alunos.spec.ts` (1 arquivo contável; nenhuma tela muda). Provas de dentro de `frontend/`. "Carga" é `npm run e2e:full -- e2e/alunos.spec.ts e2e/portal-minhas-informacoes.spec.ts --repeat-each=5 --workers=2 --retries=0`, duas vezes (10 execuções do caso).

- [T1] Carga com o spec da base: 3 falhas em 10 (2 no primeiro bloco, 1 no segundo), todas no `toHaveURL` do `%2C` (endereço só com uma faixa depois de marcar "Infantil"): H2 reproduzida. Atrasos temporários em cópia do caso (`addInitScript`, depois apagada), `--workers=1`: `/api/v1/auth/login` + 6 s falha no título "Olá, Ana"; `/api/v1/students` + 6 s falha em "Aluno Menor Fictício" (H1); CPU 6x mais lenta (CDP) falha no `%2C` (H2).
- [T2] `alunos.spec.ts`, só no caso citado e no auxiliar `waitStudents`: `waitForURL` depois de "Entrar", resposta de `GET /api/v1/students` ao abrir a lista e depois de marcar "Infantil", `toBeChecked` depois de cada clique na faixa. As três cópias do caso corrigido (login, lista, CPU) passam, 3 de 3. Asserções anteriores iguais.
- [T3] Carga com o spec corrigido: 110 + 110 passam, 0 falhas em 10 execuções do caso. `npm run lint` e `npm run typecheck`: passam.

Testes do item: os acima.
Regressão: não roda nesta fase (`AGENTS.md`); nada em `src/` mudou.
Desvios: os dois blocos de medição da base passaram dos 10 min da ferramenta (espera na fila) e terminaram em segundo plano, aguardados até o fim; as cópias temporárias rodaram também a CPU lenta, além dos atrasos.

## Verificação

### Rodada 1 — OK — 24/12/2026, estado 8e04b16b5fe73e43df5bc1ec1d292ee0bfc27f62

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | Registrado em Construção [T1]: 3 falhas em 10 com o spec da base, no `toHaveURL` do `%2C` |
| CA2 | PASSOU | Cópia temporária do caso (base e corrigido) com 6 s de atraso, `--workers=1 --retries=0`: base falha em "Olá, Ana" (login) e em "Aluno Menor Fictício" (students); corrigido passa nos dois; cópia apagada |
| CA3 | PASSOU | `git diff`: só `e2e/alunos.spec.ts`, 14 linhas acrescentadas (auxiliar `waitStudents` e esperas no caso citado); nenhuma asserção removida ou alterada; sem retry, timeout ou espera fixa |
| CA4 | PASSOU | `e2e:full -- alunos.spec.ts portal-minhas-informacoes.spec.ts --repeat-each=5 --workers=2 --retries=0`, duas vezes: 110 + 110 passam, 0 falhas |

Comandos: `npm run lint`, `typecheck`, `build` passam; `test:estrutura` 960/960; `vitest related e2e/alunos.spec.ts` sem teste ligado; os dois blocos de e2e acima (incluem o spec inteiro da lista de alunos). Visual: nenhuma tela muda; suíte inteira no CI do PR.
Achados: nenhum.

## Entrega

- Muda só o teste e2e `frontend/e2e/alunos.spec.ts` (14 linhas acrescentadas): o caso das faixas etárias no endereço espera o estado (login concluído, resposta de `GET /api/v1/students`, caixa marcada) em vez de depender de um prazo curto. Nenhuma asserção removida ou alterada; sem retry, timeout ou espera fixa.
- Prova: a carga com o spec da base falhava 3 em 10; com o corrigido, 0 em 10 (duas cargas de 110 execuções cada, `alunos.spec.ts` e `portal-minhas-informacoes.spec.ts`, `--repeat-each=5 --workers=2`). Atrasos temporários no login e na lista também passam.
- Decisão: não mexer em produção (H2 exige dois cliques no intervalo de um redesenho, o que só um robô faz); o `AGENTS.md` não pede mudança de tela nem visual.
- Limitação: a causa da falha original no CI não foi vista (o log não existe). Se o caso voltar a falhar no CI, a ocorrência volta à issue.
- Regressão local: não roda nesta fase; a da verificação vale (rodada 1, `OK`). A base `dev` não avançou desde a verificação.
