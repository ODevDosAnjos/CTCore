package br.com.ctcore.student;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.billing.BillingFixtures;
import br.com.ctcore.billing.DueDayChange;
import br.com.ctcore.identity.Role;
import br.com.ctcore.isolation.OrganizationContext;
import com.zaxxer.hikari.HikariDataSource;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

/** RN-COB-05 (#1269): a tarefa junto com a mudança de dia ou com a matrícula do mesmo aluno não falha, não trava e não cruza períodos. */
class GenerationConcurrencyIT extends ScheduleBase {
    @Autowired HikariDataSource pool;
    @Autowired DueDayChange dueDays;

    @BeforeEach
    void more() {
        pool.getHikariConfigMXBean().setMaximumPoolSize(4); // nos testes o pool é de uma conexão, e um pedido esperaria o outro fora do banco
    }

    @AfterEach
    void one() {
        pool.getHikariConfigMXBean().setMaximumPoolSize(1);
        pool.getHikariPoolMXBean().softEvictConnections();
    }

    private static void together(Callable<Void> a, Callable<Void> b) throws Exception {
        var executor = Executors.newFixedThreadPool(2);
        try {
            for (Future<Void> f : executor.invokeAll(List.of(a, b))) f.get();
        } finally {
            executor.shutdown();
        }
    }

    @Test
    @DisplayName("Tarefa e mudança de dia ao mesmo tempo: ou a mensalidade nasce na data antiga e a mudança vale para a seguinte, ou não nasce")
    void withDueDayChange() throws Exception {
        CLOCK.day("2027-04-03");
        for (int round = 0; round < 8; round++) {
            Tenant t = tenant();
            var who = account(t, Role.COORDINATOR);
            UUID s = student(t);
            UUID row = BillingFixtures.modality(adminJdbc(), t.orgId(), t.unitId(), s, 10, 16000);
            BillingFixtures.nextDue(adminJdbc(), row, "2027-04-10");

            together(() -> {
                generate(t);
                return null;
            }, () -> {
                try (var ignored = OrganizationContext.open(who)) {
                    dueDays.change(who, s, new DueDayChange.Input(20, 21333L), "127.0.0.1");
                }
                return null;
            });

            var charges = adminJdbc().queryForList("select due_on::text from charge where enrollment_modality_id = ?", String.class, row);
            String next = adminJdbc().queryForObject("select next_due_on::text from enrollment_modality where id = ?", String.class, row);
            if (charges.isEmpty()) assertThat(next).isEqualTo("2027-04-20");
            else {
                assertThat(charges).containsExactly("2027-04-10");
                assertThat(next).isEqualTo("2027-05-20");
            }
        }
    }

    @Test
    @DisplayName("Tarefa e matrícula em outra modalidade ao mesmo tempo: os dias são cobrados uma vez e o mês cheio nasce uma vez")
    void withEnrollment() throws Exception {
        for (int round = 0; round < 5; round++) {
            CLOCK.day("2027-03-10");
            Tenant t = tenant();
            var who = account(t, Role.COORDINATOR);
            UUID s = student(t);
            Offer first = offer(t, 0, 20000), second = offer(t, 1, 16000);
            enrollment(s, "conclude", request(t, first, null), who, 201);
            CLOCK.day("2027-04-03");

            together(() -> {
                generate(t);
                return null;
            }, () -> {
                enrollment(s, "conclude", request(t, second, null), who, 201);
                return null;
            });
            generate(t);

            assertThat(monthly(s, first.modality())).hasSize(2);
            assertThat(monthly(s, second.modality())).containsExactly("2027-04-03 2027-04-03 2027-04-10 0 7 3733", "2027-04-10 2027-04-10 2027-05-10 1 0 16000");
        }
    }
}
