package br.com.ctcore.notification;

/**
 * RN-NOT-04 (D2): catálogo fixo. {@code UNIT_ADMINS}: Administradores com acesso à unidade (e Coordenador em "receber tudo");
 * {@code COORDINATORS}: Coordenadores da organização; {@code UNIT_MANAGERS}: Administradores com acesso à unidade e todos os Coordenadores. Urgente (RN-NOT-02) também manda e-mail na hora.
 */
public enum NotificationType {
    PAYMENT_RECEIVED(Audience.UNIT_ADMINS, false),
    STUDENT_MAJORITY(Audience.UNIT_ADMINS, false),
    EMAIL_PROBLEM(Audience.UNIT_ADMINS, false),
    INVITE_PENDING(Audience.COORDINATORS, false),
    CLOSURE_REQUEST(Audience.COORDINATORS, true),
    /** RN-PAG-17: unidade sem conexão de pagamentos; vai para os Administradores da unidade e para os Coordenadores da organização. O texto de tela é do front. */
    MP_DISCONNECTED(Audience.UNIT_MANAGERS, true),
    SUBSCRIPTION_OVERDUE(Audience.COORDINATORS, true),
    /** RF-MAT-04: pedido do portal (troca de turma, nova modalidade, troca de plano ou encerramento); o texto de tela é do front. */
    PORTAL_REQUEST(Audience.UNIT_ADMINS, false),
    /** RF-COB-05: comprovante de Pix para conferir; não é urgente (RN-NOT-02), sem e-mail na hora. */
    PAYMENT_PROOF(Audience.UNIT_ADMINS, false),
    /** RN-PAG-13: tentativa de pagamento online recusada pelo provedor; a cobrança segue em aberto. O texto de tela é do front. */
    PAYMENT_REFUSED(Audience.UNIT_ADMINS, false),
    /** RN-PAG-16 (issue 104, D8): contestação no cartão; vai para os Administradores da unidade e os Coordenadores, sem e-mail na hora. O texto de tela é do front. */
    PAYMENT_DISPUTED(Audience.UNIT_MANAGERS, false),
    /** RN-PAG-19 (issue 922): segundo pagamento de cobrança já paga, ou pagamento aprovado sem baixa; sem e-mail na hora. O texto de tela é do front. */
    PAYMENT_DUPLICATE(Audience.UNIT_MANAGERS, false),
    PAYMENT_UNMATCHED(Audience.UNIT_MANAGERS, false),
    /** RF-LGP-02 (issue 118, D8): pedido de exclusão de dados de uma conta; vai aos Coordenadores, sem e-mail na hora (RN-NOT-02). O texto de tela é do front. */
    DATA_DELETION_REQUEST(Audience.COORDINATORS, false),
    /** Issue 127 (RN-ASS-07): fatura da assinatura a 7 e a 1 dia do vencimento; o e-mail leva valor, data e caminho (params.emailArgs). */
    SUBSCRIPTION_INVOICE_DUE(Audience.COORDINATORS, true),
    /** Issue 127 (D5): a situação da assinatura muda no dia seguinte; params.status e params.date. */
    SUBSCRIPTION_STATUS_CHANGE(Audience.COORDINATORS, true),
    /** Issue 127 (RN-ASS-13): a cortesia termina em 7 ou 1 dia. */
    SUBSCRIPTION_COURTESY_ENDING(Audience.COORDINATORS, true),
    /** Issue 127 (RN-ASS-14): reajuste de preço com 30 dias de aviso. */
    SUBSCRIPTION_PRICE_CHANGE(Audience.COORDINATORS, true),
    /** Issue 140 (D3): reajuste programado e cancelado antes de começar. */
    SUBSCRIPTION_PRICE_CANCELED(Audience.COORDINATORS, true),
    /** Issue 142 (RN-PNL-09, D5): aviso importante da plataforma; vai aos Coordenadores de cada organização ativa, e-mail na hora com título e texto (params.emailArgs). */
    PLATFORM_NOTICE(Audience.COORDINATORS, true),
    /** RN-INA-05 (issue 111, D7): modalidade reativada pelo pagamento; Administradores da unidade, sem e-mail. O texto de tela é do front. */
    MODALITY_REACTIVATED(Audience.UNIT_ADMINS, false),
    /** RN-INA-13 (#1277): a pausa acabou na data e a modalidade voltou; sem e-mail. O texto de tela é do front. */
    PAUSE_ENDED(Audience.UNIT_ADMINS, false),
    /** RN-NOT-04 (issue 155, D6): pedido de aula experimental pelo link; sem e-mail na hora. O texto de tela é do front. */
    TRIAL_REQUEST(Audience.UNIT_ADMINS, false),
    /** RN-PRO-05 (issue 1185): turma que ficou sem titular porque ele foi inativado; sem e-mail na hora. O texto de tela é do front. */
    CLASS_WITHOUT_TEACHER(Audience.UNIT_ADMINS, false),
    /** RN-INA-12 (#1275, D6): modalidade com 2 mensalidades sem pagar em academia que não bloqueia; sem e-mail na hora. O texto de tela é do front. */
    TWO_UNPAID_MONTHS(Audience.UNIT_MANAGERS, false);

    public enum Audience { UNIT_ADMINS, COORDINATORS, UNIT_MANAGERS }

    private final Audience audience;
    private final boolean urgent;

    NotificationType(Audience audience, boolean urgent) {
        this.audience = audience;
        this.urgent = urgent;
    }

    public Audience audience() {
        return audience;
    }

    public boolean urgent() {
        return urgent;
    }
}
