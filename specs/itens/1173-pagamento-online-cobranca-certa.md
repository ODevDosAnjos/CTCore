# 1173 — Pagamento online: a devolução e a confirmação atingem a cobrança certa

Origem: issue #1173 (épico #1170, achados PAG-01, PAG-02, PAG-04, PAG-09 e PAG-10). Branch: `item/1173-pagamento-online-cobranca-certa`.
Tempos: especificar não registrado · construir 64 (duas sessões; o computador caiu entre elas) · verificar 15 (regressão 4) · entregar 3

Tamanho: cabe num PR revisável. São 3 etapas, um commit cada (seção 5): devolução, travas e data do pagamento. Uma migração de uma coluna e uma linha de texto no front.
As linhas citadas são da `dev` em `e269cdf0`. Caminhos curtos (`payment/…`, `billing/…`) ficam em `backend/src/main/java/br/com/ctcore/`.
"Medido" quer dizer reproduzido no servidor de verdade durante o planejamento, com o código de antes; "lido", conferido só no código.

## 1. Objetivo

Fazer o dinheiro que volta e o dinheiro que entra pelo pagamento online atingirem a cobrança certa: a devolução feita no provedor sai primeiro do dinheiro que não virou baixa (RN-PAG-14, RN-PAG-19), a baixa no balcão junto com a confirmação online responde 201 ou 409 e nunca 500, e a data do pagamento é a que o provedor informa, não a hora em que o ctcore processou o aviso.

Fora do escopo:

- As telas do pagamento: "Pago" em pagamento devolvido (PAG-03) e "por — em … · motivo:" no painel (CTR-02) são da #1187 (D4). O efeito deste item nelas está em 4.5.
- PAG-05, PAG-06 (`PaymentProofs.selection` com id nulo, #1196) e PAG-07 (alertas, #1191).
- Fatura da plataforma e primeira fatura do cadastro: `subscription/InvoicePayments.java:201-205` e `subscription/Subscriptions.java:137-138` também gravam a hora do processamento em `paid_at`. É o mesmo defeito em outro dinheiro (e mexe na janela de 7 dias do reembolso, `SubscriptionRefunds.java:45`). A porta passa a trazer a data; usá-la ali é outro item.
- Data da **devolução** (`payment_refund.refunded_at` e a nota do recibo parcial): continua a do processamento; a porta não traz.
- "Recebido em" no cartão de casos do Início: continua a data em que o sistema viu o pagamento (`payment_duplicate.detected_at`).
- Pagamento com valor diferente do da tentativa (`PaymentConfirmations.java:135-139`): não é gravado em `provider_payment`, então devolução **parcial** dele não abate o caso (a total fecha, como hoje). Nenhuma cobrança é atingida. O mesmo vale para o pagamento aprovado depois de recusado ou expirado, que também fica sem linha própria.
- Aviso de devolução parcial que nunca chega: a conciliação só relê as tentativas pendentes e as criadas ou resolvidas na véspera (RN-PAG-12). Quando qualquer aviso seguinte do pagamento chega, o acumulado traz a diferença e ela é aplicada.
- 27ª devolução parcial do mesmo recibo (`Refunds.java:130`): segue pulando para a cobrança seguinte. A devolução total deixa de depender disso (4.1).
- Adaptador real do provedor (#184): a porta ganha o campo e a definição; preenchê-lo é da #184.

## 2. Requisitos

- R1 (PAG-01): o valor que o provedor devolve consome primeiro o dinheiro daquele pagamento que não virou baixa, diminui ou fecha o caso, e só o que passar disso é abatido das cobranças quitadas por ele. Nenhuma devolução informada se perde.
- R2 (PAG-02): balcão, comprovante, renegociação, cancelamento, "Pagar" e confirmação online travam na mesma ordem; nenhum par deles responde 500 por trava em cruz.
- R3 (PAG-04): `payment.paid_at` da baixa online é a data que o provedor informa, dentro de limites definidos para data ausente, futura ou anterior ao link.
- R4: especificação, contrato e texto da auditoria descrevem o comportamento novo.
- R5: os casos que já existem no banco continuam corretos depois da migração.

## 3. Critérios de aceite

Valores em centavos. Salvo indicação: link com A = 8000 (vence antes) e B = 12000, total 20000; A foi paga no balcão antes da aprovação, então o pagamento online quitou B e abriu um caso de duplicidade de 8000 para A.

**Devolução (R1)**

- CA1 (**falha hoje**): dado esse link, quando o provedor devolve 8000, então o caso fica `REFUNDED`, B segue `PAID` com o recibo original e não nasce `payment_refund`.
- CA2 (**falha hoje**; duplicado **maior** que a outra): dado um link com C = 9000 paga no balcão e D = 4000 quitada online, quando o provedor devolve 9000, então o caso de C fecha e D segue `PAID`.
- CA3 (**falha hoje**; devolução em partes): quando o provedor devolve 3000, então o caso segue `OPEN`, `GET /billing/payment-cases` mostra `amountCents` 5000 e B não muda; quando devolve mais 5000, então o caso fecha e B não muda.
- CA4 (**falha hoje**; devolução maior que o caso): quando o provedor devolve 10000, então o caso fecha e B fica `PAID` com recibo "-A" de 10000.
- CA5 (**falha hoje**; vários casos): dado um link com A = 8000, C = 5000 (as duas pagas no balcão, A vence antes) e B = 12000, quando o provedor devolve 5000, então fecha o caso de C (valor igual) e o de A segue inteiro; quando devolve 9000 em vez disso, então fecha o de A e o de C fica aberto com 4000.
- CA6 (**falha hoje**): dado que a gestão marcou "Devolvi o dinheiro" antes de o aviso chegar, quando o aviso traz os 8000, então B não muda, o caso segue `REFUNDED` por quem o fechou e guarda 8000 em `refunded_cents`.
- CA7 (já vale; não pode regredir): devolução total → caso `REFUNDED`, B `REFUNDED`, tentativa `REFUNDED`; contestação perdida → caso `REFUNDED`, B volta a `OPEN` com estorno `CHARGEBACK` de 12000, A segue paga; contestação ganha sem devolução → nada muda e o caso segue aberto; sem caso, o parcial segue em ordem de vencimento.
- CA8: dado qualquer dos casos acima, quando o mesmo aviso é processado de novo, então o resultado é `DUPLICATE` e nada muda (caso, cobrança, recibo, auditoria).
- CA9 (**falha hoje**): dado que o aviso de uma devolução parcial de 3000 falhou e o seguinte já traz a contestação, quando a contestação é processada, então os 3000 são abatidos do caso (hoje somem para sempre).
- CA10 (já vale; decisão D3): dado um caso marcado "Usei como crédito", quando o provedor devolve 8000, então B recebe estorno parcial de 8000 e o caso não muda.
- CA11 (**falha hoje**): dado um link com uma cobrança de valor zero e outra de 5000, quando o provedor devolve tudo, então a de 5000 fica `REFUNDED` e a de zero não muda (hoje o aviso falha sempre, com 409).
- CA12 (**falha hoje**): dado um segundo pagamento do mesmo link (dois casos, A = 8000 e B = 12000, desse segundo pagamento), quando ele devolve 12000, então fecha só o caso de B; cobranças, casos do outro pagamento e tentativa não mudam.
- CA13 (R5): dada a base de antes, quando a migração roda com dono sem `BYPASSRLS`, então caso `REFUNDED` fechado pelo sistema fica com `refunded_cents = amount_cents`, e os demais com 0; `refunded_cents` maior que o valor é recusado pelo banco.

**Travas (R2)**

- CA14 (**falha hoje**): dada uma confirmação online de várias cobranças e, ao mesmo tempo, a baixa de uma delas no balcão, então o balcão responde 201 ou 409 `CHARGE_NOT_PAYABLE`, o aviso responde 200, cada cobrança tem um só pagamento confirmado e nenhum caso sem baixa sobra.
- CA15 (**falha hoje**): dada outra sessão que segura uma trava e depois pede a seguinte na ordem única, quando corre cada um destes fluxos, então a outra sessão consegue a segunda trava na hora e o fluxo termina bem: confirmação online, balcão, envio de comprovante (de uma e de várias cobranças), "Pagar" de novo com valor mudado, renegociação e encerramento de modalidade que cancela cobranças.

**Data (R3)**

- CA16 (**falha hoje**): dada uma cobrança que venceu em 05/12 sem tolerância, paga às 23:30 de 05/12 em Brasília (02:30 UTC de 06/12) segundo o provedor, quando o ctcore processa a aprovação em 08/12, então a situação é `PAID` (não `PAID_LATE`), o recibo, `GET /portal/payments/{id}` e o painel trazem 05/12 23:30, ela aparece nos Recebimentos de 05/12 e não nos de 08/12.
- CA17 (**falha hoje**): dado um pagamento de 30/11 às 22:00 de Brasília processado em dezembro, então entra no "Recebido" de novembro no resumo do mês de Contas a pagar.
- CA18: sem data do provedor, ou com data no futuro, `paid_at` é a hora do processamento; data anterior à criação do link vale a da criação do link.
- CA19 (já vale; decisão D6): dado um aluno bloqueado por atraso, quando a aprovação de ontem é processada hoje, então a modalidade volta na hora do processamento, e quem pagou no recibo é o pagador da data da baixa (RN-COB-16).

**Registro (R4)**

- CA20: RN-PAG-10, RN-PAG-14 e RN-PAG-19, `docs/openapi.yaml` e o texto da ação nova da auditoria descrevem o que está acima.

## 4. Plano técnico

### 4.1 Devolução (PAG-01)

**Causa raiz.** `payment/Refunds.java:120-134` (`reflect`) recebe só o valor devolvido e o reparte pelas cobranças da tentativa quitadas por aquele pagamento, em ordem de vencimento. Quem o chama, `payment/PaymentConfirmations.java:147-151`, `:170` e `:176`, não desconta antes o dinheiro que está em caso (`payment_duplicate`). O caso só fecha na devolução **total** (`:134`, `closeRefunded` `:325-328`).

Dois defeitos vizinhos, achados no planejamento e medidos, que entram porque são a mesma conta:

- **Devolução perdida na contestação.** `refunded` só é usado quando o estado continua `APPROVED` (`:147`) ou na primeira aprovação (`:170`). Se o aviso da devolução falhou e o seguinte já traz `DISPUTED`, `provider.save` (`:159`) grava o acumulado novo e o valor nunca mais é abatido.
- **Cobrança de valor zero no link.** `Refunds.apply` grava `payment_refund` com 0, o banco recusa (`amount_cents > 0`) e o aviso falha para sempre. A origem dela é a COB-03 (#1174); aqui só se deixa de tropeçar.

**A porta diz de qual cobrança é a devolução?** Não. `integration/PaymentCharge.java:9` traz um acumulado por pagamento (`refundedCents`), e o simulador soma em `refundedById` (`integration/simulated/SimulatedPaymentGateway.java:161-178`) sem receber cobrança. O provedor conhece um link com um total, não as cobranças. Por isso a solução é uma **ordem de consumo**, e não depende do que a conexão real informar.

**Regra de consumo.** Devolvido agora = acumulado novo − acumulado gravado em `provider_payment.refunded_cents`. Ele sai, nesta ordem:

1. do caso **daquele pagamento** cujo valor que falta é igual ao devolvido;
2. dos casos que a gestão já marcou como devolvidos e que o provedor ainda não devolveu;
3. dos casos abertos;
4. o que sobrar, das cobranças quitadas por aquele pagamento (o `reflect` de hoje).

Dentro de cada grupo, por vencimento e id (no empate do grupo 1, o já marcado antes do aberto). Caso `CREDITED` ou `SETTLED` não entra: o dinheiro já tem destino. Caso cuja cobrança depois recebeu baixa deste mesmo pagamento também não entra (falha de gravação que a nova tentativa resolveu depois de alguém fechar o caso à mão). Devolução **total** (`REFUNDED`): fecha todos os casos abertos e abate **tudo** das cobranças, sem depender do acumulado.

| # | Situação (A 8000 em caso; B 12000 quitada; total 20000) | Devolvido | Hoje | Depois |
|---|---|---|---|---|
| 1 | igual ao caso | 8000 | B com recibo de 4000; caso aberto (medido) | caso fecha; B intacta |
| 2 | menor que o caso | 3000 | B com recibo de 9000; caso aberto (medido) | caso aberto com 5000; B intacta |
| 3 | depois da 2, o resto | 5000 | B com recibo "-B" de 4000; caso aberto (medido) | caso fecha; B intacta |
| 4 | maior que o caso | 10000 | B com recibo de 2000; caso aberto (medido) | caso fecha (8000) e B parcial de 2000: recibo "-A" de 10000 |
| 5 | total da tentativa | 20000 | caso fecha; B Estornada (medido) | igual |
| 6 | depois da 1, o restante | 12000 | B Estornada, passando por um recibo de 4000 (medido) | B Estornada direto, estorno total de 12000 |
| 7 | duplicado maior: C 9000 em caso, D 4000 quitada, total 13000 | 9000 | **D Estornada**; caso aberto (medido) | caso fecha; D intacta |
| 8a | dois casos: A 8000, C 5000; B 12000; total 25000 | 5000 | B com recibo de 7000 (medido) | caso de C fecha (valor igual); A inteiro |
| 8b | idem | 8000 | B atingida (lido) | caso de A fecha; C inteiro |
| 8c | idem | 9000 | B com recibo de 3000 (medido) | caso de A fecha; C aberto com 4000 |
| 8d | idem | 13000 | B Estornada (lido) | os dois fecham; B intacta |
| 8e | idem | 15000 | **B Estornada**; dois casos abertos (medido) | os dois fecham; B parcial de 2000 |
| 9 | gestão marcou "Devolvi" em A antes do aviso | 8000 | B com recibo de 4000 (medido) | o caso de A absorve; B intacta |
| 9b | "Devolvi" em A (8000) e caso C aberto (5000) | 5000 | B atingida (lido) | caso de C fecha (valor igual); A segue esperando 8000 |
| 10 | "Usei como crédito" em A | 8000 | B com recibo de 4000 (medido) | igual (D3) |
| 11 | segundo pagamento do link, casos A 8000 e B 12000 dele | 12000 | nada muda; os dois casos abertos (medido) | caso de B fecha; A aberto; cobranças e tentativa intactas |
| 12 | contestação perdida (`CHARGED_BACK`) | tudo | caso fecha; B em aberto; A paga (medido) | igual |
| 13 | contestação ganha, sem devolução | 0 | nada muda; caso aberto (medido) | igual |
| 14 | 3000 vistos só junto com a contestação | 3000 | **somem** (medido) | caso aberto com 5000 |
| 15 | mesmo aviso outra vez | 0 | `DUPLICATE`, nada muda (lido) | igual |
| 16 | aprovação e devolução vistas na mesma consulta | 8000 | caso abre e B é atingida (lido) | caso abre e fecha na mesma transação; B intacta |
| 17 | sem caso: A 5000 e B 10000 quitadas | 7000 | A Estornada; B com recibo de 8000 (medido) | igual |
| 18 | cobrança zero e B 5000 quitadas | 5000 | aviso falha com 409, nada reflete (medido) | B Estornada; a de zero não muda |

A soma "devolvido nos casos + estornado nas cobranças" é igual ao devolvido pelo provedor nas linhas 1 a 11 e 17 (conferida com um script que imita a regra).

**Solução escolhida.** Uma coluna no caso, `payment_duplicate.refunded_cents`, com o que o provedor já devolveu dele, e um passo antes do `reflect`. A coluna é o menor registro que permite devolução em partes e o "Devolvi" antes do aviso sem inventar conta.

Alternativas descartadas:

- Só descontar os casos `OPEN` (a sugestão do achado, fechando-os ou reduzindo o valor deles): sem guardar o parcial, a segunda parte erra a conta; e se a gestão clica em "Devolvi" antes do aviso (o texto da tela manda devolver no painel do provedor e depois marcar), a cobrança errada volta a ser atingida, que é o próprio PAG-01.
- Calcular pela diferença "devolvido pelo provedor − estornos `PROVIDER`": quebra quando um caso devolvido em parte é depois usado como crédito.
- Diminuir `amount_cents` do caso: perde o valor original e esbarra em `check (amount_cents > 0)`.
- Dar preferência também à **cobrança quitada** de valor igual ao devolvido: contraria o "consome primeiro o dinheiro sem baixa" da issue e erra quando dois casos somam o valor dela.

**Migração** `V136__payment_case_refunded.sql` (a V135 é da #1175, reservada pela coordenação):

```sql
-- Issue 1173 (RN-PAG-14, RN-PAG-19): how much of a payment case the provider has already given back. A refund consumes the money that settled nothing (open cases, and
-- the ones management marked as refunded before the notice) before it touches the charges that payment settled.
-- No new table, policy or grant: payment_duplicate already has forced RLS (V81), and the runtime role has UPDATE and no DELETE on it.
-- Revert (manual): alter table payment_duplicate drop column refunded_cents (its check goes along).
alter table payment_duplicate
    add column refunded_cents bigint not null default 0,
    add constraint payment_duplicate_refunded_check check (refunded_cents between 0 and amount_cents);

-- Cases closed by the system as refunded were given back in full. Forced RLS would hide every row from an owner without BYPASSRLS (as in V127), so it is lifted here.
alter table payment_duplicate no force row level security;
update payment_duplicate set refunded_cents = amount_cents where status = 'REFUNDED' and resolved_by_account_id is null;
alter table payment_duplicate force row level security;
```

Os `REFUNDED` fechados à mão ficam com 0: se o aviso deles ainda vier, é absorvido. Estorno já refletido na cobrança errada **não** é desfeito: `payment_refund` e `receipt` só aceitam inserção e ainda não há produção.

**`payment/PaymentConfirmations.java`** (forma do passo novo; a consulta foi executada no laboratório com esta ordenação):

```java
/** RN-PAG-14, RN-PAG-19 (issue 1173): o provedor devolveu {@code cents} deste pagamento e não diz de qual cobrança: sai primeiro do que não virou baixa. */
private void giveBack(UUID org, Attempt a, PaymentCharge p, long cents) {
    record Case(UUID id, boolean open, long refunded, long left) {}
    long left = cents;
    for (Case c : jdbc.sql("select d.id, d.status = 'OPEN', d.refunded_cents, d.amount_cents - d.refunded_cents from payment_duplicate d join charge c on c.id = d.charge_id "
            + "where d.organization_id = :org and d.provider_id = :p and d.status in ('OPEN', 'REFUNDED') and d.refunded_cents < d.amount_cents "
            + "and not exists (select 1 from payment s where s.charge_id = d.charge_id and s.external_id = d.provider_id || ':' || d.charge_id) "
            + "order by (d.amount_cents - d.refunded_cents = :cents) desc, d.status = 'OPEN', c.due_on, c.id for update of d") /* params, map */ .list()) {
        long taken = Math.min(left, c.left());
        if (taken == 0) break;
        left -= taken;
        boolean closes = c.open() && taken == c.left();
        // update refunded_cents = refunded_cents + :taken; se closes: status = 'REFUNDED', resolved_at = :now
        // auditoria: closes ? "payment_case.resolved" : "payment_case.refunded", com refundedCents antes e depois
    }
    if (left > 0) refunds.reflect(org, a.id(), p.id(), left);
}
```

- `:146-151` (mesmo estado): com `refunded > 0` e estado `APPROVED` **ou `DISPUTED`**, `provider.save` e `giveBack`; devolve `APPLIED`.
- `:161-172` (`APPROVED`): o `if (refunded > 0)` sai do `else` e vale também para quem volta de `DISPUTED`; chama `giveBack` no lugar de `refunds.reflect`.
- `:174-176` (`REFUNDED`): `refunds.reflect(org, a.id(), p.id(), p.amountCents())`. Tudo voltou; não depende do acumulado nem do que os casos consumiram.
- `:184-190` (`DISPUTED`): `if (refunded > 0) giveBack(...)`.
- `:325-328` (`closeRefunded`): grava também `refunded_cents = amount_cents`.

**`payment/Refunds.java`**: `reflect` pula cobrança com `net() == 0` (`:127`); `chargeBack` filtra `x.net() > 0` (`:109`); ajustar o comentário de `reflect` ("o que sobrou dos casos").

**`payment/PaymentCases.java:64`**: `d.amount_cents` → `d.amount_cents - d.refunded_cents` (o que falta resolver). `resolve` não muda.

**Idempotência.** O acumulado é gravado na mesma transação, sob a trava da tentativa: aviso repetido dá diferença 0 e volta `DUPLICATE`. Se a transação falha, nada fica gravado e o reprocesso recalcula a mesma diferença.

### 4.2 Ordem única das travas (PAG-02)

**Causa raiz.** `PaymentConfirmations.settle` trava uma cobrança por vez (`:242-245`) e, entre uma e outra, `Payments.recordConfirmed` trava o contador de recibo da unidade até o fim da transação (`payment/Payments.java:110-112`). O balcão trava a cobrança (`:85`) e depois o contador. Confirmação com o contador esperando a segunda cobrança, balcão com a segunda cobrança esperando o contador: trava em cruz. O PostgreSQL derruba um dos dois, `ApiExceptionHandler.java:130-134` responde 500, e, quando quem cai é a confirmação, ficam casos "sem baixa" falsos até o provedor reenviar o aviso (medido).

**Onde cada fluxo trava hoje** (FU = `for update`; NKU = `for no key update`; KS = trava que a chave estrangeira pede no aluno, que só briga com FU):

| Fluxo | Ordem de hoje | Onde |
|---|---|---|
| Balcão | cobrança FU → aluno KS → contador → aluno NKU | `Payments:85,105,110`; `deactivation/Reactivation:57` |
| Comprovante: confirmar | comprovante FU → a do balcão | `PaymentProofs:314,328` |
| Comprovante: recusar | comprovante FU → cobrança FU | `PaymentProofs:314,353` |
| Comprovante: enviar | cobranças FU **em ordem de UUID do Java** → aluno KS | `PaymentProofs:174,179,230` |
| "Pagar" | cobranças FU por id → tentativa viva | `PaymentAttempts:98,116` |
| Confirmação online | tentativa FU → por cobrança: cobrança FU → aluno KS → contador → aluno NKU | `PaymentConfirmations:114,245`; `Payments:105,110` |
| Devolução / contestação perdida | tentativa → cobranças **por vencimento** / por id | `Refunds:121-124` / `:106-107` |
| Cancelar, em lote | cobranças FU por id | `billing/ChargeActions:239` |
| Renegociar | cobranças FU por id → aluno KS (parcela nova) | `ChargeActions:261,288` |
| Encerrar modalidade | aluno **FU** → cobranças FU **na ordem das decisões** | `student/Enrollments:313,565`; `PortalRequestJob:103` |
| Reativar à mão | aluno NKU → cobranças da modalidade | `deactivation/ManualDeactivation:149,138` |
| Estorno manual | uma cobrança FU | `Refunds:76` |

A ordem de `UUID` do Java compara com sinal e a do PostgreSQL não: em metade dos pares elas se invertem (medido: 49,95%). O comentário de `PaymentProofs.java:171` ("a trava sempre na mesma ordem não trava em cruz") é falso.

**Cruzamentos medidos hoje, todos com 500:** balcão × confirmação online; balcão × encerrar modalidade; balcão × reativar à mão; comprovante de várias × quem trava por id; comprovante de uma × quem segura o aluno; renegociar × quem segura o aluno; "Pagar" com valor mudado × confirmação; encerrar cancelando várias × quem trava por id.

**Ordem única:** `payment_attempt` ou `payment_proof` → `student` (por id) → `charge` (por id) → `receipt_counter`. Ninguém pede aluno ou cobrança depois do contador, nem aluno depois de cobrança. O aluno vem antes porque o encerramento, a reativação e o bloqueio já começam por ele; travar só as cobranças de uma vez resolveria balcão × online e deixaria os outros cruzamentos.

**Peça nova**, `billing/ChargeLocks.java`:

```java
/** Issue 1173: ordem única das travas do dinheiro: tentativa ou comprovante, aluno, cobrança, contador de recibo. Quem trava cobrança e depois toca o aluno passa por aqui. */
public final class ChargeLocks {
    private ChargeLocks() {}

    public static void lock(JdbcClient jdbc, UUID org, List<UUID> chargeIds) {
        if (chargeIds.isEmpty()) return;
        jdbc.sql("select id from student where organization_id = :org and id in (select student_id from charge where organization_id = :org and id in (:ids)) "
                + "order by id for no key update").param("org", org).param("ids", chargeIds).query(UUID.class).list();
        jdbc.sql("select id from charge where organization_id = :org and id in (:ids) order by id for update").param("org", org).param("ids", chargeIds).query(UUID.class).list();
    }
}
```

O plano de execução das duas foi conferido: a trava fica acima da ordenação, então as linhas são travadas em ordem de id. `charge.student_id` nunca muda.

**Onde chamar** (as travas que já existem ficam como estão; viram repetição sem efeito):

- `Payments.settle`, antes de `:85`: `ChargeLocks.lock(jdbc, who.organizationId(), List.of(chargeId))`. Cobre balcão e confirmação de comprovante.
- `PaymentConfirmations.within`, **depois** de `gateway.paymentsOf` (`:122`) e só se `seen` não é vazio: todas as cobranças de `payment_attempt_charge` da tentativa. Depois da consulta para não segurar cobrança enquanto o provedor responde. Cobre baixa, devolução e contestação.
- `PaymentProofs.payableAll`, primeira linha, quando `lock`: cobre envio de uma e de várias. Corrigir o comentário de `selection`; a ordenação dela **não** muda (a ordem da resposta é a mesma e a #1196 mexe nesse método).
- `ChargeActions.renegotiate`, antes de `:261`.
- `Enrollments.endLocked`, antes de `:565`, com os ids de `cancels` cujo motivo não é nulo.
- `PaymentAttempts.prepare`, antes de `:98`: travar por id as tentativas vivas **do mesmo conjunto de cobranças**, com a mesma condição de `:109-111` (extrair o trecho para uma constante e subir o `now` de `:106`): `select a.id from payment_attempt a where … order by a.id for update`.

`ManualDeactivation.reactivate` e `ChargeActions.cancelBatch` não mudam: a primeira já começa pelo aluno e deixa de cruzar com o balcão porque ele também começa; o segundo só trava cobranças, por id.

**Fica como está**, por não envolver balcão, comprovante nem confirmação online: reajuste (`billing/Repricing.java:62-91`) e geração mensal × encerramento; `update` de várias cobranças na reativação manual × cancelamento em lote; tentativa criada por outro clique de "Pagar" entre as duas travas de `prepare` (exigiria pagar no provedor em milissegundos).

Alternativas descartadas: responder 409 quando o banco acusa trava em cruz (esconde o próximo cruzamento e muda o 500 que faz o provedor reenviar o aviso); repetir a transação (o mesmo, com efeitos depois do commit duplicáveis); travar a cobrança antes da tentativa na confirmação (seguraria o balcão durante a consulta ao provedor).

### 4.3 Data do pagamento (PAG-04)

**Causa raiz.** `PaymentConfirmations.settle:237` lê o relógio e `:254` grava essa hora em `payment.paid_at`; `integration/PaymentCharge.java:9` não traz data. Medido: Pix aprovado no dia do vencimento, processado 3 dias depois, sai "Paga com atraso" com a data do processamento.

**Porta.** `PaymentCharge` ganha o último componente `Instant paidAt`: "quando quem pagou pagou, segundo o provedor (a aprovação, se é só o que ele informa); nulo enquanto não aprovado; não é a hora do aviso nem a da consulta". `with(...)` o mantém; o construtor de 3 argumentos passa `null`. No simulador, `pay` com `APPROVED` (`:116`) e `approve` (`:149`) gravam `clock.instant()`; devolver, contestar e decidir a contestação mantêm. Corrigir de passagem o comentário vencido de `PaymentGateway.refund` ("o aviso vira alerta de divergência").

**Regra**, em `settle`; `Attempt` (`:48`) e `locked` (`:113-118`) passam a trazer `created_at`:

| Data do provedor | `paid_at` |
|---|---|
| ausente | agora |
| no futuro | agora |
| anterior à criação do link | criação do link |
| entre as duas | a do provedor |

O limite de cima vence. O link nasce depois da cobrança, então "anterior à cobrança" está coberto. Instante em UTC; o dia sai do fuso da unidade em cada leitura, como hoje.

**O que passa a seguir a data do provedor sem mudar código** (todos leem `payment.paid_at` no fuso da unidade): situação e "Paga com atraso" (`billing/Charges:139-141`), "pagas no mês" (`:144`), painel (`billing/ChargeActions:140-143`), Recebimentos (`payment/DailyReceipts:78-88`), "recebido hoje" dos Inícios (`home/AdministratorHome:83`, `home/CoordinatorHome:52`), resumo do mês (`payable/PayableSummaries:92-93`), portal (`student/PortalFinance:133-135`, `payment/PortalPayments:130`), recibo em PDF, público e por e-mail (`ReceiptFiles:73`, `PublicReceiptController:35`, `ReceiptMailer:38`) e exportação do aluno (`student/StudentDataExport:134`).

**O que continua na hora do processamento:** quem pagou no recibo (`payer_guardian_id`; RN-COB-16, "da data da baixa"), número do recibo, `resolved_at` da tentativa (a conciliação da madrugada depende dele), `detected_at` do caso, data do estorno e a volta da modalidade bloqueada (`Reactivation:59-61`, D6).

Sem migração: a data original dos pagamentos antigos não foi guardada.

### 4.4 Arquivos

| Arquivo | Muda |
|---|---|
| `backend/src/main/resources/db/migration/V136__payment_case_refunded.sql` | novo (4.1) |
| `billing/ChargeLocks.java` | novo (4.2) |
| `payment/PaymentConfirmations.java` | `giveBack`, transições, `closeRefunded`, trava em `within`, `Attempt.createdAt`, data em `settle` |
| `payment/Refunds.java`, `payment/PaymentCases.java` | líquido zero; valor que falta |
| `payment/Payments.java`, `PaymentProofs.java`, `PaymentAttempts.java`, `billing/ChargeActions.java`, `student/Enrollments.java` | chamada da trava |
| `integration/PaymentCharge.java`, `PaymentGateway.java`, `simulated/SimulatedPaymentGateway.java` | `paidAt` |
| `docs/especificacao/11-pagamentos-mercado-pago.md`, `docs/openapi.yaml` | 4.5 e 4.6 |
| `frontend/src/i18n/pt-BR.json` | texto da ação nova da auditoria |
| Testes | 4.8 e seção 5 |

### 4.5 Contrato, mock e telas

- **OpenAPI:** nenhuma rota, campo ou código de resposta muda. Só descrição: `PaymentCase.amountCents` (`:8169`) ganha "O que falta resolver, em centavos: o recebido menos o que o provedor já devolveu (RN-PAG-19)."; `PaymentStarted.paidAt` (`:11267`) ganha "É a data que o provedor informa (RN-PAG-10)."
- **MSW:** nada muda (conferido em `frontend/src/mocks/handlers.ts`, rotas de `/billing/payment-cases`); os tipos do front são escritos à mão e não têm campo novo.
- **Telas que este item pode mudar:** nenhuma muda de código nem de referência visual. Mudam só dados: valor do caso nos dois Inícios depois de devolução parcial; data e situação de pagamento processado com atraso em Cobranças, painel, Recebimentos, resumo do mês, portal e recibo.
- **Auditoria:** ação nova `payment_case.refunded` precisa de texto, porque `frontend/src/test/auditoriaAcoes.test.ts` lê o Java e reprova ação sem ele: em `audit.actions`, depois de `payment_case_resolved` (`pt-BR.json:8085`), `"payment_case_refunded": "Devolução Abatida de Ocorrência de Pagamento"`. A área já existe (`audit/AuditArea.java:9`, prefixo `payment_case`).
- **Efeito na #1187 (D4):** formato igual. `GET /portal/payments/{id}`: `paidAt` passa a ser a data do provedor; `status` e `result` não mudam (`REFUNDED` continua saindo como `PAID`, que é o PAG-03). Painel da cobrança: a linha de estorno com origem `PROVIDER`, sem autor nem motivo (CTR-02), continua com o mesmo formato, mas deixa de aparecer na cobrança que não foi devolvida.

### 4.6 Especificação (`docs/especificacao/11-pagamentos-mercado-pago.md`; muda antes do código)

- **RN-PAG-10.** Atual: "A baixa só acontece com a confirmação do provedor (webhook ou consulta), nunca pelo retorno do navegador." Acrescentar ao fim: "A data do pagamento é a que o provedor informa, não a hora em que o ctcore a processou: ela decide "Paga" ou "Paga com atraso", sai no recibo e define o dia em Recebimentos, nos Inícios e no resumo do mês, no fuso da unidade. Sem data do provedor, ou com data no futuro, vale a hora da baixa; data anterior à criação do link vale a da criação. Quem pagou no recibo (RN-COB-16) e a volta da modalidade bloqueada (RN-INA-05) seguem o momento da baixa. (Issue 1173.)"
- **RN-PAG-14.** Trocar "Em pagamento de várias cobranças, o parcial é abatido em ordem de vencimento." por "O parcial sai primeiro do dinheiro do mesmo pagamento que não virou baixa (casos da RN-PAG-19): o caso de valor igual ao devolvido; senão, os que a gestão já marcou como devolvidos e depois os abertos, em ordem de vencimento. O caso que zera fecha. Só o que passar disso é abatido das cobranças quitadas por ele, em ordem de vencimento. Caso usado como crédito ou com baixa dada à mão já tem destino e não entra. (Issue 1173.)"
- **RN-PAG-19.** Trocar "um por tentativa e cobrança" por "um por pagamento do provedor e cobrança" (é assim desde a V127); e "quando o provedor devolve o dinheiro" por "quando o provedor devolve o dinheiro (devolvido em parte, o caso segue aberto com o que falta)".

### 4.7 Quem mais usa o que muda

| O que muda | Quem usa | Efeito |
|---|---|---|
| `payment_duplicate` | `PaymentCases` (`:65,84,92`), `PaymentConfirmations` (`:304,319,326`), `Charges.heldByPayment` (`:106`) | o último olha só tipo e estado: devolvido em parte, o caso sem baixa segue aberto e a cobrança segue fora do atraso, como hoje |
| `Refunds.reflect` / `chargeBack` | só `PaymentConfirmations` (`:149,170,176` / `:194`) | — |
| `PaymentCharge` (componente novo) | construído em `PaymentCharge:16`, `SimulatedPaymentGateway:116` e no teste `PaymentOnlineBase:73`; lido também por `subscription` e `signup` | só quem constrói muda; assinatura e cadastro ignoram o campo |
| `Payments.settle` / `recordConfirmed` | balcão, comprovante / os dois e a confirmação online | ordem das travas; `paidAt` do balcão e do comprovante não muda |
| `Enrollments.endLocked` | encerrar pela ficha e `PortalRequestJob` | só a ordem das travas |

### 4.8 Testes que existem hoje

- **Quebra na compilação:** `payment/PaymentOnlineBase.java:73` (constrói `PaymentCharge`). Só na Etapa 3, ao entrar o campo: passar `real.paidAt()`. Para os casos novos, a sobrecarga `says(a, cents, status, refundedCents)` nasce na Etapa 1 e ganha `paidAt` na Etapa 3; a de hoje passa a chamá-la.
- **Nenhum fixa o comportamento errado.** Conferidos e devem seguir verdes sem mudar asserção: `ProviderRefundIT` (parcial sem caso, total, visto na primeira consulta, segundo pagamento devolvido por inteiro), `PaymentCasesIT` (`closedByProvider` responde `REFUNDED` com acumulado 0, e a cobrança dele é do balcão), `PaymentCasesRouteIT` (caso sem devolução: 10000), `PaymentDisputeIT`, `PaymentReconciliationIT` e `CheckoutBoletoIT` (mudam `created_at` para trás; relógio fixo), `PaymentSchemaIT` e os que inserem caso por SQL (padrão 0).

### 4.9 Riscos

- **Concorrência na devolução:** a gestão resolvendo o caso ao mesmo tempo. As duas pontas travam a linha do caso; quem chega depois relê: a gestão recebe 409 se o provedor fechou, e o provedor pula o caso se ele virou crédito.
- **Fila por aluno:** duas baixas do mesmo aluno passam a esperar uma pela outra desde o início (hoje já esperavam pelo contador da unidade). "Pagar" espera a confirmação em curso das mesmas cobranças, inclusive a consulta ao provedor; ao acordar, a cobrança já está paga e a resposta é 409, em vez de um link inútil.
- **Dias já vistos mudam:** pagamento processado com atraso entra em Recebimentos e no resumo do mês em que foi feito. É o que as regras pedem (RF-REL-01, "batendo com o extrato") e já acontece com baixa no balcão de data passada.
- **Boleto:** se o provedor só informar a compensação, boleto pago no vencimento pode sair "Paga com atraso" quando a tolerância é menor que ela. Hoje já é assim, e pior. Fica anotado para a #184.
- **Dinheiro devolvido por fora e marcado "Devolvi":** se depois o provedor devolver outra cobrança do mesmo pagamento, com valor diferente do caso, o caso absorve parte dela (D1).
- **Isolamento:** consultas novas filtram a organização, além da RLS; nenhuma rota, permissão ou papel muda.
- **Auditoria:** todo centavo abatido de caso grava ação do sistema, sem dado pessoal nem id do provedor.
- **Cobertura de 100%** em `payment` e `billing`: cada ramo novo tem critério acima.

## 5. Tarefas

IT = `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false "-Dit.test=<Classes>" -Djacoco.skip=true`. Em cada etapa: teste escrito primeiro, visto falhar pelo motivo certo.

**Etapa 1 — devolução**

- [x] T1: RN-PAG-14 e RN-PAG-19 na especificação; descrição de `PaymentCase.amountCents` no OpenAPI — cobre CA20 — prova: leitura do diff e `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest'`.
- [x] T2: casos novos em `ProviderRefundIT` (linhas 1 a 18 da tabela; as já cobertas não se repetem), valor que falta em `PaymentCasesRouteIT`, coluna e `check` em `PaymentSchemaIT`, dado antigo num teste de migração no molde de `CheckoutMigrationIT` (dono sem `BYPASSRLS`) — cobre CA1 a CA13. A linha 14 se monta com `says(...)`: `DISPUTED` com `refundedCents` 3000 depois de uma aprovação com 0.
- [x] T3: migração, `PaymentConfirmations`, `Refunds`, `PaymentCases` — cobre CA1 a CA13 — prova: IT `ProviderRefundIT,PaymentCasesIT,PaymentCasesRouteIT,PaymentSchemaIT,PaymentDisputeIT,PaymentConfirmationsIT,ChargeRefundIT` e a classe do teste de migração; `bash infra/scripts/numeracao.sh`.
- [x] T4: texto `payment_case_refunded` — cobre CA20 — prova, em `frontend/`: `npm run lint`, `npm run typecheck`, `npx vitest run src/test/auditoriaAcoes.test.ts src/i18n`; e `./backend/mvnw -f backend/pom.xml test -Dtest=AuditAreaTest`.

**Etapa 2 — travas**

- [x] T5: `payment/PaymentLockOrderIT` (novo) — cobre CA14 e CA15. Molde: `billing/ReminderRaceIT` (segunda conexão, espera em `pg_stat_activity`). A segunda conexão usa `set local lock_timeout = '3s'`, segura a primeira linha, espera o fluxo entrar na fila, pede a segunda e desfaz; hoje a trava em cruz derruba um dos lados.

  | Fluxo | A outra sessão segura | e depois pede |
  |---|---|---|
  | confirmação online de duas | cobrança de id maior | contador da unidade |
  | balcão; comprovante de uma; renegociar | aluno `for update` | a cobrança |
  | comprovante de várias | cobrança de id menor | a de id maior (escolher um par em que a ordem do Java difere: um id começando em 0–7 e outro em 8–f) |
  | "Pagar" com valor mudado | tentativa viva | a cobrança |
  | encerrar cancelando duas, decisões da maior para a menor | cobrança de id menor | a de id maior |

  Renegociar e encerrar podem ficar em `ChargeRenegotiationIT` e `EnrollmentEndChargesIT`, que já têm os dados. Mais um caso de corrida real, por HTTP, com 10 rodadas: `POST /charges/{id}/payments` e o aviso ao mesmo tempo, conferindo CA14.
- [x] T6: `ChargeLocks`, as cinco chamadas e a trava da tentativa em `PaymentAttempts.prepare` — cobre CA14, CA15 — prova: IT `PaymentLockOrderIT,PaymentConfirmationRaceIT,PaymentIT,PaymentProofsIT,PortalMultiProofIT,PaymentAttemptsIT,CheckoutFlowIT,ProviderRefundIT,ChargeRenegotiationIT,EnrollmentEndChargesIT,EnrollmentEndIT,ReactivationIT,ManualReactivationIT`.

**Etapa 3 — data**

- [x] T7: RN-PAG-10 e descrição de `paidAt` no OpenAPI — cobre CA20 — prova: a da T1.
- [x] T8: campo na porta e no simulador, com caso em `SimulatedPaymentGatewayTest` (aprova grava; devolver e contestar mantêm; pendente e recusado sem data) — prova: `./backend/mvnw -f backend/pom.xml test -Dtest='SimulatedPaymentGatewayTest,IntegrationWiringTest,NoVendorNamesTest'`.
- [x] T9: `payment/PaymentDateIT` (novo, sobre `PaymentOnlineBase`, relógio fixo em 08/12) e `settle` — cobre CA16 a CA19 — prova: IT `PaymentDateIT,PaymentConfirmationsIT,PaymentReconciliationIT,CheckoutBoletoIT,CheckoutFlowIT,PaymentWebhookIT,PortalPaymentsIT,ReceiptEmailIT,DailyReceiptsIT,SimulatorIT,ReactivationIT`. Cuidado: Recebimentos recusa período anterior à criação da unidade (`DailyReceipts:76`); recuar `unit.created_at` no teste.

## 6. Decisões

- D1 (**muda o comportamento visível**): **"Devolvi o dinheiro" marcado antes do aviso absorve a devolução.** Opções: (a) absorver (recomendada); (b) só caso aberto absorve. Motivo: a tela manda devolver no painel do provedor e marcar; com (b), marcar antes de o aviso chegar estorna a cobrança errada (medido). Custo de (a): quem devolveu em dinheiro e marcou "Devolvi" pode ver uma devolução posterior, de outra cobrança do mesmo pagamento, parcialmente absorvida.
- D2 (**visível**): **ordem entre casos.** Valor igual ao devolvido; depois os marcados "Devolvi"; depois os abertos; por vencimento. Opção: só por vencimento. Motivo: devolver exatamente o valor de um caso é o sinal mais forte de qual é, e o provedor não diz.
- D3 (não muda): **caso usado como crédito ou com baixa à mão não absorve.** Opção: absorver também. Motivo: o dinheiro já foi usado; se absorvesse, a devolução sumiria sem estornar nada.
- D4 (**visível**): **devolução em parte deixa o caso aberto, mostrando o que falta.** Opções: fechar no primeiro valor devolvido; manter o valor cheio. Motivo: ainda há dinheiro a resolver, e o valor cheio levaria a devolver demais.
- D5 (**visível**): **limites da data** (tabela de 4.3). Opções para data fora do intervalo: aceitar como veio; recusar a baixa. Motivo: data futura faria a cobrança sumir de hoje e recusar deixaria dinheiro sem baixa; o balcão também não aceita futuro (RN-COB-12).
- D6 (não muda): **a volta da modalidade bloqueada olha o momento da baixa.** Opção: olhar a data do provedor. Motivo: é o que o balcão com data passada já faz; pela data do provedor, quem pagou no prazo e foi bloqueado pela gestão no intervalo continuaria bloqueado.
- D7 (técnica): **aluno antes da cobrança na ordem das travas**, não só cobranças juntas. Motivo em 4.2.
- D8 (técnica): **ação de auditoria nova, `payment_case.refunded`**, para o abatimento que não fecha o caso; o que fecha continua `payment_case.resolved`, agora com `refundedCents`.
- D9 (técnica): entram neste item a devolução perdida na contestação e a cobrança de valor zero (4.1), por serem a mesma conta e poucas linhas.

Aprovação do plano (coordenação do épico, 26/12/2026): D1 a D9 aprovadas como propostas. D1, D2, D4 e D5 mudam o que se vê e vão para a descrição do PR. A fatura da plataforma e a do cadastro com a hora do processamento ficam fora e vão para a #1190. No CA11, a cobrança de valor zero precisa vencer antes da outra, senão o teste não prova nada.

Decisões da construção:
- D10 (**visível**, do agente): **o dinheiro que voltou vale mesmo quando o aviso do meio falhou.** Duas transições que hoje viram só alerta de divergência, com a cobrança ainda "Paga", passam a ser aplicadas: devolução total com a contestação ainda aberta para nós (`DISPUTED` → `REFUNDED`) e contestação perdida que nunca vimos abrir (`APPROVED` → `CHARGED_BACK`). Opção: manter o alerta. Motivo: é o 4º critério da issue ("nenhuma devolução se perde, também quando um aviso falha no meio") e o que a RN-PAG-14 e a RN-PAG-16 já mandam. O plano só tratava a devolução parcial.
- D11 (técnica): a devolução total usa o mesmo caminho da parcial (`consumeCases` com "tudo") no lugar de `closeRefunded`. Assim o caso que a gestão já tinha marcado também termina com tudo devolvido, e a soma dos casos com as cobranças sempre bate com o provedor.

## Construção

### Etapa 1 — devolução

- T1: RN-PAG-14 e RN-PAG-19 na especificação; descrição de `PaymentCase.amountCents` no contrato. Prova: leitura do diff; `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest,AuditAreaTest'` → 9/9.
- T2 — testes: `ProviderRefundIT` (de 4 para 30 casos), `PaymentCasesRouteIT.partlyRefunded`, `PaymentSchemaIT.checksAndOwner` e `PaymentCaseRefundMigrationIT` (nova). Em `PaymentOnlineBase` entraram a sobrecarga de `says` com o devolvido e `payAtCounter`, que era privado de `PaymentCasesIT`.
  - A tabela de 4.1 virou teste parametrizado (15 linhas; as outras têm teste próprio). Em toda linha se confere: situação e recibos de cada cobrança, situação e devolvido de cada caso, **devolvido nos casos mais estornado nas cobranças igual ao que o provedor devolveu**, nenhum alerta de divergência, e o mesmo aviso outra vez dá `DUPLICATE` sem mudar caso, cobrança, pagamento, recibo, estorno, auditoria nem notificação (CA8).
  - Falhou antes, pelo motivo certo. Linhas 1 a 4, 6 e 8a a 8e: a cobrança quitada ganhava recibo menor ou virava Estornada (ex.: linha 1, `A:4000` onde nada devia mudar). Linha 7: a de R$ 40,00 virava Estornada. Linha 9: recibo `A:4000`. Linha 11: os dois casos ficavam abertos. Linha 16: recibo `A:4000`. Linha 18 (a de valor zero vence antes): o aviso quebrava em `payment_refund_amount_cents_check`.
  - Linhas 5, 10, 12, 13 e 17: já valiam (não regressão); antes só faltava a coluna.
  - Contestação, vista falhar com a coluna já criada e o resto corrigido: na linha 14 o caso ficava em `OPEN 0/8000` (esperado `3000/8000`); a cobrança zero com contestação perdida quebrava no mesmo `check`; as duas transições da D10 davam `IGNORED` (esperado `APPLIED`).
  - Além da tabela: caso de uma gravação que falhou, fechado à mão antes de a nova tentativa dar a baixa, não absorve a devolução; devolução vista durante a contestação e na volta dela; auditoria de cada parte, sem o id do provedor.
  - CA13: roda com dono sem superusuário e sem `BYPASSRLS`, e confere antes que esse dono vê zero casos.
- T3 — arquivos: `V136__payment_case_refunded.sql`; `payment/PaymentConfirmations` (`giveBack`, `consumeCases`, transições), `payment/Refunds` (líquido zero), `payment/PaymentCases` (valor que falta).
  - Prova: `IT=ProviderRefundIT,PaymentCasesIT,PaymentCasesRouteIT,PaymentSchemaIT,PaymentCaseRefundMigrationIT,PaymentDisputeIT,PaymentConfirmationsIT,ChargeRefundIT,PaymentReconciliationIT,PaymentWebhookIT,CheckoutBoletoIT,MigrationIT` → 98/98. `bash infra/scripts/numeracao.sh` → sem repetição.
  - Nenhum teste de antes mudou de asserção.
- T4 — `frontend/src/i18n/pt-BR.json`: texto de `payment_case_refunded`. Prova, em `frontend/`: `npm run lint` e `npm run typecheck` sem erro; `npx vitest run src/test/auditoriaAcoes.test.ts src/i18n` → 13/13.

### Etapa 2 — travas

- T5 — `payment/PaymentLockOrderIT` (nova, 9 testes). Oito fazem o mesmo ensaio, um por fluxo: outra sessão segura a primeira linha da ordem, espera o fluxo aparecer na fila de travas do banco, pede a linha seguinte e desfaz. Nada depende de sorte nem de espera fixa.
  - Além da lista do plano: a devolução avisada pelo provedor (travava por vencimento, não por id).
  - O nono é a corrida balcão × confirmação online por HTTP, 10 rodadas, com a fila forçada por outra sessão e alternando quem chega primeiro: 201 ou 409, uma só baixa e um só recibo; o dinheiro que sobra vira caso.
  - Falhou antes, pelo motivo certo: nos 9, `deadlock detected` no PostgreSQL, com o fluxo ou a corrida respondendo 500.
- T6 — arquivos: `billing/ChargeLocks` (novo); chamada em `Payments.settle`, `PaymentConfirmations.within`, `PaymentProofs.payableAll`, `ChargeActions.renegotiate` e `Enrollments.endLocked`; em `PaymentAttempts.prepare`, as tentativas vivas são travadas por id antes das cobranças.
  - Prova: `IT=PaymentLockOrderIT,PaymentConfirmationRaceIT,PaymentIT,PaymentProofsIT,PaymentProofControllerIT,PortalMultiProofIT,PaymentAttemptsIT,PaymentAccountSwitchIT,PortalPaymentsIT,CheckoutFlowIT,ProviderRefundIT,PaymentDisputeIT,ChargeRenegotiationIT,EnrollmentEndChargesIT,EnrollmentEndIT,PortalRequest*IT,ReactivationIT,ManualReactivationIT` → 146/146, sem nenhum `deadlock detected` no log.
  - Conferido com a #1174: o reajuste trava as cobranças em aberto por id e repete só linhas já travadas; compatível com a ordem.
  - Fica como estava, em tese e fora do plano: reajuste com as duas opções (trava as abertas e depois as pagas), reativação à mão × cancelamento em lote, geração mensal × encerramento.

### Etapa 3 — data do pagamento

- T7: RN-PAG-10 na especificação e `PaymentStarted.paidAt` no contrato (só descrição).
- T8 — arquivos: `integration/PaymentCharge` (`paidAt`), `SimulatedPaymentGateway` (grava na aprovação e mantém depois), comentário vencido de `PaymentGateway.refund`. Teste: `SimulatedPaymentGatewayTest.approvalKeepsWhenItWasPaid`.
- T9 — `payment/PaymentDateIT` (nova, 4 testes) e `PaymentConfirmations.settle`.
  - Falhou antes, com o campo já na porta e a regra ainda por fazer: CA16 `PAID_LATE` no lugar de `PAID`; CA17 zero no Recebido de novembro; CA18 e CA19 com a hora do processamento (08/12) no lugar da data do provedor.
  - CA19 usa um aluno que faz 18 anos no dia do processamento e um vencimento da véspera: o pagador do recibo e a volta da mensalidade mostram que seguem o momento da baixa.

### Conferência final

- Testes rápidos do back-end inteiro, com todos os ITs de `payment` e `billing` e os vizinhos de matrícula, reativação, pedidos do portal e reajuste: 269 e 445 testes, sem falha e sem `deadlock detected`. Inclui a lista da T8 e os testes de contrato. Fatura da assinatura e cadastro (`InvoiceCheckoutIT`, `SignupCheckoutIT`, `SignupFirstInvoiceIT`, `SubscriptionGuardIT`, `SubscriptionIsolationIT` e outros): 48/48.
- Cobertura de linhas, somando as duas rodadas: `payment` 1341/1341, `billing` 925/925.
- Arquivos contáveis: 23 (12 de código, 1 migração, 9 de teste, 1 de tradução).

### Para a entrega

- **Ordem de publicação:** a V136 não pode chegar a um banco antes da V135 (#1175). O Flyway roda sem `outOfOrder` e o back-end não sobe se a V135 aparecer depois. As duas entram juntas ou a #1175 entra antes; senão, renumerar.
- Na descrição do PR, por mudarem o que se vê: D1, D2, D4, D5 e D10.
- A auditoria ganhou o campo `refundedCents`; rótulo sugerido: "Valor Devolvido".
- Fica de fora, sem correção: pagamento cuja aprovação nunca vimos, com contestação vista primeiro e ganha depois, não gera baixa nem caso; devolução parcial de pagamento com valor diferente do da tentativa, ou aprovado depois de recusado ou vencido, não abate o caso (a total fecha); contestação perdida que nunca vimos abrir não avisa no sino.

## Verificação

### Rodada 1 — OK

- Leitura do diff de produção inteiro: a devolução nunca abate mais do que o provedor devolveu, a ordem das travas é a mesma em todos os caminhos e a data fica entre a criação do link e agora.
- Com a branch do épico trazida (#1175 e #1177): 285 testes rápidos e 129 de integração (`ProviderRefundIT`, `PaymentLockOrderIT`, `PaymentDateIT`, `PaymentConfirmationsIT`, migrações, fatura e cadastro), 0 falhas. `numeracao.sh` sem repetição.
- A D10 foi conferida e aceita: é o 4º critério da issue. A suíte completa roda no PR do épico para a `dev`.
- A V135 (#1175) já está na branch do épico, então as migrações chegam em ordem.
