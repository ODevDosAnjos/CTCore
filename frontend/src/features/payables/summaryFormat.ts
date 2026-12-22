import { formatCurrency } from "@/lib/format";
import type { MonthTotals } from "./types";

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

/** `?mes=` só vale com o formato AAAA-MM; qualquer outro valor é como não ter mês (vale o corrente, que o servidor diz). */
export const validMonth = (value: string): string => (MONTH.test(value) ? value : "");

/** "Dezembro de 2026" (o mês é de calendário, sem fuso). */
export function monthLabel(month: string): string {
  const [y, m] = month.split("-").map(Number);
  const text = new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" });
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Meses de `current` até `since`, do mais novo ao mais antigo (a lista de escolha). */
export function monthOptions(since: string, current: string): string[] {
  const out: string[] = [];
  let [y, m] = current.split(/-/).map(Number);
  while (`${y}-${String(m).padStart(2, "0")}` >= since) {
    out.push(`${y}-${String(m).padStart(2, "0")}`);
    [y, m] = m === 1 ? [y - 1, 12] : [y, m - 1];
  }
  return out;
}

/** Dinheiro com sinal: o `formatMoney` das máscaras não trata negativo. */
export const signedMoney = (cents: number): string => (cents < 0 ? `-${formatCurrency(-cents)}` : formatCurrency(cents));

/** Sem movimento: nada recebido, pago nem em aberto (nem contas a confirmar) no mês e no anterior. */
export function isQuiet(...months: (MonthTotals | null)[]): boolean {
  return months.every((t) => !t || (t.receivedCount === 0 && t.paidCount === 0 && t.toPayCount === 0 && t.toConfirmCount === 0));
}
