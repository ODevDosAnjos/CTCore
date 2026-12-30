import { todayInUnit } from "@/components/query/PeriodFilter";
import { formatMoney } from "@/components/fields/masks";
import type { Payable } from "./types";

/** Primeiro e último dia do mês corrente pela data da unidade; o relógio entra por `now` para o teste fixá-lo. */
export function monthRange(now?: () => Date): [string, string] {
  const today = todayInUnit(now);
  const [y, m] = today.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return [`${today.slice(0, 7)}-01`, `${today.slice(0, 7)}-${String(last).padStart(2, "0")}`];
}

/** Nome da categoria; em "Outro" vale o texto digitado, e em "Pagamento de professor" o professor vai junto. */
export function categoryName(t: (k: string) => string, p: Pick<Payable, "category" | "categoryText" | "teacherName">): string {
  if (p.category === "OTHER" && p.categoryText) return p.categoryText;
  const name = t(`payables.categories.${p.category}`);
  return p.category === "TEACHER_PAY" && p.teacherName ? `${name} · ${p.teacherName}` : name;
}

/** Valor da conta: "R$ 1.500,00" ou, na variável sem valor, o texto "A confirmar" (a referência vem à parte). */
export const amountText = (t: (k: string) => string, p: Pick<Payable, "amountCents">) => (p.amountCents === null ? t("payables.toConfirm") : formatMoney(p.amountCents));

/** Tom do selo: a situação OPEN pinta "a pagar" no tom de informação; as demais seguem o mapa único. */
export const TONE_STATUS = { PAYABLE: "OPEN", OVERDUE: "OVERDUE", PAID: "PAID", CANCELED: "CANCELED" } as const;

/** Ações permitidas pela situação (D6); sem unidade ao alcance e perfil sem escrita não chegam aqui. */
export function payableActions(p: Pick<Payable, "status" | "amountCents" | "recurrenceActive">) {
  const open = p.status === "PAYABLE" || p.status === "OVERDUE";
  return {
    pay: open && p.amountCents !== null,
    undo: p.status === "PAID",
    confirm: open && p.amountCents === null,
    edit: open,
    cancel: open,
    stop: p.recurrenceActive,
  };
}
