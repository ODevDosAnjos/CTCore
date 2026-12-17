# 118 — RF-LGP-02 · Excluir minha conta no portal

Origem: issue #118, `docs/especificacao/03-auditoria-e-lgpd.md` (RF-LGP-02, RN-LGP-05), `02-contas-e-acesso.md` (RF-ACE-04, aba Privacidade), `13-comunicacao-e-notificacoes.md` (RN-NOT-02 a 04) e canvas `PortalConta.dc.html` e `PortalExcluir.dc.html` (histórico). Branch: `item/118-excluir-minha-conta-no-portal`.
Tempos: especificar 5 · construir 43+12+6 (2 rodadas) · verificar 30+6+32 (regressão 25+4+28, 3 rodadas) · entregar 4 (até o push)

<!-- Fase 2: especificação. Escrita por `especificar`, que grava só as seções 1 a 6. -->

## 1. Objetivo

O Aluno e o Responsável pedem, em Minha conta › Privacidade no portal, a exclusão dos próprios dados. A janela "Excluir minha conta" explica, academia por academia, o que acontece; com "EXCLUIR" digitado e a senha, o pedido vira uma solicitação para cada organização ligada à conta, com prazo de 15 dias para anonimizar (RN-LGP-05). Cada organização é avisada pelo sino do Coordenador, e tudo vai para a auditoria.

Fora do escopo: anonimizar de fato, apagar o login e marcar a solicitação como concluída (é o #120, RF-LGP-04, que usa esta solicitação); a lista com prazo no "Precisa de atenção" (#119, RF-LGP-03); "Baixar meus dados" no portal (#117); cancelar ou desfazer o pedido; exclusão pedida pela gestão ou pelo Professor.

## 2. Requisitos

- R1: o portal do Aluno e do Responsável ganha a aba Privacidade em Minha conta (`?aba=privacidade`), com o cartão "Excluir minha conta" (texto do canvas) e o botão que abre a janela (RF-LGP-02). Só esse cartão: "Baixar meus dados" entra com o #117 (RNF-57). (D1)
- R2: a janela mostra, para cada organização ligada à conta, uma linha com o nome e "O que acontece", calculado no servidor: (a) com modalidade ativa e/ou cobrança em aberto, o que falta, com o valor ("Você ainda tem modalidades ativas e R$ 500,00 em aberto. A academia precisa encerrar e acertar antes de anonimizar."); (b) sem nenhuma das duas, que a academia anonimiza em até 15 dias; (c) com pedido já aberto, a data do pedido e o prazo. Abaixo, o resumo: valores pagos ficam guardados sem identificação, o login é apagado quando não sobrar nenhum vínculo, e não dá para desfazer depois de anonimizado (RN-LGP-05). (D2, D3, D4)
- R3: "Pedir exclusão" só habilita com "EXCLUIR" digitado e a senha (e o código das duas etapas, quando a conta as tem); o servidor confere de novo, e senha ou código errados contam na trava do login (RN-ACE-10). (D5)
- R4: confirmar cria uma solicitação para cada organização ligada à conta (vínculo Aluno ou Responsável, ativo ou encerrado), tudo ou nada, com data do pedido e prazo de 15 dias depois (RN-LGP-05). O pedido não anonimiza, não apaga o login e não altera matrícula, cobrança nem acesso. (D2, D6)
- R5: não há duas solicitações abertas da mesma conta na mesma organização: um pedido repetido não cria linha nova, e se todas as organizações já têm pedido aberto a resposta é 409 `REQUEST_ALREADY_OPEN`. Pedido novo com uma organização aberta e outra sem, cria só a que falta. (D7)
- R6: cada organização com solicitação nova recebe, depois do commit, a notificação `DATA_DELETION_REQUEST` por `Notifications.publish` (RN-NOT-03, RN-NOT-04): vai aos Coordenadores da organização, não é urgente (RN-NOT-02), logo sem e-mail na hora; sem nome, CPF, e-mail nem telefone nos parâmetros. Falha de envio não desfaz o pedido. (D8)
- R7: cada solicitação grava `account.deletion_requested` na auditoria da própria organização, com origem portal e sem senha, código nem dado do aluno (RN-AUD-02).
- R8: a rota age só sobre a conta da sessão (não recebe id de conta nem de organização) e só para Aluno e Responsável; Professor, Administrador e Coordenador recebem 403 e nada é gravado. Cada solicitação fica presa à organização por RLS e filtro no código.
- R9: a tela tem os quatro estados (carregando; vazio, para conta sem dado de aluno em nenhuma academia; erro; sem permissão), funciona a partir de 360 px, passa no axe nos dois temas, tem os textos em pt-BR e segue o padrão de rotas e telas (aba em `?aba=`, janela com `Modal`).
- R10: o OpenAPI e os handlers MSW descrevem as duas rotas novas, e o sino da gestão mostra o tipo novo com texto, ícone e destino (o Início, até o #119 criar a linha no "Precisa de atenção").

## 3. Critérios de aceite

- CA1 (R4, R7): dada uma conta Aluno ligada a duas organizações (uma ativa, uma com vínculo encerrado), quando pede a exclusão com "EXCLUIR" e a senha certa, então a resposta é 201 com uma solicitação por organização (`requestedAt`, `dueAt` = 15 dias depois), há duas linhas `OPEN` no banco, uma entrada `account.deletion_requested` em cada organização, e matrícula, cobranças, vínculo e login ficam como estavam.
- CA2 (R4): dado um Responsável com dois filhos na mesma organização, quando pede, então há uma só solicitação para essa organização.
- CA3 (R4): dada uma conta com vínculo só de Professor ou de gestão em outra organização, quando pede, então essa organização não recebe solicitação nem aparece na janela; vínculo ainda pendente também não.
- CA4 (R2): dado um aluno com modalidade ativa e R$ 500,00 em cobranças abertas, quando se abre a janela, então a linha da organização diz "modalidades ativas e R$ 500,00 em aberto" e que a academia precisa encerrar e acertar; com só cobrança aberta diz só o valor; com só modalidade ativa diz só isso; inativo ou ex-aluno sem cobrança em aberto (`OPEN` ou `IN_REVIEW`) diz que a academia anonimiza em até 15 dias.
- CA5 (R3): dado "EXCLUIR" digitado errado ou vazio, ou senha vazia, quando se tenta confirmar, então o botão fica desabilitado na tela e o servidor responde 400 apontando `confirmation` ou `password`, sem gravar nada.
- CA6 (R3): dada senha errada, quando confirma, então 401 `INVALID_CREDENTIALS`, nada é gravado e a falha conta na trava (5 erradas seguidas travam o e-mail por 15 minutos, 429); com as duas etapas ligadas, código ausente ou errado dá 401 `INVALID_TWO_FACTOR_CODE` e a janela pede o código antes de enviar.
- CA7 (R5): dado um pedido já feito, quando a mesma conta pede de novo, então 409 `REQUEST_ALREADY_OPEN`, sem linha nova, auditoria nova nem notificação nova; com uma organização sem pedido e outra com, cria só a que falta. Dois envios simultâneos deixam uma só linha aberta por organização.
- CA8 (R6): dado o pedido de CA1, quando o commit termina, então cada organização tem uma notificação `DATA_DELETION_REQUEST` para cada Coordenador dela (nenhuma para Administrador, Professor ou Aluno, nem de outra organização), com `refType = deletion_request` e `refId` da solicitação; nenhum e-mail na hora é enviado; e, com `Notifications.publish` falhando, o 201 continua e as solicitações ficam gravadas.
- CA9 (R8): dados Professor, Administrador e Coordenador logados, e a chamada sem sessão, quando chamam `GET` ou `POST /portal/account-deletion`, então 403 (e 401 sem sessão) e nenhuma linha é criada; sem o cabeçalho CSRF o `POST` é recusado.
- CA10 (R8): dadas duas pessoas em organizações diferentes, quando uma pede, então a outra não ganha solicitação, não vê a organização da primeira na janela, e o Coordenador da organização A não recebe notificação de B; a tabela tem RLS ligada e sem DELETE para o papel de execução.
- CA11 (R1, R9): dado um Aluno no portal, quando abre Minha conta, então vê a aba Privacidade com o cartão e o botão; o Professor não vê a aba, e a gestão continua com "Baixar meus dados".
- CA12 (R9): dados carregando, lista vazia, erro 500 e 403, quando a aba abre, então aparece, respectivamente, o carregando só na área central, "você não tem dados de aluno em nenhuma academia" sem botão, erro com "Tentar de novo", e a tela de sem permissão; a janela fecha pelo Esc e devolve o foco ao botão, e erro no envio mantém a janela aberta com a mensagem.
- CA13 (R9): dado 360 px e os dois temas, quando se abre a aba e a janela, então não há rolagem horizontal e o axe não aponta violação.
- CA14 (R10): dado o OpenAPI e os handlers MSW, quando se rodam os testes de contrato, então `ContractRoutesTest` e `OpenApiContractTest` passam e o MSW responde igual ao servidor (inclui 201, 400, 401, 409); o sino mostra "pedido de exclusão de dados" com ícone e leva ao Início.

## 4. Plano técnico

- Dados: migração `V91__account_deletion_request.sql` (próximo número livre da `dev` na construção; `numeracao.sh`). Tabela `account_deletion_request(id uuid pk, organization_id fk organization, account_id fk account, status text default 'OPEN' check in ('OPEN','DONE'), requested_at timestamptz, due_at timestamptz, done_at timestamptz, ip text, unique (organization_id, id))`, índice único parcial `(organization_id, account_id) where status = 'OPEN'` (guarda de corrida, R5), RLS `organization_scope` com `force`, e `revoke delete` para o papel de execução, como `V49__portal_request.sql`. A mesma migração recria `notification_type_check` com `DATA_DELETION_REQUEST` (lista de `V81__payment_online.sql`). Sem coluna de dado pessoal: nome, CPF e e-mail ficam nas tabelas de origem e a solicitação guarda só ids. Seed `infra/seed/32-pedido-exclusao.sql` (próximo número livre) com um pedido aberto de conta fictícia, `on conflict do nothing`.
- API: `GET /api/v1/portal/account-deletion` devolve `{ organizations: [{ organizationId, name, activeModalities (bool), openDebtCents, request: { requestedAt, dueAt } | null }] }`; a frase de cada caso é montada no front. `POST /api/v1/portal/account-deletion` recebe `{ confirmation, password, code? }` e devolve 201 `{ requests: [{ organizationId, name, requestedAt, dueAt }] }`. Erros: 400 (`confirmation` diferente de "EXCLUIR" depois de `strip`, `password` vazia; sem organização ligada também é 409 `CONFLICT`), 401 (`INVALID_CREDENTIALS`, `INVALID_TWO_FACTOR_CODE`), 403, 409 `REQUEST_ALREADY_OPEN`, 429. Quem chama: sessão com vínculo ativo de Aluno ou Responsável, sem id na rota.
- Interface: nova aba `privacidade` no portal de `AccountPage` (hoje tirada pelo filtro `portal ? ... : TABS`), com cartão "Excluir minha conta" e a janela do canvas `PortalExcluir` (tabela Academia / O que acontece, resumo, campo "Digite EXCLUIR", "Sua senha", "Código de duas etapas" só com `session.twoFactor.enabled`, botões "Cancelar" e "Pedir exclusão"). Depois do 201 o cartão passa a mostrar "Pedido enviado" com o prazo, sem o botão. Quatro estados no cartão. O PrivacyTab da gestão não muda.
- Segurança: sessão só da própria conta; papel conferido no servidor (`who.role()` Aluno ou Responsável); senha e código por `TwoFactorService.confirm` (trava RN-ACE-10); CSRF no POST; leitura por organização dentro de `OrganizationTransactions` (RLS) e a lista de organizações por `AccountTransactions.forAccount`; auditoria sem senha, código nem dado pessoal; `ip` guardado na solicitação como em `portal_request`; notificação sem dado pessoal. A confirmação "EXCLUIR" e a senha nunca vão para log.
- Arquivos, a criar (back-end): `student/PortalAccountDeletion.java` (serviço: `preview(who)` e `request(who, input, ip)`), `student/PortalAccountDeletionController.java`, `V91__account_deletion_request.sql`, `infra/seed/32-pedido-exclusao.sql`, `PortalAccountDeletionIT.java` e `PortalAccountDeletionAccessIT.java` (em `backend/src/test/java/br/com/ctcore/student`, no molde de `PortalRequestBase`). A alterar: `identity/TwoFactorService.java` (`confirm` passa a `public`), `notification/NotificationType.java` (`DATA_DELETION_REQUEST(Audience.COORDINATORS, false)`), `docs/openapi.yaml` (rotas e esquemas, ao lado de `/portal/shell`), `docs/especificacao/13-comunicacao-e-notificacoes.md` só se a lista de tipos pedir o código (o texto já cita "pedido de exclusão de dados").
- Arquivos, a criar (front-end): `frontend/src/features/account/DeleteAccountCard.tsx`, `DeleteAccountDialog.tsx`, `useAccountDeletion.ts`, com `DeleteAccountCard.test.tsx`; `frontend/e2e/portal-excluir-conta.spec.ts`. A alterar: `AccountPage.tsx` (aba `privacidade` no portal), `PrivacyTab.tsx` (comentário e ramo do portal), `features/notifications/useNotifications.ts`, `notificationActions.ts` (destino e ícone), `i18n/pt-BR.json` (`account.deletion.*` e `notifications.types.DATA_DELETION_REQUEST`), `mocks/handlers.ts` (as duas rotas, com os cenários 201, 400, 401, 409 e vazio), `mocks/account.msw.test.ts`, `AccountPage.test.tsx` e `frontend/visual/casos.ts` (`conta-aluno-privacidade` muda; casos novos `conta-aluno-excluir` e `conta-aluno-excluir-celular`).
- Reuso: `Notifications.publish` (depois do commit, como `PortalRequests.publish`); `OrganizationTransactions` e `AccountTransactions.forAccount`; `PortalShell.LINKED` (aluno da conta ou filho do Responsável), hoje package-private, por isso o serviço fica no pacote `student`; `AuditService`/`AuditEntry` com `AuditActor.Type.ACCOUNT` como em `PortalRequests`; `Modal`, `Card`, `ForbiddenState`, `useToast`, `useTabParam`; `session.twoFactor.enabled` no front; `useFormErrors`.
- Riscos: (1) o portal não tem aba Privacidade hoje e o #117 também a quer; o #117 é do mesmo módulo e não roda junto, mas quem chegar depois só acrescenta o cartão dele. (2) Mudar o número de abas do portal altera as referências visuais das telas de Minha conta do Aluno. (3) A mudança de `confirm` para `public` abre a conferência de senha a outros pacotes: usar só aqui. (4) Se a `dev` ganhar migração ou seed com o mesmo número, renumerar o nosso (`numeracao.sh`). (5) `PortalShell.LINKED` precisa servir para uma conta em organização que não é a da sessão: o serviço troca de organização por `OrganizationTransactions`, e o IT cobre isso.

## 5. Tarefas

<!-- Só as tarefas usam caixa de marcar neste arquivo: é por elas que o `maestro` sabe o que falta construir. -->

Etapa 1: back-end e contrato.

- [x] T1: migração `V91` (tabela, índice único parcial, RLS, sem DELETE, `notification_type_check`), seed e o tipo `DATA_DELETION_REQUEST` em `NotificationType` — não cobre critério: base dos demais, sem regra própria; o RLS e o índice são provados em T3 (CA7, CA10) — prova: `./backend/mvnw -f backend/pom.xml test -Dtest=NotificationTypeTest` (se não existir, o que a construção achar mais próximo) e `bash infra/scripts/numeracao.sh`
- [x] T2: `PortalAccountDeletion.preview` e `request` (organizações ligadas, situação por organização, confirmação, senha e código, tudo ou nada, repetição, auditoria, publicação depois do commit) e o controller — cobre CA1, CA2, CA3, CA4, CA5, CA6, CA7, CA8 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=PortalAccountDeletionIT -Djacoco.skip=true`
- [x] T3: testes de acesso e isolamento: papéis, sem sessão, CSRF, duas pessoas e duas organizações, RLS e sem DELETE, envios simultâneos — cobre CA7 (corrida), CA9, CA10 — prova: mesmo comando com `-Dit.test=PortalAccountDeletionAccessIT`
- [x] T4: OpenAPI das duas rotas e dos esquemas (`AccountDeletionPreview`, `AccountDeletionInput`, `AccountDeletionResult`) — cobre CA14 (contrato) — prova: `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest'`

Etapa 2: front-end.

- [x] T5: `useAccountDeletion`, handlers MSW das duas rotas e `account.msw.test.ts` — cobre CA14 (MSW) — prova: `npx vitest run src/mocks/account.msw.test.ts` (de dentro de `frontend/`)
- [x] T6: aba Privacidade do portal, cartão e janela com os quatro estados, campo de código só com duas etapas, textos em `pt-BR.json` — cobre CA5, CA6 (lado da tela), CA11, CA12 — prova: `npx vitest run src/features/account/DeleteAccountCard.test.tsx src/features/account/AccountPage.test.tsx`
- [x] T7: tipo no sino (texto, ícone, destino) e o cenário do sino no MSW — cobre CA14 (sino) — prova: `npx vitest run src/features/notifications`
- [x] T8: e2e da aba abrindo dentro da moldura, com o pedido completo, axe nos dois temas e 360 px; casos visuais `conta-aluno-excluir` e `conta-aluno-excluir-celular` e referências regeradas só das telas de Minha conta do Aluno (`conta-aluno-*`) — cobre CA11, CA12, CA13 — prova: `npm run e2e -- e2e/portal-excluir-conta.spec.ts` e `npm run test:visual:docker -- --update-snapshots -g "conta-aluno" --workers=2`
- [x] T9: testes que o front exige do padrão (`shell.test.ts`, `noInternalAnchors.test.ts`, `routePattern.test.ts`, `baseComponentClasses.test.ts`, `telasCanvas`, `tokens`) sobre os arquivos novos — não cobre critério: o AGENTS.md pede "segue o padrão de rotas e telas" e a memória do projeto manda rodar esses testes na construção — prova: `npx vitest related src/features/account/DeleteAccountCard.tsx src/features/account/DeleteAccountDialog.tsx src/features/account/AccountPage.tsx --run`

## 6. Decisões

- D1 (muda o comportamento): a aba Privacidade passa a existir no portal, só com "Excluir minha conta", porque o cartão do canvas fica nela (RF-ACE-04). "Baixar meus dados" continua com o #117 (RNF-57). Alternativa descartada: pôr o cartão em Segurança, como o canvas `PortalConta` desenha; a especificação da aba (RF-ACE-04) vence o canvas, que é histórico.
- D2 (muda o comportamento): "organização ligada à conta" é a organização com vínculo `ACTIVE` ou `ENDED` de Aluno ou Responsável e ao menos uma ficha ligada, pois o ex-aluno também guarda dado e pode pedir; `PENDING`, Professor e gestão ficam de fora (RN-LGP-05 fala de aluno). A conta só de Professor vê "sem dado de aluno" e não tem o botão. Alternativa descartada: mandar também às organizações onde só há vínculo de gestão ou Professor, pois não há o que anonimizar ali e o #120 trata aluno.
- D3 (muda o comportamento): o pedido cobre todas as fichas ligadas à conta na organização: a própria do Aluno e as dos filhos do Responsável (RN-LGP-03, o Responsável age pelo menor). A solicitação é por organização e conta, não por ficha; qual ficha pode ser anonimizada é regra do #120. Alternativa descartada: uma solicitação por ficha, que multiplicaria o que o Coordenador vê sem mudar o que ele decide.
- D4: "em aberto" são cobranças `OPEN` ou `IN_REVIEW`, vencidas ou não, de qualquer ficha ligada; "modalidade ativa" é `enrollment_modality.status = 'ACTIVE'`. É o que o canvas mostra ("R$ 500,00 em aberto") e dispensa relógio e fuso. O pedido é aceito mesmo com ativa ou débito: a frase só avisa que a academia precisa acertar antes (RN-LGP-05, "só é possível anonimizar..." é regra da hora de anonimizar). Alternativa descartada: recusar o pedido enquanto houver débito, o que tira da pessoa o direito de pedir e esconde o pedido da academia.
- D5: senha (e código, se há duas etapas) por `TwoFactorService.confirm`, em vez de criar uma "ação crítica" nova com token de 5 minutos: o canvas pede só a senha na própria janela e a lista da RN-ACE-21 é fechada. Não mudo a RN-ACE-21. Alternativa descartada: `reauthToken` em duas chamadas, que muda a regra e o canvas.
- D6: prazo guardado como instante (`due_at = requested_at + 15 dias`), não como data, para não depender de fuso; a tela formata no navegador. O #119 mostra "faltam N dias" a partir dele.
- D7: sem cancelar o pedido e sem renovar prazo: pedido repetido é 409 (ou cria só a organização que falta). Alternativa descartada: reabrir o pedido, que reiniciaria o prazo sem a academia ter agido.
- D8 (muda o comportamento): a notificação vai aos Coordenadores da organização (a organização é a controladora dos dados, `03`), não é urgente (a RN-NOT-02 lista só encerramento, Mercado Pago e assinatura) e leva ao Início até o #119. Alternativa descartada: Administradores da unidade, que não decidem sobre dado pessoal da organização, e e-mail na hora, que contrariaria a RN-NOT-02.
- D9: não há chave "recurso liberado aos poucos" por organização, porque é obrigação da LGPD e não pode ficar desligada; "Notas de versão" não existe ainda (Novidades é da #175), então nada a atualizar.
- Suposição: `TwoFactorService.confirm` pode ficar `public`; se a construção achar que abre demais, cria uma fachada pública pequena em `identity` e o resto não muda.
- Suposição: o cartão do canvas `PortalConta` ("Excluir minha conta" + botão) e a janela `PortalExcluir` valem como desenho; os textos finais vêm de `pt-BR.json`.
- Suposição: o Responsável só com vínculo e sem filho ainda cadastrado na organização cai em "sem dado de aluno" naquela organização (nenhuma ficha ligada). Se o dono quiser pedir mesmo assim, é só incluir a organização sem exigir ficha.

## Construção

Etapa 1 (back-end e contrato) e etapa 2 (front-end) feitas num commit só no fim, pela entrega; nenhum commit foi feito pela construção.

- T1 — arquivos: `backend/src/main/resources/db/migration/V92__account_deletion_request.sql` (era V91, renumerada na correção da entrega), `infra/seed/32-pedido-exclusao.sql`, `notification/NotificationType.java` — prova: `bash infra/scripts/numeracao.sh` → "Numeração sem repetição"; não existe `NotificationTypeTest`; o tipo novo e a restrição `notification_type_check` são provados pelo `PortalAccountDeletionIT` (a notificação é gravada) e pelo contrato (T4)
- T2 — arquivos: `student/PortalAccountDeletion.java`, `student/PortalAccountDeletionController.java`, `student/PortalAccountDeletionBase.java`, `student/PortalAccountDeletionIT.java`, `identity/TwoFactorService.java` (`confirm` pública), `student/PortalShell.java` (`LINKED` do pacote), `isolation/OrganizationScopeFilter.java` — prova: `./backend/mvnw -f backend/pom.xml -q verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=PortalAccountDeletionIT -Djacoco.skip=true` → 7 testes, 0 falhas (rodado de novo no fim, depois da última mudança do código)
- T3 — arquivos: `student/PortalAccountDeletionAccessIT.java` — prova: mesmo comando com `-Dit.test=PortalAccountDeletionAccessIT` → 4 testes, 0 falhas
- T4 — arquivos: `docs/openapi.yaml` (rotas, três esquemas e `DATA_DELETION_REQUEST` em `NotificationType`) — prova: `./backend/mvnw -f backend/pom.xml -q test -Dtest=OpenApiContractTest,ContractRoutesTest -Djacoco.skip=true` → exit 0
- T5 — arquivos: `features/account/useAccountDeletion.ts`, `mocks/handlers.ts`, `mocks/account.msw.test.ts` — prova: `npx vitest run src/mocks/account.msw.test.ts` → 16 de 16 (4 novos)
- T6 — arquivos: `features/account/DeleteAccountCard.tsx`, `DeleteAccountDialog.tsx`, `DeleteAccountCard.test.tsx`, `AccountPage.tsx`, `PrivacyTab.tsx`, `AccountPage.test.tsx`, `i18n/pt-BR.json` (`account.deletion.*`) — prova: `npx vitest run src/features/account/DeleteAccountCard.test.tsx src/features/account/AccountPage.test.tsx` → passou (14 novos no cartão e na janela, axe nos dois temas; o describe "Privacidade no portal (RNF-57)" virou o positivo da issue 118 e a aba do portal passou de 3 para 4)
- T7 — arquivos: `notifications/useNotifications.ts`, `notificationActions.ts`, `NotificationPanel.test.tsx`, `routes.test.ts`, `test/routePattern.test.ts`, `mocks/handlers.ts` (o pedido grava o aviso no sino) , `i18n/pt-BR.json` (`notifications.types.DATA_DELETION_REQUEST`) — prova: `npx vitest run src/features/account src/features/notifications src/mocks/account.msw.test.ts src/routes.test.ts src/test/routePattern.test.ts` → 11 arquivos, 230 testes, 0 falhas
- T8 — arquivos: `frontend/e2e/portal-excluir-conta.spec.ts`, `visual/casos.ts` (`conta-aluno-excluir`, `conta-aluno-excluir-celular`), `visual/telas.visual.ts` (o marcador de espera de "/conta" ganhou "Excluir minha conta") — prova: `npm run e2e -- e2e/portal-excluir-conta.spec.ts` → 4 de 4 (360 e 1024 px, claro e escuro, axe, sem rolagem lateral, dentro da moldura do portal); `npm run test:visual:docker -- --update-snapshots -g "conta-aluno" --workers=2` → 28 de 28 (a primeira rodada falhou nos 12 casos de Privacidade e da janela só porque o teste visual esperava um texto conhecido; corrigido o marcador)
- T9 — prova: `npx vitest related src/features/account/DeleteAccountCard.tsx src/features/account/DeleteAccountDialog.tsx src/features/account/AccountPage.tsx --run` → 82 arquivos, 1522 de 1523 (a falha foi um `findByText` de 1 s do estado "sem permissão" do cartão, sob carga de 82 arquivos em paralelo; o arquivo sozinho passou 3 de 3 vezes, 14 de 14); `shell.test.ts`, `telasCanvas*`, `tokens.test.ts`, `baseComponentClasses.test.ts`, `noInternalAnchors.test.ts`, `routePattern.test.ts` → 10 arquivos, 633 testes verdes. `npm run lint` e `npm run typecheck` limpos.

Testes do item: back-end `PortalAccountDeletionIT` (7) e `PortalAccountDeletionAccessIT` (4), `OpenApiContractTest` e `ContractRoutesTest`; front-end `DeleteAccountCard.test.tsx` (14), `account.msw.test.ts` (+4), `AccountPage.test.tsx` (ajustado), `NotificationPanel.test.tsx` (+1), `portal-excluir-conta.spec.ts` (4). Contagem de arquivos contáveis do item: 24 (código, testes e i18n, sem imagens do visual).
Não cobertos por teste: (a) a falha de `Notifications.publish` depois do commit mantendo o 201 (CA8): `Notifications` engole a exceção por desenho e não há teste de falha injetada; (b) o caminho feliz das duas etapas com código TOTP válido no back-end (`Totp` é do pacote `identity`); só o 401 sem código é provado, e o front prova o envio do código com o MSW.
Desvios:
- O desenho pedia `OrganizationTransactions`. O pedido cruza organizações numa transação só (tudo ou nada) e `OrganizationTransactions` não troca de organização dentro da transação; por isso a rota `/api/v1/portal/account-deletion` fica fora do `OrganizationScopeFilter` (como `/auth/*`) e o serviço roda em `AccountTransactions.forAccount`, trocando a organização a cada passo com `set_config(app.organization_id, …)` e `OrganizationContext.open(ScopedAudit.system(org))`. O RLS continua valendo (provado no AccessIT, que lê e escreve sob o papel operacional).
- `PortalShell.LINKED` passou de `private` para do pacote e `TwoFactorService.confirm` de do pacote para `public` (a suposição da seção 6 previa isso).
- `NotificationTypeTest` não existe; ver T1.
- No MSW, "vazio" é a conta `reduzido@exemplo.com` (lista de academias vazia e 409 `CONFLICT` no pedido); as demais têm uma academia (Academia Alfa).
- A aba Privacidade do portal só tem o cartão de exclusão: "Baixar meus dados" do portal fica para a issue 117 (RNF-57).
Referências visuais: regeradas só as de Minha conta do Aluno, com `-g "conta-aluno"`: novas `conta-aluno-excluir` e `conta-aluno-excluir-celular` (1440 e 390, claro e escuro, 8 imagens); mudaram por causa da aba nova Privacidade no portal (a lista de abas ganhou um item): `conta-aluno` (1440 claro e escuro), `conta-aluno-pagina`, `conta-aluno-perfil` e `conta-aluno-notificacoes` (1440 e 390, claro e escuro) e `conta-aluno-privacidade` (1440 e 390, claro e escuro; agora mostra o cartão e antes caía no Perfil), 18 imagens alteradas no total. Nenhuma tela de outra área mudou.
Não é do item: nada.
Pedido de ajuste: nenhum.

## Verificação

### Rodada 1 — OK — 2026-12-15, estado f4d6faeb3b012fa1d90da9e7dc7822decdfcaffb

| Critério | Status | Evidência |
|---|---|---|
| CA1, CA2, CA3, CA4 | PASSOU | `PortalAccountDeletionIT` (7 testes): uma solicitação por organização, Responsável com dois filhos, vínculos de fora, frases por situação |
| CA5, CA6 | PASSOU | IT `validation` (400) e `credentials` (401, 429 na 5ª; 401 `INVALID_TWO_FACTOR_CODE` sem código); `DeleteAccountCard.test.tsx` (botão e código na tela). Caminho feliz com TOTP válido no back-end não testado (declarado na construção) |
| CA7 | PASSOU | IT `repeated` (409, só a que falta) e `AccessIT.concurrent` |
| CA8 | PASSOU | IT `oneRequestPerOrganization`: notificação só aos Coordenadores, `ref_type = deletion_request`, nenhuma para Administrador nem outra organização. Falha de `publish` mantendo o 201 sem teste, mas `Notifications.publish` engole `RuntimeException` (lido no código) |
| CA9, CA10 | PASSOU | `PortalAccountDeletionAccessIT` (4): papéis, sem sessão, CSRF, duas organizações, RLS e sem DELETE |
| CA11, CA12 | PASSOU | `AccountPage.test.tsx`, `DeleteAccountCard.test.tsx` (quatro estados, 409, 500, 403), `Modal.test.tsx` (Esc e foco); e2e 4 de 4 |
| CA13 | PASSOU | e2e a 360 e 1024 px, claro e escuro, axe e sem rolagem lateral |
| CA14 | PASSOU | `OpenApiContractTest` e `ContractRoutesTest` dentro de `mvnw test`; `account.msw.test.ts`; `NotificationPanel.test.tsx` |

Comandos:
- `numeracao.sh` OK; `mvnw verify -Dit.test=PortalAccountDeletionIT,PortalAccountDeletionAccessIT -Djacoco.skip=true` exit 0 (11 ITs)
- `mvnw test -Djacoco.skip=true`: 209 testes, 0 falhas
- front: `npm run lint`, `typecheck`, `build` exit 0; `npm test`: 341 arquivos, 3953 testes, 0 falhas
- `npm run e2e -- e2e/portal-excluir-conta.spec.ts`: 4 de 4
- `npm run test:visual:docker -- -g "conta-aluno" --workers=2` (sem `--update-snapshots`): 28 de 28
Instáveis: nenhum (a falha pontual da construção não reapareceu na suíte completa).
Achados:
- sugestão, código, `PortalAccountDeletionIT` — cobrir o 201 com `Notifications.publish` falhando e o caminho feliz com código TOTP válido, hoje só lidos no código
- sugestão, especificação, CA11 "o Professor não vê a aba" — o Professor é perfil de gestão no front (`MANAGEMENT_ROLES`) e vê a aba Privacidade com "Baixar meus dados", sem o cartão de exclusão; o texto do CA pode dizer "não vê o cartão"

### Rodada 2 — OK — 2026-12-15, estado 5400148ec01ef8506208417a7084af961789858e

Mudança desde a rodada 1 (`git diff f4d6faeb TREE`): só a consulta `pg_class` do `PortalAccountDeletionAccessIT` (por `oid = 'public.account_deletion_request'::regclass`), a mesclagem da `dev` (#975, `EnrollmentIT`) e arquivos de especificação. Nenhum código de produto nem front-end mudou; CA1 a CA14 mantidos da rodada 1, com CA9 e CA10 reconferidos.

| Critério | Status | Evidência |
|---|---|---|
| CA1 a CA8, CA11 a CA14 | PASSOU (mantido da rodada 1) | sem mudança de produto; `PortalAccountDeletionIT` 7 de 7 de novo |
| CA9, CA10 | PASSOU | `PortalAccountDeletionAccessIT` 4 de 4; a consulta de RLS agora é por `oid` do esquema `public`, a causa da falha do CI ("expected 1, actual 2") |

Comandos:
- `mvnw verify -Dit.test=PortalAccountDeletionAccessIT,PortalAccountDeletionIT -Djacoco.skip=true`: exit 0 (4 + 7 testes, 0 falhas)
- `mvnw test -Djacoco.skip=true`: exit 0, 209 testes, 0 falhas; `numeracao.sh` OK
- front-end não rodou de novo: nenhum arquivo do front mudou desde a rodada 1
Instáveis: nenhum
Achados:
- sugestão, código, `PortalAccountDeletionAccessIT` — a linha seguinte (`has_table_privilege('ctcore_app', 'account_deletion_request', 'DELETE')`) ainda usa nome sem esquema; funciona pelo `search_path`, mas `'public.account_deletion_request'` seria mais robusto
- (mantidas da rodada 1) cobertura de `Notifications.publish` falhando e de TOTP válido; texto do CA11

## Entrega

Resumo para o PR: a conta de Aluno e de Responsável pede a exclusão dos próprios dados em Minha conta › Privacidade (RF-LGP-02). A janela mostra, por organização ligada à conta, o que acontece (modalidade ativa e cobrança em aberto, ou prazo de 15 dias). Confirmar com "EXCLUIR", a senha e o código das duas etapas, quando existirem, cria uma solicitação por organização (`account_deletion_request`, prazo de 15 dias, RN-LGP-05), grava `account.deletion_requested` na auditoria e avisa os Coordenadores pelo sino (`DATA_DELETION_REQUEST`). Não anonimiza nada: isso é o #120.

Verificação: rodada 3 OK (estado `3c641755e8669cd44afd1f2ed9cf7ab1feb8437c`), critérios CA1 a CA14 passaram (CA7, CA9 e CA10 reconferidos sobre a `V92`). Regressão local da verificação (rodada 1): `mvnw test` 209 testes verdes; `npm test` 3953 verdes; lint, typecheck e build limpos; e2e 4 de 4; visual `conta-aluno` 28 de 28. Na rodada 3 não rodaram lint, typecheck, build, e2e nem visual: nenhum arquivo de front do item mudou desde a rodada 1.

Decisões que quem lê precisa saber: a aba Privacidade do portal passa a existir só com este cartão (D1); "Baixar meus dados" fica com o #117. A transação do pedido cruza organizações e roda em `AccountTransactions.forAccount`, fora do `OrganizationScopeFilter` (como `/auth/*`), com o RLS valendo (desvio registrado na construção). `TwoFactorService.confirm` e `PortalShell.LINKED` abriram para o pacote, não para o resto do código.

Limitações: o caminho feliz das duas etapas com TOTP válido no back-end e a falha de `Notifications.publish` com o 201 mantido não têm teste de back-end (ver "Não cobertos por teste" na construção). A sugestão de CA11 (Professor) fica como anotação; o texto do critério não muda neste PR.

Base: `origin/dev` não tinha commit além da branch na entrega (conferido com `git rev-list --count HEAD..origin/dev` = 0); a regressão local não foi repetida, conforme "Quem roda o quê".

Visual do CI e espera: registrados no comentário de merge do PR.

### Correção da entrega
- CI do PR 977 (`backend`, `mvnw verify`): `PortalAccountDeletionAccessIT.isolation:67` falhou com "expected 1, actual 2". Causa (produto, teste do item): a consulta ao `pg_class` filtrava só por `relname`, e no banco do CI há mais de um objeto com esse nome (outro IT cria outro esquema). Local só havia um, por isso o local não pegou. — arquivo: `backend/src/test/java/br/com/ctcore/student/PortalAccountDeletionAccessIT.java` (consulta por `oid = 'public.account_deletion_request'::regclass`) — prova: `mvnw verify -Dit.test=PortalAccountDeletionAccessIT,PortalAccountDeletionIT -Djacoco.skip=true` → exit 0
- CI pegou o que o local não pegou: consulta de catálogo sem esquema no IT do item.
- CI do PR 977 (`security`, `numeracao.sh`): a `dev` ganhou `V91__graduation_correction.sql` (#108) e o número 91 ficou repetido. Causa: ambiente (a base avançou). — arquivo: `backend/src/main/resources/db/migration/V92__account_deletion_request.sql` (renomeada de V91; o conteúdo já recria `notification_type_check` com todos os tipos do enum) — prova: `bash infra/scripts/numeracao.sh` → OK; `mvnw verify -Dit.test=PortalAccountDeletionIT,PortalAccountDeletionAccessIT -Djacoco.skip=true` → exit 0 (cópia velha em `target/classes` removida antes)
- CI pegou o que o local não pegou: número de migração repetido com a `dev` (a `dev` avançou depois da última mesclagem).

### Rodada 3 — OK — 2026-12-15, estado 3c641755e8669cd44afd1f2ed9cf7ab1feb8437c

Mudança desde a rodada 2 (`git diff 5400148e TREE`): mesclagem da `dev` (#108, só front-end de graduações e arquivos de outro item) e a renumeração da migração `V91` para `V92` (correção da entrega). Conferida a `V92`: mesmo conteúdo, e a lista de `notification_type_check` tem os 11 tipos da `V85` mais `DATA_DELETION_REQUEST` (12, igual ao enum); `V90` e `V91` da `dev` não mexem nessa restrição.

| Critério | Status | Evidência |
|---|---|---|
| CA1 a CA14 | PASSOU (mantido das rodadas 1 e 2) | código de produto do item inalterado; ITs rodaram de novo com a `V92` (migração aplicada pelo Flyway no Testcontainers) |
| CA7, CA9, CA10 (RLS, índice único, sem DELETE) | PASSOU | `PortalAccountDeletionIT` e `PortalAccountDeletionAccessIT` verdes sobre a `V92` |
| CA8 (notificação no tipo novo) | PASSOU | IT grava `DATA_DELETION_REQUEST` sem violar a restrição recriada |

Comandos:
- `bash infra/scripts/numeracao.sh`: OK (sem repetição)
- `mvnw verify -Dit.test=PortalAccountDeletionIT,PortalAccountDeletionAccessIT -Djacoco.skip=true`: exit 0
- `mvnw test -Djacoco.skip=true`: exit 0
- front (de `frontend/`): `vitest run src/features/account src/features/notifications src/features/students --maxWorkers=2`: 36 arquivos, 435 testes, 0 falhas; `vitest run src/mocks/account.msw.test.ts src/routes.test.ts src/test/routePattern.test.ts`: 3 arquivos, 82 testes, 0 falhas
- não rodou de novo: lint, typecheck, build, e2e e visual do item (nenhum arquivo do front do item mudou desde a rodada 2; o diff novo do front é do #108)
Instáveis: uma execução agrupada dos mesmos arquivos (39 arquivos juntos, com 2 workers) teve 1 falha de 517 que não reapareceu ao rodar os mesmos arquivos em dois grupos (435 e 82 testes, 0 falhas); o teste não foi identificado no log. Registrado como falha pontual sob carga, no mesmo padrão já anotado na construção (T9).
Achados:
- (mantidas das rodadas 1 e 2) sugestões: cobertura de `Notifications.publish` falhando e de TOTP válido; texto do CA11; consulta `has_table_privilege` com nome sem esquema
