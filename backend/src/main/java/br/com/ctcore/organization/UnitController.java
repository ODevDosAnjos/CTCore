package br.com.ctcore.organization;

import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.identity.AccountPrincipal;
import jakarta.servlet.http.HttpServletRequest;
import java.io.IOException;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

/** A organização é sempre a do vínculo ativo; a URL só traz o id da unidade, conferido contra ela. */
@RestController
@RequestMapping("/api/v1/units")
class UnitController {
    private final UnitSettings settings;
    private final UnitScope scope;
    private final UnitPhotos photos;

    UnitController(UnitSettings settings, UnitScope scope, UnitPhotos photos) {
        this.photos = photos;
        this.scope = scope;
        this.settings = settings;
    }

    // Issue 1268: a unidade da academia; /current antes de /{id}.
    @GetMapping("/current")
    UnitScope.Current current(@AuthenticationPrincipal AccountPrincipal who) {
        return scope.current(who);
    }

    // RF-ORG-05: /reachable antes de /{id}.
    @GetMapping("/reachable")
    UnitScope.Result reachable(@AuthenticationPrincipal AccountPrincipal who) {
        return scope.reachableWithCovers(who);
    }

    @GetMapping("/{id}")
    UnitSettings.UnitDetail read(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id) {
        return settings.read(who, id);
    }

    @PutMapping("/{id}")
    UnitSettings.UnitDetail update(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id,
            @RequestHeader(value = "If-Match", required = false) String ifMatch, @RequestBody UnitUpdate body, HttpServletRequest request) {
        return settings.update(who, id, ifMatch, body, request.getRemoteAddr());
    }

    // #627: fotos da unidade (capa e estrutura), gravadas na hora.
    @PutMapping(value = "/{id}/photos/cover", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    UnitSettings.UnitDetail replaceCover(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id,
            @RequestPart(value = "file", required = false) MultipartFile file, HttpServletRequest request) throws IOException {
        return photos.replaceCover(who, id, bytes(file), request.getRemoteAddr());
    }

    @DeleteMapping("/{id}/photos/cover")
    UnitSettings.UnitDetail removeCover(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id, HttpServletRequest request) {
        return photos.removeCover(who, id, request.getRemoteAddr());
    }

    @PostMapping(value = "/{id}/photos", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    UnitSettings.UnitDetail addPhoto(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id,
            @RequestPart(value = "file", required = false) MultipartFile file, HttpServletRequest request) throws IOException {
        return photos.add(who, id, bytes(file), request.getRemoteAddr());
    }

    @DeleteMapping("/{id}/photos/{photoId}")
    UnitSettings.UnitDetail removePhoto(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id, @PathVariable String photoId,
            HttpServletRequest request) {
        return photos.remove(who, id, photoId, request.getRemoteAddr());
    }

    private static byte[] bytes(MultipartFile file) throws IOException {
        if (file == null) throw new ApiValidationException("file", "obrigatório");
        return file.getBytes();
    }
}
