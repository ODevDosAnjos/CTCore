package br.com.ctcore.billing;

import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Issue 1173: ordem única das travas do dinheiro: tentativa ou comprovante, aluno, cobrança, contador de recibo. Quem trava cobrança e depois toca o aluno (pagamento, comprovante,
 * parcela) ou outra cobrança passa por aqui antes. O aluno vem primeiro porque o encerramento, a reativação e o bloqueio já começam por ele.
 */
public final class ChargeLocks {
    private ChargeLocks() {}

    /** Dentro da transação: trava os alunos e depois as cobranças, cada grupo em ordem de id do banco (a do {@code UUID} do Java é outra). Id que não existe é ignorado. */
    public static void lock(JdbcClient jdbc, UUID org, List<UUID> chargeIds) {
        if (chargeIds.isEmpty()) return;
        jdbc.sql("select id from student where organization_id = :org and id in (select student_id from charge where organization_id = :org and id in (:ids)) "
                + "order by id for no key update").param("org", org).param("ids", chargeIds).query(UUID.class).list();
        jdbc.sql("select id from charge where organization_id = :org and id in (:ids) order by id for update").param("org", org).param("ids", chargeIds).query(UUID.class).list();
    }
}
