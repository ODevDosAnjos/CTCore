package br.com.ctcore.identity;

import java.time.Instant;

/** E-mails de conta (#19: enviados pelo EmailService, com registro e novas tentativas). */
public interface AccountMailer {
    /** RF-COM-04: o convite é da organização e entra no histórico dela. {@code welcome}: o primeiro convite do portal pode levar as boas-vindas. */
    void invite(java.util.UUID organizationId, String to, String code, boolean welcome);

    /** RN-ACE-26: o endereço do convite (o mesmo do e-mail), para a gestão copiar. */
    default String inviteLink(String code) {
        return code;
    }

    void passwordReset(String to, String code);

    void passwordChanged(String to);

    /** RN-ACE-30: the code to enter. It must not be stored, logged or put in the subject. */
    default void loginCode(String to, String code) {}

    /** RN-ACE-30: who asked for a code and enters only with the password. */
    default void loginCodeUsePassword(String to) {}

    /** RN-ACE-15: link sent to the new address. */
    default void emailChange(String to, String code) {}

    /** RF-CAD-02: link to confirm the e-mail of the sign-up. */
    default void signupEmail(String to, String code) {}

    /** RN-CAD-04 (issue 148): reminder to pay the first invoice, with the days left before the sign-up is erased. */
    default void signupReminder(String to, java.util.UUID signupId, int daysLeft) {}

    /** RN-ACE-15: notice to the old address after the change. */
    default void emailChanged(String to) {}

    /** RN-ACE-22; {@code city} is null when unknown. */
    default void newAccess(String to, String device, String city, Instant at) {}
}
