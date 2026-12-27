# 1072 — Vulnerabilidade GHSA-cqhh-73qg-8434 no spring-webmvc reprova o CI da dev

Origem: issue #1072. Branch: `item/1072-osv-spring-webmvc-sse`.
Tempos: especificar 2 · construir 1 · verificar 2 (regressão 0) · entregar 1

## 1. Objetivo

Voltar o job `security` (OSV-Scanner) a ficar verde na `dev` e nos PRs, depois de conferir se o back-end está exposto à corrupção de fluxo de Server-Sent Events no framework web funcional do `spring-webmvc` 6.2.19 (GHSA-cqhh-73qg-8434, CVE-2026-59313, nota 9,8).

Fora do escopo: migrar para o Boot 4 / Spring 7; mudar código do produto.

## 2. Requisitos

- R1: fica conferido no código e registrado se o back-end usa o framework web funcional do Spring MVC com SSE; se usar, a exposição é mitigada.
- R2: sem correção na linha 6.2, `osv-scanner.toml` ganha a exceção do GHSA-cqhh-73qg-8434 com motivo e prazo, no formato das já registradas, e o job `security` fica verde.

## 3. Critérios de aceite

- CA1 (R1): `backend/` não tem `RouterFunction`, `ServerResponse`, `servlet.function`, `SseEmitter`, `SseBuilder`, `ServerSentEvent`, `text/event-stream`, `ResponseBodyEmitter` nem `StreamingResponseBody`; o resultado está neste arquivo.
- CA2 (R2): `osv-scanner.toml` tem um bloco `[[IgnoredVulns]]` com `id = "GHSA-cqhh-73qg-8434"`, `ignoreUntil = 2027-02-15`, `reason` e comentário com a data da conferência.
- CA3 (R2): o job `security` do PR passa (prova do CI).

## 4. Plano técnico

- Conferência de exposição, feita nesta fase (23/12/2026): a busca do CA1 em `backend/` (código, testes, `pom.xml` e configuração) não tem resultado. Também não há `spring-webflux`, `springdoc` nem `graphql`, e o front não usa `EventSource`. Conclusão: não exposto, nada a mitigar.
- Correção disponível: nenhuma compatível. No Maven Central, a última `spring-webmvc` 6.2 é a 6.2.19 e o último Boot 3.5 é o 3.5.16, os dois em uso; o OSV marca a 6.2.19 como afetada, sem versão corrigida (só 7.0.9).
- `osv-scanner.toml`: acrescentar o bloco da exceção. `backend/pom.xml` não muda.
- Dados, API, interface: não mudam. Telas que este item pode mudar: nenhuma.
- Risco: uma rota funcional com SSE criada durante o prazo ficaria exposta; o motivo da exceção diz a condição, para a reavaliação conferir.

## 5. Tarefas

- [x] T1: acrescentar em `osv-scanner.toml` o bloco do GHSA-cqhh-73qg-8434 (comentário com `#1072` e a data, `ignoreUntil = 2027-02-15`, `reason = "Sem correção na linha 6.2; o framework web funcional e SSE não são usados"`) — cobre CA2, CA3 — prova: `git diff osv-scanner.toml`; job `security` do PR
- [x] T2: repetir a busca antes de fechar — cobre CA1 — prova: `git grep -nE "RouterFunction|ServerResponse|servlet\.function|SseEmitter|SseBuilder|ServerSentEvent|text/event-stream|TEXT_EVENT_STREAM|ResponseBodyEmitter|StreamingResponseBody" -- backend` sem resultado

## 6. Decisões

- D1: exceção com prazo em 15/02/2027, o mesmo das exceções do #1033 e do #1070, para serem reavaliadas juntas. Alternativa: 15/04/2027 (as do #960), descartada por ser nota 9,8. Alternativa: migrar para o Boot 4 agora, descartada pelo tamanho.
- D2: sem teste de guarda contra SSE ou rota funcional nova, como no #1070; o prazo força a reavaliação. Alternativa: teste de estrutura no back-end, se a exceção for renovada.

## Construção

- T1: bloco do GHSA-cqhh-73qg-8434 acrescentado em `osv-scanner.toml` (`ignoreUntil = 2027-02-15`, comentário com `#1072` e 23/12/2026). Prova: `git diff osv-scanner.toml` mostra só o bloco novo (7 linhas). O job `security` (CA3) não roda local: fica para o CI do PR.
- T2: `git grep -nE "RouterFunction|ServerResponse|servlet\.function|SseEmitter|SseBuilder|ServerSentEvent|text/event-stream|TEXT_EVENT_STREAM|ResponseBodyEmitter|StreamingResponseBody" -- backend` sem resultado (saída 1).
- Regressão: nenhum arquivo de `backend/` ou `frontend/` mudou; `lint`, `typecheck` e testes não se aplicam. A leitura do TOML pelo OSV-Scanner é provada no CI. Sem desvios. Arquivos contáveis: 1.

## Verificação

### Rodada 1 — OK — 2f55a56dc8871ffe887a224c572e96b19cb348f9

| Critério | Status | Evidência |
| --- | --- | --- |
| CA1 | PASSOU | O `git grep` da T2 em `backend/` (código, testes, `pom.xml`, configuração) sai com código 1, sem resultado. |
| CA2 | PASSOU | `git diff BASE TREE -- osv-scanner.toml`: só o bloco novo, com `id`, `ignoreUntil = 2027-02-15`, `reason` e comentário com `#1072` e 23/12/2026. |
| CA3 | não rodou: só o CI prova | O job `security` é do CI do PR (AGENTS.md, "Quem roda o quê"). O `ci.yml` passa `--config osv-scanner.toml`, então a exceção vale nele. `osv-scanner` não está instalado nesta máquina. |

- Comandos: o `git grep` acima; busca de `spring-webflux`, `springdoc`, `graphql` e `EventSource` em `backend/pom.xml`, `backend/src/main` e `frontend/src`, sem resultado; consulta a `api.osv.dev/v1/query` para `spring-webmvc` 6.2.19: três avisos (GHSA-cqhh-73qg-8434, GHSA-j9f9-w8pj-32f8 e GHSA-pc63-qcmh-9cmg), os três agora com exceção, e o novo sem versão corrigida na 6.2 (`last_affected` 6.2.19); Maven Central: última 6.2 é a 6.2.19 e último Boot 3.5 é o 3.5.16.
- Regressão: o diff não toca `backend/` nem `frontend/`; não há teste, `lint`, `typecheck` nem build do item a rodar. Sem mudança de tela, sem visual nem e2e.
- Especificação x card: os dois itens do "Pronto quando" e o "atualizar, se houver versão compatível" estão em R1, R2 e no plano.
- A lista de conferência da skill (`references/checklist.md`) não foi encontrada nesta máquina; o diff foi lido sem ela.
- Achados obrigatórios: nenhum.
- Sugestões: nenhuma.

## Entrega

- Muda: `osv-scanner.toml` ganha a exceção do GHSA-cqhh-73qg-8434 (`spring-webmvc` 6.2.19, sem correção na linha 6.2), com prazo em 15/02/2027. Código do produto não muda.
- Verificado: rodada 1 `OK`. O back-end não usa o framework web funcional nem SSE (busca sem resultado). O job `security` só o CI prova.
- Decisões: prazo igual ao das exceções do #1033 e do #1070; sem teste de guarda, o prazo força a reavaliação.
- Limitação: uma rota funcional com SSE criada antes da reavaliação ficaria exposta.
