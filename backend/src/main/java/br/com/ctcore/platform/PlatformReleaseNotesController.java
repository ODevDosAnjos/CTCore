package br.com.ctcore.platform;

import br.com.ctcore.identity.AccountPrincipal;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** RF-PNL-08: notas de versão (só o Dono). */
@RestController
@RequestMapping("/api/v1/platform/release-notes")
class PlatformReleaseNotesController {
    private final PlatformReleaseNotes notes;

    PlatformReleaseNotesController(PlatformReleaseNotes notes) {
        this.notes = notes;
    }

    @GetMapping
    List<PlatformReleaseNotes.Note> list(@AuthenticationPrincipal AccountPrincipal who) {
        return notes.list(who);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    Map<String, UUID> create(@AuthenticationPrincipal AccountPrincipal who, @RequestBody PlatformReleaseNotes.Body body) {
        return Map.of("id", notes.create(who, body));
    }

    @PutMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void update(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id, @RequestBody PlatformReleaseNotes.Body body) {
        notes.update(who, id, body);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void delete(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id) {
        notes.delete(who, id);
    }
}
