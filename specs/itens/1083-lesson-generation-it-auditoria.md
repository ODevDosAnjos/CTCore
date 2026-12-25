# 1083 — Teste instável: LessonGenerationIT.generates lê a auditoria fora de ordem no CI

Origem: issue #1083. Branch: `item/1083-lesson-generation-it-auditoria`.
Tempos: especificar 1 · construir 11 · verificar 6 (regressão 2; 1 rodada) · entregar 1

<!-- Fase 2: especificação. Escrita por `especificar`, que grava só as seções 1 a 6. -->

## 1. Objetivo

`LessonGenerationIT.generates` passa a ter o mesmo resultado qualquer que seja a ordem em que o banco devolve as linhas de auditoria, e o CI dos PRs para de falhar por ele.

Fora do escopo: código de produção e migrações; outros testes, inclusive `AgendaEventIT` (D2).

Causa (lida no código): o teste herda de `AgendaBase`, cujo `Clock` é fixo, e o `AuditService` grava `occurred_at` com esse relógio; os dois registros `lesson.generated` têm o mesmo `occurred_at`. O desempate do teste é por `ctid`, que é a posição física da linha e não a ordem de inserção: o PostgreSQL pode gravar a segunda linha numa posição anterior (espaço livre em outra página de `audit_log`, tabela compartilhada entre os ITs). No CI do #1082 veio primeiro o registro do dia seguinte (`"created": 1`). `audit_log` não tem coluna de sequência (`id` é UUID aleatório), então não há ordem de inserção a consultar.

## 2. Requisitos

- R1: as conferências de auditoria do `generates` não dependem da ordem das linhas.
- R2: o teste continua exigindo exatamente dois registros, os dois com ator `SYSTEM` e origem `DAILY_JOB`, um com `created` 16 e outro com 1, sem retry nem aumento de timeout.

## 3. Critérios de aceite

- CA1 (R1): dado os dois registros com o mesmo `occurred_at`, quando a consulta os devolve em qualquer das duas ordens (`order by ctid` ou `order by ctid desc`), então o `generates` passa (hoje: com o registro de `created` 1 primeiro, falha como no CI).
- CA2 (R2): dado o código commitado, quando `LessonGenerationIT` roda, então todos os casos passam e a asserção compara o conjunto completo dos dois registros (ator, `created` e origem), de modo que registro a mais, a menos ou com outro valor reprova.

## 4. Plano técnico

- Dados: não muda.
- API: não muda.
- Interface: não muda. Telas que este item pode mudar: nenhuma.
- Segurança: não se aplica.
- Arquivos: só `backend/src/test/java/br/com/ctcore/agenda/LessonGenerationIT.java`, método `generates`, bloco "Um registro por execução que criou aulas" (1 arquivo contável). Trocar a consulta e as três asserções por:

  ```java
  List<String> audits = adminJdbc().queryForList("select concat_ws('|', actor_type, after_data->>'created', after_data->>'origin') from audit_log "
          + "where organization_id = ? and action = 'lesson.generated'", String.class, t.orgId());
  assertThat(audits).containsExactlyInAnyOrder("SYSTEM|16|DAILY_JOB", "SYSTEM|1|DAILY_JOB");
  ```

- Reuso: `containsExactlyInAnyOrder` do AssertJ, já usado no mesmo arquivo. Os imports `List` e `Map` continuam em uso.
- Riscos: nenhum em produção.

## 5. Tarefas

<!-- Só as tarefas usam caixa de marcar neste arquivo: é por elas que o `maestro` sabe o que falta construir. -->

- [x] T1: conferir a auditoria do `generates` sem depender de ordem — cobre CA1, CA2. Prova de CA1, temporária e não commitada: acrescentar `order by ctid desc` à consulta antiga (falha com `"created": 1`, como no CI) e à nova (passa). Prova de CA2, com o Docker ativo: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=LessonGenerationIT -Djacoco.skip=true`.

## 6. Decisões

- D1: comparar o conjunto dos registros, sem ordem. Alternativas descartadas: ordenar por `after_data->>'created'` (ordena pelo próprio valor conferido e dá mais código); avançar o relógio entre as gerações (o `generates` chama o gerador com o instante por parâmetro, mas o `occurred_at` vem do bean `Clock`, que teria de virar mutável para todos os ITs de `AgendaBase`); coluna de sequência em `audit_log` (migração de produção só para um teste, com o relógio real não há esse empate).
- D2: `AgendaEventIT.updateDeleteAndVisibility` (linha 119) ordena só por `occurred_at` com o mesmo relógio fixo e tem a mesma fragilidade em tese. Fica fora: não há falha medida e a issue cita só o `LessonGenerationIT.generates`. Se falhar no CI, vira issue própria.
- Suposição: a inversão do `ctid` é a causa da falha do CI por dedução (com `occurred_at` igual, é o único desempate da consulta); o log do CI não mostra o `ctid`. Se estiver errada, a comparação sem ordem continua válida para a mensagem observada, porque o teste exige os dois valores, em qualquer posição.

## Construção

- T1 — arquivos: `backend/src/test/java/br/com/ctcore/agenda/LessonGenerationIT.java` (método `generates`) — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=LessonGenerationIT -Djacoco.skip=true` → consulta antiga com `ctid desc` (temporária): falha em `generates` com `"created": 1`, como no CI; consulta nova com `order by ctid desc` (temporária): 5 de 5; código final (sem `ctid`): 5 de 5.
Testes do item: `LessonGenerationIT` → 5 testes, 0 falhas, 0 erros. `lint` e `typecheck` do front não se aplicam (só muda um teste Java, compilado pelo comando acima).
Desvios: nenhum no código. Numa execução intermediária, sobre o código ainda sem a mudança (edição que não se aplicou), `noClassDay` deu `CannotGetJdbcConnectionException` ("Failed to obtain JDBC Connection") uma vez; é outro método, fora do bloco alterado, e não se repetiu nas duas execuções seguintes.

## Verificação

### Rodada 1 — OK — 25/12/2026, estado 3670f0428bab73f9a79d041db67603b42005d706

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | Em cópia da árvore fora do repositório, só o `generates`: consulta nova com `order by ctid desc` → 1 teste, 0 falhas; consulta antiga com `order by ctid desc` → falha na linha 85 com `"created": 1`, como no CI. A ordem natural passa na execução do código final (5 de 5). |
| CA2 | PASSOU | `LessonGenerationIT` no código final → 5 testes, 0 falhas, 0 erros. `containsExactlyInAnyOrder("SYSTEM\|16\|DAILY_JOB", "SYSTEM\|1\|DAILY_JOB")` compara o conjunto completo (ator, `created`, origem). |

Comandos:
- `./backend/mvnw -f backend/pom.xml test` → 244 testes, 0 falhas, 0 erros, BUILD SUCCESS.
- `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=LessonGenerationIT -Djacoco.skip=true` → 5/5, BUILD SUCCESS.
- O mesmo comando com `-Dit.test=LessonGenerationIT#generates` na cópia temporária (CA1), duas vezes; cópia apagada.
- Front-end não tocado: `lint`, `typecheck`, `build`, testes e visual do front não se aplicam.

Instáveis: nenhum nesta rodada. O `CannotGetJdbcConnectionException` de `noClassDay` anotado em "Construção" não se repetiu na execução da classe.

Achados: nenhum. Especificação confere com a issue (sem retry e sem aumento de timeout); o diff só toca o bloco previsto.

## Entrega

- Muda só `LessonGenerationIT.generates`: a checagem da auditoria passa a comparar o conjunto completo com `containsExactlyInAnyOrder`, sem depender da ordem de leitura (`order by ctid`) que o CI não garantia.
- Verificado: `LessonGenerationIT` 5/5 no código final; o `generates` isolado passou com a consulta nova e falhou com a antiga, reproduzindo o CI.
- Regressão local não rodou nesta fase (regra de "Quem roda o quê": a prova do conjunto é o CI do PR, já com a base `dev` trazida por merge).
- Sem decisões de produto. Limitação: o `CannotGetJdbcConnectionException` de `noClassDay` visto uma vez na construção não se repetiu; fora do bloco alterado.
