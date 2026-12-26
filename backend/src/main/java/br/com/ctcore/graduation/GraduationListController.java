package br.com.ctcore.graduation;

import br.com.ctcore.api.page.PageRequest;
import br.com.ctcore.identity.AccountPrincipal;
import jakarta.servlet.http.HttpServletRequest;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** RF-GRA-01 e RF-GRA-02: a organização é sempre a do vínculo ativo da sessão. */
@RestController
@RequestMapping("/api/v1/graduations")
class GraduationListController {
    private final Graduations graduations;
    private final GraduationRegistration registration;

    GraduationListController(Graduations graduations, GraduationRegistration registration) {
        this.graduations = graduations;
        this.registration = registration;
    }

    @GetMapping("/context")
    GraduationRegistration.Context context(@AuthenticationPrincipal AccountPrincipal who, @RequestParam UUID studentId) {
        return registration.context(who, studentId);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    GraduationRegistration.Created register(@AuthenticationPrincipal AccountPrincipal who, @RequestBody GraduationRegistration.Input input,
            HttpServletRequest request) {
        return registration.register(who, input, request.getRemoteAddr());
    }

    @PostMapping("/{id}/correction")
    @ResponseStatus(HttpStatus.CREATED)
    GraduationRegistration.Created correct(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id, @RequestBody GraduationRegistration.CorrectionInput input,
            HttpServletRequest request) {
        return registration.correct(who, id, input, request.getRemoteAddr());
    }

    @GetMapping("/batch-context")
    GraduationRegistration.BatchContext batchContext(@AuthenticationPrincipal AccountPrincipal who, @RequestParam UUID classId) {
        return registration.batchContext(who, classId);
    }

    @PostMapping("/batch")
    @ResponseStatus(HttpStatus.CREATED)
    GraduationRegistration.BatchCreated registerBatch(@AuthenticationPrincipal AccountPrincipal who, @RequestBody GraduationRegistration.BatchInput input,
            HttpServletRequest request) {
        return registration.registerBatch(who, input, request.getRemoteAddr());
    }

    @GetMapping
    Graduations.GraduationList list(@AuthenticationPrincipal AccountPrincipal who, @RequestParam(required = false) String q,
            @RequestParam(required = false) List<UUID> modalityId, @RequestParam(required = false) List<UUID> classId,
            @RequestParam(required = false) List<UUID> levelId, @RequestParam(required = false) List<UUID> unitId,
            @RequestParam(required = false) String from, @RequestParam(required = false) String to,
            @RequestParam(required = false) Integer page, @RequestParam(required = false) Integer size) {
        return graduations.list(who, new Graduations.Filter(q, modalityId, classId, levelId, unitId, from, to), PageRequest.of(page, size, null, Set.of()));
    }

    @GetMapping("/options")
    Graduations.Options options(@AuthenticationPrincipal AccountPrincipal who, @RequestParam(required = false) UUID unitId) {
        return graduations.options(who, unitId);
    }
}
