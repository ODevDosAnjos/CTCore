# 134 — RF-AJU-05 · "Falar com o suporte" (chamado)

Origem: issue #134 (e o comentário do dono de 21/12/2026). Branch: `item/134-falar-com-suporte`.

Tempos: especificar 3 · construir 31 (1 rodada) · verificar 28 (regressão 25; 2 rodadas) · entregar 2

<!-- Fase 2: especificação. Escrita por `especificar`, que grava só as seções 1 a 6. -->

## 1. Objetivo

A equipe da organização (Coordenador, Administrador e Professor) abre um chamado para o suporte da plataforma de dentro do sistema, sem informar dado técnico. O chamado é gravado e enviado por e-mail à plataforma, que responde por e-mail enquanto o Painel (#144) não existe.

Fora do escopo: lista, resposta, situação e prazo do chamado no painel (#144); botão "Ajuda" e Central de ajuda (#172 a #174); anexo; WhatsApp, chat e chamada (RN-SUP-01); chamado de Aluno e Responsável.

## 2. Requisitos

- R1: Coordenador, Administrador e Professor abrem "Falar com o suporte" pelo menu da conta, em qualquer tela da moldura (RF-AJU-05; D1).
- R2: o chamado registra sozinho organização, pessoa, perfil, tela de onde foi aberto e código do erro, quando houver; o usuário escreve só o que quiser, até 2.000 caracteres, e nada é obrigatório (RN-SUP-01, RN-SUP-04; D3).
- R3: o chamado é gravado com isolamento por organização, vai para a auditoria (sem o texto) e é enviado por e-mail ao suporte da plataforma; falha do e-mail não desfaz o chamado (D2).
- R4: Aluno, Responsável, equipe da plataforma (inclusive em modo suporte) e quem não entrou não abrem chamado; a recusa é do servidor e a entrada não aparece (RN-SUP-03, RNF-57).
- R5: cada conta abre no máximo 10 chamados por organização por dia de Brasília (D5).
- R6: o chamado funciona com a assinatura em Somente leitura ou Suspensa (D6).
- R7: a tela de "a tela quebrou" (RNF-61, nível 5) e os estados de erro que hoje têm "Falar com o Suporte" por e-mail abrem o chamado já com a tela e o código do erro (comentário de 21/12/2026; D7).
- R8: antes do login as telas mostram o contato do suporte da plataforma e, depois dele, o Aluno e o Responsável veem o contato da unidade (RN-SUP-03; já existe, o item só prova).

## 3. Critérios de aceite

- CA1 (R1, R2): dado um Coordenador, Administrador ou Professor numa tela qualquer, quando escolhe "Falar com o suporte" no menu da conta, escreve (ou não) e toca em "Abrir chamado", então a janela mostra "Chamado aberto" e o servidor grava organização, conta, perfil, o caminho da tela (sem a consulta) e o texto.
- CA2 (R2): texto com mais de 2.000 caracteres, tela ou código fora do formato são recusados com 400 e nada é gravado; texto vazio é aceito.
- CA3 (R2): a janela diz o prazo da RN-SUP-02 (até 1 dia útil, seg. a sex., 9h às 18h; sistema fora do ar a qualquer hora) e o que vai junto (organização, nome, esta tela e o código, quando há); não pede dado técnico nem cita WhatsApp.
- CA4 (R3): depois de gravar, há um registro `support_ticket.created` na auditoria, sem o texto, e um e-mail ao endereço de suporte com organização, nome, e-mail e perfil da pessoa, tela, código e texto; se o e-mail falhar, a resposta continua 201.
- CA5 (R3, R4): um chamado da organização A não é visível no contexto da organização B nem sem contexto (RLS); a organização gravada é sempre a da sessão.
- CA6 (R4): Aluno e Responsável recebem 403, o suporte em modo suporte recebe `SUPPORT_ACTION_FORBIDDEN`, sem sessão 401; para eles a entrada não aparece no menu nem na tela de erro.
- CA7 (R5): o 11º chamado do dia responde 409 `SUPPORT_TICKET_LIMIT_REACHED`, sem gravar nem enviar, e a janela mostra a mensagem com o e-mail do suporte como saída; no dia seguinte volta a aceitar.
- CA8 (R6): com a assinatura em Somente leitura ou Suspensa, o `POST` do chamado responde 201.
- CA9 (R7): na tela quebrada, a equipe vê "Avisar o suporte", que abre a janela e envia o `traceId` e o caminho; com servidor fora ou sem internet o botão não aparece (fica o e-mail). Nos erros de Cobranças, Recebimentos do dia, Atrasadas, prévia e Comprovantes, "Falar com o Suporte" abre a mesma janela.
- CA10 (R8): a tela de login mostra o e-mail do suporte e Minha conta › Meus dados mostra o contato da unidade ao Aluno.
- CA11 (R1): a janela funciona a partir de 360 px, passa no axe nos dois temas e, em erro de envio, mantém o texto digitado.

## 4. Plano técnico

- Dados: `V150__support_ticket.sql` (próximo livre na hora de construir): tabela `support_ticket` (`id`, `organization_id`, `account_id`, `role`, `screen varchar(200)`, `error_code varchar(64)` nulo, `message varchar(2000)` nulo, `created_at`), RLS como em `V149__support_mode.sql` (`support_grant`), sem `update` nem `delete` para o papel de execução, índice por conta e data; `email_message_template_check` com a lista vigente mais `SUPPORT_TICKET`. Seed `infra/seed/47-chamados.sql` com um chamado fictício. Sem coluna de assunto, situação ou prazo: são da #144.
- API: `POST /api/v1/support-tickets`, corpo `{ screen, errorCode?, message? }`; 201 `{ id, createdAt }`; 400 validação (`screen` `^/[A-Za-z0-9/_-]{0,199}$`, `errorCode` `^[A-Za-z0-9-]{1,64}$`, `message` até 2.000), 401, 403, 409 `SUPPORT_TICKET_LIMIT_REACHED`. Sem `GET` (é da #144).
- Interface: janela `SupportTicketDialog` (`Modal` + `Field`/`Textarea` + `CharCounter`), com os estados enviando, erro (`ActionError plain`, sem perder o texto) e sucesso dentro da própria janela (a tela de erro não tem `ToastProvider`). Entradas: `UserMenu` (gestão e portal do Professor), `SystemScreen` de `crash` e `SupportLink`.
- Segurança: perfil e organização só da sessão; só `COORDINATOR`, `ADMINISTRATOR` e `TEACHER`; `screen` sem consulta (a busca pode ter nome de pessoa); texto fora da auditoria e do log.
- Arquivos a criar: `backend/src/main/java/br/com/ctcore/support/{SupportTickets,SupportTicketController}.java`; a migração; o seed; `backend/src/test/java/br/com/ctcore/support/{SupportTicketIT,SupportTicketIsolationIT}.java`; `frontend/src/features/support/SupportTicketDialog.tsx` (e teste); `frontend/src/mocks/supportTickets.ts` (e `.msw.test.ts`).
- Arquivos a alterar (vistos): `mail/EmailTemplate.java` (`SUPPORT_TICKET`, como `SUGGESTION`); `messages.properties` (`mail.support-ticket.*`, `error.SUPPORT_TICKET_LIMIT_REACHED`); `api/error/ErrorCode.java`; `audit/AuditArea.java` (`support_ticket` em `COMMUNICATION`); `subscription/SubscriptionGuardFilter.java` (`exempt`); `support/SupportModeFilter.java` (`FORBIDDEN_WRITE`); `resources/application.yml` (`ctcore.platform.support-email: ${PLATFORM_SUPPORT_EMAIL:suporte@ctcore.example}`); `backend/README.md` e `README.md` (variável); `docs/openapi.yaml`; `docs/especificacao/15` (RF-AJU-05) e `17` (RN-SUP-01) e `00` (RNF-61); `frontend/src/mocks/handlers.ts`; `components/layout/UserMenu.tsx` (prop, como `switchLink` abre `ChooseLinkDialog`); `features/permissions/ManagementShell.tsx` (desligada com `support`); `features/portal/PortalShell.tsx` (só `TEACHER`); `components/errors/SystemScreen.tsx` (prop `onSupport`) e `SystemGate.tsx` (passa a prop só com sessão de equipe e `crash`); `features/auth/SupportContact.tsx` (`SupportLink` abre a janela; some em modo suporte); `dev/Vitrine.tsx` (amostra com o botão); `i18n/pt-BR.json` (textos, `apiErrors.SUPPORT_TICKET_LIMIT_REACHED`, ação de auditoria `support_ticket_created`); `features/news/novidades.json` (nota); `frontend/visual/casos.ts` (caso `falar-com-suporte`).
- Reuso: padrão de `suggestion/Suggestions.java` (trava da conta, limite do dia, auditoria, e-mail depois de gravar) e de `mocks/suggestions.ts`; `traceId` que o `SystemGate` já obtém de `/client-errors`; `AuthShell` e `PortalUnitContacts` para a R8.
- Riscos: erro que acontece na própria janela dentro da tela quebrada (a janela fica fora da fronteira de erro); `OrganizationScopeCatalogIT` e `historicoAcoes.test.ts` reprovam tabela ou ação sem o registro certo; o item novo no menu muda a referência `moldura-menu-avatar`.

Telas que este item pode mudar: menu da conta (`moldura-menu-avatar`), janela "Falar com o suporte" (`falar-com-suporte`, caso novo), tela quebrada (`vitrine`), Novidades (`novidades`, pela nota). Os estados de erro com "Falar com o Suporte" mudam só o comportamento, não o visual.

## 5. Tarefas

Etapa 1: servidor, contrato e MSW (um commit).

- [x] T1: ajustar `docs/especificacao` (00 RNF-61, 15 RF-AJU-05, 17 RN-SUP-01) com D1, D3 e D7 — não cobre critério: a regra muda antes do código — prova: conferência do diff.
- [x] T2: migração, seed, serviço, rota, e-mail, erro, auditoria, filtros de assinatura e de suporte, variável e OpenAPI — cobre CA1, CA2, CA4 a CA8 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false "-Dit.test=SupportTicketIT,SupportTicketIsolationIT" -Djacoco.skip=true` e `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest'`
- [x] T3: handler MSW com as mesmas regras — cobre CA1, CA2, CA6, CA7 — prova: `npx vitest run src/mocks/supportTickets.msw.test.ts src/mocks/msw.test.ts`

Etapa 2: telas (um commit).

- [x] T4: janela, entrada no menu da conta (gestão e Professor) e textos, com testes da RN-SUP-03 (entrada ausente para Aluno e modo suporte; contato antes e depois do login) — cobre CA1, CA3, CA6, CA7, CA10, CA11 — prova: `npx vitest run src/features/support src/components/layout/UserMenu.test.tsx src/components/layout/AuthShell.test.tsx src/features/portal/PortalContactCard.test.tsx`
- [x] T5: "Avisar o suporte" na tela quebrada e `SupportLink` abrindo a janela; amostra na vitrine; rótulo da auditoria — cobre CA9 — prova: `npx vitest run src/components/errors src/test/historicoAcoes.test.ts`
- [x] T6: nota em Novidades, caso visual `falar-com-suporte`, e2e `falar-com-suporte.spec.ts` (janela dentro da moldura, axe nos dois temas, 360 px) e referências `falar-com-suporte`, `moldura-menu-avatar`, `vitrine` e `novidades` — cobre CA11 — prova: `npm run e2e:full -- falar-com-suporte.spec.ts` e `npm run test:visual:docker -- --update-snapshots -g "falar-com-suporte|moldura-menu-avatar|vitrine|novidades" --workers=2`

## 6. Decisões

- D1 (muda o comportamento): a entrada é o item "Falar com o suporte" do menu da conta. Não há botão "Ajuda" (a Central é da #172) e o RNF-57 não deixa criar um vazio; a #172 acrescenta a mesma entrada na Ajuda. Alternativas: botão "Ajuda" na barra só com o chamado; esperar a #172.
- D2 (muda o comportamento): sem o Painel (#144), o chamado é gravado e enviado por e-mail a `PLATFORM_SUPPORT_EMAIL`, com o e-mail da pessoa para a resposta. Alternativas: só gravar (ninguém veria); bloquear o item até a #144.
- D3 (muda o comportamento): um só campo de texto, opcional, sem "Assunto" (o canvas pedia), porque o dono decidiu que o usuário escreve só o que quiser. A #144 monta o assunto pelo começo do texto ou pela tela. Alternativa: assunto e texto obrigatórios.
- D4: sem anexo e sem a linha de WhatsApp do canvas (histórico). Anexo pede armazenamento, tipos e retenção e nenhuma regra o exige.
- D5 (muda o comportamento): limite de 10 por conta e organização por dia de Brasília, como nas sugestões, para o e-mail não virar canal de abuso. Alternativa: sem limite.
- D6 (muda o comportamento): o chamado fica fora do bloqueio por assinatura, porque quem está bloqueado é quem mais precisa de suporte. Bloqueios de Termos pendentes e de duas etapas continuam; ali vale o e-mail do suporte.
- D7 (muda o comportamento): "Avisar o suporte" só onde o chamado pode ser enviado: tela quebrada, para a equipe. Com servidor fora, sem internet, sem sessão ou para Aluno e Responsável, não aparece.
- D8: tabela com RLS por organização; a leitura entre organizações da #144 entra lá, por função própria, como nas sugestões.
- Suposição: o endereço real do suporte é definido pelo dono na hospedagem; o padrão é fictício e o envio é simulado até a conexão real. O front mostra `VITE_SUPPORT_EMAIL`, como hoje.

## Construção

- T1 — arquivos: `docs/especificacao/{00-visao-geral,15-inicio-atencao-e-busca,17-painel-da-plataforma}.md` — prova: conferência do diff (3 linhas).
- T2 — arquivos: `V150__support_ticket.sql`, `infra/seed/47-chamados.sql`, `support/{SupportTickets,SupportTicketController}.java`, `EmailTemplate`, `ErrorCode`, `AuditArea`, `SubscriptionGuardFilter`, `SupportModeFilter`, `application.yml`, `messages.properties`, `README.md`, `backend/README.md`, `docs/openapi.yaml`; testes `support/{SupportTicketBase,SupportTicketIT,SupportTicketIsolationIT,SupportModeFilterTest}.java` — prova: `verify -Dit.test=SupportTicketIT,SupportTicketIsolationIT,OrganizationScopeCatalogIT,EmailRegistryIT,SeedDataIT` → passou (5 + 2 nos dois ITs do item); `test -Dtest='OpenApiContractTest,ContractRoutesTest,...'` → passou, salvo `SupportModeFilterTest`, que pedia a rota nova na lista; corrigido e rodado de novo → passou.
- T3 — arquivos: `mocks/supportTickets.ts` (+ `.msw.test.ts`), `mocks/handlers.ts`, `mocks/support.ts` — prova: `npx vitest run src/mocks/supportTickets.msw.test.ts src/mocks/msw.test.ts src/mocks/contratoConsultas.test.ts` → 10 passaram.
- T4 — arquivos: `features/support/SupportTicketDialog.tsx` (+ teste), `components/layout/{UserMenu,Sidebar}.tsx`, `i18n/pt-BR.json` — prova: `npx vitest run src/features/support src/components/layout ...` → passou (entrada ausente para Aluno e modo suporte; contato antes e depois do login em `AuthShell.test.tsx` e `PortalContactCard.test.tsx`).
- T5 — arquivos: `components/errors/{SystemScreen,SystemGate}.tsx` (+ teste), `features/auth/SupportContact.tsx`, `dev/Vitrine.tsx`, rótulos de auditoria em `pt-BR.json`, `features/charges/ChargesPage.test.tsx` (o link de e-mail virou botão) — prova: `npx vitest run src/components/errors src/test/historicoAcoes.test.ts src/test/auditoriaCampos.test.ts src/i18n` → passou.
- T6 — arquivos: `features/news/novidades.json`, `visual/casos.ts`, `e2e/falar-com-suporte.spec.ts`, `visual/referencias` — prova: `npm run e2e:full -- falar-com-suporte.spec.ts` → 3 passaram; `test:visual:docker -- --update-snapshots` → passou.

Testes do item: `npm run lint` e `npm run typecheck` → passaram; `npm run test:estrutura` → 1060 passaram; `npx vitest run` de `charges`, `payment-proofs`, `layout`, `permissions`, `platform`, `support`, `errors`, `news`, `i18n`, `dev`, `PortalShell` e dos MSW do item → passaram (depois de ajustar o `ChargesPage.test.tsx`). Regressão: não roda nesta fase.

Desvios:
- A conta no celular da gestão não é o menu do avatar (ele some abaixo de 768 px): a entrada também está no menu em tela cheia (`Sidebar.tsx`), sem o qual a R1 não valeria a 360 px. Por isso a referência `moldura-celular-menu` também mudou, fora da lista "Telas que este item pode mudar" (é a mesma moldura, pelo item novo no rodapé).
- Em vez de propriedades em `UserMenu`, `ManagementShell`, `PortalShell` e `SystemGate`, quem pode abrir chamado é decidido num só lugar (`useTicketSender`); `ManagementShell` e `PortalShell` não mudaram.
- Um commit por etapa na branch, como manda o AGENTS.md ("Item é uma issue só").
- Menu mudou: a verificação roda também os specs de menu (`plataforma`, `menu-lateral`, `menu-permissoes`, `portal-barra`, `professor-moldura`).
- Arquivos contáveis (sem imagens): 39 nos dois commits.

Referências visuais: `falar-com-suporte` (nova, 4), `moldura-menu-avatar` (1440 claro e escuro), `moldura-celular-menu` (4), `novidades` (4, nota nova), `vitrine` (4, amostra da tela quebrada com o botão).

### Correção da rodada 1

- R5: prazo e "vai junto" passaram para depois do campo, antes dos botões (causa: produto) — arquivos: `features/support/SupportTicketDialog.tsx` — prova: `npm run lint`, `npm run typecheck` → passaram; `npx vitest run src/features/support` → 12 passaram; `npm run test:visual:docker -- --update-snapshots -g "falar-com-suporte" --workers=2` → 4 passaram.

Referências visuais: `falar-com-suporte` (4).

## Verificação

### Rodada 1 — CORRIGIR_CODIGO — 2026-12-28, estado 82a9e81dfd382aa2226ebbc2f79765ef6e8ef0c8

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `SupportTicketIT.creates` (3 perfis, linha conferida no banco); `SupportTicketDialog.test.tsx` (tela sem a consulta, "Chamado Aberto"); e2e `falar-com-suporte.spec.ts` |
| CA2 | PASSOU | `SupportTicketIT.validates` |
| CA3 | PASSOU | `SupportTicketDialog.test.tsx` (prazo, o que vai junto, sem WhatsApp); `SystemGate.test.tsx` (código). A posição dos textos é o achado abaixo |
| CA4 | PASSOU | `SupportTicketIT.auditAndMail` |
| CA5 | PASSOU | `SupportTicketIsolationIT.isolation` |
| CA6 | PASSOU | `SupportTicketIsolationIT.profiles`; `SupportTicketDialog.test.tsx` (Aluno, modo suporte); `SystemGate.test.tsx` (Aluno na tela quebrada). Responsável na interface: pelo filtro de perfil de `useTicketSender` |
| CA7 | PASSOU | `SupportTicketIT.limit`; `SupportTicketDialog.test.tsx` (mensagem com o e-mail) |
| CA8 | PASSOU | `SupportTicketIT.subscription` |
| CA9 | PASSOU | `SystemGate.test.tsx` (traceId e caminho); `SupportTicketDialog.test.tsx` (Atrasadas); os cinco estados usam `SupportLink`; `sistema-servidor-fora` sem o botão (visual passou) |
| CA10 | PASSOU | `AuthShell.test.tsx` e `PortalContactCard.test.tsx` verdes |
| CA11 | PASSOU | e2e a 360 px e axe nos dois temas; `SupportTicketDialog.test.tsx` (texto mantido no erro) |

Comandos:
- `mvnw test` → 382, 0 falhas; `verify -Dit.test=SupportTicketIT,SupportTicketIsolationIT` → 7, 0 falhas.
- `npm run lint`, `typecheck`, `build` → ok; `test:estrutura` → 1060 passaram.
- `npx vitest run` de support, layout, errors, charges, payment-proofs, news, permissions, dev, i18n, PortalContactCard, MSW do item e `msw`/`contratoConsultas`, `historicoAcoes`, `auditoriaCampos` → 779 passaram; `PortalShell`/`PlatformShell` → 31 passaram. No lugar do `vitest related`, porque os arquivos da moldura puxam quase a suíte inteira.
- `npm run e2e:full -- falar-com-suporte plataforma menu-lateral menu-permissoes portal-barra professor-moldura` → 20 passaram.
- `test:visual:docker -- -g "falar-com-suporte|moldura|vitrine|novidades|sistema" --workers=2` (sem atualizar) → 81 passaram: `falar-com-suporte`, `moldura-*`, `vitrine*`, `novidades*`, `sistema-servidor-fora`, 1440/390, claro/escuro.
- `infra/scripts/numeracao.sh` → ok.

Regras de tela: R1 a R4 e R6 a R15 sem achado; R5 abaixo.

Achados:
- obrigatório, código (causa: produto), `frontend/src/features/support/SupportTicketDialog.tsx`, formulário — esperado: R5 ("texto auxiliar e de estado vem depois do conteúdo, nunca entre o título e o formulário", `docs/design/README.md`); observado: os parágrafos `supportTicket.deadline` e `supportTicket.sends`/`sendsWithCode` ficam entre o título e o campo; evidência: código e referência `falar-com-suporte-390-claro.png`; corrigir: mover os dois parágrafos para depois do `Field` (antes dos botões) e regerar só as referências `falar-com-suporte`.
- sugestão, código, `pt-BR.json` `supportTicket.messageHint` — "Escreva só o que quiser." repete o "(opcional)" do rótulo (R2).
- sugestão, especificação, "Telas que este item pode mudar" — não cita `moldura-celular-menu`, que mudou (mesma moldura; já registrado nos desvios).

### Rodada 2 — OK — 2026-12-28, estado 5d0daa09bdc569596d76a298229ab236862e3f2e

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `SupportTicketIT` (5/5); vitest `src/features/support`; e2e `falar-com-suporte.spec.ts` |
| CA2 | PASSOU | `SupportTicketIT` |
| CA3 | PASSOU | `SupportTicketDialog.test.tsx` e `SystemGate.test.tsx`; textos agora depois do campo (referências 390 claro e 1440 escuro conferidas) |
| CA4 | PASSOU | `SupportTicketIT` |
| CA5 | PASSOU | `SupportTicketIsolationIT` (2/2) |
| CA6 | PASSOU | `SupportTicketIsolationIT`; vitest de support e errors |
| CA7 | PASSOU | `SupportTicketIT`; `SupportTicketDialog.test.tsx` |
| CA8 | PASSOU | `SupportTicketIT` |
| CA9 | PASSOU | `SystemGate.test.tsx`, `SupportTicketDialog.test.tsx`; visual `sistema-servidor-fora` |
| CA10 | PASSOU | `AuthShell.test.tsx` e `PortalContactCard.test.tsx` |
| CA11 | PASSOU | e2e a 360 px e axe; visual `falar-com-suporte` |

Achado da rodada 1 (R5): corrigido. Desde a rodada 1 só mudaram a ordem dos dois parágrafos em `SupportTicketDialog.tsx` e as 4 referências `falar-com-suporte`.

Comandos:
- `mvnw test` → 382, 0 falhas; `verify -Dit.test=SupportTicketIT,SupportTicketIsolationIT` → 7, 0 falhas.
- `npm run lint`, `typecheck`, `build` → ok; `test:estrutura` → 1060 passaram.
- `npx vitest run` (mesmas pastas da rodada 1, mais `portal`, `platform` e `AuthShell`; no lugar do `vitest related`) → 89 arquivos, 1154 passaram.
- `npm run e2e:full -- falar-com-suporte plataforma menu-lateral menu-permissoes portal-barra professor-moldura` → 38 passaram.
- `test:visual:docker -- -g "falar-com-suporte|moldura|vitrine|novidades|sistema" --workers=2` (sem atualizar) → 81 passaram.
- `infra/scripts/numeracao.sh` → ok.

Regras de tela: R1 a R15 sem achado.

Achados (sugestões, mantidas da rodada 1):
- sugestão, código, `pt-BR.json` `supportTicket.messageHint` — repete o "(opcional)" do rótulo (R2).
- sugestão, especificação, "Telas que este item pode mudar" — não cita `moldura-celular-menu` (registrado nos desvios).

## Entrega

Chamado de suporte (RF-AJU-05): a pessoa abre um chamado pelo menu da conta (gestão e portal do Professor), pela tela de "a tela quebrou" (com o código e o caminho do erro) e pelos estados de erro que antes só indicavam o e-mail. O chamado grava linha no banco (`V150__support_ticket.sql`), com auditoria e e-mail para a equipe, filtro de organização e perfil no servidor, e limite de envios por período.

Verificação: rodada 1 `CORRIGIR_CODIGO` (texto de prazo entre o título e o campo, R5); correção feita na rodada 2 `OK`, estado `5d0daa09`. Comandos e resultados por critério estão no arquivo do item.

Decisões: opções de entrada e papel de quem pode abrir o chamado seguem a especificação; a entrada no menu da conta do celular da gestão também foi para o menu em tela cheia (`Sidebar.tsx`), sem o qual a R1 não valeria a 360 px. Referências visuais regeradas: `falar-com-suporte`, `moldura-menu-avatar`, `moldura-celular-menu`, `novidades` e `vitrine` (todas pelo item, com motivo na seção Construção).

Limitações: sugestão de texto `supportTicket.messageHint` repete "(opcional)" do rótulo (registrada na verificação, não corrigida). Regressão local reduzida passou; suíte inteira fica para o CI.
