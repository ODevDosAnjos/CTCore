package br.com.ctcore.deactivation;

import br.com.ctcore.features.AcademyFunction;
import br.com.ctcore.features.RequiresFunction;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.student.Enrollments;
import jakarta.servlet.http.HttpServletRequest;
import java.util.UUID;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * RN-INA-13 (#1277): pausar e mudar a data da volta, só com a função ligada (RN-ORG-18). Voltar antes é "Reativar" ({@code /students/{id}/reactivation}), que
 * não depende da função.
 */
@RestController
@RequestMapping("/api/v1/students")
@RequiresFunction(AcademyFunction.PAUSE)
public class PauseController {
    private final Pauses pauses;
    private final Enrollments enrollments;

    public PauseController(Pauses pauses, Enrollments enrollments) {
        this.pauses = pauses;
        this.enrollments = enrollments;
    }

    @PostMapping("/pause/preview")
    Pauses.Preview preview(@AuthenticationPrincipal AccountPrincipal who, @RequestBody Pauses.PreviewInput body) {
        return pauses.preview(who, body);
    }

    @PostMapping("/pause")
    ManualDeactivation.BatchResult pause(@AuthenticationPrincipal AccountPrincipal who, @RequestBody Pauses.Input body, HttpServletRequest request) {
        return pauses.pause(who, body, request.getRemoteAddr());
    }

    @GetMapping("/{id}/modalities/{modalityRowId}/pause/preview")
    Pauses.ChangePreview previewChange(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id, @PathVariable UUID modalityRowId,
            @RequestParam(required = false) String returnsOn) {
        return pauses.previewChange(who, id, modalityRowId, returnsOn);
    }

    @PutMapping("/{id}/modalities/{modalityRowId}/pause")
    Enrollments.Enrollment change(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id, @PathVariable UUID modalityRowId,
            @RequestBody Pauses.ChangeInput body, HttpServletRequest request) {
        pauses.changeDate(who, id, modalityRowId, body, request.getRemoteAddr());
        return enrollments.get(who, id);
    }
}
