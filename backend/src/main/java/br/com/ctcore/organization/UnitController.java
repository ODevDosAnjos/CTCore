package br.com.ctcore.organization;

import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.organization.UnitList.UnitSummary;
import jakarta.servlet.http.HttpServletRequest;
import java.io.IOException;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

/** RF-ORG-02: a organização é sempre a do vínculo ativo; a URL só traz o id da unidade, conferido contra ela. */
@RestController
@RequestMapping("/api/v1/units")
class UnitController {
    record ShortNameRequest(String shortName) {}

    private final UnitList units;
    private final UnitCreation creation;
    private final UnitSettings settings;
    private final UnitScope scope;
    private final UnitDeactivation deactivation;
    private final UnitPhotos photos;

    record DeactivationRequest(String confirmation) {}

    UnitController(UnitList units, UnitCreation creation, UnitSettings settings, UnitScope scope, UnitDeactivation deactivation, UnitPhotos photos) {
        this.deactivation = deactivation;
        this.photos = photos;
        this.scope = scope;
        this.units = units;
        this.creation = creation;
        this.settings = settings;
    }

    // RF-ORG-04: /mine antes de /{id}.
    @GetMapping("/mine")
    List<UnitSettings.UnitChoice> mine(@AuthenticationPrincipal AccountPrincipal who) {
        return settings.mine(who);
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

    @GetMapping
    List<UnitSummary> list(@AuthenticationPrincipal AccountPrincipal who) {
        return units.list(who);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    UnitCreation.Result create(@AuthenticationPrincipal AccountPrincipal who, @RequestBody NewUnit body, HttpServletRequest request) {
        return creation.create(who, body, request.getRemoteAddr());
    }

    @PatchMapping("/{id}/short-name")
    UnitSummary adjustShortName(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id, @RequestBody ShortNameRequest body,
            HttpServletRequest request) {
        return units.adjustShortName(who, id, body.shortName(), request.getRemoteAddr());
    }

    @GetMapping("/{id}/deactivation-check")
    UnitDeactivation.Check deactivationCheck(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id) {
        return deactivation.check(who, id);
    }

    @PostMapping("/{id}/deactivation")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void deactivate(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id, @RequestBody DeactivationRequest body,
            @RequestHeader(value = "X-Reauth-Token", required = false) String token, HttpServletRequest request) {
        deactivation.deactivate(who, id, body.confirmation(), token, request.getRemoteAddr());
    }
}
