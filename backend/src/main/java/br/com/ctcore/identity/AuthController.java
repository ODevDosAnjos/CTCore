package br.com.ctcore.identity;

import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.util.List;
import jakarta.validation.constraints.NotNull;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;
import org.springframework.context.MessageSource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.web.csrf.CsrfTokenRepository;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.util.WebUtils;

/** Account routes (RN-ACE-04: none of them creates an account). Public ones are listed in SecurityConfig. */
@RestController
@RequestMapping("/api/v1/auth")
class AuthController {
    record LoginRequest(@NotBlank String email, @NotBlank String password, String challengeToken) {}
    record TwoFactorLoginRequest(@NotBlank String ticket, @NotBlank String code, Boolean trustComputer) {}
    record AcceptRequest(@NotBlank String password) {}
    record ResetRequest(@NotBlank String email, String challengeToken) {}
    record LoginCodeRequest(@NotBlank @Size(max = 254) String email, String challengeToken) {}
    record LoginCodeBody(@NotBlank @Size(max = 254) String email, @NotBlank @Size(max = 20) String code) {}
    record ResetBody(@NotBlank String password) {}
    record ChangePassword(@NotBlank String currentPassword, @NotBlank String newPassword) {}
    record LinkRequest(@NotNull UUID linkId) {}
    record EmailChangeRequest(@NotBlank @Email @Size(max = 254) String newEmail, @NotBlank String password, String code) {}

    private final AuthService auth;
    private final SessionService sessions;
    private final InviteService invites;
    private final EmailChangeService emailChanges;
    private final MessageSource messages;
    private final EmailPreferences preferences;
    private final AccountActivity activity;
    private final CsrfTokenRepository csrf;
    private final TrustedComputers trusted;

    AuthController(AuthService auth, SessionService sessions, InviteService invites, EmailChangeService emailChanges,
            MessageSource messages, EmailPreferences preferences, AccountActivity activity, CsrfTokenRepository csrf, TrustedComputers trusted) {
        this.trusted = trusted;
        this.csrf = csrf;
        this.activity = activity;
        this.preferences = preferences;
        this.auth = auth;
        this.sessions = sessions;
        this.invites = invites;
        this.emailChanges = emailChanges;
        this.messages = messages;
    }

    private static String device(HttpServletRequest request) {
        String agent = request.getHeader(HttpHeaders.USER_AGENT);
        return agent == null || agent.length() <= 200 ? agent : agent.substring(0, 200);
    }

    private static AccountPrincipal require(AccountPrincipal principal) {
        if (principal == null) {
            throw new AccessDeniedException("Account session required");
        }
        return principal;
    }

    /**
     * A new XSRF-TOKEN when a session starts and when it ends: one planted before the login is worth nothing after it. Never in between (issue
     * 1198): a write sent together with a read would carry the old one and get a 403.
     */
    private void renewCsrf(HttpServletRequest request, HttpServletResponse response) {
        csrf.saveToken(csrf.generateToken(request), request, response);
    }

    /** 200 with the session view, the SESSION cookie and a new XSRF-TOKEN. */
    private ResponseEntity<SessionService.SessionView> started(SessionService.Created created, HttpServletRequest request, HttpServletResponse response) {
        renewCsrf(request, response);
        return ResponseEntity.ok().header(HttpHeaders.SET_COOKIE, SessionCookie.create(created.token(), created.persistent()).toString())
                .body(sessions.view(created.accountId(), created.activeLinkId()));
    }

    /** RN-ACE-31: read only after the password was right, when the account is known. */
    private static Function<UUID, String> trustedCode(HttpServletRequest request) {
        return accountId -> TrustedComputerCookie.read(request, accountId);
    }

    /** 200 with the session, or 200 {twoFactorRequired, ticket} when the account has two-step on (RN-ACE-17). */
    private ResponseEntity<?> answer(AuthService.LoginOutcome outcome, HttpServletRequest request, HttpServletResponse response) {
        if (outcome.ticket() != null) {
            return ResponseEntity.ok(Map.of("twoFactorRequired", true, "ticket", outcome.ticket(), "backupCodesRemaining", outcome.backupCodesRemaining(),
                    "canTrustComputer", outcome.canTrustComputer()));
        }
        return started(outcome.session(), request, response);
    }

    @PostMapping("/login")
    ResponseEntity<?> login(@Valid @RequestBody LoginRequest r, HttpServletRequest request, HttpServletResponse response) {
        return answer(auth.login(r.email(), r.password(), r.challengeToken(), trustedCode(request), request.getRemoteAddr(), device(request)),
                request, response);
    }

    @PostMapping("/login/two-factor")
    ResponseEntity<SessionService.SessionView> loginTwoFactor(@Valid @RequestBody TwoFactorLoginRequest r, HttpServletRequest request,
            HttpServletResponse response) {
        AuthService.SecondFactor entered = auth.loginSecondFactor(r.ticket(), r.code(), Boolean.TRUE.equals(r.trustComputer()), trustedCode(request),
                request.getRemoteAddr(), device(request));
        ResponseEntity<SessionService.SessionView> session = started(entered.session(), request, response);
        if (entered.trustedCode() == null) {
            return session;
        }
        // A copy: the headers of a built response are read-only, and this one gains a second Set-Cookie.
        HttpHeaders headers = new HttpHeaders();
        session.getHeaders().forEach((name, values) -> values.forEach(value -> headers.add(name, value)));
        headers.add(HttpHeaders.SET_COOKIE, TrustedComputerCookie.create(entered.session().accountId(), entered.trustedCode()).toString());
        return ResponseEntity.ok().headers(headers).body(session.getBody());
    }

    /** RN-ACE-30: the same phrase for any e-mail; the account is only read after the answer is on its way. */
    @PostMapping("/login/code/request")
    Map<String, String> requestLoginCode(@Valid @RequestBody LoginCodeRequest r, HttpServletRequest request) {
        auth.requestLoginCode(r.email(), r.challengeToken(), request.getRemoteAddr(), device(request));
        return Map.of("message", messages.getMessage("auth.login-code.requested", null, Locale.forLanguageTag("pt-BR")));
    }

    @PostMapping("/login/code")
    ResponseEntity<?> loginCode(@Valid @RequestBody LoginCodeBody r, HttpServletRequest request, HttpServletResponse response) {
        return answer(auth.loginWithCode(r.email(), r.code(), request.getRemoteAddr(), device(request)), request, response);
    }

    @PostMapping("/logout")
    ResponseEntity<Void> logout(@AuthenticationPrincipal AccountPrincipal principal, HttpServletRequest request, HttpServletResponse response) {
        sessions.end(require(principal).sessionId());
        renewCsrf(request, response); // new, not cleared: the login that comes next needs one
        return ResponseEntity.noContent().header(HttpHeaders.SET_COOKIE, SessionCookie.clear().toString()).build();
    }

    /** RN-ACE-19: the front reads this on opening and on coming back to the tab, so here the cookie gets its 30 days again (or loses them). */
    @GetMapping("/session")
    ResponseEntity<SessionService.SessionView> session(@AuthenticationPrincipal AccountPrincipal principal, HttpServletRequest request) {
        SessionService.SessionView view = sessions.view(require(principal));
        var answer = ResponseEntity.ok();
        Cookie sent = WebUtils.getCookie(request, SessionCookie.NAME);
        if (sent != null) {
            sessions.cookieRenewal(principal.accountId(), principal.sessionId())
                    .ifPresent(persistent -> answer.header(HttpHeaders.SET_COOKIE, SessionCookie.renew(sent.getValue(), persistent).toString()));
        }
        return answer.body(view);
    }

    @PutMapping("/session/link")
    SessionService.SessionView selectLink(@AuthenticationPrincipal AccountPrincipal principal, @Valid @RequestBody LinkRequest r,
            HttpServletRequest request) {
        sessions.selectLink(require(principal).accountId(), principal.sessionId(), r.linkId(), request.getRemoteAddr());
        return sessions.view(principal.accountId(), r.linkId());
    }

    @GetMapping("/invitations/{code}")
    InviteService.Info invitation(@PathVariable String code) {
        return invites.describe(code);
    }

    @PostMapping("/invitations/{code}/accept")
    ResponseEntity<?> accept(@PathVariable String code, @Valid @RequestBody AcceptRequest r, HttpServletRequest request,
            HttpServletResponse response) {
        return answer(auth.acceptInvite(code, r.password(), trustedCode(request), request.getRemoteAddr(), device(request)), request, response);
    }

    @PostMapping("/password-reset")
    Map<String, String> requestReset(@Valid @RequestBody ResetRequest r, HttpServletRequest request) {
        auth.requestReset(r.email(), r.challengeToken(), request.getRemoteAddr());
        return Map.of("message", messages.getMessage("auth.reset.requested", null, Locale.forLanguageTag("pt-BR")));
    }

    @PostMapping("/password-reset/{code}")
    ResponseEntity<?> reset(@PathVariable String code, @Valid @RequestBody ResetBody r, HttpServletRequest request,
            HttpServletResponse response) {
        return answer(auth.reset(code, r.password(), request.getRemoteAddr(), device(request)), request, response);
    }

    @PostMapping("/password")
    ResponseEntity<Void> changePassword(@AuthenticationPrincipal AccountPrincipal principal, @Valid @RequestBody ChangePassword r,
            HttpServletRequest request) {
        auth.change(require(principal).accountId(), principal.sessionId(), r.currentPassword(), r.newPassword(), request.getRemoteAddr());
        return ResponseEntity.noContent().build();
    }

    /** 202 whether or not the address belongs to someone else (RN-ACE-15, RN-ACE-11). */
    @PostMapping("/email-change")
    ResponseEntity<Void> requestEmailChange(@AuthenticationPrincipal AccountPrincipal principal,
            @Valid @RequestBody EmailChangeRequest r, HttpServletRequest request) {
        emailChanges.request(require(principal).accountId(), r.newEmail(), r.password(), r.code(), request.getRemoteAddr());
        return ResponseEntity.accepted().build();
    }

    @PostMapping("/email-change/{code}/confirm")
    ResponseEntity<Void> confirmEmailChange(@AuthenticationPrincipal AccountPrincipal principal, @PathVariable String code,
            HttpServletRequest request) {
        emailChanges.confirm(require(principal).accountId(), code, request.getRemoteAddr());
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/sessions")
    List<SessionService.SessionItem> listSessions(@AuthenticationPrincipal AccountPrincipal principal) {
        return sessions.list(require(principal).accountId(), principal.sessionId());
    }

    /** RN-ACE-25: the account's own accesses of the last 30 days; read only, no audit. */
    @GetMapping("/activity")
    List<AccountActivity.Item> listActivity(@AuthenticationPrincipal AccountPrincipal principal) {
        return activity.list(require(principal).accountId());
    }

    @DeleteMapping("/sessions/{id}")
    ResponseEntity<Void> endSession(@AuthenticationPrincipal AccountPrincipal principal, @PathVariable UUID id,
            HttpServletRequest request) {
        sessions.endOne(require(principal).accountId(), id, principal.sessionId(), request.getRemoteAddr());
        return ResponseEntity.noContent().build();
    }

    @DeleteMapping("/sessions")
    ResponseEntity<Void> endOtherSessions(@AuthenticationPrincipal AccountPrincipal principal, HttpServletRequest request) {
        sessions.endOthers(require(principal).accountId(), principal.sessionId(), request.getRemoteAddr());
        return ResponseEntity.noContent().build();
    }

    /** RN-ACE-31: the trusted computers of the own account; "current" is the one whose cookie came with the request. */
    @GetMapping("/trusted-computers")
    List<TrustedComputers.Item> listTrustedComputers(@AuthenticationPrincipal AccountPrincipal principal, HttpServletRequest request) {
        UUID account = require(principal).accountId();
        return trusted.list(account, TrustedComputerCookie.read(request, account));
    }

    /** Only takes access away, so no password nor code is asked and no session ends. */
    @DeleteMapping("/trusted-computers/{id}")
    ResponseEntity<Void> forgetTrustedComputer(@AuthenticationPrincipal AccountPrincipal principal, @PathVariable UUID id,
            HttpServletRequest request) {
        UUID account = require(principal).accountId();
        boolean here = trusted.forget(account, id, TrustedComputerCookie.read(request, account), request.getRemoteAddr());
        var answer = ResponseEntity.noContent();
        return (here ? answer.header(HttpHeaders.SET_COOKIE, TrustedComputerCookie.clear(account).toString()) : answer).build();
    }

    record EmailPreferencesRequest(Object announcements) {}

    /** RN-COM-13: only a portal link (student, guardian) reads and changes its own choice. */
    @GetMapping("/email-preferences")
    EmailPreferences.View emailPreferences(@AuthenticationPrincipal AccountPrincipal principal) {
        return preferences.get(require(principal));
    }

    @PutMapping("/email-preferences")
    EmailPreferences.View changeEmailPreferences(@AuthenticationPrincipal AccountPrincipal principal, @RequestBody EmailPreferencesRequest r,
            HttpServletRequest request) {
        require(principal);
        if (!(r.announcements() instanceof Boolean value)) {
            throw new br.com.ctcore.api.error.ApiStatusException(br.com.ctcore.api.error.ErrorCode.UNPROCESSABLE);
        }
        return preferences.set(principal, value, request.getRemoteAddr());
    }
}
