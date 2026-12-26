# 882 — Técnica · EnrollmentIT falha no verify do CI: linha em account_link sobra dos StaffUsers*IT

Origem: issue #882 (back-end, técnica; marco Sprint 11 · Pagamentos online), aberta pelo dono pela regra 6 da Autonomia; o PR #881 (item #102) fica parado até ela entrar na `dev`. Branch: `item/882-limpeza-staffusers-its`.
Tempos: especificar 4 · construir 9 · verificar 11 (regressão 8; 1 rodada) · entregar 3

## 1. Objetivo

Devolver a `dev` ao verde no job `backend` sem mascarar: os ITs que deixam linha em `account_link` ligada a uma conta `*.example` passam a limpar o que criaram depois de cada teste, e o `EnrollmentIT` deixa de quebrar no `@AfterEach` (`delete from account` viola `account_link_account_id_fkey`). Destrava o PR #881.

Fora do escopo: a migração geral dos ITs com limpeza por `delete` para `truncate ... cascade` (é a #701); mudar a limpeza da vítima (`EnrollmentIT.clean` e os outros ITs com `delete from account`); código de produção.

## 2. Requisitos

- R1: `StaffBase`, a base dos seis `StaffUsers*IT` (`Appointment`, `Deactivate`, `Invite`, `Isolation`, `List`, `Units`), limpa também depois de cada teste (`truncateCascade(adminJdbc(), "organization", "account")` no `@AfterEach`), sem deixar linha em `account_link` nem em `account`.
- R2: `UnitBase`, a outra base que cria `account_link` com conta `*.example` e limpa só no `@BeforeEach`, recebe a mesma limpeza no `@AfterEach` (D1).
- R3: nenhum retry, `@RepeatedTest`, timeout, ordem fixa de execução ou `delete` frouxo; nenhuma asserção enfraquecida; a limpeza do `EnrollmentIT` não muda (D2).
- R4: a ordem que reprova hoje na `dev` passa depois da correção.

## 3. Critérios de aceite

- CA1 (R1, R4): dado o branch corrigido, quando roda `-Dit.test=StaffUsersAppointmentIT,StaffUsersIsolationIT,StaffUsersUnitsIT,StaffUsersDeactivateIT,EnrollmentIT -Dfailsafe.runOrder=alphabetical` (os `staff.*` antes de `student.EnrollmentIT`), então 23 testes, 0 falhas, 0 erros. Antes da correção, o mesmo comando dá 10 erros `account_link_account_id_fkey` em `EnrollmentIT.clean` (medição do dono na `dev` `556d0588`, repetida no T1).
- CA2 (R2, R4): dado o branch corrigido, quando roda `-Dit.test=UnitListIT,SettingsOverviewIT,EnrollmentIT -Dfailsafe.runOrder=alphabetical` (os `organization.*` antes), então 0 falhas e 0 erros. A linha de base do T1 registra se essa ordem reprova hoje; se não reprovar, a mudança do R2 é preventiva e fica anotada assim.
- CA3 (R1, R2): dado o branch corrigido, quando termina qualquer teste de uma classe que herda de `StaffBase` ou `UnitBase`, então não sobra linha em `account_link` nem em `account` (garantido pelo `truncateCascade` no `@AfterEach`; conferido pelo CA1 e CA2, em que a vítima apaga `account` sem erro).
- CA4 (R3): o diff só toca `StaffBase.java` e `UnitBase.java`; não traz retry, repetição, timeout, `runOrder` fixo nem mudança em `EnrollmentIT` ou em outra vítima.

## 4. Plano técnico

- Causa (medida pelo dono na `dev` limpa, `556d0588`): `StaffBase.cleanDatabase` só tem `@BeforeEach`; cada `StaffUsers*IT` termina com `account_link` apontando para uma conta `*@synthetic.example` (`StaffBase.member`, e inserts diretos em `StaffUsersDeactivateIT` e `StaffUsersInviteIT`). O próximo IT que limpa com `delete from account where email like '%.example'` (`EnrollmentIT.clean`, linha 42) quebra no `account_link_account_id_fkey`. Não é um `StaffUsers*IT` só: a sobra vem da base comum, por isso a correção é nela. A busca por ITs com `insert into account_link` e sem `@AfterEach` achou só `StaffBase` e `UnitBase` (`UnitBase.addAdministrator`, usado por `UnitListIT` e `SettingsOverviewIT`), o mesmo padrão já citado na #621.
- Dados, API, interface, segurança e produção: não mudam.
- Arquivos a alterar (vistos):
  - `backend/src/test/java/br/com/ctcore/staff/StaffBase.java`: método `cleanDatabase()` ganha `@org.junit.jupiter.api.AfterEach` junto do `@BeforeEach`.
  - `backend/src/test/java/br/com/ctcore/organization/UnitBase.java`: método `cleanDatabase()` ganha `@AfterEach` (import de `org.junit.jupiter.api.AfterEach`).
- Reuso: `PostgresIT.truncateCascade` (já usado no `@BeforeEach` das duas bases); o padrão `@BeforeEach` + `@AfterEach` no mesmo método é o da #621 (`TeacherAccessRemovalIT`).
- Riscos: o `truncateCascade` no `@AfterEach` só repete a limpeza do `@BeforeEach`, e os ITs rodam em sequência no mesmo processo. Outra sobra ainda não vista pode aparecer em outra ordem do CI; se aparecer, é registrada nesta issue enquanto aberta ou na #701.

## 5. Tarefas

- [x] T1: medir antes de corrigir, no branch sem mudança (igual à `dev` `556d0588`), as duas ordens, e anotar o resultado na Construção — não cobre critério sozinho: é a medição "antes" que a issue pede e a linha de base do CA1 e CA2 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=StaffUsersAppointmentIT,StaffUsersIsolationIT,StaffUsersUnitsIT,StaffUsersDeactivateIT,EnrollmentIT -Dfailsafe.runOrder=alphabetical -Djacoco.skip=true` (espera 10 erros) e o mesmo com `-Dit.test=UnitListIT,SettingsOverviewIT,EnrollmentIT`
- [x] T2: `@AfterEach` no `cleanDatabase()` de `StaffBase` — cobre CA1, CA3 — prova: o primeiro comando do T1
- [x] T3: `@AfterEach` no `cleanDatabase()` de `UnitBase` — cobre CA2, CA3 — prova: o segundo comando do T1
- [x] T4: conferir o diff contra o CA4 — cobre CA4 — prova: `git diff --stat dev` e leitura do diff

## 6. Decisões

- D1: corrigir também a `UnitBase`, que tem o mesmo padrão (cria `account_link` com conta `*.example` e limpa só antes), como a #621 fez com os outros ITs de professor: deixá-la é esperar a próxima ordem do failsafe. Alternativa descartada: só a `StaffBase` (resolve o run de hoje, deixa uma fonte igual).
- D2: corrigir na base (`StaffBase`), e não em cada `StaffUsers*IT`: a issue pede achar "qual dos `StaffUsers*IT`" deixa a sobra, e a leitura mostra que todos deixam, porque a limpeza é da base comum; um `@AfterEach` nela cobre os seis. A vítima (`EnrollmentIT`) não muda, como a issue pede. Alternativa descartada: `@AfterEach` em cada um dos seis ITs (seis cópias da mesma linha).
- D3: a prova é a ordem direcionada do dono, antes e depois; o `verify` completo é do CI (AGENTS.md, "Quem roda o quê"), e o CI do PR vale como prova (regra 2 da Autonomia).
- Suposição: `-Dfailsafe.runOrder=alphabetical` reproduz local como na medição do dono; se o T1 não reproduzir, registra "NÃO CONFERIDO (falha só no CI)" com as execuções locais, e o critério passa a ser o CI do PR.

## Construção

- T1 — sem mudança de código (branch igual à `dev` `556d0588`) — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=StaffUsersAppointmentIT,StaffUsersIsolationIT,StaffUsersUnitsIT,StaffUsersDeactivateIT,EnrollmentIT -Dfailsafe.runOrder=alphabetical -Djacoco.skip=true` → reproduziu: 23 testes, 10 erros, todos em `EnrollmentIT` (`delete from account where email like '%.example'` viola `account_link_account_id_fkey`); o mesmo com `-Dit.test=UnitListIT,SettingsOverviewIT,EnrollmentIT` → 22 testes, 0 falhas, 0 erros (essa ordem não reprova hoje: a mudança do R2 é preventiva).
- T2 — `backend/src/test/java/br/com/ctcore/staff/StaffBase.java` (`@AfterEach` no `cleanDatabase()`) — prova: primeiro comando do T1 → 23 testes, 0 falhas, 0 erros, BUILD SUCCESS.
- T3 — `backend/src/test/java/br/com/ctcore/organization/UnitBase.java` (`@AfterEach` e import) — prova: segundo comando do T1 → 22 testes, 0 falhas, 0 erros, BUILD SUCCESS.
- T4 — prova: `git diff --stat dev` → só `UnitBase.java` (+2) e `StaffBase.java` (+1); sem retry, repetição, timeout, `runOrder` fixo nem mudança em `EnrollmentIT`.
Testes do item: os dois comandos do T1 (acima, verdes) e `-Dit.test=StaffUsersInviteIT,StaffUsersListIT` (os outros dois que herdam de `StaffBase`) → 10 testes, 0 falhas, 0 erros. Regressão: não roda na construção (AGENTS.md, "Quem roda o quê").
Desvios: nenhum.
Referências visuais: nenhuma (item sem tela).
Não é do item: nada.

## Verificação

### Rodada 1 — OK — 10/12/2026, estado 5e22aef47a36e8cb88b9c8021638652ae50fb612

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `verify ... -Dit.test=StaffUsersAppointmentIT,StaffUsersIsolationIT,StaffUsersUnitsIT,StaffUsersDeactivateIT,EnrollmentIT -Dfailsafe.runOrder=alphabetical` → 23 testes, 0 falhas, 0 erros, BUILD SUCCESS (`EnrollmentIT` 10/10 depois dos `staff.*`). Linha de base "antes" (10 erros) é a do T1 e da issue, mesma ordem na `dev` `556d0588` |
| CA2 | PASSOU | `-Dit.test=UnitListIT,SettingsOverviewIT,EnrollmentIT` na mesma ordem → 22 testes, 0 falhas, 0 erros. Mudança preventiva (a ordem não reprovava antes, T1) |
| CA3 | PASSOU | `truncateCascade(adminJdbc(), "organization", "account")` agora também no `@AfterEach` das duas bases (diff); CA1 e CA2 mostram a vítima apagando `account` sem erro; todas as 18 subclasses das duas bases mais `EnrollmentIT` em ordem alfabética → 110 testes, 0 falhas, 0 erros |
| CA4 | PASSOU | `git diff --stat 556d0588 <TREE>`: só `UnitBase.java` (+2: import e `@AfterEach`), `StaffBase.java` (+1: `@AfterEach`) e este arquivo; sem retry, repetição, timeout, `runOrder` fixo, nem mudança em `EnrollmentIT` |

Comandos (todos com `-Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dfailsafe.runOrder=alphabetical -Djacoco.skip=true`):
- CA1 → 23 testes, 0 falhas, 0 erros, BUILD SUCCESS
- CA2 → 22 testes, 0 falhas, 0 erros, BUILD SUCCESS
- ITs alterados pelo item (todas as subclasses de `StaffBase` e `UnitBase`: `LastChangeIT`, `SettingsOverviewIT`, `Unit*IT` (10), `StaffUsers*IT` (6), mais `EnrollmentIT`) → 110 testes, 0 falhas, 0 erros, BUILD SUCCESS
- `./backend/mvnw -f backend/pom.xml test` → 197 testes, 0 falhas, 0 erros, BUILD SUCCESS
- Front-end: não tocado; visual e e2e: item sem tela. `verify` completo com JaCoCo: só no CI.

Achados:
- sugestão, especificação, plano técnico ("usado por `UnitListIT` e `SettingsOverviewIT`") — a `UnitBase` tem 12 subclasses, não 2; a mudança vale para todas. Rodadas aqui sem falha (110 testes verdes); só a descrição está estreita.

Instáveis: nenhum.

## Entrega

- O que muda: `cleanDatabase()` das bases `StaffBase` e `UnitBase` (`truncate ... cascade` de `organization` e `account`) passa a rodar também no `@AfterEach`, além do `@BeforeEach`, para o IT que cria `account_link` com conta `*.example` não deixar a linha para o `EnrollmentIT`. Duas linhas e um import no back-end; nenhum teste de produto muda.
- Verificação: rodada 1 OK (estado `5e22aef4`). Ordem alfabética reproduzida no local (10 erros antes, 0 depois); 110 testes dos ITs de `StaffBase` e `UnitBase` mais `EnrollmentIT` verdes; `mvnw test` 197 verdes. `verify` completo com JaCoCo fica para o CI.
- Decisões: corrigir na base (D1, D2 da especificação), não em cada IT.
- Regressão local: a base da `dev` não avançou desde a verificação, então não foi rodada de novo.
- Limitações: a reprodução depende de `-Dfailsafe.runOrder=alphabetical`; na ordem padrão o problema não aparecia local.
