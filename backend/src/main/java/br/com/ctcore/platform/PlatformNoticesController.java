package br.com.ctcore.platform;

import br.com.ctcore.identity.AccountPrincipal;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** RF-PNL-08: avisos da plataforma (só o Dono). */
@RestController
@RequestMapping("/api/v1/platform/notices")
class PlatformNoticesController {
    private final PlatformNotices notices;

    PlatformNoticesController(PlatformNotices notices) {
        this.notices = notices;
    }

    @GetMapping
    List<PlatformNotices.Notice> list(@AuthenticationPrincipal AccountPrincipal who) {
        return notices.list(who);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    Map<String, UUID> create(@AuthenticationPrincipal AccountPrincipal who, @RequestBody PlatformNotices.Body body) {
        return Map.of("id", notices.create(who, body));
    }

    @PutMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void update(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id, @RequestBody PlatformNotices.Body body) {
        notices.update(who, id, body);
    }

    @PostMapping("/{id}/end")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void end(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id) {
        notices.end(who, id);
    }
}
