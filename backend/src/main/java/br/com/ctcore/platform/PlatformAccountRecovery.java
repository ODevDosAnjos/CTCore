package br.com.ctcore.platform;

import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.identity.AccountAudit;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.AccountTransactions;
import br.com.ctcore.identity.Codes;
import br.com.ctcore.identity.CriticalAction;
import br.com.ctcore.identity.CriticalActionGuard;
import br.com.ctcore.identity.PlatformStaff;
import br.com.ctcore.identity.SessionService;
import br.com.ctcore.identity.TrustedComputers;
import br.com.ctcore.identity.TwoFactorService;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.mail.EmailService;
import br.com.ctcore.mail.EmailTemplate;
import br.com.ctcore.reason.Reasons;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Clock;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;

/**
 * RF-PNL-14, RN-ACE-18: o Dono da plataforma desliga as duas etapas de quem perdeu o celular e os códigos de reserva. A senha atual cai junto,
 * então a volta sempre passa pelo e-mail da conta. Do documento conferido fica só o tipo.
 */
@Service
public class PlatformAccountRecovery {
    public record LinkView(String organization, String role, String status) {}

    public record Account(UUID accountId, String name, String email, String status, boolean twoFactor, String staffRole, List<LinkView> links) {}

    public record Reset(String reason, String reasonText, String documentKind) {}

    private record Target(UUID id, String name, String email, String status) {}

    private static final Pattern EMAIL = Pattern.compile("[^@\\s]+@[^@\\s]+\\.[^@\\s]+");
    private static final Pattern DOCUMENT_NUMBER = Pattern.compile("\\d(?:[ ./-]?\\d){8,}");
    private static final Set<String> DOCUMENT_KINDS = Set.of("RG", "CNH", "PASSPORT");

    private final JdbcClient jdbc;
    private final AccountTransactions accountTx;
    private final OrganizationTransactions transactions;
    private final PlatformStaff staff;
    private final TwoFactorService twoFactor;
    private final SessionService sessions;
    private final CriticalActionGuard guard;
    private final PasswordEncoder encoder;
    private final AuditService audit;
    private final AccountAudit accountAudit;
    private final EmailService email;
    private final Clock clock;
    private final String baseUrl;
    private final TrustedComputers trusted;

    public PlatformAccountRecovery(@Lazy JdbcClient jdbc, @Lazy AccountTransactions accountTx, @Lazy OrganizationTransactions transactions, PlatformStaff staff,
            TwoFactorService twoFactor, SessionService sessions, CriticalActionGuard guard, PasswordEncoder encoder, AuditService audit, AccountAudit accountAudit,
            EmailService email, Clock clock, @Value("${ctcore.app.base-url}") String baseUrl, TrustedComputers trusted) {
        this.trusted = trusted;
        this.jdbc = jdbc;
        this.accountTx = accountTx;
        this.transactions = transactions;
        this.staff = staff;
        this.twoFactor = twoFactor;
        this.sessions = sessions;
        this.guard = guard;
        this.encoder = encoder;
        this.audit = audit;
        this.accountAudit = accountAudit;
        this.email = email;
        this.clock = clock;
        this.baseUrl = baseUrl.replaceAll("/+$", "");
    }

    /** Só o e-mail exato; mostra o mínimo para conferir quem pede (exceção da RN-PNL-01). */
    public Account lookup(AccountPrincipal who, String address, String ip) {
        staff.requireOwner(who);
        String e = address == null ? "" : address.strip();
        if (e.length() > 254 || !EMAIL.matcher(e).matches()) throw new ApiValidationException("email", "e-mail inválido");
        Target target = jdbc.sql("select id, name, email, status from account where lower(email) = lower(:e)").param("e", e).query(PlatformAccountRecovery::target).optional()
                .orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND));
        List<LinkView> links = accountTx.forAccount(target.id(), () -> jdbc.sql(
                "select o.name as organization, l.role, l.status from account_link l join organization o on o.id = l.organization_id "
                + "where l.account_id = :a and l.status in ('ACTIVE', 'PENDING') order by l.status, lower(o.name), l.role")
                .param("a", target.id()).query((rs, n) -> new LinkView(rs.getString(1), rs.getString(2), rs.getString(3))).list());
        transactions.provision(null, () -> {
            audit.record(new AuditEntry(staff.actor(who), "account.looked_up", "account", target.id().toString(), null, null, null, null, ip));
            return null;
        });
        return new Account(target.id(), target.name(), target.email(), target.status(), twoFactor.enabled(target.id()), staff.role(target.id()).orElse(null), links);
    }

    public void resetTwoFactor(AccountPrincipal who, UUID id, Reset body, String token, String ip) {
        staff.requireOwner(who);
        Reasons.Clean why = Reasons.validate(Reasons.Context.RESET_TWO_FACTOR, body.reason(), body.reasonText());
        if (why.text() != null && DOCUMENT_NUMBER.matcher(why.text()).find()) throw new ApiValidationException("reasonText", "sem número de documento");
        if (body.documentKind() == null || !DOCUMENT_KINDS.contains(body.documentKind())) throw new ApiValidationException("documentKind", "valor inválido");
        Target target = jdbc.sql("select id, name, email, status from account where id = :a").param("a", id).query(PlatformAccountRecovery::target).optional()
                .orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND));
        if (id.equals(who.accountId()) || !target.status().equals("ACTIVE") || !twoFactor.enabled(id)) throw new ApiStatusException(ErrorCode.CONFLICT);
        // Depois das recusas, para não gastar o token, e fora da transação da outra conta (o escopo é de uma conta por vez).
        guard.consume(who, CriticalAction.RESET_TWO_FACTOR, token);

        // Um hash que ninguém sabe, e não nulo: conta sem senha aceitaria a primeira pelo convite ou pelo cadastro.
        String unknown = encoder.encode(Codes.random());
        AuditActor actor = accountTx.forAccount(id, () -> transactions.provision(null, () -> {
            trusted.lock(id); // RN-ACE-31: the account is always the first lock
            jdbc.sql("update password_reset set canceled_at = :now where account_id = :a and used_at is null and canceled_at is null")
                    .param("now", now()).param("a", id).update();
            // Trava a linha: o segundo pedido ao mesmo tempo espera aqui e encontra as duas etapas já desligadas.
            int locked = jdbc.sql("update account set password_hash = :h where id = :a and status = 'ACTIVE'").param("h", unknown).param("a", id).update();
            if (locked == 0 || !twoFactor.enabled(id)) throw new ApiStatusException(ErrorCode.CONFLICT);
            twoFactor.erase(id);
            jdbc.sql("update login_ticket set used_at = :now where account_id = :a and used_at is null").param("now", now()).param("a", id).update();
            sessions.endAll(id, null);
            AuditActor owner = staff.actor(who);
            audit.record(AuditEntry.coded(owner, "account.two_factor_reset", "account", id.toString(), null, null, Map.of("documentKind", body.documentKind()), why, ip));
            return owner;
        }));

        email.send(target.email(), EmailTemplate.TWO_FACTOR_RESET, baseUrl + "/esqueci-senha");
        // A academia vê só que aconteceu: sem motivo, documento nem endereço de quem fez.
        accountAudit.record(id, actor, null, "account.two_factor_reset");
    }

    private static Target target(ResultSet rs, int row) throws SQLException {
        return new Target(rs.getObject(1, UUID.class), rs.getString(2), rs.getString(3), rs.getString(4));
    }

    private OffsetDateTime now() {
        return OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC);
    }
}
