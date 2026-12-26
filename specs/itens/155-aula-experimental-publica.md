# 155 — RF-AEX-01 · Página pública de aula experimental

Origem: issue #155; regras em `docs/especificacao/20-aula-experimental-e-autocadastro.md`. Branch: `item/155-aula-experimental-publica`.
Tempos: especificar 3 · construir 41 · verificar 12 (regressão 9, 1 rodada)

<!-- Fase 2: especificação. -->

## 1. Objetivo

Um visitante sem conta pede uma aula experimental grátis pela página `/aula/{unidade}`; o pedido fica gravado na unidade, que entra em contato pelo WhatsApp.

Fora do escopo: lista, painel, agendamento e agenda/Início (#156 a #159, incluindo expirar em "Sem retorno", anonimizar em 6 meses e "Liberar mais uma"); tela para copiar, ligar e desligar o link (#162); autocadastro (#160); diretório (#169); prévia de link com logo ao compartilhar (Open Graph por unidade, ver D9); cor da organização (não há onde configurá-la).

## 2. Requisitos

- R1: `/aula/{unidade}` abre sem sessão com logo e nome da organização, nome, endereço e telefone da unidade, os três passos (você envia, a unidade chama no WhatsApp, é só chegar) e o formulário (RF-AEX-01).
- R2: o formulário exige nome e WhatsApp e, para "meu filho ou filha", nome e idade da criança; não pede e-mail, documento nem endereço; modalidade (com "Ainda não sei"), períodos e mensagem são opcionais (RN-AEX-04).
- R3: o envio passa por limite por IP, desafio invisível e aceite da política de privacidade (RN-AEX-10).
- R4: a aula é gratuita: a página diz isso e o pedido não tem valor nem cria cobrança (RN-AEX-01).
- R5: o pedido não cria aluno, pessoa, conta, matrícula, cobrança nem acesso ao portal, e não conta na assinatura (RN-AEX-05).
- R6: depois do envio aparece "Pedido enviado" com "Enviar outro pedido" (RF-AEX-01).
- R7: se o envio falha, o preenchimento é mantido e o WhatsApp da unidade é oferecido; há também o botão "Prefiro falar no WhatsApp" (RF-AEX-01, D1).
- R8: pedido acima do limite da unidade entra mesmo assim, marcado como "limite atingido" (RN-AEX-02, D3).
- R9: com o link desligado, a unidade desativada ou a assinatura que bloqueia tudo, a página mostra "Esta unidade não está recebendo pedidos por aqui" com o contato, e o envio é recusado (D4).
- R10: o pedido aceito grava auditoria sem dado pessoal e gera a notificação "Pedido de aula experimental" no sino (RN-NOT-04, D6, D7).

## 3. Critérios de aceite

- CA1 (R1): dada uma unidade com link ligado, quando um visitante sem sessão abre `/aula/{nome-curto}`, então vê organização, logo (se houver), unidade, endereço, os três passos, "aula gratuita" e o formulário, sem menu da gestão; as modalidades são só as oferecidas pela unidade, mais "Ainda não sei".
- CA2 (R1): dado um nome curto antigo da unidade, então a página abre e o endereço passa ao atual; dado um nome que nunca existiu, então "página não encontrada" (API 404).
- CA3 (R2): dado envio sem nome, com celular inválido, ou "para filho ou filha" sem nome ou idade (1 a 17), então erro no campo (API 400 com o campo) e nada é gravado; modalidade não oferecida pela unidade, período desconhecido, nome acima de 120 ou mensagem acima de 500 caracteres também são 400.
- CA4 (R3): sem o aceite, o envio é recusado (400 em `acceptPrivacy`); com aceite, o pedido guarda a versão da política e a hora; "Política de privacidade" abre o texto vigente.
- CA5 (R3): o 6º envio do mesmo IP em uma hora responde 429; desafio reprovado responde 400 `CHALLENGE_FAILED`; nos dois casos nada é gravado.
- CA6 (R4, R5): depois de um pedido aceito, há 1 linha em `trial_request` (situação recebido, origem link) e nenhuma nova em aluno, conta, matrícula ou cobrança; a resposta é 201 sem corpo com dado pessoal.
- CA7 (R6): pedido aceito mostra "Pedido enviado" com o telefone informado e o nome da criança, quando houver; "Enviar outro pedido" volta ao formulário vazio.
- CA8 (R7): dado erro de rede ou 5xx no envio, então os campos continuam preenchidos e aparece o aviso com o link do WhatsApp; o botão "Prefiro falar no WhatsApp" abre `https://wa.me/55<telefone da unidade>` com mensagem pronta; unidade sem telefone não mostra nenhum dos dois links.
- CA9 (R8): com limite 2, o 1º e o 2º pedidos do mesmo telefone na unidade ficam sem a marca e o 3º entra com `over_limit`, somando modalidades diferentes; o mesmo telefone em outra unidade não conta.
- CA10 (R9): com `trial_link_enabled` falso, unidade desativada ou assinatura Suspensa, Cancelada ou Encerrada, o GET responde `accepting: false` (sem modalidades), a página mostra o aviso com o contato e o POST responde 409; em Somente leitura o pedido é aceito.
- CA11 (R1, isolamento): o pedido fica só na organização e unidade do endereço; outra organização não o lê (RLS); visitante sem sessão, conta de outra organização, professor e aluno logados recebem a mesma resposta nas duas rotas, sem 403.
- CA12 (R10): o pedido aceito grava `trial_request.created` com ator `SITE` sem nome, telefone ou mensagem, e uma notificação para os Administradores da unidade (e Coordenador com "receber tudo") com nome e telefone de quem pediu.
- CA13 (R1, R6, R9): formulário, enviado e indisponível têm carregando e erro com "Tentar de novo", funcionam a 360 px e passam no axe nos dois temas; textos no `pt-BR.json`.

## 4. Plano técnico

- Dados: migração no próximo `V<n>__trial_request.sql` livre da `dev` (V132 hoje):
  - tabela `trial_request` (`id`, `organization_id`, `unit_id` com FK composta para `unit`, `contact_name`, `phone` só dígitos, `child_name`, `child_age` 1..17, os dois nulos ou os dois preenchidos, `modality_id` nulo = "Ainda não sei", `periods text[]` de `MORNING|AFTERNOON|EVENING`, `message`, `source` `LINK|DIRECTORY|MANAGEMENT`, `status` com as situações da especificação, padrão `RECEIVED`, `over_limit`, `privacy_version`, `privacy_accepted_at`, `created_at`); RLS com `force` e policy `organization_scope` como em `V21__unit_modality.sql`; grants como nas migrações vizinhas; índice `(organization_id, unit_id, phone)`;
  - função `public_trial_unit(p_short text) returns (organization_id, unit_id, short_name)`, `security definer` com `search_path = public, pg_temp`, unindo `unit.short_name` e `unit_short_name_history` (só devolve isso);
  - `signup_attempt_kind_check` ganha `TRIAL`;
  - o check de tipo de `notification` (último texto em `V129__price_canceled_notification.sql`) ganha `TRIAL_REQUEST`.
  - Faixa etária não é coluna: sai da idade e das faixas da organização na leitura (#156).
- API (`security: []` em `docs/openapi.yaml`, handlers no MSW):
  - `GET /api/v1/public/trial/{shortName}` → `{shortName, organizationName, logoUrl, unitName, address, phone, accepting, modalities:[{id,name}]}`; 404.
  - `POST /api/v1/public/trial/{shortName}/requests` → `{contactName, phone, forChild, childName, childAge, modalityId, periods, message, acceptPrivacy, challengeToken}`; 201 vazio; 400 (`VALIDATION_ERROR`, `CHALLENGE_FAILED`), 404, 409 (`CONFLICT`, não está recebendo), 429.
  - Ordem no POST como em `Signup.create`: limite por IP, desafio, validação, gravação.
  - Modalidades: `organization_modality.active` e `unit_modality.offered`, como em `UnitModalities`.
- Interface: rota pública `/aula/:unidade` em `App.tsx` (fora de `routes.ts`, como `/recibo/:codigo`). Página no molde de `PublicReceiptPage` (cabeçalho com logo, organização, unidade, endereço e `ThemeToggle`; rodapé com o telefone e "feito com ctcore"), só com componentes base. Estados: carregando, erro, não encontrada, indisponível, formulário, enviado. Celular é a mesma página. `document.title` com organização e unidade.
- Segurança: rotas em `permitAll` no `SecurityConfig` (CSRF como no cadastro). Isentar `/api/v1/public/trial/` em `OrganizationScopeFilter`, `SubscriptionGuardFilter.exempt` e `TwoFactorGateFilter`: sem isso, quem está logado recebe 403 ou o `provision` falha por organização diferente. Acesso ao dado só por `OrganizationTransactions.provision(org, ...)` com filtro por organização e unidade. Nada de dado pessoal em log, auditoria ou resposta.
- Arquivos a alterar:
  - `config/SecurityConfig.java`, `isolation/OrganizationScopeFilter.java`, `subscription/SubscriptionGuardFilter.java`, `identity/TwoFactorGateFilter.java`
  - `signup/SignupRateLimit.java` (classe, `Kind` e `hit` públicos; `TRIAL`, `ctcore.security.trial.ip-max-per-hour:5`)
  - `audit/AuditArea.java` (prefixo `trial_request` em `AGENDA`), `notification/NotificationType.java` (`TRIAL_REQUEST`, `UNIT_ADMINS`, não urgente)
  - `frontend/src/App.tsx`, `src/i18n/pt-BR.json`, `src/features/notifications/{useNotifications.ts,notificationActions.ts}`, `src/mocks/handlers.ts`, `visual/casos.ts`
  - `docs/openapi.yaml`, `docs/especificacao/00-visao-geral.md` (RNF-42), `20-aula-experimental-e-autocadastro.md`
- A criar: `backend/src/main/java/br/com/ctcore/trial/{PublicTrialController,TrialRequests}.java`; `backend/src/test/java/br/com/ctcore/trial/PublicTrialIT.java`; a migração; `infra/seed/<próximo>-aula-experimental.sql`; `frontend/src/features/trial/{TrialPage.tsx,TrialPage.test.tsx}`; `frontend/e2e/aula-experimental.spec.ts`; referências visuais.
- Reuso: `ChallengeVerifier`, `Turnstile.tsx`, `SignupRateLimit`, padrão de celular de `Signup`, `FileStorage.readUrl` (como `OrganizationProfile.logoUrl`), `GET /public/documents/privacy` com `DocumentTextDialog`, `PlatformDocuments.current(PRIVACY)`, `AuditActor.Type.SITE`, `Notifications.publish` (fora da transação), `PhoneField`, estados de `components/states`.
- Riscos: testes que varrem todas as tabelas, rotas públicas, tipos de notificação ou áreas de auditoria podem pedir a entrada nova (rodar os ligados); número de migração ou seed repetido com PR aberto (renumerar, AGENTS.md).

## Telas que este item pode mudar

- Página pública da aula experimental (nova): formulário, enviado, indisponível.
- Painel do sino: só o texto e o ícone do tipo novo; nenhuma referência visual existente muda.

## 5. Tarefas

Etapa 1: servidor.

- [x] T1: migração, função, seed fictício e ajuste da especificação (RNF-42: o WhatsApp volta nesta página como link `wa.me` com o telefone da unidade; RN-AEX-02: o que conta) — não cobre critério sozinha: base de T2 a T4 — prova: `./backend/mvnw -f backend/pom.xml compile` e `bash infra/scripts/numeracao.sh`
- [x] T2: GET público, resolução do nome curto, estado "não recebendo" e isenções dos filtros — cobre CA2, CA10, CA11 (e a parte de dados de CA1) — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=PublicTrialIT -Djacoco.skip=true`
- [x] T3: POST com validação, limite, desafio, aceite, marca de limite, auditoria e notificação — cobre CA3, CA4, CA5, CA6, CA9, CA10, CA12 — prova: o mesmo comando de T2
- [x] T4: OpenAPI e handlers MSW das duas rotas — não cobre critério: contrato (RNF-32) — prova: `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest'`

Etapa 2: tela.

- [x] T5: página `/aula/:unidade`, rota e textos — cobre CA1, CA2, CA4, CA7, CA8, CA10, CA13 — prova: `npx vitest run src/features/trial` (em `frontend/`)
- [x] T6: tipo `TRIAL_REQUEST` no sino (texto, ícone, destino) — cobre CA12 — prova: `npx vitest run src/features/notifications` (em `frontend/`)
- [x] T7: e2e (abrir, enviar, "Pedido enviado", axe nos dois temas, 360 px) e casos visuais com referências — cobre CA13 — prova: `npm run e2e:full -- aula-experimental.spec.ts` e `npm run test:visual:docker -- --update-snapshots -g "aula-experimental"` (em `frontend/`)

## 6. Decisões

- D1 (muda o comportamento): o botão do WhatsApp usa o **telefone** da unidade. O campo de WhatsApp da unidade saiu na 11.5 (RNF-42), e o próprio RNF-42 diz que o WhatsApp volta com a aula experimental como link `wa.me`. Alternativa: recriar o campo em Configurações (mexe no módulo de configurações, em andamento na #152). Se o telefone for fixo sem WhatsApp, o link não funciona para essa unidade.
- D2: o `{unidade}` do endereço é o nome curto da unidade (RN-ORG-15), com os antigos valendo.
- D3 (muda o comportamento): a marca de limite é gravada no envio, contando pedidos anteriores do mesmo telefone na unidade que não estejam cancelados nem "Sem retorno". Assim o limite configurado vale já na chegada; #157 usa a marca. Alternativa: contar só aulas realizadas (ainda não existe quem as realize).
- D4 (muda o comportamento): unidade desativada e assinatura Suspensa, Cancelada ou Encerrada usam o mesmo aviso do link desligado; Somente leitura continua recebendo, como o portal.
- D5 (muda o comportamento): 5 envios por IP por hora, como no cadastro; configurável.
- D6 (muda o comportamento): este item cria o fato, então gera a notificação (RN-NOT-04), com nome e telefone, para a unidade já poder chamar antes da #156. Até lá o clique leva ao Início; a #156 troca o destino.
- D7: a auditoria guarda só origem, modalidade, se é para criança e a marca de limite, para a anonimização (RN-AEX-09) não precisar mexer nela.
- D8 (muda o comportamento): o aceite é o da política de privacidade da plataforma (único documento que existe), com a versão gravada.
- D9: a prévia de link com logo e nome fica fora: a aplicação é estática e exigiria geração no servidor de hospedagem. Sugerir na #162, que entrega os links.
- Suposição: a idade da criança vai de 1 a 17; 18 ou mais usa "Para mim". Se errada, muda o limite da validação.
- Suposição: o celular segue a mesma regra do cadastro (DDD mais 9 dígitos).

## Construção

- T1 — arquivos: `V132__trial_request.sql`, `infra/seed/44-aula-experimental.sql`, `20-aula-experimental-e-autocadastro.md`, `00-visao-geral.md` — prova: `bash infra/scripts/numeracao.sh` → sem repetição; a compilação e o `SeedDataIT` (aplica o seed 44) passaram.
- T2, T3 — arquivos: `trial/{PublicTrialController,TrialRequests}.java`, `SecurityConfig`, `OrganizationScopeFilter`, `SubscriptionGuardFilter`, `TwoFactorGateFilter`, `SignupRateLimit`, `AuditArea`, `NotificationType`, `PublicTrialIT` — prova: `mvnw verify -Dit.test=PublicTrialIT -Djacoco.skip=true` → 7 de 7.
- T4 — arquivos: `docs/openapi.yaml`, `mocks/{trial.ts,handlers.ts}` — prova: `mvnw test -Dtest='OpenApiContractTest,ContractRoutesTest,AuditAreaTest,SubscriptionGuard*Test,Notification*Test'` → passou.
- T5 — arquivos: `features/trial/{TrialPage.tsx,TrialPage.test.tsx}`, `components/WhatsAppButton.tsx`, `App.tsx`, `pt-BR.json`, `vercel.ts` — prova: `npx vitest run src/features/trial` → 8 de 8.
- T6 — arquivos: `features/notifications/{useNotifications.ts,notificationActions.ts,NotificationList.tsx,NotificationPanel.test.tsx}` — prova: `npx vitest run src/features/notifications` → passou.
- T7 — arquivos: `e2e/aula-experimental.spec.ts`, `visual/casos.ts`, referências — prova: `npm run e2e:full -- aula-experimental.spec.ts` → 2 de 2; `npm run test:visual:docker -- --update-snapshots -g "aula-experimental"` → referências geradas.

Testes do item: os de cima; `npm run lint`, `npm run typecheck` e `npm run test:estrutura` (1018 de 1018) → passaram.
Regressão: não roda nesta fase.
Referências visuais: 12 novas (`aula-experimental`, `aula-experimental-enviado`, `aula-experimental-fechada`, em 390 e 1440 px, claro e escuro).
Arquivos contáveis: cerca de 30.
Desvios:
- O link do WhatsApp virou o componente único `WhatsAppButton` (RNF-42), e não um trecho da página.
- Testes de estrutura ajustados porque a regra mudou ou a tela é pública: `semWhatsapp.test.ts` (exceções só para o componente, a página e os textos `trial.*` e `TRIAL_REQUEST`), `shell.test.ts` (página pública sem `PageHeader`), `routePattern.test.ts` (endereço literal novo), `textosExcecoes.ts` (`trial.closedTitle` é a frase literal da especificação) e `vercel.ts` (redirect de `/aula/` no site).
- Texto da auditoria `trial_request_created` no `pt-BR.json`; `NotificationList.tsx` passa nome e telefone ao texto.
- A tela de link desligado tem um `h1` só para leitor de tela (o teste visual exige título de página).
- Os parâmetros da notificação levam nome e telefone (D6, CA12), embora o comentário de `Notifications.java` diga que telefone não vai; a verificação pode conferir.
- Um `vitest related` com o mock novo puxava quase a suíte inteira (`handlers.ts` é compartilhado); foi encerrado. Ficaram os testes do item e os de estrutura.
Não é do item: a `origin/dev` avançou um commit (#150) depois da criação da branch; não foi trazido.

## Verificação

### Rodada 1 — OK — 26/12/2026, estado 215a468df7e8d7b65bedf8f354ccd32b8dfe9312

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `PublicTrialIT.page` (dados e só modalidades oferecidas), `TrialPage.test` CA1 (três passos, gratuita, sem menu); logo conferido só na leitura do código (`logoUrl` + `OrgMark`), sem teste com logo |
| CA2 | PASSOU | IT `page` (nome antigo devolve o atual, inexistente 404) e `TrialPage.test` CA2 (endereço passa ao atual; "Página Não Encontrada") |
| CA3 | PASSOU | IT `validation`: 400 com os 8 campos e nome de 121; nada gravado; erro no campo em `TrialPage.test` CA3 e CA5 |
| CA4 | PASSOU | IT `validation` (`acceptPrivacy`) e `accepted` (versão e hora do relógio fixo); `TrialPage.test` abre a política |
| CA5 | PASSOU | IT `challengeAndRateLimit`: `CHALLENGE_FAILED`, 6º envio 429, contagem sem os recusados |
| CA6 | PASSOU | IT `accepted`: 1 linha `RECEIVED`/`LINK`, nenhuma em aluno, conta, cobrança ou matrícula; 201 vazio |
| CA7 | PASSOU | `TrialPage.test` CA7 (telefone, criança, "Enviar outro pedido" vazio) e e2e |
| CA8 | PASSOU | `TrialPage.test` CA8 (rede e 500 mantêm o preenchido, link `wa.me/5521900000000`; sem telefone, sem link) |
| CA9 | PASSOU | IT `overLimit`: `false, false, true` com limite 2 e modalidades diferentes; outra unidade não conta |
| CA10 | PASSOU | IT `closed` (link, unidade, SUSPENDED/CANCELED/CLOSED 409; READ_ONLY 201); `TrialPage.test` CA10 |
| CA11 | PASSOU | IT `isolation`: visitante, coordenador de outra organização, professor e aluno com a mesma resposta; RLS com `ctcore_app` vê 0 na outra organização |
| CA12 | PASSOU | IT `accepted` (auditoria `SITE` sem dado pessoal; notificação ao Administrador com nome e telefone); `NotificationPanel.test`; Coordenador com "receber tudo" pelo SQL comum de `Notifications` |
| CA13 | PASSOU | `TrialPage.test` (carregando, "Tentar de novo", axe claro e escuro, indisponível); e2e a 360 px com axe nos dois temas; 360 px do indisponível e do não encontrado sem rolagem horizontal (script avulso, `true`) |

Comandos (todos saída 0):
- `npm run lint && npm run typecheck && npm run build` → passou
- `npm run test:estrutura` → 52 arquivos, 1018 de 1018
- `npx vitest run src/features/trial src/features/notifications src/test/{historicoAcoes,auditoriaAcoes,semWhatsapp}.test.ts src/i18n src/mocks/{msw,notifications.msw}.test.ts` → 12 arquivos, 62 de 62 (`handlers.ts` e `App.tsx` são compartilhados: fora do `vitest related`)
- `./backend/mvnw -f backend/pom.xml test` → passou
- `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=PublicTrialIT -Djacoco.skip=true` → 7 de 7
- `npm run e2e:full -- aula-experimental.spec.ts` → 2 de 2
- `npm run test:visual:docker -- -g "aula-experimental" --workers=2` (sem atualizar) → 12 de 12: `aula-experimental`, `-enviado` e `-fechada`, em 1440 e 390, claro e escuro, todos passaram

Regras de tela R1 a R15: sem achado (R5: os três passos antes do formulário são conteúdo pedido pelo RF-AEX-01).
`origin/dev` avançou um commit (#150): `git merge-tree` sem conflito; V132 e seed 44 continuam livres.

Achados (nenhum obrigatório):
- sugestão, código, `frontend/src/features/trial/TrialPage.tsx` (`submit`) — com o Turnstile real o token é de uso único; depois de falha que não seja `CHALLENGE_FAILED` a nova tentativa falha uma vez no desafio. Incrementar `resetKey` em toda falha (`SignupForm` tem o mesmo padrão).
- sugestão, código, `backend/src/main/java/br/com/ctcore/notification/Notifications.java` (Javadoc) — diz que telefone nunca vai nos parâmetros; o `TRIAL_REQUEST` leva (D6, CA12). Atualizar o comentário; a #156 deve considerar isso na anonimização (RN-AEX-09).
- sugestão, código, `PublicTrialIT`/`TrialPage.test` — nenhum caso com logo (CA1).

## Entrega

Verificação rodada 1: OK. Commit e PR abertos pelo agente principal no limite de uso; falta o CI e o merge em `dev`.
