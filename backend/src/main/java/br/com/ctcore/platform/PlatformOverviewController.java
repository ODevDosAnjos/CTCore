package br.com.ctcore.platform;

import br.com.ctcore.identity.AccountPrincipal;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
class PlatformOverviewController {
    private final PlatformOverview overview;

    PlatformOverviewController(PlatformOverview overview) {
        this.overview = overview;
    }

    // RF-PNL-01
    @GetMapping("/api/v1/platform/overview")
    PlatformOverview.View overview(@AuthenticationPrincipal AccountPrincipal who) {
        return overview.read(who);
    }
}
