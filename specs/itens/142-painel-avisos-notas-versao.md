# 142 — RF-PNL-08 · Painel: avisos e notas de versão

Origem: issue #142 (marco 1.0, módulo: painel) e `docs/especificacao/17-painel-da-plataforma.md` (RF-PNL-08, RN-PNL-09), `15-inicio-atencao-e-busca.md` (RF-AJU-04, lado do conteúdo). Canvas: `docs/design/canvas/PainelAvisos.dc.html`, `PainelAvisoNovo.dc.html`, `EmailAvisoPlataforma.dc.html` (só histórico). Branch: `item/142-painel-avisos-notas-versao`.
Tempos: especificar 9 · construir 53 (1 correção) · verificar 30 (regressão 22; 1 rodada) + 22 (regressão 18; rodada 2) · entregar 4

## 1. Objetivo

Dar ao Dono da plataforma a tela `Plataforma › Avisos e Novidades` (`/plataforma/avisos`), com duas abas: **Avisos da plataforma** (criar, editar e encerrar) e **Notas de versão** (criar, editar e apagar). Um aviso vira uma faixa no topo da gestão para os perfis escolhidos (Coordenador, Administrador, Professor; nunca Aluno nem Responsável) durante o período dele; o aviso marcado como importante também vai por e-mail ao Coordenador de cada organização ativa, uma vez. As notas de versão ficam guardadas na plataforma e saem por uma rota de leitura da gestão, que a tela "Novidades" (#175, ainda aberta) passa a usar no lugar do arquivo do repositório.

Fora do escopo: a tela "Novidades" da gestão, o ponto de "não visto" e as abas Em breve e Sugestões (#175, #797; RNF-57: nada disso aparece antes); avisos para o portal do aluno (RN-PNL-09: alunos não recebem); fila ou histórico de e-mails por organização; reenviar um aviso; preço e modelos de e-mail (RF-PNL-06, RF-PNL-07).

## 2. Requisitos

- R1: as rotas do painel ficam em `/api/v1/platform/notices` e `/api/v1/platform/release-notes`; só o Dono lê e escreve; Suporte, Coordenador, Administrador, Professor, Aluno, Responsável, equipe desativada e sem sessão são recusados; sem duas etapas, `TWO_FACTOR_SETUP_REQUIRED`; escrita sem CSRF, recusada (D1).
- R2: aviso (RN-PNL-09): título de 3 a 120 caracteres, texto de 5 a 500, `audience` com um ou mais de `COORDINATOR`, `ADMINISTRATOR`, `TEACHER` (qualquer outro valor, inclusive `STUDENT` e `GUARDIAN`, é 400 no campo), `important` (verdadeiro ou falso), `startsOn` e `endsOn` (datas; `endsOn` igual ou depois de `startsOn`; ao criar, `startsOn` não é anterior a hoje no fuso de Brasília) (D2).
- R3: a situação do aviso é calculada, não gravada à mão: `SCHEDULED` (começa depois de hoje), `LIVE` (de `startsOn` a `endsOn` inclusive) e `ENDED` (passou de `endsOn` ou foi encerrado pelo Dono) (D3). `GET /platform/notices` devolve todos, os mais novos primeiro, com situação, perfis, período, importante e se o e-mail já saiu.
- R4: editar (`PUT /platform/notices/{id}`) vale enquanto o aviso não terminou (`ENDED` é 409); encerrar (`POST /platform/notices/{id}/end`, 204) marca o aviso como encerrado na hora e a faixa some; encerrar de novo, 409; id que não existe, 404.
- R5: a gestão lê os avisos no ar em `GET /api/v1/notices/active`: só Coordenador, Administrador e Professor com vínculo ativo (Aluno e Responsável, 403; sem sessão, 401); devolve só os `LIVE` cujo `audience` tem o perfil de quem chama, no máximo 3, os importantes primeiro e depois os mais novos; só `id`, `title`, `text`, `important`; o resultado não depende da organização, e a rota não aceita filtro de outra (D4).
- R6: aviso importante: quando fica no ar (hoje é `startsOn` ou depois), cada organização ativa recebe, uma vez, uma notificação `PLATFORM_NOTICE` para os Coordenadores, com e-mail na hora (título e texto no corpo); repetir a tarefa ou editar o aviso não reenvia a quem já recebeu; aviso não importante não envia e-mail; aviso encerrado antes de começar não envia (D5). Falha numa organização não impede as outras.
- R7: nota de versão: `publishedOn` (data, não no futuro, fuso de Brasília), `area` (um dos grupos do menu da gestão: `home`, `operation`, `people`, `finance`, `reports`, `settings`), título de 3 a 120 e texto de 5 a 1000 caracteres, sem número de versão (decisão do dono de 09/12/2026, R9 da #175). `POST`, `PUT /{id}` e `DELETE /{id}` em `/platform/release-notes` (só o Dono); `GET` devolve da mais recente para a mais antiga (data, depois a criação); id inexistente, 404; campo inválido, 400 no campo.
- R8: a gestão lê as notas em `GET /api/v1/release-notes`: Coordenador, Administrador e Professor com vínculo ativo; Aluno e Responsável, 403; sem sessão, 401; só as notas já publicadas (`publishedOn` de hoje para trás); mesmas colunas do painel menos quem criou (D6).
- R9: toda ação do painel que altera dado grava na auditoria (sem organização, ator `PLATFORM_OWNER` e a conta): `platform_notice.created`, `.updated`, `.ended`, `release_note.created`, `.updated`, `.deleted`, com título, período, perfis e área; o texto do e-mail nunca vira dado de pessoa, e nenhum dado de organização entra no registro.
- R10: a faixa da gestão (RN-PNL-09): aparece no topo de toda tela da gestão para o perfil escolhido, com título e texto, no tom `info` (importante: `warn`); não tem botão de fechar; some sozinha no fim do período; carregando, com erro ou sem aviso não mostra nada (é ajuda, não barreira), como `SubscriptionBanner` (D7).
- R11: a tela `/plataforma/avisos` é uma linha de `frontend/src/routes.ts`, abre dentro da moldura da plataforma, tem o item "Avisos e Novidades" no menu só para o Dono, a aba ativa em `?aba=avisos|notas` (padrão `avisos`) e as janelas "Novo aviso", "Editar aviso", "Nova nota" e "Editar nota"; cada janela mostra o erro do servidor sem fechar, e ao concluir fecha, recarrega a lista e avisa por toast; "Encerrar aviso" e "Apagar nota" pedem confirmação.
- R12: a tela tem os quatro estados (carregando, vazio, erro, sem permissão), funciona a partir de 360 px, passa no axe nos dois temas e usa só textos de `pt-BR.json`; o texto de ajuda "Alunos não recebem avisos da plataforma." fica visível na janela do aviso, e nenhuma função de item não feito aparece (RNF-57).

## 3. Critérios de aceite

- CA1 (R1): dado cada rota nova de `/platform/notices` e `/platform/release-notes`, quando chamada por Suporte, Coordenador, Administrador, Professor, Aluno, Responsável e equipe desativada, então 403; sem sessão, 401; sem duas etapas, 403 `TWO_FACTOR_SETUP_REQUIRED`; Dono, aceita; escrita sem CSRF, 403; id que não é UUID, 400.
- CA2 (R2): dado o Dono, quando cria um aviso válido para `COORDINATOR` e `ADMINISTRATOR`, de hoje a daqui a 3 dias, então 201 com o `id`, situação `LIVE`; com `audience` vazia, com `STUDENT`, com `GUARDIAN` ou com valor desconhecido, 400 no campo `audience`; título de 2 ou 121 caracteres, texto de 4 ou 501, `endsOn` antes de `startsOn`, `startsOn` de ontem, 400 no campo; `important` ausente, 400.
- CA3 (R3): dado avisos que começam amanhã, hoje, terminaram ontem e foi encerrado pelo Dono, quando lista, então as situações são `SCHEDULED`, `LIVE`, `ENDED` e `ENDED`, com o relógio fixo em um dia de Brasília e o dia virando às 00:00 de Brasília, não de UTC.
- CA4 (R4): dado um aviso `LIVE`, quando edita título e período, então vale e há `platform_notice.updated`; quando encerra, então 204, a situação é `ENDED` e `GET /notices/active` não o traz mais; encerrar ou editar de novo, 409; id inexistente, 404.
- CA5 (R5): dado três avisos no ar (um só para Professor, um para Coordenador, um importante para todos os três perfis), quando Coordenador, Professor e Administrador consultam, então cada um vê só os de seu perfil, o importante primeiro; com quatro avisos para o mesmo perfil, só 3; aviso agendado ou encerrado não vem; Aluno e Responsável, 403; sem sessão, 401; a resposta traz só `id`, `title`, `text`, `important`.
- CA6 (R5): dado duas organizações A e B, quando o Coordenador de A e o de B consultam, então os dois recebem o mesmo conjunto (aviso é da plataforma) e nada de A ou B aparece na resposta (isolamento entre organizações e entre perfis).
- CA7 (R6): dado um aviso importante no ar e três organizações ativas (uma cancelada), quando a tarefa roda, então os Coordenadores das duas ativas recebem a notificação `PLATFORM_NOTICE` e um e-mail cada (caixa de e-mail falsa), com o título como assunto e o texto no corpo; rodar de novo não duplica; aviso não importante, agendado, encerrado ou apagado não envia; falha de envio numa organização não impede a outra (log sem dado pessoal).
- CA8 (R6): dado um aviso importante agendado para amanhã, quando a data chega e a tarefa roda, então o e-mail sai uma vez; editar o texto depois não reenvia; mudar um aviso já no ar de não importante para importante envia na próxima execução, uma vez.
- CA9 (R7): dado o Dono, quando cria a nota de hoje com `area` `finance`, então 201 e ela aparece no topo de `GET /platform/release-notes`; `area` desconhecida, `publishedOn` de amanhã, título de 2 caracteres ou texto de 1001, 400 no campo; edita (`PUT`) e apaga (`DELETE`, 204); id inexistente, 404; as três ações gravam `release_note.created`, `.updated`, `.deleted` com ator `PLATFORM_OWNER`.
- CA10 (R8): dado notas de ontem, de hoje e de amanhã (criada pelo Dono antes da data), quando o Coordenador, o Administrador e o Professor leem `GET /release-notes`, então vêm as de hoje para trás, da mais recente para a mais antiga, sem quem criou; Aluno e Responsável, 403; sem sessão, 401.
- CA11 (R9): dado cada ação de escrita do painel, quando concluída, então existe um registro de auditoria sem organização, com o ator e a conta do Dono e a ação certa; o registro não traz e-mail de ninguém.
- CA12 (R10): dado a gestão aberta por Coordenador com um aviso no ar para o perfil dele, quando qualquer tela da gestão abre, então a faixa mostra o título e o texto, no tom `warn` se importante, `info` se não; para um perfil fora do aviso, ou sem aviso, ou com erro na leitura, ou carregando, nada aparece e a tela segue normal; a faixa não tem botão de fechar; com a assinatura em atraso, as duas faixas aparecem sem sobrepor.
- CA13 (R11): dado o Dono na moldura da plataforma, quando abre `/plataforma/avisos`, então vê o item "Avisos e Novidades" ativo no menu, a trilha certa, a aba Avisos com a tabela (título, para quem, período, e-mail ao Coordenador, situação) e a aba Notas de versão com a tabela (data, área, título); a aba ativa vai para `?aba=`; abrir o endereço com `?aba=notas` abre a aba certa; o Suporte, que não vê o item no menu, abrindo o endereço vê "sem permissão".
- CA14 (R11): dado a janela "Novo aviso", quando preenche com dados válidos e publica, então chama `POST /platform/notices` com o corpo certo, fecha, mostra o toast e a linha nova aparece; com o servidor respondendo 400, mostra o erro no campo e não fecha; sem título, o botão não envia e o campo mostra o erro; "Alunos não recebem avisos da plataforma." está visível; "Encerrar aviso" confirma antes de chamar; a navegação por teclado entra e sai das janelas.
- CA15 (R11): dado a aba Notas, quando cria, edita e apaga uma nota, então cada ação chama a rota certa, a lista reflete a mudança sem recarregar a página e "Apagar" pede confirmação.
- CA16 (R12): dado a tela, quando carrega, falha (500), a pessoa não tem permissão (403) ou a lista está vazia, então mostra os quatro estados, com tentar de novo no erro e a mensagem de vazio por aba; a 360 px, nos dois temas, passa no axe e não tem rolagem horizontal.

## 4. Plano técnico

- Dados: migração `V103__platform_notices.sql` (a `dev` está em V102; conferir com `bash infra/scripts/numeracao.sh` e renumerar se outro item tomou o V103). (a) `platform_notice (id uuid pk default gen_random_uuid(), title varchar(120), body varchar(500), audience text[] not null, important boolean not null, starts_on date not null, ends_on date not null, ended_at timestamptz, email_sent_at timestamptz, created_by uuid not null, created_at timestamptz not null default now(), updated_at timestamptz not null default now())` com `check (ends_on >= starts_on)` e `check (audience <> '{}' and audience <@ array['COORDINATOR','ADMINISTRATOR','TEACHER'])`; (b) `release_note (id uuid pk, published_on date not null, area text not null check (area in ('home','operation','people','finance','reports','settings')), title varchar(120), body varchar(1000), created_by uuid not null, created_at, updated_at)`, índice em `(published_on desc, created_at desc)`; as duas sem RLS (tabelas da plataforma, como `platform_staff`), o papel operacional lê e escreve (sem `delete` em `platform_notice`: só `ended_at`); (c) `notification_type_check` refeito com `PLATFORM_NOTICE` (lista de V93 mais o tipo; a construção confere se alguma migração posterior à V93 mexeu na lista). Reversão no cabeçalho. Seed: nenhum.
- API (`docs/openapi.yaml`, junto de `/platform/organizations`): `GET`/`POST /platform/notices`, `PUT /platform/notices/{id}`, `POST /platform/notices/{id}/end` → 204; `GET`/`POST /platform/release-notes`, `PUT`/`DELETE /platform/release-notes/{id}`; gestão: `GET /notices/active` e `GET /release-notes`. Erros: 400 `VALIDATION_ERROR` com o campo, 401, 403 `FORBIDDEN` e `TWO_FACTOR_SETUP_REQUIRED`, 404, 409. Cada descrição diz quem pode e o que grava na auditoria.
- Servidor (arquivos):
  - `platform/PlatformNotices.java` (a criar): serviço dos avisos; `Clock` injetado e fuso de Brasília (`Subscriptions.ZONE`, `static final` do pacote `subscription`: a construção usa um `ZoneId` próprio de Brasília se não for acessível); `list`, `create`, `update`, `end`, `active(role)`, validação por campo (`ApiValidationException`), situação calculada em Java a partir de `starts_on`, `ends_on`, `ended_at` e do dia de hoje; auditoria pelo `AuditService` com `PlatformStaff.actor`.
  - `platform/PlatformNoticeMail.java` (a criar) e `platform/PlatformNoticeMailJob.java` (a criar): `PlatformNoticeMail.sendDue()` acha os avisos importantes `LIVE` com `email_sent_at` nulo, publica `Notifications.publish(org, null, PLATFORM_NOTICE, "platform_notice", noticeId, params)` para cada organização ativa (`active_organization_ids()`, como `AnnouncementSendJob`) e marca `email_sent_at`; o job é `@Scheduled(fixedDelayString = "PT15M")` com `@SchedulerLock` (padrão de `AnnouncementSendJob`), desligado no perfil de teste; `PlatformNotices.create` e `update` chamam `sendDue()` depois do commit, para o aviso de hoje sair na hora.
  - `platform/PlatformReleaseNotes.java` (a criar): lista, `create`, `update`, `delete`, `published(today)` para a gestão, validação, auditoria.
  - `platform/PlatformNoticesController.java` e `platform/PlatformReleaseNotesController.java` (a criar): rotas do painel; `PlatformStaff.requireOwner` em todas.
  - `platform/PublicNoticesController.java` (a criar): `GET /api/v1/notices/active` e `GET /api/v1/release-notes`; confere o perfil do vínculo ativo (`AccountPrincipal.role()`) e recusa `STUDENT`/`GUARDIAN` com 403; fora do prefixo `/api/v1/platform/` (que é só da equipe).
  - `notification/NotificationType.java`: `PLATFORM_NOTICE(Audience.COORDINATORS, true)`; `resources/messages.properties`: `notification.PLATFORM_NOTICE.subject={0}` e `.body={1}`; cada vez que `Notifications.publish` roda para o tipo, `params.emailArgs` leva `[título, texto]`.
  - `config/SecurityConfig.java` e `isolation/OrganizationScopeFilter.java`: conferir que `/api/v1/notices/**` e `/api/v1/release-notes` ficam autenticados e as tabelas sem RLS são lidas sem escopo; sem mudança esperada.
- Interface:
  - `frontend/src/routes.ts`: `{ id: "platformNotices", path: "/plataforma/avisos", area: "platform", trail: "platform.notices.trail" }`; `frontend/src/features/platform/PlatformShell.tsx`: item "Avisos e Novidades" no menu, só para o Dono (`platform.role === "OWNER"`).
  - `frontend/src/features/platform/PlatformNoticesPage.tsx` (a criar): título, abas (`?aba=` pelo roteador), tabelas e botão "Novo aviso" e "Nova nota"; `PlatformNoticeDialog.tsx` e `PlatformReleaseNoteDialog.tsx` (a criar): janelas com `Modal`, `Field`, `Input`, `Textarea`, `Checkbox`, `Select`, `Switch` dos componentes base; `usePlatformNotices.ts` e `usePlatformReleaseNotes.ts` (a criar): leitura e mutações, tradução do erro por campo; `PlatformNoticesPage.test.tsx` e os dois diálogos testados.
  - `frontend/src/features/platform/PlatformNoticeBanner.tsx` (a criar) e `useActiveNotices.ts` (a criar): a faixa, com o `Banner` base, uma por aviso, sem fechar; `frontend/src/features/permissions/ManagementShell.tsx` (alterar): `notice={<><SubscriptionBanner /><PlatformNoticeBanner /></>}` no slot que já existe, sem mudar mais nada da moldura (D7).
  - Notificação no sino: `features/notifications/useNotifications.ts` (tipo `PLATFORM_NOTICE`), `notificationActions.ts` (ícone, tom e destino: o Início), `pt-BR.json` em `notifications.types.PLATFORM_NOTICE`, e as listas de tipos de `routes.test.ts` e `test/routePattern.test.ts`.
  - `frontend/src/mocks/platform.ts` e `handlers.ts` (alterar): as rotas com 403 a quem não é Dono, estado em memória (a lista reflete a ação), `GET /notices/active` com lista vazia por padrão (os casos visuais da gestão não mudam) e um cenário com um aviso para a faixa, `GET /release-notes`; `frontend/src/i18n/pt-BR.json`: `platform.notices.*` e `layout.platformNotice.*`. Nenhum texto no código; nenhuma classe de cor ou espaçamento solta (`baseComponentClasses.test.ts`).
  - Visual: casos novos `plataforma-avisos` (aba Avisos), `plataforma-avisos-notas`, `plataforma-avisos-novo` (janela aberta) e `gestao-faixa-aviso` (Início do Coordenador com um aviso importante), claro e escuro, 1440 e 390, em `frontend/visual/casos.ts`; o item novo do menu da plataforma muda os casos `plataforma-inicio`, `plataforma-organizacoes` e `plataforma-organizacao*` (exceção 2 do escopo das telas): conferir a diferença e regerar só desses, listando no PR.
- Segurança: perfil no servidor em toda rota (R1, R5, R8); `audience` e `area` por lista fechada (também no banco); `id` como UUID tipado; título e texto são texto puro: o front os mostra como texto (React escapa), nunca como HTML, e o e-mail usa o corpo como texto sem marcação (`sendText`); a notificação e a faixa não levam dado de pessoa nem de organização; o aviso é da plataforma e igual para todas as organizações, então não há dado de uma organização para outra; auditoria sem organização só com ator da plataforma.
- Reuso: `PlatformStaff` (`requireOwner`, `actor`), `PlatformBase`/`PlatformIsolationIT` e `PlatformActionsIsolationIT` (modelo do IT de isolamento), `Notifications.publish` e `NotificationType`, `AnnouncementSendJob` (padrão do job), `ApiValidationException`, `AuditService`, `PlatformShell`, `Banner`, `SubscriptionBanner` (modelo da faixa), `Modal`, `Field`, `ConfirmDialog`, `useToast`, `useQueryParams`, `ApiError`, `Tabs` dos componentes base.
- Riscos: (a) `ManagementShell` é a moldura de toda a gestão: a mudança é só um filho no slot `notice`, e como o MSW devolve lista vazia por padrão os casos visuais e os testes das outras telas não mudam; se a verificação achar diferença, é defeito do item (não se regera referência); (b) o item não leva `módulo: base` porque não muda a estrutura nem o visual da moldura sem aviso ativo (D7); se outro item `sozinho` ou `base` estiver `em andamento` na hora da construção, esperar; (c) V103 pode ser tomado por outro item: renumerar; (d) o tipo novo em `NotificationType` toca a lista de tipos do front e o `notification_type_check`: rodar os testes de notificação existentes (`NotificationIT` e afins, nomes conferidos na construção); (e) o e-mail para todas as organizações ativas é um laço grande: uma transação por organização, falha isolada, `refId` do aviso deduplica; (f) `OrganizationScopeFilter` pode exigir organização nas rotas novas da gestão: o IT prova que o Coordenador, o Administrador e o Professor leem; (g) `NoVendorNamesTest`: nada de nome de fornecedor no código novo; (h) o item é grande (mais de dez arquivos de código): vai em quatro etapas, um commit por etapa.
- Telas que este item pode mudar: `Plataforma › Avisos e Novidades` (nova, as duas abas e as quatro janelas); o menu lateral da plataforma (item novo para o Dono), com efeito visual em `Plataforma › Início`, `Plataforma › Organizações` e `Plataforma › Organizações › Detalhe`; a faixa no topo de toda a gestão, só quando há aviso ativo (nenhuma referência atual muda); a lista de notificações do sino (tipo novo, sem referência visual atual).

## 5. Tarefas

Etapa 1: dados e avisos (back-end).

- [x] T1: migração `V103` (as duas tabelas, o `check` do tipo de notificação) e `PlatformNotices` (listar, criar, editar, encerrar, validar, situação calculada, auditoria) com `PlatformNoticesController` — cobre CA2, CA3, CA4, CA11 (parte dos avisos) — prova: `bash infra/scripts/numeracao.sh`; `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=PlatformNoticesIT -Djacoco.skip=true`
- [x] T2: `PublicNoticesController` (`GET /notices/active`) — cobre CA5, CA6 — prova: mesma forma de comando, `-Dit.test=PlatformNoticesActiveIT`

Etapa 2: e-mail, notas e contrato (back-end).

- [x] T3: `PLATFORM_NOTICE` em `NotificationType`, `messages.properties`, `PlatformNoticeMail` e `PlatformNoticeMailJob`, e a chamada na criação e na edição — cobre CA7, CA8 — prova: `-Dit.test=PlatformNoticeMailIT` e os ITs de notificação existentes (nomes conferidos na construção)
- [x] T4: `PlatformReleaseNotes`, `PlatformReleaseNotesController` e `GET /release-notes` da gestão — cobre CA9, CA10, CA11 (notas) — prova: `-Dit.test=PlatformReleaseNotesIT`
- [x] T5: OpenAPI das rotas novas; isolamento entre perfis de todas as rotas novas — cobre CA1 — prova: `-Dit.test=PlatformNoticesIsolationIT`; `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest,NoVendorNamesTest'`

Etapa 3: telas (front-end).

- [x] T6: MSW (`platform.ts`, `handlers.ts`), `pt-BR.json`, `routes.ts`, tipo de notificação novo (`useNotifications.ts`, `notificationActions.ts`, listas de `routes.test.ts` e `routePattern.test.ts`) — não cobre critério: base das telas — prova: `cd frontend && npx vitest run src/mocks src/i18n src/routes.test.ts src/test/routePattern.test.ts`
- [x] T7: `PlatformNoticesPage`, os dois diálogos, os hooks e o item de menu do Dono em `PlatformShell` — cobre CA13, CA14, CA15, CA16 — prova: `cd frontend && npx vitest run src/features/platform src/components/layout src/test/baseComponentClasses.test.ts`
- [x] T8: `PlatformNoticeBanner`, `useActiveNotices` e o slot em `ManagementShell` — cobre CA12 — prova: `cd frontend && npx vitest run src/features/platform/PlatformNoticeBanner.test.tsx src/features/permissions src/features/subscription`

Etapa 4: visual e ponta a ponta.

- [x] T9: casos visuais novos (`plataforma-avisos`, `plataforma-avisos-notas`, `plataforma-avisos-novo`, `gestao-faixa-aviso`), regerar só as referências novas e as de `plataforma-*` que mudaram pelo menu (com a imagem de diferença conferida), e2e em `frontend/e2e/plataforma.spec.ts` (Dono cria aviso e nota; a faixa aparece na gestão) — cobre CA13 a CA16 e o padrão de rotas e telas — prova: `cd frontend && npm run e2e -- plataforma.spec.ts` e `npm run test:visual:docker -- --update-snapshots -g "plataforma-avisos|gestao-faixa-aviso|plataforma-inicio|plataforma-organizac" --workers=2`
- `npm run lint && npm run typecheck` em `frontend/` fecham a construção do front-end; a regressão, o visual completo, `mvnw verify` e a cobertura ficam para a verificação e o CI.

## 6. Decisões

- D1 (decidido pelo agente; muda o comportamento): avisos e notas são só do Dono. A tabela de papéis da especificação 17 dá ao Suporte "ver organizações, indicadores e chamados", e não fala de avisos; o menu e as rotas do Suporte não mostram a tela. Alternativa descartada: Suporte lê e só o Dono escreve (a tela inteira seria só leitura para ele, sem uso).
- D2 (decidido pelo agente; muda o comportamento): perfis possíveis do aviso: Coordenador, Administrador e Professor (os que usam a gestão); Aluno e Responsável nunca (RN-PNL-09 e a frase do canvas). `startsOn` e `endsOn` obrigatórios e inclusivos, como no canvas ("Mostrar de" e "Até"). Ao criar, `startsOn` no passado é recusado, para não "publicar" um aviso que já teria acabado de ficar ativo sem e-mail. Alternativa descartada: período opcional (aviso sem fim).
- D3 (decidido pelo agente): a situação (Agendado, No ar, Encerrado) é calculada do dia de hoje em Brasília e de `ended_at`, não gravada, como a situação da assinatura; "encerrar" grava `ended_at`. Alternativa descartada: apagar o aviso (perderia o histórico da tela e da auditoria).
- D4 (decidido pelo agente): a faixa mostra no máximo 3 avisos de uma vez (importantes primeiro) para não empurrar a tela; a rota de leitura da gestão fica fora de `/api/v1/platform/` (que é só da equipe) e usa o perfil do vínculo ativo. Alternativa descartada: um aviso só por vez (perde o segundo, que pode ser o crítico).
- D5 (decidido pelo agente): o e-mail do aviso importante usa a notificação urgente já existente (`Notifications.publish`, tipo novo `PLATFORM_NOTICE`, para os Coordenadores de cada organização ativa) e sai quando o aviso entra no ar, por uma tarefa de 15 minutos, mais uma tentativa na criação e na edição; o `refId` do aviso impede repetir. Efeito colateral aceito: o aviso importante também aparece no sino do Coordenador. Alternativa descartada: um envio direto por `EmailService` (duplicaria a regra de quem é Coordenador ativo e de repetição).
- D6 (decidido pelo agente; muda o comportamento): as notas de versão ficam na plataforma e saem pela rota `GET /release-notes`, aberta aos perfis da gestão; o conteúdo do arquivo versionado de #175 passa a vir desta rota quando a #175 for feita (o comentário de 28/11/2026 na issue). Esta issue não cria a tela Novidades, o ponto de "não visto" nem a aba Em breve, que ficam na #175 (RNF-57). A área é um dos seis grupos do menu da gestão (decisão do dono de 28/11/2026: "área do sistema", e a lista dos grupos do menu).
- D7 (decidido pelo agente): a faixa entra no slot `notice` que a moldura da gestão já tem, ao lado da faixa da assinatura, sem outra mudança na moldura; por isso não se acrescenta `módulo: base` à issue. Se o dono ou a verificação entender que é mudança de moldura, a regra de `sozinho` vale na hora de construir. Alternativa descartada: rota-pai nova ou mudança em `AppLayout`.
- D8 (decidido pelo agente): módulos além de `módulo: painel`: nenhum (a faixa é do painel, mesmo vista na gestão). Notas de versão do produto ("Notas de versão atualizadas quando a mudança é visível") : o aviso para as academias não existe ainda em lugar nenhum; a primeira nota é criada pelo Dono pelo painel depois da publicação. O "Recurso novo nasce desligado" não se aplica: não há recurso novo por organização.
- Suposição: o papel operacional do banco consegue gravar nas duas tabelas novas (`grant` padrão do schema) e a `OrganizationScopeFilter` deixa a rota da gestão passar com vínculo ativo; se o `grant` precisar de ajuste ou o filtro exigir organização, a T1 e a T2 resolvem na própria migração e no teste. Se a lista de tipos do `notification_type_check` tiver mudado depois da V93, a T1 parte da última.

## Construção

- T1 — arquivos: `V103__platform_notices.sql`, `PlatformNotices.java`, `PlatformNoticesController.java` — prova: `numeracao.sh` → OK; `PlatformNoticesIT` → 4/4
- T2 — arquivos: `PublicNoticesController.java` — prova: `PlatformNoticesActiveIT` → 3/3
- T3 — arquivos: `NotificationType.java`, `messages.properties`, `PlatformNoticeMail.java`, `PlatformNoticeMailJob.java` — prova: `PlatformNoticeMailIT` → 2/2; `NotificationsIT` → 11/11
- T4 — arquivos: `PlatformReleaseNotes.java`, `PlatformReleaseNotesController.java` (e `GET /release-notes` em `PublicNoticesController`) — prova: `PlatformReleaseNotesIT` → 2/2
- T5 — arquivos: `docs/openapi.yaml`, `PlatformNoticesIsolationIT` — prova: `PlatformNoticesIsolationIT` → 2/2; `OpenApiContractTest` 4, `ContractRoutesTest` 3, `NoVendorNamesTest` 1 → verdes
- T6 — arquivos: `mocks/platformNotices.ts`, `mocks/handlers.ts`, `i18n/pt-BR.json`, `routes.ts`, `useNotifications.ts`, `notificationActions.ts`, `routes.test.ts`, `routePattern.test.ts` — prova: `npx vitest run src/mocks src/i18n src/routes.test.ts src/test/routePattern.test.ts` → verde
- T7 — arquivos: `PlatformNoticesPage.tsx`, `PlatformNoticeDialog.tsx`, `PlatformReleaseNoteDialog.tsx`, `usePlatformNotices.ts`, `usePlatformReleaseNotes.ts`, `platformWrite.ts`, `PlatformShell.tsx`, `App.tsx`, `PlatformNoticesPage.test.tsx`, `PlatformHomePage.test.tsx` (menu com o item do Dono) — prova: `npx vitest run src/features/platform ... src/test` → verde (7 testes novos da tela)
- T8 — arquivos: `PlatformNoticeBanner.tsx`, `useActiveNotices.ts`, `ManagementShell.tsx`, `PlatformNoticeBanner.test.tsx` — prova: `npx vitest run src/features/platform src/features/permissions src/features/subscription ...` → 105 arquivos, 808 testes verdes
- T9 — arquivos: `visual/casos.ts`, `visual/telas.visual.ts` (opção `faixaAviso`), `e2e/plataforma.spec.ts` — prova: `npm run e2e -- plataforma.spec.ts` → 1 passou; `npm run test:visual:docker -- --update-snapshots` dos casos novos → 16 passaram

Testes do item: 5 ITs novos (13 testes) + `PlatformNoticesBase`; `PlatformNoticesPage.test.tsx` (7), `PlatformNoticeBanner.test.tsx` (4), e2e `plataforma.spec.ts`. Fechamento: `npm run lint` e `npm run typecheck` verdes.

Referências visuais: novas `plataforma-avisos`, `plataforma-avisos-notas`, `plataforma-avisos-novo`, `gestao-faixa-aviso` (1440/390, claro/escuro). Regeradas por causa do item novo no menu, só em 1440 (o menu do celular é gaveta fechada): `plataforma-inicio`, `plataforma-organizacoes`, `plataforma-organizacao`, `plataforma-organizacao-acoes`; a diferença esperada é uma linha a mais no menu (exceção 2 do escopo das telas, listada na seção 4). Nenhuma referência da gestão mudou (sem aviso ativo, a faixa não aparece).

Desvios:
- Sem commit por etapa: a skill proíbe commit na construção; o commit único é da entrega.
- CA7 (falha de e-mail de uma organização não impede as demais) não tem teste próprio: `Notifications.publish` já engole a exceção por organização; coberto pelo desenho.
- `PUT /platform/notices/{id}` devolve 204 (contrato e MSW iguais).
- Os ITs usam `PlatformNoticesBase` sobre `PlatformActionsBase`.
- O mock de avisos mora em `mocks/platformNotices.ts` (não em `platform.ts`, que já é longo); o MSW usa o `todayIso()` da tela, fixo nos casos visuais.
- A rota `platformNotices` ficou sem `trail` (a tela de primeiro nível mostra o título; o teste de rotas não exige).

Não é do item: nada novo.

## Verificação

### Rodada 1 — CORRIGIR_CODIGO — 2026-12-17, estado af75e7d7fd2058c06fc9355123a3be898eb60598

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `PlatformNoticesIsolationIT` 2/2 (perfis, sem sessão, CSRF); contrato OpenAPI e ContractRoutesTest verdes (`mvnw test`: 220 verdes) |
| CA2 | PASSOU | `PlatformNoticesIT` 4/4 |
| CA3 | PASSOU | `PlatformNoticesIT` (situações com relógio fixo) |
| CA4 | PASSOU | `PlatformNoticesIT` |
| CA5, CA6 | PASSOU | `PlatformNoticesActiveIT` 3/3 |
| CA7, CA8 | PASSOU | `PlatformNoticeMailIT` 2/2; `NotificationsIT` 11/11 (a falha de uma organização não tem teste próprio, desvio já registrado) |
| CA9, CA10, CA11 | PASSOU | `PlatformReleaseNotesIT` 2/2 e ITs de avisos |
| CA12 | PASSOU | `PlatformNoticeBanner.test.tsx` na suíte; visual `gestao-faixa-aviso` 4/4 |
| CA13 a CA15 | PASSOU | `PlatformNoticesPage.test.tsx` na suíte; e2e `plataforma.spec.ts` 1/1 |
| CA16 | NÃO PASSOU | os quatro estados e o axe passam nos testes da tela, mas a suíte rápida do front reprova (achados 1 e 2); a situação `LIVE` fica sem tom no selo |

Comandos:
- `npm run lint && npm run typecheck && npm run build` (frontend): verdes.
- `npm test` (frontend): 3 arquivos, 5 testes falharam (365 arquivos passaram, 4308 testes): `status-tone.test.ts` (1), `ConfirmEmailLinkPage.test.tsx` (3, repetido 3 vezes isolado, sempre falha: falha real), `DeleteAccountCard.test.tsx` (1 na suíte; isolado junto de outro arquivo, 3 execuções, passou: instável sob carga).
- `./backend/mvnw test`: 220 testes verdes. ITs do item + `NotificationsIT` (`-Dit.test=...`): 24 verdes.
- `npm run e2e -- plataforma.spec.ts`: 1 passou.
- `npm run test:visual:docker -- -g "plataforma-avisos|gestao-faixa-aviso|plataforma-inicio|plataforma-organizac" --workers=2` (sem `--update-snapshots`): 32 passaram. Visual do CI: no PR. Suíte inteira de back-end (`verify` com JaCoCo), `e2e` inteiro e `test:cov`: só no CI.
Instáveis: `DeleteAccountCard.test.tsx > sem permissão: 403` falhou 1 vez na suíte completa e passou nas 3 execuções isoladas; fora do diff do item, para a `maestro` anotar na issue de instabilidade.

Achados:
- obrigatório, código, `frontend/src/i18n/pt-BR.json` (bloco `signup.emailStep`) — esperado: a chave `invalidTitle` existente continua; observado: o diff da construção renomeou `"invalidTitle": "Este Link Não Vale Mais"` para `"headline"`, e `ConfirmEmailLinkPage.tsx:48` ainda usa `signup.emailStep.invalidTitle`; evidência: `ConfirmEmailLinkPage.test.tsx` falha 3 em 3 ("Chave de tradução ausente: signup.emailStep.invalidTitle"); corrigir: restaurar `invalidTitle` nesse bloco (se `headline` for chave do item, ela vai em `platform.notices`, não no cadastro) e rodar o teste.
- obrigatório, código, `frontend/src/components/ui/status-tone.ts` — esperado: toda situação do pt-BR.json tem tom (`status-tone.test.ts`); observado: `platform.notices.status.LIVE` não tem tom (`SCHEDULED` e `ENDED` têm), então o selo "No ar" sai neutro e o teste reprova; evidência: `expected ['LIVE'] to deeply equal []` em `status-tone.test.ts:26`; corrigir: dar tom a `LIVE` (ok) em `status-tone.ts`, sem mudar as referências visuais além do selo da tela do item, e regerar só `plataforma-avisos*` se a cor do selo mudar.
- sugestão, código, `PlatformNoticeMail`/`PlatformNotices` — CA7 (falha numa organização não impede a outra) sem teste próprio; desvio já registrado na construção.

### Correção da rodada 1
- achado 1: `signup.emailStep.invalidTitle` restaurado em `frontend/src/i18n/pt-BR.json` (a troca por `headline` foi um erro de edição) — prova: `npx vitest run src/features/signup/ConfirmEmailLinkPage.test.tsx` → verde
- achado 2: `LIVE` com tom `ok` em `frontend/src/components/ui/status-tone.ts` — prova: `npx vitest run src/components/ui/status-tone.test.ts src/features/platform` → 8 arquivos, 49 testes verdes
- Referências visuais: regeradas só `plataforma-avisos*` (selo "No ar" agora em tom ok) com `npm run test:visual:docker -- --update-snapshots -g "plataforma-avisos" --workers=2` → 12 passaram
- Fechamento: `npm run lint` e `npm run typecheck` verdes. Causa da rodada: produto.

### Rodada 2 — OK — 2026-12-17, estado b9a0e6d42a536dd6fc4f4a986272cbb58f6e3737

| Critério | Status | Evidência |
|---|---|---|
| CA1 a CA15 | PASSOU | mantido da rodada 1 (o diff desde então não toca back-end nem telas além do selo); `mvnw test` 220 verdes; e2e `plataforma.spec.ts` 1/1 |
| CA16 | PASSOU | `status-tone.test.ts` verde (`LIVE` com tom `ok`); `npm test` completo verde; visual `plataforma-avisos*` conferido |

Comandos:
- Achado 1 (`signup.emailStep.invalidTitle`) e achado 2 (`LIVE` em `status-tone.ts`) conferidos no diff desde a rodada 1: só essas duas linhas de código mudaram, mais as referências `plataforma-avisos-1440-claro/escuro`.
- `npm run lint && npm run typecheck && npm run build` (frontend): verdes.
- `npm test` (frontend): 368 arquivos, 4313 testes, todos verdes (inclui `ConfirmEmailLinkPage.test.tsx`, `status-tone.test.ts` e `DeleteAccountCard.test.tsx`).
- `./backend/mvnw test`: 220 testes, 0 falhas.
- `npm run e2e -- plataforma.spec.ts`: 1 passou.
- `npm run test:visual:docker -- -g "plataforma-avisos|gestao-faixa-aviso|plataforma-inicio|plataforma-organizac" --workers=2` (sem `--update-snapshots`): 32 passaram. Visual do CI: no PR. `mvnw verify` completo, `e2e` inteiro e `test:cov`: só no CI.
Instáveis: nenhum nesta rodada.
Achados:
- sugestão, código, `PlatformNoticeMail`/`PlatformNotices` — CA7 (falha numa organização) sem teste próprio; mantida da rodada 1.

## Entrega

Painel da plataforma em `/plataforma/avisos`, com duas abas: **Avisos da plataforma** (criar, editar, encerrar) e **Notas de versão** (criar, editar, apagar). Um aviso vira uma faixa no topo da gestão para Coordenador, Administrador e Professor durante o período dele (inclusivo); o aviso importante também vai por e-mail ao Coordenador de cada organização ativa, uma vez (`Notifications.publish`, tipo `PLATFORM_NOTICE`, tarefa de 15 minutos com `refId` que impede repetir). As notas de versão ficam na plataforma e saem por `GET /release-notes`, aberta aos perfis da gestão.

Verificação: rodada 2 `OK` (estado `b9a0e6d4`); a rodada 1 teve dois achados de código (chave `signup.emailStep.invalidTitle` apagada por engano; tom de `LIVE` em `status-tone.ts`), corrigidos. Na entrega, a base (`origin/dev`) não avançou; o diff desde a rodada OK é só este arquivo.

Decisões: as de "Decisões" acima (D1 a D8). Efeito colateral aceito (D5): o aviso importante também aparece no sino do Coordenador.

Limitações: CA7 (falha de e-mail numa organização não impede as outras) sem teste próprio, coberto pelo desenho de `Notifications.publish`. Visual e suíte completa de back-end, `e2e` inteiro e `test:cov` ficam para o CI do PR. A tela "Novidades" da gestão e o ponto de "não visto" continuam na #175.

Instáveis registrados na verificação: `DeleteAccountCard.test.tsx > sem permissão: 403` (fora do diff; anotar na issue de instabilidade, se houver).
