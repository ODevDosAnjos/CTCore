package br.com.ctcore.agenda;

import br.com.ctcore.identity.AccountPrincipal;
import jakarta.servlet.http.HttpServletRequest;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** RF-AGE-04 (issue 909): Evento Seminário, Reunião e Outro. A organização é sempre a do vínculo ativo da sessão. */
@RestController
@RequestMapping("/api/v1/agenda/events")
class AgendaEventController {
    private final AgendaEvents events;

    AgendaEventController(AgendaEvents events) {
        this.events = events;
    }

    @GetMapping("/{id}")
    AgendaEvents.Event get(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id) {
        return events.get(who, id);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    AgendaEvents.Event create(@AuthenticationPrincipal AccountPrincipal who, @RequestBody AgendaEvents.Input body, HttpServletRequest request) {
        return events.create(who, body, request.getRemoteAddr());
    }

    @PutMapping("/{id}")
    AgendaEvents.Event update(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id, @RequestBody AgendaEvents.Input body, HttpServletRequest request) {
        return events.update(who, id, body, request.getRemoteAddr());
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void delete(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id, HttpServletRequest request) {
        events.delete(who, id, request.getRemoteAddr());
    }
}
