package br.com.ctcore.permission;

import br.com.ctcore.features.AcademyFunctions;
import br.com.ctcore.identity.AccountPrincipal;
import java.util.Map;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Permissões efetivas do vínculo ativo, para o menu. Só lê: sem auditoria (D6). Portal ou sem vínculo: tudo NONE. Vão junto as funções da academia
 * (RN-ORG-18), para a gestão esconder o que está desligado; para os demais, vazio.
 */
@RestController
class PermissionController {
    record PermissionsView(Map<Permission, Access> permissions, Map<String, Boolean> functions) {}

    private final Permissions permissions;
    private final AcademyFunctions functions;

    PermissionController(Permissions permissions, AcademyFunctions functions) {
        this.permissions = permissions;
        this.functions = functions;
    }

    @GetMapping("/api/v1/permissions")
    PermissionsView read(@AuthenticationPrincipal AccountPrincipal principal) {
        boolean management = principal != null && principal.organizationId() != null && principal.role() != null && principal.role().management();
        return new PermissionsView(permissions.effective(principal), management ? functions.all(principal.organizationId()) : Map.of());
    }
}
