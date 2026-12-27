# 810 — Teste chargePreview.msw 'trocar vencimento' falha no último dia do mês (lê a data atual)

Origem: issue #810 (técnica, marco Manutenção · Dívida técnica). Branch: `item/810-chargepreview-relogio-fixo`.
Tempos: especificar 4 min · construir 3 min · verificar 10 min (regressão 8) · entregar 1 min

## 1. Objetivo

`frontend/src/mocks/chargePreview.msw.test.ts` lê "hoje" do relógio real. No último dia do mês na unidade, a prévia não traz nenhum dia e `(await preview()).days[0]` fica indefinido. O item fixa o relógio do arquivo para o teste passar em qualquer dia, conforme a regra "Testes e relógio" do `AGENTS.md`.

Fora do escopo: mudar o mock (`handlers.ts`) ou código de produção; migrar outros testes (#693 já mediu); regra de produto.

## 2. Requisitos

- R1: o arquivo de teste fixa o relógio (`Date`) numa data de meio de mês antes de cada caso e o restaura depois (D1).
- R2: o helper `today()` e qualquer outra leitura de data do arquivo usam o relógio fixado, sem ler "hoje" real.
- R3: os casos do arquivo continuam com as mesmas asserções e passam em qualquer dia real.

## 3. Critérios de aceite

- CA1 (R1, R3): dado o relógio real em qualquer dia, inclusive 31 do mês, quando `npx vitest run src/mocks/chargePreview.msw.test.ts` roda, então todos os casos passam.
- CA2 (R1, R2): dado o arquivo, quando se busca `new Date()` sem argumento ou `Date.now`, então não há leitura de "hoje" fora do relógio fixado.
- CA3 (R3): dado o relógio fixado em 31 do mês (prova da regressão, rodada à mão uma vez), quando o teste roda, então passa.

## 4. Plano técnico

- Dados, API, Interface, Segurança: não muda.
- Arquivos: alterar `frontend/src/mocks/chargePreview.msw.test.ts`: `beforeEach` com `vi.useFakeTimers({ toFake: ["Date"] })` e `vi.setSystemTime(new Date("2026-06-10T15:00:00Z"))`; `afterEach(() => vi.useRealTimers())`. O `new Date(...)` com argumento (`endOfMonth`, `generatesOn`) é cálculo, não leitura de hoje; `today()` passa a retornar o relógio fixado (continua valendo, porque `new Date()` agora é fixo).
- Reuso: o mesmo padrão de `charge-reminders.msw.test.ts` (`useFakeTimers({ toFake: ["Date"] })` + `setSystemTime`).
- Riscos: o handler do MSW em `handlers.ts` usa `Date` do mesmo processo, então enxerga o relógio fixo; se algum caso depender de timer real, só `Date` é falsificado (D1).

## 5. Tarefas

- [x] T1: fixar o relógio no arquivo (beforeEach/afterEach) — cobre CA1, CA2 — prova: `cd frontend && npx vitest run src/mocks/chargePreview.msw.test.ts`
- [x] T2: provar o dia crítico: rodar o arquivo uma vez com a data fixada trocada por 2026-05-31 e voltar ao valor final (não commitar a troca) — cobre CA3 — prova: mesmo comando

## 6. Decisões

- D1: fixar em 2026-06-10 às 15:00Z (meio de mês, meio do dia, mesmo dia em UTC e em America/Sao_Paulo) e falsificar só `Date`, como em `charge-reminders.msw.test.ts`; motivo: o MSW e o `fetch` do teste precisam de timers reais. Alternativa descartada: mudar o mock para aceitar o relógio por parâmetro (fora do pedido).
- Suposição: o handler da prévia calcula "hoje" com `Date` no mesmo processo; se usar outro fuso fixo, a data de meio de mês cobre a diferença.

## Construção

- T1 — arquivos: `frontend/src/mocks/chargePreview.msw.test.ts` (beforeEach/afterEach com relógio fixo em 2026-06-10T15:00Z, só `Date`) — prova: `npx vitest run src/mocks/chargePreview.msw.test.ts` → 8 passaram
- T2 — relógio trocado para 2026-05-31T15:00Z só na prova e devolvido a 2026-06-10 — mesmo comando → 8 passaram
Testes do item: `npx vitest run src/mocks/chargePreview.msw.test.ts` → 8 de 8; `npm run lint` e `npm run typecheck` sem erro
Desvios: nenhum

## Verificação

### Rodada 1 — OK — 2026-11-30, estado 733ca113843c42ae4ee88b92a7137a0671379e4f

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `npx vitest run src/mocks/chargePreview.msw.test.ts` 2 vezes: 8 de 8; a data real da máquina é 30/11 (último dia do mês), o dia crítico |
| CA2 | PASSOU | única leitura sem argumento é `today()` (linha 22), que lê o `Date` fixado pelo `beforeEach`; sem `Date.now` |
| CA3 | PASSOU | construção registra a prova com 2026-05-31 (8 de 8); o dia real 30/11 já cobre o caso de borda; valor final 2026-06-10 no diff |

Comandos: `npm run lint` ok; `npm run typecheck` ok; `npm run build` ok; `npm test` 284 arquivos, 3214 testes passaram. Item sem tela: sem e2e nem visual.
Instáveis: nenhum
Achados: nenhum

## Entrega

- O que muda: `frontend/src/mocks/chargePreview.msw.test.ts` fixa só `Date` em 2026-06-10T15:00Z no `beforeEach` e restaura no `afterEach`, como em `charge-reminders.msw.test.ts`. Mock e código de produção não mudam.
- Como foi verificado: rodada 1 OK (8 de 8 no arquivo com o relógio real em 30/11, último dia do mês; prova com 31/05 na construção). Regressão reduzida da verificação: `npm test` 284 arquivos e 3214 testes passaram.
- Decisões: D1 do item (meio de mês, só `Date`, para o MSW e o `fetch` seguirem com timers reais).
- Backlog: a linha da #810 não existia em `specs/backlog.md`; foi incluída em "Manutenção · Dívida técnica" e marcada `feito`.
- Base: `dev` não tinha commits novos ao entregar; sem conflito, sem merge.
- Limitações: nenhuma para este item.
