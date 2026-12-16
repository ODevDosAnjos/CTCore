package br.com.ctcore.platform;

import br.com.ctcore.identity.AccountPrincipal;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
class PlatformOrganizationsController {
    private final PlatformOrganizations organizations;

    PlatformOrganizationsController(PlatformOrganizations organizations) {
        this.organizations = organizations;
    }

    // RF-PNL-02
    @GetMapping("/api/v1/platform/organizations")
    PlatformOrganizations.OrganizationList list(@AuthenticationPrincipal AccountPrincipal who, @RequestParam(required = false) String q,
            @RequestParam(required = false) String filter, @RequestParam(required = false) String sort,
            @RequestParam(required = false) Integer page, @RequestParam(required = false) Integer size) {
        return organizations.list(who, q, filter, sort, page, size);
    }
}
