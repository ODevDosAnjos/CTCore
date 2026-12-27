package br.com.ctcore.mail;

import br.com.ctcore.isolation.OrganizationTransactions;
import java.time.Clock;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

/** RN-COB-17 (D4): o provedor real chama {@link #register} quando o e-mail é aberto (Sprint 22); até lá nada o chama. */
@Service
public class EmailOpens {
    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final Clock clock;

    public EmailOpens(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, Clock clock) {
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.clock = clock;
    }

    /** Idempotente: só a primeira abertura grava. O provedor só traz o id: a organização da mensagem vem do banco (RN-ORG-02). */
    public void register(UUID messageId) {
        UUID org = jdbc.sql("select email_message_organization(:id)").param("id", messageId).query((rs, n) -> rs.getObject(1, UUID.class)).list().get(0);
        transactions.provision(org, () -> jdbc.sql("update email_message set opened_at = :now where id = :id and opened_at is null").param("now", java.time.OffsetDateTime.now(clock)).param("id", messageId).update());
    }
}
