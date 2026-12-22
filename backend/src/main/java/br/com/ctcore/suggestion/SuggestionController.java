package br.com.ctcore.suggestion;

import br.com.ctcore.api.page.PageRequest;
import br.com.ctcore.api.page.PageResponse;
import br.com.ctcore.identity.AccountPrincipal;
import jakarta.servlet.http.HttpServletRequest;
import java.util.Set;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** RF-AJU-06: sugestões da gestão (Coordenador e Administrador). */
@RestController
@RequestMapping("/api/v1/suggestions")
class SuggestionController {
    private final Suggestions suggestions;

    SuggestionController(Suggestions suggestions) {
        this.suggestions = suggestions;
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    Suggestions.Item create(@AuthenticationPrincipal AccountPrincipal who, @RequestBody Suggestions.Body body, HttpServletRequest request) {
        return suggestions.create(who, body, request.getRemoteAddr());
    }

    @GetMapping
    PageResponse<Suggestions.Item> list(@AuthenticationPrincipal AccountPrincipal who, @RequestParam(required = false) Integer page, @RequestParam(required = false) Integer size) {
        return suggestions.list(who, PageRequest.of(page, size, null, Set.of()));
    }
}
