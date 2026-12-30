package br.com.ctcore.organization;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import br.com.ctcore.db.PostgresIT;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;

/** Issue 1268 (RN-ORG-04): a academia tem uma unidade só, e quem garante é o banco, também em chamadas ao mesmo tempo. */
class SingleUnitIT extends PostgresIT {
    private static final String INDEX = "unit_one_per_organization";

    private final JdbcTemplate jdbc = adminJdbc();

    @Autowired Organizations organizations;

    @BeforeEach
    @AfterEach
    void clean() {
        truncateAll();
    }

    private int units(UUID org) {
        return jdbc.queryForObject("select count(*) from unit where organization_id = ?", Integer.class, org);
    }

    private void insertUnit(UUID org, String name) {
        UUID id = UUID.randomUUID();
        jdbc.update("insert into unit (id, organization_id, name, short_name) values (?, ?, ?, ?)", id, org, name, "u-" + id);
    }

    @Test
    @DisplayName("O cadastro cria exatamente uma unidade, e a segunda é recusada pelo banco")
    void secondUnitIsRefused() {
        UUID org = UUID.randomUUID();
        organizations.initialize(new Organizations.InitialOrganization(org, "Academia Fictícia", UUID.randomUUID(), "Academia Fictícia", "academia-" + org),
                Organizations.Defaults.standard());
        assertThat(units(org)).isEqualTo(1);

        assertThatThrownBy(() -> insertUnit(org, "Segunda")).isInstanceOf(DuplicateKeyException.class).hasMessageContaining(INDEX);
        assertThat(units(org)).isEqualTo(1);
    }

    @Test
    @DisplayName("Duas inclusões ao mesmo tempo na mesma organização: só uma entra")
    void concurrentCreationLeavesOne() throws Exception {
        UUID org = UUID.randomUUID();
        jdbc.update("insert into organization (id, name) values (?, 'Academia Fictícia')", org);
        CountDownLatch start = new CountDownLatch(1);
        Callable<Boolean> create = () -> {
            start.await();
            try {
                insertUnit(org, "Academia Fictícia");
                return true;
            } catch (DuplicateKeyException e) {
                return false;
            }
        };
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            List<Future<Boolean>> results = List.of(pool.submit(create), pool.submit(create));
            start.countDown();
            int created = 0;
            for (Future<Boolean> result : results) {
                if (result.get(30, TimeUnit.SECONDS)) created++;
            }
            assertThat(created).isEqualTo(1);
            assertThat(units(org)).isEqualTo(1);
        } finally {
            pool.shutdownNow();
        }
    }
}
