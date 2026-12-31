package br.com.ctcore.deactivation;

import br.com.ctcore.features.AcademyFunctionSettings;
import br.com.ctcore.identity.AccountPrincipal;
import com.fasterxml.jackson.databind.JsonNode;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** RN-INA-01 (#1275): the deadline of the block and who turning it on reaches. Only the Owner; the organization is the one of the session. */
@RestController
@RequestMapping("/api/v1/organization/functions/overdue-block")
class OverdueBlockController {
    record Body(JsonNode days) {}

    private final OverdueBlockFunction block;
    private final AcademyFunctionSettings settings;

    OverdueBlockController(OverdueBlockFunction block, AcademyFunctionSettings settings) {
        this.block = block;
        this.settings = settings;
    }

    @GetMapping("/preview")
    OverdueBlockFunction.Preview preview(@AuthenticationPrincipal AccountPrincipal who, @RequestParam(required = false) Integer days) {
        return block.preview(who, days);
    }

    @PutMapping("/days")
    AcademyFunctionSettings.View days(@AuthenticationPrincipal AccountPrincipal who, @RequestBody Body body, HttpServletRequest request) {
        JsonNode days = body.days();
        block.changeDays(who, days != null && days.isInt() ? days.intValue() : null, request.getRemoteAddr());
        return settings.read(who);
    }
}
