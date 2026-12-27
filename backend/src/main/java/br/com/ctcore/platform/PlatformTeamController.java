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
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** RF-PNL-11: equipe da plataforma (só o Dono). */
@RestController
@RequestMapping("/api/v1/platform/staff")
class PlatformTeamController {
    private final PlatformTeam team;

    PlatformTeamController(PlatformTeam team) {
        this.team = team;
    }

    @GetMapping
    List<PlatformTeam.Member> list(@AuthenticationPrincipal AccountPrincipal who) {
        return team.list(who);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    Map<String, UUID> invite(@AuthenticationPrincipal AccountPrincipal who, @RequestBody PlatformTeam.Input input) {
        return Map.of("id", team.invite(who, input));
    }

    @PostMapping("/{id}/deactivation")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void deactivate(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id) {
        team.deactivate(who, id);
    }
}
