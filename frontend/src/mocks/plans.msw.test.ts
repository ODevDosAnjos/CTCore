import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";

const openapi = parse(readFileSync(join(process.cwd(), "../docs/openapi.yaml"), "utf8"));
const json = { "Content-Type": "application/json" };
const login = async (email: string, linkId?: string) => {
  await fetch("/api/v1/auth/login", { method: "POST", headers: json, body: JSON.stringify({ email, password: "segredo123" }) });
  if (linkId) await fetch("/api/v1/auth/session/link", { method: "PUT", headers: json, body: JSON.stringify({ linkId }) });
};
const summary = (query = "") => fetch(`/api/v1/plans/summary${query}`);

describe("resumo de planos x OpenAPI (RF-PLA-01, CA10)", () => {
  it("sem sessão 401; contrato declara a rota", async () => {
    expect((await summary()).status).toBe(401);
    expect(Object.keys(openapi.paths["/plans/summary"].get.responses)).toEqual(expect.arrayContaining(["200", "401", "403"]));
  });

  it("Coordenador: formato do contrato, todas as unidades ou a filtrada", async () => {
    await login("ana@exemplo.com");
    const data = await (await summary()).json();
    const schema = openapi.components.schemas.PlanSummary;
    expect(Object.keys(data).sort()).toEqual([...schema.required].sort());
    expect(Object.keys(data.plans).sort()).toEqual([...schema.properties.plans.required].sort());
    expect(Object.keys(data.benefits).sort()).toEqual([...schema.properties.benefits.required].sort());
    expect(data.plans).toEqual({ active: 3, inactive: 1, studentsUsing: 0, minValueCents: 15000, maxValueCents: 30000 });
    expect(data.benefits).toEqual({ active: 3 });
    const other = await (await summary("?unitId=00000000-0000-0000-0000-000000000022")).json();
    expect(other.plans).toMatchObject({ active: 1, inactive: 0, minValueCents: 30000, maxValueCents: 30000 });
    const none = await (await summary("?unitId=00000000-0000-0000-0000-0000000000ff")).json();
    expect(none.plans).toMatchObject({ active: 0, minValueCents: null, maxValueCents: null });
  });

  it("Administrador só vê a unidade dele (fora do alcance, zerado); Professor e portal recebem 403", async () => {
    await login("varios@exemplo.com", "00000000-0000-0000-0000-000000000011");
    expect((await (await summary()).json()).plans).toMatchObject({ active: 2, inactive: 1 });
    expect((await (await summary("?unitId=00000000-0000-0000-0000-000000000022")).json()).plans).toMatchObject({ active: 0, minValueCents: null });
    await login("varios@exemplo.com", "00000000-0000-0000-0000-000000000013");
    expect((await summary()).status).toBe(403);
    await login("varios@exemplo.com", "00000000-0000-0000-0000-000000000012");
    expect((await summary()).status).toBe(403);
  });
});

describe("tabela de planos x OpenAPI (RF-PLA-02, CA8)", () => {
  const list = (query = "") => fetch(`/api/v1/plans${query}`);

  it("sem sessão 401; contrato declara a rota", async () => {
    expect((await list()).status).toBe(401);
    expect(Object.keys(openapi.paths["/plans"].get.responses)).toEqual(expect.arrayContaining(["200", "400", "401", "403"]));
  });

  it("Coordenador: formato do contrato, do mais recente ao mais antigo, filtros e 400", async () => {
    await login("ana@exemplo.com");
    const data = await (await list()).json();
    expect(data).toMatchObject({ page: 1, size: 25, total: 4 });
    for (const row of data.items) expect(Object.keys(row).sort()).toEqual([...openapi.components.schemas.PlanRow.required].sort());
    expect(data.items.map((r: { name: string }) => r.name)).toEqual(["Judô Antigo", "Boxe 3x", "Jiu-Jitsu Livre", "Judô Mensal"]);
    expect(data.items[2].weeklyFrequency).toBeNull();
    const judo = await (await list(`?q=JUDO&status=ACTIVE`)).json();
    expect(judo.items.map((r: { name: string }) => r.name)).toEqual(["Judô Mensal"]);
    expect((await list("?status=XYZ")).status).toBe(400);
    expect((await list("?size=10")).status).toBe(400);
  });

  it("RN-MOD-03 (#1198): o plano de modalidade desativada sai da lista e do resumo e volta ao reativar", async () => {
    await login("ana@exemplo.com");
    const names = async () => (await (await list()).json()).items.map((r: { name: string }) => r.name);
    const before = await names();
    const jiu = (await (await list("?q=jiu")).json()).items[0].modality.id;
    const turn = (active: boolean) => fetch(`/api/v1/modalities/${jiu}/activation`, { method: "PUT", headers: json, body: JSON.stringify({ active }) });
    expect((await turn(false)).status).toBe(200);
    expect(await names()).toEqual(before.filter((n: string) => n !== "Jiu-Jitsu Livre"));
    expect((await (await summary()).json()).plans.active).toBe(2);
    expect((await turn(true)).status).toBe(200);
    expect(await names()).toEqual(before);
  });

  it("Administrador só vê a unidade dele; Professor 403", async () => {
    await login("varios@exemplo.com", "00000000-0000-0000-0000-000000000011");
    expect((await (await list()).json()).total).toBe(3);
    expect((await (await list("?unitId=00000000-0000-0000-0000-000000000022")).json()).items).toEqual([]);
    await login("varios@exemplo.com", "00000000-0000-0000-0000-000000000013");
    expect((await list()).status).toBe(403);
  });
});

describe("janela de plano x OpenAPI (RF-PLA-03, CA17)", () => {
  const UNIT = "00000000-0000-0000-0000-000000000021";
  const JIU = "00000000-0000-0000-0000-000000000103";
  const send = (path: string, method: string, body?: unknown) =>
    fetch(`/api/v1/plans${path}`, { method, headers: json, body: body === undefined ? undefined : JSON.stringify(body) });
  // RN-PLA-07: sem nome; o servidor gera.
  const input = (over: Record<string, unknown> = {}) => ({ unitId: UNIT, modalityId: JIU, valueCents: 15000, weeklyFrequency: 2, validOtherUnits: true, ...over });

  it("contrato declara as rotas novas e os esquemas", () => {
    for (const [path, method] of [["/plans", "post"], ["/plans/options", "get"], ["/plans/{id}", "put"], ["/plans/{id}/value-impact", "get"], ["/plans/{id}/deactivate", "post"], ["/plans/{id}/activate", "post"]] as const) {
      expect(openapi.paths[path][method], `${method} ${path}`).toBeDefined();
    }
    expect(openapi.components.schemas.PlanInput.properties.valueCents.maximum).toBe(99999999);
    expect(Object.keys(openapi.components.schemas.PlanOptions.properties)).toEqual(["crossUnitTraining", "ageRanges", "units"]);
    expect(openapi.components.schemas.PlanInput.properties.name).toBeUndefined();
    expect(openapi.components.schemas.PlanInput.properties.weeklyFrequency.enum).toEqual([1, 2, 3, 4, 5, 6]);
    expect(openapi.components.schemas.PlanOptions.properties.units.items.properties.modalities.items.allOf[1].required).toEqual(["classDays"]);
    expect(openapi.components.schemas.PlanRow.required).toContain("ageRange");
    expect(openapi.paths["/plans"].get.parameters.map((p: { name?: string }) => p.name)).toContain("validOtherUnits");
    expect(Object.keys(openapi.components.schemas.PlanValueImpact.properties)).toEqual(["studentsAffected", "effectiveFrom", "unpaidCharges"]);
    expect(openapi.components.schemas.PlanInput.properties.paidFutureDifference).toBeUndefined();
  });

  it("sem sessão 401; Professor 403; Administrador não cria em unidade alheia", async () => {
    expect((await send("", "POST", input())).status).toBe(401);
    await login("varios@exemplo.com", "00000000-0000-0000-0000-000000000013");
    expect((await send("", "POST", input())).status).toBe(403);
    expect((await fetch("/api/v1/plans/options")).status).toBe(403);
    await login("varios@exemplo.com", "00000000-0000-0000-0000-000000000011");
    expect((await send("", "POST", input({ unitId: "00000000-0000-0000-0000-000000000022" }))).status).toBe(403);
    expect((await send("/00000000-0000-0000-0000-000000000603", "PUT", input({ name: "X1" }))).status).toBe(404);
  });

  it("opções, criar, editar, impacto, desativar e ativar no formato do servidor", async () => {
    await login("ana@exemplo.com");
    const options = await (await fetch("/api/v1/plans/options")).json();
    expect(Object.keys(options).sort()).toEqual([...openapi.components.schemas.PlanOptions.required].sort());
    expect(options.crossUnitTraining).toBe("plan");
    expect(options.units.map((u: { id: string }) => u.id)).toEqual([UNIT]);
    expect(options.ageRanges.map((a: { name: string }) => a.name)).toEqual(["Infantil", "Juvenil", "Adulto"]);
    const infantil = options.ageRanges[0].id;
    // RN-PLA-02: o Jiu-Jitsu do Centro tem turma ativa em segunda e quarta (2 dias); Judô, em terça e quinta; sem turma, 0.
    const days = Object.fromEntries(options.units[0].modalities.map((m: { id: string; classDays: number }) => [m.id, m.classDays]));
    expect(days[JIU]).toBe(2);
    expect(Object.values(days).filter((n) => n === 0).length).toBeGreaterThan(0);

    const created = await send("", "POST", input({ name: "Qualquer coisa" }));
    expect(created.status).toBe(201);
    const row = await created.json();
    expect(Object.keys(row).sort()).toEqual([...openapi.components.schemas.PlanRow.required].sort());
    expect(row).toMatchObject({ name: "Jiu-Jitsu · 2x por semana", ageRange: null, valueCents: 15000, status: "ACTIVE", studentsUsing: 0, validOtherUnits: true });
    const taken = await send("", "POST", input());
    expect(taken.status).toBe(409);
    expect((await taken.json()).fields ?? []).toEqual([]);
    const kids = await send("", "POST", input({ ageRangeId: infantil, weeklyFrequency: 1, validOtherUnits: false }));
    expect(kids.status).toBe(201);
    expect(await kids.json()).toMatchObject({ name: "Jiu-Jitsu · 1x por semana · Infantil", ageRange: { id: infantil, name: "Infantil" } });

    for (const bad of [{ valueCents: 0 }, { valueCents: 100000000 }, { valueCents: 1.5 }, { weeklyFrequency: 7 }, { weeklyFrequency: 0 }, { weeklyFrequency: 3 }, { ageRangeId: crypto.randomUUID() }, { modalityId: "x" }]) {
      expect((await send("", "POST", input({ weeklyFrequency: 3, ...bad }))).status, JSON.stringify(bad)).toBe(400);
    }

    const yes = await (await fetch("/api/v1/plans?validOtherUnits=true")).json();
    expect(yes.items.map((r: { id: string }) => r.id)).toContain(row.id);
    expect(yes.items.every((r: { validOtherUnits: boolean }) => r.validOtherUnits)).toBe(true);
    expect((await fetch("/api/v1/plans?validOtherUnits=talvez")).status).toBe(400);

    const edited = await send(`/${row.id}`, "PUT", input({ valueCents: 18000, weeklyFrequency: 2, unpaidCharges: "ADJUST" }));
    expect(edited.status).toBe(200);
    expect(await edited.json()).toMatchObject({ name: "Jiu-Jitsu · 2x por semana", valueCents: 18000, weeklyFrequency: 2 });
    expect((await send(`/${row.id}`, "PUT", input({ weeklyFrequency: 3 }))).status).toBe(400);
    expect((await send(`/${row.id}`, "PUT", input({ weeklyFrequency: 1, ageRangeId: infantil }))).status).toBe(409);
    expect((await send(`/${row.id}`, "PUT", input({ unitId: "00000000-0000-0000-0000-000000000022" }))).status).toBe(400);
    expect((await send(`/${row.id}`, "PUT", input({ unpaidCharges: "X" }))).status).toBe(400);

    const impact = await fetch(`/api/v1/plans/${row.id}/value-impact?valueCents=18000`);
    expect(await impact.json()).toEqual({ studentsAffected: 0, effectiveFrom: "NEXT_CHARGE", unpaidCharges: 0 });
    expect((await fetch(`/api/v1/plans/${row.id}/value-impact`)).status).toBe(400);

    expect((await (await send(`/${row.id}/deactivate`, "POST")).json()).status).toBe("INACTIVE");
    expect((await send(`/${row.id}`, "PUT", input())).status).toBe(409);
    expect((await (await send(`/${row.id}/activate`, "POST")).json()).status).toBe("ACTIVE");
    expect((await send(`/${crypto.randomUUID()}/activate`, "POST")).status).toBe(404);
    expect(openapi.paths["/plans/{id}"].delete).toBeUndefined(); // plano nunca é excluído (RN-PLA-06)
  });
});

describe("consulta do plano x OpenAPI (RN-PLA-06, #480)", () => {
  const one = (id: string) => fetch(`/api/v1/plans/${id}`);

  it("sem sessão 401; contrato declara o GET; Professor 403; id desconhecido 404", async () => {
    expect((await one("00000000-0000-0000-0000-000000000601")).status).toBe(401);
    expect(Object.keys(openapi.paths["/plans/{id}"].get.responses)).toEqual(expect.arrayContaining(["200", "401", "403", "404"]));
    await login("varios@exemplo.com", "00000000-0000-0000-0000-000000000013");
    expect((await one("00000000-0000-0000-0000-000000000601")).status).toBe(403);
    await login("ana@exemplo.com");
    expect((await one(crypto.randomUUID())).status).toBe(404);
  });

  it("formato do contrato: PlanRow mais lastChange, deactivation e valueHistory; desativar e editar alimentam a consulta", async () => {
    await login("ana@exemplo.com");
    const plan = await (await one("00000000-0000-0000-0000-000000000601")).json();
    const required = [...openapi.components.schemas.PlanRow.required, ...openapi.components.schemas.PlanDetail.allOf[1].required];
    expect(Object.keys(plan).sort()).toEqual([...required].sort());
    expect(plan).toMatchObject({ lastChange: null, deactivation: null });
    expect(plan.valueHistory).toHaveLength(1);
    await fetch("/api/v1/plans/00000000-0000-0000-0000-000000000601", {
      method: "PUT",
      headers: json,
      body: JSON.stringify({ name: "Judô Mensal", valueCents: 17000, weeklyFrequency: 2, validOtherUnits: false }),
    });
    await fetch("/api/v1/plans/00000000-0000-0000-0000-000000000601/deactivate", { method: "POST" });
    const after = await (await one("00000000-0000-0000-0000-000000000601")).json();
    expect(after.valueHistory.map((h: { valueCents: number }) => h.valueCents)).toEqual([17000, 15000]);
    expect(after.deactivation.by).toEqual(after.lastChange.by);
    expect(after.status).toBe("INACTIVE");
  });
});
