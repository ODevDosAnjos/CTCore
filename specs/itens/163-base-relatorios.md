# 163 — Base dos relatórios: período, comparação, gráfico com tabela e CSV

Origem: issue #163 (RN-REL-01 a RN-REL-05 e RN-REL-07, com RN-EXP-01, RN-EXP-02 e RN-EXP-04; `docs/especificacao/21-relatorios.md` e `19-importacao-e-exportacao.md`; canvas `Relatorios.dc.html`, `RelatorioConsolidado.dc.html` e `ExportarRelatorios.dc.html`, só como histórico). Branch: `item/163-base-relatorios`.
Tempos: especificar 8 · construir 28 (2 rodadas) · verificar 32 (regressão 27; 2 rodadas) · entregar 3 (2 rodadas)

## 1. Objetivo

Entregar as peças que os relatórios (#164 a #167) reaproveitam, para Coordenador e Administrador: no servidor, período, período anterior, meses em andamento, alcance de unidades e registro da exportação; no front, atalhos de período, variação, gráfico com tabela e "Exportar CSV".

Fora do escopo: qualquer tela, rota, menu ou número de relatório (#164 a #167); o resumo do Professor (RN-REL-06, #167); janela de escolha de recorte do CSV; migração, seed, OpenAPI e MSW (não há rota nova).

## 2. Requisitos

- R1 (RN-REL-02, D2): o período tem os atalhos este mês, mês passado, últimos 3, 6 e 12 meses, ano atual e intervalo livre; sem período informado, vale os últimos 6 meses.
- R2 (RN-REL-02, D3, D4): todo período tem um período anterior de mesmo tamanho, e cada número pode mostrar a variação contra ele ("+8% vs. setembro").
- R3 (RN-REL-03): mês não encerrado aparece marcado, no gráfico e na tabela.
- R4 (RN-REL-04): gráfico e tabela saem dos mesmos dados e o gráfico é legível sem depender de cor.
- R5 (RN-REL-05, D5): o Administrador vê uma unidade por vez, só das suas; o Coordenador vê uma unidade ou todas, somadas e comparadas, e o total é a soma exata das unidades.
- R6 (RN-REL-07, RN-EXP-01, RN-EXP-02): há um "Exportar CSV" único para os relatórios, no formato que o Excel em pt-BR abre; Professor não exporta.
- R7 (RN-EXP-04): a exportação de relatório grava um registro na auditoria.
- R8 (RN-REL-01): a base só lê, não expõe nome de pessoa e nada de outra organização; o Professor não passa por ela.

## 3. Critérios de aceite

- CA1 (R1): dado o relógio em 26/10/2026, quando se escolhe cada atalho, então o intervalo é: este mês 01/10 a 26/10; mês passado 01/09 a 30/09; 3 meses 01/08 a 26/10; 6 meses 01/05 a 26/10; 12 meses 01/11/2025 a 26/10/2026; ano atual 01/01 a 26/10. No servidor, `from` e `to` vazios dão o mesmo que 6 meses.
- CA2 (R1): dado só um dos dois, data inválida, `to` antes de `from` ou mais de 60 meses, então 422 com o campo.
- CA3 (R2): dado período alinhado a meses (começa no dia 1º e termina no fim do mês ou hoje), então o anterior são os mesmos meses para trás, com o mesmo corte (01/10 a 26/10 compara com 01/09 a 26/09; 01/03 a 31/03 com 01/02 a 28/02); dado intervalo livre não alinhado, então são os N dias imediatamente antes.
- CA4 (R2): a variação é o percentual inteiro, com sinal, seta e o nome do período anterior ("setembro", "nov/2025 a abr/2026", "setembro, até o dia 26" ou "02/09 a 11/09/2026"); com anterior zero, aparece "sem comparação" em vez de percentual.
- CA5 (R3): dado hoje em outubro, então outubro vem com `inProgress` e aparece com "*" e a legenda "mês em andamento, ainda não fechado"; setembro não.
- CA6 (R4): dada uma ou mais séries, então cada valor do gráfico está na tabela; as séries se distinguem por padrão de preenchimento e legenda com texto; a 360 px o excesso rola dentro do bloco, alcançável por teclado; axe sem violação nos dois temas.
- CA7 (R5): Coordenador sem unidade recebe todas as unidades ativas da organização; com unidade, só ela. Administrador com unidade sua recebe só ela; sem unidade e com uma só, essa; sem unidade e com várias, 422; unidade de outro da mesma organização, 403. Unidade de outra organização, 404. Professor, Aluno e Responsável, 403.
- CA8 (R5): na tabela com várias unidades, a coluna de total é a soma exata das colunas das unidades.
- CA9 (R6): quando se clica em "Exportar CSV", então abre a janela dizendo o que sai; "Não" não busca nada; "Sim, Exportar" baixa o arquivo (BOM, `;`, CRLF, célula sem fórmula executável); se falhar, o erro aparece na janela, que continua aberta, e nada é baixado.
- CA10 (R7, R8): quando o registro da exportação é chamado por Coordenador ou Administrador, então grava `report.exported` com conta, perfil, IP, relatório, período, unidade e quantidade de linhas, sem nomes nem valores; Professor recebe 403 e nada é gravado. O registro aparece na auditoria como "Relatório Exportado".

## 4. Plano técnico

- Dados: não muda.
- API: não muda (sem rota nova; D1).
- Back-end, pacote a criar `backend/src/main/java/br/com/ctcore/report/`:
  - `ReportPeriod.java`: record com `from`, `to`, `previousFrom`, `previousTo` e `months` (`month` "AAAA-MM", `inProgress`); fábrica pura `of(String from, String to, LocalDate today)`. Erros com `ApiValidationException`, como em `AuditLog.parse`.
  - `ReportScope.java` (`@Service`): `resolve(who, unitId)` devolve as unidades (id, nome, fuso), se é consolidado e o `today` (a maior data entre os fusos das unidades, com o `Clock` injetado, como `PayableSummaries`). Exige `Permission.REPORTS` com acesso `FULL` (o Professor tem `OWN`); unidades de `UnitScope.reachable`; 404/403 como em `PayableSummaries.summary`.
  - `ReportExports.java` (`@Service`): `record(who, report, period, unitId, rows, ip)`, exige `ReportScope` e `Permission.EXPORT_LISTS`, grava por `AuditService.record` como `AuditLog.export`.
  - `audit/AuditArea.java`: prefixo `report` em `SETTINGS` (onde já está `audit`).
- Interface:
  - `frontend/src/components/query/PeriodFilter.tsx`: propriedade opcional `variant="report"`, que troca os atalhos; `shortcutRange` passa a aceitar as chaves novas. Sem a propriedade, nada muda.
  - A criar `frontend/src/components/report/`: `period.ts` (tipo do período como o servidor manda, rótulo do período anterior e texto da variação, para a `note` do `Stat`, sem tom de cor); `ReportChart.tsx` (barras em CSS, sem biblioteca, e a tabela, das mesmas props: categorias com `inProgress`, séries, formatador e total opcional); `ReportExport.tsx` (botão secundário e `ConfirmDialog`, `onExport` devolve nome, cabeçalho e linhas, baixa com `lib/downloadCsv`).
  - `frontend/src/i18n/pt-BR.json`: `report.*`, `query.periods.*` novos e `audit.actions.report_exported`.
  - `frontend/src/dev/Vitrine.tsx`: bloco com o filtro de relatório, o gráfico (uma e duas séries) e o botão de exportar.
- Segurança: alcance só pelo principal da sessão, com filtro por organização no código e RLS; o registro da auditoria não leva nomes nem valores.
- Telas que este item pode mudar: só a vitrine (`/dev/vitrine`, casos visuais `vitrine` e `vitrine-avisos`).
- Riscos: `ReportScope` e `ReportExports` só ganham rota nos itens #164 a #167, então aqui a prova é por IT do serviço; `AuditAreaTest` e `auditoriaAcoes.test.ts` reprovam a ação nova sem área ou sem texto (T2 leva os dois).

## 5. Tarefas

- [x] T1: `ReportPeriod` com teste unitário (relógio fixo, virada de ano, fevereiro, intervalo livre, erros) — cobre CA1, CA2, CA3, CA5 — prova: `./backend/mvnw -f backend/pom.xml test -Dtest=ReportPeriodTest`
- [x] T2: `ReportScope`, `ReportExports`, área e texto da ação, com `ReportBaseIT` (perfis, duas organizações, fuso, registro gravado e não gravado) — cobre CA7, CA10 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=ReportBaseIT -Djacoco.skip=true`, `./backend/mvnw -f backend/pom.xml test -Dtest=AuditAreaTest` e, em `frontend/`, `npx vitest run src/test/auditoriaAcoes.test.ts`
- [x] T3: atalhos de relatório no `PeriodFilter` e `period.ts`, com testes (relógio fixo) — cobre CA1, CA4 — prova: em `frontend/`, `npx vitest run src/components/report/period.test.ts src/components/query/ListPage.test.tsx`
- [x] T4: `ReportChart` com teste (mesma informação, padrões, marca do mês, total, axe) — cobre CA5, CA6, CA8 — prova: `npx vitest run src/components/report/ReportChart.test.tsx`
- [x] T5: `ReportExport` com teste (confirmar, desistir, falha, conteúdo do arquivo) — cobre CA9 — prova: `npx vitest run src/components/report/ReportExport.test.tsx`
- [x] T6: bloco na vitrine e referências regeradas — cobre CA6 — prova: `npx vitest run src/dev/Vitrine.test.tsx`, `npm run lint && npm run typecheck && npm run test:estrutura` e `npm run test:visual:docker -- --update-snapshots --workers=2 -g "vitrine"`

## 6. Decisões

- D1 (muda o comportamento; decisão do agente): o item entrega só a base, sem tela, rota nem item de menu; o menu "Relatórios" continua oculto. Motivo: a issue pede a base usada pelas telas, e tela sem número não aparece (RNF-57). Cada relatório cria a própria rota (dados e exportação) sobre `ReportScope`, `ReportPeriod` e `ReportExports`. Alternativa: criar já a tela `/relatorios` e rotas genéricas, sem dado para mostrar.
- D2 (muda o comportamento; decisão do agente): os atalhos de vários meses incluem o mês atual e terminam hoje; o padrão é "últimos 6 meses"; intervalo livre vai até 60 meses. Motivo: o canvas mostra maio a outubro com outubro em andamento. Alternativa: só meses fechados.
- D3 (muda o comportamento; decisão do agente): período em andamento compara com o mesmo corte do anterior (1 a 26 de outubro contra 1 a 26 de setembro). Motivo: "mesmo tamanho" (RN-REL-02); comparar com o mês inteiro mostraria queda falsa. Alternativa: comparar com meses inteiros.
- D4 (muda o comportamento; decisão do agente): a variação não tem cor de bom ou ruim, só sinal e seta, e sem base anterior não há percentual. Motivo: subir é bom no recebido e ruim no atraso. Alternativa: tom por número, que cada relatório pode pedir depois.
- D5 (muda o comportamento; decisão do agente): o Administrador com várias unidades vê uma por vez; o consolidado soma só unidades ativas. Motivo: RN-REL-05 e os mesmos números do Início e do seletor. Alternativa: somar as unidades do Administrador e incluir unidades desativadas.
- D6: o CSV é montado no navegador com os textos da tela e o servidor só registra a auditoria, como na issue 116; a janela usa o `ConfirmDialog` e não leva aviso de dado pessoal (só há nome, que não está na lista da RN-EXP-01).
- D7: gráfico em CSS, sem dependência nova; só barras, até algum relatório pedir outro tipo.
- D8: a propriedade nova do `PeriodFilter` é opcional e não muda as telas que já o usam, então o item não leva `sozinho`. O módulo continua `módulo: técnica`: a única tela tocada é a vitrine.

## 7. Construção

- T1: `report/ReportPeriod.java` e `ReportPeriodTest`. `test -Dtest=ReportPeriodTest,AuditAreaTest` → passou.
- T2: `report/ReportScope.java`, `report/ReportExports.java`, `audit/AuditArea.java` (prefixo `report`), `audit.actions.report_exported`, `ReportBaseIT`. IT → 4 de 4; `AuditAreaTest` e `auditoriaAcoes.test.ts` → passaram.
- T3: `PeriodFilter.tsx` (`variant="report"`), `report/period.ts`, `period.test.ts`, `PeriodFilterReport.test.tsx`; textos `report.*` e `query.periods.*`. Vitest → passou (com `ListPage.test.tsx`).
- T4: `report/ReportChart.tsx` (tabela pelo `DataTable`) e teste → passou.
- T5: `report/ReportExport.tsx` e teste → passou.
- T6: bloco "Relatórios" na `Vitrine.tsx` e linha em `docs/design/README.md`. `Vitrine.test.tsx`, `lint`, `typecheck`, `test:estrutura` (1018 de 1018) → passaram. Referências regeradas: `vitrine-{1440,390}-{claro,escuro}.png` (bloco novo); `vitrine-avisos` passou sem mudar.
- Visual: a primeira rodada (`--workers=2`) reprovou `vitrine` 1440 (claro e escuro) no limite de 5 s do print e `vitrine-avisos` (1440 e 390 claro) esperando a vitrine carregar; com `--workers=1` sobrou o 1440 escuro, pelo mesmo limite, que passou rodado sozinho. Instável por carga; a página ficou mais alta com o bloco novo, o que pode pesar no 1440. Conferência sem `--update-snapshots` fica para a verificação.
- Não rodou (fica para o CI): suíte visual inteira, `mvnw verify` completo, `test:cov`, `e2e`.
- Arquivos contáveis: 16.
- Desvios: (1) rótulo do período anterior com vários meses e corte no meio do mês sai sem o "até o dia N" ("nov/2025 a abr/2026"), como no exemplo do CA4; (2) a barra do gráfico só desenha valor positivo, o negativo aparece na tabela (marcado com `ponytail:`); (3) teste a mais, `PeriodFilterReport.test.tsx`.

### Correção da entrega

- Rodada de correção 1. Causa: ambiente (a `dev` avançou com `dbe13e2b`, #152, durante a entrega).
- `git merge origin/dev` com conflito só em `audit/AuditArea.java`: ficaram os dois prefixos em `SETTINGS`, `import_batch` (#152) e `report` (#163). `pt-BR.json` mesclou sozinho, sem chave repetida. Commit `Merge origin/dev into item/163`.
- Depois da mesclagem: `verify -Dtest=ReportPeriodTest,AuditAreaTest -Dit.test=ReportBaseIT` → 20 unitários e 4 de 4 IT; `lint`, `typecheck` → passaram; `vitest run src/components/report ListPage.test.tsx auditoriaAcoes historicoAcoes Vitrine.test.tsx` → 34 de 34; `numeracao.sh` → sem repetição.

## 8. Verificação

### Rodada 1 — OK — 8adc3aed38ccd478b15720640e0c9ebda8ffc126

| Critério | Status | Evidência |
| --- | --- | --- |
| CA1 | PASSOU | `period.test.ts` (seis atalhos em 26/10/2026 e virada do ano), `PeriodFilterReport.test.tsx`, `ReportPeriodTest.defaults` |
| CA2 | PASSOU | `ReportPeriodTest.invalid` (422 com o campo) e `limit` (60 meses passam) |
| CA3 | PASSOU | `ReportPeriodTest.previous` (mesmo corte, fevereiro e bissexto, intervalo livre) |
| CA4 | PASSOU | `period.test.ts` (quatro formas do rótulo, sinal, seta, "sem comparação"); vários meses com corte sai sem "até o dia N" (desvio 1, aceito) |
| CA5 | PASSOU | `ReportPeriodTest.defaults` e `ReportChart.test.tsx` ("*" e legenda) |
| CA6 | PASSOU | `ReportChart.test.tsx`; Chromium a 360 px em `/dev/vitrine`, temas claro e escuro: página sem rolagem horizontal (360 de 360), tabela de duas séries rola no bloco (258 de 226), axe sem violação nos blocos "Relatórios" e na janela |
| CA7 | PASSOU | `ReportBaseIT` 4 de 4 (perfis, unidades, desativada, outra organização) |
| CA8 | PASSOU | `ReportChart.test.tsx` (coluna Total igual à soma) |
| CA9 | PASSOU | `ReportExport.test.tsx` (desistir, BOM, `;`, CRLF, fórmula neutralizada, falha mantém a janela) |
| CA10 | PASSOU | `ReportBaseIT` (campos gravados, nada gravado sem permissão), `auditoriaAcoes.test.ts`, `historicoAcoes.test.ts`, `AuditAreaTest` no `mvnw test` |

Comandos:
- `mvnw test` → 265 testes, 0 falhas; `verify -Dit.test=ReportBaseIT` → 4 de 4.
- `lint`, `typecheck`, `build` → passaram; `test:estrutura` → 1018 de 1018.
- `vitest run src/components/report ListPage.test.tsx auditoriaAcoes historicoAcoes src/dev` → 34 de 34; `src/features/charges/DailyReceipts src/features/payables` (usam o `PeriodFilter`) → 75 de 75.
- `vitest related` com `Vitrine.tsx` foi interrompido por mim: o `App.tsx` importa a vitrine e puxa a suíte inteira, que é do CI. `PeriodFilter.tsx` e o i18n ficam fora do `related` (arquivos compartilhados).
- `e2e:full -- erros-sistema.spec.ts` (inclui a vitrine a 360 px) → 5 de 5.
- `test:visual:docker -- -g "vitrine" --workers=2`, sem atualizar → 9 de 9 (`vitrine` e `vitrine-avisos`, 1440 e 390, claro e escuro; `css /dev/vitrine depois /alunos`).
- Ficam para o CI: suíte visual inteira, `mvnw verify` completo, `test:cov`, `e2e` inteiro.

Especificação contra a issue: a base sem tela, rota nem migração está registrada em D1 e na issue; sem achado.

Achados obrigatórios: nenhum.

Sugestões (não impedem):
1. `lib/downloadCsv` põe apóstrofo em célula que começa com "-"; o primeiro relatório com valor negativo (#164) sairia como texto no Excel.
2. `ReportExport`: clicar em "Não" enquanto a exportação está em andamento ainda baixa o arquivo quando ela termina.

Resultado: **OK**.

### Rodada 2 — OK — c7d7ec8424acd629857ea263a9471301387c0d62

Depois da mesclagem da `dev` (`dbe13e2b`, #152). Fora `specs/`, o diff do item contra a base só difere do da rodada 1 em `audit/AuditArea.java`: a resolução do conflito mantém `import_batch` (#152) e `report` (#163) em `SETTINGS`. A rodada 1 não deixou achado obrigatório.

| Critério | Status | Evidência |
| --- | --- | --- |
| CA1, CA2, CA3, CA5 | PASSOU | `ReportPeriodTest` 18 de 18; vitest do item |
| CA4, CA8, CA9 | PASSOU | vitest do item |
| CA6 | PASSOU | `ReportChart.test.tsx` e `e2e` da vitrine a 360 px; conferência manual no Chromium mantida da rodada 1 |
| CA7 | PASSOU | `ReportBaseIT` 4 de 4 |
| CA10 | PASSOU | `ReportBaseIT`, `AuditAreaTest` 2 de 2, `auditoriaAcoes` e `historicoAcoes` |

Comandos:
- `mvnw test` → 268 testes, 0 falhas; `verify -Dit.test=ReportBaseIT` → 4 de 4.
- `lint`, `typecheck`, `build` → passaram; `test:estrutura` → 1019 de 1019.
- `vitest run src/components/report ListPage.test.tsx auditoriaAcoes historicoAcoes src/dev DailyReceipts src/features/payables` → 109 de 109.
- `e2e:full -- erros-sistema.spec.ts` → 5 de 5.
- `test:visual:docker -- -g "vitrine" --workers=2`, sem atualizar → 9 de 9 (`vitrine` e `vitrine-avisos`, 1440 e 390, claro e escuro; `css /dev/vitrine depois /alunos`).
- `numeracao.sh` → sem repetição.
- Ficam para o CI: suíte visual inteira, `mvnw verify` completo, `test:cov`, `e2e` inteiro. O CI verde do PR #1163 é de `cd5a6352`, anterior à mesclagem; vale o do próximo push.

Achados obrigatórios: nenhum. As duas sugestões da rodada 1 continuam.

Resultado: **OK**.

## 9. Entrega

Closes #163

- **O que muda:** base dos relatórios (#164 a #167). No servidor, `ReportPeriod`, `ReportScope` e `ReportExports` (ação de auditoria `report.exported`); no front, atalhos de relatório no `PeriodFilter` (`variant="report"`), variação contra o período anterior, `ReportChart` (barras e tabela) e `ReportExport` (CSV). Sem tela, rota, menu, migração nem mudança de API; a única tela tocada é a vitrine.
- **Verificação:** rodadas 1 e 2 OK (`mvnw test`, `ReportBaseIT`, `lint`, `typecheck`, `build`, `test:estrutura`, testes do item, `e2e` de erros do sistema e visual da vitrine). Suíte visual inteira, `mvnw verify` completo, `test:cov` e `e2e` inteiro ficam para o CI.
- **Decisões do agente (D1 a D5):** só a base, sem tela; atalhos terminam hoje, padrão de 6 meses, intervalo livre até 60; mês em andamento compara com o mesmo corte; variação sem cor; Administrador vê uma unidade por vez e o consolidado soma só as ativas.
- **Referências visuais regeradas** (bloco novo na vitrine): `vitrine-1440-claro`, `vitrine-1440-escuro`, `vitrine-390-claro`, `vitrine-390-escuro`.
- **Limitações:** o rótulo de vários meses com corte sai sem "até o dia N"; a barra não desenha valor negativo (aparece na tabela); CSV com célula começando em "-" sai como texto no Excel (ver no #164); clicar em "Não" com a exportação em andamento ainda baixa o arquivo.

- **Conflito com a base (PR #1163), resolvido:** a `dev` avançou com `dbe13e2b` (#152); em `AuditArea.java` ficaram os dois prefixos (`import_batch` e `report`). Rodada 2 da verificação OK depois da mesclagem.
