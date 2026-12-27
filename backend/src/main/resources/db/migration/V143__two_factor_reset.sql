-- RF-PNL-14, RN-ACE-18 (issue 1176): o Dono da plataforma desliga as duas etapas de quem perdeu o celular e os códigos.
alter table reauth_token drop constraint reauth_token_action_check;
alter table reauth_token add constraint reauth_token_action_check
    check (action in ('TRANSFER_COORDINATION', 'CANCEL_SUBSCRIPTION', 'FULL_EXPORT', 'DISCONNECT_MERCADO_PAGO', 'ANONYMIZE_STUDENT', 'DEACTIVATE_UNIT',
                      'RESET_TWO_FACTOR'));

-- A lista é recriada inteira: a da V131, os quatro modelos dos avisos de aula (V141, issue 1183: LESSON_CANCELED, CLASS_CHANGED, CLASS_CLOSED
-- e TERM_PENDING), que rodam antes desta, e TWO_FACTOR_RESET. Sem os quatro aqui, esta migração desfaria a V141.
alter table email_message drop constraint email_message_template_check;
alter table email_message add constraint email_message_template_check
    check (template in ('INVITE', 'PASSWORD_RESET', 'PASSWORD_CHANGED', 'NEW_ACCESS', 'COORDINATION_TRANSFERRED',
                        'EMAIL_CHANGE', 'EMAIL_CHANGED', 'GUARDIAN_UNLINKED', 'STUDENT_MAJORITY', 'PAYMENT_CONFIRMED',
                        'CHARGE_CREATED', 'PLAN_RATE_ADJUSTED', 'READJUSTMENT_DIFF', 'ANNOUNCEMENT',
                        'REMINDER_BEFORE', 'REMINDER_DUE', 'REMINDER_OVERDUE', 'BLOCK_WARNING', 'NOTIFICATION_URGENT', 'WELCOME', 'PORTAL_REQUEST',
                        'PROOF_REFUSED', 'PAYMENT_REFUSED', 'GRADUATION', 'SIGNUP_CONFIRM', 'SIGNUP_REMINDER', 'SUGGESTION',
                        'MODALITY_BLOCKED', 'MODALITY_REACTIVATED', 'MODALITY_ENDED', 'PLATFORM_INVITE', 'PLATFORM_ADDED',
                        'ONBOARDING_WELCOME', 'ONBOARDING_CLASSES', 'ONBOARDING_PAYMENT',
                        'LESSON_CANCELED', 'CLASS_CHANGED', 'CLASS_CLOSED', 'TERM_PENDING', 'TWO_FACTOR_RESET'));
