package br.com.ctcore.identity;

import static org.assertj.core.api.Assertions.assertThat;

import com.zaxxer.hikari.HikariDataSource;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Import;

/** RN-ACE-30: guesses and uses at the same time (issue 1286). */
@Import({AuthBase.Config.class, AuthBase.OrgProbe.class})
class LoginCodeConcurrencyIT extends AuthBase {
    static final String EMAIL = "ana@x.com";

    @Autowired HikariDataSource pool;

    UUID ana;

    @BeforeEach
    void setUp() {
        ana = account(EMAIL);
        link(ana, org(), "STUDENT", "ACTIVE");
        pool.getHikariConfigMXBean().setMaximumPoolSize(4); // nos testes o pool é de uma conexão
    }

    @AfterEach
    void shrinkPool() {
        pool.getHikariConfigMXBean().setMaximumPoolSize(1);
        pool.getHikariPoolMXBean().softEvictConnections();
    }

    private String askCode() throws Exception {
        assertThat(post("/api/v1/auth/login/code/request", Map.of("email", EMAIL, "challengeToken", "t"), null).andReturn().getResponse().getStatus())
                .isEqualTo(200);
        Matcher m = Pattern.compile("<strong>(\\d{6})</strong>").matcher(outbox.list().get(outbox.list().size() - 1).content());
        assertThat(m.find()).isTrue();
        return m.group(1);
    }

    /** The statuses of the same call made at once. */
    private List<Integer> together(int times, String code) throws Exception {
        CountDownLatch go = new CountDownLatch(1);
        Callable<Integer> call = () -> {
            go.await();
            return post("/api/v1/auth/login/code", Map.of("email", EMAIL, "code", code), null).andReturn().getResponse().getStatus();
        };
        try (var flows = Executors.newFixedThreadPool(times)) {
            List<Future<Integer>> running = new ArrayList<>();
            for (int i = 0; i < times; i++) {
                running.add(flows.submit(call));
            }
            go.countDown();
            List<Integer> statuses = new ArrayList<>();
            for (Future<Integer> f : running) {
                statuses.add(f.get(120, TimeUnit.SECONDS));
            }
            return statuses;
        }
    }

    @Test
    @DisplayName("RN-ACE-30: 20 chutes simultâneos gastam 5 tentativas, nem uma a mais")
    void guessesShareTheFiveTries() throws Exception {
        String code = askCode();

        List<Integer> statuses = together(20, code.equals("000000") ? "111111" : "000000");

        assertThat(statuses).allMatch(s -> s == 401 || s == 429);
        assertThat(count("select failed_attempts from account_login_code where account_id = ?", ana)).isEqualTo(5);
        assertThat(count("select count(*) from account_login_code where account_id = ? and canceled_at is not null", ana)).isEqualTo(1);
        assertThat(count("select count(*) from account_session")).isZero();
    }

    @Test
    @DisplayName("RN-ACE-30: o mesmo código usado duas vezes ao mesmo tempo abre uma sessão só")
    void oneSessionPerCode() throws Exception {
        String code = askCode();

        List<Integer> statuses = together(2, code);

        assertThat(statuses).containsExactlyInAnyOrder(200, 401);
        assertThat(count("select count(*) from account_session where account_id = ?", ana)).isEqualTo(1);
    }
}
