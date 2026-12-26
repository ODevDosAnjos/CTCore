package br.com.ctcore.home;

import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.organization.UnitScope;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

/** RF-CAD-05: "Primeiros passos" calculados dos dados atuais, sem estado próprio (D1). Só leitura, sem auditoria. */
@Service
public class GettingStarted {
    /** unitId: a primeira unidade pendente nos passos de unidade; nulo nos passos da organização e nos feitos. */
    public record Step(Id id, boolean done, UUID unitId) {}

    public record View(List<Step> steps) {}

    private enum Rule { ORGANIZATION, ANY_UNIT, EVERY_UNIT }

    /** Cada consulta devolve os ids das unidades que atendem (ou a própria organização). A ordem é a da tela (D2). */
    public enum Id {
        UNIT_DATA(Rule.EVERY_UNIT, true, "select id from unit where organization_id = :org and btrim(address) <> '' "
                + "and (btrim(phone) <> '' or btrim(email) <> '')"),
        LOGO(Rule.ORGANIZATION, false, "select id from organization where id = :org and logo_url is not null"),
        MODALITIES(Rule.ORGANIZATION, false, "select modality_id from organization_modality where organization_id = :org and active"),
        PLANS(Rule.ANY_UNIT, true, "select unit_id from plan where organization_id = :org and status = 'ACTIVE'"),
        TEACHERS(Rule.ANY_UNIT, true, "select tu.unit_id from teacher_unit tu join teacher t on t.id = tu.teacher_id and t.organization_id = tu.organization_id "
                + "where tu.organization_id = :org and t.status = 'ACTIVE'"),
        CLASSES(Rule.ANY_UNIT, true, "select unit_id from training_class where organization_id = :org and status = 'ACTIVE'"),
        STUDENTS(Rule.ANY_UNIT, true, "select registered_unit_id from student where organization_id = :org"),
        PAYMENT_ACCOUNT(Rule.EVERY_UNIT, false, "select unit_id from unit_payment_account where organization_id = :org and state in ('CONNECTED', 'NOT_USED')"),
        PIX_KEY(Rule.EVERY_UNIT, true, "select unit_id from unit_settings where organization_id = :org and btrim(pix_key) <> ''"),
        ADMINISTRATORS(Rule.EVERY_UNIT, false, "select lu.unit_id from account_link_unit lu join account_link l on l.id = lu.link_id "
                + "where l.organization_id = :org and l.role = 'ADMINISTRATOR' and l.status in ('ACTIVE', 'PENDING')");

        private final Rule rule;
        private final boolean administrator;
        private final String sql;

        Id(Rule rule, boolean administrator, String sql) {
            this.rule = rule;
            this.administrator = administrator;
            this.sql = sql;
        }
    }

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final UnitScope scope;

    public GettingStarted(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, UnitScope scope) {
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.scope = scope;
    }

    public View read(AccountPrincipal who, UUID unitId) {
        // R6: só Coordenador e Administrador.
        if (who == null || who.role() != Role.COORDINATOR && who.role() != Role.ADMINISTRATOR) throw new AccessDeniedException("Permission denied");
        List<UUID> units = scope.reachable(who).units().stream().map(UnitScope.Reachable::id).filter(id -> unitId == null || id.equals(unitId)).toList();
        if (unitId != null && units.isEmpty()) throw new ApiStatusException(ErrorCode.NOT_FOUND);
        if (units.isEmpty()) return new View(List.of());
        List<Id> ids = Arrays.stream(Id.values()).filter(id -> who.role() == Role.COORDINATOR || id.administrator).toList();
        return new View(transactions.execute(() -> steps(who.organizationId(), units, ids)));
    }

    /** RF-PNL-03: a visão do Coordenador (todas as unidades ativas) para a ficha do painel; quem chama confere a equipe da plataforma. */
    public List<Step> ofOrganization(UUID org) {
        return transactions.provision(org, () -> {
            List<UUID> units = jdbc.sql("select id from unit where organization_id = :org and active order by name, id").param("org", org).query(UUID.class).list();
            return units.isEmpty() ? List.of() : steps(org, units, List.of(Id.values()));
        });
    }

    private List<Step> steps(UUID org, List<UUID> units, List<Id> ids) {
        List<Step> steps = new ArrayList<>();
        for (Id id : ids) {
            List<UUID> found = jdbc.sql(id.sql).param("org", org).query(UUID.class).list();
            UUID pending = id.rule == Rule.ORGANIZATION ? null : units.stream().filter(u -> !found.contains(u)).findFirst().orElse(null);
            boolean done = switch (id.rule) {
                case ORGANIZATION -> !found.isEmpty();
                case ANY_UNIT -> units.stream().anyMatch(found::contains);
                case EVERY_UNIT -> pending == null;
            };
            steps.add(new Step(id, done, done ? null : pending));
        }
        return steps;
    }
}
