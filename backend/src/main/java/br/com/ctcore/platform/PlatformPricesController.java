package br.com.ctcore.platform;

import br.com.ctcore.identity.AccountPrincipal;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** RF-PNL-06: preços da assinatura (só o Dono). */
@RestController
@RequestMapping("/api/v1/platform/prices")
class PlatformPricesController {
    private final PlatformPrices prices;

    PlatformPricesController(PlatformPrices prices) {
        this.prices = prices;
    }

    @GetMapping
    PlatformPrices.View read(@AuthenticationPrincipal AccountPrincipal who) {
        return prices.read(who);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    Map<String, UUID> schedule(@AuthenticationPrincipal AccountPrincipal who, @RequestBody PlatformPrices.Input input) {
        return Map.of("id", prices.schedule(who, input));
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void cancel(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id) {
        prices.cancel(who, id);
    }
}
