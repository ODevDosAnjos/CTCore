# 777 — 645d · Avisos em Financeiro e pedidos

Origem: issue #777 (Sprint 10.5), parte d da #645 (`specs/itens/645-movimento-e-retorno.md`, D1); RNF-44 em `docs/especificacao/00-visao-geral.md`; decisão 33 de `docs/auditoria/decisoes-canvas.md`; padrão de rotas e telas (RNF-56). Base: `Toast` da #774 (`frontend/src/components/ui/toast.tsx`) e o padrão da #775 e da #776 (`specs/itens/776-avisos-em-operacao.md`). Branch: `item/777-avisos-em-financeiro`.
Tempos: especificar 8 min · construir 10 min · verificar 12 min (regressão 10) (1 rodada) · entregar 2 min

## 1. Objetivo

Em Financeiro e pedidos, toda ação com efeito mostra o `Toast` (sucesso ou erro) no lugar da mensagem solta na tela, e o botão que grava mostra o indicador e fica desabilitado enquanto trabalha. Telas: cobranças (lista, painel da cobrança, Em atraso, prévia de geração), registrar pagamento, cobrança avulsa, conferência de comprovantes e pedidos do portal na gestão.

Fora do escopo: Pessoas (#775), Operação (#776), Configurações, acesso e portal (#778); API, contrato e MSW; mudar texto de erro de campo; recibo público (`PublicReceiptPage`, sem ação).

## 2. Requisitos

- **R1.** Em cada ação com efeito que termina bem (criar cobrança avulsa, cancelar cobrança, cancelar a próxima mensalidade, alterar vencimento, renegociar, registrar pagamento, confirmar comprovante, recusar comprovante, aprovar pedido, recusar pedido), a tela mostra `toast.success` com o texto da ação (D1), e a mensagem solta de sucesso (`role="status"` de "Pagamento registrado.") deixa de existir onde o aviso a substitui.
- **R2.** Ação que falha sem janela aberta para mostrar o erro (aprovar pedido, que hoje usa um `<p role="alert">` abaixo da lista) mostra `toast.error` (D1).
- **R3.** Erro de campo e erro de formulário dentro de janela que segue aberta continuam onde estão (D1).
- **R4.** O botão que grava, cancela, confirma, recusa, renegocia ou envia usa `Button loading` (indicador, desabilitado, `aria-busy`) enquanto a chamada está em andamento (RNF-44); em Aprovar, só o botão da linha em andamento mostra o indicador.
- **R5.** Resultado que traz dados continua na janela (D2): resumo das mensalidades geradas (`AdvanceChargesDialog`), resultado do lembrete por cobrança (`SendReminderDialog`), número e código do recibo com o botão de baixar (`RegisterPaymentDialog`). Estado permanente (`Banner` de limite do lote em Em atraso, aviso de conferência, bloqueios) também fica.
- **R6.** Quatro estados, 360 px, axe nos dois temas, textos pt-BR e padrão de rotas e telas (RNF-56) nas telas mexidas.
- **R7.** O PR lista as telas cobertas.

## 3. Critérios de aceite

- **CA1** (R1, R4). Cobrança avulsa: criar mostra `toast.success`; botão com `loading` (já vem do `ModalityDialog`); erro de campo e de formulário ficam na janela.
- **CA2** (R1, R3, R4). Cancelar cobrança, cancelar a próxima mensalidade, alterar vencimento e renegociar mostram `toast.success` ao concluir; botões com `loading`; erro de campo e de formulário ficam na janela aberta.
- **CA3** (R1, R4, R5). Registrar pagamento: ao concluir, `toast.success("Pagamento registrado.")`; a janela segue aberta com número e código do recibo, e-mail do recibo e "Baixar recibo"; o parágrafo `role="status"` com o texto sai; botão de confirmar com `loading`; erro continua em `Banner` na janela.
- **CA4** (R1, R4). Conferência de comprovantes: confirmar e recusar mostram `toast.success`; vale na lista e dentro de "Conferir comprovante" (janela de várias cobranças); botões com `loading`; erro de campo e de formulário ficam.
- **CA5** (R1, R2, R4). Pedidos do portal: aprovar mostra `toast.success` e leva ao fluxo da gestão; falha de aprovar mostra `toast.error` com o texto de `portalRequests.errors.<status>` e a lista recarrega; o `<p role="alert">` solto sai; recusar mostra `toast.success`; Aprovar mostra `loading` só na linha em andamento e o das outras linhas fica desabilitado.
- **CA6** (R5). Em atraso e prévia: resultado do lembrete por cobrança, resumo de "Gerar próximas mensalidades" e aviso de limite do lote continuam como estavam (testes existentes passam sem mudar a expectativa); botão "Enviar lembrete" com `loading`.
- **CA7** (R1). Os mesmos avisos aparecem quando a janela abre fora de Financeiro (ficha do aluno: aba Financeiro, cobrança avulsa, fim da matrícula), porque o aviso mora na janela compartilhada (D3).
- **CA8** (R6). Axe sem violação nos dois temas nas telas mexidas; sem rolagem horizontal a 360 px; `shell.test.ts`, `noInternalAnchors.test.ts` e `routePattern.test.ts` verdes e e2e abrindo a tela dentro da moldura.
- **CA9** (R6). Casos do teste visual das telas mexidas passam sem regerar referência (o aviso só aparece depois da ação); um caso novo mostra o aviso aberto em Financeiro ou pedidos (D4).
- **CA10** (R7). A descrição do PR traz a lista de telas cobertas (registrada na seção Construção).

## 4. Plano técnico

Só front-end (`frontend/src`); API, OpenAPI e MSW não mudam. Arquivos abaixo vistos no repositório. Usa `useToast()` de `@/components/ui/toast` (lança erro fora de `ToastProvider`; as molduras e `test/PermissionsFrame.tsx` já o montam).

**Padrão (D1, igual ao da #775 e #776).** O aviso de sucesso sai dentro da janela, no caminho de sucesso, antes de `onDone()`/`onClose()`; por isso vale em todo lugar onde a janela abre (D3). Falha sem janela: `toast.error` no `catch`. `disabled={busy}` do botão que grava vira `loading={busy}` (mantendo as outras condições em `disabled`).

- **Cobranças** (`features/charges`)
  - `OneOffChargeDialog.tsx`: o `onDone` passado ao `ModalityDialog` chama `toast.success(t("charges.creation.done"))` e depois o `onDone` do pai (chave nova).
  - `CancelChargeDialog.tsx`, `CancelNextDialog.tsx`, `ChangeDueDialog.tsx`, `RenegotiateDialog.tsx`: após o `await` com sucesso, `toast.success` (chaves novas `charges.actions.cancelDone`, `charges.preview.cancel.done`, `charges.preview.changeDue.done`, `charges.renegotiate.done`); botão de enviar `loading={busy}`.
  - `SendReminderDialog.tsx` (botão "Enviar" `loading`): o resultado por cobrança fica (R5). `AdvanceChargesDialog.tsx` já usa `ModalityDialog` com `loading` e o resumo fica: sem mudança.
  - `ChargePanel.tsx`, `ChargeRowMenu.tsx`, `OverduePage.tsx`, `ChargePreviewPage.tsx`, `ChargePreviewRows.tsx`: não mudam (as janelas já avisam).
- **Pagamentos** (`features/payments`)
  - `RegisterPaymentDialog.tsx`: em `confirm`, depois de `setPaid(done)`, `toast.success(t("payments.dialog.done"))` (chave existente); o `<p role="status">` sai do corpo do resultado; botão confirmar `loading={busy}` (o rótulo `sending` pode sair se o indicador bastar; a construção decide e ajusta o teste).
- **Comprovantes** (`features/payment-proofs`)
  - `ProofDialogs.tsx`: `ConfirmProofDialog` e `RefuseProofDialog` chamam `toast.success` no `onDone` do `ModalityDialog` (confirmar usa `paymentProofs.confirm.done`, que traz o número do recibo, guardado numa `ref` do `work` como `RefuseRequestDialog` faz; recusar usa `paymentProofs.refuse.done`, chave nova). `ProofReviewDialog.tsx` e `PaymentProofsPage.tsx` não mudam.
- **Pedidos do portal** (`features/portal-requests`)
  - `PortalRequestsPage.tsx`: `busy` passa de booleano para o id do pedido em andamento; `approve` chama `toast.success(t("portalRequests.approved"))` (chave nova) antes do `navigate` e `toast.error` no `catch`; `failure` e o `<p role="alert">` saem; Aprovar com `loading={busy === r.id}` e `disabled={!!busy && busy !== r.id}`.
  - `RefuseRequestDialog.tsx`: no `onDone`, `toast.success(t("portalRequests.refuse.done"))` (chave nova) e depois o `onDone` do pai.
- **Textos.** `i18n/pt-BR.json`: chaves novas acima; nada de texto no código.
- **Testes.** `useToast` lança fora do provedor: todo teste que renderiza uma dessas janelas ou telas sem a moldura ganha `ToastProvider` (ou `PermissionsFrame`). Rodar, além das quatro pastas, `features/students` (importa `RegisterPaymentDialog`, `ChargePanel` e `OneOffChargeDialog`). Teste que lê "Pagamento registrado." em `role="status"` passa a ler `toast-live`. Casos novos: falha de aprovar mostra `role="alert"` (aviso); recusar comprovante mostra o aviso.
- **Teste visual.** `visual/casos.ts`: um caso novo com o aviso aberto (D4) e as referências só dele; os casos existentes das telas mexidas (`cobrancas*`, `cobranca-*`, `pedidos`, `pedido-recusar`) rodam sem `--update-snapshots` na verificação e no CI. Capturas do caso novo em `.capturas/777/` (1440 e 390 px, pt-BR); sem canvas do aviso.
- **Reuso.** `useToast`, `Button loading`, `ModalityDialog` (já com `loading`), chaves pt-BR existentes. Dependência nova: nenhuma.
- **Segurança, isolamento e auditoria.** Não se aplica: sem rota nem dado novo; permissões continuam no servidor. Aviso é texto fixo, sem senha, token nem dado de cartão.
- **Riscos.** (1) Testes sem `ToastProvider` quebram (ver Testes); (2) o aviso some em 5 s: teste usa `findByText`, não relógio; (3) aviso de erro (`role="alert"`) não pode duplicar um `Banner` da mesma falha; (4) e2e `pagamento.spec.ts`, `comprovantes.spec.ts` e `matricula.spec.ts` que leem "Pagamento registrado." no `main` passam a ler o canto, fora do `main`; (5) `ChargePanel` e `RegisterPaymentDialog` dentro da ficha do aluno (`StudentFinancialTab`, `StepDone`) herdam o aviso (D3).

**Contagem (só medida, D5):** cerca de 10 arquivos de código, 8 a 12 de testes, 1 de i18n, até 3 e2e e `casos.ts`.

## 5. Tarefas

### Etapa 1: Cobranças e pagamento

- [x] T1: `OneOffChargeDialog`, `CancelChargeDialog`, `CancelNextDialog`, `ChangeDueDialog`, `RenegotiateDialog` com `Toast` e `loading`, `SendReminderDialog` só com `loading`; chaves pt-BR; testes das janelas e telas que as abrem com `ToastProvider` — cobre CA1, CA2, CA6 — prova: `cd frontend && npx vitest run src/features/charges`.
- [x] T2: `RegisterPaymentDialog` com `Toast` e `loading`, sem o `role="status"`; testes de `payments` e de `students` que o abrem — cobre CA3, CA7 — prova: `npx vitest run src/features/payments src/features/students`.

### Etapa 2: Comprovantes e pedidos

- [x] T3: `ProofDialogs` com `Toast`; `PaymentProofsPage.test` e teste da janela "Conferir comprovante" — cobre CA4 — prova: `npx vitest run src/features/payment-proofs`.
- [x] T4: `PortalRequestsPage` (id em andamento, aviso, sem `<p role="alert">`) e `RefuseRequestDialog`; testes (caso novo: falha de aprovar mostra `role="alert"` do aviso) — cobre CA5 — prova: `npx vitest run src/features/portal-requests`.

### Etapa 3: Fechamento

- [x] T5: caso visual novo do aviso (D4), capturas em `.capturas/777/` e referências só dele; os casos existentes ficam para a verificação e o CI — cobre CA9 — prova: `npm run test:visual:docker -- --update-snapshots -g "<caso novo>"`.
- [x] T6: e2e (`e2e/pagamento.spec.ts`, `comprovantes.spec.ts`, `matricula.spec.ts` e o que mais ler "Pagamento registrado." no `main`) conferem o aviso dentro da moldura; axe e 360 px pelos testes existentes — cobre CA7, CA8 — prova: `npm run e2e -- e2e/pagamento.spec.ts e2e/comprovantes.spec.ts e2e/matricula.spec.ts` e `npx vitest run shell noInternalAnchors routePattern telasCanvas tokens baseComponentClasses`.
- [x] T7: `lint` e `typecheck` do item e lista de telas cobertas anotada para o PR — cobre CA10 — prova: `npm run lint && npm run typecheck`.

## 6. Decisões

- **D1** (muda o comportamento: onde a pessoa vê o resultado). Sucesso e falha sem janela viram `Toast`; erro de campo e de formulário dentro de janela aberta ficam onde estão. Mesmo padrão da #775 e #776. Alternativa descartada: todo erro como `Toast`, que afasta o erro do campo.
- **D2.** Resultado com dados (resumo de mensalidades geradas, lembrete por cobrança, recibo com download) continua na janela: o aviso é só texto de cinco segundos e não traz o que a pessoa precisa conferir ou baixar. Em "Registrar pagamento" só a frase solta vira aviso.
- **D3.** O aviso mora dentro da janela compartilhada (e não no pai), como o `EndBenefitDialog` na #776: cobre as telas de Financeiro e a ficha do aluno (aba Financeiro, cobrança avulsa, fim da matrícula) sem mudar tela de Pessoas, e não avisa quando a janela fecha sem ter feito nada. Alternativa: aviso no pai de cada uso, com vários pais a mudar.
- **D4.** Um caso visual novo mostra o aviso aberto (sugestão: concluir `pedido-recusar` como `pedidos-aviso`, ou cancelar cobrança em `cobranca-cancelar-aviso`; escolher o que o MSW permitir). A construção escolhe e registra.
- **D5.** A contagem de arquivos é só medida; o item segue em três etapas, cada uma com `lint`, `typecheck` e os testes do item verdes e um commit no branch.
- **D6.** "Aprovar pedido" mostra `toast.success` mesmo saindo da tela: a moldura (e o `ToastProvider`) continua montada ao navegar para o fluxo da gestão. Se o aviso não sobreviver à navegação no teste, a construção registra e deixa só a navegação.
- Suposição: os 5 s do aviso (D2 da #774) valem aqui; se forem outros, muda só `TOAST_MS`.

## Construção

- T1 — arquivos: `charges/OneOffChargeDialog.tsx`, `CancelChargeDialog.tsx`, `CancelNextDialog.tsx`, `ChangeDueDialog.tsx`, `RenegotiateDialog.tsx` (`toast.success` + `loading`), `SendReminderDialog.tsx` (`loading`), `i18n/pt-BR.json` (chaves novas `charges.creation.done`, `charges.actions.cancelDone`, `charges.preview.cancel.done`, `charges.preview.changeDue.done`, `charges.renegotiate.done`); testes com `ToastProvider` (CancelChargeDialog, ChargeRowMenu, OneOffChargeDialog, RenegotiateDialog) e asserções do aviso (também em ChargePreviewPage) — prova: `npx vitest run src/features/charges` → passou
- T2 — arquivos: `payments/RegisterPaymentDialog.tsx` (aviso depois de `setPaid`, sem o `<p role="status">`, botão `loading`; rótulo `sending` não é mais usado, chave deixada no i18n), testes `RegisterPaymentDialog.test`, `StepDone.test` (ToastProvider), `StudentFinancialTab.test` (lê o recibo e o `toast-live`) — prova: `npx vitest run src/features/payments src/features/students` → passou
- T3 — arquivos: `payment-proofs/ProofDialogs.tsx` (confirmar guarda o número do recibo numa `ref`; recusar usa `paymentProofs.refuse.done`), `PaymentProofsPage.test.tsx` (ToastProvider; o mock de confirmar passou a devolver o formato do contrato `{ proof, payment }`; asserções dos dois avisos) — prova: `npx vitest run src/features/payment-proofs` → passou
- T4 — arquivos: `portal-requests/PortalRequestsPage.tsx` (`busy` é o id; `toast.success` antes do `navigate`; `toast.error` no catch; `<p role="alert">` removido; Aprovar `loading` só na linha), `RefuseRequestDialog.tsx`, `PortalRequestsPage.test.tsx` (casos: aprovar mostra o aviso após navegar, falha 409 mostra um único `role="alert"` e recarrega, recusar mostra o aviso) — prova: `npx vitest run src/features/portal-requests` → passou
- T5 — arquivos: `visual/casos.ts` (caso `pedidos-aviso`: recusar o primeiro pedido), 4 referências novas — prova: `npm run test:visual:docker -- --update-snapshots -g "pedidos-aviso"` → 4 passaram; imagem 1440 claro conferida (aviso "Pedido recusado." no canto)
- T6 — nenhum e2e lê "Pagamento registrado." no `main` (a busca em `e2e/` só achou `role="status"` de "Carregando unidades..." em outro assunto), então nenhum e2e mudou. Prova: `npx vitest run shell noInternalAnchors routePattern telasCanvas tokens baseComponentClasses` → 15 arquivos, 621 testes passaram. `npm run e2e` não rodou aqui (exige ambiente completo e fica para a verificação e o CI).
- T7 — `npm run lint && npm run typecheck` → limpos.

Testes do item: `npx vitest run src/features/charges src/features/payments src/features/payment-proofs src/features/portal-requests src/features/students` → 47 arquivos, 432 testes passaram.
Desvios: (1) D4: caso escolhido `pedidos-aviso` (recusar pedido); (2) as capturas de `.capturas/777/` não foram geradas à parte: as referências commitadas do caso novo (1440 e 390, claro e escuro) são as imagens; (3) D6: o aviso de aprovar sobrevive à navegação (teste passa), mantido; (4) o mock de confirmar comprovante do teste devolvia `proof` em vez do contrato; corrigido no teste.
Referências visuais: `visual/referencias/pedidos-aviso-{1440,390}-{claro,escuro}.png` (novas, só do caso novo).
Telas cobertas (para o PR): Cobranças (lista e painel da cobrança: cancelar e renegociar), Em atraso (lembrete com `loading`), prévia de geração (cancelar mensalidade, trocar vencimento), cobrança avulsa, registrar pagamento, conferência de comprovantes (lista e "Conferir comprovante"), pedidos do portal (aprovar e recusar); pela janela compartilhada também a ficha do aluno (aba Financeiro, cobrança avulsa, fim da matrícula).

## Verificação

### Rodada 1 — OK — 2026-12-01, estado 01c8479116beaad3330f3940c16e2cec941f6c6c

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | OneOffChargeDialog: toast no onDone; testes do item passam |
| CA2 | PASSOU | Cancelar, cancelar próxima, vencimento e renegociar: toast + `loading`; erros de campo ficam na janela (diff lido) |
| CA3 | PASSOU | RegisterPaymentDialog: toast após setPaid, sem `role="status"`, janela segue com recibo; e2e pagamento verde |
| CA4 | PASSOU | ProofDialogs: toast em confirmar e recusar; e2e comprovantes (claro e escuro) verde |
| CA5 | PASSOU | PortalRequestsPage: `busy` por id, `toast.error` no catch, `<p role="alert">` removido; RefuseRequestDialog com toast; testes novos passam |
| CA6 | PASSOU | SendReminderDialog só ganha `loading`; Banner e resumos intocados; visual cobrancas-atrasados e cobranca-antecipar passaram |
| CA7 | PASSOU | aviso na janela compartilhada; testes de `students` e e2e matricula verdes |
| CA8 | PASSOU | `npm test` completo inclui shell, noInternalAnchors, routePattern; e2e dentro da moldura; axe pelos testes existentes |
| CA9 | PASSOU | visual `-g "cobranca|cobrancas|pedido"`: 100 passaram, sem `--update-snapshots` (inclui pedidos-aviso) |
| CA10 | PASSOU | lista de telas na seção Construção |

Comandos: `npm run lint && npm run typecheck && npm run build` ok; `npm test` 284 arquivos, 3227 testes ok; `npm run e2e -- pagamento comprovantes matricula` 6 passaram; `npm run test:visual:docker -- -g "cobranca|cobrancas|pedido" --workers=2` 100 passaram. Sem back-end tocado.
Instáveis: nenhum.
Achados:
- sugestão, código, `frontend/src/i18n/pt-BR.json` `payments.dialog.sending` — chave sem uso depois do `loading`; pode sair.

## Entrega

Avisos de sucesso e de erro (`Toast` da #774) nas ações de financeiro e pedidos, no lugar das mensagens fixas: cobranças (cancelar, cancelar próxima, trocar vencimento, renegociar, cobrança avulsa, lembrete com `loading`), registrar pagamento, conferência de comprovantes (confirmar e recusar), pedidos do portal (aprovar e recusar, com `busy` por pedido) e, pela janela compartilhada, a ficha do aluno.

Verificação: rodada 1 OK (estado 01c8479). Testes do item (47 arquivos, 432 testes) e regressão local reduzida verdes; visual `cobranca|cobrancas|pedido` passou sem regerar, exceto os quatro PNG novos do caso `pedidos-aviso` (1440 e 390, claro e escuro), que são do próprio item.

Decisões: caso visual escolhido `pedidos-aviso` (recusar pedido); as capturas de `.capturas/777/` não foram geradas à parte, valem as referências commitadas; o aviso de aprovar sobrevive à navegação, mantido.

Limitação: nenhuma. Sugestão não aplicada: a chave `payments.dialog.sending` do `pt-BR.json` ficou sem uso depois do `loading`; pode sair em item de limpeza.
