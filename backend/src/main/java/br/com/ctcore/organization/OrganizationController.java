package br.com.ctcore.organization;

import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.organization.OrganizationProfile.OrganizationView;
import br.com.ctcore.permission.Access;
import br.com.ctcore.permission.Permission;
import br.com.ctcore.permission.Permissions;
import com.fasterxml.jackson.databind.JsonNode;
import jakarta.servlet.http.HttpServletRequest;
import java.io.IOException;
import java.util.List;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

/** RF-ORG-01 (D1): sem identificador na URL; a organização é a do vínculo ativo da sessão. */
@RestController
@RequestMapping("/api/v1/organization")
class OrganizationController {
    record UpdateRequest(String name, String holderDocument, String holderName, String website, String instagram, String facebook, String youtube,
            OrganizationRules.Request rules) {}

    record TransferRequest(String email, String confirmation, List<UUID> keepUnitIds) {}

    record SeatPrice(int adminSeatCents) {}

    record AdminTwoFactorRequest(JsonNode required) {}

    private final OrganizationProfile profile;
    private final CoordinationTransfer transfer;
    private final AdminTwoFactorPolicy adminTwoFactor;
    private final SettingsOverview overview;

    private final Permissions permissions;
    private final int adminSeatCents;

    OrganizationController(OrganizationProfile profile, CoordinationTransfer transfer, AdminTwoFactorPolicy adminTwoFactor, SettingsOverview overview,
            Permissions permissions, @Value("${ctcore.billing.admin-seat-cents:5000}") int adminSeatCents) {
        this.profile = profile;
        this.transfer = transfer;
        this.adminTwoFactor = adminTwoFactor;
        this.overview = overview;
        this.permissions = permissions;
        this.adminSeatCents = adminSeatCents;
    }

    @GetMapping
    OrganizationView read(@AuthenticationPrincipal AccountPrincipal who) {
        return profile.read(who);
    }

    @PatchMapping
    OrganizationView update(@AuthenticationPrincipal AccountPrincipal who, @RequestHeader(value = "If-Match", required = false) String ifMatch,
            @RequestBody UpdateRequest body, HttpServletRequest request) {
        return profile.update(who, ifMatch, body.name(), body.holderDocument(), body.holderName(),
                new OrganizationProfile.Links(body.website(), body.instagram(), body.facebook(), body.youtube()), body.rules(), request.getRemoteAddr());
    }

    @PutMapping(value = "/logo", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    OrganizationView replaceLogo(@AuthenticationPrincipal AccountPrincipal who, @RequestPart(value = "file", required = false) MultipartFile file,
            HttpServletRequest request) throws IOException {
        if (file == null) throw new ApiValidationException("file", "obrigatório");
        return profile.replaceLogo(who, file.getBytes(), request.getRemoteAddr());
    }

    @DeleteMapping("/logo")
    OrganizationView removeLogo(@AuthenticationPrincipal AccountPrincipal who, HttpServletRequest request) {
        return profile.removeLogo(who, request.getRemoteAddr());
    }

    // RF-ORG-10
    @GetMapping("/overview")
    SettingsOverview.View overview(@AuthenticationPrincipal AccountPrincipal who) {
        return overview.read(who);
    }

    // RN-ACE-24
    @GetMapping("/admin-two-factor")
    AdminTwoFactorPolicy.View adminTwoFactor(@AuthenticationPrincipal AccountPrincipal who) {
        return adminTwoFactor.read(who);
    }

    @PutMapping("/admin-two-factor")
    AdminTwoFactorPolicy.View updateAdminTwoFactor(@AuthenticationPrincipal AccountPrincipal who, @RequestBody AdminTwoFactorRequest body,
            HttpServletRequest request) {
        if (body.required() == null || !body.required().isBoolean()) throw new ApiValidationException("required", "obrigatório (verdadeiro ou falso)");
        return adminTwoFactor.update(who, body.required().booleanValue(), request.getRemoteAddr());
    }

    // RF-ORG-06
    @PostMapping("/coordination-transfer")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void transferCoordination(@AuthenticationPrincipal AccountPrincipal who, @RequestBody TransferRequest body,
            @RequestHeader(value = "X-Reauth-Token", required = false) String token, HttpServletRequest request) {
        transfer.transfer(who, body.email(), body.confirmation(), body.keepUnitIds(), token, request.getRemoteAddr());
    }

    // RN-ASS-21 (D3): valor da vaga de Administrador, só para o Coordenador
    @GetMapping("/admin-seat-price")
    SeatPrice adminSeatPrice(@AuthenticationPrincipal AccountPrincipal who) {
        if (permissions.grant(who, Permission.ORGANIZATION_SETTINGS, null) != Access.FULL) throw new AccessDeniedException("Permission denied");
        return new SeatPrice(adminSeatCents);
    }
}
