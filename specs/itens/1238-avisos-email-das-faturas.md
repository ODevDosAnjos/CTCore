# 1238 — Enviar os avisos da assinatura também ao E-mail das Faturas

Origem: issue #1238 (saiu da #1203, do épico #1170). Branch: `item/1238-avisos-email-das-faturas`.

Tempos: especificar (feito fora desta sessão) · construir 6 · verificar 20 (inclui a espera da trava) · entregar —

## 1. Objetivo

A academia informa um "E-mail das Faturas" em Configurações › Assinatura › Pagamento, que até aqui só era guardado. Os avisos de fatura gerada, vencimento e atraso passam a sair também para ele.

Fora do escopo: os outros avisos da assinatura (situação, suspensão, cortesia, reajuste), a confirmação do endereço e qualquer mudança no campo na troca de Coordenador.

## 2. Requisitos

- R1 (RN-ASS-07): os avisos de vencimento (7 e 1 dia antes) e de atraso saem também para o E-mail das Faturas, uma vez por endereço, inclusive com a tarefa repetida.
- R2: endereço igual ao do Coordenador ativo (sem olhar maiúsculas e espaços) não recebe duas vezes.
- R3: a fatura que nasce em aberto avisa o E-mail das Faturas, e só ele; a de R$ 0 não avisa.
- R4: sem o E-mail das Faturas preenchido, o Coordenador é avisado como antes.
- R5: a dica da tela e a especificação dizem o que passa a acontecer.

## 3. Critérios de aceite

Os casos estão em `SubscriptionBillingCopyIT`, salvo indicação.

- CA1 (R1): vencimento e atraso, uma mensagem por endereço, com a tarefa duas vezes no mesmo dia — `dueAndOverdueOncePerAddress`.
- CA2 (R2): endereço igual ao do Coordenador, com maiúsculas e espaços, recebe uma — `sameAddressAsCoordinator`.
- CA3 (R4): campo nulo ou em branco, só o Coordenador — `noBillingAddress`.
- CA4 (R3): fatura gerada uma vez, com valor e data, sem sino; nada em R$ 0; sai também no recomeço após a suspensão — `invoiceGenerated`, `invoiceGeneratedOnRestart`.
- CA5 (R1): fatura paga não gera aviso de vencimento — `paidInvoice`.
- CA6 (R1): duas organizações com o mesmo endereço, cada uma com a própria mensagem, academia e `organization_id`; o endereço de uma não aparece na outra — `organizationsStayApart`.
- CA7 (R1): Coordenador trocado entre duas rodadas, a cópia não repete — `newCoordinatorDoesNotRepeatTheCopy` e `NotificationsIT.onceOnlyTheFirstTime`.
- CA8 (R1, R3): a fila falha e nada fica gravado; a rodada seguinte entrega — `failureKeepsNothingAndTheNextRunDelivers`, `failureUndoesTheInvoice`.
- CA9: situação, suspensão, cortesia e reajuste não vão ao E-mail das Faturas — `otherNoticesStayWithTheCoordinator`.
- CA10 (R5): a dica nova na tela — `PaymentTab.test.tsx` e as 4 referências de `configuracoes-assinatura-pagamento`.

## 4. Plano técnico

- `Notifications.publish` ganha a variante com um trabalho `once`, na mesma transação, só na primeira vez da organização para o tipo e o objeto (a contagem das linhas é igual à das que acabaram de entrar).
- `SubscriptionNotices` enfileira a cópia (`EmailService.enqueue`, modelo `NOTIFICATION_URGENT`, texto próprio em `mail.billing-copy.*`): em vencimento e atraso pelo `once`, e na fatura gerada (`invoiceGenerated`) direto na transação da fatura.
- `Invoicing.Created` leva o vencimento; `Subscriptions.openCycle` chama `invoiceGenerated` quando a fatura não nasce paga.
- Sem migração, rota, seed ou mudança de MSW. No OpenAPI, só a descrição de `billingEmail`.

Telas que este item pode mudar: Configurações › Assinatura › Pagamento (`configuracoes-assinatura-pagamento`).

## 5. Tarefas

- [x] T1: variante `once` de `publish`, cópia ao E-mail das Faturas, aviso de fatura gerada e testes — cobre CA1 a CA9.
- [x] T2: dica da tela, teste e referências visuais — cobre CA10.
- [x] T3: especificação (`16` RN-ASS-07 e RF-ASS-01, `01`, `98` UC-14) e descrição no OpenAPI — cobre CA10.

## 6. Decisões

Aprovadas pelo usuário (as recomendações do plano):

- P1, fatura gerada (o aviso não existia): criado só para o E-mail das Faturas, sem sino. É o que cumpre "sem o e-mail preenchido, tudo segue como hoje". Efeito: quem tem o próprio e-mail no campo (o padrão do cadastro) ganha um e-mail por fatura.
- P2, texto: próprio, com o nome da academia e sem mandar entrar no sistema.
- P3, confirmação do endereço: não neste item (o e-mail não leva link, CPF nem dado de aluno).
- P4, troca de Coordenador ou do e-mail da conta: o campo não muda sozinho. **Pendência registrada:** o campo mantém o endereço antigo, e o ex-Coordenador passa a receber valor e vencimento; vale uma issue para avisar na transferência.
- P5, outros avisos: fora, como a issue.
- T1, duplicidade: pela notificação, sem migração.
- T2, envio: fila na mesma transação, não envio direto.
- Ordem: começar sem esperar a #151 e a #817 (itens `sozinho`), com autorização do usuário.

Casos raros aceitos:

- Organização sem Coordenador ativo não gera a cópia de vencimento nem de atraso.
- Novo Coordenador com o mesmo endereço do campo, assumindo entre duas rodadas do mesmo dia, recebe duas vezes.
- Se a fila falhar no atraso, nem o Coordenador nem a cópia saem depois: a tarefa só avisa na mudança para Em atraso. No vencimento, só uma nova rodada no mesmo dia tenta de novo.

## 7. Construção e prova

Construção em uma etapa, sem rodada de correção. Nenhum desvio do plano no código.

Ambiente: sem JDK na máquina, o Maven rodou em container (`eclipse-temurin:21-jdk`, socket do Docker e rede da máquina para o Testcontainers). Suítes pesadas pela trava da máquina, uma por vez.

| Prova | Resultado |
|---|---|
| `mvnw test` | 382 testes, 0 falhas |
| `mvnw verify -Dtest='br.com.ctcore.subscription.*Test' -Dit.test=<todos os *IT de subscription e NotificationsIT> -Djacoco.haltOnFailure=false` | 9 unitários e 103 IT, 0 falhas |
| `SubscriptionBillingCopyIT` com `billingCopy` desligado (retorno imediato, restaurado em seguida) | 8 dos 11 falham (vencimento, atraso, fatura gerada, endereço igual, duas organizações, troca de Coordenador e as duas falhas de fila); passam os 3 que só afirmam ausência de envio |
| `npm run lint`, `npm run typecheck`, `npm run build` | sem erro |
| `npm run test:estrutura` | 1.060 testes, 54 arquivos, 0 falhas |
| `npx vitest run PaymentTab.test.tsx SubscriptionPage.test.tsx` | 27 testes, 0 falhas |
| `npm run test:visual:docker -- --update-snapshots -g "configuracoes-assinatura-pagamento"` e depois sem `--update-snapshots`, `--workers=2` | 4/4 nas duas; `1440 claro`, `1440 escuro`, `390 claro`, `390 escuro` → passou |
| `npm run e2e:full -- assinatura.spec.ts` | 3/3 (abre dentro da moldura) |

As 4 referências foram abertas e conferidas: a dica aparece inteira (uma linha em 1440 px, duas em 390 px).

Cobertura (JaCoCo do recorte acima, só `subscription` e notificações): `SubscriptionNotices` sem linha nem ramo por cobrir, e os dois ramos novos de `openCycle` cobertos. O pacote `subscription` fica em 98% neste recorte: faltam 6 linhas de `payFirstInvoice` e 2 de `Prices`, código que este item não mudou. Os 100% só se conferem no `verify` completo do CI.

Ambiente, fora do item: a primeira tentativa do e2e parou em arquivos do `root` deixados pelo container do visual em `frontend/test-results` (posse devolvida ao usuário), e a segunda em falta do Chromium desta versão do Playwright (instalado numa pasta temporária, via `PLAYWRIGHT_BROWSERS_PATH`).

Limpeza: a imagem do Playwright saiu pelo próprio script do visual e a `eclipse-temurin:21-jdk` foi removida ao fim.

Arquivos contáveis (código, testes e i18n): 12.

Não rodou: suíte visual inteira, `verify` completo, `test:cov`, `e2e` inteiro e fumaça (ficam para o CI).
