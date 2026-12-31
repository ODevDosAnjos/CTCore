export type Tone = "ok" | "warn" | "danger" | "info" | "neutral" | "acc";

// Único mapa situação -> tom (D3): a mesma palavra tem o mesmo tom em todo o sistema.
const GROUPS: Record<Tone, string[]> = {
  ok: ["ACTIVE", "LIVE", "PAID", "PAID_LATE", "CURRENT", "CONFIRMED", "APPROVED", "SENT", "COMPLETED", "ADDED", "DONE"],
  warn: ["DUE_TODAY", "DUE_SOON", "CLOSURE_REQUEST", "IN_PROGRESS", "NO_ADDRESS", "NO_PHONE", "SMS_LIMIT", "NO_EMAIL", "MINOR", "EXISTING_ACCOUNT", "INCOMPLETE_REGISTRATION", "TERM_PENDING", "AWAITING_PAYMENT", "CANCEL_SCHEDULED", "EXHAUSTED", "DISPUTED"],
  danger: ["OVERDUE", "BLOCKED", "FAILED", "NOT_DELIVERED", "EMAIL_PROBLEM", "REFUSED", "READ_ONLY", "SUSPENDED", "CHARGED_BACK"],
  info: ["IN_REVIEW", "OPEN", "PAYABLE", "SCHEDULED", "NEW", "SCHOLARSHIP", "COURTESY", "PLANNED", "PAUSED"],
  neutral: [
    "PENDING", "INACTIVE", "ENDED", "CANCELED", "CANCELLED", "EXPIRED", "RENEGOTIATED", "REFUNDED",
    "FORMER", "NONE", "CLOSED", "SKIPPED", "DISMISSED", "NOT_OPEN", "RECENT", "RECEIVED", "WONT_DO",
  ],
  acc: ["BIRTHDAY_TODAY"],
};

const TONE_BY_STATUS = new Map<string, Tone>(
  (Object.entries(GROUPS) as [Tone, string[]][]).flatMap(([tone, keys]) => keys.map((k) => [k, tone] as const)),
);

export function hasTone(status: string): boolean {
  return TONE_BY_STATUS.has(status);
}

export function toneOf(status: string): Tone {
  return TONE_BY_STATUS.get(status) ?? "neutral";
}

// Classes completas (o Tailwind só enxerga texto literal).
export const TONE_CLASS: Record<Tone, string> = {
  ok: "bg-ok text-ok-foreground",
  warn: "bg-warn text-warn-foreground",
  danger: "bg-danger text-danger-foreground",
  info: "bg-info text-info-foreground",
  neutral: "bg-neutral text-neutral-foreground",
  acc: "bg-acc text-acc-foreground",
};
