package br.com.ctcore.platform;

import br.com.ctcore.api.page.PageRequest;
import br.com.ctcore.api.page.PageResponse;
import br.com.ctcore.identity.AccountPrincipal;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** RF-PNL-13: sugestões das gestões no painel (Dono e Suporte). */
@RestController
@RequestMapping("/api/v1/platform/suggestions")
class PlatformSuggestionsController {
    private final PlatformSuggestions suggestions;

    PlatformSuggestionsController(PlatformSuggestions suggestions) {
        this.suggestions = suggestions;
    }

    @GetMapping
    PageResponse<PlatformSuggestions.Row> list(@AuthenticationPrincipal AccountPrincipal who, @RequestParam(required = false) String status, @RequestParam(required = false) String area,
            @RequestParam(required = false) Integer page, @RequestParam(required = false) Integer size) {
        return suggestions.list(who, status, area, PageRequest.of(page, size, null, Set.of()));
    }

    @PutMapping("/{id}/status")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void changeStatus(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id, @RequestBody Map<String, String> body) {
        suggestions.changeStatus(who, id, body == null ? null : body.get("status"));
    }
}
