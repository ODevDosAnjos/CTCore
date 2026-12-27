package br.com.ctcore.identity;

/** RN-ACE-21: the actions that ask for the password again (and the code, when two-step is on). */
public enum CriticalAction {
    TRANSFER_COORDINATION, CANCEL_SUBSCRIPTION, FULL_EXPORT, DISCONNECT_MERCADO_PAGO, ANONYMIZE_STUDENT, DEACTIVATE_UNIT,
    /** RF-PNL-14: the platform Owner turns off the two-step of another account. */
    RESET_TWO_FACTOR
}
