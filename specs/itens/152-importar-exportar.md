# 152 — RF-IMP-01 · Configurações › Importar e exportar

Origem: issue #152 (RF-IMP-01, RN-IMP-01, RN-IMP-10, RN-IMP-11; `docs/especificacao/19-importacao-e-exportacao.md`; canvas `ImportarDados.dc.html`, só histórico). Branch: `item/152-importar-exportar`.
Tempos: especificar 6 · construir 75 (3 rodadas) · verificar 60 (regressão 50; 4 rodadas) · entregar 7

## 1. Objetivo

Na aba Configurações › Dados e segurança › Importar e exportar, o Coordenador e o Administrador baixam os modelos de planilha da unidade, veem a última importação de cada tipo e os lotes, e desfazem um lote sem movimentação. O servidor passa a receber o arquivo de importação, dentro dos limites, e a apagá-lo no prazo.

Fora do escopo: assistente e botão "Importar", relação de colunas, prévia e gravação dos registros (RF-IMP-02, #153); convites do portal (RF-IMP-03, #154); "Gerar pacote completo" e CSV das listas (#151).

## 2. Requisitos

- R1 (RF-IMP-01, RN-IMP-12): a aba "Importar e exportar" aparece em Dados e segurança para quem tem a permissão de importar (Coordenador; Administrador nas unidades dele); Professor e portal não têm acesso.
- R2 (RF-IMP-01, D2): há um cartão por tipo (Alunos e responsáveis, Dívidas antigas, Professores, Turmas, Planos, Histórico de graduações) com "Baixar modelo" e a última importação.
- R3 (RN-IMP-01): o modelo sai em XLSX ou CSV, com as colunas do tipo.
- R4 (RN-IMP-01): a aba trabalha com uma unidade por vez.
- R5 (RN-IMP-01, D3): o servidor só aceita arquivo de importação XLSX ou CSV, de uma unidade, com até 5 MB e 5.000 linhas de dados.
- R6 (RN-IMP-11): o arquivo aceito é guardado e apagado em até 30 dias.
- R7 (RF-IMP-01, RN-IMP-10): a aba lista os lotes da unidade, com tipo, data, autor e quantidades.
- R8 (RN-IMP-10, D4): um lote sem movimentação pode ser desfeito por completo; com movimentação, não.
- R9 (RN-IMP-12): o envio do arquivo e o desfazer vão para a auditoria.

## 3. Critérios de aceite

- CA1 (R1): Coordenador e Administrador veem a aba entre "Auditoria" e "Duas etapas", em `?aba=importar-exportar`, dentro da moldura; Professor, Aluno e Responsável recebem 403 em toda rota `/api/v1/imports/**`; sem sessão, 401.
- CA2 (R1, R4): o Administrador da unidade A não baixa, não envia, não lista nem desfaz nada da unidade B (403/404), e nada de outra organização aparece ou muda.
- CA3 (R3): para cada um dos seis tipos, `GET /imports/templates/{type}?format=csv` devolve a linha de cabeçalho do tipo (UTF-8 com BOM, `;`) e `format=xlsx` devolve uma planilha que abre no Excel com o mesmo cabeçalho; tipo ou formato desconhecido dá 422 (ou 404 no tipo).
- CA4 (R5): arquivo CSV ou XLSX com 5.000 linhas de dados é aceito; com 5.001, acima de 5 MB, de outro formato, corrompido ou sem linha de dados, 422 com a mensagem do motivo, e nada é guardado.
- CA5 (R6): o arquivo aceito fica em `import_file` com a unidade; a rotina diária o apaga (armazenamento e registro) com 30 dias e não antes.
- CA6 (R2, R7): com lotes na unidade, cada cartão mostra a data e a quantidade do último lote não desfeito do seu tipo (ou "Nenhuma importação") e a lista mostra os lotes do mais recente para o mais antigo, com autor, linhas, importadas e com erro.
- CA7 (R8): desfazer um lote sem movimentação remove todos os registros dele (e os que só existem por causa deles), marca o lote como desfeito com autor e data, e não toca em registro fora do lote; repetir dá 409.
- CA8 (R8): se qualquer registro do lote teve pagamento (ou tentativa ou comprovante), edição, graduação ou aceite, ou é usado por registro de fora do lote, o desfazer dá 409 e nada é apagado; na lista o lote aparece sem "Desfazer", com o texto do motivo. Cobrança automática em aberto, sem pagamento, de matrícula do lote não bloqueia e é apagada junto.
- CA9 (R8): "Desfazer" abre confirmação; "Não" não chama a rota; "Sim, Desfazer" desfaz e atualiza cartões e lista; o erro aparece na janela.
- CA10 (R9): envio aceito grava `import_file.uploaded` e o desfazer grava `import_batch.undone` (tipo, unidade e quantidade, sem dado pessoal nem nome do arquivo); recusa e 409 não gravam.
- CA11 (R2, R4, R7): com "Todas as Unidades", a aba pede para escolher uma unidade; há os estados carregando, vazio, erro e sem permissão; funciona a 360 px e passa no axe nos dois temas.

## 4. Plano técnico

- Dados (migração com o próximo número livre; hoje `V131`):
  - `import_batch` (id, organization_id, unit_id, type, created_by_account_id, created_at, total_rows, imported_rows, error_rows, undone_at, undone_by_account_id).
  - `import_batch_item` (batch_id, organization_id, kind, record_id), com `kind` em STUDENT, GUARDIAN, ENROLLMENT_MODALITY, CHARGE, GRADUATION, TEACHER, TRAINING_CLASS, PLAN.
  - `import_file` já existe (V90); a unidade passa a ser preenchida. RLS como nas outras tabelas. Seed `infra/seed/NN-import-batch.sql` com um lote fictício.
- API (`docs/openapi.yaml`, todas com `unitId` e permissão `IMPORT`):
  - `GET /api/v1/imports/templates/{type}?format=csv|xlsx`
  - `POST /api/v1/imports/files` (multipart `file`, `type`) → `{id, rows}`; consumida pela #153.
  - `GET /api/v1/imports/batches?unitId=&page=` → página de lotes com `undoable`; inclui a última importação por tipo.
  - `POST /api/v1/imports/batches/{id}/undo`
- Back-end, pacote novo `br.com.ctcore.imports` (a criar):
  - tipos e colunas em um só `enum` (a #153 usa o mesmo); modelo CSV e XLSX com `java.util.zip`, sem dependência nova; contagem de linhas do XLSX com StAX (primeira aba, linhas não vazias, limite de bytes descompactados contra zip bomb).
  - guardar com `FileStorage` (como a foto da conta) e inserir em `import_file`; a limpeza é a `ImportFileRetentionJob`, sem mudança.
  - desfazer em uma transação: travar o lote, conferir bloqueios (registro em `audit_log` por conta ou portal sobre o registro depois do lote, fora download; pagamento, tentativa ou comprovante; graduação ou aceite de aluno do lote; uso por registro de fora do lote) e apagar em ordem de dependência, com as tabelas filhas. Violação de chave estrangeira que escape vira 409 (rede de segurança).
  - `AuditArea`: prefixo `import_batch` em Configurações.
- Interface:
  - `frontend/src/features/data-security/ImportTab.tsx` (a criar) e a aba em `DataSecurityPage.tsx`, se `permissions.IMPORT !== "NONE"`; unidade por `useUnitScope` (como `GraduationsPage`); cartões com `Card`, lista com o componente de tabela já usado na aba Auditoria, confirmação com `ConfirmDialog`, erro com `ActionError`. Modelo: menu "XLSX" / "CSV" com as peças existentes.
  - `i18n/pt-BR.json`: `imports.*`, `audit.actions.import_file_uploaded` e `import_batch_undone`. MSW em `mocks/handlers.ts`.
- Segurança: permissão e unidade no servidor, filtro por organização e RLS; arquivo validado pelo conteúdo, não pelo nome; nome original não é guardado nem vai para log.
- Telas que este item pode mudar: Configurações › Dados e segurança: aba nova Importar e exportar; abas Auditoria e Duas etapas só na barra de abas.
- Riscos: o desfazer apaga de várias tabelas; a #153 precisa registrar em `import_batch_item` tudo o que criar (e, se criar filha nova, incluí-la no desfazer). Até a #153, lotes só existem em teste e seed.

## 5. Tarefas

- [x] T1: atualizar `19-importacao-e-exportacao.md` (D2, D4), migração, seed — base de CA6 a CA8 — prova: `bash infra/scripts/numeracao.sh`
- [x] T2: tipos, modelos CSV e XLSX, rota, OpenAPI e testes — cobre CA3 (e CA1, CA2 da rota) — prova: teste unitário do gerador e IT `ImportTemplateIT`
- [x] T3: envio do arquivo com limites, auditoria, OpenAPI — cobre CA4, CA5, CA10 — prova: teste unitário da contagem e IT `ImportFileIT`
- [x] T4: lista de lotes e desfazer, OpenAPI, `AuditArea` — cobre CA2, CA6, CA7, CA8, CA10 — prova: IT `ImportBatchIT` (um caso por tipo de registro e por bloqueio, isolamento e perfis) e `-Dtest='OpenApiContractTest,ContractRoutesTest,AuditAreaTest'`
- [x] T5: aba, textos e MSW — cobre CA1, CA6, CA8, CA9, CA11 — prova: `npx vitest run src/features/data-security`, `npm run test:estrutura`, `npx vitest run src/test/auditoriaAcoes.test.ts src/test/historicoAcoes.test.ts`
- [x] T6: `e2e/importar-exportar.spec.ts` (moldura, baixar modelo, desfazer, 360 px, axe) — cobre CA1, CA9, CA11 — prova: `npm run e2e:full -- importar-exportar`
- [x] T7: caso visual `configuracoes-importar-exportar` e referências das abas vizinhas — cobre CA11 — prova: `npm run test:visual:docker -- --update-snapshots --workers=2 -g "configuracoes-(importar-exportar|dados-seguranca|duas-etapas)"`

## 6. Decisões

- D1 (muda o comportamento): a #152 não mostra "Importar", "Enviar convites do portal" nem "Gerar pacote completo"; entram com a #153, a #154 e a #151 (RNF-57). Alternativa: trazer o assistente para este item, que tem issue própria.
- D2 (muda o comportamento): um cartão para cada um dos seis tipos da especificação (o canvas tem três); "Dívidas antigas" é um arquivo à parte, não uma aba da planilha de alunos, porque o CSV não tem abas. A especificação é ajustada.
- D3: a rota de envio (limites e guarda do arquivo) entra aqui, sem tela, para RN-IMP-01 e RN-IMP-11 valerem e terem teste; a #153 a usa.
- D4 (muda o comportamento): "movimentação" inclui também o uso por registro de fora do lote (ex.: turma do lote com matrícula manual). Cobrança automática em aberto, sem pagamento, não é movimentação (a regra não a cita) e sai junto com a matrícula. Alternativa: bloquear, o que impediria desfazer depois da primeira geração mensal.
- D5: os cabeçalhos dos modelos ficam no servidor, junto dos tipos, para o leitor da #153 usar a mesma lista; baixar modelo vazio não grava auditoria (não sai dado, RN-EXP-04).
- D6: os lotes não têm número ("#14" do canvas); tipo, data e autor os identificam.
- Suposição: não há arquivo de notas de versão no repositório.

## Construção

- T1: `V131__import_batch.sql` (tabelas, `import_batch_records`, `import_batch_blocker`, `undo_import_batch`), `infra/seed/43-importacoes.sql`, especificação 19 (D2, D4). `bash infra/scripts/numeracao.sh` e `SeedDataIT`: passaram.
- T2: `imports/ImportType`, `Spreadsheets`, `ImportController`, OpenAPI. `SpreadsheetsTest` (3) e `ImportTemplateIT` (2): passaram.
- T3: `Imports.upload`, 422 para arquivo acima de 5 MB em `ApiExceptionHandler`. `ImportFileIT` (3) e `ImportFileRetentionJobIT`: passaram.
- T4: `Imports.batches` e `undo`, `AuditArea`. `ImportBatchIT` (11), `OpenApiContractTest`, `ContractRoutesTest`, `AuditAreaTest`: passaram. `mvnw test`: passou.
- T5: `ImportTab.tsx`, `DataSecurityPage.tsx`, `pt-BR.json`, `mocks/imports.ts`, `ImportTab.test.tsx`, `AuditTab.test.tsx` (a lista de abas ganhou a nova). `vitest run` de data-security, auditoriaAcoes, historicoAcoes, casos e i18n: 345 passaram; `test:estrutura`: 1011 passaram; `lint`, `typecheck`, `build`: passaram.
- T6: `e2e/importar-exportar.spec.ts`; `e2e/auditoria.spec.ts` (o Administrador agora tem duas abas). `e2e:full -- importar-exportar auditoria duas-etapas`: 7 passaram.
- T7: caso `configuracoes-importar-exportar` (perfil Administrador, uma unidade). `test:visual:docker -- --update-snapshots -g "configuracoes-(importar-exportar|dados-seguranca|duas-etapas)"`: 12 passaram; 4 referências novas e 8 regeradas (barra de abas com a aba nova).

Regressão: a construção não roda a suíte inteira. O `vitest related` dos arquivos alterados foi interrompido aos 10 min, porque `DataSecurityPage` é importada pelo App e puxa quase a suíte inteira (arquivo compartilhado, fica para o CI).

Desvios:
- O modelo de Alunos separa "endereço" em CEP, Logradouro, Número, Complemento, Bairro, Cidade e Estado, que são os campos do cadastro.
- O papel do back-end não tem DELETE em alunos, matrículas, cobranças e graduações; o desfazer passa pela função `undo_import_batch` (security definer, só lote sem movimentação da organização da sessão).
- O plano citava bloqueio por rascunho de matrícula e por benefício de professor: as duas colunas não existem mais (V72, V115).
- Para a issue 153: gravar `import_batch.created_at` no fim da importação (auditoria posterior conta como edição) e registrar em `import_batch_item` tudo o que criar, inclusive a graduação de origem. A conta criada para um responsável importado não é apagada no desfazer.

### Correção da entrega

- CI do PR 1162 (causa: produto): em `frontend/src/mocks/imports.ts`, os dois handlers com parâmetro passam a usar `{type}` e `{id}`, como o contrato (o de desfazer tinha o mesmo erro, ainda não apontado). `lint`, `typecheck`, `vitest run src/mocks/msw.test.ts src/features/data-security` (36 testes) e `e2e:full -- importar-exportar` (1): passaram.

### Correção da entrega (conflito com a base)

- Causa: produto (conflito com a base, `origin/dev` em `05a3d277`, #149 e #150). `git merge origin/dev`; conflitos em `AuditArea.java`, `docs/openapi.yaml` e `mocks/handlers.ts` resolvidos mantendo os dois lados. Renumerados: `V131__import_batch.sql` para `V132__` e seed `43-importacoes.sql` para `44-`. Commit `Merge origin/dev into item/152`.
- `mvnw clean verify` só com `OpenApiContractTest`, `ContractRoutesTest`, `AuditAreaTest`, `SpreadsheetsTest`, `ImportTemplateIT`, `ImportFileIT`, `ImportBatchIT`, `SeedDataIT`, `ImportFileRetentionJobIT` (`-Djacoco.skip=true`): passaram. `numeracao.sh`: passou.
- `lint`, `typecheck`, `build`; `test:estrutura`: 1019 passaram; `vitest run src/mocks/msw.test.ts src/features/data-security src/test/auditoriaAcoes.test.ts src/test/historicoAcoes.test.ts visual src/i18n`: 353 passaram; `e2e:full -- importar-exportar auditoria duas-etapas`: 7 passaram. Visual: fica para a verificação.

## Verificação

### Rodada 1 — CORRIGIR_CODIGO — 0967d51bc093bde0293fab1383ce8f7d72ee331a

| CA | Status | Evidência |
| --- | --- | --- |
| CA1 | PASSOU | ITs `access` das três classes (401/403); `ImportTab.test` CA1; e2e na moldura |
| CA2 | PASSOU | ITs: outra unidade e outra organização 403/404, nada muda |
| CA3 | PASSOU | `ImportTemplateIT`, `SpreadsheetsTest`; XLSX gerado por `Spreadsheets.xlsx` aberto no Excel com o mesmo cabeçalho |
| CA4 | PASSOU | `ImportFileIT` `accepted`/`refused`, `SpreadsheetsTest` |
| CA5 | PASSOU | `ImportFileIT` (unidade e armazenamento); prazo pela `ImportFileRetentionJob`, sem mudança (`ImportFileRetentionJobIT` registrado na construção) |
| CA6 | PASSOU | `ImportBatchIT.undoStudents`, `ImportTab.test` |
| CA7 | PASSOU | `ImportBatchIT` `undoStudents`, `undoPartialKinds`, `undoCatalog` |
| CA8 | NÃO PASSOU | achado A1 |
| CA9 | PASSOU | `ImportTab.test` CA9, e2e |
| CA10 | PASSOU | `ImportFileIT`, `ImportBatchIT` |
| CA11 | PASSOU | `ImportTab.test` (estados, Todas as Unidades, axe 360 px nos dois temas), e2e (360 px, axe claro), visual nos dois temas |

Comandos (todos passaram):

- `mvnw test`: 250 testes, 0 falhas.
- `mvnw verify -Dit.test=ImportTemplateIT,ImportFileIT,ImportBatchIT -Djacoco.skip=true`: 16 testes, 0 falhas.
- `npm run lint`, `typecheck`, `build`; `test:estrutura`: 1011 passaram.
- `npx vitest run src/features/data-security src/test/auditoriaAcoes.test.ts src/test/historicoAcoes.test.ts visual src/i18n`: 345 passaram (`vitest related` não usado: `ImportTab` chega ao App e puxa quase a suíte inteira).
- `npm run e2e:full -- importar-exportar auditoria duas-etapas`: 7 passaram.
- `npm run test:visual:docker -- -g "configuracoes-(importar-exportar|dados-seguranca|duas-etapas)" --workers=2` (sem atualizar): 12 passaram.
- Segue o padrão de rotas e telas: `test:estrutura` verde e e2e da aba dentro da moldura.

Achados obrigatórios:

- **A1 (código, CA8, RN-IMP-10)** — `V131__import_batch.sql`, `import_batch_blocker`. Em lote que só leva `ENROLLMENT_MODALITY` (aluno que já existia, RN-IMP-04), o aluno não está em `students` nem em `touched`. Esperado: edição ou graduação da matrícula importada dá `EDITED`/`GRADUATION`. Observado: o lote continua desfazível e o desfazer apaga a modalidade. Evidência: banco descartável com as migrações; lote com uma `ENROLLMENT_MODALITY`; depois de um `audit_log` `student.plan_changed` (`entity_type` student, `entity_id` do aluno, como grava `Enrollments`) e de um `student_graduation` do aluno na modalidade importada, `import_batch_blocker` devolveu `null` nas duas vezes. Corrigir: considerar o aluno das matrículas em `mods`: auditoria das ações sobre a modalidade (`student.plan_changed`, `class_changed`, `modality_transferred`, `modality_ended`, reativação e inativação manual, graduação) posterior ao lote, e `student_graduation` desse aluno na mesma `modality_id`, fora de `grads`, registrada depois do lote. Cobrir com casos no `ImportBatchIT` (aluno fora do lote).
- **A2 (código, R8)** — `ImportTab.tsx`, colunas `total`, `imported`, `errors`: contagens alinhadas à esquerda (visível em `configuracoes-importar-exportar-1440-claro.png`). Esperado: centro (`align: "center"`). Regerar as referências da tela.
- **A3 (código, R1)** — `ImportTab.tsx`, coluna `date`: "02/09/2026 10h00" junta data e hora. Esperado: colunas separadas, como na `AuditTab` (`formatDate` e `formatTime`). Regerar junto com A2.

Sugestões:

1. `POST /imports/files` não tem handler MSW (não há tela ainda; a #153 vai precisar).
2. `charge.reminder_sent` conta como edição: um lembrete enviado impede desfazer as dívidas antigas.
3. `import_batch_blocker` busca em `audit_log` sem `entity_type`, então não aproveita `audit_log_org_entity`; roda por lote da página.
4. Para a #153: responsável novo (do lote) ligado a aluno que já existia deixa o lote sempre `IN_USE`.
5. O arquivo do item não registra a contagem de arquivos.

Resultado: **CORRIGIR_CODIGO** (causa: produto).

### Correção da rodada 1

- A1 (causa: produto): `V131__import_batch.sql`, `import_batch_blocker` olha também o aluno das modalidades do lote (auditoria com o `modalityRowId` posterior ao lote; graduação na mesma modalidade depois do lote). `ImportBatchIT.blockedModalityOnly` (edição e graduação, aluno fora do lote): `verify -Dit.test=ImportBatchIT`, 13 testes, 0 falhas.
- A2 e A3: `ImportTab.tsx` com contagens no centro e colunas Data e Hora separadas; `imports.columns.time` em `pt-BR.json`. `lint`, `typecheck`, `test:estrutura`, `vitest run src/features/data-security src/i18n` (41) e `e2e:full -- importar-exportar`: passaram.
- Referências: `test:visual:docker -- --update-snapshots -g "configuracoes-importar-exportar"`: 4 passaram; regeradas as duas de 1440 (as de 390 não mudam, são cartões).

### Rodada 2 — OK — 288d1db9e16b82c28d60b5648052629bfa7cee9e

Diff lido desde a rodada 1 (`0967d51b..288d1db9`): `V131__import_batch.sql` (`import_batch_blocker`), `ImportBatchIT`, `ImportTab.tsx`, `pt-BR.json` e as duas referências de 1440.

| CA | Status | Evidência |
| --- | --- | --- |
| CA8 | PASSOU | A1 corrigido: `ImportBatchIT.blockedModalityOnly` (edição e graduação de aluno de fora do lote dão 409 e a modalidade fica); as ações sobre modalidade em `Enrollments` e `ManualDeactivation` gravam `modalityRowId` em `before_data`/`after_data`, que o bloqueio lê |
| CA6, CA9, CA11 | PASSOU | a tela mudou só nas colunas: `ImportTab.test` (no `vitest run`), e2e e visual |
| CA1 a CA5, CA7, CA10 | PASSOU | mantido da rodada 1; os testes rodaram de novo |

Achados da rodada 1: A1 corrigido; A2 corrigido (Linhas, Importadas e Com Erro no centro); A3 corrigido (Data e Hora em colunas separadas). A2 e A3 conferidos em `configuracoes-importar-exportar-1440-claro.png`.

Comandos (todos passaram):

- `mvnw test`: 250 testes, 0 falhas.
- `mvnw verify -Dit.test=ImportTemplateIT,ImportFileIT,ImportBatchIT,SeedDataIT -Djacoco.skip=true`: 48 testes, 0 falhas.
- `bash infra/scripts/numeracao.sh`: passou; `origin/dev` sem commit novo.
- `npm run lint`, `typecheck`, `build`; `test:estrutura`: 1011 passaram.
- `npx vitest run src/features/data-security src/test/auditoriaAcoes.test.ts src/test/historicoAcoes.test.ts visual src/i18n`: 345 passaram (`vitest related` não usado, como na rodada 1).
- `npm run e2e:full -- importar-exportar auditoria duas-etapas`: 7 passaram.
- `npm run test:visual:docker -- -g "configuracoes-(importar-exportar|dados-seguranca|duas-etapas)" --workers=2` (sem atualizar): 12 de 12 casos passaram (as três telas, em 1440 e 390, claro e escuro).

Achados obrigatórios: nenhum. As sugestões 1 a 5 da rodada 1 continuam opcionais.

Resultado: **OK**.

### Rodada 3 — OK — f56a52152309b3b69ffb3bcd82068ec4445eea1c

Depois da correção do CI do PR 1162. Diff de código desde a rodada 2 (`288d1db9..f56a5215`): só os dois `path` de `frontend/src/mocks/imports.ts` (`{type}` e `{id}`, como o contrato).

| CA | Status | Evidência |
| --- | --- | --- |
| CA3, CA7, CA9 (rotas com parâmetro no MSW) | PASSOU | `msw.test.ts` verde; e2e da aba baixa o modelo e desfaz um lote |
| demais | PASSOU | mantidos da rodada 2; os testes rodaram de novo |

Falha do CI: corrigida (`msw.test.ts`, "todo handler base corresponde a um caminho e método do OpenAPI", passa).

Comandos (todos passaram):

- `mvnw test`: 250 testes, 0 falhas.
- `mvnw verify -Dit.test=ImportTemplateIT,ImportFileIT,ImportBatchIT,SeedDataIT -Djacoco.skip=true`: 48 testes, 0 falhas.
- `bash infra/scripts/numeracao.sh` (árvore da branch): passou.
- `npm run lint`, `typecheck`, `build`; `test:estrutura`: 1011 passaram.
- `npx vitest run src/mocks/msw.test.ts src/features/data-security src/test/auditoriaAcoes.test.ts src/test/historicoAcoes.test.ts visual src/i18n`: 351 passaram.
- `npm run e2e:full -- importar-exportar auditoria duas-etapas`: 7 passaram.
- `npm run test:visual:docker -- -g "configuracoes-(importar-exportar|dados-seguranca|duas-etapas)" --workers=2` (sem atualizar): 12 passaram.

Achados obrigatórios: nenhum no diff do item. Sugestões 1 a 5 da rodada 1 continuam opcionais.

Atenção para a entrega: a `dev` avançou (`fa289e0b`, #149). Trazer a `dev` dá conflito em `AuditArea.java`, `docs/openapi.yaml` e `mocks/handlers.ts` (`git merge-tree`), e a `dev` já usa `V131__` (`V131__onboarding.sql`) e o seed `43-` (`43-assistente.sql`): o item precisa renumerar os dele (`V132__`, `44-`) na correção do conflito.

Resultado: **OK**.

### Rodada 4 — OK — 8f93b67998aaefef086ddccd3f2c21aca132cf48

Depois da correção do conflito com a base (merge `ed76cab5`, `origin/dev` em `05a3d277`, #149 e #150). Nos arquivos do item, desde a rodada 3 só mudou o que a mesclagem trouxe. Resolução conferida (`git show ed76cab5 --cc`): `AuditArea` fica com `onboarding` e `import_batch`, `openapi.yaml` com `ImportBatchList` e `Onboarding`, `handlers.ts` com os dois conjuntos de rotas; migração `V132__` e seed `44-`, sem mudança de conteúdo.

| CA | Status | Evidência |
| --- | --- | --- |
| CA1, CA2, CA3, CA4, CA5, CA7, CA8, CA10 | PASSOU | ITs do item com as migrações da base (`V131__onboarding`, `V132__import_batch`) |
| CA6, CA9, CA11 | PASSOU | `ImportTab.test`, e2e e visual |

Comandos (todos passaram):

- `mvnw clean test`: 250 testes, 0 falhas.
- `mvnw verify -Dit.test=ImportTemplateIT,ImportFileIT,ImportBatchIT,SeedDataIT,ImportFileRetentionJobIT -Djacoco.skip=true`: 52 testes, 0 falhas.
- `bash infra/scripts/numeracao.sh`: passou.
- `npm run lint`, `typecheck`, `build`; `test:estrutura`: 1019 passaram.
- `npx vitest run src/mocks/msw.test.ts src/features/data-security src/features/onboarding src/features/home src/features/signup src/test/auditoriaAcoes.test.ts src/test/historicoAcoes.test.ts visual src/i18n`: 485 passaram (`vitest related` não usado, como na rodada 1).
- `npm run e2e:full -- importar-exportar auditoria duas-etapas`: 7 passaram.
- `npm run test:visual:docker -- -g "configuracoes-(importar-exportar|dados-seguranca|duas-etapas)" --workers=2` (sem atualizar): 12 passaram.

Achados obrigatórios: nenhum. Sugestões 1 a 5 da rodada 1 continuam opcionais; 6: a seção "Entrega" ainda cita a migração `V131` e o seed `43` (hoje `V132` e `44`), ajustar no texto do PR.

Resultado: **OK**.

## Entrega

Closes #152

**O que muda.** Configurações › Dados e segurança ganha a aba "Importar e exportar" (Coordenador e Administrador): modelos de planilha XLSX e CSV dos seis tipos por unidade, última importação de cada tipo, lista de lotes e desfazer de lote sem movimentação. No servidor, pacote `imports`, rota de envio do arquivo (XLSX ou CSV, até 5 MB e 5.000 linhas, apagado em até 30 dias), migração `V132` e seed `44`. O envio e o desfazer vão para a auditoria.

**Como foi verificado** (rodada 4, OK, já com a `dev` de `05a3d277`): `mvnw clean test` (250), ITs `ImportTemplateIT`, `ImportFileIT`, `ImportBatchIT`, `SeedDataIT` e `ImportFileRetentionJobIT` (52), `numeracao.sh`, `lint`, `typecheck`, `build`, `test:estrutura` (1019), Vitest ligado ao item e às telas trazidas da base, com `msw.test.ts` (485), e2e `importar-exportar auditoria duas-etapas` (7) e visual das três telas (12 de 12). Segue o padrão de rotas e telas.

**Decisões** (comentário na issue, `decidido pelo agente`): só aparece o que funciona ("Importar", convites e pacote completo entram com #153, #154 e #151); seis cartões, com dívidas antigas em arquivo à parte; a rota de envio entra aqui, sem tela; uso por registro de fora do lote bloqueia o desfazer, e cobrança automática em aberto sem pagamento sai junto.

**Limitações.** Até a #153, lotes só existem em seed e teste. A #153 precisa registrar em `import_batch_item` tudo o que criar e gravar `import_batch.created_at` no fim da importação. A conta criada para um responsável importado não é apagada no desfazer. `POST /imports/files` ainda não tem handler MSW. Arquivos contáveis: 23.

**Referências visuais.** Novas: `configuracoes-importar-exportar` (1440 e 390, claro e escuro). Regeradas pela aba nova na barra: `configuracoes-dados-seguranca` e `configuracoes-duas-etapas` (1440 e 390, claro e escuro).

**CI do PR 1162 (commit `a7eac12c`): falhou.** `frontend` (`npm run test:cov`): 1 teste falhou de 4.725, `src/mocks/msw.test.ts`, "todo handler base corresponde a um caminho e método do OpenAPI" (`get /imports/templates/:type: expected undefined to be defined`). Causa: produto, o próprio item. Em `frontend/src/mocks/imports.ts` o handler declara `path: "/imports/templates/:type"` e o contrato e os demais handlers usam `{type}`. CI pegou o que o local não pegou: `src/mocks/msw.test.ts` (o `vitest related` não foi usado e o arquivo ficou fora da lista rodada). `backend`, `e2e`, `visual` (1/2 e 2/2), `image-backend`, `image-frontend`, `security` e `changes` passaram.

Corrigido na rodada 3: os handlers de `mocks/imports.ts` usam `{type}` e `{id}`, como o contrato.

**Conflito com a base** (`origin/dev` em `05a3d277`, #149 e #150), resolvido no merge `ed76cab5`: `AuditArea.java`, `docs/openapi.yaml` e `mocks/handlers.ts` ficam com os dois lados; a migração e o seed do item passaram a `V132` e `44`.
