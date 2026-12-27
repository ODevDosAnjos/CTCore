package br.com.ctcore.student;

import br.com.ctcore.api.page.PageResponse;
import br.com.ctcore.identity.AccountPrincipal;
import java.util.UUID;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** RF-COM-04: histórico dos e-mails enviados, da organização e de um aluno. */
@RestController
class EmailHistoryController {
    private final EmailHistory history;

    EmailHistoryController(EmailHistory history) {
        this.history = history;
    }

    @GetMapping("/api/v1/emails")
    PageResponse<EmailHistory.Item> organization(@AuthenticationPrincipal AccountPrincipal who, @RequestParam(required = false) String from,
            @RequestParam(required = false) String to, @RequestParam(required = false) String status, @RequestParam(required = false) String kind,
            @RequestParam(required = false) String q, @RequestParam(required = false) Integer page, @RequestParam(required = false) Integer size) {
        return history.organization(who, new EmailHistory.Filter(from, to, status, kind, q, page, size));
    }

    @GetMapping("/api/v1/students/{id}/emails")
    PageResponse<EmailHistory.Item> student(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id,
            @RequestParam(required = false) String from,
            @RequestParam(required = false) String to, @RequestParam(required = false) String status, @RequestParam(required = false) String kind,
            @RequestParam(required = false) String q, @RequestParam(required = false) Integer page, @RequestParam(required = false) Integer size) {
        return history.student(who, id, new EmailHistory.Filter(from, to, status, kind, q, page, size));
    }
}
