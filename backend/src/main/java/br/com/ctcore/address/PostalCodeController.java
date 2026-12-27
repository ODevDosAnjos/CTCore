package br.com.ctcore.address;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.integration.PostalCodeLookup;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Endereço pelo CEP (RN-MAT-25, #894). */
@RestController
@RequestMapping("/api/v1/postal-codes")
class PostalCodeController {

    private final PostalCodes postalCodes;

    PostalCodeController(PostalCodes postalCodes) { this.postalCodes = postalCodes; }

    @GetMapping("/{cep}")
    PostalCodeLookup.Address get(@AuthenticationPrincipal AccountPrincipal who, @PathVariable String cep) {
        return postalCodes.find(who, cep);
    }
}
