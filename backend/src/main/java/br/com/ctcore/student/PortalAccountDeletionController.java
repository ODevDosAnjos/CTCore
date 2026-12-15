package br.com.ctcore.student;

import br.com.ctcore.identity.AccountPrincipal;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** RF-LGP-02: excluir minha conta no portal. Rota da conta da sessão, sem id; Aluno e Responsável apenas. */
@RestController
@RequestMapping("/api/v1/portal/account-deletion")
class PortalAccountDeletionController {
    private final PortalAccountDeletion deletion;

    PortalAccountDeletionController(PortalAccountDeletion deletion) {
        this.deletion = deletion;
    }

    @GetMapping
    PortalAccountDeletion.Preview preview(@AuthenticationPrincipal AccountPrincipal who) {
        return deletion.preview(who);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    PortalAccountDeletion.Result request(@AuthenticationPrincipal AccountPrincipal who, @RequestBody PortalAccountDeletion.Input body, HttpServletRequest request) {
        return deletion.request(who, body, request.getRemoteAddr());
    }
}
