package br.com.ctcore.address;

import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.integration.PostalCodeLookup;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

/** Endereço pelo CEP (RN-MAT-25). Só leitura: sem auditoria e sem dado de organização. */
@Service
class PostalCodes {

    private final PostalCodeLookup lookup;

    PostalCodes(PostalCodeLookup lookup) { this.lookup = lookup; }

    PostalCodeLookup.Address find(AccountPrincipal who, String cep) {
        if (who.role() != Role.ADMINISTRATOR && who.role() != Role.COORDINATOR) throw new AccessDeniedException("Permission denied");
        String digits = cep.replace("-", "");
        if (!digits.matches("\\d{8}")) throw new ApiStatusException(ErrorCode.INVALID_POSTAL_CODE);
        return lookup.find(digits).orElseThrow(() -> new ApiStatusException(ErrorCode.POSTAL_CODE_NOT_FOUND));
    }
}
