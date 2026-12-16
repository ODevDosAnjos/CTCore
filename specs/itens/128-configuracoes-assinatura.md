# 128 — RF-ASS-01 · Configurações › Assinatura

Origem: issue #128 (marco 1.0, módulo: assinatura) e `docs/especificacao/16-assinatura.md` (RF-ASS-01 a 03, RN-ASS-20 a 23). Branch: `item/128-configuracoes-assinatura`.
Tempos: especificar 12 · construir 50 (2 correções) · verificar 37 (regressão 33; 2 rodadas) · entregar 1

## 1. Objetivo

Dar ao Coordenador a tela Configurações › Assinatura, em três abas: **Resumo** (situação, vagas de Administrador hoje por unidade com o nome de quem ocupa, pico do ciclo, desconto, previsão e data da próxima fatura), **Faturas** (histórico com recibo e "Pagar" na fatura em aberto) e **Pagamento** (forma de pagamento com troca de cartão, dados de cobrança e "Cancelar assinatura"). O servidor (#127) já tem situação, faturas, pagamento e cancelamento; este item completa a API com o que a tela precisa (vagas por unidade, cartão, dados de cobrança) e passa o titular e o CNPJ ou CPF de Organização › Geral para cá.

Fora do escopo: a faixa de aviso e os botões desabilitados em somente leitura (RF-ASS-04 e 05, #130 e #131); a conexão real com o provedor de cartão e de Pix (Sprint 23); o painel da plataforma; o aceite de Termos; PDF de recibo gerado no servidor (D3); envio das faturas ao e-mail de cobrança (D5).

## 2. Requisitos

- R1: a rota `/configuracoes/assinatura` abre a tela para o Coordenador, dentro da moldura, e entra no menu (sai o estado "off"); aba ativa em `?aba=resumo|faturas|pagamento` (padrão resumo).
- R2: Resumo mostra situação, vagas ativas hoje por unidade com o nome de quem ocupa, pico de vagas do ciclo, desconto ativo (tipo, valor e até quando), previsão da próxima fatura (base, vagas, desconto, total) e a data dela; o vínculo do Coordenador nunca aparece como vaga (RN-ASS-21, 22).
- R3: Faturas lista o histórico, da mais nova para a mais antiga, com período, vencimento, valor, situação e "Recibo" nas pagas; a fatura em aberto tem "Pagar" (RF-ASS-02).
- R4: "Pagar" oferece cartão, Pix e boleto; o cartão usa o formulário que só devolve o código do provedor (RN-PAG-08) e pode guardar o cartão para renovar; o resultado (pago, pendente com código Pix, recusado) é mostrado e a tela atualiza (RN-ASS-06, 08).
- R5: Recibo de fatura paga mostra organização, titular, período, composição (base, vagas, desconto, total), forma e data do pagamento, e imprime pelo navegador (D3).
- R6: Pagamento mostra a forma de pagamento (cartão guardado com renovação automática, ou "sem cartão guardado") e permite trocar o cartão pelo formulário do provedor; o servidor guarda só a referência e audita a troca.
- R7: Pagamento mostra e edita os dados de cobrança (titular, CNPJ ou CPF, e-mail das faturas), só o Coordenador, com validação de CNPJ ou CPF e de e-mail; sai de Organização › Geral, que deixa de mostrá-los e de gravá-los (D4).
- R8: "Cancelar assinatura" abre confirmação com a data até quando tudo funciona e o prazo de exportação, a palavra CANCELAR digitada e a senha (RN-ASS-10); com cancelamento agendado o botão some e a tela mostra até quando funciona.
- R9: a tela tem os quatro estados (carregando, vazio nas faturas, erro com tentar de novo, sem permissão), funciona a partir de 360 px, passa no axe nos dois temas e seus textos estão em `pt-BR.json`.
- R10: as rotas novas (`PUT /subscription/card`, `PUT /subscription/billing`) são só do Coordenador, isoladas por organização, com auditoria sem dado de cartão nem documento completo, e não são barradas por somente leitura ou suspensão (D6).
- R11: o OpenAPI, os handlers MSW e o seed batem com a implementação.

## 3. Critérios de aceite

- CA1 (R1): dado o Coordenador, quando abre `/configuracoes/assinatura`, então a tela aparece dentro da moldura com o item "Assinatura" no menu de Configurações e a aba Resumo; `?aba=faturas` abre Faturas; aba inválida cai em Resumo.
- CA2 (R1, R9): dado o Administrador ou o Professor, quando abre o endereço, então vê "sem permissão" e o menu não mostra "Assinatura".
- CA3 (R2): dada organização com Administradores em duas unidades e o Coordenador também Administrador de uma, quando o Coordenador abre o Resumo, então a lista de vagas tem uma linha por (unidade, Administrador), sem o Coordenador, e o total bate com "vagas hoje".
- CA4 (R2): dado pico 3 no ciclo e 2 vagas hoje, quando abre o Resumo, então mostra "Pico do ciclo: 3" e a previsão cobra 3 vagas; trocar o Administrador de uma unidade no mesmo ciclo não muda o pico (reuso de `SeatPeaks`, #127).
- CA5 (R2): dado desconto de 20% com 2 ciclos restantes, quando abre o Resumo, então mostra "20%" e "por mais 2 ciclos"; desconto sem prazo mostra "sem prazo"; sem desconto, a linha mostra "Nenhum".
- CA6 (R3): dadas 3 faturas, quando abre Faturas, então vêm da mais nova para a mais antiga; as pagas têm "Recibo", a aberta tem "Pagar"; sem faturas aparece o estado vazio.
- CA7 (R4): dado cartão aprovado, quando paga a fatura aberta, então a mensagem diz que foi paga, a fatura passa a paga e a situação no Resumo volta a Ativa; com cartão recusado, a fatura segue aberta e a mensagem diz que o cartão foi recusado e que nada foi cobrado.
- CA8 (R4): dado Pix, quando paga, então mostra o código Pix para copiar e "aguardando confirmação"; boleto mostra "aguardando confirmação"; provedor desligado (503 `PAYMENT_UNAVAILABLE`) mostra erro claro e a fatura segue aberta.
- CA9 (R4): dado clique duplo em "Pagar", então a mesma `Idempotency-Key` é enviada e a cobrança não duplica.
- CA10 (R5): dada fatura paga, quando abre "Recibo", então a janela mostra a composição e "Imprimir" chama a impressão do navegador; fatura em aberto não tem recibo.
- CA11 (R6, R10): dado token de cartão válido, quando o Coordenador troca o cartão, então `PUT /subscription/card` guarda a referência, liga a renovação automática e grava `subscription.card_changed` sem o token nem a referência; token vazio dá 400 com `field`; Administrador 403; organização sem assinatura 404; outra organização nunca é afetada.
- CA12 (R7, R10): dados válidos, quando salva, então `PUT /subscription/billing` grava titular, documento (só dígitos) e e-mail, sobe a versão da organização e audita com o documento mascarado; CNPJ ou CPF inválido, e-mail inválido ou titular com mais de 160 caracteres dão 400 com `field`; campos vazios limpam o valor; Administrador 403.
- CA13 (R7): dado o Coordenador, quando abre Organização › Geral, então os campos de titular e documento não existem e o `PATCH /organization` não os altera nem os apaga.
- CA14 (R8): dado assinatura ativa, quando clica em "Cancelar assinatura", então a janela mostra a data do fim do ciclo e o prazo de exportação de 30 dias, exige digitar CANCELAR e a senha, e só então chama `POST /subscription/cancel`; senha errada ou palavra errada não cancela e mostra o erro no campo.
- CA15 (R8): dado cancelamento agendado, quando abre Pagamento, então não há botão de cancelar e há o texto "funciona até <data>; exporte seus dados até <data>".
- CA16 (R9): dado erro de rede no carregamento, então a tela mostra o erro com "Tentar de novo"; durante o carregamento mostra esqueleto só na área central; a 360 px o conteúdo não rola na horizontal; axe sem violação nos dois temas.
- CA17 (R10): dadas as duas rotas novas e as já existentes, então há teste de perfis (Coordenador, Administrador, Professor, Aluno, sem sessão) e de isolamento entre organizações; com a assinatura em Somente leitura e em Suspensa, as duas rotas continuam respondendo.
- CA18 (R11): `OpenApiContractTest` e `ContractRoutesTest` passam; o teste do MSW cobre as rotas novas e os campos novos de `GET /subscription`.

## 4. Plano técnico

**Etapa 1: servidor.** **Etapa 2: tela (Resumo, Faturas, Pagar, Recibo).** **Etapa 3: Pagamento (cartão, dados de cobrança, cancelar) e retirada do titular de Organização.** **Etapa 4: rota, e2e, visual, spec.** Cada etapa termina com `lint`, `typecheck`, testes do item e um commit.

- Dados: migração nova no próximo número livre da `dev` (hoje V94): `alter table organization add column billing_email text check (billing_email is null or char_length(billing_email) <= 254)`. Nada mais: titular e documento já são `organization.holder_name` e `holder_document` (V3, V12, V64); o cartão fica em `subscription.card_reference` (V93). Seed: acrescentar vagas, Administradores em unidades e e-mail de cobrança ao `infra/seed/33-assinatura.sql` existente (ou novo `NN-` no próximo número livre, se o 33 já estiver na `dev` sem espaço).
- API (`docs/openapi.yaml`, `/subscription`):
  - `GET /subscription` ganha, para o Coordenador (nulos para o Administrador): `seatList` (`[{unitId, unitName, adminName}]`, ordenado por unidade e nome; vem da view `admin_seat` com `unit` e `account.name`, caindo para o e-mail quando o nome é nulo), `exportDays` (30, `SubscriptionSituation.EXPORT_DAYS`), `billing` (`{holderName, holderDocument, billingEmail}`; documento só dígitos) e `card` (`{saved: boolean, renewAutomatically: boolean}`; nunca a referência).
  - `PUT /subscription/card` `{cardToken}`: Coordenador, CSRF; 200 `{saved: true, renewAutomatically: true}`.
  - `PUT /subscription/billing` `{holderName, holderDocument, billingEmail}`: Coordenador, CSRF; 200 com `billing`.
  - Erros: 400 `VALIDATION_ERROR` com `field`; 403; 404 sem assinatura; 503 `PAYMENT_UNAVAILABLE` se o provedor está desligado na troca de cartão.
  - `PATCH /organization` e `OrganizationView` perdem `holderName` e `holderDocument` (D4); o OpenAPI muda junto.
- Interface: nova pasta `frontend/src/features/subscription/` com `SubscriptionPage` (modelo de tela de Configurações com abas por `useTabParam`, como `OrganizationSettingsPage`), `SummaryTab`, `InvoicesTab`, `PaymentTab`, `PayInvoiceDialog` (cartão com `CardForm`, Pix, boleto), `ReceiptDialog`, `ChangeCardDialog`, `BillingDataCard`, `CancelSubscriptionDialog` (reautenticação com `/auth/reauth` ação `CANCEL_SUBSCRIPTION`, no padrão de `TransferCoordinationDialog`), `useSubscription` e `useInvoices` (`useApiQuery`). Componentes base e tokens da vitrine; nada de cor ou espaçamento solto fora dos componentes base (`baseComponentClasses.test.ts`). Estados: carregando (esqueleto na área central), vazio (faturas), erro com tentar de novo, sem permissão. `CardForm` hoje mora em `features/portal/`: importar de lá, sem mover, e, se o import cruzado reprovar em algum teste de arquitetura, mover para `components/` com o teste junto.
- Segurança: `Permissions` com `Permission.SUBSCRIPTION` FULL nas duas rotas novas; a troca de cartão guarda só a referência de `gateway.saveCard(token)` e nunca grava token nem referência na auditoria (`subscription.card_changed` leva só `{renewAutomatically: true}`); dados de cobrança auditados com o documento mascarado, como `OrganizationProfile.auditValues`; e-mail validado no servidor; as duas rotas já ficam livres do `SubscriptionGuardFilter` por estarem em `/api/v1/subscription/**`.
- Arquivos, a alterar (vistos no repositório): `backend/.../subscription/Subscriptions.java` (`View` com `seatList`, `exportDays`, `billing`, `card`; nova leitura das vagas por unidade); `SubscriptionController.java` (as duas rotas); `backend/.../organization/OrganizationProfile.java` e `OrganizationController.java` (`OrganizationView` e `update` sem titular e documento; `lockedRow` e `auditValues` seguem lendo as colunas para a auditoria e a versão); `docs/openapi.yaml`; `docs/especificacao/16-assinatura.md` (detalhe da tela e do e-mail de cobrança) e `01-organizacao-e-isolamento.md` (RF-ORG-01: titular sai da aba Geral); `frontend/src/routes.ts` (tira `"off"` de `subscription`); `frontend/src/App.tsx` (mapa de telas); `frontend/src/features/organization/BrandCard.tsx`, `OrganizationSettingsPage.tsx`, `useOrganization.ts` (sem titular) e os testes `BrandCard.test.tsx`, `OrganizationSettingsPage.test.tsx`; `frontend/src/mocks/handlers.ts` (campos novos e as duas rotas; `organization` sem titular); `frontend/src/i18n/pt-BR.json`; `frontend/visual/casos.ts`; `infra/seed/33-assinatura.sql`; testes de menu `buildMenu.test.ts` (Coordenador vê "Assinatura").
- Arquivos, a criar: migração `V94__organization_billing_email.sql` (conferir o próximo número); `SubscriptionScreenIT` (testes de servidor desta tela; a lista de vagas por unidade entra em `SeatPeaks.list`); os arquivos de `features/subscription/` acima com testes ao lado; `frontend/e2e/assinatura.spec.ts`; `frontend/src/mocks/subscription.msw.test.ts` (já existe: ampliar).
- Reuso: `SeatPeaks.current/peak`, `Invoicing.compose`, `InvoicePayments`, `Cancellation`, `Permissions`, `AuditService`, `HolderDocument.normalize` e `NewUnit.limited` (validação do titular, hoje em `OrganizationProfile`), `PaymentGateway.saveCard`; no front `CardForm`, `useApiQuery`, `useTabParam`, `Tabs`, `PageHeader`, `Field`, `isValidCpfOrCnpj`, `formatCpfCnpj`, padrão de reautenticação de `TransferCoordinationDialog`, `states.tsx` (quatro estados).
- Riscos: retirar o titular do `PATCH /organization` quebra testes e telas que o enviam (busca por `holderName` e `holderDocument` em back e front, incluindo `OrganizationProfileIT` ou equivalente, o seed e o canvas de testes `telasCanvas*`); o `PATCH` não pode apagar o titular por omissão (CA13); as referências visuais de Organização › Geral mudam (só a dela, regerar e listar no PR); o texto do tom (`tone.test.ts`, `textos.test.ts`) reprova texto fora do padrão; número da migração e do seed podem colidir com outro item (`bash infra/scripts/numeracao.sh`).

## 5. Tarefas

- [x] T1 (etapa 1): migração `billing_email`, `SeatPeaks.list` e `Subscriptions.View` com `seatList`, `exportDays`, `billing`, `card` — cobre CA3, CA4, CA5 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=SubscriptionScreenIT -Djacoco.skip=true` e `bash infra/scripts/numeracao.sh`
- [x] T2 (etapa 1): `PUT /subscription/card` e `PUT /subscription/billing` (validação, auditoria, versão da organização) e `OrganizationProfile` sem titular — cobre CA11, CA12, CA13, CA17 — prova: `... -Dit.test=SubscriptionScreenIT,SubscriptionIsolationIT ...` e o IT do perfil da organização alterado
- [x] T3 (etapa 1): `docs/openapi.yaml` (campos, rotas, `OrganizationView`), `docs/especificacao/16` e `01` — cobre CA18 — prova: `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest'`
- [x] T4 (etapa 1): handlers MSW, seed e `subscription.msw.test.ts` — cobre CA18 — prova: `cd frontend && npx vitest run src/mocks/subscription.msw.test.ts` e `SeedDataIT`
- [x] T5 (etapa 2): `SubscriptionPage` com abas, `SummaryTab`, hooks e textos pt-BR, quatro estados — cobre CA1, CA2, CA3, CA4, CA5, CA16 — prova: `cd frontend && npx vitest run src/features/subscription/SubscriptionPage.test.tsx`
- [x] T6 (etapa 2): `InvoicesTab`, `PayInvoiceDialog` e `ReceiptDialog` — cobre CA6, CA7, CA8, CA9, CA10 — prova: `npx vitest run src/features/subscription/InvoicesTab.test.tsx src/features/subscription/PayInvoiceDialog.test.tsx src/features/subscription/ReceiptDialog.test.tsx`
- [x] T7 (etapa 3): `PaymentTab` com `ChangeCardDialog` — cobre CA11 — prova: `npx vitest run src/features/subscription/PaymentTab.test.tsx`
- [x] T8 (etapa 3): `BillingDataCard` (titular, documento, e-mail, validação) — cobre CA12 — prova: `npx vitest run src/features/subscription/BillingDataCard.test.tsx`
- [x] T9 (etapa 3): `CancelSubscriptionDialog` — cobre CA14, CA15 — prova: `npx vitest run src/features/subscription/CancelSubscriptionDialog.test.tsx`
- [x] T10 (etapa 3): titular fora de Organização › Geral (`BrandCard`, `OrganizationSettingsPage`, `useOrganization`, testes e MSW) — cobre CA13 — prova: `npx vitest run src/features/organization`
- [x] T11 (etapa 4): rota sem `"off"`, `App.tsx`, menu e testes de rota; `buildMenu.test.ts` — cobre CA1, CA2 — prova: `npx vitest run src/routes src/features/permissions` e `npx vitest run src/test/shell.test.ts src/test/noInternalAnchors.test.ts src/test/routePattern.test.ts`
- [x] T12 (etapa 4): axe nos dois temas e 360 px na tela e nas janelas — cobre CA16 — prova: `npx vitest run src/features/subscription` (testes de acessibilidade ao lado)
- [x] T13 (etapa 4): `e2e/assinatura.spec.ts`, a tela abrindo dentro da moldura e o fluxo de pagar e cancelar — cobre CA1, CA7, CA14 — prova: `cd frontend && npm run e2e -- e2e/assinatura.spec.ts`
- [x] T14 (etapa 4): casos visuais `configuracoes-assinatura` (uma por aba) e regerar `configuracoes-organizacao` com `npm run test:visual:docker -- --update-snapshots -g "configuracoes-assinatura|configuracoes-organizacao"`, mais `telasCanvas*` e `tokens` — não cobre critério: o visual é a prova de R9 — prova: `npx vitest run src/features/telasCanvas419.test.ts src/features/telasCanvas420.test.ts src/features/telasCanvas421.test.ts src/features/telasCanvas422.test.ts src/features/telasCanvas423.test.ts src/components/tokens.test.ts`

## 6. Decisões

- D1: o texto da issue manda o canvas `ConfigAssinatura.dc.html`, mas ele mostra "Faixas de preço" do modelo antigo (retirado em 19/11/2026). Vale a especificação (base mais vagas) e a vitrine; o canvas só orienta a ordem dos cartões.
- D2: "até quando" do desconto é mostrado em ciclos restantes ("por mais 2 ciclos", "sem prazo"), que é o que o servidor sabe; data exata exigiria projetar ciclos futuros. Alternativa: calcular a data no servidor.
- D3: recibo é uma janela da própria tela, montada com os dados da fatura e do titular, impressa pelo navegador (Salvar como PDF). Sem endpoint nem PDF no servidor. Alternativa: `GET /subscription/invoices/{id}/receipt` em PDF, que pede biblioteca e modelo; fica para quando houver nota fiscal.
- D4 (muda o comportamento): titular, CNPJ ou CPF e e-mail das faturas passam a ser editados só em Assinatura › Pagamento; Organização › Geral não os mostra e o `PATCH /organization` não os recebe (a especificação 01 já diz isso). O e-mail de cobrança é uma coluna nova, `organization.billing_email`, porque não existia. Alternativa: manter nos dois lugares, descartada porque a issue manda tirar.
- D5 (muda o comportamento): o e-mail de cobrança é guardado e mostrado, mas os avisos de vencimento seguem para os Coordenadores pela notificação. Mandar a fatura para esse endereço exige mudar `Notifications` e os modelos de e-mail; vira sugestão de issue (envio das faturas ao e-mail de cobrança). Se o dono quiser que isso entre aqui, só o texto do rótulo muda hoje. Marcar `decidido pelo agente` na issue.
- D6: as duas rotas novas ficam livres da barreira de somente leitura e suspensão, como as demais de `/subscription/**`: trocar o cartão e corrigir os dados é como a pessoa volta a pagar.
- D7: cartão guardado é mostrado sem os últimos dígitos ("cartão guardado, renovação automática"), porque o servidor guarda só a referência opaca do provedor. Alternativa: gravar `card_last4` na troca; fica para a conexão real, quando o provedor devolve a bandeira e os dígitos.
- D8: o Administrador não vê a tela: a rota exige Coordenador, o menu não mostra o item e o endereço direto mostra "sem permissão". A faixa de aviso dele é do #130.
- D9: o texto "sem permissão" vem de `GET /subscription` sem os campos do Coordenador (Administrador) ou do 403 (demais perfis).
- Suposição: `account.name` existe e pode ser nulo (V6); a lista cai para o e-mail. Se o nome tiver outra regra de exibição, só a consulta muda.
- Suposição: o simulador de pagamento aceita `saveCard` para a troca de cartão como já faz no pagamento (#127); se o adaptador real exigir outro fluxo, só o adaptador muda.
- Suposição: o 33 de `infra/seed` existe na `dev` (visto); se outro item usar o número seguinte antes, renumerar o novo.

## Construção

- T1: `V94__organization_billing_email.sql`, `SeatPeaks.list`, `Subscriptions.View` (seatList, exportDays, billing, card). `SubscriptionScreenIT` (6 testes) e `bash infra/scripts/numeracao.sh`: verdes.
- T2: `SubscriptionSettings` (novo serviço), `PUT /subscription/card` e `PUT /subscription/billing`, `OrganizationProfile` sem titular (`holderOutOfPatch`, CA13). `SubscriptionScreenIT`, `SubscriptionIsolationIT` (4), `OrganizationProfileIT` (20) e `OrganizationRouteIT` (3): verdes.
- T3: `docs/openapi.yaml`, `docs/especificacao/16-assinatura.md` e `01-organizacao-e-isolamento.md`. `OpenApiContractTest,ContractRoutesTest`: 7 verdes.
- T4: handlers MSW, `infra/seed/33-assinatura.sql` (só o e-mail de cobrança), `subscription.msw.test.ts` e `organization.msw.test.ts`. Vitest e `SeedDataIT` (29): verdes.
- T5: `frontend/src/features/subscription/` (`SubscriptionPage`, `SubscriptionPane`, `SummaryTab`, `useSubscription`), bloco `subscription` em `pt-BR.json`. `SubscriptionPage.test.tsx` (11): verde.
- T6: `InvoicesTab`, `PayInvoiceDialog`, `ReceiptDialog`. `InvoicesTab.test.tsx` (10, cobre as três janelas): verde.
- T7, T8, T9: `PaymentTab`, `ChangeCardDialog`, `BillingDataCard`, `CancelSubscriptionDialog`. `PaymentTab.test.tsx` (11, cobre as três): verde.
- T10: titular fora de Organização › Geral (`BrandCard`, página, hook, RulesTab, testes, MSW, `e2e/organizacao.spec.ts`, `visual/telas.visual.ts`). `npx vitest run src/features/organization` e `e2e/organizacao.spec.ts` (6): verdes.
- T11: `routes.ts` sem `"off"`, `App.tsx`, `buildMenu.test.ts` ajustado (Assinatura entra para o Coordenador; Administrador não vê). `src/routes`, `src/features/permissions`, `shell`, `noInternalAnchors`, `routePattern`, `baseComponentClasses`, `src/i18n`: verdes.
- T12: axe nos dois temas a 360 px nas três abas e nas janelas, dentro dos testes acima: verdes.
- T13: `e2e/assinatura.spec.ts` (@critical): verde, com `e2e/organizacao.spec.ts`.
- T14: NÃO MARCADA. Casos `configuracoes-assinatura`, `-faturas`, `-pagamento` em `visual/casos.ts` e referências novas geradas (12 imagens). O item de menu novo mudou a moldura nas telas de Configurações em 1440 px (conferência sem `--update-snapshots` reprovou 28 casos de `configuracoes-*`); a regeração dessas referências foi bloqueada pelo classificador de permissões. Falta rodar, de dentro de `frontend/`, `npm run test:visual:docker -- --update-snapshots -g "<casos configuracoes-* de 1440>" --workers=2`.
- Lint e typecheck: verdes. `telasCanvas419..423` e `tokens.test.ts`: 322 verdes.

Referências visuais regeradas: `configuracoes-assinatura{,-faturas,-pagamento}-{1440,390}-{claro,escuro}` (novas), `configuracoes-organizacao-{1440,390}-{claro,escuro}` e `configuracoes-organizacao-regras-1440-{claro,escuro}` (titular saiu e menu ganhou Assinatura), `configuracoes-transferir-coordenacao-1440-{claro,escuro}` (menu).

Desvios: seed estendido em `33-assinatura.sql` em vez de arquivo novo; `SubscriptionSettings` é classe nova para não mudar o construtor de `Subscriptions`; auditorias `subscription.card_changed` e `subscription.billing_changed`; testes de tela em três arquivos (`SubscriptionPage`, `InvoicesTab`, `PaymentTab`) em vez de um por componente; chaves `organization.holder*` removidas de `pt-BR.json`; etiqueta `decidido pelo agente` (D4, D5) fica para a entrega.

Não é do item: nenhum.

- T14 (concluída pelo maestro): referências de `configuracoes-*` regeradas no container (156 casos passaram; 66 imagens alteradas, 1440 px pelo item de menu novo, mais `configuracoes-organizacao` 390 pelo titular removido).

## Verificação

### Rodada 1 — CORRIGIR_CODIGO — 2026-12-16, estado e30b1e6c93aff10f33d6ab69a75e2cb53b7bf6e5

| Critério | Status | Evidência |
|---|---|---|
| CA1, CA2 | PASSOU | `SubscriptionPage.test.tsx`, `buildMenu.test.ts`, `e2e/assinatura.spec.ts` verdes |
| CA3, CA4, CA5 | PASSOU | `SubscriptionScreenIT` (6) e `SubscriptionPage.test.tsx` verdes |
| CA6 a CA10 | PASSOU | `InvoicesTab.test.tsx` verde (inclui Idempotency-Key, Pix, boleto, recibo); e2e de pagar verde |
| CA11, CA12, CA17 | PASSOU | `SubscriptionScreenIT` (perfis, isolamento, somente leitura e suspensa), `SubscriptionIsolationIT` (4) |
| CA13 | PASSOU | `OrganizationProfileIT` (20), `OrganizationRouteIT` (3) e testes de `features/organization` |
| CA14, CA15 | PASSOU | `PaymentTab.test.tsx`; e2e de cancelamento verde |
| CA16 | PASSOU | axe nos dois temas e 360 px nos testes de tela; visual dos casos do item verde |
| CA18 | PASSOU | `OpenApiContractTest` e `ContractRoutesTest` dentro de `mvnw test` (217 verdes) |

Comandos:
- `npm run lint && npm run typecheck`: verdes. `npm run build`: verde.
- `npm test` (front): 4025 verdes, 2 falhas (achados abaixo).
- `mvnw test`: 217 verdes. ITs `SubscriptionScreenIT, SubscriptionIsolationIT, OrganizationProfileIT, OrganizationRouteIT, SeedDataIT`: 62 verdes. `numeracao.sh`: verde.
- `npm run e2e -- e2e/assinatura.spec.ts e2e/organizacao.spec.ts`: 6 verdes.
- `npm run test:visual:docker -- -g "configuracoes-assinatura|configuracoes-organizacao|configuracoes-transferir" --workers=2`: 24 passaram, sem `--update-snapshots`.
Instáveis: nenhum.
Achados:
- obrigatório, código, `frontend/src/features/units/SettingsIndexPage.test.tsx` (CA17, teste "sem Assinatura (#787)") — esperado: regressão do `npm test` verde; observado: o Coordenador agora vê o link "Assinatura" entre Unidades e Dados e Segurança, e o teste ainda espera a lista antiga; evidência: `npm test`, AssertionError com `+ "Assinatura"`; corrigir: atualizar a expectativa (e o título do teste) para incluir "Assinatura" na ordem do menu.
- obrigatório, código, `frontend/src/components/ui/status-tone.test.ts` / `frontend/src/components/ui/status-tone.ts` — esperado: toda chave de situação do `pt-BR.json` tem tom; observado: as novas chaves `subscription.*.situation` (AWAITING_PAYMENT, COURTESY, READ_ONLY, SUSPENDED, CANCEL_SCHEDULED) não têm tom; evidência: `npm test`, "toda situação do pt-BR.json e dos tipos tem tom" recebeu esses 5; corrigir: dar tom a essas situações em `status-tone.ts` (e, se a tela usa o selo, usar `toneOf`), com caso no teste.
Sugestões: 0


### Correção da rodada 1
- causa: produto. `SettingsIndexPage.test.tsx` (CA17) esperava a lista antiga — arquivos: `frontend/src/features/units/SettingsIndexPage.test.tsx` (título e ordem com "Assinatura", link para `/configuracoes/assinatura`) — prova: `npx vitest run src/features/units/SettingsIndexPage.test.tsx` → verde.
- causa: produto. Situações `subscription.status.*` sem tom — arquivos: `frontend/src/components/ui/status-tone.ts` (AWAITING_PAYMENT e CANCEL_SCHEDULED warn; READ_ONLY e SUSPENDED danger; COURTESY info), `status-tone.test.ts` (casos novos), `SummaryTab.tsx` (usa `toneOf`; `STATUS_TONE` local removido, tons de ACTIVE/OVERDUE/CANCELED/CLOSED já existiam e não mudaram, sem efeito nas referências visuais) — prova: `npx vitest run src/components/ui/status-tone.test.ts src/features/subscription` → verde.
- `npm run lint` e `npm run typecheck`: verdes. Os 5 testes alterados/ligados: 40 verdes.
Tempos: construir +4 (rodada 1)

### Rodada 2 — OK — 2026-12-16, estado f733cf899230e91835e9ef64b306f9660e82de66

| Critério | Status | Evidência |
|---|---|---|
| CA1 a CA18 | PASSOU | CA1 a CA16 e CA18: mantidos da rodada 1, exceto o que a correção toca (abaixo). CA17 e o teste de situações: `npm test` 4027 verdes |

Achados da rodada 1: ambos corrigidos. `SettingsIndexPage.test.tsx` agora espera "Assinatura" na ordem do menu (verde); `status-tone.ts` dá tom às 5 situações novas e `SummaryTab` usa `toneOf` (`status-tone.test.ts` e "toda situação do pt-BR.json tem tom" verdes).
Diff desde a rodada 1: só front (`status-tone`, `SummaryTab`, `SettingsIndexPage.test`); backend e contrato inalterados, ITs mantidos da rodada 1 (62 verdes, 217 unitários).

Comandos:
- `npm run lint && npm run typecheck && npm run build`: verdes.
- `npm test`: 346 arquivos, 4027 verdes.
- `npm run e2e -- e2e/assinatura.spec.ts e2e/organizacao.spec.ts`: 6 verdes.
- `npm run test:visual:docker -- -g "configuracoes-assinatura|configuracoes-organizacao" --workers=2` (sem `--update-snapshots`): 20 passaram.
Instáveis: nenhum.
Achados: nenhum obrigatório. Sugestões: 0

## Entrega

- O que muda: Configurações › Assinatura com as abas Resumo, Faturas e Pagamento; janelas de pagar fatura, recibo (impresso pelo navegador), troca de cartão, dados de cobrança e cancelamento. A API ganha vagas por unidade, cartão (`PUT /subscription/card`) e dados de cobrança (`PUT /subscription/billing`). Titular, CNPJ ou CPF e e-mail saem de Organização › Geral (o `PATCH /organization` não os recebe). Coluna nova `organization.billing_email` (V94, seed `33-assinatura.sql`). O menu ganha Assinatura para o Coordenador.
- Verificação: rodada 2 OK (estado f733cf89): lint, typecheck e build verdes; `npm test` 4027 verdes; e2e de assinatura e organização 6 verdes; visual de `configuracoes-assinatura` e `configuracoes-organizacao` 20 passaram (sem `--update-snapshots`); ITs 62 verdes e 217 unitários; contrato OpenAPI verde.
- Decisões: D1 a D9 em "Decisões". D4 (titular só em Pagamento) e D5 (e-mail de cobrança guardado, sem envio) estão marcadas como `decidido pelo agente` na issue.
- Limitações: recibo sem PDF no servidor (D3); envio das faturas ao e-mail de cobrança fica para issue própria (D5); cartão guardado sem últimos dígitos até a conexão real (D7).

### Correção da entrega
- Causa: `produto` (teste faltando). CI do PR 982, job frontend: `test:cov` reprovou `src/features/subscription` em 94,35% de linhas (exige 100%). Reproduzido local com `npx vitest run src/features/subscription --coverage`.
- Linhas sem teste: erro sem campo ao salvar cobrança (`BillingDataCard`), erros de duas etapas, 429 e genérico no cancelamento, `Esc` fechando as janelas de cartão, cancelamento, pagar e recibo, e a escolha "guardar o cartão" — arquivos: `frontend/src/features/subscription/PaymentTab.test.tsx`, `InvoicesTab.test.tsx` (só testes, sem mudança de código do produto) — prova: `npx vitest run src/features/subscription --coverage --coverage.include='src/features/subscription/**'` → 38 testes verdes, linhas 100% em todos os arquivos.
- `eslint` dos testes e `npm run typecheck` verdes.
- Tempos: construir +8 (correção da entrega)

### Correção da entrega (2)
- Causa: `produto` (teste faltando). CI do PR 982, job backend: JaCoCo reprovou o pacote `subscription` em 0,99 de linhas (exige 1,00). Linhas sem teste em `SubscriptionSettings.changeCard`: provedor desligado e falha do provedor ao guardar o cartão (`PAYMENT_UNAVAILABLE`).
- Teste novo `cardGatewayUnavailable` — arquivos: `backend/src/test/java/br/com/ctcore/subscription/SubscriptionScreenIT.java` (só teste) — prova: `mvnw verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=SubscriptionScreenIT` → 7 testes verdes; relatório JaCoCo sem linha `nc` em `SubscriptionSettings`, `SeatPeaks` e nas linhas novas de `Subscriptions`/`SubscriptionController`.
- Não rodou: o `verify` completo (fica para o CI do PR).
