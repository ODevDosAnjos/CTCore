export {};
const json = { "Content-Type": "application/json" };
const loginAs = async (email: string) => {
  await fetch("/api/v1/auth/login", { method: "POST", headers: json, body: JSON.stringify({ email, password: "segredo123" }) });
};
const get = (path: string) => fetch(`/api/v1${path}`);
const items = async (path: string) => ((await (await get(path)).json()) as { items: { id: string; name?: string; title?: string }[] }).items;
const UNIT_A = "00000000-0000-0000-0000-000000000021";
const UNIT_B = "00000000-0000-0000-0000-000000000022";
const many = Array.from({ length: 51 }, (_, i) => `00000000-0000-0000-0000-${String(i).padStart(12, "0")}`).join(",");

// RNF-51 (R3, D3): as listas aceitam vários valores por filtro (OU), recusam mais de 50 e mostram o mais recente primeiro.
describe("listas com filtros múltiplos x OpenAPI (RNF-51)", () => {
  beforeEach(async () => {
    await loginAs("ana@exemplo.com");
  });

  it.each(["/teachers?modalityId=", "/teachers?unitId=", "/classes?unitId=", "/classes?teacherId=", "/classes?modalityId=", "/plans?unitId=", "/plans?modalityId=", "/benefits?unitId=", "/benefits?modalityId=", "/announcements?unitId=", "/announcements?classId=", "/charges/overdue?unitId=", "/payment-proofs?unitId=", "/portal-requests?unitId="])(
    "%s com mais de 50 valores dá 400",
    async (prefix) => {
      expect((await get(`${prefix}${many}`)).status).toBe(400);
    },
  );

  it("a ordem padrão é a criação, mais recente primeiro; name ordena pelo nome", async () => {
    const teachers = await items("/teachers");
    expect((await items("/teachers?sort=createdAt,asc")).map((t) => t.id)).toEqual([...teachers].reverse().map((t) => t.id));
    const byName = (await items("/teachers?sort=name")).map((t) => t.name!);
    expect(byName).toEqual([...byName].sort((a, b) => a.localeCompare(b)));
    const classes = await items("/classes");
    expect((await items("/classes?sort=createdAt,asc")).map((c) => c.id)).toEqual([...classes].reverse().map((c) => c.id));
  });

  it("unidade em lista: a união das unidades, sem repetir", async () => {
    const both = await items(`/teachers?unitId=${UNIT_A},${UNIT_B}`);
    expect(new Set(both.map((t) => t.id)).size).toBe(both.length);
    expect(both.length).toBeGreaterThanOrEqual((await items(`/teachers?unitId=${UNIT_A}`)).length);
    expect(both.length).toBeGreaterThanOrEqual((await items(`/teachers?unitId=${UNIT_B}`)).length);
    const classes = await items(`/classes?unitId=${UNIT_A},${UNIT_B}`);
    expect(classes.length).toBe((await items("/classes")).length);
    expect((await items(`/plans?unitId=${UNIT_A},${UNIT_B}`)).length).toBe((await items("/plans")).length);
  });

  it("dias da semana em lista nas turmas; dia fora de 1 a 7 dá 400", async () => {
    const two = await items("/classes?weekday=2,5");
    const one = await items("/classes?weekday=2");
    expect(two.length).toBeGreaterThanOrEqual(one.length);
    expect((await get("/classes?weekday=1,9")).status).toBe(400);
  });

  it("comunicados: tipos em lista, período e ordem pela criação", async () => {
    const all = await items("/announcements?size=100");
    expect((await items("/announcements?size=100&sort=createdAt,asc")).map((a) => a.id)).toEqual([...all].reverse().map((a) => a.id));
    expect((await get("/announcements?type=GENERAL,NOPE")).status).toBe(400);
    expect((await get("/announcements?from=2026-10-10&to=2026-10-01")).status).toBe(400);
    expect((await get("/announcements?from=2025-01-01&to=2026-12-31")).status).toBe(400);
  });

  it("pedidos do portal: tipos em lista e período pela criação; fila aberta do mais antigo", async () => {
    const open = await items("/portal-requests");
    const two = await items("/portal-requests?kind=CLOSURE,PLAN_CHANGE,CLASS_CHANGE,NEW_MODALITY");
    expect(two.map((r) => r.id)).toEqual(open.map((r) => r.id));
    expect((await get("/portal-requests?kind=CLOSURE,NOPE")).status).toBe(400);
    expect((await get("/portal-requests?from=2026-10-10&to=2026-10-01")).status).toBe(400);
  });

  it("benefícios: período pelo início; fim antes do início dá 400", async () => {
    expect((await get("/benefits?from=2026-10-10&to=2026-10-01")).status).toBe(400);
    expect((await items("/benefits?from=2000-01-01&to=2000-01-02")).length).toBe(0);
  });

  it("agenda e equipe aceitam valores em lista", async () => {
    expect((await get("/agenda?from=2026-11-30&to=2026-12-01&teacherId=00000000-0000-0000-0000-000000000501,00000000-0000-0000-0000-000000000502")).status).toBe(200);
    expect((await get(`/agenda?from=2026-11-30&to=2026-12-01&modalityId=${many}`)).status).toBe(400);
    expect((await get("/users?status=ACTIVE,ENDED")).status).toBe(200);
    expect((await get("/users?status=ACTIVE,NOPE")).status).toBe(400);
  });
});
