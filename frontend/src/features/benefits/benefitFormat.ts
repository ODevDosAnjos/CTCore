import { formatMoney } from "@/components/fields/masks";
import type { BenefitRow } from "./useBenefits";

/** "2027-05-12" -> "12/05". */
export const dayMonth = (date: string) => `${date.slice(8, 10)}/${date.slice(5, 7)}`;

/** "2026-12-31" -> "12/2026". */
export const untilMonth = (date: string) => `${date.slice(5, 7)}/${date.slice(0, 4)}`;

/** Bolsa em percentual ("50%") ou desconto em reais ("R$ 30,00"). */
export const valueText = (b: Pick<BenefitRow, "type" | "value">) => (b.type === "PERCENT" ? `${b.value}%` : formatMoney(b.value));
