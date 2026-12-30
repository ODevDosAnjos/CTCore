import { HttpResponse } from "msw";
import { functionOff, setPending } from "./functions";
import type { Route } from "./handlers";

// RF-CPG-01 (#792): contas a pagar em memória, no formato do OpenAPI. Coordenador e Administrador (este só na unidade da academia); o resto recebe 403.
// Cenário: uma conta em cada situação (a pagar fixa, variável a confirmar, vencida, paga com comprovante, cancelada). A paga já teve um pagamento desfeito (RN-CPG-07).
type Kind = "FIXED" | "VARIABLE" | "ONE_TIME";
type Payable = {
  id: string; unitId: string; unitName: string; description: string; category: string; categoryText: string | null; teacherId: string | null; teacherName: string | null;
  amountCents: number | null; referenceAmountCents: number | null; dueOn: string; status: string; kind: Kind; observation: string | null;
  recurrenceId: string | null; recurrenceActive: boolean; sourcePayableId: string | null; paidOn: string | null; method: string | null; receiptUrl: string | null;
  paidBy: string | null; paidAt: string | null; cancelReason: string | null; cancelReasonText: string | null; canceledBy: string | null; canceledAt: string | null;
  createdBy: string | null; createdAt: string;
};
type Undone = {
  id: string; amountCents: number; paidOn: string; method: string; receiptUrl: string | null; paidBy: string | null; paidAt: string | null;
  reason: string; reasonText: string | null; undoneBy: string | null; undoneAt: string;
};
type Deps = { access: () => Response | null; role: () => string | undefined; revenue: () => boolean; unitNames: Record<string, string>; centro: string; actor: string; teacher: { id: string; name: string }; teacherPays: () => number };

const CATEGORIES = ["RENT", "ENERGY", "WATER", "INTERNET_PHONE", "PROPERTY_TAX", "TEACHER_PAY", "MATERIAL_EQUIPMENT", "CLEANING_MAINTENANCE", "OTHER"];
const METHODS = ["PIX", "TRANSFER", "CASH", "CARD", "BOLETO", "OTHER"];
const REASONS = ["ENTERED_BY_MISTAKE", "DUPLICATE", "NOT_OWED", "SERVICE_CANCELED", "OTHER"];
const UNDO_REASONS = ["PAID_WRONG_ACCOUNT", "PAID_WRONG_VALUE", "PAID_WRONG_DATE_OR_METHOD", "OTHER"];
const MAX = 100_000_000;
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const day = (shift: number) => { const d = new Date(); d.setDate(d.getDate() + shift); return iso(d); };
const MOCK_RECEIPT = "http://localhost/mock/comprovante-conta.pdf";

const error = (status: number, code: string, fields: { field: string; message: string }[] = []) =>
  HttpResponse.json({ code, message: "m", changed: false, fields, traceId: "mock" }, { status });
const bad = (field: string, message: string) => error(422, "UNPROCESSABLE", [{ field, message }]);
const uuid = (n: number) => `00000000-0000-0000-0000-0000000c${String(n).padStart(4, "0")}`;

export function payableRoutes(deps: Deps): Route[] {
  const { role, unitNames, centro, actor } = deps;
  // RN-ORG-18: com a função desligada, toda rota daqui recusa, depois da sessão e do perfil.
  const access = () => deps.access() ?? functionOff("payables");
  const base = (n: number, p: Partial<Payable>): Payable => ({
    id: uuid(n), unitId: centro, unitName: unitNames[centro], description: "Conta", category: "RENT", categoryText: null, teacherId: null, teacherName: null, amountCents: 100000,
    referenceAmountCents: null, dueOn: day(10), status: "PAYABLE", kind: "ONE_TIME", observation: null, recurrenceId: null, recurrenceActive: false, sourcePayableId: null,
    paidOn: null, method: null, receiptUrl: null, paidBy: null, paidAt: null, cancelReason: null, cancelReasonText: null, canceledBy: null, canceledAt: null, createdBy: actor,
    createdAt: new Date().toISOString(), ...p,
  });
  let seq = 100;
  let rows: Payable[] = [
    base(1, { description: "Aluguel do tatame", amountCents: 350000, dueOn: day(5), kind: "FIXED", recurrenceId: uuid(901), recurrenceActive: true }),
    base(2, { description: "Conta de energia", category: "ENERGY", amountCents: null, referenceAmountCents: 42000, dueOn: day(8), kind: "VARIABLE", recurrenceId: uuid(902), recurrenceActive: true, createdBy: null }),
    base(3, { description: "Conta de água", category: "WATER", amountCents: 18000, dueOn: day(-6) }),
    base(4, { description: "Tatames novos", category: "MATERIAL_EQUIPMENT", amountCents: 120000, dueOn: day(-20), status: "PAID", paidOn: day(-18), method: "PIX", receiptUrl: MOCK_RECEIPT, paidBy: actor, paidAt: new Date().toISOString() }),
    base(5, { description: "Limpeza em duplicidade", category: "CLEANING_MAINTENANCE", amountCents: 25000, dueOn: day(3), status: "CANCELED", cancelReason: "DUPLICATE", canceledBy: actor, canceledAt: new Date().toISOString() }),
  ];
  // Os desfeitos ficam fora de `rows`, para não saírem na lista; só o detalhe os devolve.
  const undone = new Map<string, Undone[]>([[uuid(4), [{
    id: uuid(401), amountCents: 100000, paidOn: day(-19), method: "TRANSFER", receiptUrl: MOCK_RECEIPT, paidBy: actor, paidAt: `${day(-19)}T15:00:00.000Z`,
    reason: "PAID_WRONG_VALUE", reasonText: null, undoneBy: actor, undoneAt: `${day(-18)}T13:30:00.000Z`,
  }]]]);
  const reach = (p: Payable) => role() === "COORDINATOR" || p.unitId === centro;
  const shown = (p: Payable): Payable => ({ ...p, status: p.status === "PAYABLE" && p.dueOn < day(0) ? "OVERDUE" : p.status });
  const find = (id: string) => rows.find((p) => p.id === id && reach(p));
  const open = (p: Payable) => (p.status === "PAYABLE" ? null : error(409, "PAYABLE_NOT_OPEN"));
  const replace = (p: Payable) => { rows = rows.map((r) => (r.id === p.id ? p : r)); return HttpResponse.json(shown(p)); };
  const money = (v: unknown) => (typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= MAX ? null : bad("amountCents", "valor de 1 a 100.000.000 centavos"));

  const check = (b: Record<string, unknown>, kind: Kind) => {
    const text = (k: string, min: number, max: number) => typeof b[k] === "string" && (b[k] as string).trim().length >= min && (b[k] as string).trim().length <= max;
    if (!text("description", 3, 120)) return bad("description", "de 3 a 120 caracteres");
    if (!CATEGORIES.includes(b.category as string)) return bad("category", "categoria inválida");
    if (b.category === "OTHER" && !text("categoryText", 3, 60)) return bad("categoryText", "de 3 a 60 caracteres");
    if ((b.category === "TEACHER_PAY") !== (typeof b.teacherId === "string" && b.teacherId !== "")) return bad("teacherId", "professor só e sempre em pagamento de professor");
    if (typeof b.dueOn !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(b.dueOn)) return bad("dueOn", "data inválida");
    if (b.observation != null && String(b.observation).length > 500) return bad("observation", "até 500 caracteres");
    return kind === "VARIABLE" && b.amountCents == null ? null : money(b.amountCents);
  };
  const fill = (b: Record<string, unknown>, p: Partial<Payable>): Partial<Payable> => ({
    ...p, description: String(b.description).trim(), category: b.category as string, categoryText: b.category === "OTHER" ? String(b.categoryText).trim() : null,
    teacherId: b.category === "TEACHER_PAY" ? (b.teacherId as string) : null, teacherName: b.category === "TEACHER_PAY" ? deps.teacher.name : null,
    dueOn: b.dueOn as string, observation: (b.observation as string | null) || null,
  });

  setPending("payables", () => {
    const open = rows.filter((p) => p.status === "PAYABLE").sort((a, b) => a.dueOn.localeCompare(b.dueOn));
    const chains = new Set(rows.filter((p) => p.recurrenceActive).map((p) => p.recurrenceId)).size;
    const teachers = deps.teacherPays();
    return [
      ...(open.length ? [{ kind: "OPEN_PAYABLES" as const, count: open.length, amountCents: open.reduce((sum, p) => sum + (p.amountCents ?? 0), 0),
        items: open.slice(0, 5).map((p) => ({ id: p.id, label: p.description, date: p.dueOn, amountCents: p.amountCents })) }] : []),
      ...(chains ? [{ kind: "RECURRING_PAYABLES" as const, count: chains, amountCents: null, items: [] }] : []),
      ...(teachers ? [{ kind: "TEACHER_PAY" as const, count: teachers, amountCents: null, items: [] }] : []),
    ];
  });

  return [
    {
      method: "get", path: "/payables",
      resolver: ({ request }) => {
        const denied = access();
        if (denied) return denied;
        const q = new URL(request.url).searchParams;
        const date = (k: string) => { const v = q.get(k); return v === null ? null : /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : false; };
        const [dueFrom, dueTo, paidFrom, paidTo] = ["dueFrom", "dueTo", "paidFrom", "paidTo"].map(date);
        const size = Number(q.get("size") ?? 25);
        const page = Number(q.get("page") ?? 1);
        const cats = q.get("category")?.split(",");
        const status = q.get("status");
        if ([dueFrom, dueTo, paidFrom, paidTo].includes(false) || ![25, 50, 100].includes(size) || !(page >= 1) || (status && !["PAYABLE", "OVERDUE", "PAID", "CANCELED"].includes(status))) {
          return error(400, "VALIDATION_ERROR", [{ field: "query", message: "parâmetro inválido" }]);
        }
        const scoped = rows.filter(reach).map(shown).filter((p) => (!cats || cats.includes(p.category))
          && (!dueFrom || p.dueOn >= dueFrom) && (!dueTo || p.dueOn <= dueTo) && (!paidFrom || (p.paidOn ?? "") >= paidFrom) && (!paidTo || (!!p.paidOn && p.paidOn <= paidTo)));
        const count = (s: string) => scoped.filter((p) => p.status === s).length;
        const month = day(0).slice(0, 7);
        const filtered = scoped.filter((p) => !status || p.status === status).sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id));
        return HttpResponse.json({
          items: filtered.slice((page - 1) * size, page * size), page, size, total: filtered.length,
          counts: { payable: count("PAYABLE"), overdue: count("OVERDUE"), paidThisMonth: scoped.filter((p) => p.status === "PAID" && p.paidOn?.startsWith(month)).length, all: scoped.length },
          totalCents: filtered.reduce((s, p) => s + (p.amountCents ?? 0), 0),
        });
      },
    },
    {
      method: "post", path: "/payables",
      resolver: async ({ request }) => {
        const denied = access();
        if (denied) return denied;
        const b = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>;
        if (typeof b.unitId !== "string" || b.unitId === "") return bad("unitId", "obrigatório");
        if (!unitNames[b.unitId]) return error(404, "NOT_FOUND");
        if (role() !== "COORDINATOR" && b.unitId !== centro) return error(403, "FORBIDDEN");
        const kind = b.kind as Kind;
        if (!["FIXED", "VARIABLE", "ONE_TIME"].includes(kind)) return bad("kind", "tipo inválido");
        const invalid = check(b, kind);
        if (invalid) return invalid;
        const n = ++seq;
        const p = base(n, { ...fill(b, {}), unitId: b.unitId, unitName: unitNames[b.unitId], amountCents: (b.amountCents as number | null) ?? null, kind, recurrenceId: kind === "ONE_TIME" ? null : uuid(n + 1000), recurrenceActive: kind !== "ONE_TIME" });
        rows = [p, ...rows];
        return HttpResponse.json(shown(p), { status: 201 });
      },
    },
    {
      // RF-CPG-03 (#794): resumo do mês. Recebido é fixo (as cobranças não estão neste módulo); Pago e A pagar saem das contas acima.
      method: "get", path: "/payables/summary",
      resolver: ({ request }) => {
        const denied = access();
        if (denied) return denied;
        const q = new URL(request.url).searchParams;
        if (!deps.revenue()) return error(403, "FORBIDDEN"); // RN-ACE-32
        const current = day(0).slice(0, 7);
        const shift = (m: string, by: number) => { const [y, n] = m.split("-").map(Number); const d = new Date(y, n - 1 + by, 1); return iso(d).slice(0, 7); };
        const since = shift(current, -6);
        const wanted = q.get("month") ?? current;
        if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(wanted)) return bad("month", "use AAAA-MM");
        if (wanted > current) return bad("month", "não pode ser futuro");
        if (wanted < since) return bad("month", "anterior à criação da unidade");
        const scoped = rows.filter(reach);
        const totals = (month: string) => {
          const last = iso(new Date(Number(month.slice(0, 4)), Number(month.slice(5)), 0));
          const paid = scoped.filter((p) => p.status === "PAID" && p.paidOn?.startsWith(month));
          const byCategory = CATEGORIES.map((category) => {
            const of = paid.filter((p) => p.category === category);
            return { category, totalCents: of.reduce((s, p) => s + (p.amountCents ?? 0), 0), count: of.length };
          }).filter((c) => c.count > 0).sort((a, b) => b.totalCents - a.totalCents);
          const open = scoped.filter((p) => p.dueOn <= last && (p.status !== "PAID" || (p.paidOn ?? "") > last) && (p.status !== "CANCELED" || (p.canceledAt ?? "").slice(0, 10) > last));
          const [receivedCents, receivedCount] = month === current ? [480000, 12] : month === shift(current, -1) ? [450000, 11] : [0, 0];
          const paidCents = byCategory.reduce((s, c) => s + c.totalCents, 0);
          return {
            month, receivedCents, refundedCents: 0, receivedCount, paidCents, paidCount: paid.length, paidByCategory: byCategory, resultCents: receivedCents - paidCents,
            toPayCents: open.reduce((s, p) => s + (p.amountCents ?? 0), 0), toPayCount: open.filter((p) => p.amountCents !== null).length, toConfirmCount: open.filter((p) => p.kind === "VARIABLE" && p.amountCents === null).length,
          };
        };
        const before = shift(wanted, -1);
        return HttpResponse.json({ month: wanted, currentMonth: current, since, current: totals(wanted), previous: before < since ? null : totals(before) });
      },
    },
    {
      method: "get", path: "/payables/{id}",
      resolver: ({ params }) => {
        const denied = access();
        if (denied) return denied;
        const p = find(String(params.id));
        return p ? HttpResponse.json({ ...shown(p), undonePayments: undone.get(p.id) ?? [] }) : error(404, "NOT_FOUND");
      },
    },
    {
      method: "post", path: "/payables/{id}/undo-payment",
      resolver: async ({ params, request }) => {
        const denied = access();
        if (denied) return denied;
        const b = ((await request.json().catch(() => null)) ?? {}) as { paidAt?: string | null; reason?: string; reasonText?: string };
        if (!b.reason || !UNDO_REASONS.includes(b.reason)) return bad("reason", "motivo inválido");
        const text = b.reasonText?.trim() ?? "";
        if (b.reason === "OTHER" && (text.length < 3 || text.length > 200)) return bad("reasonText", "de 3 a 200 caracteres");
        const p = find(String(params.id));
        if (!p) return error(404, "NOT_FOUND");
        if (p.status !== "PAID" || p.paidAt !== (b.paidAt ?? null)) return error(409, "PAYABLE_PAYMENT_CHANGED");
        undone.set(p.id, [{
          id: uuid(++seq), amountCents: p.amountCents!, paidOn: p.paidOn!, method: p.method!, receiptUrl: p.receiptUrl, paidBy: p.paidBy, paidAt: p.paidAt,
          reason: b.reason, reasonText: b.reason === "OTHER" ? text : null, undoneBy: actor, undoneAt: new Date().toISOString(),
        }, ...(undone.get(p.id) ?? [])]);
        return replace({ ...p, status: "PAYABLE", paidOn: null, method: null, receiptUrl: null, paidBy: null, paidAt: null });
      },
    },
    {
      method: "put", path: "/payables/{id}",
      resolver: async ({ params, request }) => {
        const denied = access();
        if (denied) return denied;
        const p = find(String(params.id));
        if (!p) return error(404, "NOT_FOUND");
        const closed = open(p);
        if (closed) return closed;
        const b = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>;
        if (b.kind !== p.kind) return bad("kind", "o tipo não muda");
        if (p.amountCents === null && b.amountCents != null) return bad("amountCents", "confirme o valor pela rota própria");
        const invalid = check(b, p.kind);
        if (invalid) return invalid;
        return replace({ ...p, ...fill(b, {}), amountCents: p.amountCents === null ? null : (b.amountCents as number) });
      },
    },
    {
      method: "post", path: "/payables/{id}/confirm-amount",
      resolver: async ({ params, request }) => {
        const denied = access();
        if (denied) return denied;
        const p = find(String(params.id));
        if (!p) return error(404, "NOT_FOUND");
        const closed = open(p);
        if (closed) return closed;
        if (p.kind !== "VARIABLE" || p.amountCents !== null) return error(409, "PAYABLE_NOT_OPEN");
        const { amountCents } = ((await request.json().catch(() => null)) ?? {}) as { amountCents?: number };
        return money(amountCents) ?? replace({ ...p, amountCents: amountCents! });
      },
    },
    {
      method: "post", path: "/payables/{id}/pay",
      resolver: async ({ params, request }) => {
        const denied = access();
        if (denied) return denied;
        const p = find(String(params.id));
        if (!p) return error(404, "NOT_FOUND");
        const closed = open(p);
        if (closed) return closed;
        if (p.amountCents === null) return error(409, "PAYABLE_AMOUNT_NOT_CONFIRMED");
        // O corpo multipart é lido como texto: o parser do Node não aceita o File do jsdom nos testes.
        const raw = await request.text();
        const field = (k: string) => new RegExp(`name="${k}"\\r?\\n\\r?\\n([^\\r\\n]*)`).exec(raw)?.[1] ?? "";
        const paidOn = field("paidOn");
        if (!/^\d{4}-\d{2}-\d{2}$/.test(paidOn) || paidOn > day(0)) return bad("paidOn", "data válida, não futura");
        if (!METHODS.includes(field("method"))) return bad("method", "meio inválido");
        const file = /name="file"[\s\S]*?Content-Type:\s*(\S+)\r?\n\r?\n([\s\S]*?)\r?\n--/i.exec(raw);
        if (file && (!/^(image\/(jpeg|png|webp)|application\/pdf)$/.test(file[1]) || file[2].length === 0 || file[2].length > 5 * 1024 * 1024)) return bad("file", "envie JPG, PNG, WebP ou PDF de até 5 MB");
        return replace({ ...p, status: "PAID", paidOn, method: field("method"), receiptUrl: file ? MOCK_RECEIPT : null, paidBy: actor, paidAt: new Date().toISOString() });
      },
    },
    {
      method: "post", path: "/payables/{id}/cancel",
      resolver: async ({ params, request }) => {
        const denied = access();
        if (denied) return denied;
        const p = find(String(params.id));
        if (!p) return error(404, "NOT_FOUND");
        const closed = open(p);
        if (closed) return closed;
        const b = ((await request.json().catch(() => null)) ?? {}) as { reason?: string; reasonText?: string };
        if (!b.reason || !REASONS.includes(b.reason)) return bad("reason", "motivo inválido");
        const text = b.reasonText?.trim() ?? "";
        if (b.reason === "OTHER" && (text.length < 3 || text.length > 200)) return bad("reasonText", "de 3 a 200 caracteres");
        return replace({ ...p, status: "CANCELED", cancelReason: b.reason, cancelReasonText: b.reason === "OTHER" ? text : null, canceledBy: actor, canceledAt: new Date().toISOString() });
      },
    },
    {
      method: "post", path: "/payables/{id}/stop-recurrence",
      resolver: ({ params }) => {
        const denied = access();
        if (denied) return denied;
        const p = find(String(params.id));
        if (!p) return error(404, "NOT_FOUND");
        if (!p.recurrenceActive) return error(409, "RECURRENCE_NOT_ACTIVE");
        rows = rows.map((r) => (r.recurrenceId === p.recurrenceId ? { ...r, recurrenceActive: false } : r));
        return HttpResponse.json(shown({ ...p, recurrenceActive: false }));
      },
    },
  ];
}
