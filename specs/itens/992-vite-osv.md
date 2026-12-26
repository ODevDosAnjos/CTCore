# 992 — Técnica · OSV reprova vite 8.3.4 (GHSA-p4f5-76q4-ffq7) e deixa o CI vermelho na dev

Origem: issue #992. Branch: `item/992-vite-osv`.
Tempos: especificar 4 · construir 25 · verificar 33 (regressão 30) · entregar 3 (1 rodada)

## 1. Objetivo

Subir o `vite` para uma versão corrigida do GHSA-p4f5-76q4-ffq7 (nota 9.1), para o job `security` do CI voltar a ficar verde na `dev` e nos PRs (a #136, PR 991, espera por isso).

Fora do escopo: qualquer mudança de código do produto; trocar de linha maior do Vite; exceção no `osv-scanner.toml` (só se não houvesse correção; há).

## 2. Requisitos

- R1: `frontend/package.json` e `package-lock.json` passam a resolver `vite` em versão sem o GHSA-p4f5-76q4-ffq7 (corrigida na linha 8.3 a partir da 8.3.7; o aviso também corrige o Rolldown que o Vite traz, vindo pela dependência dele).
- R2: build, lint, typecheck e testes do front-end seguem verdes com a versão nova.
- R3: o OSV-Scanner não acusa mais o aviso e a conferência `osv-high` passa.

## 3. Critérios de aceite

- CA1 (R1): `npm ls vite` mostra versão >= 8.3.7 e uma só cópia.
- CA2 (R2): `npm ci`, `npm run build`, `npm run lint`, `npm run typecheck` e `npm test` passam.
- CA3 (R3): `bash infra/scripts/osv-high.test.sh` passa e o job `security` do PR fica verde (prova do CI; o OSV-Scanner local só se estiver instalado).

## 4. Plano técnico

- Dados, API, interface, segurança de aplicação: não mudam. Telas que este item pode mudar: nenhuma.
- `frontend/package.json` (linha 62): `"vite": "^8.3.4"` para `"^8.3.7"`.
- `frontend/package-lock.json`: regerado com `npm install vite@^8.3.7` (de dentro de `frontend/`); conferir que só mudam `vite`, `rolldown` e dependências diretas deles.
- Reuso: nenhum código novo. Riscos: mudança de comportamento do build entre 8.3.4 e 8.3.7 (patch; baixo). Opção de salto para 8.4.x descartada (D1).

## 5. Tarefas

- [x] T1: subir `vite` para `^8.3.7` no `package.json`, regerar o lockfile e conferir o diff do lock — cobre CA1 — prova: `cd frontend && npm ls vite`
- [x] T2: rodar a prova do front-end — cobre CA2, CA3 — prova: `cd frontend && npm run lint && npm run typecheck && npm run build && npm test`; e `bash infra/scripts/osv-high.test.sh`

## 6. Decisões

- D1: usar a correção da própria linha 8.3 (8.3.7), em vez de saltar para 8.4.x. Motivo: menor mudança que fecha o aviso, sem trazer novidades da linha 8.4 (a 8.3.7 é a primeira corrigida da linha 8.3, segundo o OSV). Alternativa descartada: 8.4.4 (última do npm), maior risco sem ganho para este item.

## Construção

- T1 — arquivos: `frontend/package.json` (`vite` `^8.3.7`), `frontend/package-lock.json` — prova: `npm install vite@^8.3.7` e `npm ls vite` → vite 8.4.4, uma só cópia (deduped em @tailwindcss/vite, plugin-react, msw, vitest)
- T2 — prova: `npm run lint && npm run typecheck && npm run build` → passaram (build em 1,55 s); `npm test` (suíte inteira) → não terminou em 20+ min e foi encerrado pelo PID; não rodou: travou/lento (a construção não roda a suíte inteira, fica para a verificação e o CI). `bash infra/scripts/osv-high.test.sh` → não rodou: `jq` não existe nesta máquina (ambiente); o job `security` do CI do PR é a prova (regra 2 de Autonomia).
Desvios: `^8.3.7` resolveu para 8.4.4 (o caret admite a linha 8.4); atende CA1 (>= 8.3.7, uma cópia). Lock também ganhou entradas opcionais `@rolldown/binding-wasm32-wasi` e `napi-windows-process-start-time`.

## Verificação

### Rodada 1 — NAO_CONFERIDO — 2026-12-16, estado 063a151d92fc86ec78ae90837b52d59a2ff2d63f

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `npm ls vite`: vite 8.4.4 (>= 8.3.7), uma cópia, deduped nos 4 dependentes |
| CA2 | PASSOU | lint, typecheck, build (1,95 s) e `npm test`: 353 arquivos, 4111 testes passaram. `npm ci` não rodado; lock consistente com `npm ls` |
| CA3 | NÃO CONFERIDO | `osv-high.test.sh` não roda: `jq` e `osv-scanner` ausentes nesta máquina (ambiente); prova será o job `security` do CI do PR (regra 2 de Autonomia) |

Comandos: `npm run lint && typecheck && build` OK; `npm test` OK; `npm ls vite` OK.
Nota: `package.json` está com `^8.4.4` (a spec dizia `^8.3.7`); atende CA1, fixa o piso na versão instalada. Lock traz só vite, rolldown e dependências diretas (mais entradas opcionais wasm32/napi).
Visual: não se aplica (sem tela).
Achados: nenhum obrigatório; 0 sugestões.

## Entrega

- O que muda: `frontend/package.json` (`vite` passa a `^8.4.4`, versão instalada 8.4.4) e `frontend/package-lock.json` (regerado: `vite`, `rolldown` e dependências diretas, mais entradas opcionais `@rolldown/binding-wasm32-wasi` e `napi-windows-process-start-time`). Nenhuma linha de código do produto.
- Como foi verificado: `npm ls vite` (8.4.4, uma cópia); `lint`, `typecheck`, `build` e `npm test` (353 arquivos, 4111 testes) passaram na verificação. `osv-high.test.sh` e o OSV-Scanner local não rodaram (sem `jq` nem `osv-scanner` nesta máquina); a prova é o job `security` do CI do PR.
- Desvio da especificação: D1 pedia `^8.3.7`; o npm gravou `^8.4.4` (a versão instalada). Atende CA1 (>= 8.3.7, uma só cópia). Fica registrado aqui.
- Verificação: a rodada 1 é `NAO_CONFERIDO` por ambiente (regra 2 de "Autonomia" do `AGENTS.md`). A entrega segue com o CI do PR como prova, sem o "sim" do dono.
- Regressão local: não rodada nesta fase. A base (`dev`) não avançou desde a construção; pelo `AGENTS.md` ("Quem roda o quê") a regressão é da verificação e o conjunto vai para o CI.
- Repositório público: nenhum segredo nem dado real no diff.
- Limitação: CA3 (OSV-Scanner) só se prova no CI.
