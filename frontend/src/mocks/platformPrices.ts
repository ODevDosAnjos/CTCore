// RF-PNL-06: preço da assinatura no painel, em memória, com as regras do servidor (só o Dono; um programado por vez; 30 dias).
import { addDays } from "@/features/agenda/agendaDates";
import { todayIso } from "@/lib/format";
import type { PriceValues, ScheduledPrice } from "@/features/platform/usePlatformPrices";

type Out = { status: number; body?: unknown };

const LAUNCH: PriceValues = { baseCents: 15000, seatCents: 5000 };
let scheduled: ScheduledPrice | null = null;
let serial = 0;

export const resetPlatformPrices = () => {
  scheduled = null;
  serial = 0;
};
export const setMockScheduledPrice = (price: ScheduledPrice | null) => void (scheduled = price);

const fail = (status: number, code: string, field?: string): Out => ({ status, body: { code, message: code, changed: false, fields: field ? [{ field, message: code }] : [], traceId: "t" } });
const started = () => scheduled !== null && scheduled.effectiveFrom <= todayIso();

/** RN-SIT-03: a rota do site, só com os dois valores em vigor hoje. */
export function publicPrices(): PriceValues {
  const { baseCents, seatCents } = scheduled && started() ? scheduled : LAUNCH;
  return { baseCents, seatCents };
}

const int = (v: unknown, min: number) => Number.isInteger(v) && (v as number) >= min && (v as number) <= 1_000_000;

export function platformPrices(role: string | undefined, method: string, id: string | null, body: Record<string, unknown>): Out {
  if (role !== "OWNER") return fail(403, "FORBIDDEN");
  const pending = started() ? null : scheduled;
  if (method === "GET") {
    const current = { ...publicPrices(), effectiveFrom: started() ? scheduled!.effectiveFrom : null };
    return { status: 200, body: { current, scheduled: pending } };
  }
  if (method === "DELETE") {
    if (scheduled?.id !== id) return fail(404, "NOT_FOUND");
    if (started()) return fail(409, "CONFLICT");
    scheduled = null;
    return { status: 204 };
  }
  if (!int(body.baseCents, 1)) return fail(400, "VALIDATION_ERROR", "baseCents");
  if (!int(body.seatCents, 0)) return fail(400, "VALIDATION_ERROR", "seatCents");
  if (typeof body.effectiveFrom !== "string" || body.effectiveFrom < addDays(todayIso(), 30)) return fail(400, "VALIDATION_ERROR", "effectiveFrom");
  if (pending) return fail(409, "CONFLICT");
  scheduled = {
    id: `00000000-0000-0000-0000-d0${String(++serial).padStart(10, "0")}`,
    baseCents: body.baseCents as number,
    seatCents: body.seatCents as number,
    effectiveFrom: body.effectiveFrom,
    announcedAt: new Date().toISOString(),
  };
  return { status: 201, body: { id: scheduled.id } };
}
