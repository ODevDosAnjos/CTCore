// RF-PNL-12: cupons do painel, em memória, com as regras do servidor (só o Dono; travas, situação e desativação). Dados fictícios.
import { todayIso } from "@/lib/format";
import type { Coupon, CouponInput } from "@/features/platform/usePlatformCoupons";

type Out = { status: number; body?: unknown };
type Row = Omit<Coupon, "status"> & { active: boolean };

const initial = (): Row[] => [
  { id: "00000000-0000-0000-0000-00000000c003", code: "BEMVINDO10", kind: "PERCENT", value: 10, cyclesTotal: 3, validUntil: null, maxUses: null, active: true, locked: true, organizations: [{ id: "00000000-0000-0000-0000-0000000e0001", name: "Team Rocha" }] },
  { id: "00000000-0000-0000-0000-00000000c002", code: "VERAO50", kind: "FIXED", value: 5000, cyclesTotal: null, validUntil: "2027-03-31", maxUses: 20, active: true, locked: false, organizations: [] },
  { id: "00000000-0000-0000-0000-00000000c001", code: "ABERTURA", kind: "PERCENT", value: 100, cyclesTotal: 1, validUntil: "2026-01-31", maxUses: null, active: true, locked: false, organizations: [] },
];

let coupons = initial();
let serial = 0;

export const resetPlatformCoupons = () => {
  coupons = initial();
  serial = 0;
};
export const setMockCoupons = (list: Row[]) => void (coupons = list);

const fail = (status: number, code: string, field?: string): Out => ({ status, body: { code, message: code, changed: false, fields: field ? [{ field, message: code }] : [], traceId: "t" } });

const view = ({ active, ...c }: Row): Coupon => ({
  ...c,
  status: !active ? "INACTIVE" : c.validUntil && c.validUntil < todayIso() ? "EXPIRED" : c.maxUses !== null && c.maxUses <= c.organizations.length ? "EXHAUSTED" : "ACTIVE",
});

const int = (v: unknown, min: number, max: number) => Number.isInteger(v) && (v as number) >= min && (v as number) <= max;

/** O campo recusado, ou o corpo limpo. */
function clean(b: Record<string, unknown>, was: Row | null): string | CouponInput {
  if (typeof b.code !== "string" || !/^[A-Za-z0-9]{3,30}$/.test(b.code)) return "code";
  if (b.kind !== "PERCENT" && b.kind !== "FIXED") return "kind";
  if (!int(b.value, 1, b.kind === "PERCENT" ? 100 : Number.MAX_SAFE_INTEGER)) return "value";
  if (b.cyclesTotal != null && !int(b.cyclesTotal, 1, 120)) return "cyclesTotal";
  if (b.maxUses != null && !int(b.maxUses, 1, Number.MAX_SAFE_INTEGER)) return "maxUses";
  const validUntil = (b.validUntil as string | null | undefined) ?? null;
  if (validUntil && validUntil < todayIso() && validUntil !== was?.validUntil) return "validUntil";
  return { code: b.code.toUpperCase(), kind: b.kind, value: b.value as number, cyclesTotal: (b.cyclesTotal as number | null) ?? null, validUntil, maxUses: (b.maxUses as number | null) ?? null };
}

export function platformCoupons(role: string | undefined, method: string, id: string | null, deactivation: boolean, body: Record<string, unknown>): Out {
  if (role !== "OWNER") return fail(403, "FORBIDDEN");
  if (method === "GET") return { status: 200, body: coupons.map(view) };
  const found = coupons.find((c) => c.id === id) ?? null;
  if (id && !found) return fail(404, "NOT_FOUND");
  if (deactivation) {
    coupons = coupons.map((c) => (c === found ? { ...c, active: false } : c));
    return { status: 204 };
  }
  const c = clean(body, found);
  if (typeof c === "string") return fail(400, "VALIDATION_ERROR", c);
  if (found?.locked) {
    const frozen = (["code", "kind", "value", "cyclesTotal"] as const).find((k) => found[k] !== c[k]);
    if (frozen) return fail(400, "VALIDATION_ERROR", frozen);
  }
  if (coupons.some((x) => x !== found && x.code === c.code)) return fail(400, "VALIDATION_ERROR", "code");
  if (found) {
    coupons = coupons.map((x) => (x === found ? { ...x, ...c } : x));
    return { status: 204 };
  }
  const row: Row = { id: `00000000-0000-0000-0000-c0${String(++serial).padStart(10, "0")}`, ...c, active: true, locked: false, organizations: [] };
  coupons = [row, ...coupons];
  return { status: 201, body: { id: row.id } };
}
