package br.com.ctcore.db;

import static br.com.ctcore.db.PostgresIT.adminJdbc;

import java.util.UUID;

/** RN-INA-01 (#1275): o bloqueio por atraso nasce desligado; o único lugar dos testes que o liga ou desliga direto no banco, sem o piso de datas. */
public final class OverdueBlockFixtures {
    private OverdueBlockFixtures() {}

    public static void on(UUID organization) {
        set(organization, true);
    }

    public static void off(UUID organization) {
        set(organization, false);
    }

    private static void set(UUID organization, boolean enabled) {
        adminJdbc().update("insert into organization_function (organization_id, function_key, enabled, updated_at) values (?, 'overdue-block', ?, now()) "
                + "on conflict (organization_id, function_key) do update set enabled = excluded.enabled", organization, enabled);
    }
}
