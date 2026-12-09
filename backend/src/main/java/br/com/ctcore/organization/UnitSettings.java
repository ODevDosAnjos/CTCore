package br.com.ctcore.organization;

import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.integration.MapLocator;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.organization.UnitUpdate.DueReminder;
import br.com.ctcore.organization.UnitUpdate.Reminder;
import br.com.ctcore.organization.UnitUpdate.Reminders;
import br.com.ctcore.organization.UnitUpdate.TeacherPermissions;
import br.com.ctcore.permission.Access;
import br.com.ctcore.permission.Permission;
import br.com.ctcore.permission.PermissionTable;
import br.com.ctcore.permission.Permissions;
import br.com.ctcore.storage.FileStorage;
import com.fasterxml.jackson.annotation.JsonIgnore;
import java.math.BigDecimal;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.OffsetDateTime;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

/**
 * RF-ORG-04: dados e configurações de uma unidade. Coordenador em qualquer unidade da organização, Administrador só nas suas
 * (linha UNIT_SETTINGS). Unidade de outra organização responde 404, igual a id inexistente.
 */
@Service
public class UnitSettings {
    public record UnitChoice(UUID id, String name, String shortName, String city, boolean active, PaymentAccount paymentAccount) {}

    /** RF-PAG-01 (D2): derivada da referência da conta e do motivo da perda; a referência nunca sai do servidor. */
    public enum PaymentAccount { NOT_CONNECTED, CONNECTED, DISCONNECTED, TOKEN_EXPIRED }

    /** RN-PAG-04a: meios online ligados na unidade. */
    public record OnlineMethods(boolean pix, boolean creditCard, boolean debitCard, boolean bankSlip, boolean automaticDebit) {}

    public record Settings(int dueDay, boolean enrollmentFeeEnabled, long enrollmentFeeCents, Map<String, Long> feesCents,
            String pixKey, PaymentAccount paymentAccount, OffsetDateTime paymentAccountAt, String paymentAccountBy, Reminders reminders, TeacherPermissions teacherPermissions,
            boolean directoryEnabled, boolean trialLinkEnabled, boolean selfRegistrationLinkEnabled, boolean remindersEnabled,
            int remindersHour, int trialLimit, PortalRequests portalRequests, OnlineMethods onlineMethods, boolean pixKeyFallbackEnabled) {}

    /** RN-MAT-16a: pedidos pelo portal ligados na unidade. */
    public record PortalRequests(boolean classChange, boolean newModality, boolean planChange) {}

    /** #627 (D7): foto da unidade; {@code id} é o nome do arquivo sem extensão e {@code url} a URL assinada temporária. */
    public record Photo(String id, String url, @JsonIgnore String file) {
        static Photo of(String file) {
            int dot = file.lastIndexOf('.');
            return new Photo(dot < 0 ? file : file.substring(0, dot), null, file);
        }
    }

    public record UnitDetail(UUID id, String name, String shortName, String postalCode, String address, String city, Double latitude,
            Double longitude, String phone, String email, String whatsapp, String cnpj, String legalName, boolean active, String timezone, Settings settings, int version,
            LastChange lastChange, String about, String instagram, List<OpeningHours.Period> openingHours, Photo coverPhoto, List<Photo> photos) {
        UnitDetail with(LastChange last) {
            return new UnitDetail(id, name, shortName, postalCode, address, city, latitude, longitude, phone, email, whatsapp, cnpj, legalName,
                    active, timezone, settings, version, last, about, instagram, openingHours, coverPhoto, photos);
        }

        UnitDetail with(Photo cover, List<Photo> all) {
            return new UnitDetail(id, name, shortName, postalCode, address, city, latitude, longitude, phone, email, whatsapp, cnpj, legalName,
                    active, timezone, settings, version, lastChange, about, instagram, openingHours, cover, all);
        }
    }

    private static final Logger LOG = LoggerFactory.getLogger(UnitSettings.class);

    // Valores diferentes nos dois lados, senão o AuditService descartaria o campo como "sem mudança".
    private static final String CHANGED = "[alterado]";
    private static final String PREVIOUS = "[anterior]";
    private static final Set<String> HIDDEN = Set.of("pixKey", "cnpj");
    private static final String SELECT = """
            select u.id, u.name, u.short_name, u.postal_code, u.address, u.city, u.latitude, u.longitude, u.phone, u.email, u.whatsapp,
                   u.cnpj, u.active, s.due_day, s.enrollment_fee_enabled, s.enrollment_fee_cents, %s, s.pix_key,
                   s.payment_account_reference is not null, s.reminder_before_enabled, s.teacher_permissions, s.directory_enabled,
                   s.trial_link_enabled, s.self_registration_link_enabled, u.version, s.reminders_enabled, s.reminders_hour, u.timezone, s.trial_limit, u.legal_name,
                   s.reminder_before_days, s.reminder_due_enabled, s.reminder_after_first_enabled, s.reminder_after_first_days,
                   s.reminder_after_second_enabled, s.reminder_after_second_days,
                   u.about as unit_about, u.instagram as unit_instagram, u.opening_hours::text as unit_hours, u.cover_photo as unit_cover,
                   u.photos as unit_photos, s.portal_class_change_enabled, s.portal_new_modality_enabled, s.portal_plan_change_enabled,
                   s.payment_lost_reason, s.payment_status_at, s.payment_connected_by, s.online_pix_enabled, s.online_credit_card_enabled,
                   s.online_debit_card_enabled, s.online_bank_slip_enabled, s.online_automatic_debit_enabled, s.pix_key_fallback_enabled
            from unit u join unit_settings s on s.unit_id = u.id and s.organization_id = u.organization_id
            """.formatted(String.join(", ", UnitUpdate.FEE_COLUMNS.values().stream().map(c -> "s." + c).toList()));

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final Permissions permissions;
    private final AuditService audit;
    private final MapLocator locator;
    private final FileStorage storage;

    public UnitSettings(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, Permissions permissions, AuditService audit,
            MapLocator locator, FileStorage storage) {
        this.storage = storage;
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.permissions = permissions;
        this.audit = audit;
        this.locator = locator;
    }

    /** Unidades sobre as quais o vínculo tem UNIT_SETTINGS: todas para o Coordenador, só as suas para o Administrador. */
    public List<UnitChoice> mine(AccountPrincipal who) {
        requireRole(who);
        List<UnitChoice> all = transactions.execute(() -> jdbc
                .sql("select u.id, u.name, u.short_name, u.city, u.active, s.payment_account_reference is not null, s.payment_lost_reason "
                        + "from unit u join unit_settings s on s.unit_id = u.id and s.organization_id = u.organization_id "
                        + "where u.organization_id = :org order by u.name, u.id")
                .param("org", who.organizationId())
                .query((rs, i) -> new UnitChoice(rs.getObject(1, UUID.class), rs.getString(2), rs.getString(3), rs.getString(4), rs.getBoolean(5),
                        account(rs.getBoolean(6), rs.getString(7))))
                .list());
        return all.stream().filter(u -> permissions.grant(who, Permission.UNIT_SETTINGS, u.id()) != Access.NONE).toList();
    }

    /** Acesso do vínculo a UNIT_SETTINGS na unidade; 404 se a unidade não é da organização da sessão (para quem guarda dados por unidade). */
    public Access access(AccountPrincipal who, UUID unitId) {
        requireRole(who);
        int found = transactions.execute(() -> jdbc.sql("select count(*) from unit where id = :id and organization_id = :org")
                .param("id", unitId).param("org", who.organizationId()).query(Integer.class).single());
        if (found == 0) throw new ApiStatusException(ErrorCode.NOT_FOUND);
        return permissions.grant(who, Permission.UNIT_SETTINGS, unitId);
    }

    public UnitDetail read(AccountPrincipal who, UUID unitId) {
        UnitDetail detail = locate(who, unitId);
        if (permissions.grant(who, Permission.UNIT_SETTINGS, unitId) == Access.NONE) throw new AccessDeniedException("Permission denied");
        return detail;
    }

    public UnitDetail update(AccountPrincipal who, UUID unitId, String ifMatch, UnitUpdate request, String ip) {
        UnitDetail current = locate(who, unitId);
        if (permissions.grant(who, Permission.UNIT_SETTINGS, unitId) != Access.FULL) throw new AccessDeniedException("Permission denied");
        int expectedVersion = IfMatch.version(ifMatch);
        UnitUpdate next = request.validated();
        double[] coordinates = coordinates(current, next);
        return transactions.execute(() -> {
            // RNF-15: a trava vem antes da leitura, para a checagem de versão e a gravação serem atômicas.
            jdbc.sql("select id from unit where id = :id for update").param("id", unitId).query(UUID.class).optional();
            UnitDetail before = load(unitId).orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND));
            if (before.version() != expectedVersion) throw new ApiStatusException(ErrorCode.EDIT_CONFLICT);
            UnitUpdate.Settings s = next.settings();
            jdbc.sql("""
                    update unit set name = :name, postal_code = :cep, address = :address, city = :city, latitude = :lat, longitude = :lon,
                        phone = :phone, email = :email, whatsapp = :whatsapp, cnpj = :cnpj,
                        legal_name = :legalName, about = :about, instagram = :instagram, opening_hours = cast(:hours as jsonb) where id = :id""")
                    .param("name", next.name()).param("cep", next.postalCode()).param("address", next.address()).param("city", next.city())
                    .param("lat", coordinates == null ? null : BigDecimal.valueOf(coordinates[0]))
                    .param("lon", coordinates == null ? null : BigDecimal.valueOf(coordinates[1]))
                    .param("phone", next.phone()).param("email", next.email()).param("whatsapp", next.whatsapp()).param("cnpj", next.cnpj())
                    .param("legalName", next.legalName())
                    .param("about", next.about()).param("instagram", next.instagram()).param("hours", OpeningHours.json(next.openingHours()))
                    .param("id", unitId).update();
            StringBuilder fees = new StringBuilder();
            UnitUpdate.FEE_COLUMNS.forEach((key, column) -> fees.append(", ").append(column).append(" = :").append(key));
            var statement = jdbc.sql("""
                    update unit_settings set due_day = :due, enrollment_fee_enabled = :feeOn, enrollment_fee_cents = :fee,
                        pix_key = :pixKey, teacher_permissions = cast(:teacher as boolean[]),
                        reminder_before_enabled = :beforeOn, reminder_before_days = :beforeDays, reminder_due_enabled = :dueOn,
                        reminder_after_first_enabled = :firstOn, reminder_after_first_days = :firstDays,
                        reminder_after_second_enabled = :secondOn, reminder_after_second_days = :secondDays,
                        directory_enabled = :directory, trial_link_enabled = :trial, self_registration_link_enabled = :self,
                        reminders_enabled = :remOn, reminders_hour = :remHour, trial_limit = :trialLimit,
                        portal_class_change_enabled = :portalClass, portal_new_modality_enabled = :portalModality,
                        portal_plan_change_enabled = :portalPlan, online_pix_enabled = :onPix, online_credit_card_enabled = :onCredit,
                        online_debit_card_enabled = :onDebit, online_bank_slip_enabled = :onSlip, online_automatic_debit_enabled = :onAuto,
                        pix_key_fallback_enabled = :pixFallback"""
                    + fees + " where unit_id = :id")
                    .param("due", s.dueDay()).param("feeOn", s.enrollmentFeeEnabled()).param("fee", s.enrollmentFeeCents())
                    .param("pixKey", s.pixKey()).param("beforeOn", s.reminders().before().enabled()).param("beforeDays", s.reminders().before().days())
                    .param("dueOn", s.reminders().due().enabled())
                    .param("firstOn", s.reminders().afterFirst().enabled()).param("firstDays", s.reminders().afterFirst().days())
                    .param("secondOn", s.reminders().afterSecond().enabled()).param("secondDays", s.reminders().afterSecond().days())
                    .param("teacher", literal(teacher(s.teacherPermissions())))
                    .param("directory", s.directoryEnabled()).param("trial", s.trialLinkEnabled())
                    .param("self", s.selfRegistrationLinkEnabled()).param("remOn", s.remindersEnabled()).param("remHour", s.remindersHour()).param("trialLimit", s.trialLimit()).param("id", unitId)
                    .param("portalClass", s.portalRequests().classChange()).param("portalModality", s.portalRequests().newModality())
                    .param("portalPlan", s.portalRequests().planChange())
                    .param("onPix", s.onlineMethods().pix()).param("onCredit", s.onlineMethods().creditCard()).param("onDebit", s.onlineMethods().debitCard())
                    .param("onSlip", s.onlineMethods().bankSlip()).param("onAuto", s.onlineMethods().automaticDebit())
                    .param("pixFallback", s.pixKeyFallbackEnabled());
            for (var fee : s.feesCents().entrySet()) statement = statement.param(fee.getKey(), fee.getValue());
            statement.update();
            UnitDetail after = load(unitId).orElseThrow();
            Map<String, Object> was = new LinkedHashMap<>();
            Map<String, Object> now = new LinkedHashMap<>();
            Map<String, Object> flatBefore = flat(before);
            flat(after).forEach((key, value) -> {
                if (Objects.equals(value, flatBefore.get(key))) return;
                boolean hidden = HIDDEN.contains(key);
                was.put(key, hidden ? PREVIOUS : flatBefore.get(key));
                now.put(key, hidden ? CHANGED : value);
            });
            if (!now.isEmpty()) {
                jdbc.sql("update unit set version = version + 1 where id = :id").param("id", unitId).update();
                audit.record(new AuditEntry(new AuditActor(AuditActor.Type.ACCOUNT, who.accountId(), who.role().name()), "unit.update", "unit",
                        unitId.toString(), unitId, was, now, null, ip));
            }
            return loadWithLast(who, unitId).orElseThrow();
        });
    }

    /** Papéis sem a linha UNIT_SETTINGS (Professor, portal) são recusados sem consultar a unidade. */
    private void requireRole(AccountPrincipal who) {
        if (who == null || who.organizationId() == null || PermissionTable.grant(who.role(), Permission.UNIT_SETTINGS).access() == Access.NONE) {
            throw new AccessDeniedException("Permission denied");
        }
    }

    private UnitDetail locate(AccountPrincipal who, UUID unitId) {
        requireRole(who);
        return transactions.execute(() -> loadWithLast(who, unitId)).orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND));
    }

    /** Chamar dentro da transação com escopo da organização: a última alteração e as URLs assinadas das fotos. */
    Optional<UnitDetail> loadWithLast(AccountPrincipal who, UUID unitId) {
        return load(unitId).map(d -> d.with(LastChange.find(jdbc, who.organizationId(), "unit", unitId, LastChange.UNIT_ACTIONS)))
                .map(d -> d.with(signed(d.coverPhoto()), d.photos().stream().map(this::signed).filter(Objects::nonNull).toList()));
    }

    // Arquivo ausente no armazenamento vira foto omitida, com log (como a logo).
    private Photo signed(Photo photo) {
        if (photo == null) return null;
        try {
            return new Photo(photo.id(), storage.readUrl(photo.file()), photo.file());
        } catch (FileStorage.NotFound e) {
            LOG.warn("Unit photo file is missing from storage");
            return null;
        }
    }

    // Latitude e longitude enviadas valem; senão o CEP novo é geocodificado pela porta; CEP igual mantém as atuais (D3).
    private double[] coordinates(UnitDetail current, UnitUpdate next) {
        if (next.latitude() != null) return new double[] {next.latitude(), next.longitude()};
        if (Objects.equals(current.postalCode(), next.postalCode())) {
            return current.latitude() == null ? null : new double[] {current.latitude(), current.longitude()};
        }
        Optional<MapLocator.Coordinates> found = next.postalCode() == null ? Optional.empty() : locator.locate(next.postalCode());
        return found.map(c -> new double[] {c.latitude(), c.longitude()}).orElse(null);
    }

    Optional<UnitDetail> load(UUID unitId) {
        return jdbc.sql(SELECT + "where u.id = :id").param("id", unitId).query(UnitSettings::detail).optional();
    }

    private static UnitDetail detail(ResultSet rs, int i) throws SQLException {
        Map<String, Long> fees = new LinkedHashMap<>();
        int column = 17;
        for (String key : UnitUpdate.FEE_COLUMNS.keySet()) fees.put(key, rs.getLong(column++));
        Boolean[] teacher = (Boolean[]) rs.getArray(29).getArray();
        PaymentAccount account = account(rs.getBoolean(27), rs.getString("payment_lost_reason"));
        Settings settings = new Settings(rs.getInt(14), rs.getBoolean(15), rs.getLong(16), fees, rs.getString(26),
                account, rs.getObject("payment_status_at", OffsetDateTime.class), account == PaymentAccount.CONNECTED ? rs.getString("payment_connected_by") : null,
                reminders(rs),
                new TeacherPermissions(teacher[PermissionTable.teacherFlag(Permission.ANNOUNCEMENTS)],
                        teacher[PermissionTable.teacherFlag(Permission.AGENDA_EDIT)],
                        teacher[PermissionTable.teacherFlag(Permission.STUDENT_CONTACTS)],
                        teacher[PermissionTable.teacherFlag(Permission.TRIAL_CLASSES)],
                        teacher[PermissionTable.teacherFlag(Permission.STUDENT_RECORD)]),
                rs.getBoolean(30), rs.getBoolean(31), rs.getBoolean(32), rs.getBoolean(34), rs.getInt(35), rs.getInt(37),
                new PortalRequests(rs.getBoolean("portal_class_change_enabled"), rs.getBoolean("portal_new_modality_enabled"),
                        rs.getBoolean("portal_plan_change_enabled")),
                new OnlineMethods(rs.getBoolean("online_pix_enabled"), rs.getBoolean("online_credit_card_enabled"), rs.getBoolean("online_debit_card_enabled"),
                        rs.getBoolean("online_bank_slip_enabled"), rs.getBoolean("online_automatic_debit_enabled")),
                rs.getBoolean("pix_key_fallback_enabled"));
        return new UnitDetail(rs.getObject(1, UUID.class), rs.getString(2), rs.getString(3), rs.getString(4), rs.getString(5), rs.getString(6),
                number(rs.getBigDecimal(7)), number(rs.getBigDecimal(8)), rs.getString(9), rs.getString(10), rs.getString(11),
                rs.getString(12), rs.getString(38), rs.getBoolean(13), rs.getString(36), settings, rs.getInt(33), null,
                rs.getString("unit_about"), rs.getString("unit_instagram"), OpeningHours.parse(rs.getString("unit_hours")),
                rs.getString("unit_cover") == null ? null : Photo.of(rs.getString("unit_cover")),
                Arrays.stream((String[]) rs.getArray("unit_photos").getArray()).map(Photo::of).toList());
    }

    /** D2: referência preenchida é conectada; senão vale o motivo da perda; senão nunca conectada. */
    private static PaymentAccount account(boolean hasReference, String lostReason) {
        if (hasReference) return PaymentAccount.CONNECTED;
        return lostReason == null ? PaymentAccount.NOT_CONNECTED : PaymentAccount.valueOf(lostReason);
    }

    private static Reminders reminders(ResultSet rs) throws SQLException {
        return new Reminders(reminder(rs, "before"), new DueReminder(rs.getBoolean("reminder_due_enabled")), reminder(rs, "after_first"),
                reminder(rs, "after_second"));
    }

    private static Reminder reminder(ResultSet rs, String name) throws SQLException {
        return new Reminder(rs.getBoolean("reminder_" + name + "_enabled"), rs.getInt("reminder_" + name + "_days"));
    }

    private static Double number(BigDecimal value) {
        return value == null ? null : value.doubleValue();
    }

    private static List<Boolean> teacher(TeacherPermissions t) {
        Boolean[] flags = new Boolean[5];
        flags[PermissionTable.teacherFlag(Permission.ANNOUNCEMENTS)] = t.announcements();
        flags[PermissionTable.teacherFlag(Permission.AGENDA_EDIT)] = t.agendaEdit();
        flags[PermissionTable.teacherFlag(Permission.STUDENT_CONTACTS)] = t.studentContacts();
        flags[PermissionTable.teacherFlag(Permission.TRIAL_CLASSES)] = t.trialClasses();
        flags[PermissionTable.teacherFlag(Permission.STUDENT_RECORD)] = t.studentRecord();
        return Arrays.asList(flags);
    }

    private static String literal(List<?> values) {
        return "{" + String.join(",", values.stream().map(String::valueOf).toList()) + "}";
    }

    private static Map<String, Object> flat(UnitDetail d) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("name", d.name());
        m.put("postalCode", d.postalCode());
        m.put("address", d.address());
        m.put("city", d.city());
        m.put("latitude", d.latitude());
        m.put("longitude", d.longitude());
        m.put("phone", d.phone());
        m.put("email", d.email());
        m.put("whatsapp", d.whatsapp());
        m.put("cnpj", d.cnpj());
        m.put("legalName", d.legalName());
        m.put("about", d.about());
        m.put("instagram", d.instagram());
        m.put("openingHours", OpeningHours.text(d.openingHours()));
        Settings s = d.settings();
        m.put("dueDay", s.dueDay());
        m.put("enrollmentFeeEnabled", s.enrollmentFeeEnabled());
        m.put("enrollmentFeeCents", s.enrollmentFeeCents());
        s.feesCents().forEach((key, cents) -> m.put("fee." + key, cents));
        m.put("pixKey", s.pixKey());
        Reminders r = s.reminders();
        m.put("reminders.before.enabled", r.before().enabled());
        m.put("reminders.before.days", r.before().days());
        m.put("reminders.due.enabled", r.due().enabled());
        m.put("reminders.afterFirst.enabled", r.afterFirst().enabled());
        m.put("reminders.afterFirst.days", r.afterFirst().days());
        m.put("reminders.afterSecond.enabled", r.afterSecond().enabled());
        m.put("reminders.afterSecond.days", r.afterSecond().days());
        TeacherPermissions t = s.teacherPermissions();
        m.put("teacher.announcements", t.announcements());
        m.put("teacher.agendaEdit", t.agendaEdit());
        m.put("teacher.studentContacts", t.studentContacts());
        m.put("teacher.trialClasses", t.trialClasses());
        m.put("teacher.studentRecord", t.studentRecord());
        m.put("remindersEnabled", s.remindersEnabled());
        m.put("remindersHour", s.remindersHour());
        m.put("directoryEnabled", s.directoryEnabled());
        m.put("trialLinkEnabled", s.trialLinkEnabled());
        m.put("selfRegistrationLinkEnabled", s.selfRegistrationLinkEnabled());
        m.put("trialLimit", s.trialLimit());
        m.put("portalRequests.classChange", s.portalRequests().classChange());
        m.put("portalRequests.newModality", s.portalRequests().newModality());
        m.put("portalRequests.planChange", s.portalRequests().planChange());
        m.put("onlineMethods.pix", s.onlineMethods().pix());
        m.put("onlineMethods.creditCard", s.onlineMethods().creditCard());
        m.put("onlineMethods.debitCard", s.onlineMethods().debitCard());
        m.put("onlineMethods.bankSlip", s.onlineMethods().bankSlip());
        m.put("onlineMethods.automaticDebit", s.onlineMethods().automaticDebit());
        m.put("pixKeyFallbackEnabled", s.pixKeyFallbackEnabled());
        return m;
    }
}
