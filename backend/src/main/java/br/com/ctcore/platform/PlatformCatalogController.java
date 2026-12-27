package br.com.ctcore.platform;

import br.com.ctcore.identity.AccountPrincipal;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** RF-PNL-05: catálogo de modalidades e pedidos de modalidade nova (só o Dono). */
@RestController
@RequestMapping("/api/v1/platform")
class PlatformCatalogController {
    private final PlatformCatalog catalog;

    PlatformCatalogController(PlatformCatalog catalog) {
        this.catalog = catalog;
    }

    @GetMapping("/modalities")
    PlatformCatalog.Catalog list(@AuthenticationPrincipal AccountPrincipal who) {
        return catalog.list(who);
    }

    @PostMapping("/modalities")
    @ResponseStatus(HttpStatus.CREATED)
    Map<String, UUID> create(@AuthenticationPrincipal AccountPrincipal who, @RequestBody PlatformCatalog.Input input) {
        return Map.of("id", catalog.create(who, input));
    }

    @PutMapping("/modalities/{id}/default-levels")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void saveLevels(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id, @RequestBody PlatformCatalog.Levels input) {
        catalog.saveLevels(who, id, input);
    }

    @PostMapping("/modality-requests/{id}/dismissal")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void dismiss(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id) {
        catalog.dismiss(who, id);
    }
}
