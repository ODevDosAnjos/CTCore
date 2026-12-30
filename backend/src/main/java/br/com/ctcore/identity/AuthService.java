package br.com.ctcore.identity;

import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.identity.IdentityException.Code;
import br.com.ctcore.identity.LoginAttempts.Result;
import br.com.ctcore.integration.ChallengeVerifier;
import java.time.Clock;
import java.time.Duration;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.Locale;
import java.util.UUID;
import java.util.function.BooleanSupplier;
import java.util.function.Function;
import org.springframework.context.MessageSource;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;

/** Login by password (RN-ACE-10 to RN-ACE-12) and by the code by e-mail (RN-ACE-30), password recovery (RN-ACE-14) and change (RN-ACE-20). */
@Service
public class AuthService {
    static final Duration RESET_VALIDITY = Duration.ofHours(1);
    static final Duration TICKET_VALIDITY = Duration.ofMinutes(5);
    static final int TICKET_MAX_FAILURES = 5;

    private record Found(UUID id, String email, String hash, String status) {}

    private final JdbcClient jdbc;
    private final AccountTransactions accountTx;
    private final LoginAttempts attempts;
    private final ChallengeVerifier challenge;
    private final PasswordEncoder encoder;
    private final PasswordPolicy policy;
    private final SessionService sessions;
    private final InviteService invites;
    private final AccountMailer mailer;
    private final AccountAudit audit;
    private final MessageSource messages;
    private final TwoFactorService twoFactor;
    private final TrustedComputers trusted;
    private final LoginCodes codes;
    private final LoginCodeQueue codeQueue;
    private final Clock clock;
    /** Hash of nothing: the login runs Argon2 against it when the account does not exist, so time does not tell. */
    private final String fakeHash;

    public AuthService(@Lazy JdbcClient jdbc, @Lazy AccountTransactions accountTx, LoginAttempts attempts,
            ChallengeVerifier challenge, PasswordEncoder encoder, PasswordPolicy policy, SessionService sessions,
            InviteService invites, AccountMailer mailer, AccountAudit audit, MessageSource messages, TwoFactorService twoFactor,
            TrustedComputers trusted, LoginCodes codes, LoginCodeQueue codeQueue, Clock clock) {
        this.codes = codes;
        this.codeQueue = codeQueue;
        this.trusted = trusted;
        this.twoFactor = twoFactor;
        this.jdbc = jdbc;
        this.accountTx = accountTx;
        this.attempts = attempts;
        this.challenge = challenge;
        this.encoder = encoder;
        this.policy = policy;
        this.sessions = sessions;
        this.invites = invites;
        this.mailer = mailer;
        this.audit = audit;
        this.messages = messages;
        this.clock = clock;
        this.fakeHash = encoder.encode(Codes.random());
    }

    private OffsetDateTime now() {
        return OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC);
    }

    private Found find(String email) {
        return jdbc.sql("select id, email, password_hash, status from account where lower(email) = lower(:e)")
                .param("e", email.strip())
                .query((rs, n) -> new Found(rs.getObject(1, UUID.class), rs.getString(2), rs.getString(3), rs.getString(4)))
                .optional().orElse(null);
    }

    private void requireChallenge(String email, String ip, String token) {
        if (!challenge.verify(token)) {
            attempts.record(email, ip, Result.CHALLENGE_FAILED);
            throw new IdentityException(Code.CHALLENGE_FAILED, null);
        }
    }

    private static void requireStrong(PasswordPolicy policy, String password) {
        var violation = policy.check(password);
        if (violation != null) {
            throw new IdentityException(violation == PasswordPolicy.Violation.LEAKED ? Code.PASSWORD_LEAKED : Code.PASSWORD_WEAK, null);
        }
    }

    /** One answer for every failure: wrong password, unknown e-mail, pending invite, deactivated account. */
    public LoginOutcome login(String email, String password, String challengeToken, Function<UUID, String> trustedCode, String ip,
            String device) {
        requireChallenge(email, ip, challengeToken);
        requireUnlocked(email, ip, device);
        Found account = find(email);
        boolean usable = account != null && account.hash() != null && account.status().equals("ACTIVE");
        boolean matches = encoder.matches(password, usable ? account.hash() : fakeHash);
        if (!usable || !matches) {
            attempts.record(email, ip, device, Result.WRONG_PASSWORD);
            throw new IdentityException(Code.INVALID_CREDENTIALS, null);
        }
        return open(account.id(), email, account.hash(), trustedCode, ip, device, () -> true);
    }

    /** RN-ACE-10: a locked e-mail or IP gets no further, with when it ends; the same for any e-mail. */
    private void requireUnlocked(String email, String ip, String device) {
        var status = attempts.check(email, ip);
        if (status != LoginAttempts.Status.OPEN) {
            String retryAt = attempts.releaseAt(status, email, ip).toString();
            attempts.record(email, ip, device, status == LoginAttempts.Status.EMAIL_LOCKED ? Result.LOCKED : Result.IP_LIMITED);
            throw new IdentityException(Code.TOO_MANY_REQUESTS, retryAt);
        }
    }

    /**
     * RN-ACE-30: asks for a code by e-mail. Nothing here reads the account: the answer and its time are the same for any e-mail, and all
     * that depends on the account goes to {@link LoginCodeQueue}.
     */
    public void requestLoginCode(String email, String challengeToken, String ip, String device) {
        requireChallenge(email, ip, challengeToken);
        requireUnlocked(email, ip, device);
        if (!codes.acceptRequest(email, ip)) {
            throw new IdentityException(Code.TOO_MANY_REQUESTS, null);
        }
        codeQueue.submit(() -> sendLoginCode(email, ip));
    }

    /** The part of the request that reads the account; runs off the request. */
    private void sendLoginCode(String email, String ip) {
        Found account = find(email);
        if (account == null || account.status().equals("DEACTIVATED")) {
            return;
        }
        if (account.status().equals("INVITED")) {
            invites.resendToAccount(account.id(), account.email());
            return;
        }
        String code = LoginCodes.digits();
        // Hashed before the account is locked: Argon2 takes long, and the logins of the account would wait for it.
        if (codes.issue(account.id(), encoder.encode(code))) {
            audit.record(account.id(), new AuditActor(AuditActor.Type.ACCOUNT, account.id(), null), ip, "account.login_code_requested");
            mailer.loginCode(account.email(), code);
        } else {
            mailer.loginCodeUsePassword(account.email());
        }
    }

    /**
     * RN-ACE-30: the way in with the code by e-mail. One answer for wrong, expired, used, canceled and unknown; the errors count in the
     * lock of the e-mail. With two-step on it asks the authenticator, on a trusted computer too.
     */
    public LoginOutcome loginWithCode(String email, String code, String ip, String device) {
        requireUnlocked(email, ip, device);
        Found account = find(email);
        // Without an account the same work runs, against an id and a hash of nothing, so time does not tell.
        UUID accountId = account == null ? UUID.randomUUID() : account.id();
        LoginCodes.Attempt attempt = codes.reserve(accountId).orElse(null);
        boolean matches = encoder.matches(code, attempt == null ? fakeHash : attempt.hash());
        if (attempt == null || !matches) {
            attempts.record(email, ip, device, Result.WRONG_EMAIL_CODE);
            if (attempt != null && attempt.number() >= LoginCodes.MAX_FAILURES) {
                codes.cancel(accountId, attempt.id());
            }
            throw new IdentityException(Code.INVALID_LOGIN_CODE, null);
        }
        // null: no password was proved now, so the trusted computer does not count and the authenticator is asked (RN-ACE-30, RN-ACE-31).
        LoginOutcome outcome = open(accountId, email, null, null, ip, device, () -> codes.consume(accountId, attempt.id()));
        if (outcome.session() == null && outcome.ticket() == null) {
            throw new IdentityException(Code.INVALID_LOGIN_CODE, null);
        }
        audit.record(accountId, new AuditActor(AuditActor.Type.ACCOUNT, accountId, null), ip, "account.login_code_used");
        return outcome;
    }

    /**
     * RN-ACE-17: the one door to a session once the password or the link was right. With two-step on it opens a session only on a trusted
     * computer (RN-ACE-31); otherwise only the ticket of the second step, and no SUCCESS (it would reset the failure streak the code
     * attempts feed). {@code provenHash}: the hash the password matched; null when the caller has just set or checked it.
     * {@code trustedCode}: how to read this browser's code for the account; null when no password was proved now, and then the code is
     * always asked: after a new password by the link, and for any way in without a password (the e-mail code of issue 1286 passes null).
     * {@code proof}: what still has to hold inside the transaction that opens the session or the ticket, with the account locked; when
     * false, nothing opens and the outcome comes with neither.
     */
    private LoginOutcome open(UUID accountId, String email, String provenHash, Function<UUID, String> trustedCode, String ip, String device,
            BooleanSupplier proof) {
        if (twoFactor.enabled(accountId)) {
            String code = trustedCode == null ? null : trustedCode.apply(accountId);
            if (code != null) {
                SessionService.Created session = sessions.createAfterCode(accountId, provenHash, ip, device, () -> {
                    if (!proof.getAsBoolean() || !trusted.use(accountId, code)) {
                        return false;
                    }
                    attempts.record(email, ip, Result.SUCCESS);
                    return true;
                });
                if (session != null) {
                    audit.record(accountId, new AuditActor(AuditActor.Type.ACCOUNT, accountId, null), ip, "account.trusted_computer_used");
                    return new LoginOutcome(session, null, 0, false);
                }
            }
            return new LoginOutcome(null, newTicket(accountId, provenHash, proof), twoFactor.backupCodesRemaining(accountId), trusted.allowed(accountId));
        }
        // The two-step may have been turned off, and the password with it, while this one was being checked (RN-ACE-18): create() has the last word.
        if (provenHash != null && jdbc.sql("select count(*) from account where id = :a and password_hash = :h").param("a", accountId).param("h", provenHash)
                .query(Integer.class).single() == 0) {
            attempts.record(email, ip, device, Result.WRONG_PASSWORD);
            throw new IdentityException(Code.INVALID_CREDENTIALS, null);
        }
        SessionService.Created session = sessions.create(accountId, provenHash, ip, device, () -> {
            if (!proof.getAsBoolean()) {
                return false;
            }
            attempts.record(email, ip, Result.SUCCESS);
            return true;
        });
        return new LoginOutcome(session, null, 0, false);
    }

    /** Accepts the invite (RN-ACE-07) and enters through the same door as the login. */
    public LoginOutcome acceptInvite(String code, String password, Function<UUID, String> trustedCode, String ip, String device) {
        var accepted = invites.accept(code, password, ip);
        // No hash to check again: whatever replaces a password also ends the trust, so a trusted computer no longer counts.
        return open(accepted.accountId(), accepted.email(), null, trustedCode, ip, device, () -> true);
    }

    /**
     * Either a session or, when the account has two-step on, a ticket for the second step (RN-ACE-17). {@code canTrustComputer}: whether
     * the code screen may offer to trust this computer (RN-ACE-31).
     */
    public record LoginOutcome(SessionService.Created session, String ticket, int backupCodesRemaining, boolean canTrustComputer) {}

    /** Null when the proof does not hold. */
    private String newTicket(UUID accountId, String provenHash, BooleanSupplier proof) {
        String ticket = Codes.random();
        return accountTx.forAccount(accountId, () -> {
            // The password may have been replaced while this one was being checked: no ticket is left behind the event that burnt the others.
            if (provenHash != null && jdbc.sql("select id from account where id = :a and password_hash = :h for no key update").param("a", accountId)
                    .param("h", provenHash).query(UUID.class).optional().isEmpty()) {
                throw new IdentityException(Code.INVALID_CREDENTIALS, null);
            }
            trusted.lock(accountId); // the account is always the first lock
            if (!proof.getAsBoolean()) {
                return null;
            }
            jdbc.sql("insert into login_ticket (account_id, token_hash, expires_at, created_at) values (:a, :h, :exp, :now)")
                    .param("a", accountId).param("h", Codes.hash(ticket)).param("exp", now().plus(TICKET_VALIDITY)).param("now", now())
                    .update();
            return ticket;
        });
    }

    /** The session of the second step and, when the person asked to trust the computer, the new code of this browser. */
    public record SecondFactor(SessionService.Created session, String trustedCode) {}

    private record Ticket(UUID id, UUID accountId, String email, boolean usable, int failed) {}

    /** Second step: the ticket plus a TOTP or backup code. One answer for wrong, used or expired code (R6). */
    public SecondFactor loginSecondFactor(String ticketValue, String code, boolean trustComputer, Function<UUID, String> trustedCode, String ip,
            String device) {
        String hash = Codes.hash(ticketValue);
        Ticket ticket = accountTx.forInvite(hash, () -> jdbc.sql(
                "select t.id, t.account_id, a.email, (t.used_at is null and t.expires_at > :now and a.status = 'ACTIVE'), t.failed_attempts "
                + "from login_ticket t join account a on a.id = t.account_id where t.token_hash = :h")
                .param("now", now()).param("h", hash)
                .query((rs, n) -> new Ticket(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class), rs.getString(3),
                        rs.getBoolean(4), rs.getInt(5)))
                .optional().orElse(null));
        String email = ticket == null ? "" : ticket.email();
        switch (attempts.check(email, ip)) {
            case EMAIL_LOCKED -> {
                attempts.record(email, ip, device, Result.LOCKED);
                throw new IdentityException(Code.TOO_MANY_REQUESTS, null);
            }
            case IP_LIMITED -> {
                attempts.record(email, ip, device, Result.IP_LIMITED);
                throw new IdentityException(Code.TOO_MANY_REQUESTS, null);
            }
            default -> { }
        }
        if (ticket == null || !ticket.usable()) {
            throw new IdentityException(Code.TWO_FACTOR_TICKET_INVALID, null);
        }
        if (!twoFactor.verify(ticket.accountId(), code, ip)) {
            attempts.record(email, ip, device, Result.WRONG_CODE);
            accountTx.forAccount(ticket.accountId(), () -> jdbc.sql(
                    "update login_ticket set failed_attempts = failed_attempts + 1, "
                    + "used_at = case when failed_attempts + 1 >= :max then :now else used_at end where id = :id")
                    .param("max", TICKET_MAX_FAILURES).param("now", now()).param("id", ticket.id()).update());
            throw new IdentityException(Code.INVALID_TWO_FACTOR_CODE, null);
        }
        String[] trustedNow = {null};
        // The ticket is spent, the session saved and the computer trusted in one transaction, with the account locked: a change of
        // password or of the two-step either burnt the ticket before, or finds the session and the trust and ends them.
        SessionService.Created session = sessions.createAfterCode(ticket.accountId(), null, ip, device, () -> {
            if (jdbc.sql("update login_ticket set used_at = :now where id = :id and used_at is null and expires_at > :now")
                    .param("now", now()).param("id", ticket.id()).update() == 0) {
                throw new IdentityException(Code.TWO_FACTOR_TICKET_INVALID, null);
            }
            attempts.record(email, ip, Result.SUCCESS);
            if (trustComputer) {
                trustedNow[0] = trusted.trust(ticket.accountId(), trustedCode.apply(ticket.accountId()), device).orElse(null);
            }
            return true;
        });
        if (trustedNow[0] != null) {
            audit.record(ticket.accountId(), new AuditActor(AuditActor.Type.ACCOUNT, ticket.accountId(), null), ip, "account.computer_trusted");
        }
        return new SecondFactor(session, trustedNow[0]);
    }

    /** Same silent outcome for any e-mail (RN-ACE-11); only the work behind differs. */
    public void requestReset(String email, String challengeToken, String ip) {
        requireChallenge(email, ip, challengeToken);
        if (attempts.resetLimited(email, ip)) {
            throw new IdentityException(Code.TOO_MANY_REQUESTS, null);
        }
        attempts.record(email, ip, Result.RESET_REQUEST);
        Found account = find(email);
        if (account == null || account.status().equals("DEACTIVATED")) {
            return;
        }
        if (account.status().equals("INVITED")) {
            invites.resendToAccount(account.id(), account.email());
            return;
        }
        String code = Codes.random();
        accountTx.forAccount(account.id(), () -> {
            jdbc.sql("update password_reset set canceled_at = :now where account_id = :a and used_at is null and canceled_at is null")
                    .param("now", now()).param("a", account.id()).update();
            jdbc.sql("insert into password_reset (account_id, code_hash, expires_at, created_at) values (:a, :h, :exp, :now)")
                    .param("a", account.id()).param("h", Codes.hash(code)).param("exp", now().plus(RESET_VALIDITY))
                    .param("now", now()).update();
            return null;
        });
        mailer.passwordReset(account.email(), code);
    }

    /** Uses the link: weak password does not consume it; success ends every session. Entering still goes through {@link #open} (RN-ACE-14). */
    public LoginOutcome reset(String code, String password, String ip, String device) {
        var row = jdbc.sql("select r.id, r.account_id, a.email, a.status, r.expires_at, r.used_at, r.canceled_at "
                + "from password_reset r join account a on a.id = r.account_id where r.code_hash = :h").param("h", Codes.hash(code))
                .query((rs, n) -> new Object[]{rs.getObject(1, UUID.class), rs.getObject(2, UUID.class), rs.getString(3),
                        rs.getString(4), rs.getObject(5, OffsetDateTime.class), rs.getObject(6, OffsetDateTime.class),
                        rs.getObject(7, OffsetDateTime.class)})
                .optional().orElseThrow(() -> new IdentityException(Code.RESET_INVALID, null));
        UUID id = (UUID) row[0], accountId = (UUID) row[1];
        if (row[5] != null || row[6] != null || !((OffsetDateTime) row[4]).isAfter(now()) || !row[3].equals("ACTIVE")) {
            throw new IdentityException(Code.RESET_INVALID, null);
        }
        requireStrong(policy, password);
        String hash = encoder.encode(password);
        accountTx.forAccount(accountId, () -> {
            trusted.lock(accountId); // RN-ACE-31: the account is always the first lock
            if (jdbc.sql("update password_reset set used_at = :now where id = :id and used_at is null and canceled_at is null and expires_at > :now")
                    .param("now", now()).param("id", id).update() == 0) {
                throw new IdentityException(Code.RESET_INVALID, null);
            }
            jdbc.sql("update password_reset set canceled_at = :now where account_id = :a and used_at is null and canceled_at is null")
                    .param("now", now()).param("a", accountId).update();
            jdbc.sql("update account set password_hash = :h, password_changed_at = now() where id = :a").param("h", hash).param("a", accountId).update();
            sessions.endAll(accountId, null);
            return null;
        });
        audit.record(accountId, new AuditActor(AuditActor.Type.ACCOUNT, accountId, null), ip,
                "account.password_reset", "account.sessions_ended");
        String email = (String) row[2];
        mailer.passwordChanged(email);
        // null: the new password just ended every trusted computer, and the code is asked (the screen may trust again from here).
        LoginOutcome outcome = open(accountId, email, null, null, ip, device, () -> true);
        if (outcome.ticket() != null) {
            attempts.passwordReplaced(email, ip);
        }
        return outcome;
    }

    /** Logged-in change: needs the current password, keeps this session and ends the others. */
    public void change(UUID accountId, UUID keepSession, String current, String next, String ip) {
        Found account = jdbc.sql("select id, email, password_hash, status from account where id = :a").param("a", accountId)
                .query((rs, n) -> new Found(rs.getObject(1, UUID.class), rs.getString(2), rs.getString(3), rs.getString(4)))
                .single();
        // RN-ACE-10 (D3): a wrong current password feeds the same lock as the login, so a stolen session cannot guess it.
        switch (attempts.check(account.email(), ip)) {
            case EMAIL_LOCKED -> {
                attempts.record(account.email(), ip, Result.LOCKED);
                throw new IdentityException(Code.TOO_MANY_REQUESTS, null);
            }
            case IP_LIMITED -> {
                attempts.record(account.email(), ip, Result.IP_LIMITED);
                throw new IdentityException(Code.TOO_MANY_REQUESTS, null);
            }
            default -> { }
        }
        if (account.hash() == null || !encoder.matches(current, account.hash())) {
            attempts.record(account.email(), ip, Result.WRONG_PASSWORD);
            throw new ApiValidationException("currentPassword",
                    messages.getMessage("auth.password.current-wrong", null, Locale.forLanguageTag("pt-BR")));
        }
        attempts.record(account.email(), ip, Result.SUCCESS);
        requireStrong(policy, next);
        String hash = encoder.encode(next);
        accountTx.forAccount(accountId, () -> {
            jdbc.sql("update account set password_hash = :h, password_changed_at = now() where id = :a").param("h", hash).param("a", accountId).update();
            sessions.endAll(accountId, keepSession);
            return null;
        });
        audit.record(accountId, new AuditActor(AuditActor.Type.ACCOUNT, accountId, null), ip,
                "account.password_changed", "account.sessions_ended");
        mailer.passwordChanged(account.email());
    }
}
