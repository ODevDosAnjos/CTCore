package br.com.ctcore.db;

import static br.com.ctcore.db.PostgresIT.adminJdbc;

import java.nio.charset.StandardCharsets;
import java.util.UUID;

/** Issue 1006: o único lugar dos testes que grava a conta de recebimento de uma unidade. Cada unidade ganha uma conta só dela, que não é a padrão. */
public final class AccountFixtures {
    private AccountFixtures() {}

    /** Conectada ({@code reference}) ou perdida ({@code lostReason}) desde {@code at} (nulo: agora). */
    public static UUID set(UUID unit, String reference, String lostReason, String at) {
        UUID id = UUID.nameUUIDFromBytes(("own:" + unit).getBytes(StandardCharsets.UTF_8));
        adminJdbc().update("insert into payment_account (id, organization_id, nickname, reference, lost_reason, status_at) "
                + "select ?, organization_id, ?, ?, ?, coalesce(cast(? as timestamptz), now()) from unit where id = ? "
                + "on conflict (id) do update set reference = excluded.reference, lost_reason = excluded.lost_reason, status_at = excluded.status_at",
                id, id.toString(), reference, lostReason, at, unit);
        adminJdbc().update("update unit_settings set payment_account_id = ?, payment_online_disabled = false where unit_id = ?", id, unit);
        return id;
    }

    public static UUID connect(UUID unit, String reference) {
        return set(unit, reference, null, null);
    }

    public static void lose(UUID unit, String reason) {
        set(unit, null, reason, null);
    }

    /** Perde a conta de todas as unidades da organização. */
    public static void loseOrganization(UUID organization, String reason, String at) {
        for (UUID unit : adminJdbc().queryForList("select id from unit where organization_id = ?", UUID.class, organization)) set(unit, null, reason, at);
    }

    /** Volta a "nunca conectada" (a organização sem conta padrão). */
    public static void forget(UUID unit) {
        adminJdbc().update("update unit_settings set payment_account_id = null where unit_id = ?", unit);
    }
}
