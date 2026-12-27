package br.com.ctcore.identity;

import static org.assertj.core.api.Assertions.assertThat;

import jakarta.servlet.http.Cookie;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpMethod;
import br.com.ctcore.platform.PlatformNoticeMail;

/** RF-PNL-08 (CA7, CA8): o aviso importante sai uma vez, por e-mail, ao Coordenador de cada organização ativa. */
@Import({AuthBase.Config.class})
class PlatformNoticeMailIT extends PlatformNoticesBase {
    private static final List<String> COORDINATOR = List.of("COORDINATOR");

    @Autowired PlatformNoticeMail mail;
    @Autowired org.springframework.context.MessageSource messages;

    /** Organização com unidade ativa (ativa) ou sem ela (cancelada) e um Coordenador ativo. */
    private UUID organization(String name, boolean active) {
        UUID org = org(name);
        UUID unit = unit(org);
        if (!active) admin.update("update unit set active = false where id = ?", unit);
        UUID account = account(name.toLowerCase() + "@example.test");
        link(account, org, "COORDINATOR", "ACTIVE");
        return org;
    }

    private int mails(String subject) {
        return admin.queryForObject("select count(*) from email_message where template = 'NOTIFICATION_URGENT' and subject = ?", Integer.class, subject);
    }

    private int bells(UUID notice) {
        return admin.queryForObject("select count(*) from notification where type = 'PLATFORM_NOTICE' and ref_id = ?", Integer.class, notice);
    }

    @Test
    @DisplayName("CA7: aviso importante no ar vai aos Coordenadores das organizações ativas, com título no assunto e texto no corpo; de novo não duplica; não importante, agendado e encerrado não enviam")
    void sendOnce() throws Exception {
        organization("Alfa", true);
        organization("Beta", true);
        organization("Gama", false);
        Cookie owner = staff("OWNER");
        UUID id = create(owner, notice("Atualização importante", COORDINATOR, true, "2026-10-17", "2026-10-20"));
        assertThat(mails("Atualização importante")).isEqualTo(2);
        assertThat(bells(id)).isEqualTo(2);
        assertThat(messages.getMessage("notification.PLATFORM_NOTICE.body", new Object[] {"Atualização importante", "Texto do aviso para a gestão."}, java.util.Locale.of("pt", "BR"))).isEqualTo("Texto do aviso para a gestão.");
        assertThat(admin.queryForObject("select count(*) from email_message where subject = 'Atualização importante' and to_email = 'gama@example.test'", Integer.class)).isZero();
        assertThat(read(NOTICES, owner).get(0).path("emailSent").asBoolean()).isTrue();

        assertThat(mail.sendDue()).isZero();
        assertThat(mails("Atualização importante")).isEqualTo(2);

        create(owner, notice("Sem e-mail", COORDINATOR, false, "2026-10-17", "2026-10-20"));
        create(owner, notice("Agendado importante", COORDINATOR, true, "2026-10-18", "2026-10-20"));
        UUID ended = create(owner, notice("Encerrado importante", COORDINATOR, true, "2026-10-18", "2026-10-20"));
        assertThat(status(HttpMethod.POST, NOTICES + "/" + ended + "/end", null, owner)).isEqualTo(204);
        assertThat(mail.sendDue()).isZero();
        assertThat(mails("Sem e-mail") + mails("Agendado importante") + mails("Encerrado importante")).isZero();
    }

    @Test
    @DisplayName("CA8: o aviso agendado sai quando a data chega, uma vez; editar o texto não reenvia; passar de não importante a importante envia uma vez")
    void scheduledAndEdited() throws Exception {
        organization("Alfa", true);
        Cookie owner = staff("OWNER");
        UUID id = create(owner, notice("Para amanhã", COORDINATOR, true, "2026-10-18", "2026-10-20"));
        UUID later = create(owner, notice("Vira importante", COORDINATOR, false, "2026-10-17", "2026-10-25"));
        assertThat(mails("Para amanhã")).isZero();

        clock.now = Instant.parse("2026-10-18T12:00:00Z");
        assertThat(mail.sendDue()).isEqualTo(1);
        assertThat(mails("Para amanhã")).isEqualTo(1);
        assertThat(mail.sendDue()).isZero();

        Cookie owner2 = staff("OWNER");
        var edited = notice("Para amanhã", COORDINATOR, true, "2026-10-18", "2026-10-21");
        edited.put("text", "Texto novo do aviso.");
        assertThat(status(HttpMethod.PUT, NOTICES + "/" + id, edited, owner2)).isEqualTo(204);
        assertThat(mails("Para amanhã")).isEqualTo(1);

        assertThat(status(HttpMethod.PUT, NOTICES + "/" + later, notice("Vira importante", COORDINATOR, true, "2026-10-17", "2026-10-25"), owner2)).isEqualTo(204);
        assertThat(mails("Vira importante")).isEqualTo(1);
        assertThat(status(HttpMethod.PUT, NOTICES + "/" + later, notice("Vira importante", COORDINATOR, true, "2026-10-17", "2026-10-26"), owner2)).isEqualTo(204);
        assertThat(mails("Vira importante")).isEqualTo(1);
    }
}
