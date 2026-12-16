package br.com.ctcore.search;

import br.com.ctcore.identity.AccountPrincipal;
import java.util.UUID;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** RF-BUS-01: a organização é sempre a do vínculo ativo da sessão. A resposta é dado pessoal: não fica em cache. */
@RestController
@RequestMapping("/api/v1/search")
class GlobalSearchController {
    private final GlobalSearch search;

    GlobalSearchController(GlobalSearch search) {
        this.search = search;
    }

    @GetMapping
    ResponseEntity<GlobalSearch.Result> search(@AuthenticationPrincipal AccountPrincipal who, @RequestParam(required = false) String q,
            @RequestParam(required = false) UUID unitId) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(search.search(who, q, unitId));
    }
}
