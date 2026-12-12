package br.com.ctcore.organization;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.organization.UnitUpdate.DueReminder;
import br.com.ctcore.organization.UnitUpdate.PortalRequestSwitches;
import br.com.ctcore.organization.UnitUpdate.Reminder;
import br.com.ctcore.organization.UnitUpdate.Reminders;
import br.com.ctcore.organization.UnitUpdate.OnlineMethodSwitches;
import br.com.ctcore.organization.UnitUpdate.Settings;
import br.com.ctcore.organization.UnitUpdate.TeacherPermissions;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.UnaryOperator;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** RF-ORG-04: validações do corpo do PUT /units/{id}, sem banco. */
class UnitUpdateValidationTest {
    private static final PortalRequestSwitches ON = new PortalRequestSwitches(true, true, true);

    private static Map<String, Long> fees() {
        Map<String, Long> m = new LinkedHashMap<>();
        UnitUpdate.FEE_COLUMNS.keySet().forEach(k -> m.put(k, 0L));
        return m;
    }

    private static Reminders four(boolean enabled, Integer before, Integer first, Integer second) {
        return new Reminders(new Reminder(enabled, before), new DueReminder(enabled), new Reminder(enabled, first), new Reminder(enabled, second));
    }

    private static Settings settings() {
        return new Settings(10, false, 0L, fees(), null, four(true, 3, 3, 10), new TeacherPermissions(true, true, true, true, false),
                false, true, true, true, 9, 2, ON, new OnlineMethodSwitches(true, true, true, true, true), true);
    }

    private static UnitUpdate valid(UnaryOperator<Settings> change) {
        return new UnitUpdate("Unidade", null, null, null, null, null, null, null, null, null, null, change.apply(settings()), null, null, null);
    }

    private static UnitUpdate data(String name, String cep, Double lat, Double lon, String phone, String email, String cnpj) {
        return new UnitUpdate(name, cep, null, null, lat, lon, phone, email, null, cnpj, null, settings(), null, null, null);
    }

    private static UnitUpdate legal(String legalName) {
        return new UnitUpdate("A", null, null, null, null, null, null, null, null, null, legalName, settings(), null, null, null);
    }

    @Test
    @DisplayName("RN-MAT-21: razão social é aparada; vazia, só espaços ou ausente vira nulo; 160 passa e 161 aponta legalName")
    void legalName() {
        assertThat(legal("  Dojo Ltda.  ").validated().legalName()).isEqualTo("Dojo Ltda.");
        for (String blank : new String[] {"", "   ", null}) {
            assertThat(legal(blank).validated().legalName()).isNull();
        }
        assertThat(legal("x".repeat(160)).validated().legalName()).hasSize(160);
        refuses(legal("x".repeat(161)), "legalName");
    }

    private static UnitUpdate publicData(String about, String instagram, List<OpeningHours.Period> hours) {
        return new UnitUpdate("A", null, null, null, null, null, null, null, null, null, null, settings(), about, instagram, hours);
    }

    @Test
    @DisplayName("#627 CA4: apresentação aparada até 300 e Instagram com URL válida passam; 301 aponta about e URL inválida aponta instagram")
    void aboutAndInstagram() {
        var ok = publicData("  " + "x".repeat(300) + " ", " https://instagram.com/unidade ", null).validated();
        assertThat(ok.about()).hasSize(300);
        assertThat(ok.instagram()).isEqualTo("https://instagram.com/unidade");
        assertThat(ok.openingHours()).isEmpty();
        assertThat(publicData("   ", "", null).validated().about()).isNull();
        refuses(publicData("x".repeat(301), null, null), "about");
        refuses(publicData(null, "instagram.com/unidade", null), "instagram");
    }

    @Test
    @DisplayName("#627 CA6: horário inválido no PUT aponta openingHours[i]")
    void openingHoursRefused() {
        refuses(publicData(null, null, List.of(new OpeningHours.Period(1, "08:00", "12:00"), new OpeningHours.Period(1, "11:00", "14:00"))),
                "openingHours[1]");
    }

    private static void refuses(UnitUpdate update, String field) {
        assertThatThrownBy(update::validated).isInstanceOfSatisfying(ApiValidationException.class,
                e -> assertThat(e.fields.get(0).field()).isEqualTo(field));
    }

    private static Settings with(Settings s, Object due, boolean feeOn, Long fee, Map<String, Long> fees, String pix, Reminders reminders,
            TeacherPermissions teacher, Boolean directory) {
        return new Settings(due, feeOn, fee, fees, pix, reminders, teacher, directory, true, true, true, 9, 2, s.portalRequests(), s.onlineMethods(), s.pixKeyFallbackEnabled());
    }

    @Test
    @DisplayName("CA6: nome, e-mail, CEP, telefone, CNPJ e coordenadas inválidos apontam o campo; CNPJ com máscara guarda só dígitos")
    void data() {
        refuses(data(" ", null, null, null, null, null, null), "name");
        refuses(data("x".repeat(121), null, null, null, null, null, null), "name");
        refuses(data("A", null, null, null, null, "ruim", null), "email");
        refuses(data("A", "12", null, null, null, null, null), "postalCode");
        refuses(data("A", null, null, null, "123", null, null), "phone");
        refuses(data("A", null, null, null, null, null, "11.222.333/0001-82"), "cnpj");
        refuses(data("A", null, null, null, null, null, "529.982.247-25"), "cnpj");
        refuses(data("A", null, 1.0, null, null, null, null), "longitude");
        refuses(data("A", null, 91.0, 0.0, null, null, null), "latitude");
        assertThat(data("A", null, null, null, null, null, "11.222.333/0001-81").validated().cnpj()).isEqualTo("11222333000181");
        refuses(new UnitUpdate("A", null, null, null, null, null, null, null, null, null, null, null, null, null, null), "settings");
    }

    @Test
    @DisplayName("CA2 (#651): dia de vencimento 4, 29, ausente, com fração ou texto aponta settings.dueDay; 5, 12 e 28 passam")
    void dueDay() {
        for (Object bad : new Object[] {4, 29, null, 12.5, "12"}) {
            refuses(valid(s -> with(s, bad, false, 0L, s.feesCents(), null, s.reminders(), s.teacherPermissions(), false)), "settings.dueDay");
        }
        for (int day : new int[] {5, 12, 28}) {
            var ok = valid(s -> with(s, day, false, 0L, s.feesCents(), null, s.reminders(), s.teacherPermissions(), false));
            assertThat(ok.validated().settings().dueDay()).isEqualTo(day);
        }
    }

    @Test
    @DisplayName("CA9: taxa de matrícula desligada salva 0; ligada com -1 é recusada; ligada com 15000 salva")
    void enrollmentFee() {
        var off = valid(s -> with(s, s.dueDay(), false, 500L, s.feesCents(), null, s.reminders(), s.teacherPermissions(), false));
        assertThat(off.validated().settings().enrollmentFeeCents()).isZero();
        refuses(valid(s -> with(s, s.dueDay(), true, -1L, s.feesCents(), null, s.reminders(), s.teacherPermissions(), false)),
                "settings.enrollmentFeeCents");
        refuses(valid(s -> with(s, s.dueDay(), true, null, s.feesCents(), null, s.reminders(), s.teacherPermissions(), false)),
                "settings.enrollmentFeeCents");
        var on = valid(s -> with(s, s.dueDay(), true, 15000L, s.feesCents(), null, s.reminders(), s.teacherPermissions(), false));
        assertThat(on.validated().settings().enrollmentFeeCents()).isEqualTo(15000);
    }

    @Test
    @DisplayName("CA10: taxa de meio negativa, acima do teto ou ausente aponta o campo; valores válidos passam")
    void feesPerMethod() {
        for (long bad : new long[] {-1, UnitUpdate.MAX_FEE_CENTS + 1}) {
            Map<String, Long> m = fees();
            m.put("pix", bad);
            refuses(valid(s -> with(s, s.dueDay(), false, 0L, m, null, s.reminders(), s.teacherPermissions(), false)), "settings.feesCents.pix");
        }
        Map<String, Long> missing = fees();
        missing.remove("transfer");
        refuses(valid(s -> with(s, s.dueDay(), false, 0L, missing, null, s.reminders(), s.teacherPermissions(), false)),
                "settings.feesCents.transfer");
        Map<String, Long> ok = fees();
        ok.put("creditCard", UnitUpdate.MAX_FEE_CENTS);
        var result = valid(s -> with(s, s.dueDay(), false, 0L, ok, null, s.reminders(), s.teacherPermissions(), false));
        assertThat(result.validated().settings().feesCents()).isEqualTo(ok);
    }

    @Test
    @DisplayName("CA11: chave Pix inválida é recusada com o campo; em branco apaga")
    void pixKey() {
        refuses(valid(s -> with(s, s.dueDay(), false, 0L, s.feesCents(), "abc", s.reminders(), s.teacherPermissions(), false)), "settings.pixKey");
        var blank = valid(s -> with(s, s.dueDay(), false, 0L, s.feesCents(), "  ", s.reminders(), s.teacherPermissions(), false));
        assertThat(blank.validated().settings().pixKey()).isNull();
    }

    @Test
    @DisplayName("#638 CA4: limites 1, 30 e 60 passam; fora da faixa, depois iguais (mesmo desligados) e campo ausente apontam o campo")
    void reminders() {
        for (Reminders ok : List.of(four(true, 1, 1, 60), four(false, 30, 60, 1))) {
            assertThat(valid(s -> reminding(s, ok)).validated().settings().reminders()).isEqualTo(ok);
        }
        Reminder on = new Reminder(true, 3), other = new Reminder(true, 10);
        DueReminder due = new DueReminder(true);
        Map<Reminders, String> bad = new LinkedHashMap<>();
        for (int d : new int[] {0, 31}) bad.put(four(true, d, 3, 10), "before.days");
        for (int d : new int[] {0, 61}) {
            bad.put(four(true, 3, d, 10), "afterFirst.days");
            bad.put(four(true, 3, 3, d), "afterSecond.days");
        }
        bad.put(four(true, 3, 7, 7), "afterSecond.days");
        bad.put(four(false, 3, 7, 7), "afterSecond.days");
        bad.put(new Reminders(null, due, on, other), "before");
        bad.put(new Reminders(on, null, on, other), "due");
        bad.put(new Reminders(on, due, null, other), "afterFirst");
        bad.put(new Reminders(on, due, on, null), "afterSecond");
        bad.put(new Reminders(new Reminder(null, 3), due, on, other), "before.enabled");
        bad.put(new Reminders(on, new DueReminder(null), on, other), "due.enabled");
        bad.put(new Reminders(on, due, on, new Reminder(true, null)), "afterSecond.days");
        bad.forEach((reminders, field) -> refuses(valid(s -> reminding(s, reminders)), "settings.reminders." + field));
        refuses(valid(s -> reminding(s, null)), "settings.reminders");
    }

    private static Settings reminding(Settings s, Reminders reminders) {
        return with(s, s.dueDay(), false, 0L, s.feesCents(), null, reminders, s.teacherPermissions(), false);
    }

    @Test
    @DisplayName("CA14: permissões do Professor nulas ou incompletas e liga/desliga ausentes são recusados")
    void flags() {
        refuses(valid(s -> with(s, s.dueDay(), false, 0L, s.feesCents(), null, s.reminders(), null, false)), "settings.teacherPermissions");
        refuses(valid(s -> with(s, s.dueDay(), false, 0L, s.feesCents(), null, s.reminders(), new TeacherPermissions(true, null, true, true, false), false)),
                "settings.teacherPermissions.agendaEdit");
        refuses(valid(s -> with(s, s.dueDay(), false, 0L, s.feesCents(), null, s.reminders(), new TeacherPermissions(true, true, true, true, null), false)),
                "settings.teacherPermissions.studentRecord");
        refuses(valid(s -> with(s, s.dueDay(), false, 0L, s.feesCents(), null, s.reminders(), s.teacherPermissions(), null)),
                "settings.directoryEnabled");
    }

    @Test
    @DisplayName("RF-COB-09: hora de lembrete 0 e 23 passam; 24, -1 e ausente, ou interruptor ausente, apontam o campo")
    void reminderSwitch() {
        for (int ok : new int[] {0, 23}) {
            assertThat(valid(s -> new Settings(s.dueDay(), false, 0L, s.feesCents(), null, s.reminders(), s.teacherPermissions(), false, true, true,
                    false, ok, 2, s.portalRequests(), s.onlineMethods(), s.pixKeyFallbackEnabled())).validated().settings().remindersHour()).isEqualTo(ok);
        }
        for (Integer bad : new Integer[] {24, -1, null}) {
            refuses(valid(s -> new Settings(s.dueDay(), false, 0L, s.feesCents(), null, s.reminders(), s.teacherPermissions(), false, true, true,
                    true, bad, 2, s.portalRequests(), s.onlineMethods(), s.pixKeyFallbackEnabled())), "settings.remindersHour");
        }
        refuses(valid(s -> new Settings(s.dueDay(), false, 0L, s.feesCents(), null, s.reminders(), s.teacherPermissions(), false, true, true,
                null, 9, 2, s.portalRequests(), s.onlineMethods(), s.pixKeyFallbackEnabled())), "settings.remindersEnabled");
    }

    @Test
    @DisplayName("RN-AEX-02: limite de experimentais 1 e 3 passam; 0, 4 e ausente apontam o campo")
    void trialLimit() {
        for (int ok : new int[] {1, 3}) {
            assertThat(valid(s -> limited(s, ok)).validated().settings().trialLimit()).isEqualTo(ok);
        }
        for (Integer bad : new Integer[] {0, 4, null}) {
            refuses(valid(s -> limited(s, bad)), "settings.trialLimit");
        }
    }

    private static Settings switches(Settings s, PortalRequestSwitches p) {
        return new Settings(s.dueDay(), false, 0L, s.feesCents(), null, s.reminders(), s.teacherPermissions(), false, true, true, true, 9, 2, p, s.onlineMethods(), s.pixKeyFallbackEnabled());
    }

    @Test
    @DisplayName("RN-MAT-16a CA7: chaves dos pedidos pelo portal ausentes ou não booleanas apontam o campo; três booleanos passam")
    void portalRequests() {
        var off = new PortalRequestSwitches(true, false, true);
        assertThat(valid(s -> switches(s, off)).validated().settings().portalRequests()).isEqualTo(off);
        refuses(valid(s -> switches(s, null)), "settings.portalRequests");
        refuses(valid(s -> switches(s, new PortalRequestSwitches(null, true, true))), "settings.portalRequests.classChange");
        refuses(valid(s -> switches(s, new PortalRequestSwitches(true, 1, true))), "settings.portalRequests.newModality");
        refuses(valid(s -> switches(s, new PortalRequestSwitches(true, true, "sim"))), "settings.portalRequests.planChange");
    }

    private static Settings limited(Settings s, Integer limit) {
        return new Settings(s.dueDay(), false, 0L, s.feesCents(), null, s.reminders(), s.teacherPermissions(), false, true, true, true, 9, limit, s.portalRequests(), s.onlineMethods(), s.pixKeyFallbackEnabled());
    }

    private static Settings online(Settings s, OnlineMethodSwitches o, Object fallback) {
        return new Settings(s.dueDay(), false, 0L, s.feesCents(), null, s.reminders(), s.teacherPermissions(), false, true, true, true, 9, 2, s.portalRequests(), o, fallback);
    }

    @Test
    @DisplayName("RF-PAG-01 CA7 / CA10: cinco chaves por meio e a chave 17a booleanas passam; nenhum meio ligado, valor não booleano ou ausente apontam o campo")
    void onlineMethods() {
        var oneOn = new OnlineMethodSwitches(false, false, false, true, false);
        assertThat(valid(s -> online(s, oneOn, false)).validated().settings().onlineMethods()).isEqualTo(oneOn);
        assertThat(valid(s -> online(s, oneOn, false)).validated().settings().pixKeyFallbackEnabled()).isEqualTo(false);
        refuses(valid(s -> online(s, new OnlineMethodSwitches(false, false, false, false, false), true)), "settings.onlineMethods");
        refuses(valid(s -> online(s, null, true)), "settings.onlineMethods");
        refuses(valid(s -> online(s, new OnlineMethodSwitches(null, true, true, true, true), true)), "settings.onlineMethods.pix");
        refuses(valid(s -> online(s, new OnlineMethodSwitches(true, "sim", true, true, true), true)), "settings.onlineMethods.creditCard");
        refuses(valid(s -> online(s, new OnlineMethodSwitches(true, true, 1, true, true), true)), "settings.onlineMethods.debitCard");
        refuses(valid(s -> online(s, new OnlineMethodSwitches(true, true, true, null, true), true)), "settings.onlineMethods.bankSlip");
        refuses(valid(s -> online(s, new OnlineMethodSwitches(true, true, true, true, "x"), true)), "settings.onlineMethods.automaticDebit");
        refuses(valid(s -> online(s, s.onlineMethods(), null)), "settings.pixKeyFallbackEnabled");
        refuses(valid(s -> online(s, s.onlineMethods(), "sim")), "settings.pixKeyFallbackEnabled");
    }
}
