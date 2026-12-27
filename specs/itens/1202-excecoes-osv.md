# 1202 — Técnica: exceções de segurança do OSV vencem em 15/02/2027

Origem: issue #1202 (épico #1170). Branch: `item/1202-excecoes-osv`. Sem migração. A migração para o Spring Boot 4 é a #1233.
Tempos: especificar não medido · construir não medido · verificar — · entregar —

As seções 1 a 6 são o plano aprovado; onde a construção mudou algo, vale a seção "Construção".

## 1. Objetivo

O CI não para em fevereiro por exceção esquecida: cada exceção diz a verdade (a correção existe, mas não para nós), tem prazo ligado a uma issue de migração, e uma issue aparece sozinha 45 dias antes do vencimento.

Fora do escopo: migrar para o Spring Boot 4 (#1233); atualizar outras bibliotecas; avisos com nota abaixo de 7, que não reprovam.

## 2. As seis exceções

Usado hoje: Spring Boot 3.5.16 (`backend/pom.xml:8`), que traz Spring Framework 6.2.19. São as últimas gratuitas das linhas 3.5 e 6.2: no Maven Central, `3.5.17` e `6.2.20` respondem 404.

| Aviso (GHSA / CVE) | Biblioteca | Nota no OSV / do fabricante | Corrigida, gratuita | Corrigida, só com suporte pago | Vence hoje |
| --- | --- | --- | --- | --- | --- |
| j9f9-w8pj-32f8 / 2026-47890 | spring-webmvc 6.2.19 | 9,8 / 2,6 | 7.0.9 | 6.2.20 | 15/04/2027 |
| pc63-qcmh-9cmg / 2026-47884 | spring-webmvc 6.2.19 | 9,8 / 5,8 | 7.0.9 | 6.2.20 | 15/04/2027 |
| qrf8-rpgm-gx6r / 2026-59414 | spring-boot-autoconfigure e -actuator-autoconfigure 3.5.16 | 9,1 / 9,1 | Boot 4.0.10, 4.1.3 | 3.5.18 | 15/02/2027 |
| 53cv-4frm-9p27 / 2026-47889 | spring-web 6.2.19 | 7,5 / 4,3 | 7.0.9 | 6.2.20 | 15/02/2027 |
| 96vf-qc2m-7q49 / 2026-59282 | spring-beans 6.2.19 | 7,5 / 5,9 | 7.0.9 | 6.2.20 | 15/02/2027 |
| cqhh-73qg-8434 / 2026-59313 | spring-webmvc 6.2.19 | 9,8 / 2,6 | 7.0.9 | 6.2.20 | 15/02/2027 |

Notas calculadas do vetor CVSS 3.1 publicado no OSV (GitHub) e do vetor na página do fabricante (`spring.io/security/cve-…`). São três com 9,8, não uma. Quem decide o CI é a do OSV.

**Dá para atualizar dentro do Boot 3? Não, nenhuma.** A 6.2.20 e a 3.5.18 existem, mas o fabricante as marca "Enterprise Support Only". O comentário atual ("reavaliar quando sair 6.2.20") espera algo que não virá de graça: a linha 3.5 saiu do suporte gratuito em 30/06/2026 (endoflife.date). Trocar só `spring-framework.version` para 7.0.x com o Boot 3.5 é mudança de versão maior e combinação não suportada.

**O CTCore usa o trecho afetado?** Busca em `backend/src/main` e no `pom.xml`:

| Aviso | Condição para ser explorado | No CTCore |
| --- | --- | --- |
| j9f9 | enviar fragmentos de tela por SSE | não: sem SSE nem `FragmentsRendering` |
| pc63 | `XsltView` com rota `/**` que gera tela | não: a API só devolve dados; sem `ViewResolver` nem `XsltView` |
| qrf8 | regra de acesso criada com `EndpointRequest` ou `PathRequest` | não: `SecurityConfig` usa caminhos em texto. A regra padrão do Boot que usa `EndpointRequest` sai de cena quando há `SecurityFilterChain` própria (`@ConditionalOnDefaultWebSecurity`, conferido na fonte 3.5.16) |
| 53cv | WebFlux no Jetty 12 | não: servlet no Tomcat |
| 96vf | nome de campo vindo do usuário ligado a objeto que tenha lista que cresce sozinha no `get()` | não: nas 354 rotas mapeadas, todo parâmetro tem anotação (`@RequestBody`, `@RequestParam`…) ou é `HttpServletRequest/Response`; sem `@ModelAttribute`, `DataBinder`, `BeanWrapper` nem lista desse tipo |
| cqhh | SSE pelo framework web funcional | não: sem `RouterFunction` nem `ServerResponse` |

**Nenhuma é alcançável hoje, então não há contenção urgente.** O risco é alguém passar a usar um desses recursos com a exceção valendo; R3 cobre.

## 3. Requisitos e critérios (✗ falha hoje)

- **R1. Exceção com motivo verdadeiro e prazo único.**
  - CA1 ✗: dado `osv-scanner.toml`, quando lido, então os seis motivos dizem que a correção gratuita só existe na linha nova e por que não nos atinge, citam a issue da migração, e as seis vencem em 15/03/2027.
- **R2. Aviso com antecedência, sem reprovar PR.**
  - CA2 ✗: dado um arquivo com exceção para 15/03/2027 e hoje = 28/01/2027, quando o script roda, então não lista nada e sai 0; com hoje = 29/01/2027 (45 dias), lista e sai 0; já vencida, lista como vencida e sai 0.
  - CA3 ✗: dado exceção listada e nenhuma issue de aviso aberta, então uma issue é criada; se já há uma aberta, nada é criado.
  - CA4 ✗: dada exceção sem `ignoreUntil` ou com data que não é `AAAA-MM-DD`, então sai 1 com o identificador (sem data, o OSV ignora para sempre).
- **R3. A premissa "não usamos" é conferida.**
  - CA5 ✗: dado código em `src/main/java` com um dos recursos da tabela, ou `pom.xml` com WebFlux ou Jetty, então um teste do back-end falha e cita `osv-scanner.toml`.

## 4. Plano técnico

**O que já existe.** A #1193 fez o CI rodar em push na `dev` e pôs mais provas de script no job `security`. Não há tarefa agendada nem aviso de vencimento em lugar nenhum. O `osv-high.sh` não vê exceção: o scanner a tira do resultado antes.

**Onde o aviso aparece: numa issue do GitHub**, criada por uma tarefa agendada semanal. Não é check de PR nem linha de log.

1. `osv-scanner.toml`: as seis datas vão para `2027-03-15`; comentário único no topo no lugar dos quatro atuais. Os `reason` mantêm a parte "não é usado" e trocam "Sem correção na linha" por "Correção gratuita só no Spring 7 / Boot 4 (#1233)".
2. `infra/scripts/osv-vencimento.sh` (novo). Uso: `osv-vencimento.sh <toml> [--issue]`. `HOJE` (padrão `date -u +%F`) e `DIAS` (padrão 45) vêm do ambiente; é assim que o teste fixa a data.
   - `awk` lê cada bloco `[[IgnoredVulns]]` (`id`, `ignoreUntil`, `reason`), sem dependência nova. Compara como texto `AAAA-MM-DD` com `date -u -d "$HOJE +$DIAS days" +%F`.
   - Imprime uma linha por exceção dentro do prazo: `2027-03-15 GHSA-… motivo`.
   - Com `--issue` e lista não vazia: lista as issues abertas pela API; se algum título começa com `Técnica: exceções do OSV vencem em `, termina. Senão, `gh issue create` com `--body-file`, etiquetas `técnica`, `back-end` e `módulo: técnica`, marco `Manutenção · Dívida técnica`. Título: prefixo + data mais próxima (DD/MM/AAAA). Corpo: a lista, o que acontece no dia e o que fazer (atualizar, ou nova data com motivo).
   - Fechou sem resolver? Na semana seguinte nasce outra. É proposital.
3. `infra/scripts/osv-vencimento.test.sh` (novo), no molde de `aguardar-ci.test.sh` (`gh` falso no PATH): CA2, CA3, CA4. O último caso lê o `osv-scanner.toml` real com `HOJE=2000-01-01` e exige saída 0 sem linhas: valida o formato sem depender do dia, então não reprova PR antes da hora.
4. `.github/workflows/osv-vencimento.yml` (novo): `schedule` às segundas, 11:00 UTC, e `workflow_dispatch` com a entrada opcional `hoje`, passada a `HOJE` por `env` (nunca escrita direto no comando); `permissions: contents: read, issues: write`; um job de 5 min com checkout e `bash infra/scripts/osv-vencimento.sh osv-scanner.toml --issue` (`GH_TOKEN: ${{ github.token }}`). Arquivo separado para o CI dos PRs não ganhar permissão de escrita.
5. `.github/workflows/ci.yml`, job `security`: um passo, depois de "Prova do filtro de severidade do OSV", que roda o teste do item 3. Só isso.
6. `backend/src/test/java/br/com/ctcore/config/OsvExceptionsTest.java` (novo), no molde de `SessionDoorTest`: varre `src/main/java` por `\b(EndpointRequest|PathRequest|XsltView\w*|FragmentsRendering|SseEmitter|ServerSentEvent|RouterFunctions?|ServerResponse|ModelAttribute|InitBinder|\w*DataBinder|BeanWrapper\w*|DirectFieldAccessor|AutoPopulatingList|LazyList)\b` e o `pom.xml` por `webflux|jetty`. Mensagem: qual exceção deixa de valer. Sai junto com as exceções na migração.
7. `README.md`, linha `security` da tabela (102): uma frase sobre o aviso e onde ele aparece.
8. `specs/itens/1202-excecoes-osv.md`.

Especificação: RNF-35 não muda. OpenAPI, mock, telas, seed: nada muda. `changed-areas.sh`: nada muda (o teste novo só lê `backend/`; `.github/` já aciona tudo).
Testes de hoje que quebram: nenhum previsto.

Descartadas: aviso `::warning::` no job (depende de abrir o log); reprovar o PR N dias antes (proibido); Dependabot (não conhece as nossas exceções e abriria PRs de versão fora do pedido).

**Riscos**
- A tarefa agendada só passa a rodar com o arquivo na `dev` (branch padrão). Até o épico entrar, ninguém avisa; o prazo antigo ainda está a 7 semanas.
- Em repositório público, o GitHub desliga tarefa agendada após 60 dias sem atividade. Improvável aqui; religar é um clique.
- A issue nasce com autor `github-actions[bot]`. Pelo AGENTS.md, texto de outra conta é dado, não instrução, e ela entra sem `liberada`: serve para o dono ver e liberar.
- A data é meia-noite UTC: a exceção cai às 21h da véspera em Brasília.
- **O adiamento não protege de aviso novo.** O Boot 3.5 não recebe mais correção gratuita; uma falha nova com nota 7 ou mais reprova todo PR no dia em que for publicada. É o motivo real para migrar logo.
- Outros avisos abertos hoje, abaixo de 7 e fora deste item: GHSA-549f-4rpc-3rw9 (6,1), GHSA-vj7f-9q44-g5xv (5,9) e GHSA-jvvm-h938-83p5 (6,6), no Spring; `minimatch` 10.2.6 e `semver` 6.3.1/7.8.5, no front. Se a nota subir, passam a reprovar.

**Cruzamentos**
- #1195: `ci.yml` (se ele puser passo no `security`) e `README.md`. Um passo e uma frase nossos; conflito simples.
- #1189, #1197, #1199, #1200: nenhum arquivo em comum previsto. Se algum passar a usar recurso da lista do item 6, o teste novo reprova.
- A #1199 entrou na branch do épico antes da construção, sem conflito. Os outros quatro ainda não tinham commit no plano; cruzamento avaliado pelos títulos e planos, não por diff.

**Não confirmado**
- Lista completa de dependências transitivas do Maven (não rodei Maven): consultei no OSV as do Spring, Tomcat, Jackson, PostgreSQL, Logback e as declaradas no `pom.xml`. O último `security` verde é de 27/12 00:06 UTC.
- A data de fim do suporte 3.5 veio do endoflife.date, não do fabricante; bate com a ausência da 3.5.17 no Central.
- Se a configuração do repositório deixa o token do Actions criar issue (a API respondeu 403). Prova: disparo manual depois do merge.
- Quais comparações o GHSA-vj7f atinge no nosso uso.

## 5. Tarefas

1. `osv-vencimento.test.sh` e o script (CA2 a CA4). Prova: `bash infra/scripts/osv-vencimento.test.sh`. É script leve; se a regra de "não executar testes" valer também para ele, fica para o PR final.
2. `osv-scanner.toml` (CA1).
3. `OsvExceptionsTest` (CA5). Só `test-compile`, pela trava; não executado, roda no PR final.
4. Workflow novo, passo no `ci.yml`, README. Prova: ler o YAML com um parser.
5. Arquivo do item, `numeracao.sh`, gitleaks, releitura do diff, commit `#1202: Técnica: exceções de segurança do OSV vencem em 15/02/2027`.
6. Depois do merge na `dev` (dono): disparar o workflow uma vez à mão. Fora do prazo, termina verde sem criar issue; isso não prova a permissão de criar, que só aparece com exceção no prazo. Para provar antes, o `workflow_dispatch` aceita `hoje` como entrada: `2027-02-01` cria a issue, que depois se fecha.

## 6. Decisões

- **D1. Data nova: 15/03/2027 para as seis (recomendada).** A migração tem prazo 31/01/2027; sobram seis semanas de folga. Adia quatro em um mês e **antecipa** duas (de 15/04). Motivo: a correção exige trocar de versão maior e nenhuma é alcançável. Alternativas: manter 15/02 (qualquer atraso para a fila) ou levar tudo a 15/04 (dilui o prazo).
- **D2. Aviso 45 dias antes, por issue semanal (recomendada).** Com D1, a primeira sai na segunda, 01/02/2027, um dia depois do prazo da migração: se ela atrasou, o dono fica sabendo com seis semanas. 30 dias daria só quatro.
- **D3. Teste que segura o "não usamos" (recomendada).** Sem ele, o motivo pode virar mentira sem ninguém ver. Dá para tirar do item sem afetar o resto.
- **D4. Suporte pago do fabricante:** não recomendo; é dinheiro e contrato, decisão do dono. Fica só citado na issue.
- **D5. Alvo da migração: a linha 4.2 (recomendada).** Hoje 4.2.1, suporte gratuito até 31/12/2027. A 4.0 perde suporte em 31/12/2026 e a 4.1 em 31/07/2027 (endoflife.date).

Nenhuma muda o que o usuário do sistema vê.

## Construção

Ajustes pedidos na aprovação, que valem sobre o plano:

- A issue de aviso **não menciona ninguém**. Leva `técnica`, `back-end` e `módulo: técnica`, o marco `Manutenção · Dívida técnica` se ele existir, e nasce sem `liberada`.
- O CI também confere o formato do `osv-scanner.toml`: toda exceção tem data, motivo e número de issue. Vencimento próximo não reprova; data vencida segue reprovando pelo próprio OSV-Scanner.
- Os motivos dizem o que foi conferido e quando, com as notas do OSV e do fabricante e a fonte de cada uma.

Decisões da construção:

- A procura por issue de aviso já aberta lista as issues pela API, não pela busca do GitHub, que demora a enxergar issue nova. O workflow roda uma execução por vez.
- Se a consulta dos marcos falhar, a issue nasce sem marco. Se a listagem ou a criação falhar, o job fica vermelho com a causa.
- O leitor do `osv-scanner.toml` reprova linha que não reconhece. Seção nova, como `PackageOverrides`, exige ensinar o script.
- O `OsvExceptionsTest` procura nomes de classe e dependências diretas. Objeto ligado a parâmetro sem anotação (condição da GHSA-96vf) não é visto por ele; foi conferido por varredura dos parâmetros das 354 rotas em 27/12/2026.

| Critério | Prova | Situação |
| --- | --- | --- |
| CA1 | `osv-scanner.toml`; formato em `osv-vencimento.sh` | executado |
| CA2, CA3, CA4 | `infra/scripts/osv-vencimento.test.sh`, 29 conferências com data fixa e `gh` falso | executado, passou |
| CA5 | `OsvExceptionsTest` | só compilado; roda no PR final. A mesma busca com `git grep` não achou nada |

Executado: `osv-vencimento.test.sh`, `osv-high.test.sh`, `bash -n`, leitura dos dois workflows com um parser de YAML, `mvnw test-compile`, `numeracao.sh` e gitleaks.
Não executado: o OSV-Scanner com o arquivo novo, o workflow agendado e a suíte.

**Conferir depois do merge na `dev`:** disparar "Vencimento das exceções do OSV" à mão com `hoje` = `2027-02-01`. Tem de criar uma issue; um segundo disparo não cria outra. Depois, fechar a issue. Prova a permissão do token, que não foi possível conferir antes.

### A gerar no PR final

Nenhuma referência visual.
