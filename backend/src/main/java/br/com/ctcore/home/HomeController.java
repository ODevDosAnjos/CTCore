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
    private final AdministratorHome administrator;
    private final TeacherHome teacher;

    HomeController(CoordinatorHome coordinator, AdministratorHome administrator, TeacherHome teacher) {
        this.coordinator = coordinator;
        this.administrator = administrator;
        this.teacher = teacher;
    }

    // RF-INI-01
    @GetMapping("/api/v1/home/coordinator")
    CoordinatorHome.View coordinator(@AuthenticationPrincipal AccountPrincipal who, @RequestParam(required = false) UUID unitId) {
        return coordinator.read(who, unitId);
    }

    // RF-INI-02
    @GetMapping("/api/v1/home/administrator")
    AdministratorHome.View administrator(@AuthenticationPrincipal AccountPrincipal who, @RequestParam(required = false) UUID unitId) {
        return administrator.read(who, unitId);
    }

    // RF-INI-03
    @GetMapping("/api/v1/home/teacher")
    TeacherHome.View teacher(@AuthenticationPrincipal AccountPrincipal who) {
        return teacher.read(who);
    }
}
