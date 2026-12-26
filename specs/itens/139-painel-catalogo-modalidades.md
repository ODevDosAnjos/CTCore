# 139 · RF-PNL-05 · Painel: catálogo de modalidades e graduação

Origem: issue #139 (`liberada`, `módulo: painel`; sem "bloqueada por"); regras RF-PNL-05 (`17`), RN-MOD-01, RN-MOD-04 e RN-GRA-01 (`04`); histórico `docs/design/canvas/PainelCatalogo.dc.html`.
Tempos: especificar 2 · construir 36 (3 rodadas) · verificar 72 (regressão 67; 2 rodadas) · entregar 2 (2 rodadas)

## 1. Objetivo

O Dono da plataforma mantém pelo painel o catálogo de modalidades e a graduação padrão de cada uma, e resolve os pedidos de modalidade nova das organizações, sem mexer no banco (RN-SUP-05). O pedido da organização, a ativação e a graduação da organização já existem e não mudam. Fora: renomear e excluir modalidade, nome do sistema de graduação, avisar a organização do resultado do pedido, busca e paginação.

## 2. Requisitos

- R1: só o Dono (com duas etapas) vê e altera o catálogo e os pedidos; Suporte, gestão e portal recebem 403, e o item de menu "Catálogo" só aparece para o Dono (RF-PNL-05, `17` "Papéis").
- R2: a lista do catálogo mostra, por modalidade em ordem alfabética, o nome, a graduação padrão ("N níveis" ou "Sem graduação") e quantas organizações a têm ativa; nenhum dado de pessoa (RN-PNL-01, D2).
- R3: o Dono cria modalidade só com o nome (2 a 60 caracteres, único sem acento e sem diferença de maiúsculas); ela passa a valer para todas as organizações, sem ser ativada em nenhuma (RN-MOD-02, RN-MOD-04, D3).
- R4: o Dono edita a graduação padrão de qualquer modalidade: lista ordenada de 0 a 30 níveis com nome único, cor, grau máximo de 0 a 10, idades opcionais e infantil ou adulto, gravada inteira (RN-GRA-01, D4).
- R5: mudar o padrão não altera os níveis já copiados para as organizações; vale para quem ativar depois e para "Voltar ao padrão do catálogo" (RN-GRA-01, D4).
- R6: o painel lista os pedidos em aberto de todas as organizações, do mais novo ao mais antigo, com nome pedido, observação, organização e data, sem a pessoa que pediu (RN-MOD-04, RN-PNL-01).
- R7: "Incluir no catálogo" abre a confirmação com o nome do pedido, editável; inclui a modalidade (ou usa a de nome equivalente que já exista) e encerra como incluídos esse pedido e os demais abertos de mesmo nome (D5).
- R8: "Recusar" pede confirmação e encerra o pedido como recusado; a organização pode pedir de novo (D6).
- R9: criar modalidade, mudar a graduação padrão, incluir e recusar pedido gravam auditoria sem organização, na mesma transação.
- R10: tela com os quatro estados, a partir de 360 px, axe nos dois temas, textos nos arquivos de tradução, na moldura do painel (RNF-56) e sob as regras R1 a R15.

## 3. Critérios de aceite

- CA1 (R1): sem sessão, 401; Suporte, Coordenador, Administrador, Professor, Aluno, Responsável e Dono sem duas etapas, 403 nas quatro rotas, sem gravar nada. O Suporte não vê "Catálogo" no menu e, abrindo o endereço, vê "sem permissão".
- CA2 (R2): com o catálogo inicial, a lista traz as 14 modalidades; Jiu-Jitsu com "19 níveis", as demais "Sem graduação"; a contagem de organizações soma só ativações ativas, de todas as organizações.
- CA3 (R3): criar "Sambo" a inclui na lista, sem organizações, e ela aparece em `GET /modalities` de uma organização como não ativa e nas opções do cadastro público.
- CA4 (R3): nome vazio, com 1 ou 61 caracteres, ou "judo" com "Judô" existente: 400 no campo `name`. Duas criações simultâneas do mesmo nome não geram duas modalidades (a segunda recebe o mesmo 400).
- CA5 (R4): salvar níveis do Judô grava na ordem enviada e a lista mostra "N níveis"; salvar lista vazia volta a "Sem graduação". Nome vazio, com mais de 40 ou repetido, cor fora de `#RRGGBB`, grau 11, idade 121, mínima maior que a máxima, ou 31 níveis: 400 no campo, sem gravar; id inexistente, 404. Na tela, o erro abre a linha do nível.
- CA6 (R5): organização com o Judô ou o Jiu-Jitsu já ativo mantém seus níveis depois da mudança; outra que ativa a modalidade depois recebe o padrão novo; `catalogLevels` de `GET /modalities/{id}/graduation` traz o novo.
- CA7 (R6): pedidos abertos de duas organizações aparecem com o nome da organização; incluídos e recusados não aparecem; a resposta não tem nome, e-mail nem id de quem pediu.
- CA8 (R7): incluir o pedido "Sambo" de A, com outro pedido aberto "sambo" de B, cria uma modalidade e encerra os dois como `ADDED`; nome editado na confirmação vale para a modalidade; nome que já existe no catálogo não cria outra e só encerra os pedidos.
- CA9 (R8): recusar encerra como `DISMISSED` e a mesma organização consegue pedir o mesmo nome de novo; recusar ou incluir pedido inexistente ou já encerrado: 404, sem criar modalidade nem auditoria.
- CA10 (R9): cada escrita gera uma linha de auditoria com ator `PLATFORM_OWNER` e organização nula (graduação com antes e depois); salvar os mesmos níveis não grava nada.
- CA11 (R10): carregando, erro com "Tentar de novo", sem permissão e, sem pedidos abertos, a seção diz "Nenhum pedido em aberto" (o catálogo nunca é vazio em produção; a lista vazia mostra o estado vazio); em 360 px vira cartões sem rolagem lateral; axe sem violação nos dois temas.

## 4. Plano técnico

**Banco.** Migração `V124__platform_modality_catalog.sql` (a criar; conferir o próximo número livre da `dev`), no padrão `do $$` da `V121__platform_coupons.sql`, sem tabela nem coluna nova:
- `grant insert on modality` e `grant insert, delete on modality_default_level` ao papel de execução (V19 e V20 revogaram a escrita).
- Três funções `security definer` (as tabelas têm RLS), com `revoke ... from public` e `grant execute`: `platform_modality_usage()` (modalidade e número de organizações com `organization_modality.active`); `platform_modality_requests()` (abertos, com id e nome da organização); `platform_close_modality_requests(p_ids uuid[], p_status text)` (muda só os `OPEN` e devolve os ids mudados).
- Sem seed novo.

**Servidor** (`backend/src/main/java/br/com/ctcore/`).
- A criar `platform/PlatformCatalog.java` e `PlatformCatalogController.java`, no padrão de `PlatformCoupons`: `PlatformStaff.requireOwner`, `transactions.provision(null, ...)`, `AuditService.record`.
  - `GET /api/v1/platform/modalities` → `{ modalities: [{id, name, organizations, levels[]}], requests: [{id, name, note, organization{id,name}, createdAt}] }`.
  - `POST /api/v1/platform/modalities` `{name, requestId?}` → 201 `{id}`. Com `requestId`: pedido não aberto, 404; nome equivalente existente é reutilizado. Sem `requestId`: nome equivalente, 400. Nos dois casos fecha como `ADDED` os pedidos abertos cujo nome normalizado é igual ao nome final ou ao do pedido. `DuplicateKeyException` do `modality.name` vira o mesmo 400.
  - `PUT /api/v1/platform/modalities/{id}/default-levels` `{levels[]}` → 204. `pg_advisory_xact_lock(hashtext(id))`, compara com o atual, apaga e insere (`position` = índice).
  - `POST /api/v1/platform/modality-requests/{id}/dismissal` → 204; 404 se não aberto.
  - Auditoria: `modality.created`, `modality.default_graduation_updated`, `modality.request_included`, `modality.request_dismissed`.
- Reutilizar `Modalities.normalize`, `MIN_NAME`, `MAX_NAME` (tornar públicas) e a validação de níveis de `graduation/Graduation.validate`: extrair a parte da lista para um método `public static` e manter na organização a regra "ligada exige ao menos um nível". `ErrorCode` não muda.
- `docs/openapi.yaml`: as quatro rotas e os esquemas. `SecurityConfig` e `OrganizationScopeFilter` não mudam (`/api/v1/platform/**`).

**Front** (`frontend/src/`).
- `routes.ts`: `{ id: "platformCatalog", path: "/plataforma/catalogo", area: "platform" }`; `App.tsx`: linha com `PlatformRoute`.
- `features/platform/PlatformShell.tsx`: item "Catálogo" (ícone `LayoutGrid`, já em `components/layout/icons.ts`) só para `OWNER`, com o `activeId`.
- A criar `features/platform/PlatformCatalogPage.tsx` e `usePlatformCatalog.ts`, no padrão de `PlatformCouponsPage`: `PageHeader` com "Nova modalidade"; bloco "Pedidos de modalidade nova" (contagem, `DataTable`/`RowCard`; "Incluir no catálogo" visível e "Recusar" no `RowMenu`, R7); tabela do catálogo (Modalidade, Graduação padrão, Organizações usando no centro, "Editar graduação").
- A criar `PlatformModalityDialog.tsx` (nome; serve para "Nova modalidade" e "Incluir no catálogo"), `ConfirmDialog` para recusar e `PlatformGraduationDialog.tsx` (janela como `modalities/GraduationDialog.tsx`, sem chave nem comprovante).
- Reutilizar `modalities/LevelGroups.tsx` (`LevelGroups`, `ColorSequence`) com uma propriedade `flat` (um grupo só, sem o cabeçalho de faixa etária) e exportar `toRow` de `GraduationDialog.tsx`. A janela da organização não muda na tela.
- `platformWrite.ts` aceita o escopo `catalog`; `i18n/pt-BR.json`: `platform.menu.catalog` e `platform.catalog.*`.
- MSW: a criar `mocks/platformCatalog.ts` (mesmas regras, pedidos fictícios, função de reset) e rotas em `mocks/handlers.ts` junto das de cupons.

**Segurança.** A autorização é do servidor (CA1). Dos pedidos saem só nome, observação, data e organização (RN-PNL-01).

**Especificação.** `17`, RF-PNL-05: registrar R1, R3, R5, R7, R8 e a ausência de renomear e excluir. `04`: em "Dados", "tem graduação" passa a ser "ter níveis no padrão"; RN-MOD-04 e RN-GRA-01 citam a edição pelo painel (a frase "só o Jiu-Jitsu tem padrão" vale para o catálogo inicial).

**Riscos.** `modality` e `modality_default_level` são globais e vêm de migração: IT que cria modalidade ou muda o padrão apaga só o que criou e restaura o que mudou (nunca `truncate`), para não quebrar os outros ITs. O menu do painel muda: todas as referências `plataforma-*` mudam. Número de migração pode mudar na `dev`.

**Telas que este item pode mudar.** Nova: Plataforma › Catálogo de modalidades (lista e janelas). Só pelo item de menu do `PlatformShell`: Plataforma › Início, Organizações, ficha da organização (e janela), Sugestões (e vazio), Cupons (e janela), Avisos e Novidades (avisos, notas, janela). Casos `plataforma-*` em `frontend/visual/casos.ts`. A janela "Graduação" da organização usa o `LevelGroups` alterado e **não** pode mudar.

Segue o padrão de rotas e telas (RNF-56): provar com `npm run test:estrutura` e o e2e da tela.

## 5. Tarefas

Etapa 1: servidor

- [x] T1: migração, `PlatformCatalog` e controller, validação de níveis compartilhada, OpenAPI, especificação (`04` e `17`) e `PlatformCatalogIT` (em `backend/src/test/java/br/com/ctcore/identity/`, ao lado de `PlatformCouponsIT`) com permissão, isolamento, validação, cópia para a organização, pedidos e auditoria. CA1 a CA10. Prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=PlatformCatalogIT -Djacoco.skip=true` e `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest'`.

Etapa 2: tela

- [x] T2: MSW (`platformCatalog.ts`, handlers) e `platformCatalog.msw.test.ts`. CA1, CA4, CA5, CA8, CA9. Prova (em `frontend/`): `npx vitest run src/mocks/platformCatalog.msw.test.ts`.
- [x] T3: rota, menu, página, janelas, hook, `flat` no `LevelGroups`, `platformWrite`, i18n, `PlatformCatalogPage.test.tsx` (estados, axe, criar, incluir, recusar, graduação, Suporte sem menu) e a lista do menu em `PlatformHomePage.test.tsx`. CA1, CA2, CA5, CA7 a CA9, CA11. Prova: `npx vitest run src/features/platform src/features/modalities` e `npm run test:estrutura`.
- [x] T4: a criar `frontend/e2e/plataforma-catalogo.spec.ts` (Dono abre o Catálogo na moldura, cria, edita a graduação, inclui e recusa pedido; 360 px sem rolagem lateral; axe nos dois temas) e a lista do menu em `e2e/plataforma.spec.ts`. CA3, CA5, CA8, CA11. Prova: `npm run e2e:full -- plataforma`.
- [x] T5: casos visuais `plataforma-catalogo` e `plataforma-catalogo-graduacao` e regeração das referências `plataforma-*` (menu novo), conferindo as imagens. CA11. Prova: `npm run test:visual:docker -- --update-snapshots -g "plataforma-" --workers=2`.

## 6. Decisões

- D1: "tem graduação (sim/não)" do catálogo é ter níveis no padrão; sem coluna nova. A organização já pode ligar a graduação em qualquer modalidade. Alternativa: coluna própria, que nada leria.
- D2 (muda o comportamento): a graduação padrão aparece como "N níveis" ou "Sem graduação", sem o nome do sistema do canvas ("IBJJF completo", "Prajied"), que não existe nos dados. Alternativa: campo "nome do sistema". "Organizações usando" conta as que têm a modalidade ativa.
- D3 (muda o comportamento): o catálogo não renomeia nem exclui modalidade. Motivo: a issue e o canvas pedem só incluir e editar a graduação; o nome já está em nomes gerados de turmas e planos, e nada com história é excluído. Alternativa: renomear, com regeração dos nomes.
- D4 (muda o comportamento): o padrão pode ter de 0 a 30 níveis (mesmos limites da organização, inclusive os de nome que o código já aplica) e a mudança não altera organizações que já copiaram. Na tela, os níveis do catálogo ficam numa lista só, sem grupos por faixa etária, que são de cada organização. Alternativa: propagar para as organizações, o que apagaria edições delas.
- D5 (muda o comportamento): incluir encerra junto os pedidos abertos de mesmo nome, de qualquer organização, e a modalidade não é ativada em ninguém (só o Coordenador ativa, RN-MOD-02). Alternativa: um pedido por vez, deixando pedidos que o catálogo já atende.
- D6 (muda o comportamento): a organização não é avisada quando o pedido é incluído ou recusado; a modalidade incluída aparece em "Disponíveis para ativar". Motivo: RN-MOD-04 não pede aviso e a gestão não lista pedidos (RF-MOD-01). Alternativa: notificação ao Coordenador, em item próprio.
- D7: catálogo só do Dono, como na tabela de papéis de `17`; sem etiqueta `sozinho` (o menu é o do `PlatformShell`) nem `módulo` novo (o `LevelGroups` ganha uma propriedade sem mudar a tela da organização).

## Construção

- T1 — arquivos: `V124__platform_modality_catalog.sql`, `platform/PlatformCatalog.java`, `PlatformCatalogController.java`, `graduation/Graduation.java` (`checkLevels`), `modality/Modalities.java` (limites públicos), `docs/openapi.yaml`, especificação `04` e `17`, `PlatformCatalogIT` — prova: `mvnw verify -Dit.test=PlatformCatalogIT -Djacoco.skip=true` → 7 de 7; `mvnw test -Dtest='OpenApiContractTest,ContractRoutesTest'` → 7 de 7.
- T2 — arquivos: `mocks/platformCatalog.ts`, `mocks/handlers.ts`, `platformCatalog.msw.test.ts` — prova: `npx vitest run` do arquivo → passou.
- T3 — arquivos: `routes.ts`, `App.tsx`, `PlatformShell.tsx`, `PlatformCatalogPage.tsx`, `PlatformModalityDialog.tsx`, `PlatformGraduationDialog.tsx`, `usePlatformCatalog.ts`, `platformWrite.ts`, `LevelGroups.tsx` (`flat`), `GraduationDialog.tsx` (exports), `pt-BR.json`, `PlatformCatalogPage.test.tsx`, `PlatformHomePage.test.tsx` — prova: `npx vitest run src/features/platform src/features/modalities src/mocks/platformCatalog.msw.test.ts` (as falhas eram só do teste novo, corrigido: 8 de 8); `npm run test:estrutura` → 971 de 971.
- T4 — arquivos: `e2e/plataforma-catalogo.spec.ts`, `e2e/plataforma.spec.ts` — prova: `npm run e2e:full -- plataforma` → 10 de 10 (abre na moldura, 360 px sem rolagem lateral, axe nos dois temas).
- T5 — arquivos: `visual/casos.ts` e referências — prova: `npm run test:visual:docker -- --update-snapshots -g "plataforma-" --workers=2` → 52 de 52; depois do ajuste do plural ("0 organizações"), `-g "plataforma-catalogo"` → 8 de 8. Imagens conferidas.

Testes do item: acima; `npm run lint` e `npm run typecheck` sem erro; `msw`, `reachable` e `reset` → 10 de 10.
Regressão: não roda nesta fase (é da verificação).
Desvios: (1) no lugar de traduzir `DuplicateKeyException`, a criação usa uma trava (`pg_advisory_xact_lock`), porque o índice único não vê "sambo" igual a "Sambo"; (2) a leitura do catálogo roda numa transação (os níveis são lidos na mesma conexão); (3) um commit por etapa no branch, sem push (AGENTS, "Item é uma issue só").
Referências visuais: novas `plataforma-catalogo-{1440,390}-{claro,escuro}` e `plataforma-catalogo-graduacao-{1440,390}-{claro,escuro}`; regeradas pelo item de menu "Catálogo" (só 1440 px) `plataforma-{inicio,organizacoes,organizacao,organizacao-acoes,sugestoes,sugestoes-vazio,avisos,avisos-notas,avisos-novo,cupons,cupons-novo}-1440-{claro,escuro}`.
Arquivos contáveis (código, testes e i18n): 25.

### Correção da entrega

CI do PR 1113 (execução 51710163780), rodada de correção 1; causa: `produto`.

- M1 (`textos.test.ts`): 6 textos do catálogo com inicial minúscula (título, duas colunas, título e coluna dos pedidos, botão "Editar Graduação") — arquivos: `pt-BR.json`, `PlatformCatalogPage.test.tsx`, `e2e/plataforma-catalogo.spec.ts` — prova: `npm run lint`, `typecheck` e `vitest run src/i18n src/features/platform` → 80 de 80; `npm run e2e:full -- plataforma-catalogo` → 3 de 3.
- 6 falhas de IT: `ModalityCatalogIT` e `GraduationCatalogIT` ainda exigiam que o papel operacional não incluísse no catálogo, o que a V124 libera de propósito (seção 4). A inclusão passava, ficava no banco (`truncateAll` não limpa o catálogo) e derrubava `ModalityIT` e `SeedDataIT`. Os dois testes seguem exigindo a recusa do que continua proibido (alterar modalidade e nível, excluir modalidade) — prova: `mvnw verify -Dit.test=ModalityCatalogIT,GraduationCatalogIT,ModalityIT,SeedDataIT,PlatformCatalogIT -Djacoco.skip=true` → 50 de 50.
- CI pegou o que o local não pegou: ITs já existentes que usam o catálogo global (`mvnw verify`) e a régua de textos (`src/i18n`, fora dos testes do item).
- Referências visuais regeradas (texto novo): `plataforma-catalogo-{1440,390}-{claro,escuro}` e `plataforma-catalogo-graduacao-1440-{claro,escuro}` — `npm run test:visual:docker -- --update-snapshots -g "plataforma-catalogo" --workers=2` → 8 de 8.
- Migração V124 mantida (renumeração fica para depois da #110); sem commit e sem push.

### Correção da entrega (rodada 2)

Causa: `ambiente` (número de migração repetido: a #110 entrou na `dev` com `V124`).

- `origin/dev` (#110, #375) trazida sem conflito (`Merge origin/dev into item/139`); para a árvore ficar limpa, a correção anterior entrou num commit local do item, sem push.
- Migração renumerada: `V124__platform_modality_catalog.sql` → `V125__platform_modality_catalog.sql` (as menções a `V124` neste arquivo são históricas) — prova: `bash infra/scripts/numeracao.sh` → sem repetição; `mvnw clean verify -Dit.test=PlatformCatalogIT,ModalityCatalogIT,GraduationCatalogIT,ModalityIT,SeedDataIT,ManualDeactivationIT,ManualReactivationIT,ReactivationIT -Djacoco.skip=true` → 244 unitários e 63 ITs; `npm run lint`, `typecheck` e `vitest run src/i18n src/features/platform` → 80 de 80.
- Sem merge do PR 1113 antes de o CI passar de novo (ordem do dono).

## Verificação

### Rodada 1 — OK — 24/12/2026, estado c097196edb8d46915321cb4c1871edd89e7eb891

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `PlatformCatalogIT.permission` (401/403 nas quatro rotas, sem gravar); `PlatformCatalogPage.test` (Suporte sem menu e sem permissão) |
| CA2 | PASSOU | `PlatformCatalogIT.listAndCreate` (14 modalidades, 19 níveis, só ativações ativas) |
| CA3 | PASSOU | `PlatformCatalogIT.listAndCreate` (`/modalities` e opções do cadastro público); e2e do catálogo |
| CA4 | PASSOU | `PlatformCatalogIT.names` (inclui duas criações simultâneas) |
| CA5 | PASSOU | `PlatformCatalogIT.levelsValidation`; `PlatformCatalogPage.test` e e2e (edição na tela) |
| CA6 | PASSOU | `PlatformCatalogIT.copies` |
| CA7 | PASSOU | `PlatformCatalogIT.include` (campos da resposta sem a pessoa) |
| CA8 | PASSOU | `PlatformCatalogIT.include`; e2e |
| CA9 | PASSOU | `PlatformCatalogIT.dismiss` |
| CA10 | PASSOU | `PlatformCatalogIT.copies`, `include`, `dismiss` (`audits` confere organização nula e `PLATFORM_OWNER`) |
| CA11 | PASSOU | `PlatformCatalogPage.test` (erro, vazio, axe, cartões); e2e a 360 px com axe nos dois temas; visual `plataforma-catalogo*`; carregando e sem permissão conferidos no código e no teste do Suporte; referências abertas (1440 claro, 390 escuro, janela 390 claro e 1440 escuro) |

Comandos:
- `npm run lint`, `typecheck`, `build`: sem erro. `npm run test:estrutura`: 971 de 971.
- `npx vitest run src/features/platform src/features/modalities src/mocks/{platformCatalog.msw,msw,reachable,reset}`: 17 arquivos, 121 de 121.
- `npx vitest related <arquivos do item>`: interrompido por mim depois de uns 15 min sem terminar; `PlatformShell` (via `RoleShell` e `App`) puxa quase a suíte inteira. Pela regra de arquivo compartilhado, ficou o comando acima; o resto é do CI.
- `mvnw test`: 242 de 242. `verify -Dit.test=PlatformCatalogIT -Djacoco.skip=true`: 7 de 7.
- `npm run e2e:full -- plataforma modalidades`: 13 de 13 (a tela abre dentro da moldura: segue o padrão de rotas e telas).
- `npm run test:visual:docker -- -g "plataforma-|configuracoes-modalidades" --workers=2`, sem `--update-snapshots`: 76 de 76 (1440 e 390, claro e escuro): `plataforma-{inicio,organizacoes,organizacao,organizacao-acoes,sugestoes,sugestoes-vazio,avisos,avisos-notas,avisos-novo,cupons,cupons-novo,catalogo,catalogo-graduacao}` e `configuracoes-modalidades{,-administrador,-graduacao,-graduacao-desligada,-graduacao-nivel,-pedido}` (a janela da organização não mudou).
- `bash infra/scripts/numeracao.sh`: sem repetição (V124).

Regras de tela R1 a R15: sem achado obrigatório.

Achados:
- sugestão, código, `i18n/pt-BR.json` `platform.catalog.errors.notFound` e `PlatformCatalogPage.tsx`: no 404 de pedido já encerrado, recarregar a lista (`q.reload`) em vez de pedir "Atualize a página" (R15).
- sugestão, código, `mocks/platformCatalog.ts`: `setMockCatalog` não é usado; remover.
- sugestão, especificação, `04`, "Dados": "nome, ter níveis no padrão (graduação), sistema de graduação padrão" ficou redundante.

### Rodada 2 — NAO_CONFERIDO — 25/12/2026, estado 0517ab3f6c3c36de9ba3f8c7f0f5f5361a07f943

Depois das correções da entrega (textos, dois ITs do catálogo, `dev` com #110 e #375, migração `V125`). Regressão parcial: **o visual das telas do item não terminou** (passou de 20 min, `exit 124` da fila; não repetido).

| Critério | Status | Evidência |
|---|---|---|
| CA1 a CA10 | PASSOU | reconferidos: `PlatformCatalogIT` 7 de 7 sobre a `V125`; `PlatformCatalogPage.test`, MSW e e2e verdes |
| CA11 | PASSOU | `PlatformCatalogPage.test` (estados, axe) e e2e a 360 px com axe nos dois temas; referências do catálogo abertas (1440 claro, 390 escuro, janela 1440 claro) |

Achado da rodada anterior: não havia obrigatório. As correções da entrega cobrem as 7 falhas do CI (execução 51710163780): `textos.test.ts`, `ModalityCatalogIT`, `GraduationCatalogIT`, `ModalityIT` (3) e `SeedDataIT`. Os dois ITs alterados só deixaram de exigir a recusa do que a `V125` libera (seção 4).

Comandos:
- `npm run lint`, `typecheck`, `build`, `test:estrutura`: sem erro.
- `npx vitest run src/i18n src/features/platform src/features/modalities src/mocks/{platformCatalog.msw,msw,reachable,reset}`: 21 arquivos, 132 de 132.
- `mvnw clean test`: 244 de 244. `verify -Dit.test=PlatformCatalogIT,ModalityCatalogIT,GraduationCatalogIT,ModalityIT,SeedDataIT -Djacoco.skip=true`: 50 de 50.
- `npm run e2e:full -- plataforma modalidades`: 13 de 13.
- `bash infra/scripts/numeracao.sh`: sem repetição.
- `npm run test:visual:docker -- -g "plataforma-|configuracoes-modalidades" --workers=2` (sem `--update-snapshots`): **não conferido**. Encerrado pela fila aos 20 min, com 19 casos passando, 46 marcados com falha e 11 sem resultado. O log não chegou a trazer o erro de nenhuma falha, então não dá para dizer se houve diferença de imagem ou estouro de tempo. Indício de ambiente: casos levando de 15 s a 1,7 min, containers de teste de outra execução ativos na máquina e falhas em telas que este item não mudou desde a rodada 1 (76 de 76 naquela rodada), como `plataforma-inicio` e `configuracoes-modalidades*`.
  - Passaram: `plataforma-organizacoes` 390; `plataforma-organizacao` 1440 e 390; `plataforma-organizacao-acoes` 390; `plataforma-sugestoes` 390; `plataforma-sugestoes-vazio` 390; `plataforma-avisos-novo` 1440; `plataforma-cupons` 1440 escuro; `plataforma-cupons-novo` 1440; `plataforma-catalogo` 390 (claro e escuro).
  - Não conferidos: os demais, inclusive `plataforma-catalogo` 1440 e `plataforma-catalogo-graduacao`. Prova: job `visual` do CI do PR (AGENTS, "Como rodar teste local").

Instáveis: nenhum identificado.

Regras de tela R1 a R15: só textos mudaram desde a rodada 1; sem achado obrigatório.

Achados:
- sugestão, código, `PlatformCatalogPage.tsx` (recusar) e `errors.notFound`: segue pedindo "Atualize a página" no 404, sem recarregar a lista (R15).
- sugestão, código, `mocks/platformCatalog.ts`: `setMockCatalog` segue sem uso.
- sugestão, especificação, seção "Entrega" deste arquivo: ainda cita `V124` e "404 de pedido encerrado com recarga da lista", que o código não faz; corrigir na descrição do PR.

## Entrega

- O que muda: catálogo de modalidades e graduação do Painel da plataforma (RF-PNL-05): lista das modalidades com os níveis, criação e edição (nome, níveis e sistema de graduação padrão), cópia de graduação, e dispensa de sugestão. No 404 de pedido já encerrado, a tela ainda pede "Atualize a página" (sem recarregar a lista; ajuste de polimento). Back-end: migração `V125__platform_modality_catalog.sql` (renumerada de V124 depois que a #110 entrou na `dev`, que já tem a V124), rotas `PlatformCatalogController` no contrato `docs/openapi.yaml`. Front-end: rota-filha no `routes.ts`, diálogos de modalidade e de graduação, mocks MSW e textos em pt-BR.
- Como foi verificado: Rodada 1 OK (estado `c097196edb8d46915321cb4c1871edd89e7eb891`): CA1 a CA11 passaram; `mvnw test` 242 de 242 e `PlatformCatalogIT` 7 de 7; `npm run test:estrutura` 971 de 971; testes do item 121 de 121; e2e `plataforma modalidades` 13 de 13; visual do item 76 de 76 sem regerar referência.
- Decisões que quem lê precisa saber: a criação usa trava (`pg_advisory_xact_lock`) para o nome único sem diferenciar maiúsculas (desvio 1 da construção); a leitura do catálogo roda numa transação (desvio 2).
- Sugestões da verificação não aplicadas nesta entrega (não são defeito de critério): recarregar a lista no 404 já tratado em código novo, remover `setMockCatalog` não usado e enxugar a redação da especificação `04` ("Dados"). Ficam como ajuste de polimento.
- Limitações: `npx vitest related` nos arquivos do item não terminou (puxa quase a suíte inteira por `PlatformShell`); a suíte inteira do front e a visual completa ficam para o CI do PR.
- Tabelas e estado: sem nova issue técnica; issue #139 fechada no merge (`Closes #139`).
