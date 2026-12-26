# 116 — RF-AUD-03 · Exportar auditoria em CSV

Origem: issue #116 (RF-AUD-03, com RN-AUD-02, RN-AUD-05, RN-EXP-01, RN-EXP-02 e RN-EXP-04; `docs/especificacao/03-auditoria-e-lgpd.md` e `19-importacao-e-exportacao.md`; canvas `Historico.dc.html`, só o botão "Exportar CSV"). Branch: `item/116-exportar-auditoria-csv`.
Tempos: especificar 2 · construir 18 · verificar 15 (regressão 14; 1 rodada) · entregar 1

## 1. Objetivo

Na aba Configurações › Dados e segurança › Auditoria, o Coordenador e o Administrador baixam em CSV os registros do filtro atual, e a própria exportação fica registrada na auditoria.

Fora do escopo: painel do registro (RF-AUD-02, #115); CSV das outras listas e pacote completo (#151, #152); antes e depois, motivo e IP no arquivo; escolher colunas; gerar arquivo em segundo plano.

## 2. Requisitos

- R1 (RF-AUD-03, RN-EXP-01): "Exportar CSV" baixa todos os registros que atendem aos filtros atuais (período, pessoa, unidade e área), de todas as páginas, na ordem da lista, com as colunas da tela.
- R2 (RN-AUD-05, RN-EXP-02): só sai o que a pessoa vê na lista (Coordenador, a organização; Administrador, as unidades dele); Professor e portal não exportam; nada de outra organização.
- R3 (RF-AUD-03, RN-EXP-04): cada exportação grava um registro na auditoria, com os filtros usados e a quantidade.
- R4 (RN-EXP-01, D3): antes de baixar, a tela avisa que o arquivo leva dado pessoal.
- R5 (D1, D4): o arquivo abre no Excel em pt-BR com os mesmos textos da tela, sem código técnico e sem fórmula executável.

## 3. Critérios de aceite

- CA1 (R1): dado o Coordenador com mais de 25 registros e filtros ligados, quando chama `GET /api/v1/audit/export` com os mesmos parâmetros da lista, então recebe todos os registros do filtro (sem paginação), do mais recente para o mais antigo, e nenhum de fora dele.
- CA2 (R2): dado o Administrador da unidade A, então a exportação não traz registro da unidade B nem sem unidade, e `unitId=B` devolve zero registros; Professor, Aluno e Responsável recebem 403; sem sessão, 401; `actorId` ou `unitId` de outra organização devolve zero registros.
- CA3 (R3): quando a exportação responde 200, então existe um registro novo `audit.exported` (entidade `audit`) com a conta, o perfil, o IP, os filtros usados e a quantidade de linhas, que não está dentro do próprio arquivo; 401, 403 e 422 não gravam nada.
- CA4 (R1): dado filtro inválido (`area` desconhecida, data inválida, `to` antes de `from`), então 422 com o campo, como na lista.
- CA5 (R1, D5): dado filtro com mais de 50.000 registros, então 422 sem gravar nada, e a tela pede um período menor, sem citar o número; com 50.000 ou menos, exporta tudo.
- CA6 (R4): quando a pessoa clica em "Exportar CSV", então abre a confirmação com o aviso de dado pessoal; "Não" não chama a rota; "Sim, Exportar" baixa `auditoria-AAAA-MM-DD.csv`; se falhar, o erro aparece na janela, que continua aberta, e nada é baixado.
- CA7 (R5): o arquivo tem BOM UTF-8, separador `;`, fim de linha CRLF, aspas onde preciso, cabeçalho Data;Hora;Quem;O que Aconteceu;Onde;Área e os mesmos textos da tela; célula que começa por `=`, `+`, `-`, `@`, tabulação ou quebra de linha sai precedida de apóstrofo.
- CA8 (R1): o botão fica na linha de Filtros, funciona a 360 px, a janela passa no axe nos dois temas, e depois de exportar a lista mostra o registro "Auditoria Exportada" sem recarregar a página.

## 4. Plano técnico

- Dados: não muda (sem migração nem seed).
- API (`docs/openapi.yaml`): `GET /api/v1/audit/export?from&to&actorId&unitId&area` → `200 {items: [AuditItem]}`; 401, 403, 422 (`UNPROCESSABLE`, com `fields`). É GET para continuar valendo com a assinatura em somente leitura, como o download de dados do aluno (`StudentDataExport`).
- Back-end:
  - `backend/src/main/java/br/com/ctcore/audit/AuditLog.java`: separar de `list` a montagem do `where` e a consulta dos itens (com `subject` e unidade) em métodos privados, usados pela lista e pela exportação. Novo `export(who, filter, ip)`: `require(who)` e também `Permission.EXPORT_LISTS != NONE`; `parse` (sem página); numa transação, contar; acima de 50.000, `ApiStatusException(ErrorCode.UNPROCESSABLE, ...)` com o campo `from`; consultar; gravar com `AuditService.record` (injetar no construtor) `new AuditEntry(new AuditActor(ACCOUNT, who.accountId(), who.role().name()), "audit.exported", "audit", who.organizationId().toString(), unidade, null, {from, to, actorId, unitId, area não nulos + rows}, null, ip)`. Unidade do registro (D6). Atualizar o javadoc (a classe passa a gravar na exportação).
  - `AuditLogController.java`: `@GetMapping("/api/v1/audit/export")`, com `HttpServletRequest.getRemoteAddr()`, como em `AccountDataExportController`.
  - `AuditArea` não muda (prefixo `audit` já é Configurações).
- Interface:
  - A criar `frontend/src/lib/downloadCsv.ts`: `downloadCsv(fileName, header, rows)` com as regras do CA7 e o download por link, como `lib/downloadJson.ts`.
  - `frontend/src/features/data-security/AuditTab.tsx`: `primaryAction` do `ListPage` com `Button variant="secondary"` "Exportar CSV" e `ConfirmDialog` (`confirmLabel` "Sim, Exportar"). Ao confirmar: ler os filtros do endereço com `useQueryParams().get` (`from`, `to`, `actorId`, `unitId`, `area`; os mesmos que `fetchAudit` manda), chamar `api("/audit/export?...")`, montar as linhas com `formatDate`, `formatTime` e as funções `who`, `what`, `unit`, `area` que a tabela já usa, baixar e invalidar o cache das consultas (`queryClient.invalidateQueries()` de `lib/queryClient`). Erro: `ActionError` dentro da janela (padrão de `DataSecurityPage.TwoFactorTab`), com `message` própria quando o status é 422.
  - `i18n/pt-BR.json`: `audit.export.*` (botão, título, aviso, confirmar, texto do 422) e `audit.actions.audit_exported` = "Auditoria Exportada". Nome do arquivo com `todayIso()`.
  - `mocks/handlers.ts`: rota `/audit/export` reaproveitando o filtro de `auditList` (mesmo 403 e recorte do Administrador, sem paginação).
- Segurança: permissão no servidor; mesmo `scope` da lista (organização e unidade, mais RLS); a resposta não leva valores, IP nem motivo; neutralização de fórmula no CSV (nomes vêm de digitação).
- Telas que este item pode mudar: Configurações › Dados e segurança, aba Auditoria (botão e janela de confirmação).
- Riscos: `auditoriaAcoes.test.ts` reprova a ação nova sem texto (T1 já leva o texto). `api()` repete GET que estoura 20 s, o que pode gravar dois registros de exportação; os dois são verdadeiros e o limite de 50.000 mantém a resposta curta.

## 5. Tarefas

- [x] T1: rota de exportação em `AuditLog` e no controller, OpenAPI, texto `audit.actions.audit_exported` e casos novos em `AuditLogIT` (filtros sem paginação, perfis, unidades, outra organização, registro gravado e não gravado, 422, limite com `generate_series`) — cobre CA1 a CA5 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=AuditLogIT -Djacoco.skip=true`, `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest,AuditAreaTest'` e, em `frontend/`, `npx vitest run src/test/auditoriaAcoes.test.ts`
- [x] T2: `lib/downloadCsv.ts` e `downloadCsv.test.ts` — cobre CA7 — prova: em `frontend/`, `npx vitest run src/lib/downloadCsv.test.ts`
- [x] T3: botão, janela, textos, MSW e casos em `AuditTab.test.tsx` — cobre CA5 (tela), CA6, CA8 — prova: `npx vitest run src/features/data-security/AuditTab.test.tsx` e `npm run test:estrutura`
- [x] T4: em `e2e/auditoria.spec.ts`, exportar e conferir o download (nome e cabeçalho), dentro da moldura e a 360 px — cobre CA6, CA8 — prova: `npm run e2e:full -- auditoria`
- [x] T5: regerar as referências de `configuracoes-dados-seguranca` (botão novo) — cobre CA8 — prova: `npm run test:visual:docker -- --update-snapshots --workers=2 -g "configuracoes-dados-seguranca"`

## 6. Decisões

- D1: o servidor entrega os registros do filtro e grava a auditoria; o navegador monta o CSV com os textos da tela. Motivo: os textos das mais de 150 ações só existem em `pt-BR.json`. Alternativa: gerar o CSV no servidor, duplicando os textos em Java.
- D2 (muda o comportamento): as colunas são as da tela (Data, Hora, Quem com o perfil, O que Aconteceu, Onde, Área); sem antes e depois, motivo nem IP. Motivo: RN-EXP-01 (colunas visíveis) e a lista não expõe o resto. Alternativa: arquivo detalhado com os valores de cada campo.
- D3 (muda o comportamento): a confirmação com aviso de dado pessoal aparece sempre. Motivo: o arquivo leva nomes e, para conta sem nome, o e-mail. Alternativa: baixar direto.
- D4: CSV com `;`, BOM e CRLF, que o Excel em pt-BR abre direto; fórmula neutralizada com apóstrofo.
- D5 (muda o comportamento): no máximo 50.000 registros por arquivo; acima disso a tela pede um período menor, em vez de cortar o arquivo sem avisar. Alternativa: sem limite, ou geração em segundo plano como o pacote completo (#152).
- D6 (muda o comportamento): o registro da exportação leva a unidade filtrada (se estiver no alcance); sem filtro, a unidade do Administrador que só tem uma; nos demais casos, fica sem unidade (só o Coordenador vê, D1 da #114).
- D7: exige `AUDIT` e `EXPORT_LISTS`, que hoje valem para os mesmos perfis (Coordenador e Administrador).
- Suposição: não há arquivo de notas de versão no repositório (elas são publicadas pelo painel da plataforma); o item não cria nenhuma.

## Construção

- T1 — arquivos: `audit/AuditLog.java`, `audit/AuditLogController.java`, `AuditLogIT.java`, `docs/openapi.yaml`, `i18n/pt-BR.json` — prova: `mvnw verify ... -Dit.test=AuditLogIT -Djacoco.skip=true` → passou; `mvnw test -Dtest='OpenApiContractTest,ContractRoutesTest,AuditAreaTest'` → 9 testes, 0 falhas; `vitest run src/test/auditoriaAcoes.test.ts` → 2 passaram
- T2 — arquivos: `lib/downloadCsv.ts`, `lib/downloadCsv.test.ts` — prova: `npx vitest run src/lib/downloadCsv.test.ts` → passou
- T3 — arquivos: `features/data-security/AuditTab.tsx`, `AuditTab.test.tsx`, `mocks/handlers.ts`, `i18n/pt-BR.json` — prova: `vitest run AuditTab.test.tsx auditoriaAcoes.test.ts downloadCsv.test.ts` → 17 passaram; `npm run test:estrutura` → 1001 passaram
- T4 — arquivos: `e2e/auditoria.spec.ts` — prova: `npm run e2e:full -- auditoria` → 3 passaram
- T5 — arquivos: 4 referências — prova: `npm run test:visual:docker -- --update-snapshots --workers=2 -g "configuracoes-dados-seguranca"` → 4 passaram; imagens 1440 e 390 (claro) conferidas, só o botão novo na linha de Filtros
Testes do item: os acima; `npm run lint` e `npm run typecheck` sem erro
Desvios: invalidação do cache com `invalidateAll()` de `lib/queryClient` (helper que já existe) em vez de `queryClient.invalidateQueries()`; no IT do limite, o filtro `area=AGENDA` substitui o `delete` de uma linha (`audit_log` não aceita apagar); o título da janela é "Exportar a Auditoria em CSV?" (régua de textos R9, M1)
Referências visuais: `configuracoes-dados-seguranca-{1440,390}-{claro,escuro}.png` (botão "Exportar CSV")
Arquivos contáveis: 11

## Verificação

### Rodada 1 — OK — 26/12/2026, estado b1ec2eb0260a8bb56b3d31daacf4a4fa77935f49

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `AuditLogIT.export`: 30 registros do filtro (área, data, unidade), sem página, em ordem decrescente |
| CA2 | PASSOU | `AuditLogIT.exportReach` e `exportRefused`: recorte do Administrador, `unitId=B` vazio, outra organização vazia, 403 para Professor, Aluno e Responsável, 401 sem sessão |
| CA3 | PASSOU | `AuditLogIT.export`: `audit.exported` com conta, perfil, IP, filtros e quantidade, fora do arquivo; `exportRefused`: 401, 403 e 422 não gravam |
| CA4 | PASSOU | `AuditLogIT.exportRefused`: 422 com o campo para `area`, `from` e `to` |
| CA5 | PASSOU | `exportRefused` (50.000 exporta, 50.001 recusa sem gravar); `AuditTab.test.tsx` (422 pede período menor, sem número) |
| CA6 | PASSOU | `AuditTab.test.tsx` (confirmação, "Não", "Sim, Exportar", nome do arquivo, erro na janela) e e2e do download |
| CA7 | PASSOU | `downloadCsv.test.ts` (BOM, `;`, CRLF, aspas, fórmulas); cabeçalho e textos em `AuditTab.test.tsx` e no e2e |
| CA8 | PASSOU | botão na linha de Filtros (referências 390 e 1440 abertas), e2e a 360 px, axe nos dois temas, lista atualizada após exportar |

Comandos:
- `mvnw test` → 247 testes, 0 falhas; `mvnw verify -Dit.test=AuditLogIT -Djacoco.skip=true` → 10 testes, 0 falhas
- em `frontend/`: `lint`, `typecheck`, `build`, `test:estrutura` → sem erro
- `vitest run` de `AuditTab.test`, `DataSecurityPage.test`, `downloadCsv.test`, `auditoriaAcoes.test` → 25 passaram. O `vitest related` de `AuditTab.tsx` foi encerrado: a aba é importada pelo `App` e puxa quase a suíte inteira (regra de arquivo compartilhado; o resto é do CI)
- `npm run e2e:full -- auditoria` → 3 passaram (segue o padrão de rotas e telas)
- visual `configuracoes-dados-seguranca`, sem `--update-snapshots`: 1440 claro, 1440 escuro, 390 claro, 390 escuro → passaram
- Regras R1 a R15 na aba: sem violação (R3, R9, R13 e R15 conferidas no diff e nas imagens)

Achados:
- sugestão, código, `frontend/src/features/data-security/AuditTab.tsx` (`exportCsv`) — fechar a janela ("Não" ou Esc) com o pedido em andamento não cancela: o arquivo ainda é baixado quando a resposta chega
- sugestão, código, `AuditTab.tsx` (`ActionError` no 422) — o "Como resolver" é o genérico de `UNPROCESSABLE` ("Atualize a página e confira a situação atual do registro"), que não se aplica a período grande demais; a mensagem principal já diz a saída

## Entrega

O que muda: a aba Auditoria (Configurações › Dados e segurança) ganha o botão "Exportar CSV" na linha de Filtros. O arquivo traz os registros do filtro atual (área, período e unidade) inteiros, sem página, em ordem decrescente, com BOM, separador `;`, CRLF e escape de aspas e de fórmulas. Limite de 50.000 registros: acima disso o pedido é recusado com 422 e a mensagem pede um período menor. A exportação grava `audit.exported` (conta, perfil, IP, filtros e quantidade), fora do arquivo. Antes do download há uma confirmação ("Não" / "Sim, Exportar").

Como foi verificado: rodada 1 `OK` (estado b1ec2eb0). `AuditLogIT` (10 testes) cobre o recorte por perfil e unidade, a outra organização, 401/403/422 sem gravar e o limite; `AuditTab.test.tsx`, `downloadCsv.test.ts` e o e2e `auditoria` cobrem a confirmação, o nome do arquivo e o erro na janela; visual das 4 referências de Dados e segurança passou sem `--update-snapshots`.

Decisões: as decisões do item estão na seção 6 (Decisões) e num comentário `Decisão do agente:` na issue #116 (etiqueta `decidido pelo agente`); nada novo nesta entrega.

Limitações: fechar a janela com o pedido em andamento não cancela o download (achado da verificação, sugestão de código); o texto "Como resolver" do 422 é o genérico (sugestão, mesma origem). Nenhuma das duas bloqueia a entrega.
