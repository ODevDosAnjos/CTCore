package br.com.ctcore.notification;

import br.com.ctcore.api.page.PageRequest;
import br.com.ctcore.identity.AccountPrincipal;
import jakarta.servlet.http.HttpServletRequest;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** RF-NOT-01, RN-NOT-08: {@code unitId} opcional filtra lista e contador pela unidade escolhida. O vínculo é sempre o ativo da sessão; marca uma (RN-NOT-07) ou todas; não há rota de apagar (D5, D7). */
@RestController
@RequestMapping("/api/v1/notifications")
class NotificationController {
    private final Notifications notifications;

    NotificationController(Notifications notifications) {
        this.notifications = notifications;
    }

    @GetMapping
    Notifications.Listing list(@AuthenticationPrincipal AccountPrincipal who, @RequestParam(required = false) String filter,
            @RequestParam(required = false) UUID unitId, @RequestParam(required = false) Integer page, @RequestParam(required = false) Integer size) {
        return notifications.list(who, filter, unitId, PageRequest.of(page, size, null, Set.of()));
    }

    @GetMapping("/unread-count")
    Map<String, Long> unreadCount(@AuthenticationPrincipal AccountPrincipal who, @RequestParam(required = false) UUID unitId) {
        return Map.of("count", notifications.unreadCount(who, unitId));
    }

    @PostMapping("/read-all")
    Map<String, Integer> readAll(@AuthenticationPrincipal AccountPrincipal who, HttpServletRequest request) {
        return Map.of("changed", notifications.readAll(who, request.getRemoteAddr()));
    }

    @PostMapping("/{id}/read")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void read(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id, HttpServletRequest request) {
        notifications.markRead(who, id, request.getRemoteAddr());
    }

    @GetMapping("/preferences")
    Notifications.Preferences preferences(@AuthenticationPrincipal AccountPrincipal who) {
        return notifications.preferences(who);
    }

    @PutMapping("/preferences")
    Notifications.Preferences setPreferences(@AuthenticationPrincipal AccountPrincipal who, @RequestBody Map<String, Object> body, HttpServletRequest request) {
        return notifications.setReceiveAll(who, body.get("receiveAll"), request.getRemoteAddr());
    }
}
