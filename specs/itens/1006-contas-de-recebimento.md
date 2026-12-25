# 1006 — Contas de recebimento da organização: uma para todas as unidades ou uma por unidade, só o Coordenador conecta

Origem: issue #1006. Branch: `item/1006-contas-de-recebimento`.
Tempos: especificar 3 · construir 71 (3 rodadas) · verificar 122 (regressão 115) (3 rodadas) · entregar 3

## 1. Objetivo

A conta do Mercado Pago passa a ser da organização: o Coordenador conecta uma ou mais contas e cada unidade diz qual usa (a padrão, outra ou nenhuma). Assim uma academia com várias unidades conecta uma vez só, e só o Coordenador decide para onde vai o dinheiro. Tudo no simulador.

Fora do escopo: conexão real (OAuth, tokens, assinatura do webhook); renomear ou excluir conta; split; assistente de cadastro e "Primeiros passos"; "Precisa de atenção" no Início.

## 2. Requisitos

- R1: a conta de recebimento é da organização, com apelido; a primeira conectada vira a padrão e vale para toda unidade que não escolheu outra, inclusive as criadas depois (D1, D2).
- R2: cada unidade usa a conta padrão, outra conta conectada ou nenhuma ("Não usar pagamento online") (D4).
- R3: só o Coordenador lista, conecta, reconecta, desconecta (com senha), define a padrão e escolhe a conta de cada unidade; o Administrador recebe 403 e só vê a situação da conta das unidades dele; conta de outra organização responde 404, com isolamento também por RLS.
- R4: Configurações › Organização › Recebimento (aba só do Coordenador) lista as contas com apelido, situação, data, quem conectou e as unidades que usam cada uma, com Conectar conta, Reconectar, Desconectar e Usar como padrão (D3, D5).
- R5: desconectar mostra antes as unidades afetadas e quantos pagamentos estão pendentes.
- R6: Unidade › Recebimento troca o cartão de conexão pelo campo "Conta que recebe"; dia de vencimento, taxa de matrícula e chave Pix continuam ali (D6, D10).
- R7: cada tentativa de pagamento guarda a conta em que foi criada; trocar a conta da unidade vale só para os próximos pagamentos, e os anteriores são conferidos na conta de origem (D8, D13).
- R8: a porta `PaymentGateway` recebe a conta (da academia ou da plataforma) para criar, consultar e cancelar (D9).
- R9: conta caída (desconectada ou acesso expirado) põe todas as unidades que a usam em contingência (RN-PAG-17) e ninguém é bloqueado por atraso nelas (RN-PAG-18); unidade sem pagamento online bloqueia normalmente, sem faixa nem alerta (D6).
- R10: conta caída avisa o Coordenador, com "Reconectar", e o Administrador das unidades afetadas, só com "Fale com o Coordenador" (D7).
- R11: conectar, reconectar, desconectar, expirar, trocar a padrão e trocar a conta da unidade vão para a auditoria com antes e depois; a referência da conta nunca aparece em resposta, auditoria ou log.
- R12: a migração cria a conta correspondente de cada unidade hoje conectada ou com conexão perdida, mantendo situação, data e quem conectou (D2, D11).
- R13: especificação (`00`, `01`, `02`, `11`, `12`), decisão em `docs/auditoria/decisoes-canvas.md`, OpenAPI e MSW batem com o que foi implementado.

## 3. Critérios de aceite

- CA1 (R1, R2): dado uma organização com três unidades e uma conta, quando nenhuma unidade escolhe outra, então as três ficam `CONNECTED` com a mesma conta, e uma unidade criada depois também.
- CA2 (R1, R2): dado duas contas, quando uma unidade escolhe a segunda, então os pagamentos dela nascem nessa conta e os das outras na padrão.
- CA3 (R2, R9): dado uma unidade em "Não usar pagamento online", quando o aluno abre o financeiro, então não há "Pagar" online (422 `PAYMENT_ACCOUNT_NOT_CONNECTED` na API), a chave Pix da unidade aparece mesmo com a chave 17a desligada, sem o texto "O pagamento online está fora do ar", e o atraso além do prazo bloqueia o aluno; não há faixa nem notificação.
- CA4 (R2): dado uma conta desconectada ou expirada, quando o Coordenador a escolhe para uma unidade que não a usa, então 422; escolha `ACCOUNT` sem `accountId` também é 422.
- CA5 (R3): dado um Administrador ou Professor, quando chama qualquer rota de conta (listar, conectar, reconectar, desconectar, padrão, conta da unidade), então 403; dado o Coordenador de outra organização, conta ou unidade alheia responde 404 e a RLS não devolve a linha.
- CA6 (R4): dado o Coordenador, quando conecta com apelido vazio, com mais de 60 caracteres ou repetido (sem distinguir maiúsculas), então 422 no campo; com o provedor desligado, 503 e nada é gravado.
- CA7 (R4): dado a aba Recebimento, quando o Coordenador conecta a primeira conta, ela aparece como padrão; "Usar como padrão" em outra conta conectada move a marca e as unidades no padrão; em conta caída a ação não aparece (409 na API). O Administrador não vê a aba.
- CA8 (R4, R5): dado uma conta com unidades e pagamentos pendentes, quando o Coordenador clica em Desconectar, então a janela lista as unidades afetadas e a quantidade pendente antes de pedir a senha; sem o token de reautenticação, a API recusa e a conta continua conectada; desconectar conta já caída é 409.
- CA9 (R6): dado Unidade › Recebimento, então o Coordenador escolhe entre "Conta padrão da organização", as outras contas conectadas e "Não usar pagamento online" e salva; o Administrador vê a conta e a situação em texto, sem controle; com "Não usar", os interruptores de meios online e da chave 17a não aparecem.
- CA10 (R7): dado um pagamento pendente (boleto) criado na conta A, quando a unidade passa para a conta B e a conciliação roda, então ele é consultado em A e dá baixa; um novo "Pagar" das mesmas cobranças cancela o link vivo de A e cria outro em B.
- CA11 (R8): dado um link criado numa conta, quando é consultado ou cancelado com outra, então o simulador não o encontra; fatura da assinatura e primeira fatura do cadastro usam a conta da plataforma.
- CA12 (R9): dado uma conta usada por duas unidades, quando ela cai, então as duas escondem o pagamento online e ninguém é bloqueado nelas; unidades de outra conta não mudam.
- CA13 (R10): dado a queda de uma conta, então há notificação `MP_DISCONNECTED` por unidade afetada para o Coordenador e os Administradores dela; a faixa vermelha do Coordenador leva a Organização › Recebimento com "Reconectar", a do Administrador diz "Fale com o Coordenador" sem link.
- CA14 (R11): dado cada ação de conta, então há um registro de auditoria com antes e depois (apelido, situação ou escolha), e nenhuma resposta, registro ou log contém a referência.
- CA15 (R12): dado um banco na V127 com unidades conectada, desconectada, expirada e nunca conectada, quando migra, então as três primeiras apontam para contas próprias com a mesma situação, data e autor, a conectada mais antiga é a padrão, a nunca conectada segue a padrão e as tentativas existentes recebem a conta da unidade.
- CA16 (R13, R3): o teste de contrato passa, o `SeedDataIT` passa e o painel da plataforma ignora as unidades sem pagamento online ao calcular a situação.
- CA17 (R4, R6, R10): as telas têm carregando, vazio (nenhuma conta, com "Conectar conta"), erro e sem permissão, cabem em 360 px e passam no axe nos dois temas.

## 4. Plano técnico

- Dados (migração `V128__payment_accounts.sql`, ou o próximo número livre):
  - `payment_account` (id, organization_id, nickname, reference, lost_reason `DISCONNECTED|TOKEN_EXPIRED`, status_at, connected_by, is_default, created_at). Checks: `(reference is null) = (lost_reason is not null)`; apelido de 1 a 60. Únicos: `(organization_id, lower(nickname))` e um `is_default` por organização. RLS e grants no padrão de `V127__checkout_pro.sql`.
  - `unit_settings`: `payment_account_id` (FK composta com organization_id, nula = padrão) e `payment_online_disabled` (false); check de que não vêm os dois.
  - `payment_attempt.payment_account_id`, preenchido pela unidade nas linhas existentes.
  - View `unit_payment_account` com `security_invoker = true`: unit_id, organization_id, choice (`DEFAULT|ACCOUNT|NONE`), account_id efetiva, nickname, state (`CONNECTED|NOT_CONNECTED|DISCONNECTED|TOKEN_EXPIRED|NOT_USED`), status_at, connected_by. É o único lugar que resolve a conta de uma unidade.
  - Copia os dados e apaga `payment_account_reference`, `payment_lost_reason`, `payment_status_at` e `payment_connected_by`.
  - Recria `platform_organization_rows` (V97) sem contar unidades `NOT_USED` e `platform_organization_detail` (V102) usando a view (`NOT_USED` sai como `NOT_CONNECTED`).
- Trocas pela view (hoje leem as colunas antigas): `billing/Charges.java` (condição de bloqueio), `billing/OverdueCharges.java`, `billing/ReminderJob.java` — bloqueia quando state é `CONNECTED` ou `NOT_USED`; `payment/PaymentAttempts.methods`, `payment/PortalPayments` (opção online), `payment/PaymentProofs.charge` (chave mostrada com `CONNECTED`, `NOT_USED` ou 17a ligada), `payment/PaymentReconciliation.run` (conta da tentativa, não da unidade), `organization/UnitSettings` (`SELECT`, `mine`, `account()`, enum `PaymentAccount` ganha `NOT_USED`).
- Porta: `integration/PaymentGateway` ganha `record Account(UUID id, String reference)` e a constante da plataforma; `createCheckout`, `cancelCheckout`, `consult` e `paymentsOf` recebem a `Account`; `connectAccount(UUID accountId)`. `SimulatedPaymentGateway` guarda a conta no link e recusa consulta ou cancelamento por outro id de conta (comparar o id, não a referência, para reconectar continuar achando). Chamadores: `PaymentAttempts.start/prepare` (grava a conta; só reaproveita link vivo da mesma conta), `PaymentConfirmations.within`, `PaymentNotices.receive`, `PaymentWebhookController` (corpo com `account` opcional; ausente = plataforma; o dono da conta vem de função `security definer` no padrão de `payment_reference_owner`), `SimulatorController`, `subscription/InvoicePayments`, `signup/SignupFirstInvoice`.
- API (`payment/PaymentAccounts`, evolução de `PaymentConnections`, e `PaymentAccountController` no lugar de `PaymentConnectionController`); só Coordenador:
  - `GET /api/v1/payment-accounts`: `[{id, nickname, status, statusAt, connectedBy, isDefault, units:[{id,name}], pendingPayments}]`. Pendente = tentativa da conta `CREATED` não vencida ou com boleto `PENDING`.
  - `POST /api/v1/payment-accounts` `{nickname}` (201; 422; 503).
  - `POST /api/v1/payment-accounts/{id}/connection` (reconectar; 503).
  - `DELETE /api/v1/payment-accounts/{id}/connection` (reautenticação como hoje, `DISCONNECT_MERCADO_PAGO`; 204; 409).
  - `PUT /api/v1/payment-accounts/{id}/default` (409 se caída).
  - `PUT /api/v1/units/{id}/payment-account` `{choice, accountId?}` (404; 422).
  - Saem `POST` e `DELETE /api/v1/units/{id}/payment-account`. `settings` da unidade ganha `paymentChoice`, `paymentAccountId` e `paymentAccountName` (só leitura); os três enums de situação ganham `NOT_USED` onde a unidade aparece. `Instructions` e `BatchInstructions` do comprovante ganham `onlineUsed`. Tudo em `docs/openapi.yaml`.
  - `expire(organizationId, accountId)` continua como operação interna.
  - Auditoria: `payment_account.connected|reconnected|disconnected|expired|default_changed` e `unit.payment_account_changed`.
  - Notificação: `lose` publica `MP_DISCONNECTED` uma vez por unidade cuja conta efetiva é a que caiu; texto em `messages.properties` diz que quem reconecta é o Coordenador, em Configurações › Organização › Recebimento.
- Interface:
  - `features/organization/OrganizationSettingsPage.tsx`: aba `recebimento` só para o Coordenador; a criar `PaymentAccountsTab.tsx` (lista, janela "Conectar conta" com apelido, janela de desconexão com unidades e pendentes, depois `ReauthDialog`) e `usePaymentAccounts.ts`.
  - `features/units`: `PaymentConnectionCard.tsx` (e teste) sai; a criar `UnitPaymentAccountCard.tsx` (select e "Salvar conta" para o Coordenador; texto para o Administrador; conta caída mostra "Reconectar" com link para a aba da organização, ou "Fale com o Coordenador"). `UnitPaymentsTab.tsx` (esconde meios online e 17a em `NOT_USED`; "Enquanto estiver desconectado" não aparece em `NOT_USED`), `UnitSettingsPage.tsx`, `useUnitSettings.ts`, `unitTabKit.tsx`, `paymentConnectionEvents.ts` reaproveitado, `PaymentBanners.tsx` (texto e link por perfil).
  - `features/portal/PixProofDialog.tsx`: sem o aviso "fora do ar" quando `onlineUsed` é falso.
  - `i18n/pt-BR.json`, `mocks/handlers.ts` (contas no MSW).
  - Componentes da vitrine (Card, Badge, Field/Select, diálogo); nenhuma classe de cor ou espaçamento nova em componente base. Aba em `?aba=recebimento` (RNF-56).
- Segurança: permissão no servidor em toda rota; RLS na tabela nova e view `security_invoker`; referência nunca em DTO, auditoria nem log; webhook público com `account` desconhecido não faz nada e não revela existência.
- Telas que este item pode mudar:
  - Configurações › Organização: aba nova Recebimento; a barra de abas muda em todos os casos visuais da tela do Coordenador.
  - Configurações › Unidades › [unidade] › Recebimento (conectada, desconectada, expirada e Administrador).
  - Faixa vermelha da gestão (casos com conta caída).
  - Portal: janela do Pix na chave (só na unidade sem pagamento online).
- Reuso: `PaymentConnections` (auditoria, reautenticação, notificação), `CriticalActionGuard`, `ReauthDialog`, `useTabParam`, `payment_reference_owner` como modelo da função por id.
- Riscos: cerca de 25 testes gravam `payment_account_reference` direto (`PaymentOnlineBase`, `PaymentConnectionBase`, `PortalPaymentBase`, `BlockBase`, `SubscriptionBase`, `PlatformBase`, ITs de `billing`, `home`, `organization`, `student`): passam a usar um ajudante de teste único que cria a conta; a busca por `payment_account_reference` em `backend/src/test` e `infra/seed` tem de terminar só com o teste de migração. Seed `infra/seed/29-pagamentos-unidade.sql` precisa criar contas, e `28`/`41` apontar a tentativa. Outro item pode tomar o número V128 (renumerar).
- Arquivo de contagem: estimativa de mais de 50 arquivos contáveis; só medida.

## 5. Tarefas

Etapa 1: modelo, porta e servidor sem mudar o contrato das telas.

- [x] T1: especificação e decisão (RN-PAG-01, 01a, 02, 17, 18; RF-PAG-01; RF-ORG-01 e 04 e a tabela de configurações; matriz em `02`; `00`; RN-INA-02; item novo em `decisoes-canvas.md`) — não cobre critério: a regra muda antes do código (R13) — prova: `git diff --stat docs/especificacao docs/auditoria`
- [x] T2: migração V128 com a view e as funções da plataforma, trocas pelas consultas na view, seeds e ajudante de teste — cobre CA1, CA15, CA16 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false "-Dit.test=PaymentAccountMigrationIT,PaymentAccountSchemaIT,SeedDataIT,PlatformOrganizationsRiskIT,OverdueBlockJobIT" -Djacoco.skip=true`
- [x] T3: porta com `Account`, tentativa com conta, confirmação, conciliação, webhook e simulador; portal e comprovante em `NOT_USED` — cobre CA2, CA3, CA10, CA11 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=SimulatedPaymentGatewayTest -Dsurefire.failIfNoSpecifiedTests=false "-Dit.test=PaymentAttemptsIT,PaymentReconciliationIT,PaymentWebhookIT,PortalPaymentsIT,PaymentProofsIT" -Djacoco.skip=true`

Etapa 2: rotas e regras de conta.

- [x] T4: `PaymentAccounts`, controller, rotas, permissão, auditoria, notificação por unidade e OpenAPI (substitui os ITs de conexão) — cobre CA4, CA5, CA6, CA8, CA12, CA13, CA14, CA16 — prova: `./backend/mvnw -f backend/pom.xml verify "-Dtest=OpenApiContractTest,ContractRoutesTest" -Dsurefire.failIfNoSpecifiedTests=false "-Dit.test=PaymentAccountsIT,PaymentAccountRouteIT" -Djacoco.skip=true`

Etapa 3: telas e MSW.

- [x] T5: aba Organização › Recebimento, com os quatro estados, e MSW — cobre CA7, CA8, CA17 — prova (em `frontend/`): `npx vitest run src/features/organization`
- [x] T6: "Conta que recebe" na unidade, faixa por perfil e janela do Pix no portal — cobre CA3, CA9, CA13 — prova (em `frontend/`): `npx vitest run src/features/units src/features/portal/PixProofDialog src/features/permissions/ManagementShell`
- [x] T7: e2e das duas telas (dentro da moldura, 360 px, axe nos dois temas), casos visuais da aba nova e regeração só das referências das telas listadas — cobre CA17 — prova (em `frontend/`): `npm run e2e:full -- organizacao configuracao-unidade` e `npm run test:visual:docker -- --update-snapshots -g "configuracoes" --workers=2`

## 6. Decisões

- D1 (muda o comportamento): unidade que nunca escolheu segue a padrão; organização sem conta nenhuma deixa a unidade "não conectada" e o bloqueio por atraso continua suspenso, como hoje. Só "Não usar pagamento online" volta a bloquear sem conta. Alternativa: tratar organização sem conta como "não usa" e passar a bloquear sem ninguém ter escolhido.
- D2 (muda o comportamento): o apelido é obrigatório, até 60 caracteres e único na organização, digitado ao conectar; na migração é o nome da unidade (com número se repetir). Alternativa: apelido automático "Conta 1", que não diz qual é qual.
- D3 (muda o comportamento): conta não é excluída nem renomeada; a caída fica na lista (a issue não pede essas ações). Alternativa: botão Excluir, que deixaria pagamentos sem a conta de origem.
- D4 (muda o comportamento): a unidade só pode passar para conta conectada.
- D5 (muda o comportamento): desconectar a conta padrão não elege outra; as unidades no padrão entram em contingência até o Coordenador reconectar ou usar outra como padrão. Alternativa: eleger sozinho, que mudaria o destino do dinheiro sem ninguém mandar.
- D6 (muda o comportamento): sem pagamento online, a chave Pix aparece sempre que preenchida, e os interruptores de meios e da chave 17a somem (só valem para quem usa online, RNF-57).
- D7 (muda o comportamento): o aviso é um por unidade afetada (mecanismo atual), então o Coordenador recebe um por unidade, com o nome dela; conta sem unidade não avisa. Alternativa: aviso único, que exigiria um público novo de notificação.
- D8 (muda o comportamento): depois de trocar a conta, o próximo "Pagar" cancela o link vivo da conta antiga; o que já foi pago ou o boleto gerado nele continua sendo conferido lá.
- D9: o webhook passa a levar `account` (id interno), porque a porta consulta por conta; na conexão real o adaptador o coloca no endereço registrado.
- D10: a conta da unidade tem rota e botão próprios, fora do formulário da unidade, que o Administrador também salva. Alternativa: campo no `PATCH`, com 403 por campo.
- D11 (muda o comportamento): na migração, unidade nunca conectada passa a receber pela conta padrão se a organização tiver uma (RN-PAG-01); só há dado fictício.
- D12: o item ganha `módulo: portal` (janela do Pix na chave).
- D13 (muda o comportamento): tentativa de conta caída não é consultada pela conciliação até reconectar, como hoje.
- Suposição: o Mercado Pago real permite identificar a conta no endereço do webhook e reconectar mantém o mesmo recebedor; se não, o adaptador real (#179 e afins) precisa guardar o identificador do recebedor.

## Construção

Etapas 1 (T1 a T3), 2 (T4) e 3 (T5 a T7) feitas.

- T1 — arquivos: `docs/especificacao/00`, `01`, `02`, `11`, `12`, `docs/auditoria/decisoes-canvas.md` — prova: `git diff --stat docs/especificacao docs/auditoria` → 6 arquivos.
- T2 — arquivos: `V128__payment_accounts.sql`, `billing/Charges` (`canBlock`), `OverdueCharges`, `ReminderJob`, `organization/UnitSettings`, `payment/PaymentConnections`, seeds `29` e `41`, `db/AccountFixtures` (ajudante de teste) e os testes que gravavam as colunas antigas — prova: `verify -Dit.test=PaymentAccountMigrationIT,PaymentAccountSchemaIT,SeedDataIT,PlatformOrganization*IT,OverdueBlockJobIT` (dentro do lote abaixo) → passou.
- T3 — arquivos: `integration/PaymentGateway`, `IntegrationConfig`, `SimulatedPaymentGateway`, `payment/PaymentAttempts`, `PaymentConfirmations`, `PaymentReconciliation`, `PaymentNotices`, `PaymentWebhookController`, `SimulatorController`, `PortalPayments`, `PaymentProofs`, `subscription/InvoicePayments`, `signup/SignupFirstInvoice`, `docs/openapi.yaml` (`account` do aviso e `NOT_USED`); teste novo `PaymentAccountSwitchIT` — prova: lotes abaixo → passou.
- T4 — arquivos: `payment/PaymentAccounts` e `PaymentAccountController` (saem `PaymentConnections` e `PaymentConnectionController`), `organization/UnitSettings` (`paymentChoice`, `paymentAccountId`, `paymentAccountName`), `payment/PaymentProofs` (`onlineUsed`), `messages.properties`, `docs/openapi.yaml`, `mocks/handlers.ts` (só os campos novos); testes `PaymentAccountRouteIT`, `PaymentAccountAlertsIT` e `PaymentAccountBase` no lugar dos de conexão, `UnitSettingsIT` e `PaymentProofsIT` — prova: lotes da Etapa 2 abaixo → passou.
- T5 — arquivos: `features/organization/PaymentAccountsTab`, `usePaymentAccounts`, `OrganizationSettingsPage` (aba só do Coordenador), `i18n/pt-BR.json`, `mocks/handlers.ts` — prova: `npx vitest run src/features/organization` → passou (lote abaixo).
- T6 — arquivos: `features/units/UnitPaymentAccountCard` (sai `PaymentConnectionCard`), `UnitPaymentsTab`, `UnitSettingsPage`, `useUnitSettings`, `PaymentBanners`, `ManagementShell`, `portal/PixProofDialog`, `usePixProof`, `docs/openapi.yaml` e MSW (sai `/units/{id}/payment-connection`) — prova: `npx vitest run src/features/organization src/features/units src/features/portal/PixProofDialog src/features/permissions/ManagementShell src/mocks` → 96 arquivos, 822 testes, 0 falhas.
- T7 — arquivos: `e2e/organizacao-recebimento.spec.ts` (novo, dois temas, 360 px, axe), `e2e/configuracao-unidade`, `organizacao`, `bloqueio`, `portal-pagamento`, `visual/casos.ts`, `visual/telas.visual.ts`, referências — prova: `npm run e2e:full -- organizacao configuracao-unidade bloqueio portal-pagamento` → 24 de 25, a falha era o seletor "Salvar" do spec; corrigido, `-- configuracao-unidade estado-no-endereco` → 11 passaram. `npm run test:visual:docker -- --update-snapshots -g "configuracoes" --workers=2` → 140 passaram; depois do título do cartão, `-g "unidade-pagamentos"` → 16 passaram.

Testes do item (back-end, `-Djacoco.skip=true`):
- `SimulatedPaymentGatewayTest,IntegrationWiringTest,OpenApiContractTest,ContractRoutesTest,SimulatorControllerTest,PaymentReconciliationTest` → 36, 0 falhas.
- `-Dit.test=PaymentAccount*IT,SeedDataIT,PlatformOrganization*IT,OverdueBlockJobIT,PaymentAttemptsIT,PaymentReconciliationIT,PaymentWebhook*IT,PortalPayment*IT,PaymentProofsIT,PaymentConnection*IT` → 109, 0 falhas.
- ITs de cobrança, assinatura, cadastro, checkout, bloqueio e isolamento tocados pela troca de colunas e da porta → 307, 0 falhas.
- `PaymentAccountSwitchIT,OverdueChargesIT,PaymentProofsIT` → 23, 0 falhas.
- `bash infra/scripts/numeracao.sh` → sem repetição. Front-end não mudou nesta etapa (`lint` e `typecheck` não rodaram).

Etapa 2:
- `verify -Dtest=OpenApiContractTest,ContractRoutesTest -Dit.test=PaymentAccount*IT,PaymentProofsIT,PaymentProofControllerIT,UnitSettings*IT,PlatformOrganization*IT,SeedDataIT` → 7 e 103; 2 falhas de asserção dos testes, corrigidas; `PaymentAccountAlertsIT,UnitSettings*IT` → 27, 0 falhas.
- `verify -Dtest=OpenApiContractTest,ContractRoutesTest,IntegrationWiringTest -Dit.test=PortalMultiProofIT,PaymentAccount*IT,PortalPayment*IT` → 24 e 30, 0 falhas.
- `npx vitest run src/mocks` → 536, 0 falhas; `npm run lint` e `npm run typecheck` → passaram.
- `bash infra/scripts/numeracao.sh` → sem repetição.

Etapa 3: `npm run lint`, `npm run typecheck`, `npm run build` → passaram; `npm run test:estrutura` → 979, 0 falhas.

Referências visuais: casos novos `configuracoes-organizacao-recebimento`; regeradas as de Configurações › Organização (aba nova na barra: `organizacao`, `organizacao-regras`, `faixas-*`, `faixa-nova`, `modalidades*`, `modalidade-desativar`, `termos`) e de Unidade › Recebimento (`unidade-pagamentos*`, campo "Conta que Recebe").

Desvios:
- Etapa 3: a linha nova na tabela de permissões de `02` (T1) quebrava a matriz da tela (30 linhas com permissão do servidor); virou um parágrafo abaixo da tabela.
- Etapa 3: o cartão da unidade tem o título "Mercado Pago" e o campo "Conta que Recebe", para o nome não se repetir. Os itens de Desvios da Etapa 2 sobre a rota antiga estão resolvidos.
- Etapa 2: `/units/{id}/payment-connection` já não existe no servidor, mas continua no OpenAPI (marcada `deprecated`) e no MSW, porque as telas atuais ainda a chamam. A T5/T6 tira os dois juntos; até lá, as telas de conexão só funcionam com MSW.
- `paymentAccountId` e `paymentAccountName` da unidade são os da conta efetiva (a escolhida ou a padrão); `paymentChoice` diz qual foi a escolha.
- A lista de unidades de uma conta e os avisos de queda incluem unidades desativadas que ainda a usam (podem ter cobrança em aberto).
- `PUT` de padrão e de conta da unidade respondem 204.
- Até a T4, as rotas antigas `/units/{id}/payment-connection` continuam, adaptadas ao modelo novo: conectar cria (ou reconecta) uma conta da unidade, sem virar padrão; desconectar e expirar avisam só a unidade da ação, mesmo que a conta seja compartilhada (migração ou seed). A T4 substitui.
- `PaymentConnectionSchemaIT` virou `PaymentAccountSchemaIT`.
- O simulador ganhou `accountOf` e um `paymentsOf` sem conta, controles de teste e da página simulada.
- No seed, a conta da Barra é a padrão (R1): as outras unidades dessa organização passam a aparecer conectadas no ambiente com seed.

### Correção da entrega

Causa da rodada: `produto` (a aba nova na barra de Organização mudou `modalidades-aviso`, e a referência não tinha sido regerada).

CI pegou o que o local não pegou: visual `modalidades-aviso 1440` (claro e escuro); o filtro `configuracoes|portal-pix` não alcança o nome do caso.

- Referências do caso regeradas — prova (em `frontend/`): `npm run test:visual:docker -- --update-snapshots -g "modalidades-aviso" --workers=2` → 4 passaram; só as duas de 1440 mudaram. Imagem (claro) conferida contra a anterior: a única diferença é a aba "Recebimento".

Referências visuais: `frontend/visual/referencias/modalidades-aviso-1440-claro.png` e `modalidades-aviso-1440-escuro.png`.

## Verificação

### Rodada 1 — CORRIGIR_CODIGO — 25/12/2026, estado 646e41a40f8380b0856938c2d4be567bdffc681f

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `PaymentAccountSchemaIT`, `PaymentAccountRouteIT` (no lote de ITs) |
| CA2 | PASSOU | `PaymentAccountSwitchIT`, `PaymentAccountRouteIT` |
| CA3 | PASSOU | `PaymentAccountSwitchIT` (sem link), `PaymentProofsIT` (chave), `OverdueChargesIT` (prazo de bloqueio em `NOT_USED`), `PixProofDialog.test` |
| CA4 | PASSOU | `PaymentAccountRouteIT` |
| CA5 | PASSOU | `PaymentAccountRouteIT`, `PaymentAccountSchemaIT` (RLS) |
| CA6 | PASSOU | `PaymentAccountRouteIT` (422 e 503), `PaymentAccountsTab.test` |
| CA7 | PASSOU | `PaymentAccountRouteIT`, `PaymentAccountsTab.test`, e2e `organizacao-recebimento` |
| CA8 | PASSOU | `PaymentAccountRouteIT`, `PaymentAccountsTab.test` |
| CA9 | PASSOU | `UnitPaymentAccountCard.test`, `UnitPaymentsTab.test`, visual `unidade-pagamentos*` |
| CA10 | PASSOU | `PaymentAccountSwitchIT` |
| CA11 | PASSOU | `SimulatedPaymentGatewayTest` (`mvnw test`) |
| CA12 | PASSOU | `PaymentAccountAlertsIT` |
| CA13 | PASSOU | `PaymentAccountAlertsIT`, `PaymentBanners.test`, `UnitPaymentAccountCard.test` |
| CA14 | PASSOU | `PaymentAccountRouteIT` (auditoria sem a referência) |
| CA15 | PASSOU | `PaymentAccountMigrationIT` |
| CA16 | NÃO CONFERIDO | contrato (`mvnw test`) e `SeedDataIT` (30, 0 falhas) passam; nenhum teste prova que o painel da plataforma ignora a unidade `NOT_USED` |
| CA17 | PASSOU | e2e `organizacao-recebimento` (dois temas, 360 px, axe), `PaymentAccountsTab.test` (estados), visual |

Comandos:
- `mvnw test` → 245, 0 falhas.
- `mvnw verify -Dit.test=<45 ITs criados, alterados ou que herdam base alterada> -Djacoco.skip=true` → 265, **2 falhas** (`OverdueFlowIT`, `ReactivationIT.online`); repetidos só os dois → as mesmas 2 falhas. `-Dit.test=SeedDataIT` → 30, 0 falhas.
- `npm run lint`, `typecheck`, `build` → ok; `test:estrutura` → 979, 0 falhas; `vitest related` → 115 arquivos, 1841, 0 falhas.
- `npm run e2e:full -- organizacao configuracao-unidade bloqueio portal-pagamento` → 24 de 25 (ver Instáveis).
- `npm run test:visual:docker -- -g "configuracoes|portal-pix" --workers=2` (sem atualizar) → 144 passaram, nenhum falhou.
- `bash infra/scripts/numeracao.sh` → sem repetição.

Instáveis:
- e2e `configuracao-unidade.spec.ts:126` "horário, apresentação e foto de capa na aba Dados" (imagem da capa não apareceu em 5 s): 1 falha em 4 execuções; o item não mexe na aba Dados.

Achados:
- obrigatório, código, `backend/src/test/java/br/com/ctcore/student/BlockBase.java` (`approveOnPage`) — esperado: `OverdueFlowIT` e `ReactivationIT.online` verdes, o pagamento online reativa; observado: `expected "ACTIVE" but was "BLOCKED_OVERDUE"`; causa: o ajudante chama `notices.receive(id)`, que agora é o aviso da conta da plataforma, e o simulador não acha o pagamento da conta da academia; corrigir: passar a conta, `notices.receive(id, sim.accountOf(id).orElse(null))`, como `PortalPaymentBase` já faz no webhook. Rodar os dois ITs.
- obrigatório, código, teste de `platform_organization_rows`/`platform_organization_detail` (`V128`) — esperado: CA16 com prova (organização com uma unidade conectada e outra sem pagamento online aparece `CONNECTED`; no detalhe a `NOT_USED` sai `NOT_CONNECTED`); observado: nenhum teste em `platform/` nem em `payment/` exercita `NOT_USED` no painel; corrigir: acrescentar o caso em `PlatformOrganizationsRiskIT` ou no IT do detalhe.
- sugestão, código, `docs/openapi.yaml` (`PaymentConnection`) — o esquema ficou sem uso depois que a rota antiga saiu; apagar.
- sugestão, código, `frontend/src/features/notifications/notificationActions.ts` (`MP_DISCONNECTED`) — o aviso ainda abre a aba da unidade; para o Coordenador, `?aba=recebimento` da organização poupa um clique.

### Correção da rodada 1

Causa da rodada: `produto` (ajudante de teste não acompanhou a porta com conta; faltava a prova do CA16). O AGENTS.md de `origin/dev` foi relido: igual ao da branch.

- `OverdueFlowIT` e `ReactivationIT.online` — arquivos: `student/BlockBase.java` (`approveOnPage` manda a conta no aviso) — prova: lote abaixo → passou.
- CA16 sem prova — arquivos: `platform/PlatformOrganizationDetailIT.java` (caso novo: linha `CONNECTED` com uma unidade sem pagamento online; no detalhe ela sai `NOT_CONNECTED`) — prova: lote abaixo → passou.
- Sugestão aceita: saiu o esquema `PaymentConnection`, sem uso, de `docs/openapi.yaml`. A sugestão do destino do aviso `MP_DISCONNECTED` fica só registrada.
- Lote: `verify -Dtest=OpenApiContractTest,ContractRoutesTest -Dit.test=OverdueFlowIT,ReactivationIT,PlatformOrganizationDetailIT -Djacoco.skip=true` → 7 e 17, 0 falhas. Front-end não mudou.

### Rodada 2 — OK — 25/12/2026, estado 4216db90f02e7723275a5f2f2d7805e7f6357c00

Desde a rodada 1 mudaram só `student/BlockBase.java`, `platform/PlatformOrganizationDetailIT.java`, `docs/openapi.yaml` e este arquivo. Os dois achados obrigatórios foram conferidos e estão resolvidos.

| Critério | Status | Evidência |
|---|---|---|
| CA1 a CA15, CA17 | PASSOU | mantido da rodada 1; ITs, testes do front, e2e e visual rodados de novo, sem falha |
| CA16 | PASSOU | `PlatformOrganizationDetailIT.unitWithoutOnlinePayment` (linha `CONNECTED` e unidade `NOT_CONNECTED` no detalhe), contrato e `SeedDataIT` |

Comandos:
- `mvnw verify -Dit.test=<46 ITs criados, alterados, que herdam base alterada e SeedDataIT> -Djacoco.skip=true`, em dois lotes → unitários 245, ITs 119 + 177, 0 falhas (inclui `OverdueFlowIT` e `ReactivationIT`).
- `npm run lint`, `typecheck`, `build`, `test:estrutura` → ok; `vitest related` (arquivos alterados, sem i18n e handlers) → 115 arquivos, 1841, 0 falhas; `vitest run src/mocks` → 536, 0 falhas.
- `npm run e2e:full -- organizacao configuracao-unidade bloqueio portal-pagamento estado-no-endereco` → 30 passaram (o instável da rodada 1, `configuracao-unidade.spec.ts:126`, passou).
- `npm run test:visual:docker -- -g "configuracoes|portal-pix" --workers=2`, sem atualizar → 144 passaram.
- `bash infra/scripts/numeracao.sh` → sem repetição.

Achados: nenhum obrigatório. Fica a sugestão já registrada do destino do aviso `MP_DISCONNECTED`.

### Rodada 3 — OK — 25/12/2026, estado 99ec421eea2e40568450646a7df4e727552abc58

Depois da falha de visual no CI. Desde a rodada 2 mudaram só as duas referências `modalidades-aviso-1440-{claro,escuro}.png`, este arquivo e o merge de `origin/dev` (#856: `visual/casos.ts`, `visual/telas.visual.ts` e o arquivo do item 856). Referência escura aberta e comparada com a anterior: só a aba "Recebimento" é nova (a clara foi conferida na correção).

| Critério | Status | Evidência |
|---|---|---|
| CA1 a CA16 | PASSOU | mantido das rodadas 1 e 2; testes rodados de novo, sem falha |
| CA17 | PASSOU | e2e (30) e visual (160), com `modalidades-aviso` |

Comandos:
- `mvnw verify -Dit.test=<46 ITs> -Djacoco.skip=true` → unitários 245 e os 46 ITs com 0 falhas (lotes de 23; o segundo passou do limite de 10 min da ferramenta depois de 135 testes, sem falha, e os 5 ITs que faltaram rodaram à parte: 42, 0 falhas).
- `npm run lint`, `typecheck`, `build` → ok; `test:estrutura` → 979; `vitest run src/mocks` → 536; `vitest related` (arquivos alterados, sem i18n e handlers) → 116 arquivos, 1851, 0 falhas (20 min; duas tentativas anteriores com limite menor, de 500 e 590 s, foram cortadas sem resultado).
- `npm run e2e:full -- organizacao configuracao-unidade bloqueio portal-pagamento estado-no-endereco` → 30 passaram.
- `npm run test:visual:docker -- -g "configuracoes|portal-pix|modalidades-aviso|pedido-aprovar" --workers=2`, sem atualizar → 160 passaram (`modalidades-aviso` claro e escuro incluídos).
- `bash infra/scripts/numeracao.sh` → sem repetição.

Achados: nenhum obrigatório.

## Entrega

A conta do Mercado Pago passa a ser da organização. O Coordenador conecta uma ou mais contas (apelido obrigatório e único, até 60 caracteres) e cada unidade escolhe qual usa: a padrão, outra ou nenhuma. Só o Coordenador conecta e troca conta; o Administrador vê o estado. Uma organização que conecta uma vez atende todas as unidades; a unidade que nunca escolheu segue a padrão. A conta caída (desconectada ou com token vencido) fica na lista, sem exclusão nem renomeação. Tudo no simulador: conexão real (OAuth, tokens, assinatura do webhook) fica para a issue de conexão real.

Verificação: rodada 3 `OK`, estado `99ec421eea2e40568450646a7df4e727552abc58`. A rodada 1 pegou dois achados obrigatórios (ajudante `approveOnPage` sem a conta, CA16 sem prova) e ambos foram corrigidos; a rodada 2 confirmou. A rodada 3 veio depois da falha de visual no CI (referências `modalidades-aviso` regeradas e conferidas). Regressão de back-end e de front-end, e2e de organização, configuração de unidade, bloqueio e portal, e visual `configuracoes|portal-pix` (144 passaram) feitos na verificação.

Decisões que quem ler precisa saber: D1 a D13 em "Decisões" (as que mudam comportamento estão marcadas; a principal é a D5, desconectar a padrão não elege outra conta, e a D11, unidade nunca conectada passa a receber pela padrão na migração). Suposição não provada: o Mercado Pago real identifica a conta pelo endereço do webhook e reconectar mantém o mesmo recebedor; se não, o adaptador real precisa guardar o identificador do recebedor.

Limitações: nenhuma conexão real. O aviso `MP_DISCONNECTED` ainda abre a aba da unidade (sugestão da rodada 1, não aceita). Teste instável já visto e fora do item: `configuracao-unidade.spec.ts:126` (imagem da capa), 1 falha em 4 execuções na rodada 1 e passou na rodada 2.

CI do PR #1127 (run 51795943344, `estado a42ffc54020adf5c5d1b701d04c2651f615a0e88`): `ci-gate` falhou por `visual (2/2)`. Falha: `visual/telas.visual.ts:862` › `modalidades-aviso 1440 claro` e `modalidades-aviso 1440 escuro`, "327 pixels (ratio 0.01) are different", referências `frontend/visual/referencias/modalidades-aviso-1440-{claro,escuro}.png`. A referência não foi regerada pelo item (último commit dela é `5a3914e8`, #920), e a verificação não rodou esse caso (o filtro `configuracoes|portal-pix` não pega o nome `modalidades-aviso`). Causa provável: a aba nova da barra de Organização (este item) muda a tela. Ação: regerar as referências do caso com `npm run test:visual:docker -- --update-snapshots -g "modalidades-aviso" --workers=2`, conferir a imagem de diferença e listar no PR. Os demais jobs passaram (backend, frontend, e2e, security, image-*).
