# 1040 — Teste instável: ITs de agenda falham quando a execução cruza a meia-noite de São Paulo

Origem: issue #1040. Branch: `item/1040-its-agenda-meia-noite`.
Tempos: especificar 4 · construir 11 · verificar 5 (regressão 3) · entregar 2

<!-- Fase 2: especificação. Escrita por `especificar`, que grava só as seções 1 a 6. -->

## 1. Objetivo

Os ITs de agenda deixam de ler o relógio real: o teste e o servidor passam a usar o mesmo `Clock` fixo, e o resultado não depende mais do dia nem da hora em que o CI roda.

Fora do escopo: código de produção; ITs fora do pacote `br.com.ctcore.agenda` (a migração geral é a #693); `AgendaRulesTest`, `HolidaysTest`, `LessonWriteTest` e `RecessMigrationIT`, que não dependem do relógio da aplicação.

Causa (lida no código): cada classe calcula `TODAY = LocalDate.now(America/Sao_Paulo)` uma vez, na carga da classe, e o servidor lê o bean `Clock` (`Clock.systemUTC()`) a cada pedido. Passada a meia-noite de São Paulo, `TODAY` vira ontem e a API responde 400 "o início não pode ficar no passado".

## 2. Requisitos

- R1: todo IT que estende `AgendaBase` roda com o `Clock` da aplicação fixo, e toda data de "hoje" do teste sai desse mesmo instante.
- R2: nenhum desses ITs lê o relógio real nem o do banco para decidir data: sem `now()` do Java e sem `now()`/`current_date` do SQL em valor que o teste compara ou que o código compara com o `Clock`.
- R3: nenhum caso de teste é removido, desligado ou afrouxado.

## 3. Critérios de aceite

- CA1 (R1): dado o `Clock` fixo em 16/06/2027 12:00 de São Paulo, quando rodam `NoClassDayWriteIT.holiday` e `RecessIT.tomorrowAndToday` em qualquer dia e hora reais, então passam (hoje: 400 se a execução cruza a meia-noite).
- CA2 (R1, R2): dado o pacote `agenda` de teste, quando se busca `\.now\(\)|\.now\(ZoneId|current_date|now\(\) -` nos ITs que estendem `AgendaBase`, então sobram só os `current_date` das inserções que a row-level security recusa (`AgendaLessonAdhocIT`, `LessonGenerationIT`, `NoClassDayWriteIT`), em que a data não importa.
- CA3 (R3): dado os ITs listados no plano, quando rodam, então todos passam, com a mesma quantidade de casos de antes.

A virada do dia não é reproduzida local: o `Clock` fixo (CA1 e CA2) é a prova.

## 4. Plano técnico

- Dados: não muda. API: não muda. Interface: não muda. Telas que este item pode mudar: nenhuma. Segurança: não se aplica.
- Arquivos, todos em `backend/src/test/java/br/com/ctcore/agenda/`:
  - `AgendaBase.java`: `@TestConfiguration` aninhada com `@Bean @Primary Clock agendaClock()` = `Clock.fixed(NOW, ZoneOffset.UTC)`, o mesmo padrão de `identity/AuthBase` e `GraduationRegistrationIT`; `static final Instant NOW = Instant.parse("2027-06-16T15:00:00Z")` e `static final LocalDate TODAY = LocalDate.ofInstant(NOW, ZoneId.of("America/Sao_Paulo"))`.
  - Remover o `TODAY` próprio de `NoClassDayBase`, `AgendaIT`, `AgendaLessonIT`, `AgendaLessonAdhocIT`, `AgendaLessonCancelIT` e `AgendaLessonEditIT`.
  - `AgendaLessonIT.substituteWindow`: `LocalDate.now(zone)` e o de `Pacific/Kiritimati` viram `LocalDate.ofInstant(NOW, zona)`.
  - `AgendaLessonEditIT.generatorKeepsMovedLesson`: `Instant.now()` vira `NOW`.
  - `LessonGenerationIT`: nas linhas com `LocalDate.now(...)` (Kiritimati, Pago_Pago, `freeWeekday`, aula passada), derivar de `NOW`; `lesson_date > current_date` passa a receber `TODAY` como parâmetro. O `NOW` próprio da classe, se colidir com o da base, é renomeado.
  - `RecessIT.createsAndNotifies`: `scheduled_for = now() - interval '1 minute'` passa a receber `NOW` menos 1 minuto como parâmetro. Com o `now()` do banco, o teste quebraria quando a data real passasse de 16/06/2027, porque o job compara com o `Clock`.
- Reuso: bean `Clock` de `config/ClockConfig`, já injetado em toda a agenda, nos avisos e na criação de turma.
- Riscos:
  - `AgendaLessonIT` e `HolidayDaysIT` têm `@MockitoSpyBean Clock clock` e passam a espiar o relógio fixo; os `doReturn` continuam valendo. Se o Spring escolher o bean `clock` pelo nome do campo em vez do `@Primary`, os casos com horário forçado falham; nesse caso usar `@MockitoSpyBean(name = "agendaClock")`.
  - Nome de bean diferente de `clock`, para não colidir com o de `ClockConfig`.
  - Caso que hoje dependa sem querer da data real falha na primeira execução: corrigir a data do teste, sem tocar em produção. Se a falha mostrar defeito de produção, devolver para ajuste.

## 5. Tarefas

<!-- Só as tarefas usam caixa de marcar neste arquivo: é por elas que o `maestro` sabe o que falta construir. -->

- [x] T1: `Clock` fixo, `NOW` e `TODAY` na `AgendaBase`; remover os `TODAY` próprios e trocar as leituras de relógio listadas no plano — cobre CA1, CA2. Prova: a busca do CA2.
- [x] T2: rodar os ITs do pacote — cobre CA1, CA3. Prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test='Agenda*IT,NoClassDay*IT,RecessIT,HolidayDaysIT,LessonGenerationIT' -Djacoco.skip=true` verde.

## 6. Decisões

- D1: relógio na `AgendaBase`, um lugar só, em vez de um por classe. Inclui `LessonGenerationIT`, que a issue não nomeia mas lê o relógio real do mesmo jeito.
- D2: data literal (quarta, 16/06/2027, meio-dia em São Paulo), não "hoje ao meio-dia": a regra "Testes e relógio" proíbe o teste ler hoje. A janela de 56 dias a partir dela não tem feriado nacional de `Holidays`, e meio-dia deixa a aula de 00:00 encerrada e a de 23:58 por terminar.

## Construção

- T1: `AgendaBase` (`Clock` fixo, `NOW`, `TODAY`), `NoClassDayBase`, `AgendaIT`, `AgendaLessonIT`, `AgendaLessonAdhocIT`, `AgendaLessonCancelIT`, `AgendaLessonEditIT`, `LessonGenerationIT` e `RecessIT`. Prova: a busca do CA2 só acha os três `current_date` das inserções recusadas pela RLS (o `RecessMigrationIT` não estende `AgendaBase`).
- T2: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test='Agenda*IT,NoClassDay*IT,RecessIT,HolidayDaysIT,LessonGenerationIT' -Djacoco.skip=true` → 62 testes, 0 falhas, 0 pulados. `lint` e `typecheck` não se aplicam: nada no front-end.
- Desvios: a classe `@TestConfiguration` aninhada na base não é detectada sozinha (a primeira execução usou o relógio real e deu 17 falhas); precisou de `@Import(AgendaBase.FixedClock.class)`, como no `GraduationRegistrationIT`. Os `@MockitoSpyBean Clock` não precisaram de nome. O `NOW` próprio do `LessonGenerationIT` virou `RUN_AT`.
- Arquivos contáveis: 9.

## Verificação

### Rodada 1 — OK — 0012acf108050e99041505be08d0531b220738e0

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `NoClassDayWriteIT` 7/7 e `RecessIT` 4/4 verdes. O relógio fixo está de fato no servidor: `RecessIT.createsAndNotifies` faz o job enviar um aviso agendado para `NOW` - 1 min (2027), o que o relógio real não faria. A virada do dia não foi reproduzida, como a especificação prevê. |
| CA2 | PASSOU | A busca no pacote `agenda` só acha, nos ITs que estendem `AgendaBase`, os três `current_date` das inserções recusadas pela RLS (`AgendaLessonAdhocIT:269`, `LessonGenerationIT:126`, `NoClassDayWriteIT:207`). Os demais achados são do `RecessMigrationIT`, que não estende a base. Nenhum `.now(` no pacote. |
| CA3 | PASSOU | 62 testes dos 12 ITs, 0 falhas, 0 pulados; o diff não remove, desliga nem afrouxa caso ou asserção. |

Comandos:

- `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test='Agenda*IT,NoClassDay*IT,RecessIT,HolidayDaysIT,LessonGenerationIT' -Djacoco.skip=true` → 62 testes, 0 falhas, `BUILD SUCCESS` (93 s).
- `./backend/mvnw -f backend/pom.xml test` → 225 testes, 0 falhas, `BUILD SUCCESS` (47 s).
- Front-end, e2e e visual não se aplicam: o diff só tem testes do back-end.

Especificação contra a issue: o "Pronto quando" (Clock fixo nesses ITs) está em R1. Sem achado de especificação. Diff restrito a testes; o código de produção da agenda não decide data por `now()` do banco, então a data fixa de 2027 não cria falha futura nesses ITs.

Achados obrigatórios: nenhum. Sugestões: nenhuma.

Resultado: `OK`.

## Entrega

Os ITs de agenda passam a rodar com um `Clock` fixo (16/06/2027, 12:00 de São Paulo), o mesmo para o teste e para o servidor, e deixam de falhar quando a execução cruza a meia-noite. Só testes do back-end; produção, API e telas não mudam.

Verificação: 62 ITs de agenda e 225 testes rápidos do back-end, sem falha. A virada do dia não foi reproduzida local: o relógio fixo é a prova.

Decisões: o relógio fica num lugar só (`AgendaBase`), incluído o `LessonGenerationIT`; a data é literal, não "hoje ao meio-dia".

Limitação: ITs fora do pacote `agenda` ficam para a #693.

Closes #1040
