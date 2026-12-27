package br.com.ctcore.student;

import jakarta.servlet.http.HttpServletRequest;
import java.util.UUID;
import br.com.ctcore.identity.AccountPrincipal;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

/** RF-LGP-01 (RN-LGP-04): os dados do aluno como anexo, pelo portal (sem id) e pela ficha (só o id do aluno). */
@RestController
class StudentDataExportController {
    private final StudentDataExport export;

    StudentDataExportController(StudentDataExport export) {
        this.export = export;
    }

    @GetMapping("/api/v1/portal/data-export")
    ResponseEntity<StudentDataExport.File> portal(@AuthenticationPrincipal AccountPrincipal who, HttpServletRequest request) {
        return attachment(export.forPortal(who, request.getRemoteAddr()), "meus-dados-ctcore.json");
    }

    @GetMapping("/api/v1/students/{id}/data-export")
    ResponseEntity<StudentDataExport.File> student(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id, HttpServletRequest request) {
        return attachment(export.forStudent(who, id, request.getRemoteAddr()), "dados-do-aluno-ctcore.json");
    }

    private static ResponseEntity<StudentDataExport.File> attachment(StudentDataExport.File file, String name) {
        return ResponseEntity.ok().contentType(MediaType.APPLICATION_JSON)
                .header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.attachment().filename(name).build().toString()).body(file);
    }
}
