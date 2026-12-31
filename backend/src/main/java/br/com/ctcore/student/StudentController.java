package br.com.ctcore.student;

import br.com.ctcore.deactivation.ManualDeactivation;
import br.com.ctcore.api.page.PageRequest;
import br.com.ctcore.api.page.PageResponse;
import br.com.ctcore.billing.DueDayChange;
import br.com.ctcore.identity.AccountPrincipal;
import jakarta.servlet.http.HttpServletRequest;
import java.util.Set;
import java.util.UUID;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.multipart.MultipartFile;
import br.com.ctcore.api.error.ApiValidationException;
import org.springframework.http.MediaType;
import java.io.IOException;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** RF-ALU-01: a organização é sempre a do vínculo ativo da sessão; não há rota de exclusão (RN-ALU-08). */
@RestController
@RequestMapping("/api/v1/students")
class StudentController {
    private final Students students;
    private final StudentRegistration registration;
    private final StudentGuardians guardians;
    private final StudentRecords records;
    private final StudentEdit edit;
    private final Enrollments enrollments;
    private final ManualDeactivation deactivation;
    private final StudentSimple simple;
    private final EnrollmentConclusion conclusion;
    private final OriginProof originProof;
    private final StudentGraduations graduations;
    private final StudentQuickRegistration quick;
    private final DueDayChange dueDays;

    record FinancialBody(Boolean financial) {}

    record ReasonBody(String reason, String reasonText) {}

    StudentController(Students students, StudentRegistration registration, StudentGuardians guardians, StudentRecords records,
            StudentEdit edit, Enrollments enrollments, StudentSimple simple, EnrollmentConclusion conclusion, OriginProof originProof,
            StudentGraduations graduations, StudentQuickRegistration quick, ManualDeactivation deactivation, DueDayChange dueDays) {
        this.dueDays = dueDays;
        this.quick = quick;
        this.deactivation = deactivation;
        this.graduations = graduations;
        this.conclusion = conclusion;
        this.originProof = originProof;
        this.simple = simple;
        this.enrollments = enrollments;
        this.edit = edit;
        this.records = records;
        this.guardians = guardians;
        this.students = students;
        this.registration = registration;
    }

    @GetMapping
    Students.StudentList list(@AuthenticationPrincipal AccountPrincipal who, @RequestParam(required = false) String q,
            @RequestParam(required = false) java.util.List<UUID> ageRangeId,
            @RequestParam(required = false) String seal, @RequestParam(required = false) java.util.List<UUID> modalityId,
            @RequestParam(required = false) java.util.List<UUID> classId, @RequestParam(required = false) UUID levelId,
            @RequestParam(required = false) String status, @RequestParam(required = false) String financial, @RequestParam(required = false) String from,
            @RequestParam(required = false) String to, @RequestParam(required = false) Integer page,
            @RequestParam(required = false) Integer size, @RequestParam(required = false) String sort) {
        String field = "name".equals(sort) ? "name,asc" : sort;
        return students.list(who, new Students.Filter(q, ageRangeId, seal, modalityId, classId, levelId, status, financial, from, to),
                PageRequest.of(page, size, field, Set.of("name", "createdAt")));
    }

    /** R22: lista simples de uma turma ou aula, para o Professor e para a gestão. */
    @GetMapping("/simple")
    java.util.List<StudentSimple.Item> simple(@AuthenticationPrincipal AccountPrincipal who, @RequestParam(required = false) UUID classId,
            @RequestParam(required = false) UUID lessonId) {
        return simple.list(who, classId, lessonId);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    Students.Detail create(@AuthenticationPrincipal AccountPrincipal who, @RequestBody StudentRegistration.Input body, HttpServletRequest request) {
        return registration.create(who, body, request.getRemoteAddr());
    }

    /** RF-MAT-06: cadastro rápido em grade; {@code dryRun} só confere (200), senão grava tudo ou nada (201). */
    @PostMapping("/quick-registration")
    ResponseEntity<Object> quickRegistration(@AuthenticationPrincipal AccountPrincipal who, @RequestBody StudentQuickRegistration.Input body, HttpServletRequest request) {
        Object result = quick.run(who, body, request.getRemoteAddr());
        return ResponseEntity.status(result instanceof StudentQuickRegistration.Check ? HttpStatus.OK : HttpStatus.CREATED).body(result);
    }

    /** Issue 799: troca a turma principal de vários alunos de uma vez. */
    @PostMapping("/class-change")
    Enrollments.ClassBatchResult changeClassBatch(@AuthenticationPrincipal AccountPrincipal who, @RequestBody Enrollments.ClassBatchInput body, HttpServletRequest request) {
        return enrollments.changeClassBatch(who, body, request.getRemoteAddr());
    }

    @GetMapping("/birthdays")
    java.util.List<Students.Birthday> birthdays(@AuthenticationPrincipal AccountPrincipal who) {
        return records.birthdays(who);
    }

    @GetMapping("/lookup")
    Students.Lookup lookup(@AuthenticationPrincipal AccountPrincipal who, @RequestParam(required = false) String cpf, @RequestParam(required = false) String email) {
        return students.lookup(who, cpf, email);
    }

    @GetMapping("/{id}")
    Students.Detail get(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id) {
        return students.get(who, id);
    }


    @PutMapping("/{id}")
    Students.Detail update(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id, @RequestBody StudentEdit.Update body,
            HttpServletRequest request) {
        return edit.update(who, id, body, request.getRemoteAddr());
    }

    @PutMapping(value = "/{id}/photo", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    Students.Detail replacePhoto(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id,
            @RequestPart(value = "file", required = false) MultipartFile file, HttpServletRequest request) throws IOException {
        if (file == null) throw new ApiValidationException("file", "obrigatório");
        return edit.replacePhoto(who, id, file.getBytes(), request.getRemoteAddr());
    }

    @DeleteMapping("/{id}/photo")
    Students.Detail removePhoto(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id, HttpServletRequest request) {
        return edit.removePhoto(who, id, request.getRemoteAddr());
    }

    @GetMapping("/{id}/record")
    StudentRecords.RecordView record(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id) {
        return records.record(who, id);
    }

    /** RF-GRA-04: linha do tempo de graduações da ficha; só leitura. */
    @GetMapping("/{id}/graduations")
    StudentGraduations.Timeline graduations(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id) {
        return graduations.timeline(who, id);
    }

    @GetMapping("/{id}/history")
    PageResponse<StudentRecords.HistoryEntry> history(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id,
            @RequestParam(required = false) String area, @RequestParam(required = false) String period,
            @RequestParam(required = false) Integer page, @RequestParam(required = false) Integer size) {
        return records.history(who, id, area, period, PageRequest.of(page, size, null, Set.of()));
    }

    @PostMapping("/{id}/modalities")
    @ResponseStatus(HttpStatus.CREATED)
    Enrollments.Enrollment addModalities(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id, @RequestBody Enrollments.AddInput body,
            HttpServletRequest request) {
        return enrollments.add(who, id, body, request.getRemoteAddr());
    }

    @PutMapping("/{id}/modalities/{modalityRowId}/class")
    Enrollments.Enrollment changeClass(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id, @PathVariable("modalityRowId") UUID rowId,
            @RequestBody Enrollments.ClassInput body, HttpServletRequest request) {
        return enrollments.changeClass(who, id, rowId, body, request.getRemoteAddr());
    }

    @PutMapping("/{id}/modalities/{modalityRowId}/plan")
    Enrollments.Enrollment changePlan(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id, @PathVariable("modalityRowId") UUID rowId,
            @RequestBody Enrollments.PlanInput body, HttpServletRequest request) {
        return enrollments.changePlan(who, id, rowId, body, request.getRemoteAddr());
    }

    @PostMapping("/{id}/modalities/{modalityRowId}/end")
    Enrollments.Enrollment endModality(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id, @PathVariable("modalityRowId") UUID rowId,
            @RequestBody Enrollments.EndInput body, HttpServletRequest request) {
        return enrollments.end(who, id, rowId, body, request.getRemoteAddr());
    }

    @GetMapping("/{id}/modalities/{modalityRowId}/end-preview")
    Enrollments.EndPreview endPreview(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id, @PathVariable("modalityRowId") UUID rowId) {
        return enrollments.endPreview(who, id, rowId);
    }

    @PostMapping("/{id}/block")
    Enrollments.Enrollment block(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id, @RequestBody ManualDeactivation.Input body,
            HttpServletRequest request) {
        deactivation.block(who, id, body, request.getRemoteAddr());
        return enrollments.get(who, id);
    }

    /** RN-PLA-10: o que a volta de cada modalidade bloqueada vai cobrar. */
    @GetMapping("/{id}/reactivation")
    ManualDeactivation.ReactivationPreview reactivationPreview(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id) {
        return deactivation.preview(who, id);
    }

    @PostMapping("/{id}/reactivation")
    Enrollments.Enrollment reactivate(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id, @RequestBody ManualDeactivation.Input body,
            HttpServletRequest request) {
        deactivation.reactivate(who, id, body, request.getRemoteAddr());
        return enrollments.get(who, id);
    }

    @PostMapping("/block")
    ManualDeactivation.BatchResult blockAll(@AuthenticationPrincipal AccountPrincipal who, @RequestBody ManualDeactivation.BatchInput body,
            HttpServletRequest request) {
        return deactivation.blockAll(who, body, request.getRemoteAddr());
    }

    @PostMapping("/reactivation/preview")
    ManualDeactivation.ReactivationPreview reactivationPreviewAll(@AuthenticationPrincipal AccountPrincipal who, @RequestBody ManualDeactivation.BatchPreviewInput body) {
        return deactivation.previewAll(who, body);
    }

    @PostMapping("/reactivation")
    ManualDeactivation.BatchResult reactivateAll(@AuthenticationPrincipal AccountPrincipal who, @RequestBody ManualDeactivation.ReactivationBatchInput body,
            HttpServletRequest request) {
        return deactivation.reactivateAll(who, body, request.getRemoteAddr());
    }

    @PostMapping("/{id}/enrollment/preview")
    EnrollmentConclusion.Preview previewEnrollment(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id,
            @RequestBody EnrollmentConclusion.Request body) {
        return conclusion.preview(who, id, body);
    }

    @GetMapping("/{id}/enrollment/class-warnings")
    ClassWarnings classWarnings(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id, @RequestParam(required = false) UUID classId) {
        return conclusion.warnings(who, id, classId);
    }

    @PostMapping("/{id}/enrollment/conclude")
    @ResponseStatus(HttpStatus.CREATED)
    EnrollmentConclusion.Concluded concludeEnrollment(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id,
            @RequestBody EnrollmentConclusion.Request body, HttpServletRequest request) {
        return conclusion.conclude(who, id, body, request.getRemoteAddr());
    }

    @PostMapping(value = "/{id}/enrollment/origin-proof", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    OriginProof.Stored originProof(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id,
            @RequestPart(value = "file", required = false) MultipartFile file, HttpServletRequest request) throws IOException {
        if (file == null) throw new ApiValidationException("file", "obrigatório");
        return originProof.store(who, id, file.getBytes(), request.getRemoteAddr());
    }

    @GetMapping("/{id}/enrollment")
    Enrollments.Enrollment enrollment(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id) {
        return enrollments.get(who, id);
    }

    @GetMapping("/{id}/enrollment/due-day")
    DueDayChange.Preview previewDueDay(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id, @RequestParam(required = false) Integer day) {
        return dueDays.preview(who, id, day);
    }

    @PutMapping("/{id}/enrollment/due-day")
    Enrollments.Enrollment changeDueDay(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id, @RequestBody DueDayChange.Input body,
            HttpServletRequest request) {
        dueDays.change(who, id, body, request.getRemoteAddr());
        return enrollments.get(who, id);
    }

    @PostMapping("/{id}/guardians")
    Students.Detail link(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id, @RequestBody StudentGuardians.Input body,
            HttpServletRequest request) {
        return guardians.link(who, id, body, request.getRemoteAddr());
    }

    @PutMapping("/{id}/guardians/{guardianId}")
    Students.Detail financial(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id, @PathVariable UUID guardianId,
            @RequestBody FinancialBody body, HttpServletRequest request) {
        return guardians.setFinancial(who, id, guardianId, body == null ? null : body.financial(), request.getRemoteAddr());
    }

    @PostMapping("/{id}/guardians/{guardianId}/unlink")
    Students.Detail unlink(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id, @PathVariable UUID guardianId,
            @RequestBody ReasonBody body, HttpServletRequest request) {
        return guardians.unlink(who, id, guardianId, body == null ? null : body.reason(), body == null ? null : body.reasonText(), request.getRemoteAddr());
    }

    /** RN-RSP-08: traz o CPF, que não aparece na ficha; não pode ficar em cache. */
    @GetMapping("/{id}/guardians/{guardianId}/data")
    ResponseEntity<StudentGuardians.Data> guardianData(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id, @PathVariable UUID guardianId) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(guardians.data(who, id, guardianId));
    }

    @PutMapping("/{id}/guardians/{guardianId}/data")
    Students.Detail updateGuardian(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id, @PathVariable UUID guardianId,
            @RequestBody StudentGuardians.Input body, HttpServletRequest request) {
        return guardians.updateData(who, id, guardianId, body, request.getRemoteAddr());
    }

    @PostMapping("/{id}/guardians/{guardianId}/access/remove")
    Students.Detail removeGuardianAccess(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id, @PathVariable UUID guardianId, HttpServletRequest request) {
        return guardians.removeGuardianAccess(who, id, guardianId, request.getRemoteAddr());
    }

    @PostMapping("/{id}/guardians/{guardianId}/invite")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void invite(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id, @PathVariable UUID guardianId, HttpServletRequest request) {
        guardians.resendInvite(who, id, guardianId, request.getRemoteAddr());
    }

    /** RN-ACE-26: o link só vale na resposta, que não pode ficar em cache. */
    @PostMapping("/{id}/guardians/{guardianId}/invite/link")
    ResponseEntity<StudentGuardians.InviteLink> copyInviteLink(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id,
            @PathVariable UUID guardianId, HttpServletRequest request) {
        return noStore(guardians.copyInviteLink(who, id, guardianId, request.getRemoteAddr()));
    }

    @PostMapping("/{id}/portal-invite/link")
    ResponseEntity<StudentGuardians.InviteLink> copyStudentInviteLink(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id,
            HttpServletRequest request) {
        return noStore(guardians.copyStudentInviteLink(who, id, request.getRemoteAddr()));
    }

    /** RN-ACE-29: 200 também quando não convida; {@code inviteStatus} diz por quê, como na matrícula. */
    @PostMapping("/{id}/portal-invite")
    StudentGuardians.InviteResult inviteStudent(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id, HttpServletRequest request) {
        return guardians.inviteStudent(who, id, request.getRemoteAddr());
    }

    @PostMapping("/{id}/portal-access/remove")
    Students.Detail removeStudentAccess(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id, HttpServletRequest request) {
        return guardians.removeStudentAccess(who, id, request.getRemoteAddr());
    }

    private static ResponseEntity<StudentGuardians.InviteLink> noStore(StudentGuardians.InviteLink body) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(body);
    }
}
