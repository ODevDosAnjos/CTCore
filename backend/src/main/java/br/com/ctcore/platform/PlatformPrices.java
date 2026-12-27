package br.com.ctcore.platform;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.PlatformStaff;
import br.com.ctcore.subscription.Prices;
import br.com.ctcore.subscription.Subscriptions;
import java.time.Clock;
import java.time.LocalDate;
import java.util.UUID;
import org.springframework.stereotype.Service;

/** RF-PNL-06: o preço da assinatura no painel, só para o Dono. As regras ficam em {@link Prices}. */
@Service
public class PlatformPrices {
    public record Current(long baseCents, long seatCents, LocalDate effectiveFrom) {}

    public record View(Current current, Prices.Scheduled scheduled) {}

    public record Input(Long baseCents, Long seatCents, LocalDate effectiveFrom) {}

    private final Prices prices;
    private final PlatformStaff staff;
    private final Clock clock;

    public PlatformPrices(Prices prices, PlatformStaff staff, Clock clock) {
        this.prices = prices;
        this.staff = staff;
        this.clock = clock;
    }

    public View read(AccountPrincipal who) {
        staff.requireOwner(who);
        Prices.Price now = prices.at(Subscriptions.today(clock));
        return new View(new Current(now.baseCents(), now.seatCents(), prices.currentSince().orElse(null)), prices.scheduled().orElse(null));
    }

    public UUID schedule(AccountPrincipal who, Input in) {
        staff.requireOwner(who);
        return prices.schedule(staff.actor(who), in.baseCents(), in.seatCents(), in.effectiveFrom());
    }

    public void cancel(AccountPrincipal who, UUID id) {
        staff.requireOwner(who);
        prices.cancel(staff.actor(who), id);
    }
}
