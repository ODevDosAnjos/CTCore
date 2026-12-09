package br.com.ctcore.organization;

import br.com.ctcore.api.error.ApiValidationException;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Supplier;

/**
 * RF-ORG-04: corpo de PUT /units/{id}, completo (campo omitido apaga). {@link #validated()} normaliza ou lança 400 com o campo.
 * Nome curto, organização e situação do Mercado Pago não existem aqui: o que o cliente mandar a mais é ignorado.
 */
public record UnitUpdate(String name, String postalCode, String address, String city, Double latitude, Double longitude, String phone,
        String email, String whatsapp, String cnpj, String legalName, Settings settings, String about, String instagram,
        List<OpeningHours.Period> openingHours) {
    public record TeacherPermissions(Boolean announcements, Boolean agendaEdit, Boolean studentContacts, Boolean trialClasses,
            Boolean studentRecord) {}

    /** RN-COB-17: lembrete com dia ajustável; o dia fica guardado mesmo desligado. */
    public record Reminder(Boolean enabled, Integer days) {
        private static Reminder validated(String path, Reminder r, int max) {
            required(path, r);
            boolean on = required(path + ".enabled", r.enabled());
            int day = required(path + ".days", r.days());
            if (day < 1 || day > max) throw new ApiValidationException(path + ".days", "valores entre 1 e " + max);
            return new Reminder(on, day);
        }
    }

    /** O lembrete do dia do vencimento só liga e desliga. */
    public record DueReminder(Boolean enabled) {}

    public record Reminders(Reminder before, DueReminder due, Reminder afterFirst, Reminder afterSecond) {
        private static Reminders validated(Reminders r) {
            String path = "settings.reminders";
            required(path, r);
            Reminder before = Reminder.validated(path + ".before", r.before(), 30);
            DueReminder due = new DueReminder(required(path + ".due.enabled", required(path + ".due", r.due()).enabled()));
            Reminder first = Reminder.validated(path + ".afterFirst", r.afterFirst(), 60);
            Reminder second = Reminder.validated(path + ".afterSecond", r.afterSecond(), 60);
            if (first.days().equals(second.days())) {
                throw new ApiValidationException(path + ".afterSecond.days", "use um dia diferente do primeiro lembrete depois");
            }
            return new Reminders(before, due, first, second);
        }
    }

    /**
     * RN-MAT-16a: pedidos pelo portal ligados na unidade; o encerramento não tem chave. {@code Object} para que valor não booleano
     * (1, "sim") seja recusado no campo, em vez de convertido pelo Jackson; depois de {@link #validated} cada valor é {@code Boolean}.
     */
    public record PortalRequestSwitches(Object classChange, Object newModality, Object planChange) {
        private static PortalRequestSwitches validated(PortalRequestSwitches p) {
            String path = "settings.portalRequests";
            required(path, p);
            return new PortalRequestSwitches(bool(path + ".classChange", p.classChange()), bool(path + ".newModality", p.newModality()),
                    bool(path + ".planChange", p.planChange()));
        }

        private static Boolean bool(String field, Object value) {
            if (!(required(field, value) instanceof Boolean on)) throw new ApiValidationException(field, "use verdadeiro ou falso");
            return on;
        }
    }

    /** RN-PAG-04a: meio online ligado na unidade; ao menos um fica ligado. Mesmo molde de {@link PortalRequestSwitches}. */
    public record OnlineMethodSwitches(Object pix, Object creditCard, Object debitCard, Object bankSlip, Object automaticDebit) {
        private static OnlineMethodSwitches validated(OnlineMethodSwitches o) {
            String path = "settings.onlineMethods";
            required(path, o);
            var checked = new OnlineMethodSwitches(PortalRequestSwitches.bool(path + ".pix", o.pix()), PortalRequestSwitches.bool(path + ".creditCard", o.creditCard()),
                    PortalRequestSwitches.bool(path + ".debitCard", o.debitCard()), PortalRequestSwitches.bool(path + ".bankSlip", o.bankSlip()),
                    PortalRequestSwitches.bool(path + ".automaticDebit", o.automaticDebit()));
            if (java.util.stream.Stream.of(checked.pix(), checked.creditCard(), checked.debitCard(), checked.bankSlip(), checked.automaticDebit()).noneMatch(Boolean.TRUE::equals)) {
                throw new ApiValidationException(path, "mantenha ao menos um meio ligado");
            }
            return checked;
        }
    }

    public record Settings(Object dueDay, Boolean enrollmentFeeEnabled, Long enrollmentFeeCents, Map<String, Long> feesCents,
            String pixKey, Reminders reminders, TeacherPermissions teacherPermissions, Boolean directoryEnabled,
            Boolean trialLinkEnabled, Boolean selfRegistrationLinkEnabled, Boolean remindersEnabled, Integer remindersHour, Integer trialLimit,
            PortalRequestSwitches portalRequests, OnlineMethodSwitches onlineMethods, Object pixKeyFallbackEnabled) {

        Settings validated() {
            boolean remindersOn = required("settings.remindersEnabled", remindersEnabled);
            int hour = required("settings.remindersHour", remindersHour);
            if (hour < 0 || hour > 23) throw new ApiValidationException("settings.remindersHour", "valor entre 0 e 23");
            int due = UnitUpdate.dueDay(dueDay);
            boolean feeOn = required("settings.enrollmentFeeEnabled", enrollmentFeeEnabled);
            long enrollment = 0;
            if (feeOn) {
                enrollment = required("settings.enrollmentFeeCents", enrollmentFeeCents);
                if (enrollment < 0 || enrollment > MAX_ENROLLMENT_CENTS) throw new ApiValidationException("settings.enrollmentFeeCents", "valor inválido");
            }
            Map<String, Long> sent = required("settings.feesCents", feesCents);
            Map<String, Long> fees = new LinkedHashMap<>();
            for (String key : FEE_COLUMNS.keySet()) {
                String path = "settings.feesCents." + key;
                Long cents = required(path, sent.get(key));
                if (cents < 0 || cents > MAX_FEE_CENTS) throw new ApiValidationException(path, "entre 0 e R$ 1.000,00");
                fees.put(key, cents);
            }
            String pix = field("settings.pixKey", () -> PixKey.normalize(pixKey));
            Reminders checked = Reminders.validated(reminders);
            TeacherPermissions t = required("settings.teacherPermissions", teacherPermissions);
            TeacherPermissions teacher = new TeacherPermissions(required("settings.teacherPermissions.announcements", t.announcements()),
                    required("settings.teacherPermissions.agendaEdit", t.agendaEdit()),
                    required("settings.teacherPermissions.studentContacts", t.studentContacts()),
                    required("settings.teacherPermissions.trialClasses", t.trialClasses()),
                    required("settings.teacherPermissions.studentRecord", t.studentRecord()));
            int limit = required("settings.trialLimit", trialLimit);
            if (limit < 1 || limit > 3) throw new ApiValidationException("settings.trialLimit", "use um valor de 1 a 3");
            return new Settings(due, feeOn, enrollment, fees, pix, checked, teacher, required("settings.directoryEnabled", directoryEnabled),
                    required("settings.trialLinkEnabled", trialLinkEnabled),
                    required("settings.selfRegistrationLinkEnabled", selfRegistrationLinkEnabled), remindersOn, hour, limit,
                    PortalRequestSwitches.validated(portalRequests), OnlineMethodSwitches.validated(onlineMethods),
                    PortalRequestSwitches.bool("settings.pixKeyFallbackEnabled", pixKeyFallbackEnabled));
        }
    }

    /** Chave do contrato para a coluna de taxa de cada meio de pagamento (RN-PAG-05). */
    static final Map<String, String> FEE_COLUMNS = new LinkedHashMap<>();

    static {
        FEE_COLUMNS.put("cash", "cash_fee_cents");
        FEE_COLUMNS.put("pix", "pix_fee_cents");
        FEE_COLUMNS.put("bankSlip", "bank_slip_fee_cents");
        FEE_COLUMNS.put("creditCard", "credit_card_fee_cents");
        FEE_COLUMNS.put("debitCard", "debit_card_fee_cents");
        FEE_COLUMNS.put("automaticDebit", "automatic_debit_fee_cents");
        FEE_COLUMNS.put("manualPix", "manual_pix_fee_cents");
        FEE_COLUMNS.put("terminalCard", "terminal_card_fee_cents");
        FEE_COLUMNS.put("transfer", "transfer_fee_cents");
    }

    static final long MAX_FEE_CENTS = 100_000; // D5: teto de R$ 1.000,00 por meio
    static final long MAX_ENROLLMENT_CENTS = 100_000_000; // R$ 1.000.000,00, só para barrar erro de digitação
    static final int MAX_LEGAL_NAME = 160; // RN-MAT-21: o mesmo limite do check da V64
    static final int MAX_ABOUT = 300; // #627: o mesmo limite da coluna da V75

    public UnitUpdate validated() {
        if (settings == null) throw new ApiValidationException("settings", "obrigatório");
        NewUnit data = new NewUnit(name, postalCode, address, city, latitude, longitude, phone, email, whatsapp, null).validated();
        String cnpjDigits = field("cnpj", () -> HolderDocument.normalizeCnpj(cnpj));
        return new UnitUpdate(data.name(), data.postalCode(), data.address(), data.city(), data.latitude(), data.longitude(), data.phone(),
                data.email(), data.whatsapp(), cnpjDigits, NewUnit.limited("legalName", legalName, MAX_LEGAL_NAME), settings.validated(),
                NewUnit.limited("about", about, MAX_ABOUT), field("instagram", () -> WebLink.normalize(instagram)),
                OpeningHours.validated(openingHours));
    }

    private static <T> T field(String field, Supplier<T> parse) {
        try {
            return parse.get();
        } catch (IllegalArgumentException e) {
            throw new ApiValidationException(field, e.getMessage());
        }
    }

    private static <T> T required(String field, T value) {
        if (value == null) throw new ApiValidationException(field, "obrigatório");
        return value;
    }

    /** RN-COB-01: um dia de vencimento por unidade, de 5 a 28; número com fração ou texto é recusado no campo. */
    private static int dueDay(Object raw) {
        String field = "settings.dueDay";
        if (raw == null) throw new ApiValidationException(field, "obrigatório");
        if (!(raw instanceof Integer day) || day < 5 || day > 28) throw new ApiValidationException(field, "use um dia de 5 a 28");
        return day;
    }
}
