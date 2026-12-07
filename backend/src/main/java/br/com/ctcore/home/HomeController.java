package br.com.ctcore.home;

import br.com.ctcore.identity.AccountPrincipal;
import java.util.UUID;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
class HomeController {
    private final CoordinatorHome coordinator;

    HomeController(CoordinatorHome coordinator) {
        this.coordinator = coordinator;
    }

    // RF-INI-01
    @GetMapping("/api/v1/home/coordinator")
    CoordinatorHome.View coordinator(@AuthenticationPrincipal AccountPrincipal who, @RequestParam(required = false) UUID unitId) {
        return coordinator.read(who, unitId);
    }
}
