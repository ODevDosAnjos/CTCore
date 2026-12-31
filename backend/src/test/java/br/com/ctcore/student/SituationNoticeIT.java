package br.com.ctcore.student;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.deactivation.SituationNotice;
import br.com.ctcore.identity.Role;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Import;

/** RN-INA-10 (issue 109): e-mail e auditoria das mudanças de situação. */
@Import(PortalClock.class)
class SituationNoticeIT extends SituationBase {
    @Autowired SituationNotice notice;

    private List<String> templates(String to) {
        return adminJdbc().queryForList("select template from email_message where to_email = ? order by template", String.class, to);
    }

    @Test
    @DisplayName("CA8: encerrar manda um e-mail ao aluno e audita")
    void ended() throws Exception {
        Tenant t = tenant();
        UUID s = student(t, "Aluno Um", "1990-01-01", null);
        adminJdbc().update("update student set email = 'aluno@portal.example' where id = ?", s);
        Setup a = setup(t, s, 0);
        assertThat(end(coordinator(t), s, a.row())).isEqualTo(200);
        assertThat(templates("aluno@portal.example")).containsExactly("MODALITY_ENDED");
        assertThat(adminJdbc().queryForObject("select count(*) from audit_log where action = 'student.modality_ended' and organization_id = ?", Integer.class, t.orgId())).isEqualTo(1);
    }

    @Test
    @DisplayName("CA8: encerramento com pedido do portal aberto manda só a resposta do pedido")
    void endedByRequest() throws Exception {
        Tenant t = tenant();
        UUID acc = account("aluno@portal.example");
        UUID s = student(t, "Aluno Um", "1990-01-01", acc);
        adminJdbc().update("update student set email = 'aluno@portal.example' where id = ?", s);
        Setup a = setup(t, s, 0);
        accepted(t, s, acc);
        assertThat(request(portal(t, acc, Role.STUDENT), s, closure(a, "SCHEDULE")).getStatus()).isEqualTo(201);
        adminJdbc().update("delete from email_message");
        assertThat(end(coordinator(t), s, a.row())).isEqualTo(200);
        assertThat(templates("aluno@portal.example")).containsExactly("PORTAL_REQUEST");
    }

    @Test
    @DisplayName("CA8, issue 1289: o bloqueio vai ao responsável financeiro do menor; a reativação não manda e-mail; sem endereço, nada")
    void blockedAndReactivated() {
        Tenant t = tenant();
        UUID s = student(t, "Aluno Menor", TODAY.minusYears(10).toString(), null);
        guardian(t, account("responsavel@portal.example"), "52998224725", true, s);
        Setup a = setup(t, s, 0);
        notice.send(t.orgId(), s, a.row(), SituationNotice.Change.BLOCKED);
        notice.send(t.orgId(), s, a.row(), SituationNotice.Change.REACTIVATED);
        assertThat(templates("responsavel@portal.example")).containsExactly("MODALITY_BLOCKED");

        UUID silent = student(t, "Aluno Sem Email", "1990-01-01", null);
        Setup b = setup(t, silent, 1);
        notice.send(t.orgId(), silent, b.row(), SituationNotice.Change.BLOCKED);
        notice.send(t.orgId(), s, UUID.randomUUID(), SituationNotice.Change.BLOCKED); // falha no preparo: registra e segue
        assertThat(adminJdbc().queryForObject("select count(*) from email_message where organization_id = ?", Integer.class, t.orgId())).isEqualTo(1);
    }
}
