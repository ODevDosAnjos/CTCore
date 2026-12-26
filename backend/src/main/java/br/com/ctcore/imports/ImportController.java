package br.com.ctcore.imports;

import br.com.ctcore.api.error.ApiError;
import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.api.page.PageRequest;
import br.com.ctcore.identity.AccountPrincipal;
import jakarta.servlet.http.HttpServletRequest;
import java.io.IOException;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

/** RF-IMP-01: a organização é sempre a do vínculo ativo da sessão. */
@RestController
@RequestMapping("/api/v1/imports")
class ImportController {
    private final Imports imports;

    ImportController(Imports imports) {
        this.imports = imports;
    }

    /** Modelo vazio: não sai dado, então não vai para a auditoria (RN-EXP-04). */
    @GetMapping("/templates/{type}")
    ResponseEntity<byte[]> template(@AuthenticationPrincipal AccountPrincipal who, @PathVariable String type, @RequestParam String format,
            @RequestParam UUID unitId) {
        imports.require(who, unitId);
        ImportType t = type(type, ErrorCode.NOT_FOUND);
        boolean xlsx = format.equals("xlsx");
        if (!xlsx && !format.equals("csv")) throw new ApiStatusException(ErrorCode.UNPROCESSABLE, List.of(new ApiError.Field("format", "use csv ou xlsx")));
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.attachment().filename("modelo-" + t.fileName() + "." + format).build().toString())
                .contentType(MediaType.parseMediaType(xlsx ? Spreadsheets.XLSX_TYPE : "text/csv;charset=UTF-8"))
                .body(xlsx ? Spreadsheets.xlsx(t.columns()) : Spreadsheets.csv(t.columns()));
    }

    @PostMapping("/files")
    @ResponseStatus(HttpStatus.CREATED)
    Imports.Upload upload(@AuthenticationPrincipal AccountPrincipal who, @RequestParam MultipartFile file, @RequestParam String type, @RequestParam UUID unitId,
            HttpServletRequest request) throws IOException {
        imports.require(who, unitId);
        return imports.upload(who, unitId, type(type, ErrorCode.UNPROCESSABLE), file.getBytes(), request.getRemoteAddr());
    }

    @GetMapping("/batches")
    Imports.Batches batches(@AuthenticationPrincipal AccountPrincipal who, @RequestParam UUID unitId, @RequestParam(required = false) Integer page,
            @RequestParam(required = false) Integer size) {
        return imports.batches(who, unitId, PageRequest.of(page, size, null, Set.of()));
    }

    @PostMapping("/batches/{id}/undo")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void undo(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id, HttpServletRequest request) {
        imports.undo(who, id, request.getRemoteAddr());
    }

    private static ImportType type(String name, ErrorCode otherwise) {
        for (ImportType t : ImportType.values()) {
            if (t.name().equals(name)) return t;
        }
        throw new ApiStatusException(otherwise, List.of(new ApiError.Field("type", "tipo desconhecido")));
    }
}
