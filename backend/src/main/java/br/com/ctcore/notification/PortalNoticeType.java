package br.com.ctcore.notification;

/** RF-POR-06, RN-COM-11 (#1288): os avisos automáticos do portal. A categoria separa a pílula "Financeiro" (só {@link Category#FINANCIAL}). */
public enum PortalNoticeType {
    CHARGE_CREATED(Category.FINANCIAL),
    REMINDER_BEFORE(Category.FINANCIAL),
    REMINDER_DUE(Category.FINANCIAL),
    REMINDER_OVERDUE(Category.FINANCIAL),
    BLOCK_WARNING(Category.FINANCIAL),
    PAYMENT_CONFIRMED(Category.FINANCIAL),
    PAYMENT_REFUSED(Category.FINANCIAL),
    PROOF_REFUSED(Category.FINANCIAL),
    PLAN_PRICE_CHANGED(Category.FINANCIAL),
    LESSON_CANCELED(Category.CLASS),
    CLASS_CHANGED(Category.CLASS),
    CLASS_CLOSED(Category.CLASS),
    REQUEST_APPROVED(Category.REQUEST),
    REQUEST_REFUSED(Category.REQUEST),
    REQUEST_EXPIRED(Category.REQUEST),
    REQUEST_CLOSED(Category.REQUEST),
    GRADUATION(Category.GRADUATION),
    MODALITY_BLOCKED(Category.SITUATION),
    MODALITY_REACTIVATED(Category.SITUATION),
    MODALITY_ENDED(Category.SITUATION),
    MODALITY_PAUSED(Category.SITUATION),
    PAUSE_CHANGED(Category.SITUATION),
    PAUSE_EVE(Category.SITUATION),
    PAUSE_ENDED(Category.SITUATION),
    STUDENT_MAJORITY(Category.SITUATION);

    public enum Category { FINANCIAL, CLASS, REQUEST, GRADUATION, SITUATION }

    private final Category category;

    PortalNoticeType(Category category) {
        this.category = category;
    }

    public Category category() {
        return category;
    }
}
