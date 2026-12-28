package br.com.ctcore.student;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.Role;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** RF-PNL-07 (D4): organização sem termo próprio usa o modelo atual do painel, sem novo aceite. */
class PlatformDocumentsUseIT extends PortalTermBase {
    static final String MODEL = "Modelo de matrícula publicado no painel da plataforma.";
    static final String IMAGE = "Modelo de uso de imagem publicado no painel da plataforma.";

    @AfterEach
    void seededOnly() {
        adminJdbc().update("delete from platform_document where version > 1 and requires_acceptance");
    }

    private void model(String kind, String body) {
        adminJdbc().update("insert into platform_document (kind, version, body) values (?, 2, ?)", kind, body);
    }

    @Test
    @DisplayName("RF-PNL-07 CA5: modelo novo vale para quem não tem termo próprio, na versão 0, sem chamar de novo quem já aceitou")
    void newModel() throws Exception {
        Tenant t = tenant();
        Tenant own = tenant();
        publish(own, "ENROLLMENT", 1, true);
        UUID acc = account("aluno@portal.example"), acc2 = account("outro@portal.example"), acc3 = account("proprio@portal.example");
        UUID s = enrolledAdult(t, "Aluno Um", acc);
        enrolledAdult(t, "Aluno Dois", acc2);
        enrolledAdult(own, "Aluno Três", acc3);
        assertThat(post(portal(t, acc, Role.STUDENT), s, "{\"version\":0,\"imageUse\":true}").getStatus()).isEqualTo(201);

        model("ENROLLMENT", MODEL);
        model("IMAGE_USE", IMAGE);

        var pending = body(get(portal(t, acc2, Role.STUDENT), "/term")).get(0);
        assertThat(pending.get("term").get("version").asInt()).isZero();
        assertThat(pending.get("term").get("body").asText()).contains(MODEL);
        assertThat(pending.get("imageUse").get("body").asText()).isEqualTo(IMAGE);
        assertThat(body(get(portal(t, acc, Role.STUDENT), "/term"))).isEmpty();
        assertThat(body(get(portal(t, acc, Role.STUDENT), "/students/" + s + "/image-use")).get("granted").asBoolean()).isTrue();
        assertThat(body(get(portal(own, acc3, Role.STUDENT), "/term")).get(0).get("term").get("body").asText()).contains(TEXT).doesNotContain(MODEL);
    }
}
