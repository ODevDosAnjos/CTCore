package br.com.ctcore.support;

import br.com.ctcore.identity.AccountPrincipal;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** RF-AJU-05 (issue 134): a ticket to the platform support, by the organization's team. */
@RestController
@RequestMapping("/api/v1/support-tickets")
class SupportTicketController {
    private final SupportTickets tickets;

    SupportTicketController(SupportTickets tickets) {
        this.tickets = tickets;
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    SupportTickets.Created create(@AuthenticationPrincipal AccountPrincipal who, @RequestBody SupportTickets.Body body, HttpServletRequest request) {
        return tickets.create(who, body, request.getRemoteAddr());
    }
}
