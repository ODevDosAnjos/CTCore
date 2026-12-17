# 965 — Técnica · LessonGenerationIT.createAndRegenerate falha na dev quando há feriado no dia da semana escolhido

Origem: issue #965. Branch: `item/965-teste-aulas-feriado`.
Tempos: especificar 1 · construir 3 · verificar 3 (regressão 2, 1 rodada) · entregar 1

<!-- Fase 2: especificação. Escrita por `especificar`, que grava só as seções 1 a 6. -->

## 1. Objetivo

`LessonGenerationIT.createAndRegenerate` deixa de depender da data da execução: o dia da semana escolhido nunca tem feriado nacional nas aulas geradas, e a `dev` e o CI voltam a ficar verdes.

Fora do escopo: código de produção; migrar os testes da `agenda` para `Clock` fixo (#698).

## 2. Requisitos

- R1: o dia da semana usado por `createAndRegenerate` não é hoje em nenhum fuso e não tem feriado nacional (RN-AGE-09, `Holidays`) entre as 8 aulas geradas.
- R2: a escolha vale para qualquer data de execução, inclusive as que hoje falham (ex.: 15/12/2026).

## 3. Critérios de aceite

- CA1 (R1): dado o banco limpo, quando `LessonGenerationIT` roda hoje, então todos os seus testes passam.
- CA2 (R2): dada a data fixa 15/12/2026 (em que "hoje + 3" é sexta, com 25/12 e 01/01 na janela), quando o dia é escolhido, então ele fica a 2 a 5 dias da data e nenhuma das 8 ocorrências é feriado.

## 4. Plano técnico

- Dados: não muda.
- API: não muda.
- Interface: não muda. Telas que este item pode mudar: nenhuma.
- Segurança: não se aplica.
- Arquivos: só `backend/src/test/java/br/com/ctcore/agenda/LessonGenerationIT.java` (1 arquivo contável).
  - Criar `static int freeWeekday(LocalDate today)`: percorre os deslocamentos 3, 2, 4, 5 e devolve o `getDayOfWeek().getValue()` do primeiro em que `Holidays.between(today.plusDays(k), today.plusDays(LessonGenerator.DAYS))` não tem feriado nesse dia da semana.
  - Em `createAndRegenerate` (linha 168), trocar o cálculo por `freeWeekday(LocalDate.now(ZoneId.of("UTC")))`.
  - Novo `@Test` com `LocalDate.of(2026, 12, 15)` (CA2).
- Reuso: `Holidays.between` (público, mesmo pacote) e `LessonGenerator.DAYS`.
- Riscos: `other = weekday % 7 + 1` pode ter feriado, mas isso não quebra as asserções: a aula de feriado nasce cancelada e conta nas 8 criadas.

## 5. Tarefas

<!-- Só as tarefas usam caixa de marcar neste arquivo: é por elas que o `maestro` sabe o que falta construir. -->

- [x] T1: criar `freeWeekday`, usá-lo em `createAndRegenerate` e acrescentar o teste com 15/12/2026 — cobre CA1, CA2 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=LessonGenerationIT -Djacoco.skip=true`

## 6. Decisões

- D1: deslocamentos 2 a 5 a partir de hoje em UTC (3 primeiro, como hoje). Nenhum deles é hoje em fuso algum, e a conferência por simulação dos feriados de `Holidays` achou ao menos um livre em toda data de 01/12/2026 a 2098. Alternativa descartada: fixar o relógio do teste, que é a #698.
- D2: o `LocalDate.now` já existente continua, só como argumento de `freeWeekday`; o teste novo usa data fixa. Trocar o relógio é a #698.

## Construção

- T1 — arquivos: `backend/src/test/java/br/com/ctcore/agenda/LessonGenerationIT.java` — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=LessonGenerationIT -Djacoco.skip=true` → 5 testes, 0 falhas, BUILD SUCCESS. Antes da correção, o mesmo comando falhava em `createAndRegenerate` (14/12/2026).
Testes do item: o comando de T1 → 5 de 5 passam. Arquivos contáveis: 1.
Regressão: não roda nesta fase.
Desvios: nenhum.

## Verificação

### Rodada 1 — OK — 14/12/2026, estado 7924fb154d9ebf762b80c538cf825ab964341cc4

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `LessonGenerationIT` com Docker: 5 testes, 0 falhas, BUILD SUCCESS, incluindo `createAndRegenerate` |
| CA2 | PASSOU | `freeWeekdaySkipsHolidays` (data fixa 15/12/2026) verde; conferência à parte com `Holidays` compilado: ao menos um dia livre em toda data de 01/12/2026 a 2098 |

Comandos:
- `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=LessonGenerationIT -Djacoco.skip=true` → 5 testes, 0 falhas
- `./backend/mvnw -f backend/pom.xml test` → 207 testes, 0 falhas
- front-end: não tocado, sem item de tela (lint, typecheck, build, e2e e visual não se aplicam)

Achados: nenhum.

## Entrega

- O que muda: `LessonGenerationIT` deixa de depender da data da execução. `createAndRegenerate` usa `freeWeekday(LocalDate.now(UTC))`, que escolhe o primeiro dia da semana entre 2 e 5 dias à frente sem feriado nacional nas 8 ocorrências. Acrescentado o teste `freeWeekdaySkipsHolidays` com a data fixa 15/12/2026. Nenhum código de produção mudou.
- Verificação: rodada 1 `OK` (estado `7924fb15`): `LessonGenerationIT` com Docker, 5 testes verdes; `mvnw test`, 207 testes verdes; front-end sem alteração.
- Decisões: D1 e D2 da especificação (deslocamentos 2 a 5 a partir de hoje em UTC; relógio fixo fica para a #698).
- Limitações: o teste de `createAndRegenerate` continua usando `LocalDate.now` no helper; a troca por relógio fixo é a #698.
- Base `dev` sem avanço desde a construção (`edfd8543`); regressão não repetida.
- Visual: item não muda tela.
- Backlog: o repositório não tem `specs/backlog.md` (AGENTS.md: "Não existe arquivo de backlog"); nada a marcar.
