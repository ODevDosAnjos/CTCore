# 814 — Security do CI reprova na dev: cross-spawn e react-router com avisos novos

Origem: issue #814 (marco Manutenção · Dívida técnica, etiquetas `front-end`, `técnica`). Branch: `item/814-dependencias-security`.
Tempos: especificar 2 · construir 8 · verificar 11 (regressão 9) · entregar 2 (1 rodada)

## 1. Objetivo

Fazer o job `security` do CI (OSV-Scanner, nota 7 ou mais) voltar a passar na `dev`, atualizando no front-end as dependências com avisos novos e tirando o ignore sem uso de `osv-scanner.toml`.

Fora do escopo: migrar para react-router 8, mudar o ignore do Spring ou qualquer código do produto.

## 2. Requisitos

- R1: `cross-spawn` (via eslint) sai da faixa afetada pelo GHSA-ghv9-86vm-4v8m: versão resolvida no lockfile >= 7.1.0 (D1).
- R2: `react-router` sai da faixa afetada pelos GHSA-2rq8-3rm6-2w8f e GHSA-qhgm-jj2j-75wj: versão resolvida >= 7.18.5 (D2).
- R3: `osv-scanner.toml` não traz o ignore `GHSA-fc5q-39xc-vjpf` sem uso (D3).
- R4: `lint`, `typecheck`, `build` e `npm test` do front-end continuam verdes.

## 3. Critérios de aceite

- CA1 (R1): dado o `frontend/package-lock.json`, quando `npm ls cross-spawn`, então só aparece versão >= 7.1.0.
- CA2 (R2): quando `npm ls react-router`, então a versão é >= 7.18.5 e menor que 8.
- CA3 (R3): `osv-scanner.toml` não contém `GHSA-fc5q-39xc-vjpf` e o log do scanner não mostra "unused ignores".
- CA4 (R4): `npm run lint`, `typecheck`, `build` e `test` terminam sem erro.
- CA5 (R1, R2): o job `security` do PR fica verde.

## 4. Plano técnico

- Dados, API, Interface: não mudam.
- Segurança: só atualização de dependências corrigidas; sem ignore novo, pois existem versões corrigidas compatíveis.
- Arquivos: `frontend/package-lock.json` (resolução de `cross-spawn` e `react-router`); `frontend/package.json` (subir o piso de `react-router` para `^7.18.5`); `osv-scanner.toml` (remover o bloco do picomatch e o comentário dele).
- Reuso: `npm update` dentro da faixa já declarada; sem `overrides`, porque o eslint aceita `^7.0.6`.
- Riscos: patch do react-router mudar comportamento (visto por `npm test` e e2e do CI); se o scanner ainda acusar picomatch, o ignore volta (ver D3).

## 5. Tarefas

- [x] T1: em `frontend/`, `npm update cross-spawn react-router` e ajustar o piso de `react-router` em `package.json` — cobre CA1, CA2 — prova: `npm ls cross-spawn react-router`
- [x] T2: remover de `osv-scanner.toml` o ignore `GHSA-fc5q-39xc-vjpf` — cobre CA3 — prova: `grep -c fc5q osv-scanner.toml` dá 0
- [x] T3: rodar `npm run lint && npm run typecheck && npm run build && npm test` — cobre CA4 — prova: o mesmo comando
- [x] T4: conferir os avisos localmente se houver `osv-scanner`; senão aceitar o CI do PR — cobre CA5 — prova: `gh pr checks <PR>` com `security` verde

## 6. Decisões

- D1: atualizar `cross-spawn` pelo lockfile, sem `overrides`: a faixa `^7.0.6` do eslint já aceita a 7.1.x. Alternativa descartada: override fixo, que ficaria esquecido.
- D2: ficar em react-router 7.18.x (7.18.7 é a última), por ser correção de patch. Alternativa descartada: 8.5.1, migração de versão maior fora do item.
- D3: o aviso diz que o ignore do picomatch não é mais usado, então sai. Suposição: se o picomatch voltar a ser acusado no CI após a atualização, o ignore é restaurado com o motivo, e isso é registrado na construção.
- Suposição: o CI vale como prova do `security` (AGENTS.md, Autonomia 2) caso o `osv-scanner` não exista na máquina.

## Construção

- T1 — arquivos: `frontend/package.json` (piso `^7.18.5`), `frontend/package-lock.json` — prova: `npm ls cross-spawn react-router` → cross-spawn 7.1.2, react-router 7.18.7
- T2 — arquivos: `osv-scanner.toml` (bloco e comentário do picomatch removidos) — prova: `grep -c fc5q osv-scanner.toml` → 0
- T3 — prova: `npm run lint && npm run typecheck && npm run build && npm test` → exit 0; 284 arquivos, 3216 testes passando
- T4 — `osv-scanner` não existe nesta máquina; não rodou, aceito o CI do PR como prova (AGENTS.md, Autonomia 2). `security` verde fica para o CI.
Testes do item: os da T3 acima, todos verdes.
Desvios: nenhum.

## Verificação

### Rodada 1 — OK — 2026-12-01, estado ba578cb7dece7f812db549535a10c4cc5588f1b6

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `npm ls cross-spawn` → 7.1.2 (via eslint) |
| CA2 | PASSOU | `npm ls react-router` → 7.18.7; `package.json` piso `^7.18.5` |
| CA3 | PASSOU | `grep -c fc5q osv-scanner.toml` → 0; diff remove bloco e comentário. "unused ignores" só confirmável no CI |
| CA4 | PASSOU | `npm run lint && typecheck && build && npm test` → exit 0; 284 arquivos, 3216 testes |
| CA5 | NÃO CONFERIDO (falha só no CI) | `osv-scanner` não existe na máquina; vale o `security` do PR (AGENTS.md, Autonomia 2) |

Comandos: os acima, todos verdes. Item sem tela: sem e2e de tela nem visual.
Instáveis: nenhum.
Achados: nenhum.

## Entrega

- Muda: `frontend/package.json` e `frontend/package-lock.json` (piso `^7.18.5` do react-router, que traz cross-spawn 7.1.2 pela cadeia do eslint) e `osv-scanner.toml` (sai o bloco e o comentário do picomatch, que deixavam o scanner sem o aviso antigo).
- Verificado: `lint`, `typecheck`, `build` e `npm test` verdes na rodada 1 (284 arquivos, 3216 testes). A `dev` não avançou desde a verificação, então a regressão não foi repetida.
- Limitação: o `osv-scanner` não roda nesta máquina. A prova de que o aviso sumiu e de que o `ci-gate` fica verde é o job `security` do PR (CA5).
- Decisões: nenhuma além das da especificação.
- Backlog: o #814 não tem linha em `specs/backlog.md` (o marco "Manutenção · Dívida técnica" não é listado ali), então não há linha para marcar como feito.
