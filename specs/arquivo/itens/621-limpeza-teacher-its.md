# 621 — Técnica · StudentListIT falha no verify do CI: linha em teacher sobra de outro IT

Origem: issue #621 (back-end, técnica), com o comentário do dono de 10/12/2026 ("Voltou e agora bloqueia o CI", PR #877 parado pela regra 6 da Autonomia). Branch: `item/621-limpeza-teacher-its`.
Tempos: especificar 5 · construir 10 · verificar 8 (regressão 7) · entregar 1

## 1. Objetivo

Devolver a `dev` ao verde no job `backend` sem mascarar: os ITs que deixam linha em `teacher` ligada a uma conta passam a limpar o que criaram, e o `PortalRequestControllerIT.refuse` deixa de contar auditoria de outro IT. Destrava o PR #877 (item #99), parado até a `dev` ficar verde nessa ordem.

Fora do escopo: a migração geral dos ITs com limpeza por `delete` para `truncate ... cascade` (é a #701); mudar a limpeza das vítimas (`AuthBase`, `AccountIT`, `StudentListIT` e os outros ~40 ITs com `delete from account`); código de produção.

## 2. Requisitos

- R1: `TeacherAccessRemovalIT`, `TeacherManagementIT` e `TeacherManagementIsolationIT`, os únicos ITs que criam `teacher` com `account_id` e limpam só no `@BeforeEach`, também limpam depois de cada teste (`truncateCascade(adminJdbc(), "organization", "account")` no `@AfterEach`), sem deixar linha em `teacher` nem em `account` (D1, D2).
- R2: `PortalRequestControllerIT.refuse` confere a auditoria de recusa com motivo `NO_VACANCY` só do pedido do próprio teste (`entity_id` = o pedido recusado), sem contar a auditoria deixada pelo `PortalRequestSwitchIT`; a asserção continua provando ação, motivo e quantidade 1 (D3).
- R3: nenhum retry, `@RepeatedTest`, timeout, ordem fixa de execução ou `delete` frouxo; nenhuma asserção enfraquecida; a limpeza das vítimas não muda (D2).
- R4: as ordens que reprovam hoje na `dev` passam depois da correção.

## 3. Critérios de aceite

- CA1 (R1, R4): dado o branch corrigido, quando roda `-Dit.test=TeacherAccessRemovalIT,AuthRoutesIT -Dfailsafe.runOrder=reversealphabetical` (o removedor antes), então 25 testes, 0 falhas, 0 erros. Antes da correção, o mesmo comando dá 18 erros `teacher_account_id_fkey` (medição do T1).
- CA2 (R1, R4): dado o branch corrigido, quando roda `TeacherManagementIT` e, depois, `TeacherManagementIsolationIT`, cada um seguido de `AuthRoutesIT` em ordem `reversealphabetical`, então 0 falhas e 0 erros.
- CA3 (R2, R4): dado o branch corrigido, quando roda `-Dit.test=PortalRequestSwitchIT,PortalRequestControllerIT -Dfailsafe.runOrder=reversealphabetical` (o Switch antes), então 0 falhas; antes da correção, `refuse` falha com `expected: 1 but was: 2` (medição do T1).
- CA4 (R1): dado o branch corrigido, quando termina qualquer teste dos três ITs do R1, então `select count(*) from teacher` e `select count(*) from account` dão 0 (garantido pelo `truncateCascade` no `@AfterEach`; conferido pelo CA1 e CA2, em que a vítima apaga `account` sem erro).
- CA5 (R3): o diff só toca os quatro arquivos de teste do plano; não traz retry, repetição, timeout, `runOrder` fixo nem mudança em `AuthBase`, `AccountIT` ou `StudentListIT`; a asserção do R2 continua com `isEqualTo(1)`.

## 4. Plano técnico

- Causa (medida pelo dono na `dev` limpa, `24a43075`): `TeacherAccessRemovalIT` limpa só no `@BeforeEach` e termina com `teacher.account_id` apontando para uma conta. O próximo IT que limpa com `delete from account` (`AuthBase.baseClean`, `AccountIT.clean`, `StudentListIT.clean` e outros) quebra no `teacher_account_id_fkey`. O failsafe usa a ordem padrão (`filesystem`), que muda de máquina para máquina: por isso a falha aparece no CI e não sempre no local. A leitura dos ITs que inserem `teacher` com conta achou o mesmo padrão em `TeacherManagementIT` e `TeacherManagementIsolationIT`; os demais (`AgendaBase`, `AnnouncementBase`, `Enrollment*IT`, `StudentRecordIT`, `PortalTermBase` via `EnrollmentFixtures.clean`, `TeacherHomeIT`, `AccountDataExportIT`, `AccountProfileIT`, `TeacherWriteIT`) já apagam `teacher` no `@AfterEach`; `AgeRangeIT` e `PortalScheduleIT` criam professor sem conta. `UnitBase` e `StaffBase` limpam só no `@BeforeEach`, mas não criam `teacher`.
- Segunda falha do mesmo run: `PortalRequestControllerIT.refuse`, linha 147, conta `audit_log where action = 'portal_request.refused' and reason_code = 'NO_VACANCY'` na tabela inteira. `PortalRequestSwitchIT` (linha 104) também recusa com `NO_VACANCY`, e `PortalRequestBase.cleanRequests` não apaga `audit_log`; quando o Switch roda antes, a contagem dá 2.
- Dados, API, interface, segurança e produção: não mudam.
- Arquivos a alterar (todos vistos):
  - `backend/src/test/java/br/com/ctcore/teacher/TeacherAccessRemovalIT.java`: método `clean()` com `@BeforeEach` e `@AfterEach` (ou um segundo método `@AfterEach` chamando o mesmo `truncateCascade`).
  - `backend/src/test/java/br/com/ctcore/teacher/TeacherManagementIT.java`: o mesmo no `@BeforeEach` da linha 26.
  - `backend/src/test/java/br/com/ctcore/teacher/TeacherManagementIsolationIT.java`: o mesmo no `@BeforeEach` da linha 24.
  - `backend/src/test/java/br/com/ctcore/student/PortalRequestControllerIT.java`, método `refuse`, linha 147: acrescentar `and entity_id = ?` com `w.openId()` à contagem.
- Reuso: `PostgresIT.truncateCascade` (já desliga o gatilho de `audit_log` durante a limpeza); o padrão `@BeforeEach` + `@AfterEach` no mesmo método já existe em `TeacherHomeIT` (linhas 45 e 46).
- Riscos: o `truncateCascade` no `@AfterEach` apaga dados de outros ITs que ainda estejam no banco; não há problema, porque os ITs rodam em sequência no mesmo processo e a limpeza já é a mesma do `@BeforeEach`. Outra sobra ainda não vista pode aparecer em outra ordem do CI; se aparecer, é registrada nesta issue enquanto aberta ou na #701, que remove a dependência pelo lado das vítimas.

## 5. Tarefas

- [x] T1: medir antes de corrigir, no branch sem mudança (igual à `dev` `24a43075`), as duas ordens que reprovam, e anotar o resultado na Construção — não cobre critério sozinho: é a medição que a regra da issue pede e a linha de base dos CA1 e CA3 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=TeacherAccessRemovalIT,AuthRoutesIT -Dfailsafe.runOrder=reversealphabetical -Djacoco.skip=true` (espera 18 erros) e o mesmo com `-Dit.test=PortalRequestSwitchIT,PortalRequestControllerIT` (espera `refuse` vermelho)
- [x] T2: `@AfterEach` com `truncateCascade(adminJdbc(), "organization", "account")` em `TeacherAccessRemovalIT`, `TeacherManagementIT` e `TeacherManagementIsolationIT` — cobre CA1, CA2, CA4 — prova: o comando do T1 com `-Dit.test=TeacherAccessRemovalIT,AuthRoutesIT`, depois `-Dit.test=TeacherManagementIT,AuthRoutesIT` e `-Dit.test=TeacherManagementIsolationIT,AuthRoutesIT`, todos com `-Dfailsafe.runOrder=reversealphabetical`
- [x] T3: em `PortalRequestControllerIT.refuse`, restringir a contagem da linha 147 ao pedido do teste (`and entity_id = ?`, `w.openId()`) — cobre CA3 — prova: o comando do T1 com `-Dit.test=PortalRequestSwitchIT,PortalRequestControllerIT -Dfailsafe.runOrder=reversealphabetical`
- [x] T4: conferir o diff contra o CA5 (só os quatro arquivos, sem retry, repetição, timeout, `runOrder` fixo nem mudança nas vítimas) — cobre CA5 — prova: `git diff --stat dev` e leitura do diff

## 6. Decisões

- D1: corrigir quem deixa a sobra (os três ITs de professor), como pede o texto da issue, e não só o `TeacherAccessRemovalIT` citado no comentário: a leitura achou o mesmo padrão nos outros dois, e deixá-los seria esperar a próxima ordem do failsafe. Alternativa descartada: só o `TeacherAccessRemovalIT` (resolve o run de hoje, deixa duas fontes iguais).
- D2: não mexer na limpeza das vítimas (`AuthBase`, `AccountIT`, `StudentListIT`). O comentário permite "e/ou", mas trocar a vítima esconderia o IT que deixa sobra (a issue proíbe mascarar) e é o trabalho da #701, que migra os ~40 ITs com `delete from account` de uma vez. Alternativa descartada: trocar `AuthBase.baseClean` por `truncateCascade` (um arquivo, mas só uma das vítimas).
- D3: o `PortalRequestControllerIT.refuse` entra no item porque é a outra falha do mesmo run que mantém a `dev` vermelha (comentário do dono); a correção é restringir a contagem ao pedido do teste, como já faz a linha 146 (`auditsOf`). Alternativa descartada: apagar `audit_log` no `PortalRequestBase` (limpeza por `delete` em teste, contrária à regra "Testes e banco").
- D4: a medição da regra da issue ("rodar o `verify` completo na `dev`") fica pela prova direcionada do dono na `dev` limpa (`24a43075`, 18 erros) mais o T1; o `verify` completo é do CI (AGENTS.md, "Quem roda o quê"), e o CI do PR vale como prova (regra 2 da Autonomia, item de teste instável). Alternativa descartada: rodar o `verify` completo local em duas ordens (a ordem `filesystem` do CI não se reproduz no Windows).
- Suposição: a ordem `reversealphabetical` reproduz a falha como no comentário do dono; se o T1 não reproduzir, o T1 registra "NÃO CONFERIDO (falha só no CI)" com as execuções locais, e o critério passa a ser o CI do PR.

## Construção

- T1 — arquivos: nenhum (medição no branch sem mudança, igual à `dev` `24a43075`) — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=TeacherAccessRemovalIT,AuthRoutesIT -Dfailsafe.runOrder=reversealphabetical -Djacoco.skip=true` → `TeacherAccessRemovalIT` 7/7 e `AuthRoutesIT` 18 erros (`delete from account` viola `teacher_account_id_fkey`), total 25 testes, 18 erros, BUILD FAILURE; o mesmo com `-Dit.test=PortalRequestSwitchIT,PortalRequestControllerIT` → Switch 2/2, `PortalRequestControllerIT.refuse` falha (`expected: 1`, contagem 2), total 7 testes, 1 falha. As duas ordens reproduzem local; a suposição do "NÃO CONFERIDO" não foi necessária.
- T2 — arquivos: `backend/src/test/java/br/com/ctcore/teacher/TeacherAccessRemovalIT.java`, `TeacherManagementIT.java`, `TeacherManagementIsolationIT.java` (`@AfterEach` no mesmo método `clean()` do `@BeforeEach`, padrão de `TeacherHomeIT`) — prova: o comando do T1 com `-Dfailsafe.runOrder=reversealphabetical` e `-Dit.test=TeacherAccessRemovalIT,AuthRoutesIT` → 25 testes, 0 falhas, 0 erros; `TeacherManagementIT,AuthRoutesIT` → 23 testes, 0/0; `TeacherManagementIsolationIT,AuthRoutesIT` → 22 testes, 0/0 (nos três, o IT de professor rodou antes do `AuthRoutesIT`).
- T3 — arquivos: `backend/src/test/java/br/com/ctcore/student/PortalRequestControllerIT.java` (contagem com `and entity_id = ?`, `w.openId()`, ainda `isEqualTo(1)`) — prova: `-Dit.test=PortalRequestSwitchIT,PortalRequestControllerIT -Dfailsafe.runOrder=reversealphabetical` → Switch antes, 7 testes, 0 falhas, 0 erros.
- T4 — prova: `git diff --stat dev` → só os 4 arquivos de teste, 7 inserções e 1 remoção; busca de `retry|Repeated|Timeout|runOrder|TestMethodOrder` nas linhas acrescentadas → nada; `AuthBase`, `AccountIT` e `StudentListIT` sem mudança.
Testes do item: os quatro comandos do T2 e T3 acima → todos BUILD SUCCESS, 0 falhas, 0 erros. A regressão (`mvnw test`, `verify` completo) não roda nesta fase (AGENTS.md, "Quem roda o quê").
Desvios: nenhum.
Referências visuais: nenhuma (item só de back-end).
Não é do item: nada.

## Verificação

### Rodada 1 — OK — 10/12/2026, estado a67aa2de342f1b38dc17d15678ad77682fa965ef

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `-Dit.test=TeacherAccessRemovalIT,AuthRoutesIT -Dfailsafe.runOrder=reversealphabetical` → removedor rodou antes; 7 + 18 = 25 testes, 0 falhas, 0 erros, BUILD SUCCESS (linha de base do T1: 18 erros) |
| CA2 | PASSOU | `TeacherManagementIT,AuthRoutesIT` → 23 testes, 0/0; `TeacherManagementIsolationIT,AuthRoutesIT` → 22 testes, 0/0; nos dois, o IT de professor rodou antes do `AuthRoutesIT` |
| CA3 | PASSOU | `-Dit.test=PortalRequestSwitchIT,PortalRequestControllerIT -Dfailsafe.runOrder=reversealphabetical` → Switch antes; 7 testes, 0 falhas (linha de base do T1: `refuse` com 2) |
| CA4 | PASSOU | `@AfterEach` no mesmo `clean()` com `truncateCascade(adminJdbc(), "organization", "account")` nos três ITs (diff); a vítima `AuthRoutesIT` apaga `account` sem erro depois deles (CA1, CA2) |
| CA5 | PASSOU | `git diff --stat` da base `24a43075` → só os 4 arquivos de teste e o arquivo do item; sem retry, repetição, timeout, `runOrder` fixo; `AuthBase`, `AccountIT`, `StudentListIT` sem mudança; asserção continua `isEqualTo(1)`, agora com `and entity_id = ?` |

Comandos:
- `./backend/mvnw -B -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=<par> -Dfailsafe.runOrder=reversealphabetical -Djacoco.skip=true` para os quatro pares acima → os quatro BUILD SUCCESS, 0 falhas, 0 erros.
- `./backend/mvnw -B -f backend/pom.xml test` → 195 testes, 0 falhas, 0 erros, BUILD SUCCESS.
- Front-end, e2e e visual: não se aplicam (item só de testes do back-end, sem tela). `verify` completo com JaCoCo: só no CI (AGENTS.md, "Quem roda o quê").
Especificação contra o card: o card pede corrigir quem deixa a sobra, sem retry nem `delete` frouxo, e medir antes; R1–R3 cobrem isso, o T1 registra a medição e a D4 explica o `verify` completo pelo CI. Sem achado.
Achados: nenhum.
Instáveis: nenhum.

## Entrega

- O que muda: `@AfterEach` com `truncateCascade(adminJdbc(), "organization", "account")` no mesmo método `clean()` do `@BeforeEach` em `TeacherAccessRemovalIT`, `TeacherManagementIT` e `TeacherManagementIsolationIT`; em `PortalRequestControllerIT.refuse`, a contagem de auditoria de recusa com `NO_VACANCY` passa a filtrar por `entity_id` do pedido do teste. Nada de produção, dados, API ou contrato.
- Verificação: rodada 1 OK (estado `a67aa2de342f1b38dc17d15678ad77682fa965ef`). A medição do T1 reproduziu as duas falhas no branch sem mudança (18 erros `teacher_account_id_fkey` e `refuse` com `expected: 1 but was: 2`). Depois da correção, as ordens `reversealphabetical` passaram nos quatro pares; `mvnw test` com 195 testes verdes.
- Decisões: D1 (corrigir os três ITs de professor, não só o citado no comentário), D2 (vítimas intactas; a remoção da dependência fica com a #701), D3 (contagem restrita ao pedido), D4 (`verify` completo é do CI).
- Limitação: o `verify` completo com JaCoCo não rodou local; a ordem `filesystem` do CI não se reproduz no Windows. O CI do PR é a prova do conjunto.
- Destrava: o PR #877 (item #99), parado pela regra 6 da Autonomia até a `dev` ficar verde.
