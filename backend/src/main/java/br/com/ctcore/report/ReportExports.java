package br.com.ctcore.report;

import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.permission.Access;
import br.com.ctcore.permission.Permission;
import br.com.ctcore.permission.Permissions;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

/** RN-EXP-04 (issue 163): registro da exportação de um relatório. O CSV sai da tela; aqui só entra o que foi exportado, sem nomes nem valores. */
@Service
public class ReportExports {
    private final ReportScope scope;
    private final OrganizationTransactions transactions;
    private final Permissions permissions;
    private final AuditService audit;

    public ReportExports(ReportScope scope, @Lazy OrganizationTransactions transactions, Permissions permissions, AuditService audit) {
        this.scope = scope;
        this.transactions = transactions;
        this.permissions = permissions;
        this.audit = audit;
    }

    /** {@code report} é o código do relatório, dado pelo servidor. */
    public void record(AccountPrincipal who, String report, ReportPeriod period, int rows, String ip) {
        var resolved = scope.resolve(who);
        if (permissions.effective(who).get(Permission.EXPORT_LISTS) == Access.NONE) throw new AccessDeniedException("Permission denied");
        // A linha do Coordenador é da organização; a do Administrador leva a unidade dele, para ele a ver na auditoria.
        UUID unit = who.role() == Role.COORDINATOR ? null : resolved.units().get(0).id();
        Map<String, Object> used = new HashMap<>();
        used.put("report", report);
        used.put("from", period.from().toString());
        used.put("to", period.to().toString());
        used.put("rows", rows);
        transactions.execute(() -> {
            audit.record(new AuditEntry(new AuditActor(AuditActor.Type.ACCOUNT, who.accountId(), who.role().name()), "report.exported", "report",
                    who.organizationId().toString(), unit, null, used, null, ip));
            return null;
        });
    }
}
