package br.com.ctcore.mail;

/**
 * RN-COM-11 registry: message key prefix ({@code .subject} and {@code .body} in messages.properties), whether the text carries a secret code,
 * whether the first argument is a link, and the category (RN-COM-13: only {@link Kind#ANNOUNCEMENT} can be turned off by the receiver).
 */
public enum EmailTemplate {
    INVITE("mail.invite", true, true, Kind.ALWAYS, Voice.ACADEMY),
    PASSWORD_RESET("mail.reset", true, true, Kind.ALWAYS, Voice.PLATFORM),
    EMAIL_CHANGE("mail.email-change", true, true, Kind.ALWAYS, Voice.PLATFORM),
    /** RF-PNL-11: link to create the password of a new platform staff account. */
    PLATFORM_INVITE("mail.platform-invite", true, true, Kind.ALWAYS, Voice.PLATFORM),
    /** RF-PNL-11: an account that already has a password joined the platform staff (link to the login). */
    PLATFORM_ADDED("mail.platform-added", false, true, Kind.ALWAYS, Voice.PLATFORM),
    /** RF-CAD-02: link to confirm the e-mail of the sign-up. */
    SIGNUP_CONFIRM("mail.signup-confirm", true, true, Kind.ALWAYS, Voice.PLATFORM),
    /** RN-CAD-04 (issue 148): lembrete de pagar a primeira fatura (link, dias que faltam). */
    SIGNUP_REMINDER("mail.signup-reminder", true, true, Kind.ALWAYS, Voice.PLATFORM),
    /** RN-CAD-07 (issue 149): boas-vindas ao Coordenador, dias 0, 2 e 5 (link do assistente). */
    ONBOARDING_WELCOME("mail.onboarding-welcome", false, true, Kind.ALWAYS, Voice.PLATFORM),
    ONBOARDING_CLASSES("mail.onboarding-classes", false, true, Kind.ALWAYS, Voice.PLATFORM),
    ONBOARDING_PAYMENT("mail.onboarding-payment", false, true, Kind.ALWAYS, Voice.PLATFORM),
    EMAIL_CHANGED("mail.email-changed", false, false, Kind.ALWAYS, Voice.PLATFORM),
    PASSWORD_CHANGED("mail.password-changed", false, false, Kind.ALWAYS, Voice.PLATFORM),
    /** RN-ACE-30 (issue 1286): the code to enter; sent by {@code sendUnstored}, so the code is in no table. */
    LOGIN_CODE("mail.login-code", true, false, Kind.ALWAYS, Voice.PLATFORM),
    /** RN-ACE-30: who asked for a code and enters only with the password. */
    LOGIN_CODE_PASSWORD("mail.login-code-password", false, false, Kind.ALWAYS, Voice.PLATFORM),
    NEW_ACCESS("mail.new-access", false, false, Kind.ALWAYS, Voice.PLATFORM),
    /** RN-ACE-18 (issue 1176): o suporte desligou as duas etapas (link de "Esqueci minha senha", sem código). */
    TWO_FACTOR_RESET("mail.two-factor-reset", false, true, Kind.ALWAYS, Voice.PLATFORM),
    COORDINATION_TRANSFERRED("mail.coordination-transferred", false, false, Kind.ALWAYS, Voice.ACADEMY),
    /** RN-RSP-05: neutro, sem nome do aluno nem motivo. */
    GUARDIAN_UNLINKED("mail.guardian-unlinked", false, false, Kind.ALWAYS, Voice.ACADEMY),
    /** RN-RSP-07: o aluno cadastrado menor completou 18 anos. */
    STUDENT_MAJORITY("mail.student-majority", false, false, Kind.ALWAYS, Voice.ACADEMY),
    /** RF-COB-04: recibo do pagamento no balcão; o primeiro argumento é o link do PDF. */
    PAYMENT_CONFIRMED("mail.payment-confirmed", false, true, Kind.ALWAYS, Voice.BILL),
    /**
     * RN-COM-11, RN-COB-21: cobrança em aberto (link "Pagar agora", descrição, valor, vencimento). O link de pagamento sem login é um código (issue 1290): como
     * nos demais modelos que o levam, o texto é apagado também na falha final.
     */
    CHARGE_CREATED("mail.charge-created", true, true, Kind.ALWAYS, Voice.BILL),
    /** RN-PLA-04: novo valor do plano (nome do plano, valor). */
    PLAN_RATE_ADJUSTED("mail.plan-rate-adjusted", false, false, Kind.ALWAYS, Voice.BILL),
    /** RN-COB-17, RN-COB-21: lembretes de cobrança (link "Pagar agora", descrição, valor, vencimento); o aviso de bloqueio leva também os dias que faltam. */
    REMINDER_BEFORE("mail.reminder-before", true, true, Kind.ALWAYS, Voice.BILL),
    REMINDER_DUE("mail.reminder-due", true, true, Kind.ALWAYS, Voice.BILL),
    REMINDER_OVERDUE("mail.reminder-overdue", true, true, Kind.ALWAYS, Voice.BILL),
    BLOCK_WARNING("mail.block-warning", true, true, Kind.ALWAYS, Voice.BILL),
    /** RN-COM-13: comunicado da academia, o único que o aluno ou responsável desliga (texto). */
    ANNOUNCEMENT("mail.announcement", false, false, Kind.ANNOUNCEMENT, Voice.ACADEMY),
    /** RN-NOT-02: aviso urgente ao gestor; assunto e texto por tipo (chaves {@code notification.<TIPO>}; a geral é o modelo do registro), via {@code sendText}, sem dado de pessoa. */
    NOTIFICATION_URGENT("notification.urgent", false, false, Kind.ALWAYS, Voice.PLATFORM),
    /** RN-MAT-11: boas-vindas na conclusão da matrícula; assunto e texto vêm do modelo de texto (próprio ou da plataforma), via {@code sendText}. */
    WELCOME("mail.welcome", false, false, Kind.ALWAYS, Voice.ACADEMY),
    /** RF-MAT-04: resposta ao pedido do portal; assunto e texto vêm prontos (chaves {@code mail.portal-request.*}), via {@code sendText}. */
    PORTAL_REQUEST("mail.portal-request", false, false, Kind.ALWAYS, Voice.ACADEMY),
    /** RN-COM-11: comprovante de Pix recusado (referência da cobrança, motivo); texto pronto via {@code sendText}. */
    PROOF_REFUSED("mail.proof-refused", false, false, Kind.ALWAYS, Voice.BILL),
    /** RN-COM-11 (issue 885): pagamento online recusado (link "Pagar de novo", valor, meio, referências); sem dado do cartão. */
    PAYMENT_REFUSED("mail.payment-refused", true, true, Kind.ALWAYS, Voice.BILL),
    /** RN-COM-11, RN-GRA-10 (issue 106): nova graduação (aluno, modalidade, nível e grau, data). */
    GRADUATION("mail.graduation", false, false, Kind.ALWAYS, Voice.ACADEMY),
    /** RN-INA-10: mudanças de situação da modalidade (aluno, modalidade). */
    MODALITY_BLOCKED("mail.modality-blocked", false, false, Kind.ALWAYS, Voice.BILL),
    MODALITY_REACTIVATED("mail.modality-reactivated", false, false, Kind.ALWAYS, Voice.ACADEMY),
    MODALITY_ENDED("mail.modality-ended", false, false, Kind.ALWAYS, Voice.ACADEMY),
    /** RN-COM-11 (issue 1183): avisos de aula e do termo nunca aceito; assunto e texto vêm prontos (chaves {@code mail.lesson-canceled.*} etc.), pela fila. */
    LESSON_CANCELED("mail.lesson-canceled", false, false, Kind.ALWAYS, Voice.ACADEMY),
    CLASS_CHANGED("mail.class-changed", false, false, Kind.ALWAYS, Voice.ACADEMY),
    CLASS_CLOSED("mail.class-closed", false, false, Kind.ALWAYS, Voice.ACADEMY),
    TERM_PENDING("mail.term-pending", false, false, Kind.ALWAYS, Voice.ACADEMY),
    /** RF-AJU-06 (issue 797): sugestão da gestão para a plataforma (organização, conta, área, texto). */
    SUGGESTION("mail.suggestion", false, false, Kind.ALWAYS, Voice.PLATFORM),
    /** RF-AJU-05 (issue 134): chamado ao suporte (organização, nome, e-mail, perfil, tela, código, texto). */
    SUPPORT_TICKET("mail.support-ticket", false, false, Kind.ALWAYS, Voice.PLATFORM);

    public enum Kind { ALWAYS, ANNOUNCEMENT }

    /** RN-COM-10: who signs the e-mail: the platform, the academy, or the academy with its data at the bottom (money e-mails). */
    enum Voice { PLATFORM, ACADEMY, BILL }

    final String key;
    final boolean secret;
    /** The first argument is a link, shown also as a full-width button (label {@code <key>.button}, default {@code mail.button}). */
    final boolean link;
    final Kind kind;
    final Voice voice;

    EmailTemplate(String key, boolean secret, boolean link, Kind kind, Voice voice) {
        this.key = key;
        this.secret = secret;
        this.link = link;
        this.kind = kind;
        this.voice = voice;
    }

    public Kind kind() {
        return kind;
    }
}
