# 1070 — Vulnerabilidade GHSA-96vf-qc2m-7q49 no spring-beans reprova o CI da dev

Origem: issue #1070. Branch: `item/1070-osv-spring-beans-data-binding`.
Tempos: especificar 4 · construir 2 · verificar 3 (regressão 0) · entregar 2

## 1. Objetivo

Voltar o job `security` (OSV-Scanner) a ficar verde na `dev` e nos PRs, depois de conferir se o back-end está exposto à negação de serviço por data binding do `spring-beans` 6.2.19 (GHSA-96vf-qc2m-7q49, CVE-2026-59282, nota 7.5).

Fora do escopo: migrar para o Boot 4 / Spring 7; mudar código do produto.

## 2. Requisitos

- R1: fica conferido e registrado se o back-end liga dados do usuário a objetos pelo data binding do Spring; se ligar, a exposição é mitigada.
- R2: sem correção na linha 6.2, `osv-scanner.toml` ganha a exceção do GHSA-96vf-qc2m-7q49 com motivo e prazo, no formato das já registradas, e o job `security` fica verde.

## 3. Critérios de aceite

- CA1 (R1): nos controllers de `backend/src/main`, nenhum parâmetro é ligado por property path (nenhum `@ModelAttribute`, `@InitBinder`, `DataBinder`/`BeanWrapper`, nem objeto sem anotação como argumento de rota); o resultado está neste arquivo.
- CA2 (R2): `osv-scanner.toml` tem um bloco `[[IgnoredVulns]]` com `id = "GHSA-96vf-qc2m-7q49"`, `ignoreUntil = 2027-02-15`, `reason` e comentário com a data da conferência.
- CA3 (R2): o job `security` do PR passa (prova do CI).

## 4. Plano técnico

- Conferência de exposição, já feita nesta fase (23/12/2026): 58 controllers, 297 rotas, 909 parâmetros. Todos têm `@RequestBody` (Jackson, que não usa o data binding do `spring-beans`), `@RequestParam`, `@PathVariable`, `@RequestPart` (`MultipartFile`), `@RequestHeader`, `@CookieValue` ou `@AuthenticationPrincipal`; os únicos sem anotação são `HttpServletRequest`. Não há `@ModelAttribute`, `@InitBinder`, `DataBinder`, `BeanWrapper`, `BeanUtils`, `RouterFunction` nem `@RequestParam` de `Map`/`List`. Os dois `@ConfigurationProperties` leem configuração do servidor, não dado do usuário. Conclusão: não exposto, nada a mitigar.
- Correção disponível: nenhuma na 6.2 (o aviso não traz versão corrigida; só a 7.0.9).
- `osv-scanner.toml`: acrescentar o bloco da exceção. `backend/pom.xml` não muda.
- Dados, API, interface: não mudam. Telas que este item pode mudar: nenhuma.
- Risco: uma rota nova com binding em objeto durante o prazo ficaria exposta; o motivo da exceção diz a condição, para a reavaliação conferir.

## 5. Tarefas

- [x] T1: acrescentar em `osv-scanner.toml` o bloco do GHSA-96vf-qc2m-7q49 (comentário com `#1070` e a data, `ignoreUntil = 2027-02-15`, `reason = "Sem correção na linha 6.2; nenhuma rota liga dados do usuário a objetos pelo data binding"`) — cobre CA2, CA3 — prova: `git diff osv-scanner.toml`; job `security` do PR
- [x] T2: repetir a busca de binding no back-end antes de fechar — cobre CA1 — prova: `git grep -nE "@ModelAttribute|@InitBinder|DataBinder|BeanWrapper|BeanUtils|RouterFunction" -- backend/src/main` sem resultado

## 6. Decisões

- D1: exceção com prazo em 15/02/2027, o mesmo das exceções do #1033, para serem reavaliadas juntas. Alternativa: 15/04/2027 (as do #960), descartada por ser nota 7.5 de negação de serviço. Alternativa: migrar para o Boot 4 agora, descartada pelo tamanho.
- D2: sem teste de guarda contra `@ModelAttribute` novo. A issue pede conferir e excetuar; o prazo força a reavaliação. Alternativa: teste de estrutura no back-end, se a exceção for renovada.

## 7. Construção

- T1: `osv-scanner.toml` ganhou o bloco do GHSA-96vf-qc2m-7q49 (`ignoreUntil = 2027-02-15`). Prova: `git diff osv-scanner.toml`, só 7 linhas acrescentadas. O job `security` é prova do CI do PR.
- T2: `git grep -nE "@ModelAttribute|@InitBinder|DataBinder|BeanWrapper|BeanUtils|RouterFunction" -- backend/src/main` sem resultado (código 1).
- Regressão: nenhum código de back-end ou front-end mudou, então não há `lint`, `typecheck` nem teste do item. Não rodou local: `osv-scanner` e `jq` não estão instalados nesta máquina (`infra/scripts/osv-high.test.sh` falha por isso, e o script não foi alterado).
- Desvios: nenhum.

## 8. Verificação

### Rodada 1 — OK — 49bf8bde75c78f77d0e94032630d3a3114572e76

| Critério | Status | Evidência |
| --- | --- | --- |
| CA1 | PASSOU | `git grep` de `@ModelAttribute`, `@InitBinder`, `DataBinder`, `BeanWrapper`, `BeanUtils`, `RouterFunction`, `Pageable`, `HandlerMethodArgumentResolver` e afins em `backend/src/main`: só os dois `@ConfigurationProperties`. Varredura própria dos parâmetros de rota: os únicos sem anotação de entrada são `HttpServletRequest` e as exceções dos `@ExceptionHandler`; nenhum `@RequestParam` de `Map`. |
| CA2 | PASSOU | `git diff BASE TREE -- osv-scanner.toml`: bloco com o `id`, `ignoreUntil = 2027-02-15`, `reason` e comentário datado de 23/12/2026. |
| CA3 | não rodou: só o CI prova | O job `security` é do CI do PR (AGENTS.md, "Quem roda o quê"). O `ci.yml` passa `--config osv-scanner.toml`, então a exceção vale nele. `osv-scanner` não está instalado nesta máquina. |

- Comandos: os `git grep` e a varredura acima (script Node no scratchpad); consulta a `api.osv.dev/v1/vulns/GHSA-96vf-qc2m-7q49`: na linha 6.2, `last_affected` 6.2.19, sem versão corrigida (só 7.0.9).
- Regressão: o diff não toca `backend/` nem `frontend/`; não há teste, `lint`, `typecheck` nem build do item a rodar. Sem mudança de tela, sem visual nem e2e.
- Especificação x card: os dois itens do "Pronto quando" estão em R1 e R2.
- Achados obrigatórios: nenhum.
- Sugestões: nenhuma.

## 9. Entrega

- O que muda: `osv-scanner.toml` ganha a exceção do GHSA-96vf-qc2m-7q49 (`spring-beans` 6.2.19, DoS por data binding, sem correção na linha 6.2), com prazo em 15/02/2027. Código do produto e `pom.xml` não mudam.
- Verificação: nenhuma rota liga dados do usuário a objetos pelo data binding do Spring (busca e varredura dos parâmetros em `backend/src/main`). O job `security` é prova do CI do PR.
- Limitação: uma rota nova com binding em objeto durante o prazo ficaria exposta; reavaliar junto com a exceção.
