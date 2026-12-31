package br.com.ctcore.features;

import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.identity.AccountPrincipal;
import com.fasterxml.jackson.databind.JsonNode;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** RF-ORG-11: no identifier of organization is accepted; who changed always comes from the session. */
@RestController
@RequestMapping("/api/v1/organization/functions")
class AcademyFunctionController {
    record Body(JsonNode enabled) {}

    private final AcademyFunctionSettings settings;

    AcademyFunctionController(AcademyFunctionSettings settings) {
        this.settings = settings;
    }

    @GetMapping
    AcademyFunctionSettings.View read(@AuthenticationPrincipal AccountPrincipal who) {
        return settings.read(who);
    }

    @GetMapping("/{key}/pending")
    AcademyFunctionSettings.Pending pending(@AuthenticationPrincipal AccountPrincipal who, @PathVariable String key) {
        return settings.pending(who, key);
    }

    @PutMapping("/{key}")
    AcademyFunctionSettings.View change(@AuthenticationPrincipal AccountPrincipal who, @PathVariable String key, @RequestBody Body body,
            HttpServletRequest request) {
        if (body.enabled() == null || !body.enabled().isBoolean()) throw new ApiValidationException("enabled", "obrigatório (verdadeiro ou falso)");
        return settings.change(who, key, body.enabled().booleanValue(), request.getRemoteAddr());
    }
}
