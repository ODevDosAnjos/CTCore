/** RNF-47: o catálogo de motivos por contexto (espelho de `reason/Reasons.java`); "Outro" vem sempre por último e abre o texto. */
export const REASON_CODES = {
  CANCEL_CHARGE: ["ENTERED_BY_MISTAKE", "NOT_OWED", "AGREEMENT", "DUPLICATE"],
  RENEGOTIATE: ["FINANCIAL_DIFFICULTY", "INSTALLMENT_AGREEMENT", "VALUE_CORRECTION", "DUE_DATE_CHANGE"],
  FEE_EXEMPT: ["PROMOTION", "RETURNING_STUDENT", "PARTNERSHIP", "COURTESY"],
  GRANT_BENEFIT: ["ATHLETE_SCHOLARSHIP", "ACADEMY_TEACHER", "FAMILY", "PARTNERSHIP", "FINANCIAL_SITUATION", "PROMOTION"],
  END_BENEFIT: ["AGREED_TERM_ENDED", "CONDITION_CHANGED"],
  CANCEL_LESSON: ["TEACHER_UNAVAILABLE", "HOLIDAY", "ACADEMY_EVENT"],
  NO_CLASS_DAY: ["YEAR_END_BREAK", "VACATION", "EVENT", "MAINTENANCE", "LOCAL_HOLIDAY"],
  REFUSE_PROOF: ["UNREADABLE", "WRONG_VALUE", "WRONG_CHARGE", "NOT_RECEIVED"],
  REFUSE_REQUEST: ["NOT_ELIGIBLE", "HAS_OVERDUE", "NO_VACANCY", "SCHEDULE_CONFLICT"],
  CORRECT_TEACHER: ["WRONG_TEACHER_RECORDED", "SUBSTITUTE_NOT_RECORDED"],
  DEACTIVATE_TEACHER: ["RESIGNED", "DISMISSED", "CONTRACT_ENDED", "LEAVE"],
  LINK_GUARDIAN: ["GUARDIAN_ADDED", "GUARDIAN_REPLACED", "DATA_CORRECTION"],
  UNLINK_GUARDIAN: ["GUARDIAN_REMOVED", "ADDED_BY_MISTAKE", "NO_LONGER_RESPONSIBLE"],
  CHANGE_ENROLLMENT: ["SCHEDULE_CHANGE", "STUDENT_REQUEST", "LEVEL_CHANGE", "PLAN_CHANGE", "MOVED"],
  BLOCK: ["STUDENT_REQUEST", "FINANCIAL"],
  PAUSE: ["INJURY", "TRAVEL", "PREGNANCY", "WORK_STUDY"],
  REACTIVATE: ["AGREEMENT", "STUDENT_REQUEST", "ENTERED_BY_MISTAKE"],
  END_MODALITY: ["CITY_CHANGE", "FINANCIAL", "SCHEDULE", "INJURY", "DISSATISFACTION"],
  REFUND: ["STUDENT_REQUEST", "DUPLICATE_PAYMENT", "WRONG_VALUE", "AGREEMENT", "SERVICE_NOT_PROVIDED"],
  SKIP_GRADUATION_STEP: ["PREVIOUS_EXPERIENCE", "COMPETITION_RESULT", "ABOVE_LEVEL_SKILL", "UNRECORDED_GRADUATION"],
  CORRECT_GRADUATION: ["WRONG_LEVEL_OR_DEGREE", "WRONG_DATE", "DUPLICATE_RECORD"],
  RESET_TWO_FACTOR: ["DEVICE_LOST", "DEVICE_REPLACED"],
  CANCEL_PAYABLE: ["ENTERED_BY_MISTAKE", "DUPLICATE", "NOT_OWED", "SERVICE_CANCELED"],
  UNDO_PAYABLE_PAYMENT: ["PAID_WRONG_ACCOUNT", "PAID_WRONG_VALUE", "PAID_WRONG_DATE_OR_METHOD"],
} as const;

export type ReasonContext = keyof typeof REASON_CODES;

export const OTHER = "OTHER";
export const REASON_TEXT_MIN = 3;
export const REASON_TEXT_MAX = 200;

/** O que a tela guarda: o código escolhido ("" = nada escolhido) e o texto do "Outro". */
export type ReasonValue = { code: string; text: string };
export const EMPTY_REASON: ReasonValue = { code: "", text: "" };

/** Válido: um código escolhido e, no "Outro", texto de 3 a 200 sem contar os espaços das pontas. Opcional aceita vazio. */
export function reasonValid(v: ReasonValue, optional = false): boolean {
  if (!v.code) return optional;
  return v.code !== OTHER || (v.text.trim().length >= REASON_TEXT_MIN && v.text.trim().length <= REASON_TEXT_MAX);
}

/** Corpo da chamada: `reason` é o código e `reasonText` só vai no "Outro". Vazio (opcional) não manda nada. */
export function reasonBody(v: ReasonValue): { reason?: string; reasonText?: string } {
  if (!v.code) return {};
  return v.code === OTHER ? { reason: v.code, reasonText: v.text.trim() } : { reason: v.code };
}
