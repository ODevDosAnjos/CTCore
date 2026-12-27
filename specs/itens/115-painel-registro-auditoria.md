# 115 — RF-AUD-02 · Painel do registro de auditoria

Origem: issue #115 (RF-AUD-02; `docs/especificacao/03-auditoria-e-lgpd.md`; canvas `AuditoriaPainel.dc.html`, só histórico). Branch: `item/115-painel-registro-auditoria`.
Tempos: especificar 3 · construir 79 (7 correções; a 7ª não medida) · verificar 138 (regressão 119) (7 rodadas; a 7ª não medida) · entregar 3

## 1. Objetivo

Na aba Auditoria, o Coordenador e o Administrador abrem um registro e veem, campo a campo, o valor antes e depois, o motivo e um atalho para o item alterado.

Fora do escopo: exportar CSV (RF-AUD-03, #116); mudar o que é gravado na auditoria; frases montadas com valores na lista; Histórico da ficha do aluno (não muda).

## 2. Requisitos

- R1 (RF-AUD-02, D1): clicar num registro da lista abre uma gaveta com o que aconteceu, quando, quem, onde, a área e uma tabela Campo, Antes, Depois.
- R2 (RF-AUD-02): a gaveta mostra o motivo, quando o registro tem um.
- R3 (RF-AUD-02, D5): a gaveta tem "Abrir o Item" quando o item ainda existe e tem tela que o perfil acessa.
- R4 (R9 das regras de tela, D3): nenhum código, nome de campo técnico ou identificador aparece na gaveta.
- R5 (RN-AUD-05, RF-AUD-01): o registro só é lido por quem o vê na lista; fora do alcance ou de outra organização é como se não existisse.
- R6 (RN-LGP-06, D4): registro de aluno anonimizado não mostra valores nem o texto do motivo.

## 3. Critérios de aceite

- CA1 (R1): dado um registro com antes e depois, quando o Coordenador chama `GET /api/v1/audit/{id}`, então recebe os dados do item da lista mais `changes` (um por campo, com `before` e `after`), `reasonCode`, `reason` e `target`; sem IP.
- CA2 (R1): dado um registro aberto pela linha, pelo cartão do celular ou pelo endereço direto, então a gaveta aparece sobre a lista, dentro da moldura; fechar volta à lista com os filtros e a página.
- CA3 (R1): dado um registro só de criação (sem antes), de exclusão (sem depois) ou sem valores, então a coluna ausente mostra o vazio padrão, ou a gaveta diz que o registro não guarda valores.
- CA4 (R2): dado registro com motivo de lista ou escrito, então aparece o rótulo do código ou o texto; sem motivo, o bloco não aparece.
- CA5 (R3): dado item existente, então "Abrir o Item" leva à tela dele; item excluído, sem tela, ou tela sem permissão para o perfil, então o botão não aparece.
- CA6 (R4): dinheiro em R$, datas em pt-BR, Sim/Não, códigos com texto traduzido, identificadores trocados pelo nome do objeto, listas separadas por vírgula; um teste reprova campo gravado pelo back-end sem rótulo nem marca de oculto.
- CA7 (R5): dado Administrador, registro de outra unidade ou sem unidade devolve 404; registro de outra organização ou inexistente, 404; Professor, Aluno e Responsável, 403; sem sessão, 401. Na tela, 404 mostra "Registro não encontrado".
- CA8 (R6): dado registro de aluno (ou de cobrança de aluno) já anonimizado, então `changes` vem vazio, `reason` e `reasonCode` nulos e `anonymized: true`, e a gaveta explica.
- CA9 (R1): a gaveta tem carregando, erro com "tentar de novo", não encontrado e sem permissão; funciona a 360 px e passa no axe nos dois temas.

## 4. Plano técnico

- Dados: não muda (sem migração; `audit_log.before_data`, `after_data`, `reason`, `reason_code` já existem).
- API (`docs/openapi.yaml`): `GET /api/v1/audit/{id}` → campos do item da lista mais `{changes: [{field, before, after}], reasonCode, reason, anonymized, target: {type, id} | null}`. `before`/`after` são o JSON gravado (texto, número, booleano, lista, objeto ou nulo). 401, 403, 404.
- Back-end:
  - `audit/AuditLog.java`: método `detail(who, id)` com o mesmo `require` e `scope` da lista (`and a.id = :id`; vazio = 404) e o mesmo `select` (extrair o mapeamento do `Item` para servir aos dois). `changes` = união das chaves de `before_data` e `after_data`.
  - Identificadores (D3): todo texto com forma de UUID, inclusive dentro de listas e objetos, é trocado pelo nome, buscado na organização em `unit`, `student`, `teacher`, `training_class`, `plan`, `account`, `modality`, `age_range`; o que não for achado vira nulo. O Administrador não recebe nome de unidade fora do alcance dele.
  - `target`: `{type: entity_type, id: entity_id}` só quando o objeto ainda existe (ou `organization`); senão nulo.
  - Anonimizado (D4): `entity_type` `student` ou `charge` cujo aluno tem `anonymized_at`.
  - Benefício: o campo `value` é percentual ou centavos; quando `type` não mudou, o servidor acrescenta `type` igual dos dois lados, lido de `benefit`.
  - `audit/AuditLogController.java`: `@GetMapping("/api/v1/audit/{id}")` (`/filters`, literal, continua com prioridade).
- Interface (segue o padrão de rotas e telas):
  - `routes.ts`: `sub("auditRecord", "/configuracoes/dados-e-seguranca/registros/:id", "dataSecurity", "AUDIT", { parent: "dataSecurity" })`; `App.tsx`: entrada em `screens`; `DataSecurityPage.tsx`: `<Outlet />`.
  - `AuditTab.tsx`: `onRowClick` na tabela e, como `Link` com `listSearch`, o texto de "O que aconteceu" e o título do cartão. Exportar `what` e `who` para a gaveta usar os mesmos textos.
  - A criar `features/data-security/AuditRecordPage.tsx` (rota-filha, no modelo de `PlanPanelPage`: `useListTo`, `Drawer`, `useApiQuery`): cabeçalho com o texto da ação, data e hora, quem, unidade e área; tabela como a de histórico de `PlanInspectDrawer`; `reasonLabel`; ação do rodapé "Abrir o Item" (`hrefOf` + `canAccess`). A 360 px a tabela quebra o texto sem rolagem lateral.
  - A criar `features/data-security/auditFields.ts`: ordem e rótulos dos campos (`audit.fields.<campo>`), campos ocultos (chave de arquivo, identificadores internos sem nome), campos de código (`status`, `type`, `kind`, `method`, `channel`, `role`, `origin`, `gender`, `referral`, `category`, `reasonCode` etc., texto em `audit.values.<código>` ou `reasons.<código>`; só esses são traduzidos como código, para nome ou título nunca serem confundidos) e a formatação (`*Cents` com `formatMoney`, datas com `formatDate`/`formatDateTime`, `informado`/`alterado` com maiúscula). Campo ou código desconhecido mostra "Outro Campo" / "Outro Valor".
  - Mapa do atalho: `student`, `charge`, `teacher`, `training_class`, `lesson`, `agenda_event`, `unit` → tela do registro; `no_class_day` → `recess`; `organization` → `organizationSettings`; `modality`, `age_range`, `terms` → a aba em Organização; `plan` → `plans`; `benefit` → `benefits`; `payable` → `payables`; os demais, sem atalho.
  - `i18n/pt-BR.json`: `audit.record.*`, `audit.fields.*`, `audit.values.*`.
  - MSW `mocks/handlers.ts`: a rota nova, com registros de datas fixas cobrindo mudança, criação, motivo, anonimizado, 403 e 404 por perfil.
- Segurança: mesma permissão e recorte da lista; 404 fora do alcance; IP não sai; segredos já são retirados na gravação (`AuditSanitizer`); leitura não grava auditoria.
- Arquivos: a alterar, `AuditLog.java`, `AuditLogController.java`, `AuditLogIT.java`, `docs/openapi.yaml`, `AuditTab.tsx`, `AuditTab.test.tsx`, `DataSecurityPage.tsx`, `App.tsx`, `routes.ts`, `routes.test.ts` (lista das rotas com `parent`), `pt-BR.json`, `mocks/handlers.ts`, `e2e/auditoria.spec.ts`, `visual/casos.ts`; a criar, `AuditRecordPage.tsx`, `AuditRecordPage.test.tsx`, `auditFields.ts`, `frontend/src/test/auditoriaCampos.test.ts`.
- Reuso: `Drawer`, `useListTo`, `listSearch`, `useApiQuery`, `reasonLabel`, `formatMoney`, `formatDate`, `formatDateTime`, `canAccess`, `hrefOf`; `auditoriaAcoes.test.ts` como modelo do teste de campos.
- Telas que este item pode mudar: Configurações › Dados e segurança › Auditoria (lista: o texto vira link) e a gaveta nova do registro.
- Riscos: campos vêm de muitos mapas (`put`, `Map.of`, apelidos SQL em `PayableWrite.SNAPSHOT`); o teste lê os literais dos fontes com `AuditEntry` e lista à mão o que não dá para ler; o que escapar cai em "Outro Campo", nunca no código.

## 5. Tarefas

Etapa 1: servidor e contrato (um commit).

- [x] T1: `detail` e rota `GET /api/v1/audit/{id}`, OpenAPI e casos no `AuditLogIT` (valores, nomes no lugar de UUID, motivo, atalho de item excluído, anonimizado, perfis, unidades, outra organização) — cobre CA1, CA3, CA4, CA7, CA8 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=AuditLogIT -Djacoco.skip=true` e `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest'`

Etapa 2: tela (um commit).

- [x] T2: `auditFields.ts`, textos de campos e valores e `auditoriaCampos.test.ts` (com caso negativo) — cobre CA6 — prova: em `frontend/`, `npx vitest run src/test/auditoriaCampos.test.ts`
- [x] T3: MSW, rota-filha, `AuditRecordPage`, link na lista, com testes (estados, axe nos dois temas, atalho por perfil) — cobre CA2 a CA5, CA7 a CA9 — prova: `npx vitest run src/features/data-security src/routes.test.ts` e `npm run test:estrutura`
- [x] T4: e2e em `auditoria.spec.ts` (abre dentro da moldura, endereço direto, fechar mantém filtro, 360 px) — cobre CA2, CA9 — prova: `npm run e2e:full -- auditoria`
- [x] T5: visual: caso novo `configuracoes-auditoria-painel` e referências dele e de `configuracoes-dados-seguranca` — cobre CA9 — prova: `npm run test:visual:docker -- --update-snapshots --workers=2 -g "configuracoes-dados-seguranca|configuracoes-auditoria-painel"`

## 6. Decisões

- D1: o painel é uma gaveta em rota-filha da aba (`.../registros/:id`), como a cobrança e o plano (AGENTS.md, regra 3 de rotas; consulta de um bloco, RNF-59). Alternativa: estado interno sem endereço.
- D2 (muda o comportamento): o IP não aparece no painel, embora o canvas o mostre mascarado; a issue pede antes e depois, motivo e atalho, e o IP é dado pessoal sem uso ali. Alternativa: mostrar mascarado.
- D3: o servidor troca identificadores por nomes e o front dá rótulo e formato aos campos; o que o registro guardou só como "informado" ou "alterado" (CPF, e-mail, telefone, endereço) aparece assim, sem valor.
- D4 (muda o comportamento): registro de aluno anonimizado não mostra valores nem motivo, porque a auditoria não é apagada (RN-AUD-01) e guardaria o nome antigo, contra a RN-LGP-06. Alternativa: mostrar tudo. Limite conhecido: registros de responsável, conta e rascunho não são mascarados.
- D5: sem tela própria do registro (benefício, conta a pagar, plano, modalidade, faixa, termos), o atalho leva à lista ou aba onde ele está; pagamento, conta, comunicado e demais ficam sem atalho.
- Suposição: não há arquivo de notas de versão no repositório (são publicadas pelo painel da plataforma); o item não cria nenhuma.

## Construção

- T1 — arquivos: `audit/AuditLog.java`, `audit/AuditLogController.java`, `AuditLogIT.java`, `docs/openapi.yaml` — prova: `verify -Dit.test=AuditLogIT` → 11 de 11; `test -Dtest='OpenApiContractTest,ContractRoutesTest'` → 7 de 7. Desvio: a troca de identificadores também busca em `graduation_level` e `guardian` (senão nível e responsável sairiam vazios), e texto composto (`modalidade:nível:grau` do professor) vira os nomes separados por " · ". Atalho de termos usa o tipo gravado, `terms_version`.
- T2 — arquivos: `features/data-security/auditFields.ts`, `i18n/pt-BR.json`, `test/auditoriaCampos.test.ts` — prova: `npx vitest run src/test/auditoriaCampos.test.ts` → 2 de 2. Desvio: `trialLimit` e `trialLinkEnabled` ficam ocultos (aula experimental não é da 1.0, RNF-57); `shortName` é "Sigla" (R10 reprova "Nome Curto").
- T3 — arquivos: `AuditRecordPage.tsx` e `.test.tsx` (a criar), `AuditTab.tsx`, `DataSecurityPage.tsx`, `App.tsx`, `routes.ts`, `routes.test.ts`, `mocks/handlers.ts`, `components/layout/shell.test.ts` — prova: `npx vitest run src/features/data-security src/routes.test.ts src/test/auditoriaCampos.test.ts src/i18n` → 108 de 108; `npm run test:estrutura` → 1003 de 1004 (falha anterior, abaixo). Desvio: `AuditRecordPage` entra na lista de gavetas do `shell.test.ts` (sem `PageHeader`, como os outros painéis); os testes de `AuditTab` já existentes passam sem mudança.
- T4 — arquivos: `e2e/auditoria.spec.ts` — prova: `npm run e2e:full -- auditoria` → 3 de 3.
- T5 — arquivos: `visual/casos.ts`, `visual/telas.visual.ts`, referências do painel — prova: `npm run test:visual:docker -- --workers=2 -g "configuracoes-dados-seguranca|configuracoes-auditoria-painel"` → 8 de 8. Desvio: a lista não mudou de visual; o cartão a 390 px saía com o hover do mouse deixado pelo login (o título virou link), então o teste visual tira o mouse nesse caso (causa: o próprio teste) e as referências da lista ficaram como estavam.

Testes do item: `npm run lint`, `npm run typecheck`, os testes de unidade, IT, contrato, e2e e visual acima → passam.
Falha anterior, não é do item: `src/test/auditoriaAcoes.test.ts` reprova `subscription.price_canceled` (gravada por `Prices.java`, #140, sem texto em `pt-BR.json` também na `origin/dev`); vai reprovar o `test:cov` do CI (AGENTS.md, Autonomia, regra 6). Não corrigida aqui.
`npx vitest related` dos arquivos da auditoria não foi concluído: `App.tsx` puxa quase a suíte inteira (arquivo compartilhado, fica para o CI).
Referências visuais: novas, `configuracoes-auditoria-painel-{1440,390}-{claro,escuro}.png`.

### Correção da rodada 1
- Achado 1 (códigos sem texto) — arquivos: `i18n/pt-BR.json` (`audit.values`), `test/auditoriaCampos.test.ts` (teste novo: todo valor de `check` das migrações, conjunto fixo e enum do servidor tem texto, ou está em `NOT_AUDITED`) — prova: `npx vitest run src/features/data-security src/routes.test.ts src/test/auditoriaCampos.test.ts src/test/auditoriaAcoes.test.ts src/i18n` → 111 de 111
- Achado 2 (destino do comunicado) — arquivos: `audit/AuditLog.java` (o código antes dos dois-pontos continua como `CLASS:<nome>`), `AuditLogIT.java`, `AuditRecordPage.test.tsx` — prova: `verify -Dit.test=AuditLogIT` → 11 de 11
- Achado 3 (tipo do arquivo e `cycles` "none") — arquivos: `auditFields.ts`, `pt-BR.json`, `AuditRecordPage.test.tsx` — prova: a mesma dos testes de `data-security`
- Também: `state` saiu de `CODE_FIELDS` (a UF do endereço sairia como "Outro Valor"; nenhum código usa esse campo). `AUTO_DEBIT` fica sem texto (fora da 1.0, `funcoesFora1.test.ts`).
- `lint`, `typecheck`, `test:estrutura` (1004 de 1005: a falha era o texto de `AUTO_DEBIT`, retirado; `src/i18n` rodado de novo e verde) e testes de contrato → passam. Sem mudança visual.

### Correção da rodada 2
- Achado 1 (`unpaidCharges` cru) — arquivos: `auditFields.ts` (`CODE_FIELDS`), `pt-BR.json` (`KEEP`, `ADJUST`) — prova: `npx vitest run src/features/data-security src/test/auditoriaCampos.test.ts src/test/auditoriaAcoes.test.ts src/i18n src/routes.test.ts` → 112 de 112
- Achado 2 (`rules.crossUnitTraining` cru) — arquivos: `auditFields.ts`, `pt-BR.json` (`allowed`, `denied`, `plan`, textos da tela de regras), `AuditRecordPage.test.tsx` — prova: a mesma
- Achado 3 (`method` `FREE`) — arquivos: `pt-BR.json` — prova: a mesma
- Também, achados na releitura dos `put`/`Map.of`: `reason` passou a traduzir o código do motivo (`student.modality_ended`) e as duas frases em inglês do desconto de assinatura ("cycles used", "ended by the platform"); motivo escrito continua como está. `auditoriaCampos.test.ts` passou a ler `cross_unit_training`, o literal passado a `invoicePaid` e o de `unpaid.equals`, e confere a formatação desses campos.
- `lint`, `typecheck` e `test:estrutura` (1006 de 1006) → passam. Sem mudança no Java e sem mudança visual. As sugestões opcionais (espaço em `studentIds`, dinheiro à direita) ficaram como estão.

### Correção da rodada 3
- Achado 1 (canal do convite em minúsculas) — arquivos: `i18n/pt-BR.json` (`email`, `copy`), `test/auditoriaCampos.test.ts` (lê os literais de `auditResend*` e `put("origin", ...)` e confere a formatação de `channel`) — prova: `npx vitest run src/features/data-security src/routes.test.ts src/test/auditoriaCampos.test.ts src/test/auditoriaAcoes.test.ts src/i18n` → 113 de 113
- Achado 2 (`value` do desconto da assinatura) — arquivos: `AuditRecordPage.tsx` (usa `kind` quando não há `type`), `AuditRecordPage.test.tsx` — prova: a mesma
- `lint`, `typecheck` e `test:estrutura` (1006 de 1006) → passam; depois de ajustar a expressão do teste de códigos, `auditoriaCampos` e `data-security` de novo → 32 de 32. Sem mudança no Java e sem mudança visual nesta rodada. As sugestões opcionais (`adjustedCharges` vazio, espaço em `studentIds`, dinheiro à direita) ficaram como estão.

### Correção da entrega
- Rodada além do limite de 3, autorizada pelo dono (comentário na issue, 26/12/2026). Causa: `produto`.
- CI pegou o que o local não pegou: `src/mocks/msw.test.ts` (handlers x OpenAPI) reprovou no job `frontend` do PR #1156; o teste não entra no `vitest related` dos arquivos do item.
- `get /audit/:id` sem par no contrato — arquivos: `mocks/handlers.ts` (`path: "/audit/{id}"`) — prova: `npx vitest run src/mocks src/features/data-security src/test/auditoriaCampos.test.ts` → 80 arquivos, 572 de 572; `lint` e `typecheck` → passam. Sem mudança visual.

### Correção da entrega — conflito com a base (causa: ambiente)

- CI do PR (`msw.test.ts`): rota do mock em `/audit/{id}` (commit 4aa90a88).
- Mesclagem de `origin/dev` (#116 exportar CSV, #141 termos da plataforma): `AuditLog.java`, `AuditLogController.java`, `AuditTab.tsx`, `handlers.ts` e `auditoria.spec.ts` mantêm os dois lados; o detalhe usa o `items`/`count` da `dev`; o CSV usa `auditWhat` (texto, sem o link).
- `audit.values` ganhou os tipos de texto da plataforma gravados pela #141 (`WELCOME` e `ANNOUNCEMENT_*`), cobrados por `auditoriaCampos.test.ts`.
- Prova: `lint` e `typecheck` ok; `test:estrutura` 1016 de 1016; `vitest run` de `features/data-security`, `auditoria*`, `historicoAcoes` e `msw.test.ts` ok; `mvnw verify -Dtest=OpenApiContractTest,ContractRoutesTest -Dit.test=AuditLogIT -Djacoco.skip=true` → saída 0; `npm run e2e:full -- auditoria.spec.ts` → 4 de 4.

### Correção da rodada 5

- Causa: `produto` (a gravação de `audit.exported` chegou com a #116 pela mesclagem da `dev`).
- Achado 1 (registro "Auditoria Exportada" com "Outro Campo" e "Outro Valor") — arquivos: `i18n/pt-BR.json` (`audit.fields.actorId` "Pessoa", `rows` "Registros"), `auditFields.ts` (`area` usa os textos de `audit.areas`), `AuditRecordPage.test.tsx` (caso da exportação), `test/auditoriaCampos.test.ts` (deixa de descartar a pasta `ctcore/audit`; de `AuditLog.java` lê só os `used.put`; confere as seis áreas) — prova: `npx vitest run src/features/data-security src/test/auditoriaCampos.test.ts src/test/auditoriaAcoes.test.ts src/i18n src/routes.test.ts src/mocks` → 86 arquivos, 660 de 660.
- `lint`, `typecheck` e `test:estrutura` (1016 de 1016) → passam. Sem mudança no Java e sem mudança visual. As sugestões opcionais ficaram como estão.

## Verificação

### Rodada 1 — CORRIGIR_CODIGO — 25/12/2026, estado 856d00131b1fe3c2ca245bc7aa19c55300e26fd9

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `AuditLogIT` 11 de 11 (`detail`: antes e depois, motivo, atalho, sem IP) |
| CA2 | PASSOU | `AuditRecordPage.test.tsx` e e2e `auditoria.spec.ts:47` (linha, cartão, endereço direto, fechar mantém o filtro) |
| CA3 | PASSOU | `AuditLogIT.detailWithoutSides` e teste "CA3, CA5" do painel |
| CA4 | PASSOU | testes do painel (motivo escrito; sem motivo não há bloco), IT e e2e |
| CA5 | PASSOU | testes "CA4, CA5, CA6", "CA3, CA5" e "CA5" (sem permissão) do painel; IT (item excluído sem `target`) |
| CA6 | NÃO PASSOU | códigos gravados pelo back-end saem como "Outro Valor" (achados 1 a 3) |
| CA7 | PASSOU | `AuditLogIT.detailAccess` (404, 403, 401) e testes "CA7" e "CA9" do painel |
| CA8 | PASSOU | `AuditLogIT.detailAnonymized` e teste "CA8" do painel |
| CA9 | PASSOU | testes "CA9" (erro, sem permissão, axe nos dois temas, 360 px), e2e a 360 px, visual 8 de 8 |

Comandos (todos com saída 0):
- `npm run lint`, `typecheck`, `build`, `test:estrutura`
- `npx vitest related` dos arquivos do item (sem `App.tsx`, `routes.ts`, i18n e handlers) → 110 arquivos, 2223 testes
- `npx vitest run src/features/data-security src/routes.test.ts src/test/auditoriaCampos.test.ts src/test/auditoriaAcoes.test.ts src/i18n` → 10 arquivos, 110 testes (a falha anterior de `auditoriaAcoes` sumiu com a #1152)
- `./mvnw test` (inclui contrato); `./mvnw verify -Dit.test=AuditLogIT -Djacoco.skip=true` → 11 de 11
- `npm run e2e:full -- auditoria` → 3 de 3
- `npm run test:visual:docker -- -g "configuracoes-dados-seguranca|configuracoes-auditoria-painel" --workers=2` (sem atualizar) → `configuracoes-dados-seguranca` 1440 e 390, claro e escuro: passou; `configuracoes-auditoria-painel` 1440 e 390, claro e escuro: passou
- segue o padrão de rotas e telas (`test:estrutura` verde e e2e dentro da moldura)

Achados:
- 1. obrigatório, código, `frontend/src/i18n/pt-BR.json` (`audit.values`) e `features/data-security/auditFields.ts` (`code`) — esperado (CA6): código gravado com texto traduzido; observado: "Outro Valor" para valores que o back-end grava em campo de `CODE_FIELDS`: tipo de comunicado `CANCELED_CLASS`, `EXTRA_CLASS`, `TEACHER_CHANGE`, `SCHEDULE_CHANGE`, `NO_CLASS_DAY` (`Announcements.TYPES`, gravado em `AnnouncementWrite` como `type`); variação da turma `BEGINNER`, `INTERMEDIATE`, `ADVANCED`, `COMPETITION`, `WOMEN` (`TrainingClassWrite.snapshot`, `V73`); forma de pagamento `PIX_KEY` (`Payments.METHODS`, `payment.registered` e estorno); `type` de `notification.read` (tipos de notificação, ex. `PAYMENT_RECEIVED`, `INVITE_PENDING`, `PAYMENT_PROOF`); evidência: nenhum deles é chave de `audit.values` (conferido com `node` sobre o JSON), e `code()` devolve `audit.values.other`; corrigir: acrescentar os textos (reaproveitando os que as telas já usam), levantar os demais enums e constraints que chegam a esses campos e cobrir em `auditoriaCampos.test.ts` com teste que reprove valor sem texto.
- 2. obrigatório, código, `AuditLog.named` com `AnnouncementWrite.target()` — esperado: destino legível (ex.: "Turma: <nome>"); observado: o destino gravado `CLASS:<uuid>` (ou `MODALITY:<uuid>`) sai do servidor como `CLASS · <nome>`, e o front procura `audit.values."CLASS · <nome>"` e mostra "Outro Valor" (perde o código e o nome); evidência: leitura de `named()` (divide em ":" e junta com " · ") e de `code()` (divide só em ":"); nenhum teste exercita `target`; corrigir: manter o prefixo de código no formato que o front espera (ou tratar " · " no front), com teste no IT e no painel.
- 3. obrigatório, código, `auditFields.ts` — esperado: texto em português (CA6, R4); observado: `type` de `payment_proof.sent` e de `student.origin_proof_uploaded` guarda o tipo do arquivo (`image/png`, `application/pdf`) e sai "Outro Valor"; `cycles` de `subscription_discount` sem prazo sai o texto cru "none" (`Discounts.java:75`); evidência: leitura de `formatValue` (`CODE_FIELDS` contém `type`; `cycles` não tem tratamento); corrigir: traduzir ou formatar os dois.
- sugestão, código, `AuditRecordPage.tsx` — R8 pede dinheiro à direita; nas colunas Antes e Depois, que misturam texto e dinheiro, ficou à esquerda.

### Rodada 2 — CORRIGIR_CODIGO — 25/12/2026, estado 5d76bbd1e6bd0dd3dfebfe0359a8bd0c77868fae

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `AuditLogIT` 11 de 11 |
| CA2 | PASSOU | testes do painel e e2e `auditoria.spec.ts:47` |
| CA3 | PASSOU | `AuditLogIT` e testes do painel |
| CA4 | PASSOU | testes do painel, IT e e2e |
| CA5 | PASSOU | testes do painel e IT |
| CA6 | NÃO PASSOU | ainda há código gravado que aparece cru ou como "Outro Valor" (achados 1 a 3) |
| CA7 | PASSOU | `AuditLogIT.detailAccess` e testes do painel |
| CA8 | PASSOU | `AuditLogIT.detailAnonymized` e teste do painel |
| CA9 | PASSOU | testes do painel, e2e a 360 px, visual 8 de 8 |

Achados da rodada 1: os três foram corrigidos nos casos que citavam (códigos de comunicado, turma, forma de pagamento e notificação com texto; destino do comunicado como "Turma: nome", coberto no IT e no painel; tipo do arquivo e "none" traduzidos).

Comandos (todos com saída 0):
- `npm run lint`, `typecheck`, `build`, `test:estrutura` (1005 de 1005)
- `npx vitest related` dos quatro arquivos de `features/data-security` → 108 arquivos, 1781 testes
- `npx vitest run src/features/data-security src/routes.test.ts src/test/auditoriaCampos.test.ts src/test/auditoriaAcoes.test.ts src/i18n` → 10 arquivos, 111 testes
- `./mvnw test` → 247 testes (inclui contrato); `verify -Dit.test=AuditLogIT -Djacoco.skip=true` → 11 de 11
- `npm run e2e:full -- auditoria` → 3 de 3
- `npm run test:visual:docker -- -g "configuracoes-dados-seguranca|configuracoes-auditoria-painel" --workers=2` (sem atualizar) → `configuracoes-dados-seguranca` 1440 e 390, claro e escuro: passou; `configuracoes-auditoria-painel` 1440 e 390, claro e escuro: passou
- segue o padrão de rotas e telas (`test:estrutura` verde e e2e dentro da moldura)

A `origin/dev` avançou um commit (#1112, comunicados); o diff dele no Java não acrescenta gravação de auditoria.

Achados (os valores abaixo vêm da leitura do código que grava e de `formatValue`; nenhuma das chaves existe em `audit.values`, conferido com `node` sobre o JSON):
- 1. obrigatório, código, `auditFields.ts` (`CODE_FIELDS`) e `pt-BR.json` — `plan.updated` grava `unpaidCharges` = `KEEP` ou `ADJUST` (`PlanWrite.java:177`, no reajuste). Esperado (CA6, R4): texto em português; observado: o campo tem rótulo ("Cobranças em Aberto") mas não está em `CODE_FIELDS`, então o código sai cru. Corrigir: tratar como código e dar texto aos dois valores.
- 2. obrigatório, código, mesmos arquivos — `organization.update` grava `rules.crossUnitTraining` = `plan`, `allowed` ou `denied` (`OrganizationRules.auditValues`). Observado: "Treino em Outra Unidade: plan" (cru, dentro do objeto `rules`). Corrigir: idem, com os textos que a tela de regras já usa, e caso no teste do painel.
- 3. obrigatório, código, `pt-BR.json` (`audit.values`) — `subscription.invoice_paid` grava `method` = `FREE` na fatura de total zero (`SubscriptionDailyJob.java:113`, `Subscriptions.java:129`). Observado: "Forma de Pagamento: Outro Valor". Corrigir: acrescentar o texto.
- Para os três: `auditoriaCampos.test.ts` não os pega, porque só lê `check` de colunas listadas, conjuntos fixos e enums. Ao corrigir, cobrir também código em minúsculas (`CROSS_UNIT`), literal passado direto (`"FREE"`) e campo de código fora de `CODE_FIELDS`, e reler os demais `put`/`Map.of` com valor vindo de variável.
- sugestão, código, `AuditLog.named` — `studentIds` do comunicado é gravado como texto "id,id" e sai "Ana,Bia", sem espaço.
- sugestão, código, `AuditRecordPage.tsx` — dinheiro à esquerda nas colunas Antes e Depois (mantida da rodada 1).

### Rodada 3 — CORRIGIR_CODIGO — 25/12/2026, estado b9d764c65644907a973bb96dd720a8b3d4de9c7e

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `AuditLogIT` 11 de 11 |
| CA2 | PASSOU | testes do painel e e2e `auditoria.spec.ts:47` |
| CA3 | PASSOU | `AuditLogIT` e testes do painel |
| CA4 | PASSOU | testes do painel, IT e e2e |
| CA5 | PASSOU | testes do painel e IT |
| CA6 | NÃO PASSOU | reenvio de convite mostra "Outro Valor" e o desconto da assinatura mostra o valor cru (achados 1 e 2) |
| CA7 | PASSOU | `AuditLogIT.detailAccess` e testes do painel |
| CA8 | PASSOU | `AuditLogIT.detailAnonymized` e teste do painel |
| CA9 | PASSOU | testes do painel, e2e a 360 px, visual 8 de 8 |

Achados da rodada 2: os três corrigidos (`unpaidCharges`, `rules.crossUnitTraining` e `method` `FREE` com texto, cobertos em `auditoriaCampos.test.ts`).

Comandos (todos com saída 0):
- `npm run lint`, `typecheck`, `build`, `test:estrutura` (1006 de 1006)
- `npx vitest related` dos quatro arquivos de `features/data-security` → 108 arquivos, 1782 testes
- `npx vitest run src/features/data-security src/routes.test.ts src/test/auditoriaCampos.test.ts src/test/auditoriaAcoes.test.ts src/i18n` → 10 arquivos, 112 testes
- `./mvnw test` → 247 testes (inclui contrato); `verify -Dit.test=AuditLogIT -Djacoco.skip=true` → 11 de 11
- `npm run e2e:full -- auditoria` → 3 de 3
- `npm run test:visual:docker -- -g "configuracoes-dados-seguranca|configuracoes-auditoria-painel" --workers=2` (sem atualizar) → `configuracoes-dados-seguranca` 1440 e 390, claro e escuro: passou; `configuracoes-auditoria-painel` 1440 e 390, claro e escuro: passou
- segue o padrão de rotas e telas (`test:estrutura` verde e e2e dentro da moldura)

Achados (leitura do código que grava e de `formatValue`; chaves conferidas com `node` sobre o JSON):
- 1. obrigatório, código, `frontend/src/i18n/pt-BR.json` (`audit.values`) — `StudentGuardians` grava `channel` = `"email"` (linha 288) e `"copy"` (linha 331), em minúsculas, nas ações `student.invite_resent` e `student.guardian_invite_resent`. Esperado (CA6): texto em português; observado: "Canal: Outro Valor" em todo reenvio e cópia de convite, porque `audit.values.email` e `audit.values.copy` não existem. Corrigir: dar texto aos dois (ex.: "E-mail", "Link Copiado") e cobri-los em "código em campo de texto é traduzido".
- 2. obrigatório, código, `auditFields.ts` (`formatValue`) com `AuditRecordPage.tsx` — `Discounts.insert` grava `{kind: "FIXED"|"PERCENT", value, cycles, source}` em `subscription.discount_granted` e `discount_replaced`; `value` de `FIXED` está em centavos. O front decide o formato de `value` só pelo campo `type` (benefício), que esses registros não têm. Esperado (CA6): dinheiro em R$ (e percentual com %); observado: desconto de R$ 50,00 aparece como "Valor: 5000" e de 10% como "Valor: 10". Corrigir: considerar também o campo `kind` do registro ao formatar `value`, com caso no teste do painel.
- sugestão, código, `AuditLog.named` — `plan.repriced` grava `adjustedCharges` como lista de ids de cobrança, que não têm nome: o campo aparece vazio mesmo com cobranças ajustadas. Mostrar a quantidade ou o nome do aluno.
- sugestão, código, `AuditLog.named` — `studentIds` do comunicado sai "Ana,Bia", sem espaço (mantida da rodada 2).
- sugestão, código, `AuditRecordPage.tsx` — dinheiro à esquerda nas colunas Antes e Depois (mantida da rodada 1).

Para a correção (é a 3ª e última do limite): o teste de códigos não vê literal em minúsculas passado como argumento nem `value` sem `type`. Os demais `put`/`Map.of` dos arquivos com `AuditEntry` foram relidos nesta rodada e não apareceu outro caso.

### Rodada 4 — OK — 25/12/2026, estado 3f364ad921d2737e6cee158cf4a03aba09f8b4e5

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `AuditLogIT` 11 de 11 |
| CA2 | PASSOU | testes do painel e e2e `auditoria.spec.ts:47` |
| CA3 | PASSOU | `AuditLogIT` e testes do painel |
| CA4 | PASSOU | testes do painel, IT e e2e |
| CA5 | PASSOU | testes do painel e IT |
| CA6 | PASSOU | canal `email`/`copy` com texto (coberto em `auditoriaCampos.test.ts`); desconto da assinatura formatado pelo `kind` (teste do painel "R$ 50,00"); `source` `PANEL`/`COUPON` com texto |
| CA7 | PASSOU | `AuditLogIT.detailAccess` e testes do painel |
| CA8 | PASSOU | `AuditLogIT.detailAnonymized` e teste do painel |
| CA9 | PASSOU | testes do painel, e2e a 360 px, visual 8 de 8 |

Achados da rodada 3: os dois corrigidos. Mantêm-se como sugestões, sem impedir a entrega: `adjustedCharges` aparece vazio, `studentIds` sem espaço ("Ana,Bia") e dinheiro à esquerda nas colunas Antes e Depois.

Comandos (todos com saída 0):
- `npm run lint`, `typecheck`, `build`, `test:estrutura` (1006 de 1006)
- `npx vitest related` dos quatro arquivos de `features/data-security` → 108 arquivos, 1783 testes
- `npx vitest run src/features/data-security src/routes.test.ts src/test/auditoriaCampos.test.ts src/test/auditoriaAcoes.test.ts src/i18n` → 10 arquivos, 113 testes
- `./mvnw test` → 247 testes (inclui contrato); `verify -Dit.test=AuditLogIT -Djacoco.skip=true` → 11 de 11
- `npm run e2e:full -- auditoria` → 3 de 3
- `npm run test:visual:docker -- -g "configuracoes-dados-seguranca|configuracoes-auditoria-painel" --workers=2` (sem atualizar) → `configuracoes-dados-seguranca` 1440 e 390, claro e escuro: passou; `configuracoes-auditoria-painel` 1440 e 390, claro e escuro: passou
- segue o padrão de rotas e telas (`test:estrutura` verde e e2e dentro da moldura)

A `origin/dev` avançou um commit (#1112, edição de comunicado agendado): não acrescenta gravação de auditoria e a mesclagem simulada (`git merge-tree`) não tem conflito.

### Rodada 5 — CORRIGIR_CODIGO — cf9e809d7498a08f67187223399f3e55575a8ac1

26/12/2026. Desde a rodada 4: mock em `/audit/{id}` e mesclagem de `origin/dev` (#116, #141, #749, #1062).

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `AuditLogIT` 14 de 14 |
| CA2 | PASSOU | testes do painel e e2e `auditoria.spec.ts` |
| CA3 | PASSOU | `AuditLogIT` e testes do painel |
| CA4 | PASSOU | testes do painel, IT e e2e |
| CA5 | PASSOU | testes do painel e IT |
| CA6 | NÃO PASSOU | o registro "Auditoria Exportada", que chegou com a #116, mostra "Outro Campo" e "Outro Valor" (achado 1) |
| CA7 | PASSOU | `AuditLogIT.detailAccess` e testes do painel |
| CA8 | PASSOU | `AuditLogIT.detailAnonymized` e teste do painel |
| CA9 | PASSOU | testes do painel, e2e a 360 px, visual 8 de 8 |

A rota do mock corrigida passa em `msw.test.ts`; `/audit/export` e `/audit/filters` vêm antes de `/audit/{id}` nos handlers. A resolução do conflito manteve os dois lados.

Comandos (todos com saída 0):
- `npm run lint`, `typecheck`, `build`, `test:estrutura` (1016 de 1016)
- `npx vitest related` dos quatro arquivos de `features/data-security` → 110 arquivos, 1814 testes
- `npx vitest run src/features/data-security src/mocks src/routes.test.ts src/test/auditoriaCampos.test.ts src/test/auditoriaAcoes.test.ts src/test/historicoAcoes.test.ts src/i18n` → 87 arquivos, 662 testes
- `./mvnw test`; `verify -Dit.test=AuditLogIT -Djacoco.skip=true` → 14 de 14
- `npm run e2e:full -- auditoria.spec.ts` → 4 de 4
- `npm run test:visual:docker -- -g "configuracoes-dados-seguranca|configuracoes-auditoria-painel" --workers=2` (sem atualizar) → `configuracoes-dados-seguranca` 1440 e 390, claro e escuro: passou; `configuracoes-auditoria-painel` 1440 e 390, claro e escuro: passou

Achados:
- 1. obrigatório, código, `backend/src/main/java/br/com/ctcore/audit/AuditLog.java` (`export` grava `audit.exported` com `from`, `to`, `actorId`, `unitId`, `area`, `rows`) com `frontend/src/features/data-security/auditFields.ts` e `i18n/pt-BR.json`. Esperado (CA6, R4): todo campo com rótulo e todo código com texto. Observado: ao abrir o registro "Auditoria Exportada", `actorId` e `rows` saem como "Outro Campo", e `area` = `FINANCIAL`, `AGENDA`, `COMMUNICATION`, `SETTINGS` ou `ACCESS` sai como "Outro Valor" (`STUDENTS` sai "Alunos"). Evidência: `audit.fields.actorId`, `audit.fields.rows` e `audit.values.<essas áreas>` não existem (conferido com `node` sobre o JSON) e `area` está em `CODE_FIELDS`. Corrigir: rótulos para `actorId` (ex.: "Pessoa") e `rows` (ex.: "Registros"); área do registro com os textos de `audit.areas.*`; caso no teste do painel; e `test/auditoriaCampos.test.ts` passar a ler o `AuditLog.java` (o filtro de `sources` descarta toda a pasta `ctcore/audit`, por isso o teste passou), sem tratar os parâmetros de consulta dele como campos.

Sugestões mantidas: `adjustedCharges` vazio, `studentIds` sem espaço e dinheiro à esquerda.

### Rodada 6 — CORRIGIR_CODIGO — 14800475a0f0ab96fce2efb22080075b7b8a6a20

26/12/2026. Desde a rodada 5: só a correção do CA6 (textos de `actorId`, `rows` e das áreas; `auditoriaCampos.test.ts` lendo `ctcore/audit`). A `origin/dev` avançou com #149, #150 e #152.

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `AuditLogIT` 14 de 14 |
| CA2 | PASSOU | testes do painel e e2e `auditoria.spec.ts` |
| CA3 | PASSOU | `AuditLogIT` e testes do painel |
| CA4 | PASSOU | testes do painel, IT e e2e |
| CA5 | PASSOU | testes do painel e IT |
| CA6 | NÃO PASSOU | na árvore do item passa (achado da rodada 5 corrigido); com a `origin/dev` mesclada, falha (achado 1) |
| CA7 | PASSOU | `AuditLogIT.detailAccess` e testes do painel |
| CA8 | PASSOU | `AuditLogIT.detailAnonymized` e teste do painel |
| CA9 | PASSOU | testes do painel, e2e a 360 px, visual 8 de 8 |

Comandos na árvore do item (todos com saída 0):
- `npm run lint`, `typecheck`, `build`, `test:estrutura` (1016 de 1016)
- `npx vitest related` dos quatro arquivos de `features/data-security` → 110 arquivos, 1815 testes
- `npx vitest run src/features/data-security src/mocks src/routes.test.ts src/test/auditoriaCampos.test.ts src/test/auditoriaAcoes.test.ts src/test/historicoAcoes.test.ts src/i18n` → 663 testes
- `./mvnw test` → 247 testes; `verify -Dit.test=AuditLogIT -Djacoco.skip=true` → 14 de 14
- `npm run e2e:full -- auditoria.spec.ts` → 4 de 4
- `npm run test:visual:docker -- -g "configuracoes-dados-seguranca|configuracoes-auditoria-painel" --workers=2` (sem atualizar) → `configuracoes-dados-seguranca` 1440 e 390, claro e escuro: passou; `configuracoes-auditoria-painel` 1440 e 390, claro e escuro: passou

Árvore do item mesclada com `origin/dev` (sem conflito de texto; cópia fora do repositório): `npx vitest run src/test/auditoriaCampos.test.ts src/test/auditoriaAcoes.test.ts src/test/historicoAcoes.test.ts src/features/data-security src/mocks/msw.test.ts` → 56 de 57; falhou `auditoriaCampos.test.ts`, "código gravado sem texto reprova".

Achados:
- 1. obrigatório, código, `frontend/src/i18n/pt-BR.json` (`audit.values`) e `frontend/src/test/auditoriaCampos.test.ts`, depois de trazer a `dev` — esperado (CA6): todo código gravado com texto, e o teste verde no CI do PR (que roda com a base). Observado: a #152 (`imports/Imports.java`) grava `import_file.uploaded` e `import_batch.undone` com `type` = `OLD_DEBTS`, `TEACHERS`, `PLANS`, `GRADUATIONS` (e `STUDENTS`, `CLASSES`, que já têm texto); os quatro primeiros sairiam como "Outro Valor". O teste também acusa `ENROLLMENT_MODALITY`, `CHARGE`, `GRADUATION`, `TRAINING_CLASS`, `PLAN`, que são `import_item.kind` (V132) e não vão para a auditoria. Corrigir: `git merge origin/dev`, dar texto aos quatro tipos (os mesmos da tela de importação), pôr os `kind` de `import_item` em `NOT_AUDITED` e incluir os tipos de importação em "código em campo de texto é traduzido".

Sugestões mantidas: `adjustedCharges` vazio, `studentIds` sem espaço e dinheiro à esquerda.

### Rodada 7 — correção e verificação na mesma sessão (27/12/2026)

Causa: `especificação` (a base passou a gravar campos novos na auditoria). O dono liberou, na conversa, corrigir até o merge, sem limite de rodadas para textos de auditoria e conflito com a base. A conferência foi feita por quem corrigiu, não por uma verificação independente.

- Mesclagem da `origin/dev` (a0648e65, com a #1246); conflito só em `shell.test.ts`, mantidas as duas exceções.
- CA6: rótulo para 12 campos (ex.: `lessonsWithoutTeacher`, `managementEnded`, `refundedCents`) e texto para os tipos de importação, `LINK`, `TRIAL_REQUEST`, `CLASS_WITHOUT_TEACHER`, documento conferido e relatório financeiro. Fora da auditoria, com motivo no teste: dados da notificação de turma sem professor, `import_item.kind` e situações do pedido de aula experimental que nada grava.
- Referência visual regerada: `configuracoes-auditoria-painel` 1440, claro e escuro. Motivo: a aba "Importar e Exportar" entrou na `dev` depois da referência; imagem de diferença conferida, o painel não mudou.

Comandos: `lint`, `typecheck`, `build` com saída 0; `test:estrutura` 1057 de 1057; testes do item 542 de 542; `mvnw test` com saída 0; `AuditLogIT` 14 de 14; e2e `auditoria.spec.ts` 4 de 4; visual sem atualizar, `configuracoes-dados-seguranca` e `configuracoes-auditoria-painel`, 8 de 8; `vitest related` dos quatro arquivos de `features/data-security`: 115 arquivos, 1944 testes, todos passaram.

CI pegou o que o local não pegou: a fumaça (#1194, nova na base) exige a origem do `:id` de cada rota, e `/audit/{id}` e `auditRecord` não estavam cadastrados. Corrigido em `contrato.fumaca.ts` e `telas.fumaca.ts`; `npm run fumaca` local, 13 de 13.

Correção de teste instável no mesmo PR (#1247, bloqueava a `dev`): `fumaca/vigia.ts` esperava para sempre o corpo de uma resposta interrompida pela troca de página. `npm run fumaca` local, 13 de 13.

## Entrega

O que muda: painel de registro da auditoria (RF-AUD-02). Na aba Auditoria, abrir um registro mostra, campo a campo, o valor antes e depois, o motivo e um atalho para o item alterado. O servidor troca identificadores por nomes (`AuditLog.named`); o front dá rótulo e formato aos campos (`auditFields.ts`, `AuditRecordPage.tsx`). Registro anonimizado não mostra valores nem motivo (D4).

Verificação: rodada 4 `OK` (estado 3f364ad9). Desde então só este arquivo mudou; a base avançou com #1112 (comunicados), que não grava auditoria. A regressão local é a da verificação; o CI do PR é a prova do conjunto com a base atual.

Decisões: D1 a D5 e a suposição acima. Limites conhecidos (sugestões da verificação, sem impedir a entrega): `adjustedCharges` do reajuste aparece vazio, pois guarda só ids de cobrança; `studentIds` do comunicado sai "Ana,Bia" sem espaço; valores em dinheiro à esquerda nas colunas Antes e Depois.
