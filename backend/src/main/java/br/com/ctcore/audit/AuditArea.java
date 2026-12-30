package br.com.ctcore.audit;

import java.util.List;
import java.util.stream.Stream;

/** RF-AUD-01 (issue 114, D2): a área de um registro sai do prefixo da ação (antes do ponto), com poucas exceções por ação. */
public enum AuditArea {
    STUDENTS("student", "guardian", "enrollment", "portal_request", "deletion_request", "term", "term_acceptance", "benefit", "image-use"),
    FINANCIAL("charge", "payment", "payment_account", "payment_attempt", "payment_case", "payment_duplicate", "payment_proof", "payment_unmatched", "plan",
            "payable", "subscription", "invoice_attempt", "coupon"),
    AGENDA("agenda_event", "no_class_day", "lesson", "class", "trial_request"),
    COMMUNICATION("announcement", "portal_announcement", "notification", "platform_notice", "release_note", "suggestion", "support_ticket"),
    SETTINGS("organization", "unit", "modality", "age_range", "teacher", "terms", "audit", "import_file", "onboarding", "import_batch",
            "report", "platform-document"),
    ACCESS("account", "link", "invite", "platform_staff", "support");

    /** Ações de professor que mexem em acesso: saem de Configurações para Acesso. */
    public static final List<String> ACCESS_EXCEPTIONS = List.of("teacher.access_granted", "teacher.access_removed", "teacher.invite_resent",
            "teacher.management_enabled", "teacher.management_disabled");

    private final List<String> prefixes;

    AuditArea(String... prefixes) {
        this.prefixes = List.of(prefixes);
    }

    public List<String> prefixes() {
        return prefixes;
    }

    /** Ação de prefixo desconhecido cai em Configurações; o teste não deixa isso acontecer com ação gravada pelo servidor. */
    public static AuditArea of(String action) {
        if (ACCESS_EXCEPTIONS.contains(action)) return ACCESS;
        String prefix = action.split("\\.", 2)[0];
        return Stream.of(values()).filter(a -> a.prefixes.contains(prefix)).findFirst().orElse(SETTINGS);
    }
}
