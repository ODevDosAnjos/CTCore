# 1118 — Técnica: test:estrutura não roda a régua de textos nem o tom das situações

Origem: issue #1118. Branch: `item/1118-estrutura-textos-tom`.
Tempos: especificar 3 · construir 4 · verificar 11 (regressão 10, 1 rodada) · entregar 4

## 1. Objetivo

Fazer a verificação local pegar o que o CI pegou em #925, #139 e #145: texto fora da régua R9, situação sem tom e e2e que lista o menu. Vale para os agentes que verificam os próximos itens.

Fora do escopo: código do produto, testes novos, mudança no CI, no `vitest related` ou nos testes que já existem.

## 2. Requisitos

- R1: `npm run test:estrutura` roda os testes de `frontend/src/i18n` e `frontend/src/components/ui/status-tone.test.ts`, além dos que já roda.
- R2: a regra de verificação do `AGENTS.md` manda rodar o e2e das telas que listam o menu quando o menu muda.

## 3. Critérios de aceite

- CA1 (R1): dado a base atual, quando rodar `npm run test:estrutura` em `frontend/`, então passa e a lista de arquivos inclui `src/i18n/textos.test.ts`, os demais `src/i18n/*.test.ts` e `src/components/ui/status-tone.test.ts`.
- CA2 (R2): dado um item que muda o menu (itens, ordem, nomes ou permissões), quando a verificação lê "Quem roda o quê" no `AGENTS.md`, então encontra os specs a rodar pelo nome e o comando (D2).

## 4. Plano técnico

- Dados, API, interface, segurança: não mudam. Telas que este item pode mudar: nenhuma.
- `frontend/package.json`, script `test:estrutura`: acrescentar `src/i18n src/components/ui/status-tone.test.ts` à lista do `vitest run`.
- `frontend/README.md`, linha da tabela "Testes de estrutura": citar também a régua de textos e o tom das situações.
- `AGENTS.md`, parágrafo "Quem roda o quê", depois do e2e do spec da tela: uma frase com a regra de D2. Não mexer nas demais regras.
- Reuso: os testes já existem; nenhum código novo.
- Riscos: `test:estrutura` fica mais lento (os 5 arquivos acrescentados levaram 9 s na base atual, todos verdes).

## 5. Tarefas

- [x] T1: acrescentar os dois caminhos ao `test:estrutura` e atualizar a linha do `frontend/README.md` — cobre CA1 — prova: `cd frontend && npm run test:estrutura -- --reporter=verbose` (passa e mostra `src/i18n/textos.test.ts` e `status-tone.test.ts`)
- [x] T2: escrever a regra do e2e do menu no `AGENTS.md` — cobre CA2 — prova: conferência de que `git diff AGENTS.md` só acrescenta a frase e de que os specs citados existem em `frontend/e2e/`

## 6. Decisões

- D1: incluir a pasta `src/i18n` inteira (textos, tom, i18n e funções fora da 1.0), não só `textos.test.ts`. É o que a issue pede e cobre teste novo da pasta sem editar o script. Alternativa descartada: listar arquivo a arquivo.
- D2: "telas que listam o menu" são os specs que conferem os itens do menu lateral ou da barra do portal: `plataforma.spec.ts`, `menu-lateral.spec.ts`, `menu-permissoes.spec.ts`, `portal-barra.spec.ts` e `professor-moldura.spec.ts`. A regra os cita pelo nome, com o comando `npm run e2e:full -- <os cinco>`. Alternativa descartada: regra sem nomes ("os specs que listam o menu"), que deixaria cada agente adivinhar; e incluir `moldura-fixa.spec.ts`, que só confere que o menu permanece na tela.
- Suposição: os cinco specs são todos os que comparam itens do menu (achados por busca em `frontend/e2e`). Se faltar um, acrescenta-se o nome à frase.

## Construção

- T1 — arquivos: frontend/package.json, frontend/README.md — prova: `npm run test:estrutura -- --reporter=verbose` → 994 passaram, com src/i18n (textos, tone, i18n, funcoesFora1) e status-tone.test.ts na lista (89 s)
- T2 — arquivos: AGENTS.md — prova: diff só acrescenta a frase; os cinco specs existem em frontend/e2e/
Testes do item: `npm run test:estrutura` → 994 passaram; `npm run lint` e `npm run typecheck` → sem erros
Desvios: nenhum

## Verificação

### Rodada 1 — OK — 25/12/2026, estado 489df42e0c4c9e0f9c8d69d25d8804d586997668

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `npm run test:estrutura -- --reporter=verbose` → 50 arquivos, 994 testes passaram; a saída mostra `src/i18n/{textos,tone,i18n,funcoesFora1}.test.ts` e `status-tone.test.ts` |
| CA2 | PASSOU | "Quem roda o quê" no `AGENTS.md` cita os cinco specs de D2 e `npm run e2e:full -- ...`; os cinco existem em `frontend/e2e/`; o diff só acrescenta a frase |

Comandos (em `frontend/`): `test:estrutura` passou (90 s); `lint`, `typecheck` e `build` sem erros. `vitest related`: nenhum arquivo de código mudou; chamado com `package.json`, ele dispara a suíte inteira (proibida no local), por isso foi encerrado sem resultado, e a suíte é do `test:cov` do CI. Sem tela nem menu alterados: e2e e visual não se aplicam. Back-end não tocado.

Achados:
- sugestão, código, `frontend/README.md`, linha "Testes de estrutura" — diz "menos de 1 min", e a execução levou 90 s nesta máquina; ajustar o texto.

## Entrega

- O que muda: `npm run test:estrutura` passa a rodar `src/i18n` e `src/components/ui/status-tone.test.ts` (régua de textos R9 e tom das situações), a linha do `frontend/README.md` cita isso, e o `AGENTS.md` ganha uma frase em "Quem roda o quê" mandando rodar os cinco specs que listam o menu quando o menu muda.
- Verificação: rodada 1 `OK` (estado 489df42e), CA1 e CA2 passaram; detalhes na seção Verificação.
- Decisões: D1 (pasta `src/i18n` inteira) e D2 (os cinco specs de menu) em "Decisões".
- Base: `origin/dev` avançou um commit (#407, `9a5b1348`) depois da reserva; trazido por merge comum, sem conflito. A regressão local não foi rodada de novo porto da regra "Quem roda o quê" (a regressão reduzida é da verificação; o CI do PR prova o conjunto).
- Limitação: nenhuma tela ou menu mudou no código do produto, então o visual e o e2e não se aplicam nesta entrega; o e2e dos cinco specs fica para quando um item mudar o menu.
- Sugestão não aplicada: `frontend/README.md` diz "menos de 1 min" para `test:estrutura`, e a execução levou 90 s.
