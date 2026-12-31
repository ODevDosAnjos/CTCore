import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import { OTHER, REASON_CODES } from "@/features/reasons/reasons";
import { resetMockSession, setScenarios } from "./handlers";
import { ID } from "./cenarios/alunos";

const openapi = parse(readFileSync(join(process.cwd(), "../docs/openapi.yaml"), "utf8"));
const reasonCodes = new Set<string>([...Object.values(REASON_CODES).flat(), OTHER]);
// `reason` é código do catálogo ou nulo; texto livre só em `reasonText`.
const notACode = (items: { reason: string | null }[]) => items.map((i) => i.reason).filter((r) => r !== null && !reasonCodes.has(r));

const login = (email: string) => fetch("/api/v1/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password: "segredo123" }) });
const get = async (path: string) => (await fetch(`/api/v1${path}`)).json();
const UNIT = "00000000-0000-0000-0000-000000000021";

// Quarta-feira, meio-dia em São Paulo: "30 a 120 minutos atrás" fica no mesmo dia da unidade.
afterEach(() => vi.useRealTimers());
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-11T15:00:00Z"));
  setScenarios(true);
  resetMockSession();
  await login("ana@exemplo.com");
});

describe("cenário de cobranças (#449)", () => {
  it("CA8: 12 ou mais cobranças em todos os tipos e situações; paga, cancelada e renegociada abrem o painel", async () => {
    const body = await get("/charges?size=100");
    expect(body.total).toBeGreaterThanOrEqual(12);
    const items = body.items as { id: string; type: string; status: string; payment: { method: string } | null }[];
    expect(new Set(items.map((c) => c.type))).toEqual(new Set(["MONTHLY", "ONE_OFF", "INSTALLMENT", "ENROLLMENT_FEE"]));
    for (const s of ["PENDING", "DUE_TODAY", "OVERDUE", "IN_REVIEW", "PAID", "PAID_LATE", "CANCELED", "RENEGOTIATED"]) expect(items.map((c) => c.status)).toContain(s);
    const methods = items.filter((c) => c.payment).map((c) => c.payment!.method);
    for (const m of ["PIX_KEY", "CARD_MACHINE", "CASH"]) expect(methods).toContain(m);
    for (const s of ["PAID", "CANCELED", "RENEGOTIATED"]) {
      const c = items.find((x) => x.status === s)!;
      expect((await fetch(`/api/v1/charges/${c.id}`)).status).toBe(200);
    }
  });

  it("#476: dias de atraso só em atraso, valor pago, Todas e os totais Pago e Em aberto do filtro", async () => {
    const body = await get("/charges?size=100");
    const items = body.items as { status: string; amountCents: number; daysLate: number | null; payment: { amountCents: number } | null }[];
    expect(items.filter((c) => c.daysLate !== null).map((c) => c.status)).toEqual(items.filter((c) => c.status === "OVERDUE").map(() => "OVERDUE"));
    expect(items.filter((c) => c.status === "OVERDUE").map((c) => c.daysLate)).toEqual(expect.arrayContaining([25, 59]));
    expect(items.filter((c) => c.payment).every((c) => c.payment!.amountCents > 0)).toBe(true);
    expect(body.counts.all).toBe(body.total);
    const sum = (statuses: string[]) => items.filter((c) => statuses.includes(c.status)).reduce((s, c) => s + c.amountCents, 0);
    expect(body.totals.paidCents).toBe(sum(["PAID", "PAID_LATE"]));
    expect(body.totals.openCents).toBe(sum(["PENDING", "DUE_TODAY", "OVERDUE", "IN_REVIEW"]));
    expect(body.totals.overdueCents).toBe(sum(["OVERDUE"]));
    expect(body.totals.paidCents + body.totals.openCents).toBeLessThan(body.totals.amountCents);
  });

  it("CA9: 5 em atraso com último lembrete; bloqueada e bloqueia em 2 dias", async () => {
    const body = await get("/charges/overdue");
    expect(body.total).toBe(5);
    expect(body.totalCents).toBe(body.items.reduce((s: number, r: { amountCents: number }) => s + r.amountCents, 0));
    expect(body.items.some((r: { blocked: boolean }) => r.blocked)).toBe(true);
    expect(body.items.map((r: { daysToBlock: number | null }) => r.daysToBlock)).toContain(2);
    expect(body.items.filter((r: { lastReminder: unknown }) => r.lastReminder).length).toBeGreaterThanOrEqual(1);
    expect(body.items.map((r: { daysLate: number }) => r.daysLate)).toEqual(expect.arrayContaining([25, 59]));
  });

  it("#912: totals de Atrasos com alunos e faixas; faixa filtra lista e totais; faixa inválida é 400", async () => {
    const all = await get("/charges/overdue");
    const items = all.items as { amountCents: number; daysLate: number; student: { id: string } }[];
    expect(all.totals.count).toBe(5);
    expect(all.totals.amountCents).toBe(all.totalCents);
    expect(all.totals.students).toBe(new Set(items.map((r) => r.student.id)).size);
    expect(all.totals.upTo30.count + all.totals.over30.count).toBe(5);
    expect(all.totals.over30.count).toBe(items.filter((r) => r.daysLate > 30).length);
    const over = await get("/charges/overdue?faixa=OVER_30");
    expect(over.items.every((r: { daysLate: number }) => r.daysLate > 30)).toBe(true);
    expect(over.total).toBe(all.totals.over30.count);
    expect(over.totals.upTo30.count).toBe(0);
    expect((await fetch("/api/v1/charges/overdue?faixa=XX")).status).toBe(400);
  });

  it("CA10: comprovantes com imagem, de duas cobranças juntas e aguardando", async () => {
    const body = await get("/payment-proofs?size=100");
    const items = body.items as { sentAt: string; contentType: string; unitId: string; studentId: string }[];
    expect(items.filter((p) => p.contentType.startsWith("image/")).length).toBeGreaterThanOrEqual(1);
    const pair = items.filter((a) => items.filter((b) => b.sentAt === a.sentAt && b.unitId === a.unitId).length === 2);
    expect(pair).toHaveLength(2);
    expect(items.filter((p) => p.contentType === "application/pdf")).toHaveLength(2);
  });

  it("CA11: recebimentos do dia por meio e por quem lançou; prévia com totais e quem não será cobrado", async () => {
    const day = await get(`/billing/daily-receipts?unitId=${UNIT}`);
    expect(day.byMethod.map((m: { method: string }) => m.method).sort()).toEqual(["BOLETO", "CARD_MACHINE", "CASH", "CREDIT_CARD", "DEBIT_CARD", "PIX_KEY", "PIX_MP"]);
    expect(day.byRegistrar.length).toBeGreaterThanOrEqual(2);
    const preview = await get("/billing/generation-preview");
    expect(preview.count).toBeGreaterThan(0);
    expect(preview.totalCents).toBeGreaterThan(0);
    expect(preview.skipped).toEqual(expect.arrayContaining([expect.objectContaining({ studentId: ID.isadora, reason: "FULL_BENEFIT" })]));
  });
});

describe("cenário de cobranças: motivo no formato do contrato (#1254)", () => {
  it("benefícios: chaves do BenefitRow, motivo só como código e texto livre em reasonText", async () => {
    const items = (await get("/benefits?size=100")).items as { student: { id: string }; reason: string | null; reasonText: string | null }[];
    const required = [...(openapi.components.schemas.BenefitRow.required as string[])].sort();
    for (const item of items) expect(Object.keys(item).sort()).toEqual(required);
    expect(notACode(items)).toEqual([]);
    expect(items.find((b) => b.student.id === ID.isadora)).toMatchObject({ reason: null, reasonText: "Bolsa integral do projeto social" });
  });

  it("cobranças: o motivo do painel é código ou nulo; a cancelada traz o texto em reasonText", async () => {
    const charges = (await get("/charges?size=100")).items as { id: string; status: string }[];
    const details = await Promise.all(charges.map((c) => get(`/charges/${c.id}`)));
    expect(notACode(details)).toEqual([]);
    const canceled = details.filter((_, i) => charges[i].status === "CANCELED");
    expect(canceled).toHaveLength(1);
    expect(canceled[0]).toMatchObject({ reason: null, reasonText: "Cobrança lançada em duplicidade" });
  });
});

describe("cenário de cobranças: recebimentos do dia (#479)", () => {
  it("hoje há pagamentos de vários meios, sem taxa, e do portal e de duas pessoas", async () => {
    const body = await get(`/billing/daily-receipts?unitId=${UNIT}`);
    const methods = (body.byMethod as { method: string }[]).map((m) => m.method);
    for (const m of ["PIX_MP", "CREDIT_CARD", "DEBIT_CARD", "BOLETO", "PIX_KEY", "CASH", "CARD_MACHINE"]) expect(methods).toContain(m);
    for (const m of body.byMethod as object[]) expect(m).not.toHaveProperty("feePassedCents");
    expect((body.byRegistrar as { registeredBy: unknown }[]).filter((r) => r.registeredBy === null)).toHaveLength(1);
    expect(body.byRegistrar).toHaveLength(3);
  });
});
