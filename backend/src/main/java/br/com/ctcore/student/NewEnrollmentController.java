package br.com.ctcore.student;

import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.identity.AccountPrincipal;
import jakarta.servlet.http.HttpServletRequest;
import java.io.IOException;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

/** RF-MAT-01, RN-MAT-24: a "Nova matrícula" de quem ainda não é aluno (nada é gravado antes da conclusão) e o rascunho por CPF. */
@RestController
@RequestMapping("/api/v1")
class NewEnrollmentController {
    private final EnrollmentDrafts drafts;
    private final EnrollmentConclusion conclusion;
    private final OriginProof originProof;
    private final StudentGuardians guardians;

    NewEnrollmentController(EnrollmentDrafts drafts, EnrollmentConclusion conclusion, OriginProof originProof, StudentGuardians guardians) {
        this.drafts = drafts;
        this.conclusion = conclusion;
        this.originProof = originProof;
        this.guardians = guardians;
    }

    @GetMapping("/enrollment-drafts")
    EnrollmentDrafts.Draft draft(@AuthenticationPrincipal AccountPrincipal who, @RequestParam(required = false) String cpf) {
        return drafts.get(who, cpf);
    }

    @PutMapping("/enrollment-drafts")
    EnrollmentDrafts.Draft saveDraft(@AuthenticationPrincipal AccountPrincipal who, @RequestBody EnrollmentDrafts.Input body, HttpServletRequest request) {
        return drafts.save(who, body, request.getRemoteAddr());
    }

    @DeleteMapping("/enrollment-drafts")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void discardDraft(@AuthenticationPrincipal AccountPrincipal who, @RequestParam(required = false) String cpf, HttpServletRequest request) {
        drafts.discard(who, cpf, request.getRemoteAddr());
    }

    @PostMapping("/enrollments/preview")
    EnrollmentConclusion.Preview preview(@AuthenticationPrincipal AccountPrincipal who, @RequestBody EnrollmentConclusion.NewPreview body) {
        return conclusion.previewNew(who, body);
    }

    @PostMapping("/enrollments/conclude")
    @ResponseStatus(HttpStatus.CREATED)
    EnrollmentConclusion.Concluded conclude(@AuthenticationPrincipal AccountPrincipal who, @RequestBody EnrollmentConclusion.NewRequest body,
            HttpServletRequest request) {
        return conclusion.concludeNew(who, body, request.getRemoteAddr());
    }

    @PostMapping(value = "/enrollments/origin-proof", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    OriginProof.Stored originProof(@AuthenticationPrincipal AccountPrincipal who, @RequestPart(value = "file", required = false) MultipartFile file,
            HttpServletRequest request) throws IOException {
        if (file == null) throw new ApiValidationException("file", "obrigatório");
        return originProof.storeNew(who, file.getBytes(), request.getRemoteAddr());
    }

    @GetMapping("/guardians/lookup")
    StudentGuardians.Found guardian(@AuthenticationPrincipal AccountPrincipal who, @RequestParam(required = false) String cpf) {
        return guardians.lookup(who, cpf);
    }
}
