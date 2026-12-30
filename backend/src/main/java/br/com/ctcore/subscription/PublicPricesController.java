package br.com.ctcore.subscription;

import java.time.Clock;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/** RN-SIT-03, RF-PNL-06: o preço em vigor hoje, sem sessão, para o site (outro domínio). O programado não aparece antes do início. */
@RestController
class PublicPricesController {
    private final Prices prices;
    private final Clock clock;

    PublicPricesController(Prices prices, Clock clock) {
        this.prices = prices;
        this.clock = clock;
    }

    @CrossOrigin(origins = "*")
    @GetMapping("/api/v1/public/prices")
    Prices.Price read() {
        return prices.at(Subscriptions.today(clock));
    }
}
