package br.com.ctcore.communication;

import br.com.ctcore.api.page.PageRequest;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.mail.TextModels;
import jakarta.servlet.http.HttpServletRequest;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** RF-COM-01 e RF-COM-02: lista, cancelamento, destinos, prévia e criação e edição de comunicados. */
@RestController
class AnnouncementController {
    private final Announcements announcements;
    private final AnnouncementTargets targets;
    private final AnnouncementWrite write;
    private final TextModels texts;

    AnnouncementController(Announcements announcements, AnnouncementTargets targets, AnnouncementWrite write, TextModels texts) {
        this.texts = texts;
        this.announcements = announcements;
        this.targets = targets;
        this.write = write;
    }

    @GetMapping("/api/v1/announcements")
    Announcements.AnnouncementList list(@AuthenticationPrincipal AccountPrincipal who, @RequestParam(required = false) String from, @RequestParam(required = false) String to,
            @RequestParam(required = false) java.util.List<UUID> classId, @RequestParam(required = false) java.util.List<String> type,
            @RequestParam(required = false) java.util.List<UUID> unitId, @RequestParam(required = false) java.util.List<UUID> authorId,
            @RequestParam(required = false) java.util.List<UUID> modalityId,
            @RequestParam(required = false) Integer page, @RequestParam(required = false) Integer size, @RequestParam(required = false) String sort) {
        return announcements.list(who, new Announcements.Filter(from, to, classId, type, unitId, authorId, modalityId), PageRequest.of(page, size, sort, Announcements.SORT_FIELDS));
    }

    /** D5 (issue 658): os autores que a pessoa pode filtrar, no alcance da lista. */
    @GetMapping("/api/v1/announcements/authors")
    Announcements.Authors authors(@AuthenticationPrincipal AccountPrincipal who) {
        return announcements.authors(who);
    }

    @GetMapping("/api/v1/announcements/daily-limit")
    Announcements.DailyLimit dailyLimit(@AuthenticationPrincipal AccountPrincipal who, @RequestParam(required = false) UUID unitId) {
        return announcements.dailyLimit(who, unitId);
    }

    @GetMapping("/api/v1/announcements/targets")
    AnnouncementTargets.Targets targets(@AuthenticationPrincipal AccountPrincipal who) {
        return targets.targets(who);
    }

    /** RN-COM-04, RN-COM-12: o título e o texto inicial de cada tipo; lê quem pode enviar comunicado. */
    @GetMapping("/api/v1/announcements/templates")
    TextModels.Templates templates(@AuthenticationPrincipal AccountPrincipal who) {
        targets.requireAnnouncements(who);
        return texts.announcementTemplates();
    }

    @PostMapping("/api/v1/announcements/preview")
    AnnouncementWrite.Preview preview(@AuthenticationPrincipal AccountPrincipal who, @RequestBody AnnouncementWrite.Draft body) {
        return write.preview(who, body);
    }

    @PostMapping("/api/v1/announcements")
    @ResponseStatus(HttpStatus.CREATED)
    AnnouncementWrite.Created create(@AuthenticationPrincipal AccountPrincipal who, @RequestBody AnnouncementWrite.Draft body, HttpServletRequest request) {
        return write.create(who, body, request.getRemoteAddr());
    }

    /** RN-COM-06 (issue 1112): o agendado como está gravado, para a tela de edição. */
    @GetMapping("/api/v1/announcements/{id}")
    AnnouncementWrite.Editable find(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id) {
        return write.find(who, id);
    }

    @PutMapping("/api/v1/announcements/{id}")
    AnnouncementWrite.Preview update(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id, @RequestBody AnnouncementWrite.Draft body, HttpServletRequest request) {
        return write.update(who, id, body, request.getRemoteAddr());
    }

    @DeleteMapping("/api/v1/announcements/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void cancel(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id, HttpServletRequest request) {
        announcements.cancel(who, id, request.getRemoteAddr());
    }
}
