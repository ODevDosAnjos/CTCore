# 1152 — Técnica: dev vermelha — auditoriaAcoes reprova subscription.price_canceled (#140)

Origem: issue #1152. Branch: `item/1152-dev-acao-preco-cancelado`.
Tempos: especificar 2 · construir 3 · verificar 10 (regressão 8; 1 rodada) · entregar 1

<!-- Fase 2: especificação. Escrita por `especificar`, que grava só as seções 1 a 6. -->

## 1. Objetivo

Deixar a `dev` verde de novo: a ação `subscription.price_canceled`, gravada por `Prices` desde a #140, ganha o texto na auditoria, e `auditoriaAcoes.test.ts` deixa de reprová-la.

Fora do escopo: o nome da ação, o servidor, o teste e a seleção de jobs do CI (`infra/scripts/changed-areas.sh`).

## 2. Requisitos

- R1: a ação `subscription.price_canceled` tem texto em `audit.actions` de `pt-BR.json` (D1).

## 3. Critérios de aceite

- CA1 (R1): dado o código do servidor, quando roda `npx vitest run src/test/auditoriaAcoes.test.ts` (em `frontend/`), então os dois testes passam.
- CA2 (R1): dado o PR do item, quando o CI roda, então o job `frontend` e o `ci-gate` passam (prova só no CI).

## 4. Plano técnico

- Dados: não muda.
- API: não muda.
- Interface: uma chave nova em `frontend/src/i18n/pt-BR.json`, `audit.actions.subscription_price_canceled`, junto de `subscription_price_scheduled`. `AuditTab.tsx` já resolve a chave pelo nome da ação (ponto vira `_`); nenhum componente muda.
- Segurança: não se aplica.
- Reuso: o dicionário `audit.actions` e o teste existentes.
- Riscos: nenhum além dos testes de texto do i18n (maiúsculas como nas chaves vizinhas).

Telas que este item pode mudar: Configurações › Auditoria (só o texto da linha dessa ação; nenhuma referência visual a regerar).

## 5. Tarefas

- [x] T1: acrescentar `"subscription_price_canceled": "Preço Programado da Assinatura Cancelado"` em `audit.actions` — cobre CA1 e CA2 — prova: `npx vitest run src/test/auditoriaAcoes.test.ts src/i18n` (em `frontend/`)

## 6. Decisões

- D1: texto "Preço Programado da Assinatura Cancelado". Segue a tela Preços ("Cancelar preço programado") e o padrão das chaves vizinhas. Alternativa: "Novo Preço da Assinatura Cancelado", no molde de "Novo Preço da Assinatura Agendado", descartada porque sugere que um preço já em vigor foi cancelado.

## Construção

- T1 — arquivos: `frontend/src/i18n/pt-BR.json` (uma chave) — prova: `npx vitest run src/test/auditoriaAcoes.test.ts src/i18n` → 5 arquivos, 13 testes passaram
Testes do item: o comando acima → passou; `npm run lint` e `npm run typecheck` → sem erros
CA2: não rodou nesta fase (prova só no CI do PR)
Desvios: nenhum
Referências visuais: nenhuma
Arquivos contáveis: 1

## Verificação

### Rodada 1 — OK — 25/12/2026, estado c627a4148d2186cd56e1f24019d4f94755d5d2d9

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `npx vitest run src/test/auditoriaAcoes.test.ts` → 2 testes passaram |
| CA2 | NÃO CONFERIDO (só no CI do PR) | prova definida para o CI; não altera o resultado |

Comandos (em `frontend/`):
- `npm run lint`, `npm run typecheck`, `npm run build`, `npm run test:estrutura` → saída 0
- `npx vitest run src/test/auditoriaAcoes.test.ts src/i18n` → 5 arquivos, 13 testes passaram (`vitest related` não se aplica: `src/i18n` é arquivo compartilhado)
- `npm run e2e:full -- auditoria.spec` → 2 passaram (inclui a tela abrindo na moldura)
- `npm run test:visual:docker -- -g "configuracoes-dados-seguranca" --workers=2`, sem atualizar referências → 4 passaram (1440 e 390, claro e escuro)
- Back-end: não tocado, sem testes a rodar

Achados: nenhum

## Entrega

- O que muda: uma chave nova em `audit.actions` de `frontend/src/i18n/pt-BR.json`, `subscription_price_canceled`, com o texto "Preço Programado da Assinatura Cancelado". Nenhum código de produção, teste ou contrato muda.
- Como foi verificado: rodada 1 da verificação, OK (estado `c627a4148d2186cd56e1f24019d4f94755d5d2d9`). `auditoriaAcoes.test.ts` passa (CA1); lint, typecheck, build, test:estrutura, e2e de auditoria e visual da tela de auditoria sem regerar referências, todos verdes. CA2 (CI do PR) é a prova que falta.
- Decisão do agente: texto da ação em D1 (ver "Decisões").
- Limitações: nenhuma. `specs/backlog.md` não existe no repositório (saiu em 11/12/2026), então não há linha de backlog a marcar como `feito`.
