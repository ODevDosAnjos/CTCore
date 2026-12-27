package br.com.ctcore.student;

import java.util.List;
import java.util.UUID;
import java.util.function.Supplier;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * RN-LGP-05 (issue 1189): apaga o login que ninguém mais usa, em papel nenhum e academia nenhuma. Não tem volta: na dúvida o login fica, e qualquer erro na
 * conferência derruba a transação inteira de quem chamou. A linha da conta continua, sem identificação, porque pagamento, aceite de termo e auditoria apontam para ela.
 */
@Component
class AccountErasure {
    static final String NAME = "Pessoa anonimizada";
    /** Domínio reservado (RFC 2606): nunca recebe mensagem. */
    static final String DOMAIN = "@anonimizado.invalid";

    private final JdbcClient jdbc;

    AccountErasure(@Lazy JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /** Dentro da transação da organização, com o acesso já encerrado nela. Fora de {@code org} só há leitura. */
    boolean eraseIfUnused(UUID org, UUID account) {
        // Antes da conferência: de duas academias ao mesmo tempo, a segunda espera aqui e já enxerga o que a primeira gravou.
        String email = jdbc.sql("select email from account where id = :a for update").param("a", account).query(String.class).single();
        return scoped("app.account_id", account.toString(), "", () -> {
            if (inUse(org, account)) return false;
            erase(org, account, email);
            return true;
        });
    }

    private boolean inUse(UUID org, UUID account) {
        if (jdbc.sql("select exists (select 1 from platform_staff where account_id = :a) or exists (select 1 from account_link where account_id = :a "
                + "and (status in ('PENDING', 'ACTIVE') or role in ('COORDINATOR', 'ADMINISTRATOR', 'TEACHER')))").param("a", account).query(Boolean.class).single()) return true;
        List<UUID> organizations = jdbc.sql("select distinct organization_id from account_link where account_id = :a order by organization_id").param("a", account)
                .query(UUID.class).list();
        if (!organizations.contains(org)) return true; // toda conta do portal tem vínculo na academia: sem ele, não dá para confiar na lista
        for (UUID each : organizations) {
            if (scoped("app.organization_id", each.toString(), org.toString(), () -> identified(each, account))) return true;
        }
        return false;
    }

    /** Há cadastro de aluno ainda não anonimizado ligado à conta, direto ou como responsável, mesmo com o acesso encerrado. */
    private boolean identified(UUID org, UUID account) {
        return jdbc.sql("select exists (select 1 from student s where " + PortalShell.LINKED + " and s.anonymized_at is null)").param("org", org).param("acc", account)
                .query(Boolean.class).single();
    }

    private void erase(UUID org, UUID account, String email) {
        for (String table : List.of("account_backup_code", "account_two_factor", "login_ticket", "reauth_token", "account_session", "password_reset",
                "account_email_change", "account_device")) {
            jdbc.sql("delete from " + table + " where account_id = :a").param("a", account).update();
        }
        jdbc.sql("delete from email_message where (organization_id is null or organization_id = :org) and lower(to_email) = lower(:e)").param("org", org).param("e", email).update();
        // A tentativa fica, sem o endereço e o aparelho: ela também conta na trava por IP, que protege outras pessoas (RN-ACE-10).
        jdbc.sql("update login_attempt set email = :gone, device = null where email = lower(btrim(:e))").param("gone", "anonimizado" + DOMAIN).param("e", email).update();
        int changed = jdbc.sql("update account set name = :name, email = :gone, phone = null, photo = null, password_hash = null, status = 'DEACTIVATED' where id = :a")
                .param("name", NAME).param("gone", "anonimizado-" + account + DOMAIN).param("a", account).update();
        if (changed != 1) throw new IllegalStateException("Account was not erased");
    }

    /** Troca um escopo do RLS nesta transação e devolve o anterior no fim, também com erro: aí o banco já recusa comandos, e o erro que vale é o primeiro. */
    private <T> T scoped(String setting, String value, String previous, Supplier<T> work) {
        T result;
        try {
            set(setting, value);
            result = work.get();
        } catch (RuntimeException e) {
            try {
                set(setting, previous);
            } catch (RuntimeException restoring) {
                e.addSuppressed(restoring);
            }
            throw e;
        }
        set(setting, previous);
        return result;
    }

    private void set(String setting, String value) {
        String now = jdbc.sql("select set_config(:s, :v, true)").param("s", setting).param("v", value).query(String.class).single();
        if (!value.equals(now)) throw new IllegalStateException("Scope was not applied: " + setting);
    }
}
