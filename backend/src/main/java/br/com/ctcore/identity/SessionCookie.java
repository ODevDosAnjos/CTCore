package br.com.ctcore.identity;

import org.springframework.http.ResponseCookie;

/**
 * Cookie SESSION: HttpOnly, Secure, SameSite=Lax. RN-ACE-19: the 30 days session outlives the browser ({@code persistent}); the 12 hours
 * one has no Max-Age. There is no "stay signed in" to choose.
 */
public final class SessionCookie {
    public static final String NAME = "SESSION";

    private SessionCookie() {}

    /** The cookie of a session that has just opened. */
    public static ResponseCookie create(String token, boolean persistent) {
        return of(token, persistent);
    }

    /** The same token again with another life; it opens nothing. */
    public static ResponseCookie renew(String token, boolean persistent) {
        return of(token, persistent);
    }

    private static ResponseCookie of(String token, boolean persistent) {
        return persistent ? base(token).maxAge(SessionService.LONG_IDLE).build() : base(token).build();
    }

    public static ResponseCookie clear() {
        return base("").maxAge(0).build();
    }

    private static ResponseCookie.ResponseCookieBuilder base(String value) {
        return ResponseCookie.from(NAME, value).httpOnly(true).secure(true).sameSite("Lax").path("/");
    }
}
