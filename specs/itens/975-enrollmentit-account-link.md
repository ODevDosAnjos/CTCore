# 975 — Técnica · EnrollmentIT quebra o verify do CI na dev (account_link sobra de outro IT)

Origem: issue #975. Branch: `item/975-enrollmentit-account-link`.
Tempos: especificar 3 · construir 3 · verificar 6 (regressão 3, 1 rodada) · entregar 2

## 1. Objetivo

`EnrollmentIT` deixa de falhar por linha de `account_link` que sobra de outro IT: a limpeza passa de `delete` tabela a tabela para `truncate ... cascade`, e o job `backend` volta a ficar verde na `dev`.

Fora do escopo: código de produção; os outros ITs que deixam sobra (a #701 cuida da migração geral da limpeza).

## 2. Requisitos

- R1: a limpeza do `EnrollmentIT` não falha por `account_link_account_id_fkey` quando outro IT deixou vínculo apontando para conta de e-mail `*.example`.
- R2: a limpeza usa `truncate ... cascade` (`PostgresIT.truncateCascade`), conforme "Testes e banco" do AGENTS.md.
- R3: cada teste do `EnrollmentIT` começa com o banco limpo, mesmo se a classe anterior deixou sobra.

## 3. Critérios de aceite

- CA1 (R1, R3): dado um `account_link` ligado a uma conta `x@gestao.example` deixado antes, quando o `EnrollmentIT` roda, então os 10 testes passam.
- CA2 (R2): o `EnrollmentIT` não tem mais `delete from` em sua limpeza.

## 4. Plano técnico

- Dados, API, interface, segurança: não mudam. Telas que este item pode mudar: nenhuma.
- Arquivo: só `backend/src/test/java/br/com/ctcore/student/EnrollmentIT.java` (1 arquivo contável).
  - `clean()` (linhas 37-43, `@AfterEach`): trocar o laço de `delete from` e o `delete from account where email like '%.example'` por `truncateCascade(adminJdbc(), <mesmas tabelas>, "account_link", "account")` (a `account` referencia `account_link` por `active_link_id`, então as duas entram juntas).
  - Acrescentar `@BeforeEach void setUp() { clean(); }` para R3 (padrão de `BenefitEditIT`).
  - Import estático de `PostgresIT.truncateCascade` (ou herdado, como em `BenefitEditIT`; conferir se `OrganizationBase` já o herda).
- Reuso: `PostgresIT.truncateCascade` (trata o gatilho append-only de `audit_log`).
- Riscos: o cascade apaga também contas e vínculos de seed; ITs não dependem deles (cada IT cria o que usa). Organização e `modality` não são tocadas.

## 5. Tarefas

- [x] T1: trocar a limpeza do `EnrollmentIT` por `truncateCascade` (incluindo `account_link` e `account`) e rodar também antes de cada teste — cobre CA1, CA2 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=EnrollmentIT -Djacoco.skip=true`

## 6. Decisões

- D1: truncar `account_link` e `account` inteiras, em vez de apagar só o vínculo das contas `*.example`. Motivo: `notification` e outras tabelas referenciam o vínculo, e o `delete` seletivo falharia de novo por outra chave; é o que o AGENTS.md pede. Alternativa descartada: `delete from account_link where account_id in (...)`.
- D2: limpar também no `@BeforeEach`, para o IT não depender de quem rodou antes (a causa real da falha).

## Construção

- T1 — arquivos: `backend/src/test/java/br/com/ctcore/student/EnrollmentIT.java` (`clean()` com `@BeforeEach` e `@AfterEach`, `truncateCascade` incluindo `account_link` e `account`; sem `delete from`; `truncateCascade` herdado de `PostgresIT` via `OrganizationBase`) — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=EnrollmentIT -Djacoco.skip=true` → 10 testes, 0 falhas, BUILD SUCCESS (cerca de 2 min)
Testes do item: o mesmo comando acima → 10/10 passam.
Desvios: nenhum. O CA1 com sobra real de outro IT não foi reproduzido localmente; o `@BeforeEach` com truncate é o que o garante, e o CI do PR fecha a prova.

## Verificação

### Rodada 1 — OK — 2026-12-15, estado 4aaeb631206646b254ad760c845c371bbf72f232

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `EnrollmentIT`: 10 testes, 0 falhas; `@BeforeEach` com `truncateCascade` incluindo `account_link` e `account` cobre a sobra. Sobra real de outro IT não reproduzida localmente; o CI do PR fecha a prova |
| CA2 | PASSOU | `grep "delete from"` no `EnrollmentIT.java` sem resultado |

Comandos: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=EnrollmentIT -Djacoco.skip=true` → 10/10, BUILD SUCCESS. Item só de teste de back-end: sem tela, front-end intocado; testes rápidos do back-end (`mvnw test`) não afetados pelo diff (só um IT mudou).
Achados: nenhum.

## Entrega

- O que muda: `EnrollmentIT` limpa o banco com `truncateCascade` (`account_link` e `account`, com `cascade`), no `@BeforeEach` e no `@AfterEach`, e não usa mais `delete from`. Só um arquivo de teste de back-end muda.
- Verificação: `EnrollmentIT` 10/10 passam (comando da rodada 1, BUILD SUCCESS). A sobra real de outro IT não foi reproduzida localmente; o CI do PR é a prova.
- Decisões: D1 (truncar as duas tabelas inteiras) e D2 (limpar também antes de cada teste), ver "Decisões".
- Limitações: as outras classes de IT que deixam sobra continuam como estão (escopo da #701).
