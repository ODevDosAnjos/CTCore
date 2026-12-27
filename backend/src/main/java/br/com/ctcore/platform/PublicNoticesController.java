package br.com.ctcore.platform;

import br.com.ctcore.identity.AccountPrincipal;
import java.util.List;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/** RF-PNL-08 (R5, R8): o que a plataforma publica para a gestão (avisos no ar e notas de versão). Fora de {@code /platform/}, que é só da equipe; o perfil é conferido nos serviços. */
@RestController
class PublicNoticesController {
    private final PlatformNotices notices;
    private final PlatformReleaseNotes releaseNotes;

    PublicNoticesController(PlatformNotices notices, PlatformReleaseNotes releaseNotes) {
        this.notices = notices;
        this.releaseNotes = releaseNotes;
    }

    @GetMapping("/api/v1/notices/active")
    List<PlatformNotices.Active> active(@AuthenticationPrincipal AccountPrincipal who) {
        return notices.active(who);
    }

    @GetMapping("/api/v1/release-notes")
    List<PlatformReleaseNotes.Note> releaseNotes(@AuthenticationPrincipal AccountPrincipal who) {
        return releaseNotes.published(who);
    }
}
