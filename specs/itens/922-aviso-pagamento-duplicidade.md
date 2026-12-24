# 922 — Aviso de pagamento em duplicidade e de pagamento recebido que não deu baixa

Origem: issue #922 (achado R11-1, proposta A1, de `specs/revisoes/sprint-11.md`). Branch: `item/922-aviso-pagamento-duplicidade`.
Tempos: especificar ~10 (estimativa, início não anotado) · construir 57 (2 rodadas) · verificar 89 (regressão 81) (3 rodadas) · entregar ~5 (até o push)

## 1. Objetivo

Dinheiro que o provedor confirmou e não virou baixa (duplicidade ou pagamento sem baixa) passa a aparecer para a gestão da unidade, no sino e no "Precisa de atenção", com o que fazer; e quem pagou não é tratado como em atraso enquanto o caso estiver aberto.

Fora do escopo: estorno pelo ctcore (sai na #1005); crédito automático; ligar o dinheiro online à cobrança por ação do sistema; o "Precisa de atenção" completo (#923, #924); a tarefa de bloqueio (#111); aviso de id que o sistema não conhece (D3); alertas do painel da plataforma (#135).

## 2. Requisitos

- R1: um segundo pagamento aprovado para cobrança já paga gera um caso "Pagamento em duplicidade" aberto (RN-COB-15, RN-PAG-11).
- R2: pagamento aprovado que não deu baixa gera um caso "Pagamento sem baixa" aberto por cobrança da tentativa: valor da cobrança mudou, cobrança fora de aberta (e não paga), valor do provedor diferente do da tentativa, aprovação de tentativa em estado que não a permite (recusada ou expirada) ou falha ao gravar a baixa (D3).
- R3: cada caso novo gera notificação à gestão da unidade (Administradores dela e Coordenadores), uma vez por pagamento, pela resposta na hora, pelo aviso e pela conciliação.
- R4: os casos abertos aparecem em "Precisa de atenção" nos Inícios do Coordenador e do Administrador, com aluno, referência, valor, o que fazer e o caminho para a cobrança.
- R5: o caso fecha por ação da gestão (dizendo o que foi feito) ou sozinho, quando o provedor devolve o dinheiro ou quando uma nova tentativa da baixa que falhou dá certo; fechado, sai da lista e não reabre (RN-INI-03).
- R6: cobrança com caso "sem baixa" aberto não conta como em atraso, não recebe lembrete nem aviso de bloqueio (D4). Caso de duplicidade não muda a situação de nenhuma cobrança.
- R7: a especificação registra a regra nova (`11`, `10`, `13`).

## 3. Critérios de aceite

- CA1 (R1, R3): dada uma cobrança paga no balcão com um Pix pendente, quando o Pix é aprovado e chega pelo aviso, pela conciliação da hora ou pela resposta na hora do cartão, então há um caso de duplicidade aberto, um `payment` só, e uma notificação `PAYMENT_DUPLICATE` por pessoa da gestão da unidade; repetir aviso ou conciliação não cria caso nem notificação.
- CA2 (R2, R3): dada uma tentativa de cobrança cujo valor mudou (ou cancelada, renegociada, em conferência ou estornada), quando a aprovação chega pelos três caminhos, então há um caso "sem baixa" aberto e uma notificação `PAYMENT_UNMATCHED` por pessoa; repetir não duplica.
- CA3 (R2): o mesmo vale para valor do provedor diferente do da tentativa (aprovado) e para aprovação de tentativa expirada ou recusada; com provedor pendente ou recusado, nenhum caso.
- CA4 (R2, R5): dado que a gravação da baixa falha com o provedor aprovando, então o erro continua propagando como hoje, fica um caso "sem baixa" e o aviso; quando a nova tentativa dá baixa, o caso fecha como resolvido sozinho.
- CA5 (R6): dada uma cobrança vencida com caso "sem baixa" aberto, então ela não aparece em Atrasos, nos totais de atraso, na situação do aluno nem no portal como "Em atraso", e `ReminderJob` não manda lembrete nem aviso de bloqueio; fechado o caso (cobrança ainda aberta), volta a contar.
- CA6 (R5): quando a gestão com cobranças completo resolve o caso (`REFUNDED`, `CREDITED`, ou `SETTLED` só no "sem baixa"), então ele sai da lista e há auditoria com quem e como; valor fora da lista é 422; caso já fechado é 409.
- CA7 (R5): quando o provedor devolve o total ou a contestação é perdida, então os casos abertos da tentativa fecham como `REFUNDED`.
- CA8 (R4, R5): listar exige cobranças ao menos em consulta e traz só as unidades do vínculo (ou a de `unitId`); resolver exige completo. Professor, aluno e responsável: 403. Outra organização ou unidade fora do alcance: 404 e nada na lista.
- CA9 (R4): nos Inícios, com caso aberto aparece "Precisa de atenção" com o texto de cada tipo, "Abrir cobrança" e, com cobranças completo, "Marcar como resolvido"; sem caso, o cartão não aparece; carregando, erro e sem permissão tratados; 360 px e axe nos dois temas.
- CA10 (R3): as duas notificações aparecem no sino com título, texto e valor, e levam ao Início.
- CA11 (R7): os documentos de `docs/especificacao/` trazem a regra.

## 4. Plano técnico

**Dados.** Reutilizar `payment_duplicate` (V81: caso por tentativa e cobrança, `unique (attempt_id, charge_id)`, RLS, sem DELETE) para os dois tipos. Migração `V119__payment_cases.sql` (a criar; próximo número livre da `dev`):
- `kind text not null default 'DUPLICATE' check (kind in ('DUPLICATE','UNMATCHED'))`;
- `status` passa a aceitar `SETTLED`; colunas `resolved_at timestamptz`, `resolved_by_account_id uuid references account(id)`;
- índice parcial em `charge_id` para `kind = 'UNMATCHED' and status = 'OPEN'`;
- `notification_type_check` com `PAYMENT_DUPLICATE` e `PAYMENT_UNMATCHED` (copiar a lista mais recente, hoje da V103).

**Back-end** (`backend/src/main/java/br/com/ctcore/`):
- `payment/PaymentConfirmations.java`: todos os caminhos (resposta na hora, aviso, conciliação) passam por `apply`, então a mudança é só aqui.
  - um método que abre o caso (insert `on conflict (attempt_id, charge_id) do nothing`, auditoria `payment_duplicate.detected` ou `payment_unmatched.detected`, notificação depois do commit só se inseriu, `refId` = tentativa para não repetir por pagamento);
  - usado no ramo `PAID` (duplicidade), nos dois ramos de divergência de `settle` e, se o provedor diz aprovado, nos dois `return IGNORED` de `within`. Os `payment_alert` continuam;
  - em `apply`, se a transação falhar e o provedor disser aprovado, abrir o caso em transação nova e relançar; falha ao abrir só vai ao log;
  - logo após o `consult`, provedor `REFUNDED` ou `CHARGED_BACK` fecha os casos abertos da tentativa; baixa gravada em `settle` fecha o caso aberto daquele par como `SETTLED`.
- `payment/PaymentCases.java` e `PaymentCasesController.java` (a criar): `GET /api/v1/billing/payment-cases?unitId=` (abertos, mais antigo primeiro: id, tipo, aluno, cobrança, referência, unidade, valor, meio, detectado em, id no provedor, `canResolve`) e `POST /api/v1/billing/payment-cases/{id}/resolve` `{resolution}` (auditoria `payment_case.resolved`). Permissão no padrão de `DailyReceipts` (consulta) e `Payments.settle` (completo).
- `billing/Charges.java`: `overdue(charge, unit)` ganha o `not exists` do caso "sem baixa" aberto. É a definição única usada por `SITUATION`, `OverdueCharges`, `Students` e `PortalHome`. Expor o trecho para reuso.
- `billing/ReminderJob.java`: o mesmo trecho nas duas consultas (lembretes e aviso de bloqueio).
- `notification/NotificationType.java`: os dois tipos, `UNIT_MANAGERS`, sem e-mail na hora.

**API.** `docs/openapi.yaml`: as duas rotas e os dois tipos no enum.

**Interface** (`frontend/src/`):
- `features/home/PaymentCases.tsx` (a criar), usado em `AdministratorHomePage` e `CoordinatorHomePage`: `Section` "Precisa de atenção", lista, e a janela de resolução com os componentes base existentes (`Modal` ou `ConfirmDialog`). Coordenador vê o nome da unidade.
- Textos (`i18n/pt-BR.json`), sem mandar estornar pelo ctcore:
  - duplicidade: "Devolva pelo painel do Mercado Pago da academia ou use como crédito, reduzindo a próxima cobrança da mesma modalidade.";
  - sem baixa: "Confira a cobrança: dê baixa na cobrança certa, devolva pelo painel do Mercado Pago da academia ou use como crédito.";
  - na janela do "sem baixa": "Se a cobrança continuar em aberto e vencida, ela volta a contar como em atraso."
- `features/notifications/useNotifications.ts` e `notificationActions.ts`: os dois tipos (ícone de alerta, destino `home`); listas de tipos em `routes.test.ts` e `test/routePattern.test.ts`.
- MSW: `mocks/handlers.ts` com as duas rotas, um caso de cada tipo no cenário padrão.

**Segurança.** Rotas novas com isolamento de organização, unidade e perfil; a resposta não leva CPF, e-mail nem telefone; o id do provedor é só o da tentativa.

**Especificação.** `11`: **RN-PAG-19** (casos, gatilhos, aviso, como fecham, não conta como atraso) e menção na RN-PAG-11; `10`: RN-COB-15 (devolver pelo painel do provedor ou usar como crédito reduzindo a próxima cobrança, RN-COB-09); `13`: os dois tipos na RN-NOT-04.

**Riscos.** `Charges.overdue` é usado em muitas consultas (subconsulta apoiada no índice parcial). Teste da matriz de permissões pode pedir as rotas novas. A #1005 vai mexer em `PaymentConfirmations`: conflito se resolve na entrega.

**Telas que este item pode mudar.** Início do Coordenador e Início do Administrador (referências regeradas). Painel de notificações: só os dois tipos novos, sem mudança esperada nas referências. Cobranças, Atrasos, Alunos e portal mudam de dado só quando há caso: sem mudança esperada.

## 5. Tarefas

Etapa 1: servidor.

- [x] T1: migração, abertura, notificação e fechamento automático em `PaymentConfirmations`, tipos de notificação — cobre CA1, CA2, CA3, CA4, CA7 — prova: IT novo `PaymentCasesIT` (três caminhos; a resposta na hora em `PortalPaymentsIT` ou com o gateway espionado), mais `PaymentConfirmationsIT`, `PaymentWebhookIT`, `PaymentReconciliationIT`, `PaymentDisputeIT`, `PaymentSchemaIT`.
- [x] T2: `Charges.overdue` e `ReminderJob` — cobre CA5 — prova: casos em `PaymentCasesIT` (Atrasos, situação, portal, lembrete e aviso de bloqueio, com relógio fixo) e os ITs de atraso e lembrete existentes.
- [x] T3: rotas de lista e resolução e contrato — cobre CA6, CA8 — prova: IT de rota e isolamento (`PaymentCasesRouteIT`), `OpenApiContractTest`, `ContractRoutesTest`, `SeedDataIT`.

Etapa 2: telas e especificação.

- [x] T4: `PaymentCases` nos dois Inícios, notificações, i18n e MSW — cobre CA9, CA10 — prova: em `frontend/`, `npm run lint && npm run typecheck && npm run test:estrutura`, Vitest dos dois Inícios, do componente e do painel de notificações; `npm run e2e:full -- inicio-administrador inicio-coordenador`.
- [x] T5: referências visuais dos dois Inícios — cobre CA9 — prova: `npm run test:visual:docker -- --update-snapshots -g "<casos dos Inícios>"` (se não houver caso de um deles, criar).
- [x] T6: `docs/especificacao/10`, `11` e `13` — cobre CA11 — prova: leitura.

## 6. Decisões

- D1 (muda o produto, decisão do agente): **como o caso fecha.** Escolhida: "Marcar como resolvido" com o que foi feito (devolvido, crédito, baixa dada), mais fechamento automático na devolução pelo provedor e na baixa que deu certo na nova tentativa. Motivo: a issue pede o aviso e o que fazer; sem fechar, o caso ficaria para sempre e a cobrança nunca voltaria a atrasar. Alternativa: fechar sozinho quando a cobrança sai de aberta (esconderia dinheiro a devolver).
- D2 (muda o produto): **crédito e "ligar à cobrança certa" são feitos com o que já existe** (renegociar a próxima cobrança, registrar o pagamento), sem ação nova. Alternativa da A1: botões de estorno e crédito; o estorno sai na #1005 e não há saldo de crédito no sistema.
- D3 (muda o produto): **o que é "sem baixa"** são os cinco casos do R2. Aviso de id que o sistema não conhece continua sem registro (D9 da #96: a rota é pública e não há organização a avisar). Suposição: o adaptador real (#184) casa pela referência externa; se houver dinheiro sem tentativa, vira item dele.
- D4 (muda o produto): a cobrança com caso aberto aparece como "Pendente" (mesmo vencida) e não recebe lembrete nem aviso de bloqueio. Alternativa: situação nova "Em análise" (muda contrato e várias telas). A #111 deve usar o mesmo trecho de `Charges`. O portal continua oferecendo "Pagar".
- D5 (muda o produto): "Precisa de atenção" entra já nos dois Inícios, só com este grupo e só quando há caso; #923 e #924 o incorporam. Notificação sem e-mail na hora (como a contestação) e com destino no Início.
- D6 (muda o produto): vê quem tem cobranças em consulta; resolve quem tem completo.
- D7: um só registro (`payment_duplicate`, com `kind`) para os dois casos, porque a forma é a mesma; o nome da tabela fica.

## 7. Construção

- T1: `V119__payment_cases.sql`, `PaymentConfirmations`, `NotificationType`; IT novo `PaymentCasesIT`. Prova: `mvnw verify -Dit.test=PaymentCasesIT,... -Djacoco.skip=true`: `PaymentCasesIT` 7/7, `PaymentConfirmationsIT` 17/17, `PaymentDisputeIT` 3/3; `PaymentWebhookIT`, `PaymentReconciliationIT`, `PaymentSchemaIT`, `PortalPaymentsIT` verdes.
- T2: `Charges.heldByPayment` dentro de `Charges.overdue`; `ReminderJob` (base das duas consultas). Prova: `PaymentCasesIT` (definição de atraso, rota de Atrasos, lembrete e aviso de bloqueio, relógio fixo); `ReminderJobIT`, `BlockWarningIT`, `OverdueChargesIT` verdes.
- T3: `PaymentCases`, `PaymentCasesController`, `docs/openapi.yaml`. Prova: `PaymentCasesRouteIT` 2/2, `ContractRoutesTest` e `SeedDataIT` verdes; `OpenApiContractTest` verde em `mvnw test` (243 testes, 0 falhas).
- T4: `features/home/PaymentCases.tsx` nos dois Inícios, tipos e textos de notificação, MSW, caso novo em `AdministratorHomePage.test.tsx` e em `e2e/inicio-administrador.spec.ts`. Prova: `npm run lint`, `npm run typecheck` verdes; `npm run test:estrutura` 964/964; `npx vitest run src/mocks src/features/home src/features/notifications` 602/602; `npm run e2e:full -- inicio-administrador inicio-coordenador` 8/8.
- T5: `npm run test:visual:docker -- --update-snapshots -g " (inicio|inicio-administrador|gestao-faixa-aviso|assinatura-faixa-[a-z-]+) " --workers=2`: 28/28, 28 referências regeradas (os 7 casos que mostram os dois Inícios, nas 2 larguras e 2 temas); `inicio-390-escuro` e `inicio-administrador-1440-claro` conferidas a olho.
- T6: RN-PAG-19 e nota na RN-PAG-11 (`11`), RN-COB-15 (`10`), RN-NOT-04 (`13`).
- Regressão: só os testes do item e os ligados; suíte inteira, JaCoCo e visual inteiro ficam para o CI. Arquivos contáveis: 24.

Desvios:
- CA1, "resposta na hora": provado chamando `PaymentConfirmations.apply` (o mesmo método que o portal usa no cartão), sem caso novo em `PortalPaymentsIT`.
- CA5: portal e situação do aluno não têm asserção própria; usam `Charges.overdue`, que o IT prova.
- `PaymentConfirmationsIT`: duas asserções "nenhum registro em `payment_duplicate`" passaram a olhar só `kind = 'DUPLICATE'`, porque esses cenários agora abrem caso sem baixa.
- Além dos casos `inicio` e `inicio-administrador`, mudam `gestao-faixa-aviso` e `assinatura-faixa-*`, que são as mesmas duas telas em outro estado.
- No MSW, "Abrir Cobrança" aponta para cobrança fictícia que o cenário padrão não tem (a tela mostra "não encontrada" no simulado).

Fora do escopo, não corrigido: o enum `NotificationType` do OpenAPI não traz `PLATFORM_NOTICE`, que o servidor envia.

### Correção da rodada 1

- Achado 1: `BirthdaysCard.test.tsx` simula `/billing/payment-cases` sem caso. Prova: `vitest run src/features/home src/features/students/BirthdaysCard.test.tsx src/features/notifications src/mocks`: 608/608 (inclui os testes que abrem o Início).
- Achado 2: caso novo em `PaymentCasesIT` (baixa e caso falham juntos; segue o erro original). Prova: `mvnw verify -Dit.test=PaymentCasesIT -Djacoco.skip=true`: 8/8, com o log `payment case not recorded`.
- Achado 3 (R7): com `canResolve`, "Marcar como Resolvido" visível e "Abrir Cobrança" no menu "Ações de <aluno>"; sem, "Abrir Cobrança" visível. Prova: `npm run lint` e `typecheck` verdes; `test:estrutura` 964/964; `e2e:full -- inicio-administrador inicio-coordenador` 8/8; visual com `--update-snapshots` e o mesmo `-g` da T5: 28/28.

### Correção da entrega

CI pegou o que o local não pegou: `src/i18n/textos.test.ts` (M1 do R9) reprovou `paymentCases.confirm` no job `frontend` (PR 1090). O `vitest related` não alcança o teste porque o i18n ficou fora da lista. Causa: `produto`.

- `pt-BR.json`: "Marcar Como Resolvido" (botão, título da janela e rótulo) e "Sim, Marcar Como Resolvido" (M1: "como" não está nas palavras curtas); mesmo texto no teste do Início do Administrador e no e2e. Prova: `vitest run src/i18n src/features/home BirthdaysCard.test.tsx src/features/notifications src/mocks` 619/619; `lint` e `typecheck` verdes; `test:estrutura` 960/960; `e2e:full -- inicio-administrador inicio-coordenador` 8/8.
- Referências visuais dos Inícios regeradas com o texto novo, com o mesmo `-g` da T5 (`--update-snapshots --workers=2`): 28/28.

## 8. Verificação

### Rodada 1 — CORRIGIR_CODIGO — 8e2ce696db0f0289e5a6b0e4a07a690d6b8a98ea

Causa da rodada: `produto`.

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `PaymentCasesIT` (três caminhos, sem repetir); a resposta na hora do cartão chama o mesmo `apply` (`PortalPayments` linha 110) |
| CA2 | PASSOU | `PaymentCasesIT` (5 situações, repetindo o aviso) |
| CA3 | PASSOU | `PaymentCasesIT` (valor diferente, expirada, recusada; pendente e recusado sem caso) |
| CA4 | PASSOU | `PaymentCasesIT` (falha na baixa e nova tentativa) |
| CA5 | PASSOU | `PaymentCasesIT` (definição de atraso, rota de Atrasos, lembrete e aviso de bloqueio); Inícios, situação do aluno e portal usam `Charges.overdue`/`SITUATION` (busca no código, sem asserção própria) |
| CA6 | PASSOU | `PaymentCasesRouteIT` |
| CA7 | PASSOU | `PaymentCasesIT` |
| CA8 | PASSOU | `PaymentCasesRouteIT`; em `PermissionTable` ninguém tem cobranças só em consulta, então consulta e completo coincidem |
| CA9 | PASSOU | `AdministratorHomePage.test.tsx`, e2e 8/8 (360 px), visual 28/28; "carregando" conferido por leitura |
| CA10 | PASSOU | `routes.test.ts` e `routePattern.test.ts` (destinos); título e texto em `pt-BR.json`, valor por `NotificationList` (leitura) |
| CA11 | PASSOU | leitura de `10`, `11` (RN-PAG-19) e `13` |

Comandos:

- `mvnw test`: 243 testes, 0 falhas.
- `mvnw verify -Dit.test=PaymentCasesIT,PaymentCasesRouteIT,PaymentConfirmationsIT,PaymentWebhookIT,PaymentReconciliationIT,PaymentDisputeIT,PaymentSchemaIT,PortalPaymentsIT,ReminderJobIT,BlockWarningIT,OverdueChargesIT,SeedDataIT -Djacoco.skip=true`: 110 testes, 1 erro em `ReminderJobIT.hour` (timeout de conexão com o banco do contêiner); `ReminderJobIT` sozinho, repetido uma vez: 10/10.
- `npm run lint`, `typecheck`, `build`: verdes. `test:estrutura`: 964/964. `vitest run src/mocks src/features/home src/features/notifications`: 602/602.
- `vitest related` (arquivos alterados): 1791 passam, **1 falha** em `BirthdaysCard.test.tsx` (falha de novo rodando só o arquivo: 5/6).
- `npm run e2e:full -- inicio-administrador inicio-coordenador`: 8/8.
- `npm run test:visual:docker -- -g " (inicio|inicio-administrador|gestao-faixa-aviso|assinatura-faixa-[a-z-]+) " --workers=2` (sem atualizar): 28/28.
- `bash infra/scripts/numeracao.sh`: sem repetição.
- Rotas e telas: segue o padrão (testes de estrutura verdes e e2e do Início dentro da moldura).
- Só no CI: `verify` completo com JaCoCo, `test:cov`, e2e e visual inteiros.

Achados obrigatórios (todos de código):

1. **Teste existente quebrado.** `frontend/src/features/students/BirthdaysCard.test.tsx`, "CA9: erro com Tentar de novo, vazio e sem permissão". Esperado: passar. Observado: `Found multiple elements with the role "button" and name /^Tentar de Novo$/i`. O Início agora busca `/billing/payment-cases`; o teste simula só a sessão, o MSW responde sem sessão e o cartão novo mostra um segundo erro. Corrigir no teste (simular a rota com `{ items: [] }` no `setup`, ou restringir a busca ao cartão de aniversariantes) e procurar o mesmo efeito em outros testes que abrem o Início.
2. **Cobertura de 100% do pacote `payment`** ("Pronto quando" e `pom.xml`, regra PACKAGE LINE 1.00). `PaymentConfirmations.openAfterFailure`: o `catch` (`LOG.error("payment case not recorded ...")`) não é executado por nenhum teste (a mensagem não aparece no log dos ITs e nada em `backend/src/test` provoca a falha). O job de back-end do CI reprovaria; não medido com JaCoCo aqui, conferido por leitura e log. Corrigir com um caso em `PaymentCasesIT` em que a gravação do caso também falha (por exemplo, constraint quebrada em `payment` e em `payment_duplicate`): o erro original continua sendo o propagado.
3. **R7** (`docs/design/README.md`, "Regras gerais de tela"). `frontend/src/features/home/PaymentCases.tsx`: cada linha mostra dois botões, "Abrir Cobrança" e "Marcar como Resolvido". Esperado: uma ação visível e as outras no "⋯" (`RowMenu`, como em Cobranças e Aulas). Corrigir: "Marcar como Resolvido" visível e "Abrir Cobrança" no menu "Ações de <aluno>"; sem `canResolve`, "Abrir Cobrança" fica visível. Ajustar testes, e2e e regerar as referências dos Inícios.

Sugestões:

1. Tentativa com várias cobranças: a notificação é uma só (certo), mas leva o valor e o aluno só da primeira cobrança, menor que o recebido.
2. "Valor do provedor diferente": o caso e o aviso mostram o valor da tentativa, não o que o provedor confirmou.
3. No portal, a cobrança vencida com caso aberto sai como "Vencendo" (`DUE_SOON`, `PortalHome.SITUATION`), e a D4 diz "Pendente". Não conta como atraso; alinhar a D4 ou o código.
4. "Código no Mercado Pago" na tela: confirmar que é o número que o dono acha no painel do provedor (R9).

### Rodada 2 — OK — 2c3905040326bdcb7476d87ae50d7448761f9c32

Achados da rodada 1, conferidos:

1. `BirthdaysCard.test.tsx`: corrigido; `vitest related` passa inteiro (nenhum outro teste que abre o Início quebra).
2. Cobertura do `catch` de `openAfterFailure`: corrigido; caso novo em `PaymentCasesIT` passa e o log `payment case not recorded` aparece. O percentual do pacote é medido só no CI.
3. R7: corrigido; uma ação visível e "Abrir Cobrança" no "⋯" (ou visível, sem `canResolve`); conferido no código, no teste e nas referências `inicio-1440-escuro` e `inicio-administrador-390-claro`.

| Critério | Status | Evidência |
|---|---|---|
| CA1, CA2, CA3, CA7 | PASSOU | mantidos da rodada 1 (código do servidor não mudou); `PaymentCasesIT` 8/8 de novo |
| CA4 | PASSOU | `PaymentCasesIT` 8/8, com o caso novo |
| CA5, CA10, CA11 | PASSOU | mantidos da rodada 1; `routes.test.ts` e `routePattern.test.ts` verdes de novo |
| CA6, CA8 | PASSOU | `PaymentCasesRouteIT` 2/2 |
| CA9 | PASSOU | `AdministratorHomePage.test.tsx`, e2e 8/8, visual 28/28 |

Comandos:

- `mvnw test`: 243 testes, 0 falhas.
- `mvnw verify -Dit.test=PaymentCasesIT,PaymentCasesRouteIT,PaymentConfirmationsIT -Djacoco.skip=true`: 27/27.
- `npm run lint`, `typecheck`, `build`: verdes. `test:estrutura`: 964/964.
- `vitest related` (arquivos alterados, sem i18n, MSW e rotas): 1792/1792. `vitest run src/mocks src/features/home BirthdaysCard.test.tsx src/features/notifications`: 608/608.
- `npm run e2e:full -- inicio-administrador inicio-coordenador`: 8/8.
- `npm run test:visual:docker -- -g " (inicio|inicio-administrador|gestao-faixa-aviso|assinatura-faixa-[a-z-]+) " --workers=2` (sem atualizar): 28/28.
- `bash infra/scripts/numeracao.sh`: sem repetição.
- Rotas e telas: segue o padrão.
- Só no CI: `verify` completo com JaCoCo, `test:cov`, e2e e visual inteiros.

Achados obrigatórios: nenhum. Sugestões: as 4 da rodada 1 seguem abertas.

### Rodada 3 — OK — 256504dc95f3e979e55f3941fb3b0c3fef0e7944

Volta do CI (correção 2 de 3). Mudou no item desde a rodada 2: os textos "Marcar Como Resolvido" em `pt-BR.json`, o mesmo texto no teste do Início do Administrador e no e2e, as 28 referências dos Inícios e a mesclagem da `dev` (#921).

Achado do CI, conferido: `src/i18n/textos.test.ts` passa. No log do job `frontend` do PR 1090 era a única falha (1 arquivo de 388).

| Critério | Status | Evidência |
|---|---|---|
| CA1, CA2, CA3, CA4, CA7 | PASSOU | `PaymentCasesIT` 8/8 e `PaymentConfirmationsIT` 17/17 de novo, já com a `dev` mesclada |
| CA6, CA8 | PASSOU | `PaymentCasesRouteIT` 2/2 |
| CA5, CA10, CA11 | PASSOU | mantidos da rodada 1 (a correção não toca) |
| CA9 | PASSOU | `AdministratorHomePage.test.tsx`, e2e 8/8, visual 28/28; referência `inicio-administrador-390-claro` conferida com o texto novo |

Comandos:

- `mvnw test`: 242 testes, 0 falhas.
- `mvnw verify -Dit.test=PaymentCasesIT,PaymentCasesRouteIT,PaymentConfirmationsIT -Djacoco.skip=true`: 27/27.
- `npm run lint`, `typecheck`, `build`: verdes. `test:estrutura`: 960/960.
- `vitest related` (arquivos do item, sem i18n, MSW e rotas): 1782/1782. `vitest run src/i18n src/mocks src/features/home BirthdaysCard.test.tsx src/features/notifications`: 619/619.
- `npm run e2e:full -- inicio-administrador inicio-coordenador`: 8/8.
- `npm run test:visual:docker -- -g " (inicio|inicio-administrador|gestao-faixa-aviso|assinatura-faixa-[a-z-]+) " --workers=2` (sem atualizar): 28/28.
- `bash infra/scripts/numeracao.sh`: sem repetição.
- Rotas e telas: segue o padrão.
- CI do PR no commit anterior à correção (`09078668`): `backend`, `e2e`, `visual` e `security` verdes; `frontend` vermelho só pelo teste acima (o check da prévia da Vercel falha por limite de publicações). Só no CI, depois do push: `test:cov`, e2e e visual inteiros com o texto novo.

Achados obrigatórios: nenhum. Sugestões: as 4 da rodada 1 seguem abertas.

## Entrega

O que muda: quando a academia recebe dinheiro que o provedor confirmou e que não virou baixa, abre-se um caso para a gestão da unidade. Dois tipos: "Pagamento em duplicidade" (um segundo pagamento aprovado para cobrança já paga) e "Pagamento sem baixa" (cinco situações do R2). Os casos aparecem em "Precisa de atenção" nos Inícios do Coordenador e do Administrador, com o que fazer e "Abrir cobrança"; a gestão com cobranças completo resolve com "Marcar Como Resolvido", com a ação dizendo o que foi feito. Os casos também fecham sozinhos quando o provedor devolve o dinheiro (`REFUNDED` ou `CHARGED_BACK`) ou quando uma nova tentativa da baixa que falhou dá certo. Cada caso novo gera uma notificação por pessoa da gestão (`PAYMENT_DUPLICATE` ou `PAYMENT_UNMATCHED`), uma só por pagamento. Cobrança com caso "sem baixa" aberto não conta como em atraso e não recebe lembrete nem aviso de bloqueio.

Peças: migração `V119__payment_cases.sql` (`kind`, `SETTLED`, `resolved_at`, `resolved_by_account_id`, índice parcial, novos tipos de notificação); `PaymentConfirmations` (abertura e fechamento); `PaymentCases` e `PaymentCasesController` (`GET /api/v1/billing/payment-cases` e `POST /api/v1/billing/payment-cases/{id}/resolve`, no `docs/openapi.yaml`); `Charges.heldByPayment` dentro de `Charges.overdue` e `ReminderJob`; `PaymentCases.tsx` nos dois Inícios, notificações, i18n e MSW; especificação em RN-PAG-19 (`11`), RN-COB-15 (`10`) e RN-NOT-04 (`13`).

Como foi verificado (rodada 3, OK, com a correção da entrega): `PaymentCasesIT` 8/8, `PaymentCasesRouteIT` 2/2, `PaymentConfirmationsIT` 17/17; `mvnw test` 242/0; `lint`, `typecheck`, `build`, `test:estrutura` 960/960; `vitest related` 1782/1782 e `src/i18n` junto com os testes do Início 619/619; `e2e:full -- inicio-administrador inicio-coordenador` 8/8; visual dos Inícios 28/28, com 28 referências regeradas. O CI do PR roda `verify` completo com JaCoCo, `test:cov`, e2e e visual inteiros; o `src/i18n/textos.test.ts` que reprovou no CI (`Marcar Como Resolvido`) passa na rodada 3.

Decisões que quem revisa precisa saber (D1 a D7 no arquivo): o caso fecha por ação da gestão ou pelo provedor/nova baixa (D1); estorno pelo ctcore fica para a #1005 e o crédito usa o que já existe (D2); "sem baixa" são os cinco casos do R2 (D3); a cobrança com caso aberto aparece como "Pendente" (D4); "Precisa de atenção" entra já nos Inícios, só com este grupo (D5); quem vê é quem tem cobranças em consulta e quem resolve é quem tem completo (D6).

Limitações: o valor e o aluno da notificação são os da primeira cobrança quando a tentativa tem várias (sugestão 1); o caso e o aviso mostram o valor da tentativa, não o confirmado pelo provedor (sugestão 2); no portal, a cobrança vencida com caso aberto sai como "Vencendo" e não "Pendente" (sugestão 3). A cobertura de 100% do pacote `payment` no JaCoCo só se prova no CI (o `catch` de `openAfterFailure` tem caso próprio em `PaymentCasesIT`).
