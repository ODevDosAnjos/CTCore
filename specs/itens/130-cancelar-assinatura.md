# 130 — RF-ASS-03 · Cancelar assinatura

Origem: issue #130 (marco 1.0, módulo: assinatura) e `docs/especificacao/16-assinatura.md` (RF-ASS-03, RN-ASS-10) e `03-auditoria-e-lgpd.md` (RN-LGP-09). Branch: `item/130-cancelar-assinatura`.
Tempos: especificar 5 · construir 13 · verificar 32 (regressão 29, 1 rodada) · entregar 3

## 1. Objetivo

Fechar o RF-ASS-03: o Coordenador cancela a assinatura, com a palavra CANCELAR e a senha, vale até o fim do ciclo pago, sem devolução, e a tela mostra até quando funciona e o prazo de exportação de 30 dias (RN-ASS-10, RN-LGP-09).

**A maior parte já está em `dev`**, feita na #127 e #128 (que citam o código como RF-ASS-04 por engano): `Cancellation`, rota `POST /subscription/cancel` com `X-Reauth-Token`, OpenAPI, handler MSW, `CancelSubscriptionDialog`, aba Pagamento, `SubscriptionLifecycleIT` (CA16), `SubscriptionIsolationIT`, `SubscriptionGuardIT`, `PaymentTab.test.tsx` (CA14) e e2e `assinatura.spec.ts`. Este item confere isso contra a issue e fecha as lacunas achadas na leitura (D1):

1. depois do fim do ciclo (situação Cancelada) o servidor deixa de mandar `exportUntil` e a aba Pagamento volta a oferecer "Cancelar assinatura" (que dá 409): o prazo de exportação some justamente quando vale;
2. nenhum teste cita RF-ASS-03, RN-ASS-10 ou RN-LGP-09 pelo código, e os comentários do código usam RF-ASS-04.

Fora do escopo: o pacote completo de exportação (#151) e apagar os dados da organização depois dos 30 dias, que é ação irreversível e do dono (D2); o aviso de 60 dias do encerramento da plataforma (operação da plataforma, sem tela neste item, D3); faixa e somente leitura (#131).

## 2. Requisitos

- R1: só o Coordenador cancela, com a palavra CANCELAR e a senha (token de reautenticação de uso único); o cancelamento vale até o fim do ciclo pago, não gera fatura nem devolução e vai para a auditoria (RN-ASS-10) — já existe; ganha teste nomeado com o código.
- R2: depois do cancelamento, a assinatura passa a Cancelada no fim do ciclo e a Encerrada 30 dias depois; nesse prazo os dados ficam guardados (RN-LGP-09) — já existe; ganha teste nomeado.
- R3: a resposta do cancelamento e `GET /subscription` trazem a data limite de exportação enquanto a assinatura está com cancelamento agendado **ou Cancelada** (D1).
- R4: a aba Pagamento, com cancelamento agendado ou Cancelada, não mostra o botão de cancelar e mostra até quando funcionou e o prazo de exportação; Encerrada mostra que o prazo acabou (D1).
- R5: a janela de cancelar mostra a data do fim do ciclo e o prazo de exportação, exige a palavra e a senha, e mantém os quatro estados, 360 px, axe nos dois temas e textos em `pt-BR.json` — já existe.

## 3. Critérios de aceite

- CA1 (R1): dada assinatura ativa, quando o Coordenador cancela com palavra e token válidos, então responde `accessUntil` (fim do ciclo) e `exportUntil` (30 dias depois), a situação vira "Cancelamento agendado", nenhuma fatura nova nasce e `subscription.cancel_requested` entra na auditoria; palavra errada dá 400 com `field`, sem token dá 403, já agendada dá 409; Administrador, Professor e Aluno recebem 403 e outra organização nunca é afetada.
- CA2 (R2): dado cancelamento agendado, quando o dia chega ao fim do ciclo, então a situação é Cancelada; 30 dias depois, Encerrada; os vínculos da organização seguem guardados até lá.
- CA3 (R3): dada assinatura Cancelada, quando o Coordenador chama `GET /subscription`, então `exportUntil` é o fim do ciclo mais 30 dias (também com cancelamento por reembolso ou por dívida: a data de cancelamento mais 30); Encerrada e ativa trazem nulo; Administrador recebe nulo.
- CA4 (R4): dada situação Cancelada com `exportUntil`, quando abre Pagamento, então vê "assinatura cancelada; exporte seus dados até <data>" e não há botão "Cancelar assinatura"; Encerrada mostra "encerrada" e nenhum botão; Cancelamento agendado segue como hoje.
- CA5 (R5): janela de cancelar e e2e do cancelamento seguem verdes (CA14 e CA15 da #128), axe a 360 px nos dois temas.

## 4. Plano técnico

- Dados: não muda. OpenAPI: só o texto de `exportUntil` em `SubscriptionView` e em `/subscription` (agora também Cancelada); sem campo ou rota nova. MSW: `GET /subscription` devolve `exportUntil` também com status `CANCELED`.
- Servidor: `SubscriptionSituation.java`: extrair de `of(...)` o cálculo da data de cancelamento para `static LocalDate canceledOn(Facts)` (mesmo código, sem mudar o resultado) e `of` passa a usá-lo. `Subscriptions.view`: `exportUntil = canceledOn(row.facts()) + EXPORT_DAYS` quando o status é CANCEL_SCHEDULED ou CANCELED (hoje só `cycleEnd + 30` em agendado). Conferir `Cancellation.java` e `Subscriptions.Row.facts()` sem mudar.
- Testes de servidor: `SubscriptionLifecycleIT`: renomear o `DisplayName` do CA16 incluindo `RF-ASS-03, RN-ASS-10, RN-LGP-09` e acrescentar `GET /subscription` (via `subscriptions.view`) em CANCELED com `exportUntil` = 2026-08-14 e em CLOSED com nulo; `SubscriptionIsolationIT` (CA16): incluir `RF-ASS-03` no nome. Reutilizar `opened()`, `coordinator()`, `runOn()`.
- Interface: `frontend/src/features/subscription/PaymentTab.tsx`: o cartão "Cancelar assinatura" mostra o aviso para `CANCEL_SCHEDULED` e `CANCELED` (`subscription.payment.scheduled` / novo `subscription.payment.canceled`: "A assinatura foi cancelada; exporte seus dados até {{export}}.") e, para `CLOSED`, `subscription.payment.closed` ("A assinatura está encerrada e o prazo de exportação acabou."), sem botão. Texto novo em `frontend/src/i18n/pt-BR.json`. Trocar `RF-ASS-04` por `RF-ASS-03` nos comentários de `CancelSubscriptionDialog.tsx`, `handlers.ts` (linha do cancel) e `PayInvoiceDialog.tsx`/`ReceiptDialog.tsx`/`handlers.ts` (linha do pagamento, que hoje diz RF-ASS-03 e é RF-ASS-02), e `frontend/e2e/assinatura.spec.ts`. `testSetup.tsx` aceita `exportUntil` por parâmetro.
- Testes de tela: `PaymentTab.test.tsx` ganha CA4 (Cancelada com data, Encerrada, sem botão) e renomeia o CA14 incluindo `RF-ASS-03, RN-ASS-10`.
- Segurança: não muda (Coordenador, reautenticação, auditoria já cobertas; a nova data só vai ao Coordenador).
- Visual: aba Pagamento já tem o caso `configuracoes-assinatura-pagamento` (situação ativa): não muda; não criar caso novo.
- Riscos: `canceledOn` extraído mudar a situação por engano (coberto por `SubscriptionLifecycleIT` e `SubscriptionSituationTest`); `textos.test.ts` reprova texto fora do padrão.
- Telas que este item pode mudar: só Configurações › Assinatura › Pagamento (cartão de cancelamento). Nenhuma outra.

## 5. Tarefas

- [x] T1: `SubscriptionSituation.canceledOn` extraído, `Subscriptions.view` com `exportUntil` também em Cancelada, texto do OpenAPI e do MSW — cobre CA3 — prova: `./backend/mvnw -f backend/pom.xml test -Dtest='SubscriptionSituationTest,OpenApiContractTest,ContractRoutesTest'`
- [x] T2: testes de servidor com os códigos no nome (`SubscriptionLifecycleIT` com CANCELED e CLOSED na view, `SubscriptionIsolationIT`) — cobre CA1, CA2, CA3 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test='SubscriptionLifecycleIT,SubscriptionIsolationIT' -Djacoco.skip=true`
- [x] T3: `PaymentTab` com Cancelada e Encerrada, `pt-BR.json`, MSW, comentários com o código certo, testes de tela — cobre CA4, CA5 — prova: `cd frontend && npx vitest run src/features/subscription src/mocks/subscription.msw.test.ts src/i18n src/test/baseComponentClasses.test.ts`
- Lint e tipos em `frontend/` (`npm run lint && npm run typecheck`) fecham a construção; regressão, e2e e visual são da verificação e do CI.

## 6. Decisões

- D1 (decidido pelo agente; muda o comportamento só no que o Coordenador vê): em vez de fechar a #130 como já entregue, o item prova o cancelamento com testes nomeados e corrige a aba Pagamento, que ao fim do ciclo voltava a oferecer cancelar e perdia o prazo de exportação. Alternativa: fechar sem mudança; descartada porque a issue pede "mostrar até quando funciona e o prazo de exportação" e a tela deixa de mostrar o prazo justamente na situação em que ele vale.
- D2 (decidido pelo agente; sai do item): "depois os dados da organização são apagados" (RN-LGP-09) e o pacote completo de exportação ficam fora: apagar é irreversível (lista "o agente não decide sozinho" do AGENTS.md) e a exportação é da #151. Registrar como comentário na #151; sem apagar nada por conta própria. O servidor já mantém os dados e muda a situação para Encerrada no dia certo (R2).
- D3: "Encerramento da plataforma: aviso de 60 dias" é operação da plataforma (painel, `17`), sem tela de Coordenador neste item; fica registrado como fora do escopo, sem teste novo além do que a #127 cobre. Se o dono quiser o código RN-LGP-09 só com isto provado, abrir item do painel.
- D4: "Recurso nasce desligado" não se aplica. Notas de versão: a mudança visível é só o aviso na aba Pagamento; fica com o painel (RF-PNL-08), sem entrada aqui. Sem migração nem rota nova: sem risco de número repetido.
- Suposição: nenhuma além do que está lido no código; se `canceledOn` extraído mudar a situação, `SubscriptionSituationTest` reprova.

## Construção

- T1 — `SubscriptionSituation.java` (`canceledOn` extraído), `Subscriptions.java` (`exportUntil` também em CANCELED), `docs/openapi.yaml` (texto de `exportUntil`, RF-ASS-03), `handlers.ts` (MSW) — prova: `mvnw test -Dtest='SubscriptionSituationTest,OpenApiContractTest,ContractRoutesTest'` → 11 testes, 0 falhas
- T2 — `SubscriptionLifecycleIT` (nome com RF-ASS-03/RN-ASS-10/RN-LGP-09; view em CANCELED = 2026-08-14 e em CLOSED = nulo), `SubscriptionIsolationIT` (nome) — prova: `mvnw verify -Dit.test=SubscriptionLifecycleIT` → 14 ok; `SubscriptionIsolationIT` → 4 ok
- T3 — `PaymentTab.tsx` (Cancelada e Encerrada sem botão), `pt-BR.json` (`canceled`, `closed`), comentários RF-ASS-03/02 em `CancelSubscriptionDialog`, `PayInvoiceDialog`, `ReceiptDialog`, `handlers.ts`, `assinatura.spec.ts`, `PaymentTab.test.tsx` (2 casos novos, CA14 renomeado) — prova: `npx vitest run src/features/subscription src/mocks src/i18n src/test/baseComponentClasses.test.ts` → 77 arquivos, 539 testes ok
Testes do item: os acima; `npm run lint` e `npm run typecheck` sem erro.
Desvios: `testSetup.tsx` não precisou mudar (o teste passa a `view` com `exportUntil`).

## Verificação

### Rodada 1 — OK — 2026-12-16, estado bb1ee0bb7d2c48110e623d712709da842bf0dc72

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `SubscriptionLifecycleIT` (14 ok) e `SubscriptionIsolationIT` (4 ok), nomes com RF-ASS-03/RN-ASS-10 |
| CA2 | PASSOU | `SubscriptionLifecycleIT` (Cancelada e depois Encerrada) e `SubscriptionSituationTest` (4 ok) |
| CA3 | PASSOU | `SubscriptionLifecycleIT`: view em CANCELED = 2026-08-14, em CLOSED = nulo; diff de `Subscriptions.view` e `canceledOn` |
| CA4 | PASSOU | `PaymentTab.test.tsx` (Cancelada com data, Encerrada, sem botão); `npm test` 351 arquivos, 4094 testes ok |
| CA5 | PASSOU | e2e `assinatura.spec.ts` 1 ok; visual `configuracoes-assinatura*` 12 ok sem `--update-snapshots`; axe coberto em `npm test` |

Comandos: `npm run lint && typecheck && build` ok; `npm test` 4094 ok; `mvnw test` 218 ok; ITs do item 18 ok; `npm run e2e -- assinatura.spec.ts` ok; `test:visual:docker -g configuracoes-assinatura --workers=2` 12 ok.
Instáveis: nenhum.
Achados: nenhum.

## Entrega

Cancelar assinatura (RF-ASS-03, RN-ASS-10, RN-LGP-09). Com a assinatura cancelada, a situação passa a ser "Cancelada", com a data do fim do ciclo; a exportação de dados continua disponível até essa data. Depois disso, a situação vira "Encerrada", sem data de cancelamento na visão e sem botão de pagamento.

- Back-end: `SubscriptionSituation` extrai `canceledOn`; `Subscriptions.view` devolve `exportUntil` também em CANCELED e nulo em CLOSED.
- Contrato: `docs/openapi.yaml` descreve `exportUntil` (RF-ASS-03); MSW (`handlers.ts`) segue o contrato.
- Front: `PaymentTab` não mostra botão de pagamento em Cancelada nem Encerrada; janela de cancelar, pagamento e recibo recebem os comentários de rastreio RF-ASS-02/03.
- Verificado: `SubscriptionLifecycleIT` (14) e `SubscriptionIsolationIT` (4); `npm test` 4094; e2e `assinatura.spec.ts`; visual `configuracoes-assinatura*` (12) sem `--update-snapshots`.
- Decisões: D1 (corrige a aba Pagamento no fim do ciclo, em vez de fechar a #130 sem mudança); D2 (apagar dados e pacote de exportação ficam fora, para a #151); D3 (aviso de 60 dias é do painel, `17`); D4 (sem migração nem rota nova). Ver "6. Decisões".
- Limitações: o apagamento de dados (RN-LGP-09) e o aviso de 60 dias não entram aqui, por D2 e D3.
