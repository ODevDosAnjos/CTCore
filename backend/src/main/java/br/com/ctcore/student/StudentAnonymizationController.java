package br.com.ctcore.student;

import br.com.ctcore.identity.AccountPrincipal;
import jakarta.servlet.http.HttpServletRequest;
import java.util.UUID;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RestController;

/** RF-LGP-04: o resumo da janela e a anonimização do aluno pela ficha. */
@RestController
class StudentAnonymizationController {
    record AnonymizationRequest(String confirmation) {}

    private final StudentAnonymization anonymization;

    StudentAnonymizationController(StudentAnonymization anonymization) {
        this.anonymization = anonymization;
    }

    @GetMapping("/api/v1/students/{id}/anonymization-check")
    StudentAnonymization.Check check(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id) {
        return anonymization.check(who, id);
    }

    @PostMapping("/api/v1/students/{id}/anonymization")
    void anonymize(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id, @RequestBody AnonymizationRequest body,
            @RequestHeader(value = "X-Reauth-Token", required = false) String token, HttpServletRequest request) {
        anonymization.anonymize(who, id, body == null ? null : body.confirmation(), token, request.getRemoteAddr());
    }
}
