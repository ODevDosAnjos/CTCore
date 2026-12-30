package br.com.ctcore.platform;

import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Codes;
import br.com.ctcore.identity.PlatformStaff;
import br.com.ctcore.identity.SessionService;
import br.com.ctcore.identity.TrustedComputers;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.mail.EmailService;
import br.com.ctcore.mail.EmailTemplate;
import java.time.Clock;
import java.time.Duration;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Pattern;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

/** RF-PNL-11: a equipe da plataforma, convidada e desativada só pelo Dono. A auditoria não tem organização. */
@Service
public class PlatformTeam {
    public record Member(UUID accountId, String name, String email, String role, boolean twoFactor, OffsetDateTime lastAccessAt) {}

    public record Input(String name, String email, String role) {}

    private record Account(UUID id, String status, boolean hasPassword) {}

    /** {@code code} nulo: a conta já tem senha e só recebe o aviso. */
    private record Invited(UUID id, String email, String code) {}

    private static final Pattern EMAIL = Pattern.compile("[^@\\s]+@[^@\\s]+\\.[^@\\s]+");
    private static final Duration LINK_VALIDITY = Duration.ofDays(7);

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final PlatformStaff staff;
    private final SessionService sessions;
    private final AuditService audit;
    private final EmailService email;
    private final Clock clock;
    private final String baseUrl;
    private final TrustedComputers trusted;

    public PlatformTeam(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, PlatformStaff staff, SessionService sessions, AuditService audit,
            EmailService email, Clock clock, @Value("${ctcore.app.base-url}") String baseUrl, TrustedComputers trusted) {
        this.trusted = trusted;
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.staff = staff;
        this.sessions = sessions;
        this.audit = audit;
        this.email = email;
        this.clock = clock;
        this.baseUrl = baseUrl.replaceAll("/+$", "");
    }

    public List<Member> list(AccountPrincipal who) {
        staff.requireOwner(who);
        return jdbc.sql("select * from platform_staff_rows() order by lower(name), lower(email)")
                .query((rs, n) -> new Member(rs.getObject(1, UUID.class), rs.getString(2), rs.getString(3), rs.getString(4), rs.getBoolean(5),
                        rs.getObject(6, OffsetDateTime.class)))
                .list();
    }

    public UUID invite(AccountPrincipal who, Input input) {
        staff.requireOwner(who);
        String name = input.name() == null ? "" : input.name().strip();
        if (name.isEmpty() || name.length() > 120) throw new ApiValidationException("name", "de 1 a 120 caracteres");
        String address = input.email() == null ? "" : input.email().strip();
        if (address.length() > 254 || !EMAIL.matcher(address).matches()) throw new ApiValidationException("email", "e-mail inválido");
        String role = input.role();
        if (!"OWNER".equals(role) && !"SUPPORT".equals(role)) throw new ApiValidationException("role", "valor inválido");

        Invited invited = transactions.provision(null, () -> {
            lockedOwner(who);
            Account account = jdbc.sql("select id, status, password_hash is not null from account where lower(email) = lower(:e)").param("e", address)
                    .query((rs, n) -> new Account(rs.getObject(1, UUID.class), rs.getString(2), rs.getBoolean(3))).optional().orElse(null);
            UUID id;
            if (account == null) {
                id = jdbc.sql("insert into account (email, name, status) values (:e, :n, 'ACTIVE') returning id").param("e", address).param("n", name)
                        .query(UUID.class).single();
                scope(id);
            } else {
                id = account.id();
                scope(id);
                // RN-ACE-31: the staff has no trusted computer. A refusal below undoes it.
                trusted.revokeAll(id);
                // RN-PNL-10: conta da equipe não tem vínculo com organização.
                if (account.status().equals("DEACTIVATED")
                        || jdbc.sql("select count(*) from account_link where account_id = :a and status in ('ACTIVE', 'PENDING')").param("a", id)
                                .query(Integer.class).single() > 0) {
                    throw new ApiValidationException("email", "este e-mail não pode entrar na equipe");
                }
                if (staff.role(id).isPresent()) throw new ApiStatusException(ErrorCode.CONFLICT);
                jdbc.sql("update account set status = 'ACTIVE' where id = :a and status = 'INVITED'").param("a", id).update();
            }
            jdbc.sql("insert into platform_staff (account_id, role) values (:a, :r) on conflict (account_id) do update set role = :r, active = true")
                    .param("a", id).param("r", role).update();
            String code = account != null && account.hasPassword() ? null : passwordLink(id);
            audit.record(new AuditEntry(staff.actor(who), "platform_staff.invited", "platform_staff", id.toString(), null, null, Map.of("role", role), null, null));
            return new Invited(id, address, code);
        });

        if (invited.code() == null) {
            email.send(invited.email(), EmailTemplate.PLATFORM_ADDED, baseUrl + "/entrar");
        } else {
            email.send(invited.email(), EmailTemplate.PLATFORM_INVITE, baseUrl + "/redefinir-senha/" + invited.code());
        }
        return invited.id();
    }

    /** Tira o acesso na hora (RF-PNL-11): sessões e links de senha abertos. */
    public void deactivate(AccountPrincipal who, UUID id) {
        staff.requireOwner(who);
        transactions.provision(null, () -> {
            lockedOwner(who);
            if (id.equals(who.accountId())) throw new ApiStatusException(ErrorCode.CONFLICT);
            String role = staff.role(id).orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND));
            jdbc.sql("update platform_staff set active = false where account_id = :a").param("a", id).update();
            scope(id);
            sessions.endAll(id, null);
            cancelLinks(id);
            audit.record(new AuditEntry(staff.actor(who), "platform_staff.deactivated", "platform_staff", id.toString(), null, null, Map.of("role", role), null, null));
            return null;
        });
    }

    /**
     * A trava do primeiro Dono ({@link FirstOwnerBootstrap}) e o papel conferido de novo dentro dela: dois Donos se desativando ao mesmo tempo
     * não deixam a plataforma sem Dono.
     */
    private void lockedOwner(AccountPrincipal who) {
        jdbc.sql("select pg_advisory_xact_lock(hashtext('platform.first_owner'))").query().singleRow();
        staff.requireOwner(who);
    }

    /** Escopo lido pela row-level security de account_link e das tabelas da conta. */
    private void scope(UUID account) {
        jdbc.sql("select set_config('app.account_id', :a, true)").param("a", account.toString()).query().singleRow();
    }

    private OffsetDateTime now() {
        return OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC);
    }

    private void cancelLinks(UUID account) {
        jdbc.sql("update password_reset set canceled_at = :now where account_id = :a and used_at is null and canceled_at is null")
                .param("now", now()).param("a", account).update();
    }

    private String passwordLink(UUID account) {
        cancelLinks(account);
        String code = Codes.random();
        jdbc.sql("insert into password_reset (account_id, code_hash, expires_at, created_at) values (:a, :h, :exp, :now)")
                .param("a", account).param("h", Codes.hash(code)).param("exp", now().plus(LINK_VALIDITY)).param("now", now()).update();
        return code;
    }
}
