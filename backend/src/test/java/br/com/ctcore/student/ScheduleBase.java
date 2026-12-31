package br.com.ctcore.student;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.billing.BillingFixtures;
import br.com.ctcore.billing.MonthlyGeneration;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.organization.OrganizationBase;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** Matrícula, mudança de dia e geração (#1269) com o relógio que o teste move; o dia é sempre o de São Paulo. */
@Import(ScheduleBase.ScheduleClock.class)
abstract class ScheduleBase extends OrganizationBase {
    static final MutableClock CLOCK = new MutableClock();

    @TestConfiguration
    static class ScheduleClock {
        @Bean
        @Primary
        Clock scheduleClock() {
            return CLOCK;
        }
    }

    static final class MutableClock extends Clock {
        private volatile Instant now = Instant.parse("2027-03-05T15:00:00Z");

        void day(String day) {
            now = Instant.parse(day + "T15:00:00Z");
        }

        @Override
        public ZoneId getZone() {
            return ZoneOffset.UTC;
        }

        @Override
        public Clock withZone(ZoneId zone) {
            return Clock.fixed(now, zone);
        }

        @Override
        public Instant instant() {
            return now;
        }
    }

    record Offer(UUID modality, UUID klass, UUID plan) {}

    @Autowired ObjectMapper json;
    @Autowired OrganizationTransactions transactions;
    @Autowired MonthlyGeneration generation;

    @BeforeEach
    void start() {
        CLOCK.day("2027-03-05");
    }

    AccountPrincipal account(Tenant t, Role role) {
        AccountPrincipal p = new AccountPrincipal(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), t.orgId(), role, Set.of(t.unitId()));
        adminJdbc().update("insert into account (id, email, status) values (?, ?, 'ACTIVE')", p.accountId(), p.accountId() + "@gestao.example");
        return p;
    }

    UUID student(Tenant t) {
        return BillingFixtures.student(adminJdbc(), t.orgId(), t.unitId(), "Aluno Fictício", "1990-01-01");
    }

    Offer offer(Tenant t, int kind, long cents) {
        var db = adminJdbc();
        UUID modality = EnrollmentFixtures.modality(db, t.orgId(), kind);
        UUID klass = EnrollmentFixtures.klass(db, t.orgId(), t.unitId(), modality, EnrollmentFixtures.teacher(db, t.orgId(), null));
        UUID plan = UUID.randomUUID();
        db.update("insert into plan (id, organization_id, unit_id, modality_id, age_range_id, name, name_key, value_cents, status) values (?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE')",
                plan, t.orgId(), t.unitId(), modality, EnrollmentFixtures.planAgeRange(db, t.orgId(), plan), "P" + plan, "p" + plan, cents);
        return new Offer(modality, klass, plan);
    }

    /** {@code percent}: desconto do benefício, ou nulo sem benefício. */
    static String request(Tenant t, Offer o, Integer percent) {
        return "{\"modalities\":[{\"unitId\":\"" + t.unitId() + "\",\"modalityId\":\"" + o.modality() + "\",\"primaryClassId\":\"" + o.klass()
                + "\",\"otherClassIds\":[],\"planId\":\"" + o.plan() + "\""
                + (percent == null ? "" : ",\"benefit\":{\"type\":\"PERCENT\",\"value\":" + percent + ",\"reason\":\"FAMILY\",\"validUntil\":null}") + "}],\"units\":[]}";
    }

    JsonNode enrollment(UUID student, String path, String body, AccountPrincipal who, int status) throws Exception {
        String url = "/api/v1/students/" + student + "/enrollment/";
        String content = "conclude".equals(path)
                ? Confirmations.body(body, call(MockMvcRequestBuilders.post(url + "preview").contentType("application/json").content(body), who).getResponse()) : body;
        var r = call(MockMvcRequestBuilders.post(url + path).contentType("application/json").content(content), who).getResponse();
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(status);
        return json.readTree(r.getContentAsString());
    }

    void generate(Tenant t) {
        transactions.provision(t.orgId(), () -> generation.runUnit(t.orgId(), t.unitId()));
    }

    /** Vencimento, período, meses, dias e valor de cada mensalidade viva ou não do aluno naquela modalidade. */
    List<String> monthly(UUID student, UUID modality) {
        return adminJdbc().queryForList("select c.due_on || ' ' || c.period_start || ' ' || c.period_end || ' ' || c.full_months || ' ' || c.prorated_days || ' ' || c.amount_cents "
                + "from charge c join enrollment_modality em on em.id = c.enrollment_modality_id where c.student_id = ? and em.modality_id = ? and c.type = 'MONTHLY' "
                + "order by c.due_on, c.period_start", String.class, student, modality);
    }
}
