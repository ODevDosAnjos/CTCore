package br.com.ctcore.student;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.billing.BillingFixtures;
import br.com.ctcore.identity.AccountPrincipal;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.Import;

/** RN-INA-05 e RN-PLA-10 (#1276): cada modalidade volta sozinha e a volta cobra só os dias que faltam. */
@Import(PortalClock.class)
class ReturnByModalityIT extends ReturnBase {
    private void pay(AccountPrincipal who, UUID charge) throws Exception {
        assertThat(send(who, "POST", "/charges/" + charge + "/payments", "{\"method\":\"CASH\"}")).isEqualTo(201);
    }

    private void cancel(AccountPrincipal who, UUID charge) throws Exception {
        assertThat(send(who, "POST", "/charges/" + charge + "/cancel", "{\"reason\":\"AGREEMENT\"}")).isEqualTo(200);
    }

    @Test
    @DisplayName("Devendo duas modalidades, pagar uma volta só nela, com os dias dela; a outra volta quando for paga")
    void eachModalityOnItsOwn() throws Exception {
        Tenant t = connected();
        Debtor d = debtor(t, "duas@volta.example");
        UUID muay = enrolled(t, d.student(), 1, "BLOCKED_OVERDUE");
        UUID jiuDebt = monthly(d, d.row(), "2026-11-12", "2026-12-12"), muayDebt = monthly(d, muay, "2026-11-12", "2026-12-12");
        AccountPrincipal coordinator = coordinator(t);
        br.com.ctcore.notification.PortalNoticeFixtures.studentAccount(adminJdbc(), d.student());

        pay(coordinator, jiuDebt);

        assertThat(situation(d.row())).isEqualTo("ACTIVE");
        assertThat(situation(muay)).isEqualTo("BLOCKED_OVERDUE");
        assertThat(born(d.student())).singleElement().satisfies(c -> {
            assertThat(c).containsEntry("row", d.row()).containsEntry("cents", DAYS_CENTS).containsEntry("days", 27).containsEntry("months", 0)
                    .containsEntry("start", TODAY.toString()).containsEntry("until", NEXT.toString()).containsEntry("due", TODAY.toString()).containsEntry("status", "OPEN");
        });
        assertThat(nextDue(d.row())).isEqualTo(NEXT.toString());
        assertThat(adminJdbc().queryForObject("select after_data ->> 'chargeId' from audit_log where action = 'student.modality_reactivated'", String.class))
                .isEqualTo(born(d.student()).get(0).get("id").toString());
        assertThat(mails("MODALITY_REACTIVATED", "duas@volta.example")).isZero(); // issue 1289: só no portal
        // Issue 1289: sem e-mail de reativação, a frase do que foi cobrado fica no aviso do portal.
        assertThat(br.com.ctcore.notification.PortalNoticeFixtures.rows(adminJdbc(), "MODALITY_REACTIVATED")).singleElement()
                .satisfies(n -> assertThat((String) n.get("body")).contains("foi reativada. Os 27 dias até", "com vencimento em"));

        pay(coordinator, muayDebt);
        assertThat(situation(muay)).isEqualTo("ACTIVE");
        assertThat(born(d.student())).hasSize(2);
    }

    @Test
    @DisplayName("Duas vencidas na mesma modalidade: só a segunda traz de volta, uma vez")
    void twoDebtsOfTheSameModality() throws Exception {
        Debtor d = debtor(connected(), "mesma@volta.example");
        UUID october = monthly(d, d.row(), "2026-10-12", "2026-11-12"), november = monthly(d, d.row(), "2026-11-12", "2026-12-12");
        AccountPrincipal coordinator = coordinator(d.t());

        pay(coordinator, october);
        assertThat(situation(d.row())).isEqualTo("BLOCKED_OVERDUE");
        assertThat(born(d.student())).isEmpty();

        pay(coordinator, november);
        assertThat(situation(d.row())).isEqualTo("ACTIVE");
        assertThat(born(d.student())).hasSize(1);
    }

    @Test
    @DisplayName("Mês seguinte já pago adiantado: volta sem cobrar nada")
    void alreadyPaidAhead() throws Exception {
        Debtor d = debtor(connected(), "adiantada@volta.example");
        UUID debt = monthly(d, d.row(), "2026-11-12", "2026-12-12"), ahead = monthly(d, d.row(), "2026-12-12", "2027-01-12");
        adminJdbc().update("update charge set status = 'PAID' where id = ?", ahead);
        BillingFixtures.nextDue(adminJdbc(), d.row(), NEXT);

        pay(coordinator(d.t()), debt);

        assertThat(situation(d.row())).isEqualTo("ACTIVE");
        assertThat(born(d.student())).isEmpty();
        assertThat(nextDue(d.row())).isEqualTo(NEXT.toString());
    }

    @Test
    @DisplayName("Cancelada não cobre dia nenhum: a volta cobra os dias (D5)")
    void canceledDoesNotCover() throws Exception {
        Debtor d = debtor(connected(), "cancelada@volta.example");
        UUID debt = monthly(d, d.row(), "2026-11-12", "2026-12-12"), december = monthly(d, d.row(), "2026-12-12", "2027-01-12");
        BillingFixtures.nextDue(adminJdbc(), d.row(), NEXT);
        AccountPrincipal coordinator = coordinator(d.t());
        cancel(coordinator, december);
        assertThat(situation(d.row())).isEqualTo("BLOCKED_OVERDUE"); // cancelar não reativa

        pay(coordinator, debt);

        assertThat(born(d.student())).singleElement().satisfies(c -> assertThat(c).containsEntry("cents", DAYS_CENTS));
        assertThat(nextDue(d.row())).isEqualTo(NEXT.toString());
    }

    @Test
    @DisplayName("Cancelar uma e pagar a outra traz no pagamento; pagar e depois cancelar a outra não traz sozinho")
    void cancelAndPay() throws Exception {
        Debtor first = debtor(connected(), "cancela-antes@volta.example");
        UUID a = monthly(first, first.row(), "2026-10-12", "2026-11-12"), b = monthly(first, first.row(), "2026-11-12", "2026-12-12");
        cancel(coordinator(first.t()), a);
        pay(coordinator(first.t()), b);
        assertThat(situation(first.row())).isEqualTo("ACTIVE");

        Debtor second = debtor(connected(), "cancela-depois@volta.example");
        UUID c = monthly(second, second.row(), "2026-10-12", "2026-11-12"), e = monthly(second, second.row(), "2026-11-12", "2026-12-12");
        pay(coordinator(second.t()), c);
        cancel(coordinator(second.t()), e);
        assertThat(situation(second.row())).isEqualTo("BLOCKED_OVERDUE");
        assertThat(born(second.student())).isEmpty();
    }

    @Test
    @DisplayName("Comprovante em conferência não traz de volta até ser confirmado; recusado, nada muda")
    void proofUnderReview() throws Exception {
        Debtor d = debtor(connected(), "conferencia@volta.example");
        UUID debt = monthly(d, d.row(), "2026-11-12", "2026-12-12");
        adminJdbc().update("update charge set status = 'IN_REVIEW' where id = ?", debt);
        UUID proof = UUID.randomUUID();
        adminJdbc().update("insert into payment_proof (id, organization_id, charge_id, student_id, unit_id, file_key, content_type, sent_by_account_id, sent_at) "
                + "values (?, ?, ?, ?, ?, 'k', 'image/png', ?, ?::timestamptz)", proof, d.t().orgId(), debt, d.student(), d.t().unitId(), account("envio-volta@portal.example"), NOW);
        assertThat(situation(d.row())).isEqualTo("BLOCKED_OVERDUE");

        assertThat(send(coordinator(d.t()), "POST", "/payment-proofs/" + proof + "/confirm", "{}")).isEqualTo(200);

        assertThat(situation(d.row())).isEqualTo("ACTIVE");
        assertThat(born(d.student())).hasSize(1);
    }

    @Test
    @DisplayName("A cobrança da volta ainda aberta cobre os dias: bloqueada e voltando de novo, nada novo")
    void openReturnChargeCovers() throws Exception {
        Debtor d = debtor(connected(), "de-novo@volta.example");
        AccountPrincipal coordinator = coordinator(d.t());
        pay(coordinator, monthly(d, d.row(), "2026-11-12", "2026-12-12"));
        assertThat(born(d.student())).hasSize(1);

        status(d.row(), "BLOCKED_OVERDUE");
        assertThat(send(coordinator, "POST", "/students/" + d.student() + "/reactivation",
                "{\"modalityRowIds\":[\"" + d.row() + "\"],\"reason\":\"AGREEMENT\",\"totalCents\":0}")).isEqualTo(200);

        assertThat(born(d.student())).hasSize(1);
    }

    @Test
    @DisplayName("Reativar à mão devendo: nasce a cobrança dos dias, a antiga segue devida; o total visto tem de ser o de agora (409)")
    void manualWithDebt() throws Exception {
        Debtor d = debtor(connected(), "mao@volta.example");
        UUID debt = monthly(d, d.row(), "2026-11-12", "2026-12-12");
        AccountPrincipal coordinator = coordinator(d.t());
        String path = "/students/" + d.student() + "/reactivation";
        String body = "{\"modalityRowIds\":[\"" + d.row() + "\"],\"reason\":\"AGREEMENT\"";

        assertThat(send(coordinator, "POST", path, body + "}")).isEqualTo(400);
        assertThat(send(coordinator, "POST", path, body + ",\"totalCents\":0}")).isEqualTo(409);
        assertThat(situation(d.row())).isEqualTo("BLOCKED_OVERDUE");
        assertThat(born(d.student())).isEmpty();

        assertThat(send(coordinator, "POST", path, body + ",\"totalCents\":" + DAYS_CENTS + "}")).isEqualTo(200);

        assertThat(situation(d.row())).isEqualTo("ACTIVE");
        assertThat(born(d.student())).hasSize(1);
        assertThat(adminJdbc().queryForObject("select status || ' ' || block_from::text from charge where id = ?", String.class, debt)).isEqualTo("OPEN " + TODAY);
        assertThat(send(coordinator, "POST", path, body + ",\"totalCents\":0}")).isEqualTo(409); // já voltou
        assertThat(born(d.student())).hasSize(1);
    }
}
