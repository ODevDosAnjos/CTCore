package br.com.ctcore.billing;

import java.time.LocalDate;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;
import org.springframework.jdbc.core.JdbcTemplate;

/** Cobranças direto no banco para os testes de pagamento e de recibo; sem passar pela API. */
public final class BillingFixtures {
    /** Vencimento padrão: fora da janela do agendador real (10 dias a partir de hoje) em qualquer data de execução. */
    public static final String FAR_DUE = "2100-01-10";

    /** Números de recibo das devoluções de teste, longe dos que os outros testes usam. */
    private static final AtomicInteger RECEIPT = new AtomicInteger(900_000);

    private BillingFixtures() {}

    public static UUID student(JdbcTemplate db, UUID org, UUID unit, String name) {
        UUID id = UUID.randomUUID();
        db.update("insert into student (id, organization_id, registered_unit_id, name, name_key, birth_date, postal_code, street, number, district, city, state) "
                + "values (?, ?, ?, ?, ?, date '1990-01-01', '01001000', 'Rua', '1', 'Centro', 'Cidade', 'SP')", id, org, unit, name, name.toLowerCase());
        return id;
    }


    public static UUID student(JdbcTemplate db, UUID org, UUID unit, String name, String birth) {
        UUID id = UUID.randomUUID();
        db.update("insert into student (id, organization_id, registered_unit_id, name, name_key, birth_date, postal_code, street, number, district, city, state) "
                + "values (?, ?, ?, ?, ?, ?::date, '01001000', 'Rua', '1', 'Centro', 'Cidade', 'SP')", id, org, unit, name, name.toLowerCase() + id, birth);
        return id;
    }

    /** Modalidade ativa do aluno na unidade, com o valor do plano dado; o dia de vencimento é o da unidade (RN-COB-01), gravado aqui. */
    public static UUID modality(JdbcTemplate db, UUID org, UUID unit, UUID student, int dueDay, long planCents) {
        var e = br.com.ctcore.student.EnrollmentFixtures.enroll(db, org, student, unit, "ACTIVE", 0, null);
        db.update("update unit_settings set due_day = ? where unit_id = ?", dueDay, unit);
        db.update("update plan set value_cents = ? where id = ?", planCents, e.plan());
        return e.row();
    }

    /** Plano novo da mesma modalidade da linha, para a troca agendada. */
    public static UUID otherPlan(JdbcTemplate db, UUID org, UUID unit, UUID row, long planCents) {
        UUID id = UUID.randomUUID();
        db.update("insert into plan (id, organization_id, unit_id, modality_id, age_range_id, name, name_key, value_cents, status) "
                + "select ?, organization_id, unit_id, modality_id, ?, 'Novo ' || ?, 'novo ' || ?, ?, 'ACTIVE' from enrollment_modality where id = ?",
                id, br.com.ctcore.student.EnrollmentFixtures.planAgeRange(db, org, id), id, id, planCents, row);
        return id;
    }

    public static UUID benefit(JdbcTemplate db, UUID org, UUID unit, UUID student, UUID row, String type, long value, String validUntil, String status) {
        UUID id = UUID.randomUUID(), account = UUID.randomUUID();
        db.update("insert into account (id, email, name, status) values (?, ?, 'Concedente', 'ACTIVE')", account, "gen-" + account + "@example.com");
        db.update("insert into benefit (id, organization_id, enrollment_modality_id, student_id, unit_id, type, value, reason, granted_by_account_id, valid_until, status, ended_at) "
                + "values (?, ?, ?, ?, ?, ?, ?, 'Motivo', ?, ?::date, ?, case when ? = 'ENDED' then now() end)", id, org, row, student, unit, type, value, account, validUntil, status, status);
        return id;
    }

    public static UUID guardian(JdbcTemplate db, UUID org, UUID student, boolean financial) {
        UUID account = UUID.randomUUID(), guardian = UUID.randomUUID();
        db.update("insert into account (id, email, status) values (?, ?, 'INVITED')", account, "gen-" + account + "@example.com");
        db.update("insert into guardian (id, organization_id, account_id, name, cpf, phone) values (?, ?, ?, 'Responsável', ?, '11987654321')", guardian, org, account,
                String.valueOf(10000000000L + Math.abs(guardian.hashCode()) % 1000000000L));
        db.update("insert into student_guardian (organization_id, student_id, guardian_id, financial) values (?, ?, ?, ?)", org, student, guardian, financial);
        return guardian;
    }

    /** Cobrança avulsa (descrição própria) ou mensalidade, conforme {@code modalityRow}. */
    public static UUID charge(JdbcTemplate db, UUID org, UUID unit, UUID student, UUID modalityRow, LocalDate reference, String description, long amount, String status) {
        UUID id = UUID.randomUUID();
        db.update("insert into charge (id, organization_id, unit_id, student_id, type, enrollment_modality_id, reference_month, description, due_on, plan_cents, amount_cents, status) "
                + "values (?, ?, ?, ?, ?, ?, ?, ?, date '" + FAR_DUE + "', ?, ?, ?)", id, org, unit, student, modalityRow == null ? "ONE_OFF" : "MONTHLY", modalityRow,
                reference, description, amount, amount, status);
        return id;
    }

    public static UUID oneOff(JdbcTemplate db, UUID org, UUID unit, UUID student, long amount, String status) {
        return charge(db, org, unit, student, null, null, "Kimono", amount, status);
    }

    /** Vira mensalidade presa a uma modalidade do aluno na unidade (a que ele já tem, ou uma nova): só assim a cobrança conta para o bloqueio (#1186). */
    public static void monthly(JdbcTemplate db, UUID charge) {
        var c = db.queryForMap("select organization_id, unit_id, student_id from charge where id = ?", charge);
        UUID org = (UUID) c.get("organization_id"), unit = (UUID) c.get("unit_id"), student = (UUID) c.get("student_id");
        UUID row = db.queryForList("select id from enrollment_modality where student_id = ? and unit_id = ? order by id", UUID.class, student, unit).stream().findFirst()
                .orElseGet(() -> br.com.ctcore.student.EnrollmentFixtures.enroll(db, org, student, unit, "ACTIVE", 0, null).row());
        db.update("update charge set type = 'MONTHLY', enrollment_modality_id = ? where id = ?", row, charge);
    }

    /** Devolução pela gestão de {@code amount} do pagamento, no instante {@code at}; ver a versão com a origem. */
    public static void refund(JdbcTemplate db, UUID payment, long amount, String kind, String at) {
        refund(db, payment, amount, kind, "MANAGEMENT", at);
    }

    /**
     * Devolução como {@code Refunds} grava: cancela o recibo vigente (cria o recibo se o pagamento não tem), a parcial emite o próximo sufixo no líquido e a
     * total estorna o pagamento e a cobrança (na contestação perdida a cobrança volta a ficar em aberto). Na total, {@code amount} é o líquido que restava.
     */
    public static void refund(JdbcTemplate db, UUID payment, long amount, String kind, String origin, String at) {
        var p = db.queryForMap("select organization_id, unit_id, charge_id, amount_cents from payment where id = ?", payment);
        Object org = p.get("organization_id"), unit = p.get("unit_id"), charge = p.get("charge_id");
        var current = db.queryForList("select receipt_id, number, suffix from payment_latest_receipt where payment_id = ?", payment);
        UUID canceled = current.isEmpty() ? UUID.randomUUID() : (UUID) current.get(0).get("receipt_id");
        int number = current.isEmpty() ? RECEIPT.incrementAndGet() : ((Number) current.get(0).get("number")).intValue();
        String suffix = current.isEmpty() ? "" : (String) current.get(0).get("suffix");
        if (current.isEmpty()) receipt(db, canceled, org, payment, unit, number, suffix);
        UUID created = null;
        if ("PARTIAL".equals(kind)) {
            created = UUID.randomUUID();
            receipt(db, created, org, payment, unit, number, suffix.isEmpty() ? "A" : String.valueOf((char) (suffix.charAt(0) + 1)));
        }
        db.update("insert into payment_refund (id, organization_id, payment_id, charge_id, unit_id, amount_cents, kind, origin, reason_code, refunded_at, "
                + "canceled_receipt_id, new_receipt_id) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?::timestamptz, ?, ?)", UUID.randomUUID(), org, payment, charge, unit, amount,
                kind, origin, "MANAGEMENT".equals(origin) ? "STUDENT_REQUEST" : null, at, canceled, created);
        if ("TOTAL".equals(kind)) {
            db.update("update payment set status = 'REFUNDED' where id = ?", payment);
            db.update("update charge set status = ? where id = ?", "CHARGEBACK".equals(origin) ? "OPEN" : "REFUNDED", charge);
        }
    }

    private static void receipt(JdbcTemplate db, UUID id, Object org, UUID payment, Object unit, int number, String suffix) {
        db.update("insert into receipt (id, organization_id, payment_id, unit_id, number, code, suffix) values (?, ?, ?, ?, ?, ?, ?)", id, org, payment, unit, number,
                UUID.randomUUID().toString().replace("-", "").substring(0, 16).toUpperCase(), suffix);
    }

    /** Apaga o que os testes criaram (as tabelas não têm DELETE para o papel de execução; aqui é o administrador). */
    public static void clean(JdbcTemplate db) {
        br.com.ctcore.db.PostgresIT.truncateCascade(db, "charge_reminder", "sms_log", "payment_refund", "receipt", "payment_proof", "payment", "receipt_counter", "charge");
    }
}
