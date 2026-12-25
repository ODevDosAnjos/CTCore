package br.com.ctcore.documents;

import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ErrorCode;
import java.time.Instant;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** RF-PNL-07: os três documentos da plataforma, sem sessão: páginas do site (outro domínio) e aceite do cadastro. */
@RestController
@RequestMapping("/api/v1/public/documents")
class PublicDocumentsController {
    record PublicDocument(PlatformDocuments.Kind kind, int version, Instant publishedAt, String body) {}

    private final PlatformDocuments documents;

    PublicDocumentsController(PlatformDocuments documents) {
        this.documents = documents;
    }

    @CrossOrigin(origins = "*")
    @GetMapping("/{kind}")
    PublicDocument read(@PathVariable String kind) {
        var k = PlatformDocuments.Kind.parse(kind);
        if (k.email() != null || k.term()) throw new ApiStatusException(ErrorCode.NOT_FOUND);
        var d = documents.current(k);
        return new PublicDocument(k, d.version(), d.publishedAt(), d.body());
    }
}
