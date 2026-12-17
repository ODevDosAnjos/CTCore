package br.com.ctcore.organization;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.TwoFactorService;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.modality.UnitModalities;
import br.com.ctcore.organization.UnitSettings.Settings;
import br.com.ctcore.organization.UnitUpdate.Reminders;
import br.com.ctcore.organization.UnitUpdate.TeacherPermissions;
import br.com.ctcore.permission.Permission;
import br.com.ctcore.permission.PermissionTable;
import br.com.ctcore.permission.Scope;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

/**
 * RF-ORG-10: Configurações › Visão geral, só leitura. Junta as fontes das abas (UnitList, UnitSettings, UnitModalities) das unidades ativas que o
 * vínculo alcança em UNIT_SETTINGS e, só para o Coordenador, a equipe de gestão. Sem e-mail, chave Pix nem token na resposta.
 */
@Service
public class SettingsOverview {
    public record Ref(UUID id, String name) {}

    public record UnitColumn(UUID id, String name, String shortName, int administratorCount, boolean enrollmentFeeEnabled, long enrollmentFeeCents,
            int dueDay, int remindersOn, boolean directoryEnabled, int linksOn, int portalRequestsOn, int trialLimit, int teacherPermissionsOn,
            List<Ref> modalities) {}

    public record Person(UUID linkId, String name, String role, List<Ref> units, boolean twoFactorEnabled, OffsetDateTime lastAccessAt) {}

    /** {@code people} é {@code null} para quem não alcança a organização toda (Administrador). */
    public record View(List<UnitColumn> units, List<Person> people) {}

    private record Member(UUID linkId, UUID accountId, String name, String role, OffsetDateTime lastAccessAt) {}

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final UnitList unitList;
    private final UnitSettings unitSettings;
    private final UnitModalities modalities;
    private final TwoFactorService twoFactor;

    public SettingsOverview(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, UnitList unitList, UnitSettings unitSettings,
            UnitModalities modalities, TwoFactorService twoFactor) {
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.unitList = unitList;
        this.unitSettings = unitSettings;
        this.modalities = modalities;
        this.twoFactor = twoFactor;
    }

    public View read(AccountPrincipal who) {
        // ponytail: uma leitura por unidade; RN-ORG-05 limita a 10 unidades.
        List<UnitColumn> units = unitList.list(who).stream().filter(UnitList.UnitSummary::active).map(u -> column(who, u)).toList();
        boolean wholeOrganization = PermissionTable.grant(who.role(), Permission.UNIT_SETTINGS).scope() == Scope.ALL;
        return new View(units, wholeOrganization ? people(who.organizationId()) : null);
    }

    private UnitColumn column(AccountPrincipal who, UnitList.UnitSummary u) {
        Settings s = transactions.execute(() -> unitSettings.load(u.id())).orElseThrow().settings();
        List<Ref> offered = modalities.list(who, u.id()).items().stream().filter(UnitModalities.Item::offered).map(m -> new Ref(m.id(), m.name())).toList();
        return new UnitColumn(u.id(), u.name(), u.shortName(), u.administrators().size(), s.enrollmentFeeEnabled(), s.enrollmentFeeCents(), s.dueDay(),
                s.remindersEnabled() ? reminders(s.reminders()) : 0, s.directoryEnabled(), on(s.trialLinkEnabled(), s.selfRegistrationLinkEnabled()),
                on(s.portalRequests().classChange(), s.portalRequests().newModality(), s.portalRequests().planChange()), s.trialLimit(),
                teacher(s.teacherPermissions()), offered);
    }

    private static int reminders(Reminders r) {
        return on(r.before().enabled(), r.due().enabled(), r.afterFirst().enabled(), r.afterSecond().enabled());
    }

    private static int teacher(TeacherPermissions t) {
        return on(t.announcements(), t.agendaEdit(), t.studentContacts(), t.trialClasses(), t.studentRecord());
    }

    private static int on(Boolean... flags) {
        int n = 0;
        for (Boolean f : flags) if (Boolean.TRUE.equals(f)) n++;
        return n;
    }

    // D4: Coordenador e Administradores com vínculo ativo; Coordenador primeiro, depois por nome.
    private List<Person> people(UUID org) {
        Map<UUID, List<Ref>> unitsByLink = new HashMap<>();
        List<Member> members = transactions.execute(() -> {
            jdbc.sql("select lu.link_id, u.id, u.name from account_link_unit lu join unit u on u.id = lu.unit_id "
                    + "where lu.organization_id = :org order by u.name, u.id").param("org", org)
                    .query((rs, n) -> unitsByLink.computeIfAbsent(rs.getObject(1, UUID.class), k -> new ArrayList<>())
                            .add(new Ref(rs.getObject(2, UUID.class), rs.getString(3)))).list();
            return jdbc.sql("select l.id, a.id, a.name, l.role, a.last_access_at from account_link l join account a on a.id = l.account_id "
                    + "where l.organization_id = :org and l.role in ('COORDINATOR', 'ADMINISTRATOR') and l.status = 'ACTIVE' "
                    + "order by l.role = 'COORDINATOR' desc, lower(a.name), l.id").param("org", org)
                    .query((rs, n) -> new Member(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class), rs.getString(3), rs.getString(4),
                            rs.getObject(5, OffsetDateTime.class))).list();
        });
        // As duas etapas ficam no escopo da conta (RLS por conta): fora da transação da organização, como em AdminTwoFactorPolicy.
        return members.stream().map(m -> new Person(m.linkId(), m.name(), m.role(), unitsByLink.getOrDefault(m.linkId(), List.of()),
                twoFactor.enabled(m.accountId()), m.lastAccessAt())).toList();
    }
}
