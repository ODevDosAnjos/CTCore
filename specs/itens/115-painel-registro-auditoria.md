# 115 — RF-AUD-02 · Painel do registro de auditoria

Origem: issue #115 (RF-AUD-02; `docs/especificacao/03-auditoria-e-lgpd.md`; canvas `AuditoriaPainel.dc.html`, só histórico). Branch: `item/115-painel-registro-auditoria`.
Tempos: especificar 3 · construir 36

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
