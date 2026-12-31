package br.com.ctcore.student;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.billing.BillingFixtures;
import br.com.ctcore.billing.ChargeNoticeJob;
import br.com.ctcore.billing.MonthlyGeneration;
import br.com.ctcore.billing.ReminderJob;
import br.com.ctcore.deactivation.PauseReturnJob;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.identity.ScopedAudit;
import br.com.ctcore.isolation.OrganizationContext;
import com.fasterxml.jackson.databind.JsonNode;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Import;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/**
 * RN-INA-13 (issue 1277): pausar, mudar a data e voltar, com as cobranças. O relógio é 16/12/2026; o aluno vence no dia 12 e paga R$ 160,00, como em
 * {@link ReturnBase}.
 */
@Import(PortalClock.class)
class PauseIT extends ReturnBase {
    private static final LocalDate RETURNS = LocalDate.of(2027, 2, 20);

    @Autowired PauseReturnJob job;
    @Autowired MonthlyGeneration generation;
    @Autowired ChargeNoticeJob chargeNotices;
    @Autowired ReminderJob reminders;

    @AfterEach
    void cleanPauses() {
        br.com.ctcore.db.PostgresIT.truncateCascade(adminJdbc(), "enrollment_pause", "organization_function");
    }

    private Tenant withPause() {
        Tenant t = connected();
        function(t, true);
        return t;
    }

    private void function(Tenant t, boolean enabled) {
        adminJdbc().update("insert into organization_function (organization_id, function_key, enabled, updated_at) values (?, 'pause', ?, now()) "
                + "on conflict (organization_id, function_key) do update set enabled = excluded.enabled", t.orgId(), enabled);
    }

    /** Aluno com uma modalidade ativa e a mensalidade de 12/01 já criada e em aberto. */
    private record Member(UUID student, UUID row, UUID january) {}

    private Member member(Tenant t, String email) {
        UUID s = adult(t, email);
        UUID row = enrolled(t, s, 0, "ACTIVE");
        UUID january = monthly(new Debtor(t, s, row), row, "2027-01-12", "2027-02-12");
        BillingFixtures.nextDue(adminJdbc(), row, "2027-02-12");
        return new Member(s, row, january);
    }

    private static String ids(UUID... ids) {
        return Stream.of(ids).map(id -> "\"" + id + "\"").collect(Collectors.joining(",", "[", "]"));
    }

    private static String decisions(String action, UUID... charges) {
        return Stream.of(charges).map(c -> "{\"chargeId\":\"" + c + "\",\"action\":\"" + action + "\"}").collect(Collectors.joining(",", "[", "]"));
    }

    private static String input(LocalDate returns, String extra, UUID... students) {
        return "{\"studentIds\":" + ids(students) + ",\"reason\":\"INJURY\",\"returnsOn\":\"" + returns + "\",\"mode\":\"NO_CHARGE\"" + extra + "}";
    }

    private static String reducedInput(LocalDate returns, long cents, String charges, UUID student) {
        return "{\"studentIds\":" + ids(student) + ",\"reason\":\"PREGNANCY\",\"returnsOn\":\"" + returns + "\",\"mode\":\"REDUCED\",\"amountCents\":" + cents
                + ",\"charges\":" + charges + "}";
    }

    private JsonNode call(AccountPrincipal who, int status, String method, String path, String json) throws Exception {
        var builder = switch (method) {
            case "PUT" -> MockMvcRequestBuilders.put("/api/v1" + path);
            case "GET" -> MockMvcRequestBuilders.get("/api/v1" + path);
            default -> MockMvcRequestBuilders.post("/api/v1" + path);
        };
        if (json != null) builder.contentType("application/json").content(json);
        var response = call(builder, who).getResponse();
        assertThat(response.getStatus()).as("%s %s %s", method, path, response.getContentAsString()).isEqualTo(status);
        return response.getContentAsString().isEmpty() ? null : body(response);
    }

    private JsonNode preview(AccountPrincipal who, int status, LocalDate returns, UUID... students) throws Exception {
        return call(who, status, "POST", "/students/pause/preview", "{\"studentIds\":" + ids(students) + ",\"returnsOn\":\"" + returns + "\",\"mode\":\"NO_CHARGE\"}");
    }

    private JsonNode pause(AccountPrincipal who, int status, String json) throws Exception {
        return call(who, status, "POST", "/students/pause", json);
    }

    private String chargeField(UUID charge, String column) {
        return adminJdbc().queryForObject("select " + column + "::text from charge where id = ?", String.class, charge);
    }

    private String pauseField(UUID row, String column) {
        return adminJdbc().queryForObject("select " + column + "::text from enrollment_pause where enrollment_modality_id = ? order by created_at desc limit 1",
                String.class, row);
    }

    /** A data de volta chegou, sem esperar: a pausa passa a ter começado há um mês e a voltar hoje. */
    private void arrive(UUID row) {
        adminJdbc().update("update enrollment_pause set starts_on = ?, returns_on = ? where enrollment_modality_id = ? and ended_on is null",
                TODAY.minusDays(30), TODAY, row);
    }

    private String mailText(String template, String to) {
        return adminJdbc().queryForObject("select body_text from email_message where template = ? and to_email = ?", String.class, template, to);
    }

    private void remindersHour(Tenant t, int hour) {
        adminJdbc().update("update unit_settings set reminders_hour = ? where unit_id = ?", hour, t.unitId());
    }

    private int portalNotices(String type) {
        return adminJdbc().queryForObject("select count(*) from portal_notice where type = ?", Integer.class, type);
    }

    @Test
    @DisplayName("sem cobrança: a prévia lista quem vence na pausa; cancelar tira a cobrança, volta as datas e registra sem o motivo")
    void pausesAndCancels() throws Exception {
        Tenant t = withPause();
        Member m = member(t, "pausa@aluno.example");
        UUID account = br.com.ctcore.notification.PortalNoticeFixtures.studentAccount(adminJdbc(), m.student());
        AccountPrincipal coordinator = coordinator(t);

        JsonNode seen = preview(coordinator, 200, RETURNS, m.student());
        JsonNode student = seen.get("students").get(0);
        assertThat(student.get("blocker").isNull()).isTrue();
        assertThat(student.get("modalities")).singleElement().satisfies(x -> assertThat(x.get("monthlyCents").asLong()).isEqualTo(16000));
        assertThat(student.get("charges")).singleElement().satisfies(c -> assertThat(c.get("dueOn").asText()).isEqualTo("2027-01-12"));
        assertThat(student.get("returns")).hasSize(1);
        assertThat(seen.get("canCancel").asBoolean()).isTrue();

        JsonNode done = pause(coordinator, 200, input(RETURNS, ",\"charges\":" + decisions("CANCEL", m.january()), m.student()));

        assertThat(done.get("changed").asInt()).isEqualTo(1);
        assertThat(done.get("unchanged").asInt()).isZero();
        assertThat(situation(m.row())).isEqualTo("PAUSED");
        assertThat(chargeField(m.january(), "status")).isEqualTo("CANCELED");
        assertThat(chargeField(m.january(), "origin")).isEqualTo("REPLACED");
        assertThat(nextDue(m.row())).isEqualTo("2027-01-12");
        assertThat(pauseField(m.row(), "returns_on")).isEqualTo(RETURNS.toString());
        assertThat(pauseField(m.row(), "starts_on")).isEqualTo(TODAY.toString());
        assertThat(auditsOf("student.modality_paused", m.student().toString())).isEqualTo(1);
        assertThat(adminJdbc().queryForObject("select count(*) from audit_log where entity_id = ? and (reason is not null or after_data::text like '%INJURY%')",
                Integer.class, m.student().toString())).isZero();
        assertThat(br.com.ctcore.notification.PortalNoticeFixtures.rows(adminJdbc(), "MODALITY_PAUSED")).singleElement()
                .satisfies(n -> assertThat(n.get("account_id")).isEqualTo(account));
        // Repetir não duplica: o lote conta como sem mudança, e a linha pedida já não é ativa.
        assertThat(pause(coordinator, 200, input(RETURNS, "", m.student())).get("unchanged").asInt()).isEqualTo(1);
        pause(coordinator, 409, input(RETURNS, ",\"modalityRowIds\":" + ids(m.row()), m.student()));
        assertThat(preview(coordinator, 200, RETURNS, m.student()).at("/students/0/blocker").asText()).isEqualTo("NOT_ACTIVE");

        // O aviso da volta vai aos Auxiliares da unidade.
        manager(t, Role.ADMINISTRATOR, t.unitId());
        // O dia da volta ainda não chegou.
        assertThat(job.runOnce()).isZero();
        arrive(m.row());
        assertThat(job.runOnce()).isEqualTo(1);
        assertThat(job.runOnce()).isZero();

        assertThat(situation(m.row())).isEqualTo("ACTIVE");
        assertThat(pauseField(m.row(), "ended_how")).isEqualTo("DATE");
        assertThat(pauseField(m.row(), "ended_on")).isEqualTo(TODAY.toString());
        assertThat(auditsOf("student.modality_pause_ended", m.student().toString())).isEqualTo(1);
        assertThat(auditsOf("student.modality_reactivated", m.student().toString())).isZero();
        assertThat(portalNotices("PAUSE_ENDED")).isEqualTo(1);
        assertThat(adminJdbc().queryForObject("select count(*) from notification where type = 'PAUSE_ENDED'", Integer.class)).isPositive();
        assertThat(mails("MODALITY_PAUSED", "pausa@aluno.example")).isEqualTo(1);
        assertThat(mailText("MODALITY_PAUSED", "pausa@aluno.example")).contains("A volta é em 20/02/2027").doesNotContain("Durante a pausa");
        assertThat(mails("MODALITY_REACTIVATED", "pausa@aluno.example")).isZero();
        assertThat(mails("PAUSE_EVE", "pausa@aluno.example")).isZero();
        // A volta hoje é antes do que já estaria cobrado (12/01): nada a cobrar de dias.
        assertThat(born(m.student())).isEmpty();
    }

    @Test
    @DisplayName("manter: a cobrança segue em aberto; na volta por Reativar nada é cobrado de novo e a pausa fecha como antecipada")
    void keepsAndReturnsEarly() throws Exception {
        Tenant t = withPause();
        Member m = member(t, "mantem@aluno.example");
        AccountPrincipal coordinator = coordinator(t);
        pause(coordinator, 200, input(RETURNS, ",\"charges\":" + decisions("KEEP", m.january()), m.student()));
        assertThat(chargeField(m.january(), "status")).isEqualTo("OPEN");
        assertThat(nextDue(m.row())).isEqualTo("2027-02-12");
        // D1: desligar a função não prende o aluno pausado.
        function(t, false);

        JsonNode seen = call(coordinator, 200, "GET", "/students/" + m.student() + "/reactivation", null);
        assertThat(seen.get("totalCents").asLong()).isZero();
        call(coordinator, 200, "POST", "/students/" + m.student() + "/reactivation",
                "{\"modalityRowIds\":" + ids(m.row()) + ",\"reason\":\"AGREEMENT\",\"totalCents\":0}");

        assertThat(situation(m.row())).isEqualTo("ACTIVE");
        assertThat(pauseField(m.row(), "ended_how")).isEqualTo("EARLY");
        assertThat(born(m.student())).isEmpty();
    }

    @Test
    @DisplayName("depois de meses parado, a volta cobra só os dias até o próximo vencimento; com dívida antiga o bloqueio espera 6 dias (D5)")
    void returnsChargingDays() throws Exception {
        Tenant t = withPause();
        UUID s = adult(t, "dias@aluno.example");
        UUID row = enrolled(t, s, 0, "ACTIVE");
        UUID old = charge(t, s, row, DUE_TO_BLOCK);
        pause(coordinator(t), 200, input(RETURNS, "", s));

        arrive(row);
        assertThat(job.runOnce()).isEqualTo(1);

        assertThat(born(s)).singleElement().satisfies(c -> {
            assertThat(c.get("cents")).isEqualTo(DAYS_CENTS);
            assertThat(c.get("until")).isEqualTo(NEXT.toString());
        });
        assertThat(chargeField(old, "block_not_before")).isEqualTo(TODAY.plusDays(6).toString());
        assertThat(block(NOW)).isZero();

        // A cobrança da volta sozinha nasce à 0h: o aviso dela espera a hora dos lembretes (o relógio marca 12h).
        UUID days = (UUID) born(s).get(0).get("id");
        remindersHour(t, 13);
        chargeNotices.runOnce();
        assertThat(chargeField(days, "notified_at")).isNull();
        remindersHour(t, 12);
        chargeNotices.runOnce();
        assertThat(chargeField(days, "notified_at")).isNotNull();
    }

    @Test
    @DisplayName("e-mail: um por quem paga ao pausar; na véspera, na hora dos lembretes, uma vez por data e não no dia em que a pausa começou")
    void eve() throws Exception {
        Tenant t = withPause();
        UUID s = adult(t, "duas@aluno.example");
        UUID first = enrolled(t, s, 0, "ACTIVE");
        enrolled(t, s, 1, "ACTIVE");
        br.com.ctcore.notification.PortalNoticeFixtures.studentAccount(adminJdbc(), s);
        // Menor sem responsável financeiro: não há para quem mandar.
        UUID child = student(t, "Criança Sem Pagador", "2016-01-01", null);
        enrolled(t, child, 0, "ACTIVE");
        pause(coordinator(t), 200, input(TODAY.plusDays(1), "", s, child));
        assertThat(mails("MODALITY_PAUSED", "duas@aluno.example")).isEqualTo(1);
        assertThat(mailText("MODALITY_PAUSED", "duas@aluno.example")).contains("Estas modalidades foram pausadas", "17/12/2026");
        assertThat(adminJdbc().queryForObject("select count(*) from email_message where template = 'MODALITY_PAUSED'", Integer.class)).isEqualTo(1);

        // Lançada hoje: o e-mail da pausa já disse a data.
        job.runOnce();
        assertThat(mails("PAUSE_EVE", "duas@aluno.example")).isZero();
        adminJdbc().update("update enrollment_pause set starts_on = ?", TODAY.minusDays(5));
        remindersHour(t, 13);
        job.runOnce();
        assertThat(mails("PAUSE_EVE", "duas@aluno.example")).isZero();

        remindersHour(t, 12);
        // A falha ao gravar o aviso não marca nada: a próxima hora tenta de novo.
        adminJdbc().execute("create function fail_eve() returns trigger language plpgsql as $$ begin raise exception 'falha do teste'; end $$");
        adminJdbc().execute("create trigger fail_eve before update of eve_sent_for on enrollment_pause for each row execute function fail_eve()");
        try {
            job.runOnce();
        } finally {
            adminJdbc().execute("drop trigger fail_eve on enrollment_pause");
            adminJdbc().execute("drop function fail_eve()");
        }
        assertThat(mails("PAUSE_EVE", "duas@aluno.example")).isZero();
        job.runOnce();
        job.runOnce();
        assertThat(mails("PAUSE_EVE", "duas@aluno.example")).isEqualTo(1);
        assertThat(mailText("PAUSE_EVE", "duas@aluno.example")).contains("Estas pausas terminam amanhã", "17/12/2026");
        assertThat(portalNotices("PAUSE_EVE")).isEqualTo(2);
        assertThat(situation(first)).isEqualTo("PAUSED");
        assertThat(adminJdbc().queryForObject("select count(*) from enrollment_pause where eve_sent_for = returns_on", Integer.class)).isEqualTo(3);

        // A data mudou depois do aviso: avisa de novo na véspera da nova.
        adminJdbc().update("update enrollment_pause set eve_sent_for = returns_on - 7 where student_id = ?", s);
        job.runOnce();
        assertThat(mails("PAUSE_EVE", "duas@aluno.example")).isEqualTo(2);
    }

    @Test
    @DisplayName("quem está pausado não recebe aviso de bloqueio; o mesmo atraso avisa quem está ativo")
    void noBlockWarning() throws Exception {
        Tenant t = withPause();
        int days = adminJdbc().queryForObject("select deactivation_days from organization_settings where organization_id = ?", Integer.class, t.orgId());
        UUID paused = adult(t, "parado@aluno.example"), active = adult(t, "ativo@aluno.example");
        UUID pausedRow = enrolled(t, paused, 0, "ACTIVE"), activeRow = enrolled(t, active, 0, "ACTIVE");
        UUID owed = charge(t, paused, pausedRow, TODAY.plusDays(5 - days)), control = charge(t, active, activeRow, TODAY.plusDays(5 - days));
        pause(coordinator(t), 200, input(RETURNS, "", paused));

        reminders.runOnce();

        String warned = "select count(*) from charge_reminder where charge_id = ? and kind = 'BLOCK_WARNING'";
        assertThat(adminJdbc().queryForObject(warned, Integer.class, owed)).isZero();
        assertThat(adminJdbc().queryForObject(warned, Integer.class, control)).isPositive();
    }

    @Test
    @DisplayName("valor menor: a cheia é substituída pela menor até a volta; antecipar a data ou voltar antes troca de novo pela cheia")
    void reduced() throws Exception {
        Tenant t = withPause();
        UUID s = adult(t, "menor@aluno.example");
        UUID row = enrolled(t, s, 0, "ACTIVE");
        adminJdbc().update("update enrollment set due_day = 22 where student_id = ?", s);
        BillingFixtures.nextDue(adminJdbc(), row, "2026-12-22");
        br.com.ctcore.notification.PortalNoticeFixtures.studentAccount(adminJdbc(), s);
        AccountPrincipal coordinator = coordinator(t);

        pause(coordinator, 422, reducedInput(RETURNS, 16000, "[]", s));
        assertThat(call(coordinator, 200, "POST", "/students/pause/preview",
                "{\"studentIds\":" + ids(s) + ",\"returnsOn\":\"" + RETURNS + "\",\"mode\":\"REDUCED\",\"amountCents\":16000}").at("/students/0/blocker").asText())
                .isEqualTo("AMOUNT_NOT_LOWER");
        pause(coordinator, 200, reducedInput(RETURNS, 5000, "[]", s));
        assertThat(mailText("MODALITY_PAUSED", "menor@aluno.example")).contains("Durante a pausa, a mensalidade fica em", "50,00");

        // A prévia da geração mostra a menor e deixa fora quem está pausado sem cobrança; a troca do dia de vencimento parte da menor.
        UUID free = adult(t, "sem-cobranca@aluno.example");
        UUID freeRow = enrolled(t, free, 0, "ACTIVE");
        adminJdbc().update("update enrollment set due_day = 22 where student_id = ?", free);
        BillingFixtures.nextDue(adminJdbc(), freeRow, "2026-12-22");
        pause(coordinator, 200, input(RETURNS, ",\"charges\":[]", free));
        JsonNode planned = call(coordinator, 200, "GET", "/billing/generation-preview", null);
        assertThat(planned.get("days").toString()).contains(s.toString(), "\"amountCents\":5000").doesNotContain(free.toString());
        assertThat(planned.get("skipped")).anySatisfy(x -> assertThat(List.of(x.get("studentId").asText(), x.get("reason").asText()))
                .containsExactly(free.toString(), "PAUSED"));
        assertThat(call(coordinator, 200, "GET", "/students/" + s + "/enrollment/due-day?day=25", null).at("/lines/0/amountCents").asLong()).isEqualTo(5500);

        try (var ignored = OrganizationContext.open(ScopedAudit.system(t.orgId()))) {
            assertThat(transactions.execute(() -> generation.pendingStudents(t.orgId(), t.unitId()))).containsExactly(s);
            transactions.execute(() -> generation.runStudent(t.orgId(), t.unitId(), s));
        }
        var born = adminJdbc().queryForList("select id, amount_cents, pause_id from charge where student_id = ? and status = 'OPEN'", s);
        assertThat(born).singleElement().satisfies(c -> {
            assertThat(c.get("amount_cents")).isEqualTo(5000L);
            assertThat(c.get("pause_id")).isNotNull();
        });
        UUID cheap = (UUID) born.get(0).get("id");
        assertThat(call(coordinator, 200, "GET", "/students/" + s + "/modalities/" + row + "/pause/preview?returnsOn=2026-12-20", null).get("charges")).isEmpty();

        // Antecipar para antes do vencimento: a menor sai e a geração cria a cheia.
        call(coordinator, 200, "PUT", "/students/" + s + "/modalities/" + row + "/pause", "{\"returnsOn\":\"2026-12-20\"}");
        assertThat(chargeField(cheap, "status")).isEqualTo("CANCELED");
        assertThat(nextDue(row)).isEqualTo("2026-12-22");
        assertThat(portalNotices("PAUSE_CHANGED")).isEqualTo(1);
        assertThat(auditsOf("student.modality_pause_changed", s.toString())).isEqualTo(1);

        // Adiar de novo, deixar a menor nascer e voltar antes: a menor que não começou sai.
        call(coordinator, 200, "PUT", "/students/" + s + "/modalities/" + row + "/pause", "{\"returnsOn\":\"" + RETURNS + "\",\"charges\":[]}");
        try (var ignored = OrganizationContext.open(ScopedAudit.system(t.orgId()))) {
            transactions.execute(() -> generation.runStudent(t.orgId(), t.unitId(), s));
        }
        assertThat(adminJdbc().queryForObject("select count(*) from charge where student_id = ? and status = 'OPEN' and pause_id is not null", Integer.class, s))
                .isEqualTo(1);
        call(coordinator, 200, "POST", "/students/" + s + "/reactivation", "{\"modalityRowIds\":" + ids(row) + ",\"reason\":\"AGREEMENT\",\"totalCents\":0}");
        assertThat(adminJdbc().queryForObject("select count(*) from charge where student_id = ? and status = 'OPEN'", Integer.class, s)).isZero();
        assertThat(nextDue(row)).isEqualTo("2026-12-22");
    }

    @Test
    @DisplayName("mudar a data: o que passa a vencer na pausa pede decisão; hoje, mais de 6 meses e a mesma data são recusados")
    void changesDate() throws Exception {
        Tenant t = withPause();
        Member m = member(t, "data@aluno.example");
        AccountPrincipal coordinator = coordinator(t);
        String path = "/students/" + m.student() + "/modalities/" + m.row() + "/pause";
        pause(coordinator, 200, input(LocalDate.of(2027, 1, 5), "", m.student()));

        JsonNode seen = call(coordinator, 200, "GET", path + "/preview?returnsOn=2027-02-01", null);
        assertThat(seen.get("charges")).singleElement().satisfies(c -> assertThat(c.get("chargeId").asText()).isEqualTo(m.january().toString()));
        assertThat(seen.get("canCancel").asBoolean()).isTrue();
        assertThat(seen.get("back").isObject()).isTrue();
        call(coordinator, 409, "PUT", path, "{\"returnsOn\":\"2027-02-01\"}");
        call(coordinator, 400, "PUT", path, "{\"returnsOn\":\"" + TODAY + "\"}");
        call(coordinator, 400, "PUT", path, "{\"returnsOn\":\"2027-06-17\"}");
        call(coordinator, 400, "PUT", path, "{\"returnsOn\":\"amanhã\"}");
        call(coordinator, 400, "PUT", path, "{}");
        call(coordinator, 422, "PUT", path, "{\"returnsOn\":\"2027-01-05\"}");
        call(coordinator, 404, "PUT", "/students/" + m.student() + "/modalities/" + UUID.randomUUID() + "/pause", "{\"returnsOn\":\"2027-02-01\"}");
        // Perfil e isolamento das duas rotas: Professor não muda, e outra organização não enxerga.
        AccountPrincipal teacher = who(t, Role.TEACHER), outsider = coordinator(withPause());
        call(teacher, 403, "GET", path + "/preview?returnsOn=2027-02-01", null);
        call(teacher, 403, "PUT", path, "{\"returnsOn\":\"2027-02-01\"}");
        call(outsider, 404, "GET", path + "/preview?returnsOn=2027-02-01", null);
        call(outsider, 404, "PUT", path, "{\"returnsOn\":\"2027-02-01\"}");

        JsonNode changed = call(coordinator, 200, "PUT", path, "{\"returnsOn\":\"2027-02-01\",\"charges\":" + decisions("CANCEL", m.january()) + "}");

        assertThat(changed.get("modalities").get(0).get("returnsOn").asText()).isEqualTo("2027-02-01");
        assertThat(chargeField(m.january(), "status")).isEqualTo("CANCELED");
        assertThat(nextDue(m.row())).isEqualTo("2027-01-12");
    }

    @Test
    @DisplayName("pausar só as modalidades escolhidas: a que não é do aluno dá 404 e a já pausada, 409")
    void picksModalities() throws Exception {
        Tenant t = withPause();
        Member m = member(t, "escolhida@aluno.example");
        AccountPrincipal coordinator = coordinator(t);
        String picked = ",\"modalityRowIds\":" + ids(m.row()) + ",\"charges\":" + decisions("CANCEL", m.january());

        pause(coordinator, 404, input(RETURNS, ",\"modalityRowIds\":" + ids(UUID.randomUUID()), m.student()));
        pause(coordinator, 200, input(RETURNS, picked, m.student()));
        assertThat(situation(m.row())).isEqualTo("PAUSED");
        pause(coordinator, 409, input(RETURNS, picked, m.student()));
    }

    @Test
    @DisplayName("volta automática: a falha de um aluno não segura os demais, e a falha da academia só é registrada")
    void jobSurvivesFailures() throws Exception {
        Tenant t = withPause();
        Member a = member(t, "falha-a@aluno.example"), b = member(t, "falha-b@aluno.example");
        pause(coordinator(t), 200, input(RETURNS, ",\"charges\":" + decisions("CANCEL", a.january(), b.january()), a.student(), b.student()));
        arrive(a.row());
        arrive(b.row());

        adminJdbc().execute("create function fail_return() returns trigger language plpgsql as $$ begin raise exception 'falha do teste'; end $$");
        adminJdbc().execute("create trigger fail_return before update on enrollment_modality for each row when (old.id = '" + a.row()
                + "') execute function fail_return()");
        try {
            assertThat(job.runOnce()).isEqualTo(1);
        } finally {
            adminJdbc().execute("drop trigger fail_return on enrollment_modality");
            adminJdbc().execute("drop function fail_return()");
        }
        assertThat(List.of(situation(a.row()), situation(b.row()))).containsExactly("PAUSED", "ACTIVE");

        adminJdbc().execute("alter table enrollment_pause rename to enrollment_pause_off");
        try {
            job.run();
        } finally {
            adminJdbc().execute("alter table enrollment_pause_off rename to enrollment_pause");
        }
        assertThat(situation(a.row())).isEqualTo("PAUSED");
        assertThat(job.runOnce()).isEqualTo(1);
        assertThat(situation(a.row())).isEqualTo("ACTIVE");
    }

    @Test
    @DisplayName("lote tudo ou nada: pedido de encerramento aberto, lista desatualizada, campos errados, perfil e isolamento")
    void refusals() throws Exception {
        Tenant t = withPause(), other = withPause();
        Member a = member(t, "lote-a@aluno.example"), b = member(t, "lote-b@aluno.example");
        AccountPrincipal coordinator = coordinator(t);
        String both = ",\"charges\":" + decisions("CANCEL", a.january(), b.january());

        pause(coordinator, 409, input(RETURNS, "", a.student(), b.student()));
        pause(coordinator, 409, input(RETURNS, ",\"charges\":" + decisions("CANCEL", a.january()), a.student(), b.student()));
        pause(coordinator, 400, input(RETURNS, ",\"charges\":" + decisions("MAYBE", a.january()), a.student()));
        pause(coordinator, 400, input(RETURNS, ",\"charges\":" + decisions("KEEP", a.january(), a.january()), a.student()));
        pause(coordinator, 400, input(RETURNS, ",\"modalityRowIds\":" + ids(a.row()) + both, a.student(), b.student()));
        pause(coordinator, 400, input(RETURNS, ",\"amountCents\":10", a.student()));
        pause(coordinator, 400, input(TODAY, both, a.student(), b.student()));
        pause(coordinator, 400, input(TODAY.plusMonths(6).plusDays(1), both, a.student(), b.student()));
        pause(coordinator, 400, reducedInput(RETURNS, 0, "[]", a.student()));
        pause(coordinator, 400, "{\"studentIds\":" + ids(a.student()) + ",\"reason\":\"SCHEDULE\",\"returnsOn\":\"" + RETURNS + "\",\"mode\":\"NO_CHARGE\"}");
        pause(coordinator, 400, "{\"studentIds\":" + ids(a.student()) + ",\"reason\":\"INJURY\",\"returnsOn\":\"" + RETURNS + "\",\"mode\":\"FREE\"}");
        pause(coordinator, 400, input(RETURNS, "", a.student(), a.student()));
        pause(who(t, Role.TEACHER), 403, input(RETURNS, both, a.student(), b.student()));
        preview(who(t, Role.TEACHER), 403, RETURNS, a.student());
        pause(coordinator(other), 404, input(RETURNS, both, a.student(), b.student()));
        preview(coordinator(other), 404, RETURNS, a.student());
        pause(manager(t, Role.ADMINISTRATOR), 404, input(RETURNS, both, a.student(), b.student()));

        adminJdbc().update("insert into portal_request (id, organization_id, student_id, unit_id, kind, enrollment_modality_id, reason, status, requested_by_account_id, ip) "
                + "values (?, ?, ?, ?, 'CLOSURE', ?, 'SCHEDULE', 'OPEN', ?, '127.0.0.1')", UUID.randomUUID(), t.orgId(), b.student(), t.unitId(), b.row(),
                account("fecha@portal.example"));
        assertThat(preview(coordinator, 200, RETURNS, a.student(), b.student()).at("/students/1/blocker").asText()).isEqualTo("CLOSURE_REQUEST");
        pause(coordinator, 422, input(RETURNS, both, a.student(), b.student()));
        assertThat(List.of(situation(a.row()), situation(b.row()))).containsExactly("ACTIVE", "ACTIVE");
        assertThat(chargeField(a.january(), "status")).isEqualTo("OPEN");

        adminJdbc().update("update student set anonymized_at = now() where id = ?", b.student());
        pause(coordinator, 400, input(RETURNS, both, a.student(), b.student()));
        preview(coordinator, 400, RETURNS, b.student());

        function(t, false);
        pause(coordinator, 403, input(RETURNS, "", a.student()));
        preview(coordinator, 403, RETURNS, a.student());
        assertThat(auditsOf("student.modality_paused", a.student().toString())).isZero();
    }

    @Test
    @DisplayName("encerrar a modalidade pausada fecha a pausa; a janela de desligar a função lista quem está pausado")
    void endingAndFunction() throws Exception {
        Tenant t = withPause();
        Member m = member(t, "encerra@aluno.example");
        AccountPrincipal admin = manager(t, Role.ADMINISTRATOR);
        AccountPrincipal coordinator = coordinator(t);
        pause(coordinator, 200, input(RETURNS, ",\"charges\":" + decisions("CANCEL", m.january()), m.student()));

        // RN-ORG-18: quem liga e desliga, e vê o que fica pendurado, é o Dono.
        call(admin, 403, "GET", "/organization/functions/pause/pending", null);
        JsonNode pending = call(coordinator, 200, "GET", "/organization/functions/pause/pending", null);
        assertThat(pending.toString()).contains("PAUSED_STUDENTS", m.student().toString(), RETURNS.toString());

        assertThat(end(coordinator, m.student(), m.row())).isEqualTo(200);

        assertThat(situation(m.row())).isEqualTo("ENDED");
        assertThat(pauseField(m.row(), "ended_how")).isEqualTo("CLOSED");
        assertThat(call(coordinator, 200, "GET", "/organization/functions/pause/pending", null).toString()).doesNotContain("PAUSED_STUDENTS");
    }

    @Test
    @DisplayName("portal: a pausada só oferece o encerramento; atendido pela gestão, a pausa fecha")
    void portalClosure() throws Exception {
        Tenant t = withPause();
        UUID account = account("pausada@portal.example");
        UUID s = student(t, "Aluna Pausada", "1990-01-01", account);
        Setup setup = setup(t, s, 0);
        accepted(t, s, account);
        AccountPrincipal coordinator = coordinator(t);
        pause(coordinator, 200, input(RETURNS, "", s));
        AccountPrincipal me = portal(t, account, Role.STUDENT);

        JsonNode option = call(me, 200, "GET", "/portal/students/" + s + "/request-options", null).get("modalities").get(0);
        assertThat(option.get("paused").asBoolean()).isTrue();
        assertThat(option.get("classes")).isEmpty();
        assertThat(option.get("plans")).isEmpty();
        assertThat(request(me, s, classChange(setup)).getStatus()).isNotEqualTo(201);
        assertThat(request(me, s, closure(setup, "FINANCIAL")).getStatus()).isEqualTo(201);
        assertThat(situation(setup.row())).isEqualTo("PAUSED");

        call(coordinator, 200, "POST", "/students/" + s + "/modalities/" + setup.row() + "/end", "{\"reason\":\"FINANCIAL\",\"charges\":[]}");

        assertThat(situation(setup.row())).isEqualTo("ENDED");
        assertThat(pauseField(setup.row(), "ended_how")).isEqualTo("CLOSED");
        assertThat(requests("enrollment_modality_id = ? and status = 'CLOSED'", setup.row())).isEqualTo(1);
    }

    @Test
    @DisplayName("plano de vários meses já pago: o fim do período anda pelos dias parados")
    void extendsPaidPeriod() throws Exception {
        Tenant t = withPause();
        UUID s = adult(t, "trimestre@aluno.example");
        UUID row = enrolled(t, s, 0, "ACTIVE");
        UUID quarter = monthly(new Debtor(t, s, row), row, "2026-12-01", "2027-03-01");
        adminJdbc().update("update charge set full_months = 3, status = 'PAID' where id = ?", quarter);
        BillingFixtures.nextDue(adminJdbc(), row, "2027-03-12");
        adminJdbc().update("update enrollment_modality set next_period_start = date '2027-03-01' where id = ?", row);
        pause(coordinator(t), 200, input(RETURNS, "", s));

        arrive(row);
        assertThat(job.runOnce()).isEqualTo(1);

        // Parou 30 dias antes de hoje, dos quais 15 antes do período começar: o fim anda 15 dias.
        assertThat(adminJdbc().queryForObject("select next_period_start::text from enrollment_modality where id = ?", String.class, row)).isEqualTo("2027-03-16");
        assertThat(nextDue(row)).isEqualTo("2027-04-12");
    }

    /** Trimestre pago de {@code start} a {@code end}, com a modalidade já cobrada até {@code next} (o fim empurrado pelas pausas anteriores). */
    private Member paidQuarter(Tenant t, String email, String start, String end, String next) {
        UUID s = adult(t, email);
        UUID row = enrolled(t, s, 0, "ACTIVE");
        UUID quarter = monthly(new Debtor(t, s, row), row, start, end);
        adminJdbc().update("update charge set full_months = 3, status = 'PAID' where id = ?", quarter);
        adminJdbc().update("update enrollment_modality set next_period_start = ?::date, next_due_on = ?::date where id = ?", next, next, row);
        return new Member(s, row, quarter);
    }

    private void endedPause(Tenant t, Member m, String from, String to, String mode) {
        adminJdbc().update("insert into enrollment_pause (id, organization_id, enrollment_modality_id, student_id, starts_on, returns_on, mode, amount_cents, "
                + "created_at, ended_on, ended_how) values (?, ?, ?, ?, ?::date, ?::date, ?, ?, ?::date, ?::date, 'DATE')", UUID.randomUUID(), t.orgId(), m.row(),
                m.student(), from, to, mode, mode.equals("REDUCED") ? 1000 : null, from, to);
    }

    /** O trimestre seguinte, que a pausa ou o bloqueio cancelou: começa no fim do pago, sem contar os dias que ele andou. */
    private void canceledNext(Tenant t, Member m, String start, String end) {
        UUID next = monthly(new Debtor(t, m.student(), m.row()), m.row(), start, end);
        adminJdbc().update("update charge set full_months = 3, status = 'CANCELED' where id = ?", next);
    }

    private String nextStart(UUID row) {
        return adminJdbc().queryForObject("select next_period_start::text from enrollment_modality where id = ?", String.class, row);
    }

    private static void covered(JsonNode line, String until, String nextDue) {
        assertThat(line.get("until").asText()).as(line.toString()).isEqualTo(until);
        assertThat(line.get("nextDueOn").asText()).as(line.toString()).isEqualTo(nextDue);
        assertThat(line.get("amountCents").asLong()).isZero();
    }

    private String reactivate(Member m, AccountPrincipal who, String until, String due) throws Exception {
        JsonNode seen = call(who, 200, "GET", "/students/" + m.student() + "/reactivation", null);
        covered(seen.get("lines").get(0), until, due);
        call(who, 200, "POST", "/students/" + m.student() + "/reactivation",
                "{\"modalityRowIds\":" + ids(m.row()) + ",\"reason\":\"AGREEMENT\",\"totalCents\":0}");
        return nextStart(m.row());
    }

    @Test
    @DisplayName("duas pausas sem cobrança no mesmo período pago somam os dias; a de valor menor no meio não; a prévia é o que se grava")
    void addsEveryPauseWithoutCharge() throws Exception {
        Tenant t = withPause();
        Member m = paidQuarter(t, "duas@aluno.example", "2026-12-01", "2027-03-01", "2027-03-06");
        endedPause(t, m, "2026-12-01", "2026-12-06", "NO_CHARGE");
        endedPause(t, m, "2026-12-06", "2026-12-11", "REDUCED");
        AccountPrincipal coordinator = coordinator(t);

        covered(preview(coordinator, 200, LocalDate.of(2027, 1, 15), m.student()).get("students").get(0).get("returns").get(0), "2027-04-05", "2027-04-12");
        pause(coordinator, 200, input(LocalDate.of(2027, 1, 15), "", m.student()));
        covered(call(coordinator, 200, "GET", "/students/" + m.student() + "/modalities/" + m.row() + "/pause/preview?returnsOn=2027-01-25", null).get("back"),
                "2027-04-15", "2027-05-12");
        adminJdbc().update("update enrollment_pause set starts_on = date '2026-12-11' where ended_on is null");

        assertThat(reactivate(m, coordinator, "2027-03-11", "2027-03-12")).isEqualTo("2027-03-11");
        assertThat(nextDue(m.row())).isEqualTo("2027-03-12");
        assertThat(born(m.student())).isEmpty();
    }

    @Test
    @DisplayName("a segunda pausa que começa nos dias já empurrados empurra de novo, e a volta não os cobra")
    void addsPauseInsideExtension() throws Exception {
        Tenant t = withPause();
        Member m = paidQuarter(t, "extensao@aluno.example", "2026-09-01", "2026-12-01", "2026-12-21");
        endedPause(t, m, "2026-11-01", "2026-11-21", "NO_CHARGE");
        canceledNext(t, m, "2026-12-01", "2027-03-01");
        AccountPrincipal coordinator = coordinator(t);

        covered(preview(coordinator, 200, LocalDate.of(2027, 1, 15), m.student()).get("students").get(0).get("returns").get(0), "2027-01-20", "2027-02-12");
        pause(coordinator, 200, input(RETURNS, "", m.student()));
        adminJdbc().update("update enrollment_pause set starts_on = date '2026-12-11', returns_on = ? where ended_on is null", TODAY);
        assertThat(job.runOnce()).isEqualTo(1);

        assertThat(nextStart(m.row())).isEqualTo("2026-12-26");
        assertThat(nextDue(m.row())).isEqualTo("2027-01-12");
        assertThat(born(m.student())).isEmpty();
    }

    @Test
    @DisplayName("bloqueado depois de uma pausa: a volta não cobra os dias que a pausa empurrou")
    void returnFromBlockKeepsPushedDays() throws Exception {
        Tenant t = withPause();
        Member m = paidQuarter(t, "bloqueado@aluno.example", "2026-09-01", "2026-12-01", "2026-12-21");
        endedPause(t, m, "2026-11-01", "2026-11-21", "NO_CHARGE");
        canceledNext(t, m, "2026-12-01", "2027-03-01");
        status(m.row(), "BLOCKED_MANAGEMENT");

        assertThat(reactivate(m, coordinator(t), "2026-12-21", "2027-01-12")).isEqualTo("2026-12-21");
        assertThat(born(m.student())).isEmpty();
    }
}
