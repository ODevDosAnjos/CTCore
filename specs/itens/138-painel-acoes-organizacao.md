# 138 — RF-PNL-04 · Painel: ações sobre a organização

Origem: issue #138 (marco 1.0, módulo: painel) e `docs/especificacao/17-painel-da-plataforma.md` (RF-PNL-04, RN-PNL-07), `16-assinatura.md` (RN-ASS-11, 13, 17, 24). Canvas: `docs/design/canvas/PainelOrganizacao.dc.html`, bloco "Ações" e "Recursos ligados" (só histórico). Branch: `item/138-painel-acoes-organizacao`.
Tempos: especificar 4 · construir 32 + 6 + 4 + 3 (3 correções) · verificar 25 + 25 + 28 + 22 (regressão 20; 4 rodadas) · entregar 5

## 1. Objetivo

Dar à equipe da plataforma o bloco **Ações** na ficha `/plataforma/organizacoes/:id` (#137): o Dono conceder cortesia, conceder, trocar e encerrar desconto, suspender, reativar, cancelar, reenviar o convite do Coordenador, registrar reembolso e ligar e desligar recursos; o Dono e o Suporte transferir a coordenação, com comprovação. Cada ação é uma rota nova do servidor, com perfil conferido, validação e auditoria, e uma janela de confirmação na ficha.

Reaproveita os serviços que já existem desde a Sprint 15 (`Courtesies`, `Discounts`, `SubscriptionRefunds`, `FeatureFlags`, `InviteService`, `CoordinationTransfer`) e a ficha, o MSW e a guarda da equipe (`PlatformStaff`) da #135 a #137.

Fora do escopo: "Entrar em modo suporte" e a liberação pelo Coordenador (#133: o modo ainda não existe, RNF-57, D1); chamados, primeiros passos e auditoria de acessos de suporte na ficha (#144, #134, #150, #133); criar, editar e desativar cupom (#18 e RF-PNL-12); preços (RF-PNL-06); estorno no provedor (a equipe o faz fora do sistema, RN-ASS-11).

## 2. Requisitos

- R1: todas as rotas novas ficam em `/api/v1/platform/organizations/{id}/…`; só o Dono usa as de R3 a R9 e R11; o Dono e o Suporte usam a de R10; Coordenador, Administrador, Professor, Aluno, Responsável, equipe desativada e sem sessão são recusados; sem duas etapas, `TWO_FACTOR_SETUP_REQUIRED`; organização inexistente, 404; escrita sem CSRF, recusada (D2).
- R2: toda ação que altera dado grava na auditoria da organização, com o ator `PLATFORM_OWNER` ou `PLATFORM_SUPPORT` e a conta; o motivo e a comprovação entram no registro; senha, token e dado de cartão nunca (RN-ASS-17, RN-ASS-24).
- R3: conceder cortesia de 1 a 365 dias (RN-ASS-13): `POST …/courtesy` com `days`; devolve o dia em que a cortesia termina; organização sem assinatura, 404.
- R4: conceder desconto (RN-ASS-24): `POST …/discount` com `kind` (`PERCENT` de 1 a 100 ou `FIXED` em centavos, mínimo 1), `value` e `cyclesTotal` (inteiro de 1 em diante, ou vazio para sem prazo); origem `PANEL`; com desconto ativo, 409 (troque ou encerre); valor, tipo ou ciclos inválidos, 400 no campo (D4).
- R5: trocar o desconto ativo: `PUT …/discount` com `discountId` e o novo desconto, na mesma transação (encerra o antigo e concede o novo); `discountId` que não é o ativo, 409. Encerrar: `DELETE …/discount?discountId=`; sem desconto ativo com esse id, 409.
- R6: suspender e reativar (D3, muda o comportamento): `POST …/suspension` com `reason` (5 a 500 caracteres) marca a assinatura como suspensa pela plataforma e a situação vira `SUSPENDED` na hora, com as regras de acesso da suspensa (RN-ASS, 16); `DELETE …/suspension` tira a marca e a situação volta ao que as datas dizem. Já suspensa pela plataforma, ou cancelada, 409; reativar sem marca, 409; sem assinatura, 404.
- R7: cancelar a assinatura pela plataforma (D3, muda o comportamento): `POST …/cancellation` com `reason`; cancelamento imediato, situação `CANCELED` e exportação por 30 dias (RN-ASS-16); já cancelada ou encerrada, 409.
- R8: toda mudança de situação feita pelas ações de R6 e R7 avisa os Coordenadores pela notificação `SUBSCRIPTION_STATUS_CHANGE` depois do commit, e grava `subscription.status_changed` (RN-ASS-17).
- R9: registrar reembolso: `POST …/refund` usa a regra existente de `SubscriptionRefunds` (até 7 dias do primeiro pagamento, uma vez por documento; fora do prazo, sem pagamento ou documento repetido, 409; sem documento, 422).
- R10: reenviar o convite do Coordenador: `POST …/coordinator-invite/resend` cancela o convite anterior e envia novo por e-mail, no máximo 3 por dia por pessoa (429 acima); sem Coordenador com convite pendente, 409.
- R11: transferir a coordenação com comprovação: `POST …/coordination-transfer` com `accountId` (Administrador ativo da organização) e `proof` (descrição da comprovação conferida, 10 a 500 caracteres); o Administrador vira Coordenador, o Coordenador atual perde o acesso de gestão e as sessões dele saem, e o novo recebe o e-mail de aviso; Administrador único de uma unidade ativa que ficaria sem ninguém, 409 `LAST_UNIT_ADMINISTRATOR`; alvo que não é Administrador ativo da organização, 400 no campo `accountId` (D5, D6). Dono e Suporte.
- R12: ligar e desligar recurso: `PUT …/features/{key}` com `enabled`; a chave tem de estar no catálogo `platform_feature`; chave fora dele, 404; idempotente; só mudança de valor grava auditoria; a mudança vale na próxima consulta, sem deploy (RN-PNL-07, D7).
- R13: a ficha (`GET …/{id}`) passa a trazer o que as ações precisam: `activeDiscount.id`, `people[].accountId`, `subscription.suspendedAt` e `featureCatalog` (chaves do catálogo em ordem alfabética); `features` continua só com as ligadas; nenhum dado novo de pessoa (D8).
- R14: a ficha tem o bloco "Ações" e os recursos como interruptores (Dono): cada botão só aparece se o perfil pode e a situação permite; o Suporte vê só "Transferir coordenação"; cada ação abre uma janela de confirmação com os campos dela, mostra o erro do servidor sem fechar, e ao concluir recarrega a ficha e avisa por toast; nenhuma ação de item não feito aparece (RNF-57).
- R15: a tela continua com os quatro estados, funciona a partir de 360 px, passa no axe nos dois temas e usa só textos de `pt-BR.json`.

## 3. Critérios de aceite

- CA1 (R1): dado cada rota nova, quando chamada por Coordenador, Administrador, Professor, Aluno, Responsável e equipe desativada, então 403; sem sessão, 401; sem duas etapas, 403 `TWO_FACTOR_SETUP_REQUIRED`; Suporte nas rotas do Dono, 403; Suporte na transferência, aceita; organização inexistente, 404; id que não é UUID, 400; sem CSRF, 403.
- CA2 (R1, R2): dado uma organização A e outra B, quando o Dono age em A, então nada muda em B e o registro de auditoria é de A (isolamento entre organizações).
- CA3 (R3): dado assinatura ativa, quando concede 10 dias, então o fim do ciclo e a cortesia andam 10 dias, a fatura em aberto ganha 10 dias de vencimento e `subscription.courtesy_granted` é gravado com o ator `PLATFORM_OWNER`; com 0 ou 366 dias, 400 no campo `days`; sem assinatura, 404.
- CA4 (R4): dado sem desconto, quando concede 20% por 3 ciclos, então a próxima fatura sai com o abatimento e `subscription.discount_granted` é gravado com origem `PANEL`; sem prazo (`cyclesTotal` vazio) vale; `FIXED` 5000 vale; `PERCENT` 101, valor 0, ciclos 0 ou `kind` desconhecido, 400 no campo; com desconto ativo, 409.
- CA5 (R5): dado um desconto ativo, quando troca por 10% sem prazo, então o antigo termina, o novo vale, e há `subscription.discount_replaced`; quando encerra, `subscription.discount_ended`; com `discountId` de outro desconto ou já encerrado, 409.
- CA6 (R6): dado assinatura ativa, quando suspende com motivo, então a situação lida é `SUSPENDED`, a API da gestão recusa escrita e leitura, o registro tem o motivo; quando reativa, a situação volta a `ACTIVE`; suspender duas vezes, 409; reativar sem suspensão, 409; motivo vazio ou de 4 caracteres, 400; suspensa pela plataforma e depois paga em dia, segue `SUSPENDED` até reativar.
- CA7 (R7, R8): dado assinatura ativa, quando cancela com motivo, então a situação é `CANCELED`, `canceled_at` é hoje (fuso de Brasília, relógio injetado) e o Coordenador recebe uma notificação `SUBSCRIPTION_STATUS_CHANGE`; cancelar de novo, 409; suspensa e depois cancelada, `CANCELED` vale.
- CA8 (R8): dado suspender e reativar, quando concluídos, então cada um gera `subscription.status_changed` e uma notificação aos Coordenadores, e o mesmo fato não gera notificação repetida.
- CA9 (R9): dado fatura paga há 3 dias, quando registra reembolso, então a fatura vira `REFUNDED`, a assinatura `CANCELED` e há `subscription.refund_registered`; paga há 8 dias, 409; documento já reembolsado em outra organização, 409; sem documento, 422.
- CA10 (R10): dado Coordenador com convite pendente, quando reenvia, então o convite antigo é cancelado, um novo sai por e-mail (caixa de e-mail falsa) e há `invite.resent` com o ator da plataforma; a 4ª no mesmo dia, 429; Coordenador ativo (sem convite pendente), 409.
- CA11 (R11): dado Coordenador e dois Administradores ativos, quando o Suporte transfere para um deles com comprovação, então ele passa a Coordenador (0 vagas), o antigo Coordenador perde o acesso de gestão e a sessão dele cai, o novo recebe e-mail, e há `organization.coordination_transferred` com o ator `PLATFORM_SUPPORT` e a `proof`; alvo de outra organização, de Professor, ou Administrador pendente, 400; comprovação de 9 caracteres, 400; Administrador único de uma unidade ativa, 409 `LAST_UNIT_ADMINISTRATOR` e nada muda; sem Coordenador na organização, 409.
- CA12 (R12): dado `feature-x` no catálogo, quando o Dono liga, então a organização A passa a ter `feature-x` em `features` e `FeatureFlags.isEnabled` devolve verdadeiro só para A; quando liga de novo, nada novo na auditoria; quando desliga, some de `features`; chave fora do catálogo, 404; chave mal formada, 400.
- CA13 (R13): dado a ficha, quando lida, então `activeDiscount.id`, `people[].accountId`, `subscription.suspendedAt` e `featureCatalog` vêm certos (e `null`/vazio quando não há), e a resposta lida como texto não traz e-mail, telefone, CPF inteiro, referência de cartão nem dado de aluno (mantém CA9 da #137).
- CA14 (R14): dado o Dono na ficha, quando ela abre, então vê os botões que a situação permite (sem desconto: "Conceder desconto"; com: "Trocar desconto" e "Encerrar desconto"; suspensa pela plataforma: "Reativar" no lugar de "Suspender"; sem convite pendente: sem "Reenviar convite"); dado o Suporte, vê só "Transferir coordenação" e os recursos sem interruptor; dado cada ação, quando confirma na janela com dados válidos, então chama a rota certa com o corpo certo, mostra o toast, fecha a janela e recarrega a ficha; quando o servidor responde 409, 422, 429 ou 400, então mostra a mensagem do código na janela aberta; sem o campo obrigatório, o botão confirmar fica desabilitado ou o campo mostra o erro.
- CA15 (R14): dado a equipe logada no MSW, quando faz cada ação, então o resultado aparece na ficha (situação, desconto, recurso ligado), sem recarregar a página, e a navegação por teclado entra e sai das janelas.
- CA16 (R15): dado a ficha com ações, quando aberta a 360 px, nos dois temas, então passa no axe e não tem rolagem horizontal; carregamento, erro, sem permissão e organização não encontrada seguem como na #137.

## 4. Plano técnico

- Dados: migração `V100__platform_organization_actions.sql` (a `dev` está em V99; conferir com `bash infra/scripts/numeracao.sh`; renumerar se outro item tomou o V100): (a) `alter table subscription add column suspended_at timestamptz` (marca da suspensão pela plataforma, D3); (b) `create table platform_feature (feature_key varchar(64) primary key, created_at timestamptz not null default now())`, sem RLS (tabela da plataforma, como `platform_staff`), o papel operacional só lê (revoke de `insert, update, delete`, mesma técnica do V96), vazia: cada item que cria um recurso acrescenta a chave dele numa migração (D7); (c) `create or replace function platform_organization_detail(uuid)`: acrescenta `id` em `discount_active`, `account_id` em cada pessoa, `suspended_at` em `subscription` e `feature_catalog`; mesmos campos de antes, mesmos `grant`s (o `create or replace` os mantém). Reversão no cabeçalho. Seed: nenhum.
- API (`docs/openapi.yaml`, depois de `/platform/organizations/{id}`): `POST …/courtesy` → 200 `{ until }`; `POST/PUT/DELETE …/discount` → 201 `{ id }` / 200 `{ id }` / 204; `POST/DELETE …/suspension` → 204; `POST …/cancellation` → 204; `POST …/refund` → 204; `POST …/coordinator-invite/resend` → 204; `POST …/coordination-transfer` → 204; `PUT …/features/{key}` → 204. Corpos como em R3 a R12. Erros: 400 `VALIDATION_ERROR` com o campo, 401, 403 `FORBIDDEN` e `TWO_FACTOR_SETUP_REQUIRED`, 404, 409, 422, 429. A ficha ganha os campos de R13. Cada descrição diz quem pode e o que grava na auditoria.
- Servidor (arquivos):
  - `subscription/SubscriptionSituation.java` (alterar): `Facts` ganha `boolean suspended` no fim (construtor de 6 argumentos mantido, com `false`, para os testes antigos); `of` devolve `SUSPENDED` se `suspended`, depois do teste de cancelada e antes do atraso. `subscription/Subscriptions.java` (alterar): `Row` e `load` leem `s.suspended_at is not null`; `Row.facts()` o passa.
  - `subscription/PlatformSubscriptionActions.java` (a criar, público, pacote `subscription` para usar `Scope`, `Subscriptions` e `SubscriptionNotices`): `suspend`, `reactivate`, `cancel` (cada um em `Scope.run`, `load(org, true)` para travar, auditoria com motivo, `refresh`, e `notices.statusChange` depois do commit), e `grantDiscount`, `replaceDiscount`, `endDiscount` (conferem o desconto ativo e traduzem `NoSuchElementException` em 409; delegam a `Discounts`). `subscription/SubscriptionNotices.java`: `statusChange` já aceita (org, situação, dia); sem mudança.
  - `platform/PlatformActions.java` (a criar): serviço fino, um método por rota: `staff.requireOwner(who)` (ou `require` na transferência), monta o `AuditActor` (`PLATFORM_OWNER`/`PLATFORM_SUPPORT` e a conta), valida corpo (`ApiValidationException` por campo), confere que a organização existe (404) e delega: `Courtesies.grant`, `PlatformSubscriptionActions`, `SubscriptionRefunds.register`, `InviteService.resendCoordinator`, `CoordinationTransfer.transferByPlatform`, `PlatformFeatures.set`.
  - `platform/PlatformActionsController.java` (a criar): as rotas de R3 a R12, `@AuthenticationPrincipal AccountPrincipal`, corpos como `record`s.
  - `identity/PlatformStaff.java` (alterar): `requireOwner(who)` (403 para o Suporte) e `actor(who)` (`AuditActor` da equipe).
  - `features/FeatureFlags.java` (alterar): `setEnabledByPlatform(org, key, enabled, actor)` que roda dentro do escopo da organização (`provision`), confere o catálogo (`platform_feature`), grava e audita só se mudou; `isEnabled` e `setEnabled` não mudam. `subscription/Scope.java`: passa a `public` (usado pelo pacote `features` e `platform`) ou o acesso é por `OrganizationTransactions.provision`, o que a construção achar menor.
  - `identity/InviteService.java` (alterar): `resendCoordinator(AuditActor actor, UUID staffAccountId, UUID org, UUID linkId)`; reaproveita `issue` (passa a receber quem enviou e o ator, em vez de `Inviter`) e `checkResendLimit`; confere que o vínculo é `COORDINATOR` e `PENDING`; `resend` e os demais não mudam de comportamento.
  - `organization/CoordinationTransfer.java` (alterar): `transferByPlatform(org, targetAccountId, proof, actor, ip)`; extrai de `transfer` o núcleo (`checkUnits`, `becomes`, `endManagement`, e-mail) para métodos que recebem `org` e a conta do Coordenador atual, sem copiar; `transfer` do Coordenador mantém o comportamento (testes dele continuam verdes).
  - `platform/PlatformOrganizations.java` e `V100`: `Detail`, `Person`, `ActiveDiscount`, `SubscriptionInfo` ganham os campos de R13.
  - `config/SecurityConfig.java`, `isolation/OrganizationScopeFilter.java`: não mudam (o prefixo `/api/v1/platform/` é da #135; o CSRF vale para escrita).
- Interface:
  - `frontend/src/features/platform/PlatformOrganizationActions.tsx` (a criar): o bloco "Ações" e as janelas (cortesia, desconto, motivo para suspender, cancelar e reembolso, transferir, reenviar), com `ConfirmDialog`/`Modal`, `Field`, `Input`, `Textarea` e `SegmentedChoice` dos componentes base; `PlatformOrganizationFeatures.tsx` (a criar): interruptores com o `Switch`; hook `usePlatformOrganizationActions.ts` (a criar): chamadas `api.post/put/delete`, tradução do erro por código, recarga da ficha.
  - `PlatformOrganizationPage.tsx` (alterar): inclui o bloco, troca a lista de recursos pelos interruptores (Dono) ou etiquetas (Suporte), usa `useSession().state.session.platform.role`; `usePlatformOrganization.ts`: tipos novos.
  - `frontend/src/mocks/platform.ts` e `handlers.ts` (alterar): as rotas com 403 a quem não é da equipe e a quem é Suporte onde o servidor recusa, estado em memória (a ficha reflete a ação), 409 e 422 nos casos de R9 e R5; `frontend/src/i18n/pt-BR.json`: `platform.organization.actions.*` (botões, janelas, erros por código, toasts). Nenhum texto no código; nenhuma classe de cor ou espaçamento solta (`baseComponentClasses.test.ts`).
  - Visual: caso novo `plataforma-organizacao-acoes` (janela de suspender aberta, claro e escuro, 1440 e 390) em `frontend/visual/casos.ts`; os casos `plataforma-organizacao-*` existentes mudam (bloco novo): conferir a diferença e regerar só desses, listando no PR.
- Segurança: perfil no servidor (R1) com `requireOwner`; `id`, `discountId`, `accountId` como UUID tipado, `key` por padrão `[a-z][a-z0-9-]{0,63}` e catálogo; texto livre (`reason`, `proof`) tem limite, é gravado só na auditoria e nunca montado em SQL; a comprovação não carrega arquivo nem dado de terceiros: é o texto do que o atendente conferiu (D5); o convite reenviado vai só para o e-mail já cadastrado, nunca para um informado na chamada; sem dado novo de pessoa na resposta; a plataforma opera a organização pelo escopo dela (`Scope`/`provision`) e a RLS segue valendo; a auditoria do Coordenador não é lida pela plataforma.
- Reuso: `Courtesies`, `Discounts`, `SubscriptionRefunds`, `Cancellation` (não usada: a regra é outra), `SubscriptionNotices`, `FeatureFlags`, `InviteService`, `CoordinationTransfer` (`becomes`, `endManagement`, `checkUnits`), `PlatformStaff`, `PlatformBase`/`PlatformIsolationIT`, `SubscriptionBase` (apoio dos ITs), `ConfirmDialog`, `Modal`, `Switch`, `useToast`, `ApiError`.
- Riscos: (a) `Scope` é do pacote `subscription`; a construção escolhe entre torná-lo público e usar `OrganizationTransactions.provision` direto, sem duplicar a regra; (b) mudar `issue` do `InviteService` toca o convite de todos os perfis: rodar `InviteServiceIT` e os ITs de convite existentes; (c) `Facts` com campo novo: construtor antigo mantido para não tocar `SubscriptionSituationTest`; (d) suspensão pela plataforma interage com `SubscriptionGuardFilter`: o IT prova a escrita e a leitura recusadas; (e) a V100 reescreve `platform_organization_detail`: `PlatformOrganizationDetailIT` e `PlatformOrganizationDetailPrivacyIT` rodam de novo; (f) `NoVendorNamesTest`: nada de nome de fornecedor fora de `integration/real/`; (g) V100 já usado na `dev`: renumerar; (h) o item é grande (mais de dez arquivos de código): vai em quatro etapas, um commit por etapa, o componente novo ao lado do antigo; (i) módulos em comum com itens `em andamento`: só `painel` (a #147 é `assinatura`, sem módulo em comum; ela pode tocar `Subscriptions` e `V100`: se mexeu nos mesmos arquivos, a construção traz a `dev` e renumera).
- Telas que este item pode mudar: só `Plataforma › Organizações › Detalhe` (bloco Ações, interruptores de recursos e janelas). A lista `Plataforma › Organizações` e as demais não mudam.

## 5. Tarefas

Etapa 1: situação da assinatura e ficha ampliada (back-end).

- [x] T1: migração `V100` (coluna, `platform_feature`, função da ficha ampliada), `Facts.suspended`, `Subscriptions.Row`/`load`, `PlatformOrganizations` com os campos de R13 — cobre CA13, e a regra da suspensão em `SubscriptionSituationTest` (caso novo) — prova: `bash infra/scripts/numeracao.sh`; `./backend/mvnw -f backend/pom.xml test -Dtest=SubscriptionSituationTest`; `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=PlatformOrganizationDetailIT -Djacoco.skip=true` (e `PlatformOrganizationDetailPrivacyIT` do mesmo jeito)
- [x] T2: `PlatformStaff.requireOwner/actor` e `PlatformSubscriptionActions` (suspender, reativar, cancelar, com aviso) — cobre CA6, CA7, CA8 — prova: `-Dit.test=PlatformSubscriptionActionsIT` (mesma forma de comando da T1)

Etapa 2: ações e rotas (back-end).

- [x] T3: `PlatformActions` e `PlatformActionsController` com cortesia, desconto (conceder, trocar, encerrar), reembolso — cobre CA3, CA4, CA5, CA9 — prova: `-Dit.test=PlatformActionsIT`
- [x] T4: recursos: `FeatureFlags.setEnabledByPlatform`, rota `PUT …/features/{key}` — cobre CA12 — prova: `-Dit.test=PlatformFeaturesIT`
- [x] T5: `InviteService.resendCoordinator` e `CoordinationTransfer.transferByPlatform`, com as rotas — cobre CA10, CA11 — prova: `-Dit.test=PlatformCoordinatorActionsIT` e os ITs existentes de convite e de transferência (`-Dit.test=InviteServiceIT`, `-Dit.test=CoordinationTransferIT`, nomes conferidos na construção)
- [x] T6: OpenAPI das rotas novas e dos campos de R13; isolamento entre organizações e perfis de todas as rotas — cobre CA1, CA2 — prova: `-Dit.test=PlatformActionsIsolationIT`; `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest,NoVendorNamesTest'`

Etapa 3: tela (front-end).

- [x] T7: MSW (`platform.ts`, `handlers.ts`) e `pt-BR.json` — não cobre critério: base da tela; prova: `cd frontend && npx vitest run src/mocks src/i18n`
- [x] T8: `PlatformOrganizationActions`, `PlatformOrganizationFeatures`, `usePlatformOrganizationActions` e a página — cobre CA14, CA15 — prova: `cd frontend && npx vitest run src/features/platform src/test/baseComponentClasses.test.ts src/routes.test.ts`

Etapa 4: visual e ponta a ponta.

- [x] T9: caso visual `plataforma-organizacao-acoes`, e2e das ações na moldura (Dono suspende e reativa; Suporte só vê a transferência), e a conferência das referências da ficha — cobre CA15, CA16 e o padrão de rotas e telas — prova: `cd frontend && npm run e2e -- plataforma.spec.ts` e `npm run test:visual:docker -- --update-snapshots -g "plataforma-organizacao-acoes" --workers=2`; sem `--update-snapshots`, `-g "plataforma-organizac"` para conferir as demais
- `npm run lint && npm run typecheck` em `frontend/` fecham a construção do front-end; a regressão, o visual completo, `mvnw verify` e a cobertura ficam para a verificação e o CI.

## 6. Decisões

- D1 (decidido pelo agente; muda o comportamento): "entrar em modo suporte" fica fora. O modo (faixa, liberação de 24 horas, auditoria que o Coordenador vê) é a #133, ainda aberta; um botão que leva a algo que não existe quebra o RNF-57. A #133 acrescenta o botão à ficha. Alternativa descartada: botão desabilitado ou que abre uma janela vazia.
- D2 (decidido pelo agente): as ações do painel não pedem senha nem `X-Reauth-Token`: a equipe já entra com duas etapas obrigatória (RN-ACE-17), a sessão da plataforma é separada e cada ação tem motivo ou comprovação na auditoria. Alternativa descartada: nova reautenticação por ação (nova `CriticalAction` e janela de senha em dez ações); pode ser pedida depois.
- D3 (decidido pelo agente; muda o comportamento): a especificação lista "suspender, reativar e cancelar" para o Dono, mas a situação da assinatura é função pura das datas (D5 da #127). Suspender pelo painel grava `subscription.suspended_at` e a função devolve `SUSPENDED` enquanto a marca existir (depois de cancelada, antes do atraso); reativar tira a marca e a situação volta ao calculado (pagar em dia não tira a marca). Cancelar é cancelamento imediato (`canceled_at` = agora, mesma via do reembolso): `CANCELED`, exportação por 30 dias, depois `CLOSED` como já é. O cancelamento do Coordenador (fim do ciclo, RN-ASS-10) não muda. Reativar uma assinatura cancelada pela plataforma não existe nesta etapa (uma organização cancelada volta por novo cadastro, RN-ASS-12). Todas pedem motivo de 5 a 500 caracteres. Alternativa descartada: nova situação gravada à mão (quebra a regra de função pura).
- D4 (decidido pelo agente): conceder desconto só quando não há desconto ativo; trocar e encerrar mandam o `discountId` da ficha, para a tela velha não trocar o desconto errado. Um só desconto ativo por vez mantém o resumo da ficha (que mostra um) fiel; RN-ASS-24 ("o maior abatimento") continua valendo na fatura. Percentual de 1 a 100 inteiro; valor fixo em centavos, sem teto (a fatura nunca fica negativa); ciclos de 1 em diante ou sem prazo. Alternativa descartada: vários descontos ao mesmo tempo no painel (a ficha teria de listar todos).
- D5 (decidido pelo agente; muda o comportamento): a "comprovação" da transferência é um texto obrigatório de 10 a 500 caracteres, em que o atendente descreve o que conferiu (documento do titular, chamado, contato); vai para a auditoria e não para a resposta da ficha. O destino é um Administrador ativo da própria organização (o mesmo da transferência do Coordenador, RF-ORG-06); o antigo Coordenador deixa a gestão (sem manter unidades, ele não ocupa vaga). Alternativa descartada: anexar arquivo (envio de arquivo exige outra ligação com o armazenamento e dado pessoal de terceiros no repositório de provas); pode vir depois.
- D6 (decidido pelo agente; muda o comportamento): o Suporte só transfere a coordenação, como diz a tabela de papéis da especificação 17 ("transferir coordenação mediante comprovação"); reenviar o convite do Coordenador, cortesia, desconto, suspender, reativar, cancelar, reembolso e recursos são do Dono ("Tudo"). "Alterar dados só com liberação do Coordenador" é a #133 e não se aplica a essas ações do painel, que são da plataforma sobre a assinatura e a conta, não sobre dados dentro da organização.
- D7 (decidido pelo agente): hoje nenhum recurso existe no servidor. O catálogo `platform_feature` nasce vazio e cada item que cria um recurso acrescenta a chave dele; o bloco de interruptores só mostra o que está no catálogo (vazio: a mensagem "Nenhum recurso liberado aos poucos"). O texto da issue pede só o direito de ligar e desligar; criar a primeira chave é do item que a usa. Alternativa descartada: aceitar qualquer chave digitada (erro de digitação ligaria recurso que não existe) ou lista fixa no código (recurso novo exigiria deploy, contra RN-PNL-07).
- D8 (decidido pelo agente): `accountId` e `discountId` são identificadores internos, não dado de pessoa (RN-PNL-01); entram na ficha só para as ações apontarem para o alvo certo.
- D9 (decidido pelo agente): o Coordenador é avisado da suspensão e do cancelamento feitos pelo painel pela notificação de mudança de situação, depois do commit (a especificação manda avisar antes de cada mudança; aqui a ação é imediata, então o aviso é o registro do fato). Alternativa descartada: período de aviso antes de suspender.
- D10 (decidido pelo agente): módulos além de `módulo: painel`: nenhum. Notas de versão: não se aplicam (área interna). "Recurso novo nasce desligado" vale: a chave nova do catálogo não tem linha em `organization_feature`, que é desligado.
- Suposição: o papel operacional consegue ler `platform_feature` e executar a função da ficha como nas vizinhas da V96, V97 e V99; se o `grant` precisar de ajuste, a T1 o faz. Se o `InviteService.issue` não puder trocar `Inviter` por quem enviou e o ator sem mexer em outros chamadores, a T5 cria um método irmão em vez de refatorar.

## Construção

- T1 — arquivos: V100__platform_organization_actions.sql, SubscriptionSituation, Subscriptions, Scope — prova: `numeracao.sh`, `SubscriptionSituationTest`, `PlatformOrganizationDetailIT` (8/8) e `PlatformOrganizationDetailPrivacyIT` (2/2) → passaram
- T2 — arquivos: PlatformStaff, PlatformSubscriptionActions — prova: `-Dit.test=PlatformSubscriptionActionsIT` → 3/3
- T3 — arquivos: PlatformActions, PlatformActionsController — prova: `-Dit.test=PlatformActionsIT` → 4/4
- T4 — arquivos: FeatureFlags — prova: `-Dit.test=PlatformFeaturesIT` → 1/1
- T5 — arquivos: InviteService, CoordinationTransfer — prova: `PlatformCoordinatorActionsIT` → 3/3; regressão `InviteIT`, `CoordinationTransferIT`, `CoordinationTransferKeepUnitsIT`, `FeatureFlagsIT`, `SubscriptionLifecycleIT`, `SubscriptionGuardIT`, `PlatformIsolationIT` → 52/52
- T6 — arquivos: docs/openapi.yaml, PlatformActionsIsolationIT — prova: `PlatformActionsIsolationIT` → 3/3; `OpenApiContractTest,ContractRoutesTest,NoVendorNamesTest` → 8/8
- T7 — arquivos: mocks/platform.ts, mocks/handlers.ts, pt-BR.json — prova: `npx vitest run src/features/platform src/mocks src/i18n src/test/baseComponentClasses.test.ts src/routes.test.ts` → passou
- T8 — arquivos: PlatformOrganizationActions.tsx, PlatformOrganizationFeatures.tsx, usePlatformOrganizationActions.ts, PlatformOrganizationPage.tsx, usePlatformOrganization.ts, testes — prova: `npx vitest run src/features/platform` (33/33), `npm run lint`, `npm run typecheck` → limpos
- T9 — arquivos: visual/casos.ts, e2e/plataforma.spec.ts, referências — prova: `npm run e2e -- plataforma.spec.ts` → 1/1; `test:visual:docker -- -g plataforma-organizac` → 12/12

Testes do item: PlatformSubscriptionActionsIT, PlatformActionsIT, PlatformFeaturesIT, PlatformCoordinatorActionsIT, PlatformActionsIsolationIT, PlatformOrganizationDetailIT, SubscriptionSituationTest, PlatformOrganizationActions.test.tsx, PlatformOrganizationPage.test.tsx, e2e plataforma.spec.ts.
Desvios: Scope passou a public; resendCoordinator(actor, org) sem linkId (acha o convite pendente sozinho); ITs novos no pacote identity com AuthBase/HTTP, não SubscriptionBase; sem commit por etapa (a construção não commita); e2e cobre só o Dono (o Suporte só ver a transferência está no vitest); o mock não troca o Coordenador na ficha depois da transferência.
Referências visuais: plataforma-organizacao (4, ganhou Ações e interruptores) e plataforma-organizacao-acoes (4, novo); conferência sem atualizar → 12/12.
Não é do item: nada.

### Correção da entrega
- conflito com a base (`V100` repetido com `V100__signup_email_confirmation.sql` da #147; merge da `dev` já concluído em `0e6f1df7`) — causa: produto (número de migração) — arquivos: `V100__platform_organization_actions.sql` renomeada para `V101__platform_organization_actions.sql` (git mv) — prova: `bash infra/scripts/numeracao.sh` → ok; `mvnw verify -Dtest='OpenApiContractTest,ContractRoutesTest,NoVendorNamesTest' -Dit.test='PlatformOrganizationDetailIT,PlatformActionsIT,PlatformSubscriptionActionsIT,PlatformCoordinatorActionsIT,PlatformFeaturesIT,PlatformActionsIsolationIT'` → passou (o `V100__platform...` velho em `target/classes` foi removido; causava "mais de uma migração com versão 100" só local).


### Correção da rodada 3 (CI: JaCoCo do pacote `subscription`)
- causa: produto — `PlatformSubscriptionActions.replaceDiscount` e `endDiscount` tinham `catch (NoSuchElementException) { throw conflict(); }` inalcançável, porque `requireActive` já confere, com a assinatura travada, que o desconto é o ativo; as linhas do `catch` ficavam sem cobertura (pacote exige 100%) — arquivos: `PlatformSubscriptionActions.java` (catch e import removidos; o 409 de desconto não ativo continua em `requireActive`) — prova: `mvnw verify -Dtest=SubscriptionSituationTest -Dit.test='PlatformSubscriptionActionsIT,PlatformActionsIT,PlatformActionsIsolationIT'` → testes passaram (só o `check` do JaCoCo falha, esperado em execução parcial); relatório JaCoCo: nenhuma linha não coberta (`nc`) em `PlatformSubscriptionActions`, `Scope` e `SubscriptionSituation`. O `verify` completo com JaCoCo roda no CI. Falha do `DeleteAccountCard.test.tsx` é instável fora do item (#978), sem mudança.
Tempos: construir +4 min (rodada 3).

## Verificação

### Rodada 1 — OK — 2026-12-17, estado 53084fb610a36b36684200adefaec7af4628c6fa

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `PlatformActionsIsolationIT` 3/3 (perfis, 401, 2FA, Suporte, 404, 400, CSRF) |
| CA2 | PASSOU | `PlatformActionsIsolationIT` (isolamento A/B) |
| CA3 | PASSOU | `PlatformActionsIT` (cortesia, 0 e 366, sem assinatura) |
| CA4, CA5 | PASSOU | `PlatformActionsIT.discounts`; `PlatformSubscriptionActionsIT.discounts` |
| CA6, CA7, CA8 | PASSOU | `PlatformActionsIT.suspendAndCancel`, `PlatformSubscriptionActionsIT` 3/3, `SubscriptionSituationTest` 5/5 (guarda recusa leitura e escrita, notificação e `status_changed` sem repetição) |
| CA9 | PASSOU | `PlatformActionsIT.refund` |
| CA10, CA11 | PASSOU | `PlatformCoordinatorActionsIT` 3/3 (429 na 4ª, `LAST_UNIT_ADMINISTRATOR`) |
| CA12 | PASSOU | `PlatformFeaturesIT` 1/1 |
| CA13 | PASSOU | `PlatformOrganizationDetailIT` 8/8, `PlatformOrganizationDetailPrivacyIT` 2/2 |
| CA14, CA15 | PASSOU | `PlatformOrganizationActions.test.tsx`, `PlatformOrganizationPage.test.tsx`; e2e `plataforma.spec.ts` (Dono suspende e reativa) 1/1 |
| CA16 | PASSOU | visual `-g plataforma-organizac` 12/12 sem `--update-snapshots`; axe/360 px nos testes de tela (passaram em `npm test`) |

Comandos: `numeracao.sh` ok; `mvnw test` 220/220; ITs do item e de regressão (Platform*IT, InviteIT, CoordinationTransfer*IT, FeatureFlagsIT, SubscriptionGuardIT, PlatformIsolationIT) 61/61; `OpenApiContractTest,ContractRoutesTest,NoVendorNamesTest` 8/8; front `lint`, `typecheck`, `build` limpos; `npm test` 361 arquivos / 4216 testes; `npm run e2e -- plataforma.spec.ts` 1/1; visual 12/12.
Instáveis: nenhum.
Achados:
- sugestão, código, `V100__platform_organization_actions.sql` — a `origin/dev` já tem `V100__signup_email_confirmation.sql` (#147) e mexeu em `docs/openapi.yaml`, `pt-BR.json`, `mocks` e `visual/casos.ts`. Na entrega, ao trazer a `dev`, renumerar a migração para V101 (próximo livre) e resolver os conflitos mantendo os dois lados; `bash infra/scripts/numeracao.sh` deve passar na árvore mesclada.
- sugestão, especificação — "Desvios" do arquivo: e2e cobre só o Dono (aceito, o Suporte está no vitest).

### Rodada 2 — OK — 2026-12-17, estado 9e4eaf579045b1cc0d4a948847ee11acdbff30a5

Todos os critérios CA1 a CA16: mantidos da rodada 1, reconferidos pelos testes abaixo (a mudança desde a rodada 1 é a renumeração V100 para V101 e a mesclagem da `dev` com a #147).

Comandos: `numeracao.sh` ok; sem marcas de conflito em openapi, pt-BR e casos.ts; pt-BR.json válido; `mvnw verify` com OpenApiContractTest, ContractRoutesTest, NoVendorNamesTest, SubscriptionSituationTest e ITs Platform* (6), PlatformOrganizationDetailPrivacyIT, SignupEmailConfirmationIT, InviteIT, CoordinationTransferIT → exit 0; front `lint`, `typecheck`, `build` limpos; `npm test` 363 arquivos / 4236 testes; e2e plataforma.spec.ts e cadastro-email.spec.ts 2/2; visual `-g plataforma-organizac` 12/12 sem atualizar.
Não rodou: `mvnw test` completo (rodada 1: 220/220; a mesclagem só trouxe a #147, coberta pelo IT dela).
Instáveis: nenhum.
Achados: nenhum. Achado da rodada 1 (renumerar V100) resolvido: migração é V101.

## Entrega

- O que muda: o painel da plataforma ganha as ações sobre a organização (cortesia, desconto, suspender, reativar, cancelar, reembolso, transferir coordenação, reenviar convite do Coordenador) e o bloco de interruptores de recursos. Migração `V102__platform_organization_actions.sql` (`platform_feature`, marca de suspensão, desconto ativo), endpoints em `PlatformActionsController` e `docs/openapi.yaml`, MSW e telas em `frontend/src/features/platform`.
- Verificação: rodada 4 OK no estado `c2a738af` (rodadas 1 a 3 anteriores, antes da renumeração e da correção de JaCoCo); regressão local da verificação registrada em "Verificação".
- Decisões: D1 a D10 acima (entre elas: botão de modo suporte fica para a #133; ações não pedem senha nova; suspender grava marca e não nova situação gravada à mão).
- Limitações: anexo da comprovação de transferência fica para depois (D5); e2e cobre só o Dono, o Suporte está coberto no vitest.
- Número repetido resolvido: a `origin/dev` traz `V100__signup_email_confirmation.sql` (#147) e `V101__signup_first_invoice.sql` (#148); esta migração é `V102` (`numeracao.sh` ok), feito na correção registrada em "Verificação".
- CI do PR #999 (`ac1d80c8`, anterior às correções): `ci-gate` vermelho por JaCoCo do pacote `subscription` (corrigido na rodada 3) e teste instável `DeleteAccountCard.test.tsx` (#978). Estado novo do PR vai no comentário de merge.

### CI do PR #999 (run 49991059542, head `ac1d80c8`) — CORRIGIR_CODIGO

- Falha nova do item: job `backend` (`./mvnw -B verify`) → JaCoCo `check`: "Rule violated for package br.com.ctcore.subscription: lines covered ratio is 0.99, but expected minimum is 1.00". O pacote `subscription` exige 100%; o código novo do item (`PlatformSubscriptionActions`, `Scope`, `SubscriptionSituation` e afins) tem ao menos uma linha sem cobertura. A regressão local da verificação rodou só `mvnw test` e os `*IT` do item, não o `verify` completo com JaCoCo. Correção: a `construir --corrigir` acha a linha descoberta (relatório JaCoCo do `verify`) e cobre com teste.
- Falha de teste instável (não é do item): job `frontend` (`npm run test:cov`) → `src/features/account/DeleteAccountCard.test.tsx:76` "sem permissão: 403", `findByText("Você Não Tem Acesso")` não encontrado. Rerun isolado local passou 14/14. Registrado no comentário da #978 (instabilidade já aberta).
- Job `ci-gate` vermelho por causa dos dois acima. `e2e`, `visual (1/2)`, `visual (2/2)`, `security`, `image-backend`, `image-frontend` passaram.

### Rodada 3 — OK — 2026-12-17, estado 7f84d7b51f9abb9f4c56a66919a97401e77ec662

Todos os critérios CA1 a CA16: mantidos da rodada 2. A mudança desde então é só a remoção dos `catch (NoSuchElementException)` inalcançáveis em `PlatformSubscriptionActions.replaceDiscount` e `endDiscount`; o 409 de desconto não ativo continua em `requireActive` e segue coberto por `PlatformSubscriptionActionsIT` e `PlatformActionsIT`. Achado do CI (JaCoCo do pacote `subscription`) resolvido.

Comandos: `mvnw verify` completo com JaCoCo (investigação do CI): 220 unitários e 1396 ITs, 1 falha em `PlatformAccessIT.funnelEventHasOnlyKindAndTime` (colunas duplicadas no resultado), fora do item (não tocado); o `check` do JaCoCo não chegou a rodar por causa dela. `PlatformAccessIT` isolado: 3/3. `mvnw verify -Dtest=SubscriptionSituationTest -Dit.test='PlatformSubscriptionActionsIT,PlatformActionsIT,PlatformActionsIsolationIT,PlatformCoordinatorActionsIT,PlatformFeaturesIT'` → 5 + 14 testes passaram; relatório JaCoCo: `PlatformSubscriptionActions` 0 linhas perdidas (56 cobertas), `Scope` 0, `SubscriptionSituation` 0.
Não rodou: front-end (nenhuma mudança desde a rodada 2); o `check` do JaCoCo de todo o pacote `subscription` fica para o CI.
Instáveis: `PlatformAccessIT.funnelEventHasOnlyKindAndTime` — 1 falha na execução completa, passa isolado (1 de 1 reexecução; só 1 reexecução feita); não é do item.
Achados: nenhum obrigatório.

### Correção da entrega (número repetido V101)
- causa: produto (número de migração) — `V101__platform_organization_actions.sql` renomeada para `V102__platform_organization_actions.sql` (git mv), porque a `dev` trouxe `V101__signup_first_invoice.sql` (#148); a `dev` não foi mexida. Cabeçalho da migração não cita o número — prova: `bash infra/scripts/numeracao.sh` → ok; `mvnw verify -Dtest='OpenApiContractTest,ContractRoutesTest,NoVendorNamesTest' -Dit.test='PlatformOrganizationDetailIT,PlatformActionsIT,PlatformSubscriptionActionsIT,PlatformCoordinatorActionsIT,PlatformFeaturesIT,PlatformActionsIsolationIT' -Djacoco.skip=true` → exit 0 (o `V101__platform...` velho foi removido de `target/classes`).
Tempos: construir +3 min (correção da entrega).

### Rodada 4 — OK — 2026-12-17, estado c2a738afea9041ee25acf344a20d284342c4667c

Todos os critérios CA1 a CA16: mantidos da rodada 3. A mudança desde então é a renumeração V101 para V102 e a mesclagem da `dev` com a #148 (que tocou `Subscriptions` e `Discounts`, sem conflito com o item).

Comandos: `numeracao.sh` ok; sem marcas de conflito; `mvnw verify` (sem JaCoCo) com `OpenApiContractTest`, `ContractRoutesTest`, `NoVendorNamesTest`, `SubscriptionSituationTest` e ITs `Platform*IT`, `SignupFirstInvoiceIT`, `SignupActivationIT`, `SignupDailyJobIT`, `SubscriptionLifecycleIT`, `SubscriptionGuardIT`, `InviteIT`, `CoordinationTransferIT` → exit 0; front `lint`, `typecheck`, `build` limpos; vitest de `features/platform`, `mocks`, `i18n`, `baseComponentClasses`, `routes` → 81 arquivos / 610 testes; e2e `plataforma.spec.ts` 1/1; visual `-g plataforma-organizac` 12/12 sem atualizar.
Não rodou: `npm test` completo e `mvnw test` completo (nada novo no item desde a rodada 3; ficam para o CI); `check` do JaCoCo (só CI).
Instáveis: nenhum.
Achados: nenhum.
