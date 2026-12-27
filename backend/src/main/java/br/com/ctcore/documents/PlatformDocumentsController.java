package br.com.ctcore.documents;

import br.com.ctcore.identity.AccountPrincipal;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** RF-PNL-07: modelos de termos e políticas no painel (só o Dono). */
@RestController
@RequestMapping("/api/v1/platform/documents")
class PlatformDocumentsController {
    private final PlatformDocuments documents;

    PlatformDocumentsController(PlatformDocuments documents) {
        this.documents = documents;
    }

    @GetMapping
    Map<String, List<PlatformDocuments.Summary>> list(@AuthenticationPrincipal AccountPrincipal who) {
        return Map.of("items", documents.list(who));
    }

    @GetMapping("/{kind}")
    PlatformDocuments.Detail detail(@AuthenticationPrincipal AccountPrincipal who, @PathVariable String kind) {
        return documents.detail(who, kind);
    }

    @PostMapping("/{kind}/versions")
    @ResponseStatus(HttpStatus.CREATED)
    PlatformDocuments.Detail publish(@AuthenticationPrincipal AccountPrincipal who, @PathVariable String kind,
            @RequestBody(required = false) PlatformDocuments.Input input) {
        return documents.publish(who, kind, input);
    }
}
