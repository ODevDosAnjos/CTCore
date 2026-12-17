package br.com.ctcore.subscription;

import br.com.ctcore.identity.ScopedAudit;
import br.com.ctcore.isolation.OrganizationContext;
import br.com.ctcore.isolation.OrganizationTransactions;
import java.util.UUID;
import java.util.function.Supplier;

/** Transação no escopo da organização para rotina do sistema ou serviço interno: abre também o contexto que a auditoria exige, se ainda não houver (o da requisição serve). */
public final class Scope {
    private Scope() {}

    public static <T> T run(OrganizationTransactions transactions, UUID org, Supplier<T> work) {
        if (OrganizationContext.permits(org)) return transactions.provision(org, work);
        try (var ignored = OrganizationContext.open(ScopedAudit.system(org))) {
            return transactions.provision(org, work);
        }
    }
}
