package br.com.ctcore.notification;

import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;

/** #1288: vínculo de portal e leitura dos avisos automáticos gravados, direto no banco (administrador), para os testes dos emissores. */
public final class PortalNoticeFixtures {
    private PortalNoticeFixtures() {}

    /** O vínculo que dá entrada no portal ({@code STUDENT} ou {@code GUARDIAN}); repetir não muda nada. */
    public static void link(JdbcTemplate db, UUID org, UUID account, String role) {
        db.update("insert into account_link (account_id, organization_id, role, status) values (?, ?, ?, 'ACTIVE') on conflict do nothing", account, org, role);
    }

    /** Dá ao aluno uma conta com vínculo de aluno (a que ele já tem, ou uma nova). */
    public static UUID studentAccount(JdbcTemplate db, UUID student) {
        var row = db.queryForMap("select organization_id, account_id from student where id = ?", student);
        UUID account = (UUID) row.get("account_id");
        if (account == null) {
            account = UUID.randomUUID();
            db.update("insert into account (id, email, status) values (?, ?, 'ACTIVE')", account, "portal-" + account + "@example.com");
            db.update("update student set account_id = ? where id = ?", account, student);
        }
        link(db, (UUID) row.get("organization_id"), account, "STUDENT");
        return account;
    }

    /** Vínculo de responsável para todas as contas dos responsáveis do aluno. */
    public static void guardianLinks(JdbcTemplate db, UUID student) {
        db.query("select sg.organization_id, g.account_id from student_guardian sg join guardian g on g.id = sg.guardian_id where sg.student_id = ?",
                rs -> {
                    link(db, rs.getObject(1, UUID.class), rs.getObject(2, UUID.class), "GUARDIAN");
                }, student);
    }

    /** Uma linha por destinatário: type, category, title, body, ref_type, ref_id, ref_date, unit_id, modality_id, account_id e student_id. */
    public static List<Map<String, Object>> rows(JdbcTemplate db, String type) {
        return db.queryForList("select n.type, n.category, n.title, n.body, n.ref_type, n.ref_id, n.ref_date::text as ref_date, n.unit_id, n.modality_id, r.account_id, "
                + "r.student_id, n.id as notice_id from portal_notice n join portal_notice_recipient r on r.notice_id = n.id where n.type = ? order by n.created_at, r.account_id, r.student_id", type);
    }

    /** As contas que receberam avisos do tipo, uma vez cada. */
    public static List<UUID> accounts(JdbcTemplate db, String type) {
        return rows(db, type).stream().map(r -> (UUID) r.get("account_id")).distinct().toList();
    }

    public static int count(JdbcTemplate db) {
        return db.queryForObject("select count(*) from portal_notice", Integer.class);
    }
}
