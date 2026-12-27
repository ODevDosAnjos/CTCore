package br.com.ctcore.seed;

import static br.com.ctcore.seed.HomologationSeedConfig.roleName;
import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class HomologationSeedConfigTest {

    @Test
    void roleNameDropsThePoolerProjectSuffix() {
        assertThat(roleName("ctcore_app.abc123")).isEqualTo("ctcore_app");
        assertThat(roleName("ctcore_app")).isEqualTo("ctcore_app");
        assertThat(roleName("")).isEmpty();
        assertThat(roleName(null)).isEmpty();
    }
}
