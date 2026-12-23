# 911 — Comunicados: Data e Horário em colunas, Agendado na Situação e sem imagens

Origem: issue #911 (Sprint 11.6 · Telas, item P24), RF-COM-01, RF-COM-02 e RN-COM-05 em `docs/especificacao/13-comunicacao-e-notificacoes.md` (já dizem "sem imagens") e decisão 58 de `docs/auditoria/decisoes-canvas.md`. Branch: `item/911-comunicados-data-horario-situacao`.
Tempos: especificar 8 min · construir 14 min · verificar 17 min (regressão 14 min) · entregar 2 min

## 1. Objetivo

Na lista de Comunicados, a data e o horário ficam em colunas separadas e "Agendado" aparece só na coluna Situação. O comunicado deixa de ter imagem: sai o campo do Novo comunicado, o servidor recusa imagem e as imagens já guardadas são apagadas. Para Coordenador e Administrador (lista e criação) e para quem lê o aviso no portal.

Fora do escopo: editar comunicado agendado (#375); aba Envios (#925); o cartão da lista no celular e a janela Cancelar, que continuam como hoje; imagens de outras partes (foto, logo, comprovante).

## 2. Requisitos

- R1: A tabela de Comunicados tem as colunas Data (dd/mm) e Horário separadas, no enviado e no agendado, sem a palavra "agendado" na data (issue 911, R1 das regras de tela).
- R2: "Agendado" e "Enviado" aparecem na coluna Situação (issue 911, RF-COM-01).
- R3: Novo comunicado não tem campo de imagem, nem aceita soltar ou colar imagem (RN-COM-05).
- R4: O servidor não aceita imagem em comunicado: a rota de envio de imagem sai e `imageName` no comunicado é recusado (RN-COM-05).
- R5: As imagens de comunicado já guardadas são apagadas do armazenamento, com auditoria de sistema (issue 911).
- R6: O aviso aberto no portal não mostra imagem nem a recebe do servidor (RN-COM-05; D3).

## 3. Critérios de aceite

- CA1 (R1, R2): Lista a 1440 px com um enviado e um agendado: cada linha mostra a data em "Data" e a hora em "Horário"; o agendado não tem "agendado" na data e tem o selo "Agendado" em "Situação". Ordenar por Data continua funcionando.
- CA2 (R3): Novo comunicado não tem "Imagem (Opcional)"; colar um arquivo na tela não chama o servidor; o restante do envio e do agendamento funciona como hoje, a 360 px e nos dois temas, sem violação do axe.
- CA3 (R4): `POST /api/v1/announcements` com `imageName` preenchido responde 400 no campo `imageName` e nada é gravado; `POST /api/v1/announcements/image` não existe mais (404 ou 405), para qualquer perfil; o MSW responde igual.
- CA4 (R5): Com arquivos `announcement-*` guardados em duas organizações (um ligado a comunicado enviado e um enviado sem comunicado) e um arquivo de outro tipo, a limpeza apaga todos os `announcement-*`, mantém o outro e grava uma entrada `announcement.image.removed` por arquivo, ator sistema, na organização dona. Rodar de novo não apaga nem audita nada.
- CA5 (R5): Falha em um arquivo ou em uma organização não impede os demais; o que falhou é tentado na rodada seguinte.
- CA6 (R6): O detalhe do aviso no portal não traz `imageUrl` e a tela não mostra imagem; título, texto e marcação de lido continuam iguais.

## 4. Plano técnico

**Banco.** `backend/src/main/resources/db/migration/V111__announcement_without_image.sql` (a criar; próximo número livre da `dev`): `alter table announcement drop column image_name`. DDL não passa pelo gatilho `announcement_sent_is_final`.

**Back-end.**
- `communication/AnnouncementImageCleanupJob` (a criar), no molde de `storage/ImportFileRetentionJob`: por `active_organization_ids()`, lista os arquivos `announcement-*`, apaga cada um e audita (`announcement.image.removed`, entidade `announcement`, id = nome, ator `SYSTEM`). `@Scheduled(initialDelayString = "PT1M", fixedDelayString = "P1D")` com `@SchedulerLock`, e `runOnce()` para o IT. Log só com quantidade e tipo do erro.
- `storage/FileStorage` e `S3FileStorage`: novo `List<String> list(String prefix)`, só na pasta da organização do contexto, com paginação.
- `communication/AnnouncementWrite`: sai `uploadImage`, `checkImage`, `Image`, `IMAGE_PREFIX`, o parâmetro `image` dos `insert` e o `FileStorage`. `Draft.imageName` fica só para recusar (valor não vazio: 400 em `imageName`), porque campo desconhecido é ignorado sem aviso.
- `communication/AnnouncementController`: sai a rota `/api/v1/announcements/image`.
- `student/PortalAnnouncements`: sai `a.image_name`, `imageUrl` e o `FileStorage`.

**API.** `docs/openapi.yaml`: sai `/announcements/image`, o esquema `AnnouncementImage`, a propriedade `imageName` do rascunho (a descrição de `POST /announcements` passa a dizer que `imageName` é recusado) e `imageUrl` de `PortalAnnouncementDetail`.

**Interface.**
- `features/announcements/AnnouncementsPage.tsx`: coluna `time` (`announcements.columns.time`, "Horário") depois de `date`; `date` mostra só dd/mm. O cartão do celular não muda.
- `features/announcements/NewAnnouncementPage.tsx`, `useAnnouncements.ts`, `types.ts`: saem o bloco de imagem, o `onPaste`, o estado, o envio e os tipos.
- `lib/shrinkImage.ts` e o teste dele saem (único uso é este). `components/ui/file-drop.tsx` fica (usado na matrícula e na vitrine).
- `features/portal/PortalAnnouncementView.tsx` e `usePortalAnnouncements.ts`: saem a imagem e `imageUrl`.
- `i18n/pt-BR.json`: saem `announcements.new.image*`, `announcements.dateSent`, `announcements.dateScheduled` e `portalAnnouncements.imageAlt`, se não sobrar uso.
- `mocks/handlers.ts`: sai a rota de imagem e `NOTICE_IMAGE`; `imageName` passa a ser recusado.

**Testes existentes a ajustar.** `AnnouncementCreateIT` (casos de imagem), `AnnouncementCreateRouteIT`, `AnnouncementTeacherIT` (chamam a rota de imagem), `PortalAnnouncementsIT`, `NewAnnouncementPage.test.tsx`, `AnnouncementsPage.test.tsx` (texto "agendado 02/11"), `PortalAnnouncementsPage.test.tsx`, `mocks/announcements-send.msw.test.ts`, `mocks/portal-announcements.msw.test.ts`.

**Segurança e isolamento.** Nenhuma rota nova. A limpeza só enxerga a pasta da organização aberta no contexto (CA4 com duas organizações). O teste de isolamento da imagem entre organizações sai junto com a rota.

**Riscos.** Apagar arquivo não tem volta: o filtro é o prefixo `announcement-`, gerado só pelo envio de imagem de comunicado (CA4 confere que outro arquivo fica). Organização sem unidade ativa não entra em `active_organization_ids()` (suposição S1).

**Telas que este item pode mudar:** Comunicados (`/operacao/comunicados`), Novo comunicado (`/operacao/comunicados/novo`) e aviso aberto do portal (`/portal/avisos`, D3). Referências esperadas: `comunicados`, `comunicados-cancelar`, `comunicados-limite`, `comunicados-celular` (tabela ao fundo, 1440 px), `comunicados-novo` e `comunicados-novo-celular` (1440 px). A 390 px nada deve mudar (cartões e formulário estreito não têm data em coluna nem imagem), e `portal-avisos`, `portal-aviso-aberto` e `professor-avisos` não devem mudar.

## 5. Tarefas

Etapa 1: servidor

- [x] T1 Migração V111, remover rota e imagem de `AnnouncementWrite`, `AnnouncementController` e `PortalAnnouncements`, recusar `imageName`, atualizar o OpenAPI e os IT (CA3, CA6). Prova: `AnnouncementCreateIT`, `AnnouncementCreateRouteIT`, `AnnouncementTeacherIT`, `PortalAnnouncementsIT` e `OpenApiContractTest,ContractRoutesTest`.
- [x] T2 `FileStorage.list` e `AnnouncementImageCleanupJob` (CA4, CA5). Prova: `AnnouncementImageCleanupIT` (a criar).

Etapa 2: telas

- [x] T3 Colunas Data e Horário na lista (CA1). Prova: `AnnouncementsPage.test.tsx`.
- [x] T4 Tirar a imagem do Novo comunicado, do aviso do portal, do MSW e das traduções; remover `shrinkImage` (CA2, CA3, CA6). Prova: `NewAnnouncementPage.test.tsx`, `PortalAnnouncementsPage.test.tsx`, testes MSW citados, `lint` e `typecheck`.
- [x] T5 E2e de Comunicados e Novo comunicado abrindo dentro da moldura, a 360 px e com axe nos dois temas (usar o spec existente que já cobre as telas; se não cobrir, `e2e/comunicados.spec.ts`) e regerar só as referências listadas acima (CA2). Prova: `npm run e2e:full -- <spec>` e `npm run test:visual:docker -- --update-snapshots -g "comunicados" --workers=2`.

## 6. Decisões

- D1: A limpeza das imagens é uma rotina do servidor que lista o armazenamento (um minuto depois de subir e uma vez por dia), e a coluna `image_name` sai na migração. Motivo: apaga também imagem enviada que nunca virou comunicado, não precisa afrouxar o gatilho do comunicado enviado e roda no staging, que dorme de noite. Alternativa: ler os nomes da coluna antes de apagá-la (deixa órfãs e exige mudar o gatilho). Depois de rodar nos ambientes, a rotina pode ser removida.
- D2: `imageName` no comunicado é recusado com 400, em vez de ignorado, porque o "Pronto quando" pede que o envio com imagem seja recusado.
- D3 (muda o produto): a imagem também sai do aviso aberto no portal, tela que a issue não cita. Motivo: "o comunicado não tem mais imagens" e, depois da limpeza, o campo seria sempre nulo. Alternativa: manter o campo morto no contrato e na tela. Por tocar o portal, o item leva também `módulo: portal`; como a #907 (`módulo: portal`) está `em andamento` (PR #1038), a construção espera ela terminar.
- D4: No celular, o cartão não muda: não há colunas e o selo de situação já mostra "Agendado".
- S1 (suposição): organização sem unidade ativa não tem imagem a limpar. Se tiver, o arquivo fica no armazenamento sem referência, e a rotina o apaga quando a organização voltar a ter unidade ativa.

## 7. Construção

- T1: `V111__announcement_without_image.sql`, `AnnouncementWrite`, `AnnouncementController`, `PortalAnnouncements`, `docs/openapi.yaml` e os IT. Prova: `mvnw verify -Dtest='OpenApiContractTest,ContractRoutesTest' -Dit.test='AnnouncementCreateIT,AnnouncementCreateRouteIT,AnnouncementTeacherIT,PortalAnnouncementsIT,AnnouncementImageCleanupIT,AnnouncementSendJobIT,AnnouncementSchemaIT,S3FileStorageIT,ImportFileRetentionJobIT' -Djacoco.skip=true`: BUILD SUCCESS, 42 IT sem falha.
- T2: `FileStorage.list`, `S3FileStorage`, `AnnouncementImageCleanupJob` e `AnnouncementImageCleanupIT` (2 testes, CA4 e CA5). Prova: o mesmo comando. A auditoria e a exclusão de cada arquivo vão na mesma transação: se o arquivo não sai, a entrada é desfeita.
- T3: coluna "Horário" em `AnnouncementsPage.tsx`. Prova: `AnnouncementsPage.test.tsx` (no `vitest` de T4).
- T4: imagem retirada de `NewAnnouncementPage.tsx`, `useAnnouncements.ts`, `types.ts`, do aviso do portal, do MSW e das traduções; `lib/shrinkImage.ts` e o teste removidos. Prova: `npx vitest run src/features/announcements src/features/portal/PortalAnnouncementsPage.test.tsx src/mocks/announcements src/mocks/portal-announcements` (107 passaram), `npm run lint`, `npm run typecheck`, `npm run test:estrutura` (969 passaram).
- T5: caso novo em `e2e/comunicados.spec.ts` (moldura, colunas, sem imagem, 360 px); o axe nos dois temas segue no `NewAnnouncementPage.test.tsx`. `npm run e2e:full -- comunicados.spec`: 2 passaram. `npm run test:visual:docker -- --update-snapshots -g "comunicados" --workers=2`: 24 passaram.
- Referências regeradas (só 1440 px, claro e escuro): `comunicados`, `comunicados-cancelar`, `comunicados-limite`, `comunicados-celular`, `comunicados-novo`, `comunicados-novo-celular`, como a lista de telas previa; as de 390 px não mudaram. Em `visual/telas.visual.ts` saiu só o `imageUrl` do aviso simulado do portal.
- Regressão: não rodada na construção (é da verificação e do CI).
- Desvios: a rota `/announcements/image` saiu do MSW sem resposta simulada de 404/405 (o 405 é provado no servidor, em `AnnouncementCreateRouteIT`).
- Arquivos contáveis: 30.

## 8. Verificação

### Rodada 1 — OK — a010cda03e26178e680b6cece080ff4296b1e515

Base: `918f0607` (igual a `origin/dev`).

| Critério | Status | Evidência |
| --- | --- | --- |
| CA1 | PASSOU | `AnnouncementsPage.test.tsx` (coluna "Horário", 20/10 e 10h00, agendado sem "agendado", selo, `sort=date,desc`); e2e `comunicados.spec`; referência `comunicados-1440-claro` conferida. |
| CA2 | PASSOU | `NewAnnouncementPage.test.tsx` (sem campo, colar não chama o servidor; axe a 360 px nos dois temas); e2e a 360 px sem rolagem lateral; visual `comunicados-novo*`. |
| CA3 | PASSOU | `AnnouncementCreateIT` (400 em `imageName`), `AnnouncementCreateRouteIT` (rota 404/405 para a gestão), `announcements-send.msw.test.ts` (400 no MSW; contrato sem a rota). |
| CA4 | PASSOU | `AnnouncementImageCleanupIT.removesImages`. |
| CA5 | PASSOU | `AnnouncementImageCleanupIT.failureRetries`. |
| CA6 | PASSOU | `PortalAnnouncementsIT.open` (sem `imageUrl`), `PortalAnnouncementsPage.test.tsx`, visual `portal-aviso-aberto` sem diferença. |

Comandos:

- `bash infra/scripts/numeracao.sh`: sem repetição.
- `mvnw test`: passou.
- `mvnw verify` só com `AnnouncementCreateIT, AnnouncementCreateRouteIT, AnnouncementTeacherIT, PortalAnnouncementsIT, AnnouncementImageCleanupIT`: 26 testes, 0 falha.
- `mvnw test -Dtest='OpenApiContractTest,ContractRoutesTest'`: passou.
- `npm run lint`, `typecheck`, `build`: passaram. `npm run test:estrutura`: 969 passaram.
- `npx vitest related` (arquivos do item, sem `i18n` e `handlers.ts`): 1740 de 1741. A falha, `PortalStates.test.tsx` "/conta?aba=meus-dados, sem permissão no 403", está fora do item e não se repetiu (arquivo sozinho: 31 de 31): instável sob carga, anotar no PR.
- `npm run e2e:full -- comunicados.spec`: 2 passaram.
- `npm run test:visual:docker -- -g "comunicados|portal-aviso|professor-avisos" --workers=2`, sem atualizar: 36 passaram (`comunicados`, `comunicados-novo`, `comunicados-cancelar`, `comunicados-limite`, `comunicados-celular`, `comunicados-novo-celular`, `portal-avisos`, `portal-aviso-aberto`, `professor-avisos`, cada um em 1440 e 390, claro e escuro).

Achados obrigatórios: nenhum.

Sugestões:

- `AnnouncementImageCleanupJob`: se o commit falhar depois de `storage.delete`, o arquivo sai sem a entrada de auditoria (a rodada seguinte não o vê mais). Caso raro; aceitável.

## 9. Entrega

A lista de Comunicados passa a ter Data e Horário em colunas, com "Agendado" só em Situação. O comunicado deixa de ter imagem: o campo sai do Novo comunicado e do aviso do portal, o servidor recusa `imageName`, a rota de envio de imagem sai, a coluna `image_name` cai (V111) e uma rotina apaga as imagens já guardadas, com auditoria.

Verificação (rodada 1, OK): `mvnw test`, IT do item e contrato, `lint`, `typecheck`, `build`, `test:estrutura`, e2e `comunicados.spec` e visual das telas de comunicados e avisos sem diferença. No `vitest related`, `PortalStates.test.tsx` (403 em `/conta?aba=meus-dados`), fora do item, falhou uma vez sob carga e passou sozinho (31 de 31).

Decisões: a imagem também sai do aviso do portal (D3, `decidido pelo agente`); a limpeza lista o armazenamento e roda um minuto depois de subir e uma vez por dia (D1).

Limitações: apagar as imagens não tem volta; organização sem unidade ativa só é limpa quando voltar a ter uma (S1). Se o commit da limpeza falhar depois de apagar o arquivo, ele sai sem a entrada de auditoria.
