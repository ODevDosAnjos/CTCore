# 736 — Teste instável: e2e portal-minhas-informacoes (portal reduzido a 1024 px) falha sob carga

Origem: issue #736. Branch: `item/736-e2e-portal-minhas-informacoes`.
Tempos: especificar 5 · construir 52 · verificar 28 (regressão 24) · entregar 4

<!-- Fase 2: especificação. Escrita por `especificar`, que grava só as seções 1 a 6. -->

## 1. Objetivo

O `e2e/portal-minhas-informacoes.spec.ts` deixa de falhar sob carga, em especial o caso do portal reduzido a 1024 px, para o CI dos PRs não parar por ele.

Fora do escopo: código de produção e MSW; outros specs; as duas outras ocorrências comentadas na issue (`agenda.spec.ts` "Coordenador abre a Agenda" e `PortalRequestsPage.test.tsx` "RNF-58 CA2"), que são de outros arquivos.

Causa provável (lida no código, a confirmar na T1):

- A falha da issue é o título "Dados pessoais" não aparecer nos 5 s padrão do `expect`. O título só existe depois de a tela carregar os dados (`/portal/info`, em `MyDataTab.tsx`), e o teste dá a essa carga um prazo fixo, que estoura com a máquina carregada.
- Desde a #905 o teste mudou: `openTab` usa `page.goto` (recarga completa no servidor de desenvolvimento), então os 5 s da aba selecionada também cobrem a carga inteira da aplicação.
- Também desde a #905, `login` clica em "Entrar" e o `goto` vem em seguida, sem esperar o login terminar; a navegação pode cancelar o pedido e a sessão não fica gravada.

## 2. Requisitos

- R1: a causa é demonstrada, ou a falha é medida com execuções repetidas, e o resultado fica neste arquivo.
- R2: o teste espera o estado (login concluído, resposta dos dados da tela), não um prazo curto, antes de conferir a tela.
- R3: nenhuma asserção é removida ou afrouxada; sem `retry`, timeout maior ou espera fixa nova.
- R4: o spec passa em execuções repetidas, com uma e com várias em paralelo.

## 3. Critérios de aceite

- CA1 (R1, R2): dado `/portal/info` atrasado em 6 s (prova temporária), quando o spec roda, então antes da correção falha ao não achar o que espera da tela e depois passa.
- CA2 (R1, R2): dado `/auth/login` atrasado em 1 s (prova temporária), quando o spec roda, então antes da correção falha e depois passa. Se antes da correção passar, a hipótese do login é registrada como descartada.
- CA3 (R3): dado o diff, então só muda a preparação (`login`, `openTab` e o caso do endereço antigo, se precisar); as asserções são as mesmas.
- CA4 (R4): dado o spec corrigido, quando roda 10 repetições (60 execuções) com `--workers=1` e outras 10 com `--workers=4`, com `--retries=0`, então 0 falhas, com os números registrados.

A prova na suíte completa é o job de e2e do CI do PR.

## 4. Plano técnico

- Dados: não muda.
- API: não muda.
- Interface: não muda. Telas que este item pode mudar: nenhuma.
- Segurança: não se aplica.
- Arquivos: só `frontend/e2e/portal-minhas-informacoes.spec.ts`.
  - `login`: depois do clique, esperar a saída de `/entrar` (`await expect(page).not.toHaveURL(/\/entrar/)`).
  - `openTab`: registrar `page.waitForResponse` de `/api/v1/portal/info` antes do `goto` e aguardá-la depois; o MSW responde pelo service worker, e a resposta é visível ao Playwright (conferir na T1). O limite passa a ser o do teste (60 s, já existente), sem prazo novo.
  - O caso "o endereço antigo leva a Meus dados" tem o mesmo `goto` seguido do título: aplicar a mesma espera.
- Prova temporária do atraso (não commitada): `page.addInitScript` no próprio spec, embrulhando o `fetch` para atrasar a URL, como na #927. Não editar `src/mocks/handlers.ts`.
- Riscos: se o atraso não reproduzir o sintoma, ou a medição falhar depois da correção, olhar o trace (`npx playwright show-trace`; recarga do Vite por otimização de dependências é candidata) e corrigir o passo que estourar, ainda só no spec. Comando de e2e que sair com 75 ou 124 (fila) segue o `AGENTS.md`.

## 5. Tarefas

<!-- Só as tarefas usam caixa de marcar neste arquivo: é por elas que o `maestro` sabe o que falta construir. -->

- [x] T1: com os atrasos temporários, reproduzir a falha no spec atual e registrar o passo que estoura — cobre CA1, CA2. Prova, de dentro de `frontend/`: `npm run e2e:full -- e2e/portal-minhas-informacoes.spec.ts --retries=0` (falha esperada).
- [x] T2: corrigir `login` e `openTab`, rodar de novo com os atrasos (passa) e retirá-los — cobre CA1, CA2, CA3. Prova: o mesmo comando.
- [x] T3: medir a estabilidade e registrar comando, condição e falhas/execuções — cobre CA4. Prova: `npm run e2e:full -- e2e/portal-minhas-informacoes.spec.ts --repeat-each=10 --workers=1 --retries=0` e o mesmo com `--workers=4`; `npm run lint` e `npm run typecheck`.

## 6. Decisões

- D1: esperar o estado em vez de aumentar o prazo do `expect`, que só moveria o limite (mesma linha da #927).
- D2: a medição não roda a suíte e2e inteira, que é só do CI (`AGENTS.md`); repete o spec do item e usa o job de e2e do PR como prova na suíte.
- D3 (suposição): a falha original, anterior à #905, é a lentidão da carga dos dados. O log dela não está no repositório. Se o CI voltar a falhar, a ocorrência volta à issue.

## Construção

Arquivo alterado: só `frontend/e2e/portal-minhas-informacoes.spec.ts` (1 arquivo contável; nenhuma tela muda). Provas de dentro de `frontend/`, todas com `npm run e2e:full -- e2e/portal-minhas-informacoes.spec.ts --retries=0`. O arquivo tem 8 casos (4 por largura), não 6.

- [T1] Prova temporária com `page.addInitScript` atrasando o `fetch` (`SLOW_URL`, `SLOW_MS`), retirada depois. Antes da correção: `portal/info` + 6 s, 8 falhas em 8, título "Dados Pessoais" não encontrado em 5 s (o sintoma da issue); `auth/login` + 1 s, 8 falhas em 8 (aba "Meus Dados" não encontrada ou URL sem o redirecionamento). As duas hipóteses confirmadas. No Git Bash, `SLOW_URL` vai sem a barra inicial (senão vira caminho do Windows e o atraso não vale).
- [T2] `login` espera sair de `/entrar`; `waitInfo` espera a resposta de `GET /api/v1/portal/info` em cada passo que a pede. Depois: `portal/info` + 6 s, 8 passam; `auth/login` + 1 s, 8 passam. Asserções iguais.
- [T3] `--repeat-each=10 --workers=4`: 80 execuções, 0 falhas (10,2 min). `--repeat-each=5 --workers=1`, duas vezes: 40 + 40 execuções, 0 falhas (3,1 e 2,6 min). `npm run lint` e `npm run typecheck`: passam.

Regressão: nada em `src/` mudou, então não há `vitest related`; a suíte e2e inteira é do CI.

Desvios:

- `waitInfo` também em "Salvar", na troca de aluno, em "Conceder" e em "Sim, revogar", além de `login`, `openTab` e do endereço antigo: com o atraso de 6 s, a recarga depois de salvar estourava o mesmo prazo de 5 s (4 falhas em 8 só com a correção do plano). É só espera; nenhuma asserção mudou.
- `page.waitForURL` no `login`, em vez de `expect(...).not.toHaveURL`: o `expect` manteria o prazo curto de 5 s.
- Medição com `--workers=1` em dois blocos de 5 repetições, para caber no tempo máximo.

## Verificação

### Rodada 1 — OK — 9accde5b7bad6d2f8d6d31a2770dd5ff79025286

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `portal/info` + 6 s: spec da base falha 8 de 8 (título "Dados Pessoais" não achado em 5 s); spec corrigido passa 8 de 8. |
| CA2 | PASSOU | `auth/login` + 1 s: spec da base falha 8 de 8; spec corrigido passa 8 de 8. |
| CA3 | PASSOU | Diff só envolve ações em `waitInfo` e acrescenta `waitForURL` no `login`; nenhuma asserção mudou, sem retry, timeout ou espera fixa nova. |
| CA4 | PASSOU | `--retries=0`: `--workers=4` 40 + 40 execuções e `--workers=1` 40 + 40 execuções (dois blocos de `--repeat-each=5` cada), 0 falhas. |

Comandos (de dentro de `frontend/`):

- `npm run lint`, `npm run typecheck`, `npm run build`: passam.
- `npm run test:estrutura`: 45 arquivos, 963 testes, passam.
- `vitest related`: não se aplica (nada em `src/` mudou). Visual: não se aplica (nenhuma tela muda).
- `npm run e2e:full -- e2e/portal-minhas-informacoes.spec.ts --retries=0 --repeat-each=5 --workers=4` e `--workers=1`, duas vezes cada: 160 passam.
- CA1 e CA2: cópias temporárias do spec (base e corrigido) com atraso no `fetch` por `addInitScript`, apagadas depois.

Achados obrigatórios: nenhum.

Sugestão: o CA4 fala em 60 execuções, mas o arquivo tem 8 casos (80 por 10 repetições); já anotado em "Construção".

Resultado: `OK`.

## Entrega

O que muda: `frontend/e2e/portal-minhas-informacoes.spec.ts` espera o estado antes de conferir a tela. `login` espera sair de `/entrar` (`waitForURL`); `waitInfo` espera a resposta de `GET /api/v1/portal/info` em cada passo que a pede (aba Meus Dados, endereço antigo, salvar, troca de aluno, conceder, revogar). Asserções iguais; sem retry, timeout maior ou espera fixa nova.

Prova: com `/portal/info` atrasado em 6 s, o spec da base falhava 8 de 8 (o sintoma da issue) e o corrigido passa 8 de 8; com `/auth/login` atrasado em 1 s, a base falha 8 de 8 e o corrigido passa 8 de 8. Medição com `--retries=0`: 160 execuções, 0 falhas (`--workers=4` e `--workers=1`).

Regressão local: não rodada na entrega. Pelo "Quem roda o quê" do `AGENTS.md`, a regressão reduzida é da verificação (rodada 1, OK) e a prova do conjunto é o CI do PR. A base `origin/dev` avançou 1 commit (`a2e33b76`, #697, sem arquivo em comum com este item); será trazida com `git merge origin/dev` depois do commit do item.

Limitação: a falha original, anterior à #905, não tem log no repositório (D3 do plano). Se o CI voltar a falhar nesse spec, a ocorrência volta à issue #736.
