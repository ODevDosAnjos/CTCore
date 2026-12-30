package br.com.ctcore.identity;

import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import java.util.UUID;
import java.util.regex.Pattern;
import org.springframework.http.ResponseCookie;
import org.springframework.web.util.WebUtils;

/**
 * RN-ACE-31: the code of the trusted browser, one cookie per account so that two accounts of the same browser do not replace each other.
 * HttpOnly, Secure, SameSite=Strict and sent only to the access routes. The server, not the Max-Age, decides when it ends.
 */
final class TrustedComputerCookie {
    private static final String PATH = "/api/v1/auth";
    private static final Pattern CODE = Pattern.compile("[A-Za-z0-9_-]{43}");

    private TrustedComputerCookie() {}

    static String name(UUID accountId) {
        return "TRUSTED_" + Codes.hash("trusted-computer:" + accountId).substring(0, 16);
    }

    /** The shape of a code of {@link Codes#random}; anything else is as if there were no cookie. */
    static boolean wellFormed(String code) {
        return code != null && CODE.matcher(code).matches();
    }

    /** The code this browser holds for the account, or null. */
    static String read(HttpServletRequest request, UUID accountId) {
        Cookie cookie = WebUtils.getCookie(request, name(accountId));
        return cookie != null && wellFormed(cookie.getValue()) ? cookie.getValue() : null;
    }

    static ResponseCookie create(UUID accountId, String code) {
        return base(accountId, code).maxAge(TrustedComputers.VALIDITY).build();
    }

    static ResponseCookie clear(UUID accountId) {
        return base(accountId, "").maxAge(0).build();
    }

    private static ResponseCookie.ResponseCookieBuilder base(UUID accountId, String value) {
        return ResponseCookie.from(name(accountId), value).httpOnly(true).secure(true).sameSite("Strict").path(PATH);
    }
}
