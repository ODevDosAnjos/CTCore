import type { DailyReceipts } from "./types";

export type MethodRow = { key: string; count: number; totalCents: number; refundedCents: number };
export type RegistrarRow = { id: string | null; name: string | null; count: number; totalCents: number };

// Ordem do canvas: portal primeiro, depois os lançados na gestão. Crédito e débito do portal viram um "Cartão pelo portal" (D2).
const ORDER = ["PIX_MP", "CARD", "BOLETO", "MP_BALANCE", "CASH", "CARD_MACHINE", "PIX_KEY", "TRANSFER"];
export const keyOf = (method: string) => (method === "CREDIT_CARD" || method === "DEBIT_CARD" ? "CARD" : method);

// Os meios de quem lançou não têm devolução: ela não é de ninguém.
type MethodAmount = { method: string; count: number; totalCents: number; refundedCents?: number };

/** Junta crédito e débito, ordena os meios e monta a linha Total (pagamentos, valor e devolvido). */
export function methodRows(byMethod: MethodAmount[]): { rows: MethodRow[]; total: MethodRow } {
  const map = new Map<string, MethodRow>();
  for (const m of byMethod) {
    const key = keyOf(m.method);
    const row = map.get(key) ?? { key, count: 0, totalCents: 0, refundedCents: 0 };
    row.count += m.count;
    row.totalCents += m.totalCents;
    row.refundedCents += m.refundedCents ?? 0;
    map.set(key, row);
  }
  const rank = (k: string) => (ORDER.includes(k) ? ORDER.indexOf(k) : ORDER.length);
  const rows = [...map.values()].sort((a, b) => rank(a.key) - rank(b.key));
  const total = rows.reduce(
    (t, r) => ({ ...t, count: t.count + r.count, totalCents: t.totalCents + r.totalCents, refundedCents: t.refundedCents + r.refundedCents }),
    { key: "TOTAL", count: 0, totalCents: 0, refundedCents: 0 },
  );
  return { rows, total };
}

/** Meio escolhido num cartão (R7): os totais e os blocos "Por meio" e "Por pessoa" refeitos só com ele. */
export function onlyMethod(data: DailyReceipts, key: string): DailyReceipts {
  const only = <M extends MethodAmount>(list: M[]) => list.filter((m) => keyOf(m.method) === key);
  const byRegistrar = data.byRegistrar.flatMap((r) => {
    const methods = only(r.byMethod);
    return methods.length === 0 ? [] : [{ registeredBy: r.registeredBy, byMethod: methods, count: methodRows(methods).total.count, totalCents: methodRows(methods).total.totalCents }];
  });
  const { total } = methodRows(only(data.byMethod));
  const { count, totalCents, refundedCents } = total;
  return { ...data, count, totalCents, refundedCents, netCents: totalCents - refundedCents, byMethod: only(data.byMethod), byRegistrar };
}

/** Quem lançou, do maior valor ao menor; o pagamento sem lançador (portal) vem com `id` nulo. */
export function registrarRows(byRegistrar: DailyReceipts["byRegistrar"]): RegistrarRow[] {
  return byRegistrar
    .map((r) => ({ id: r.registeredBy?.id ?? null, name: r.registeredBy?.name ?? null, count: r.count, totalCents: r.totalCents }))
    .sort((a, b) => b.totalCents - a.totalCents);
}

/** "Quinta, 8 de outubro de 2026": o dia já é o da unidade, então formata em UTC. */
export function longDate(iso: string): string {
  const s = new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${iso}T12:00:00Z`)).replace("-feira", "");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

