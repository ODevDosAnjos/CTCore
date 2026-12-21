# 1015 — Técnica: CI da dev reprova no security (tomcat-embed-core 9.1 e parse5 8.7)

Origem: issue #1015 (etiquetas `técnica`, `liberada`, `urgente`), RNF-35 (OSV-Scanner reprova nota 7 ou mais). Branch: `item/1015-ci-security-dependencias`.
Tempos: especificar 5 · construir 14 · verificar 43 (regressão 35, 2 rodadas) · entregar 3

<!-- Fase 2: especificação. Escrita por `especificar`, que grava só as seções 1 a 6. -->

## 1. Objetivo

Destravar o CI da `dev` e dos PRs: o job `security` reprova por dois avisos novos do OSV-Scanner e o `e2e` reprova por um teste desatualizado. O item atualiza as duas dependências para a versão corrigida e conserta o teste, para o `ci-gate` voltar a ficar verde.

Fora do escopo: migrar para o Boot 4; mexer nos filtros já existentes em `osv-scanner.toml` (Spring 6.2); qualquer outra dependência.

Telas que este item pode mudar: nenhuma (só um teste e2e e dependências de teste/servidor).

## 2. Requisitos

- R1: `tomcat-embed-core` sai de 10.1.61 para a 10.1.63 (correção da GHSA-hjgg-fgrg-v37h está na 10.1.62; a 10.1.63 é a última da linha 10.1 no Maven Central). (D1)
- R2: `parse5` sai de 8.0.1 para a 8.1.1 (correção da GHSA-wp8c-jm64-5g84, `fixed 8.1.1`), só no `package-lock.json`; é dependência transitiva do `jsdom` (`^8.0.1`), então o `package.json` não muda. (D2)
- R3: o job `security` fica verde: `bash infra/scripts/osv-high.test.sh` passa e o OSV-Scanner não lista nota 7 ou mais.
- R4: o e2e `Minha conta (portal): as abas dentro da moldura, F5 e 360 px` volta a passar: desde as #117 e #118 o portal também tem a aba Privacidade (card "Baixar Meus Dados"), e o teste ainda a exclui. (D3)
- R5: a causa do `e2e` fica comentada na issue #1015, como a issue pede.
- R6 (pedido do dono, 21/12/2026): o `security` do PR #929 falha no gitleaks, antes do OSV: 3 falsos positivos (senha fictícia de teste) do commit 97bcab2784cf5fa72b9733bb9dbdd26d8b181a4b, em `SignupPage.test.tsx:25`, `SignupBase.java:37` e `signup.msw.test.ts:9`. As 3 impressões digitais entram no `.gitleaksignore`, com o motivo.

## 3. Critérios de aceite

- CA1 (R1): `./backend/mvnw -f backend/pom.xml dependency:tree -Dincludes=org.apache.tomcat.embed` mostra `tomcat-embed-core:10.1.63`.
- CA2 (R2): `npm ls parse5` em `frontend/` mostra `parse5@8.1.1` e o `package.json` não mudou.
- CA3 (R3): o OSV-Scanner sobre o repositório não aponta GHSA-hjgg-fgrg-v37h nem GHSA-wp8c-jm64-5g84; o job `security` do PR passa.
- CA4 (R4): `npm run e2e -- e2e/minha-conta.spec.ts` passa nos dois casos (gestão e portal); o do portal confere as quatro abas e o título "Baixar Meus Dados" em Privacidade, com F5 e sem rolagem horizontal a 360 px.
- CA5 (R1, regressão): `./backend/mvnw -f backend/pom.xml test` continua verde com o Tomcat novo (mesma linha 10.1, só correção).
- CA6 (R5): comentário na issue com a causa do e2e.
- CA7 (R6): `.gitleaksignore` tem as 3 impressões digitais `97bcab27…:<arquivo>:generic-api-key:<linha>`, com comentário do motivo; depois do merge, o `security` do PR #929 passa no gitleaks.

## 4. Plano técnico

- Back-end: `backend/pom.xml`, propriedade `<tomcat.version>` de `10.1.61` para `10.1.63`. O comentário acima dela ("remover quando o Boot trouxer estas versões") continua valendo.
- Front-end: `frontend/package-lock.json`, entrada `node_modules/parse5` (versão, `resolved`, `integrity`), por `npm update parse5` dentro de `frontend/` (jsdom aceita `^8.0.1`). Nada de `overrides` no `package.json`. Se o `npm update` trouxer mudança além do `parse5`, descartar o resto.
- Teste: `frontend/e2e/minha-conta.spec.ts`, loop `for (const [area, email, conteudo] ...)`: remover a linha `const abas = area === "portal" ? ABAS.filter(...)` (usar `ABAS` direto), acrescentar `"Baixar Meus Dados"` ao `conteudo` do portal e atualizar o comentário "(o portal sem Privacidade)". O heading é o mesmo da gestão (`PrivacyTab.tsx`, `account.portal.download.title`). Sem mudança de código de produto.
- Filtro em `osv-scanner.toml`: não necessário, as duas têm versão corrigida.
- Banco, API, OpenAPI, i18n e segurança de acesso: não mudam.
- Riscos: `parse5` 8.1.1 muda o parser do jsdom nos testes unitários (rodar `npm test`); Tomcat 10.1.63 com o Boot 3.5 (rodar `mvnw test`). O `AGENTS.md` deixa a regressão para a verificação; aqui basta o que prova as tarefas.

## 5. Tarefas

- [x] T1: subir `tomcat.version` para 10.1.63 em `backend/pom.xml` (R1, CA1). Prova: `./backend/mvnw -f backend/pom.xml dependency:tree -Dincludes=org.apache.tomcat.embed` e `./backend/mvnw -f backend/pom.xml compile`.
- [x] T2: `npm update parse5` em `frontend/`, conferindo que só o `package-lock.json` mudou e só nessa entrada (R2, CA2). Prova: `npm ls parse5` e `npx vitest related src/features/account/AccountPage.tsx --run`.
- [x] T3: corrigir `frontend/e2e/minha-conta.spec.ts` como no plano (R4, CA4). Prova: `npm run e2e -- e2e/minha-conta.spec.ts` (de dentro de `frontend/`), mais `npm run lint` e `npm run typecheck`.
- [x] T4: prova do `security` (R3, CA3): `bash infra/scripts/osv-high.test.sh` e, se `osv-scanner` existir local, `osv-scanner scan source --format json` + `bash infra/scripts/osv-high.sh <json>`; sem a ferramenta, o job `security` do PR é a prova (Autonomia, regra 2).
- [x] T6: acrescentar ao `.gitleaksignore` as 3 impressões digitais do commit 97bcab2, com o motivo (R6, CA7). Feito, conferidas contra o log do job `security` do #929. Depois do merge, conferir o `security` do #929 (só olhar o resultado).
- [x] T5: comentar na issue #1015 a causa do e2e (R5, CA6): o teste do portal não conhecia a aba Privacidade criada pelas #117/#118 (apareceu nos PRs depois do merge delas).

## 6. Decisões

- D1: Tomcat para a 10.1.63 (última da linha 10.1, que o Boot 3.5 usa), não só a 10.1.62; motivo: já traz a correção e é só patch. Alternativa: 10.1.62.
- D2: `parse5` atualizado só no lockfile, sem `overrides`; motivo: `jsdom` 30.1.3 já aceita `^8.0.1`, e o lock é a única coisa que fixa 8.0.1. Alternativa: subir o `jsdom` para a 31.3.0 (traz `parse5 ^8.1.1`), maior que o necessário.
- D3: o teste e2e é que está desatualizado, não o produto: `AccountPage.tsx` documenta que o portal tem Privacidade com o pedido de exclusão (RF-LGP-02) e o download (RF-LGP-01). Corrige-se o teste, nada no produto. Suposição: o heading "Baixar Meus Dados" aparece no portal mesmo sem alunos vinculados (o card existe nos dois estados); se não aparecer, a construção ajusta o heading esperado ao que a tela mostra.

## Construção

- T1 — arquivos: `backend/pom.xml` (`tomcat.version` 10.1.63) — prova: `mvnw dependency:tree -Dincludes=org.apache.tomcat.embed` → `tomcat-embed-core:10.1.63`, BUILD SUCCESS (o resolver baixou e montou a árvore; `compile` não rodou separado).
- T2 — arquivos: `frontend/package-lock.json` — prova: `npm ls parse5` → `parse5@8.1.1`; `npx vitest related src/features/account/AccountPage.tsx --run` → 94 arquivos, 1659 testes passaram; `package.json` sem mudança.
- T3 — arquivos: `frontend/e2e/minha-conta.spec.ts` — prova: `npm run e2e:full -- e2e/minha-conta.spec.ts` → os dois casos "as abas dentro da moldura" (gestão e portal) passaram; `lint` e `typecheck` limpos. Obs.: `npm run e2e` filtra `@critical` e não roda esses casos; por isso usei `e2e:full`.
- T4 — `bash infra/scripts/osv-high.test.sh` não rodou: `jq` e `osv-scanner` não existem nesta máquina (código 127). Prova fica com o job `security` do PR (Autonomia, regra 2).
- T5 — comentário na issue #1015 (issuecomment-7927420504).
Testes do item: os acima, todos passando, exceto T4 (não rodou, ver acima).
Desvios: o `npm update parse5` também subiu `entities` 8.1.0 → 9.0.0 no lock, porque o parse5 8.1.1 o exige (`^9.0.0`); não dá para descartar. Só o lock mudou.
Instável: no `e2e:full` do spec, o caso "Perfil: salva nome e telefone, envia a foto..." (não é do item, não @critical) falhou uma vez em "Foto salva." e passou ao rodar de novo isolado.

## Verificação

### Rodada 1 — NAO_CONFERIDO — 2026-12-21, estado 855ae6383ffc65eb4dbbb92833dd109c5051cf37

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | diff: `tomcat.version` 10.1.61 → 10.1.63 em `backend/pom.xml`; `mvnw test` compilou e rodou com ele (exit 0) |
| CA2 | PASSOU | `npm ls parse5` → `jsdom@30.1.3 > parse5@8.1.1`; `package.json` sem diff |
| CA3 | NÃO CONFERIDO | `jq` e `osv-scanner` ausentes; vale o job `security` do PR (Autonomia, regra 2). Versões corrigidas conferidas no diff |
| CA4 | PASSOU | `npm run e2e:full -- e2e/minha-conta.spec.ts` → 9 passed (inclui gestão e portal) |
| CA5 | PASSOU | `./backend/mvnw -f backend/pom.xml -q test` → exit 0 (1m56s) |
| CA6 | PASSOU | registrado na Construção (issuecomment-7927420504); comentário não reaberto aqui |
| CA7 | PASSOU (parte local) | `.gitleaksignore` tem as 3 linhas `97bcab27…:<arquivo>:generic-api-key:<linha>` com motivo; commit existe e as linhas 25, 37 e 9 contêm a senha/documento fictício. Conferir o `security` do #929 depois do merge |

Comandos: `npm run lint && typecheck && build` (exit 0); `mvnw -q test` (exit 0); `npm run e2e:full -- e2e/minha-conta.spec.ts` (9 passed); `npm test` completo em `frontend/`: NÃO terminou (`timeout 1200` estourou, exit 124, sem resumo no log; só ruído do jsdom "HTMLCanvasElement getContext"); não repetido, conforme AGENTS.md.
Não rodou: `npm test` completo do front-end (travou/estourou 20 min, ambiente); `osv-high.test.sh` (sem `jq`/`osv-scanner`). Na construção, `vitest related` (1659 testes) passou com o parse5 8.1.1.
Visual: não se aplica (nenhuma tela).
Achados:
- sugestão, código, `frontend/e2e/minha-conta.spec.ts` — `const abas = ABAS;` ficou como alias inútil; usar `ABAS` direto.
Instáveis: o caso "Perfil: salva nome e telefone, envia a foto..." falhou uma vez na construção e passou aqui (9 passed); não é do item.

### Rodada 2 — NAO_CONFERIDO — 2026-12-21, estado cd24fa84fb7efc8e3533fdca729a888b257370d0

Nova rodada sem mudança de código: `git diff 855ae63 cd24fa8 -- . ':!specs'` vazio (só o arquivo do item mudou, com a rodada 1). Critérios mantidos da rodada 1: CA1, CA2, CA4, CA5, CA6 PASSOU; CA7 PASSOU (parte local); CA3 NÃO CONFERIDO (sem `jq`/`osv-scanner`; confirmado de novo com `which`).
Revisado o diff do lock: só `parse5` 8.0.1 → 8.1.1 e `entities` 8.1.0 → 9.0.0 (exigido pelo parse5); `package.json` intacto.
Não rodou (igual à rodada 1): `npm test` completo do front-end (estourou 20 min na rodada 1; AGENTS.md proíbe repetir o comando travado) e `osv-high.test.sh`. Sem PR aberto ainda, então o CI ainda não é prova.
Achados:
- sugestão, código, `frontend/e2e/minha-conta.spec.ts` — `const abas = ABAS;` segue como alias inútil; usar `ABAS` direto.

## Entrega

Destrava o CI da `dev`: o job `security` reprovava por dois avisos do OSV-Scanner (GHSA-hjgg-fgrg-v37h no `tomcat-embed-core` 10.1.61 e GHSA-wp8c-jm64-5g84 no `parse5` 8.0.1), e o `e2e` reprovava por um teste de portal desatualizado.

- Back-end: `tomcat.version` 10.1.61 → 10.1.63 em `backend/pom.xml` (última da linha 10.1, só patch).
- Front-end: `parse5` 8.0.1 → 8.1.1 no `package-lock.json`, sem mudar o `package.json`. `entities` 8.1.0 → 9.0.0 entra no lock porque o `parse5` 8.1.1 exige.
- Teste: `frontend/e2e/minha-conta.spec.ts` passa a conferir as quatro abas do portal, com "Baixar Meus Dados" em Privacidade (as #117 e #118 criaram a aba e o teste não a conhecia). Nada de código de produto.
- `.gitleaksignore`: as 3 impressões digitais do commit 97bcab2 (falsos positivos, senha fictícia de teste) com o motivo, para o `security` do PR #929.

Verificação: rodada 2, NAO_CONFERIDO por ambiente (sem `jq` nem `osv-scanner` local, então o CI do PR é a prova do OSV; `npm test` completo estourou o tempo na rodada 1). Demais critérios conferidos local: `npm ls parse5`, `mvnw test` (exit 0), `npm run e2e:full -- e2e/minha-conta.spec.ts` (9 passed), lint, typecheck e build.

Decisões: Tomcat na 10.1.63 e não na 10.1.62 (D1); `parse5` só no lock, sem `overrides` (D2); o teste é que estava desatualizado, não o produto (D3).

Limitações: `const abas = ABAS;` ficou como alias (sugestão da verificação, não corrigida aqui). Depois do merge, conferir o `security` do #929 (só olhar o resultado). Caso instável já anotado na construção: "Perfil: salva nome e telefone, envia a foto..." (não é do item).
