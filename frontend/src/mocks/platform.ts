// RF-PNL-01: dados fictícios do Início da plataforma (GET /platform/overview), na forma do contrato. Só números e nomes de organização (RN-PNL-01).
export const platformOverview = {
  revenue: { forecastCents: 3_148_000, previousForecastCents: 2_970_000, variationPercent: 6, payingOrganizations: 142, signups: 9, cancellations: 3 },
  funnel: {
    periodDays: 30,
    steps: [
      { key: "DEMO_OPENED", count: 1284, percent: 100 },
      { key: "SIGNUP_CLICKED", count: 212, percent: 16.5 },
      { key: "SIGNUPS", count: 61, percent: 4.8 },
      { key: "PAID", count: 38, percent: 3 },
    ],
  },
  usage: { activeOrganizations7d: 131, activeStudents: 9420, paidChargesMonth: 6815 },
  health: { errorsPerHour: 0.4, emailQueue: 12, webhookFailuresToday: 3, openDivergences: 2 },
  alerts: [
    { kind: "REFUND_REPEAT", organizationName: "Arena Fight Club", month: "2026-03", quantity: null, occurredAt: "2026-10-07T14:20:00Z" },
    { kind: "SEAT_SWAP", organizationName: "Team Rocha", month: null, quantity: 18, occurredAt: "2026-10-07T09:05:00Z" },
    { kind: "DIVERGENCE", organizationName: "Academia Alfa", month: null, quantity: null, occurredAt: "2026-10-06T18:40:00Z" },
    { kind: "WEBHOOK_FAILURE", organizationName: "Dojo Norte", month: null, quantity: null, occurredAt: "2026-10-06T11:15:00Z" },
  ],
};

// RF-PNL-02: dados fictícios da lista de organizações (GET /platform/organizations), na forma do contrato. Só o nome do Coordenador é dado de pessoa (RN-PNL-01).
type Reason = "NO_ACCESS" | "OVERDUE" | "MERCADO_PAGO" | "STUDENTS_DROP";
const org = (
  n: number,
  name: string,
  coordinatorName: string | null,
  city: string | null,
  o: { units?: number; seatsNow?: number; seatsPeak?: number | null; discount?: { kind: "PERCENT" | "FIXED"; value: number } | null; invoiceCents?: number | null; status?: string | null; courtesyUntil?: string | null; mp?: [string, string | null]; lastAccessAt?: string | null; joinedAt?: string; reasons?: Reason[]; incomplete?: boolean } = {},
) => ({
  id: `00000000-0000-0000-0000-0000000e${String(n).padStart(4, "0")}`,
  name,
  coordinatorName,
  city,
  units: o.units ?? 1,
  seatsNow: o.seatsNow ?? 0,
  seatsPeak: o.seatsPeak === undefined ? (o.status === null ? null : (o.seatsNow ?? 0)) : o.seatsPeak,
  discount: o.discount ?? null,
  invoiceCents: o.invoiceCents === undefined ? 15000 : o.invoiceCents,
  subscriptionStatus: o.status === undefined ? "ACTIVE" : o.status,
  courtesyUntil: o.courtesyUntil ?? null,
  paymentAccount: { state: o.mp?.[0] ?? "CONNECTED", since: o.mp?.[1] ?? null },
  lastAccessAt: o.lastAccessAt === undefined ? "2026-12-15T12:00:00Z" : o.lastAccessAt,
  joinedAt: o.joinedAt ?? "2026-03-10T12:00:00Z",
  risk: { atRisk: (o.reasons ?? []).length > 0, reasons: o.reasons ?? [] },
  incomplete: o.incomplete ?? false,
});
const organizations = [
  org(1, "Team Rocha", "Marcos Rocha", "Rio de Janeiro", { units: 3, seatsNow: 4, seatsPeak: 6, discount: { kind: "PERCENT", value: 20 }, invoiceCents: 28000 }),
  org(2, "Academia Dragão", "Paula Torres", "Niterói", { units: 2, seatsNow: 2, invoiceCents: 22000, status: "OVERDUE", reasons: ["OVERDUE"] }),
  org(3, "Ação Marcial Sul", "Renato Silveira", "Curitiba", { seatsNow: 1, invoiceCents: 15000, status: "COURTESY", courtesyUntil: "2027-01-10" }),
  org(4, "Dojo Aurora", "Helena Brandão", "São Paulo", { seatsNow: 1, mp: ["DISCONNECTED", "2026-12-01T12:00:00Z"], reasons: ["MERCADO_PAGO"] }),
  org(5, "Fight Club Norte", "Caio Mendes", "Manaus", { seatsNow: 2, lastAccessAt: "2026-11-20T12:00:00Z", reasons: ["NO_ACCESS", "STUDENTS_DROP"] }),
  org(6, "Judô Tradição", "Iara Campos", "Porto Alegre", { units: 2, seatsNow: 3, seatsPeak: 3, invoiceCents: 25000, status: "READ_ONLY", reasons: ["OVERDUE"] }),
  org(7, "Nova Academia", null, null, { units: 0, seatsPeak: null, invoiceCents: null, status: null, mp: ["NOT_CONNECTED", null], lastAccessAt: null, joinedAt: "2026-12-14T12:00:00Z", incomplete: true }),
  org(8, "Studio Zen", "Lúcia Prado", "Belo Horizonte", { seatsNow: 1, mp: ["NOT_CONNECTED", null], incomplete: true }),
];
const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const quick: Record<string, (o: (typeof organizations)[number]) => boolean> = {
  OVERDUE: (o) => o.subscriptionStatus === "OVERDUE" || o.subscriptionStatus === "READ_ONLY",
  COURTESY: (o) => o.subscriptionStatus === "COURTESY",
  NO_ACCESS: (o) => o.risk.reasons.includes("NO_ACCESS"),
  INCOMPLETE: (o) => o.incomplete,
  AT_RISK: (o) => o.risk.atRisk,
};
const SORTS = ["name", "joinedAt", "lastAccessAt", "invoiceCents", "seatsNow"];
type SortKey = "name" | "joinedAt" | "lastAccessAt" | "invoiceCents" | "seatsNow";

// Mesma regra do servidor: busca sem caixa nem acento, um filtro rápido, contagens sobre a busca, ordem pelos campos declarados (vazios por último), página.
export function platformOrganizationList(params: URLSearchParams): { status: number; body: Record<string, unknown> } {
  const filter = params.get("filter") ?? "";
  const [field = "name", dir = "asc"] = (params.get("sort") ?? "name,asc").split(",");
  const size = Number(params.get("size") ?? 25);
  const page = Number(params.get("page") ?? 1);
  if ((filter && !quick[filter]) || !SORTS.includes(field) || (dir !== "asc" && dir !== "desc") || ![25, 50, 100].includes(size) || page < 1) {
    return { status: 400, body: { code: "VALIDATION_ERROR", message: "Parâmetro inválido." } };
  }
  const q = fold(params.get("q") ?? "");
  const found = organizations.filter((o) => fold(o.name).includes(q));
  const count = (f: string) => found.filter(quick[f]).length;
  const key = (o: (typeof organizations)[number]) => (field === "name" ? fold(o.name) : o[field as Exclude<SortKey, "name">]);
  const rows = (filter ? found.filter(quick[filter]) : [...found]).sort((a, b) => {
    const x = key(a);
    const y = key(b);
    if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
    return (x < y ? -1 : x > y ? 1 : 0) * (dir === "desc" ? -1 : 1);
  });
  const items = rows.slice((page - 1) * size, page * size).map((o) => ({ ...o, incomplete: undefined }));
  return {
    status: 200,
    body: {
      items,
      page,
      size,
      total: rows.length,
      counts: { all: found.length, overdue: count("OVERDUE"), courtesy: count("COURTESY"), noAccess: count("NO_ACCESS"), incomplete: count("INCOMPLETE"), atRisk: count("AT_RISK") },
    },
  };
}

// RF-PNL-03: a ficha de uma organização (GET /platform/organizations/{id}), na forma do contrato, montada das mesmas oito organizações da lista.
// Só nomes, contagens, valores e datas; o CPF vem mascarado (RN-PNL-01).
const people = ["Marcos Rocha", "Paula Torres", "Renato Silveira", "Helena Brandão", "Caio Mendes", "Iara Campos", "Lúcia Prado"];
export function platformOrganizationDetail(id: string): { status: number; body: Record<string, unknown> } {
  const found = organizations.find((o) => o.id === id);
  if (!found) return { status: 404, body: { code: "NOT_FOUND", message: "Organização não encontrada." } };
  const organization = { ...found, incomplete: undefined };
  const n = organizations.indexOf(found) + 1;
  const names = Array.from({ length: found.units }, (_, i) => `Unidade ${["Centro", "Norte", "Sul"][i] ?? i + 1}`);
  const admins = found.seatsNow > 0 ? [`Administrador de ${found.name.split(" ")[0]}`] : [];
  const sub = found.subscriptionStatus;
  const invoices = sub === null ? [] : [
    { cycleStart: "2026-12-01", cycleEnd: "2027-01-01", dueDate: "2026-12-10", baseCents: 15000, seats: found.seatsNow, discountCents: found.discount ? 2000 : 0, totalCents: found.invoiceCents ?? 15000, status: "OPEN", paidAt: null, paymentMethod: null },
    { cycleStart: "2026-11-01", cycleEnd: "2026-12-01", dueDate: "2026-11-10", baseCents: 15000, seats: found.seatsNow, discountCents: 0, totalCents: 15000, status: "PAID", paidAt: "2026-11-09T13:00:00Z", paymentMethod: "PIX" },
    { cycleStart: "2026-10-01", cycleEnd: "2026-11-01", dueDate: "2026-10-10", baseCents: 15000, seats: 0, discountCents: 0, totalCents: 15000, status: "PAID", paidAt: "2026-10-10T13:00:00Z", paymentMethod: "CREDIT_CARD" },
  ];
  return {
    status: 200,
    body: {
      organization,
      document: n === 1 ? { kind: "CNPJ", masked: "12.345.678/0001-99" } : n === 2 ? { kind: "CPF", masked: "***.***.***-12" } : null,
      units: names.map((name, i) => ({
        name,
        city: found.city,
        active: true,
        paymentAccount: i === 0 ? found.paymentAccount : { state: "CONNECTED", since: null },
        administrators: i < admins.length ? admins : [],
      })),
      people: [
        ...(found.coordinatorName ? [{ name: found.coordinatorName, role: "COORDINATOR", status: "ACTIVE", lastAccessAt: found.lastAccessAt, units: [], seats: 0 }] : []),
        ...admins.map((name) => ({ name, role: "ADMINISTRATOR", status: "ACTIVE", lastAccessAt: found.lastAccessAt, units: names.slice(0, found.seatsNow), seats: found.seatsNow })),
        ...(n === 1 ? [{ name: people[6], role: "ADMINISTRATOR", status: "PENDING", lastAccessAt: null, units: [names[1]], seats: 0 }] : []),
      ],
      subscription: sub === null ? null : { status: sub, cycleStart: "2026-12-01", cycleEnd: "2027-01-01", courtesyUntil: found.courtesyUntil, cancelRequestedAt: n === 5 ? "2026-12-12T12:00:00Z" : null, seatsNow: found.seatsNow, seatsPeak: found.seatsPeak, invoiceCents: found.invoiceCents },
      activeDiscount: found.discount ? { ...found.discount, cyclesUsed: 1, cyclesTotal: n === 1 ? 3 : null, source: n === 1 ? "COUPON" : "PANEL" } : null,
      coupon: n === 1 ? { code: "PROMO20", kind: "PERCENT", value: 20, cyclesTotal: 3 } : null,
      invoices,
      features: n === 1 ? ["reports", "student_portal"] : [],
    },
  };
}
