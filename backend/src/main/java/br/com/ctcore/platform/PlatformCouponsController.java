package br.com.ctcore.platform;

import br.com.ctcore.identity.AccountPrincipal;
import java.util.List;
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

/** RF-PNL-12: cupons (só o Dono). */
@RestController
@RequestMapping("/api/v1/platform/coupons")
class PlatformCouponsController {
    private final PlatformCoupons coupons;

    PlatformCouponsController(PlatformCoupons coupons) {
        this.coupons = coupons;
    }

    @GetMapping
    List<PlatformCoupons.Coupon> list(@AuthenticationPrincipal AccountPrincipal who) {
        return coupons.list(who);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    Map<String, UUID> create(@AuthenticationPrincipal AccountPrincipal who, @RequestBody PlatformCoupons.Input input) {
        return Map.of("id", coupons.create(who, input));
    }

    @PutMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void update(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id, @RequestBody PlatformCoupons.Input input) {
        coupons.update(who, id, input);
    }

    @PostMapping("/{id}/deactivation")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void deactivate(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id) {
        coupons.deactivate(who, id);
    }
}
