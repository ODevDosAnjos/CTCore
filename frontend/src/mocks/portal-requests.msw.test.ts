import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";

const openapi = parse(readFileSync(join(process.cwd(), "../docs/openapi.yaml"), "utf8"));
const json = { "Content-Type": "application/json" };
const send = (method: string, path: string, body?: unknown) =>
  fetch(`/api/v1${path}`, { method, headers: json, body: body === undefined ? undefined : JSON.stringify(body) });
const login = async (email: string, linkId?: string) => {
  await send("POST", "/auth/login", { email, password: "segredo123" });
  if (linkId) await send("PUT", "/auth/session/link", { linkId });
};
const ADULT = "00000000-0000-0000-0000-000000000701";
const CENTRO = "00000000-0000-0000-0000-000000000021";
const JUDO = "00000000-0000-0000-0000-000000000104";
const BOXE = "00000000-0000-0000-0000-000000000100";
const JUDO_CLASS = "00000000-0000-0000-0000-000000000602";
const JUDO_PLAN = "00000000-0000-0000-0000-000000000601";
const ADMIN_LINK = "00000000-0000-0000-0000-000000000011";
const STUDENT_LINK = "00000000-0000-0000-0000-000000000012";
const TEACHER_LINK = "00000000-0000-0000-0000-000000000013";
const required = (name: string): string[] => [...openapi.components.schemas[name].required].sort();

// Gestão prepara o aluno: matrícula em Judô, uma segunda turma e um segundo plano de Judô, Boxe ofertado na unidade. Depois a conta do aluno aceita o termo.
async function setup() {
  await login("ana@exemplo.com");
  // RN-MAT-23 (#659): o adulto não cabe na Judô Infantil; a turma dele é uma turma de Judô sem faixa etária.
  const home = await (await send("POST", "/classes", { unitId: CENTRO, capacity: 10, modalityId: JUDO, schedule: [{ weekday: 6, startsAt: "09:00", endsAt: "10:00" }], headTeacherId: "00000000-0000-0000-0000-000000000502" })).json();
  const klass = await (await send("POST", "/classes", { unitId: CENTRO, capacity: 10, modalityId: JUDO, schedule: [{ weekday: 5, startsAt: "20:00", endsAt: "21:00" }], headTeacherId: "00000000-0000-0000-0000-000000000502" })).json();
  const plan = await (await send("POST", "/plans", { unitId: CENTRO, modalityId: JUDO, name: "Judô Livre", valueCents: 20000, weeklyFrequency: null, validOtherUnits: false })).json();
  await send("PUT", `/modalities/${BOXE}/activation`, { active: true });
  await send("PUT", `/units/${CENTRO}/modalities/${BOXE}`, { offered: true });
  const enrollment = await (await send("POST", `/students/${ADULT}/modalities`, { modalities: [{ unitId: CENTRO, modalityId: JUDO, primaryClassId: home.id, planId: JUDO_PLAN, dueDay: 5 }] })).json();
  const row = enrollment.modalities[0].id as string;
  await login("varios@exemplo.com", STUDENT_LINK);
  const pending = await (await send("GET", "/portal/term")).json();
  await send("POST", `/portal/students/${ADULT}/term-acceptance`, { version: pending[0].term.version });
  return { row, home: home.id as string, klass: klass.id as string, plan: plan.id as string };
}

describe("pedidos do portal x OpenAPI (RF-MAT-04, #86)", () => {
  it("o contrato declara as rotas e o selo novo", () => {
    for (const [path, method, codes] of [
      ["/portal/students/{id}/request-options", "get", ["200", "401", "403", "404"]],
      ["/portal/students/{id}/requests", "get", ["200", "401", "403", "404"]],
      ["/portal/students/{id}/requests", "post", ["201", "400", "403", "404", "409"]],
      ["/portal-requests", "get", ["200", "400", "401", "403"]],
      ["/portal-requests/{id}", "get", ["200", "401", "403", "404"]],
      ["/portal-requests/{id}/refuse", "post", ["200", "400", "404", "409"]],
    ] as const) {
      expect(Object.keys(openapi.paths[path][method].responses)).toEqual(expect.arrayContaining([...codes]));
    }
    expect(openapi.paths["/portal-requests/{id}/approve"]).toBeUndefined(); // #903: o pedido é aprovado ao aplicar a troca ou a matrícula
    expect(openapi.components.schemas.NotificationType.enum).toContain("PORTAL_REQUEST");
    expect(openapi.components.schemas.EnrollmentModality.required).toContain("closureRequestedAt");
  });

  it("sem sessão 401; gestão e Professor 403 nas rotas do portal; portal 403 nas da gestão", async () => {
    expect((await send("GET", `/portal/students/${ADULT}/requests`)).status).toBe(401);
    expect((await send("GET", "/portal-requests")).status).toBe(401);
    await login("ana@exemplo.com");
    expect((await send("GET", `/portal/students/${ADULT}/request-options`)).status).toBe(403);
    expect((await send("POST", `/portal/students/${ADULT}/requests`, { kind: "CLOSURE" })).status).toBe(403);
    await login("varios@exemplo.com", TEACHER_LINK);
    expect((await send("GET", "/portal-requests")).status).toBe(403);
    await login("varios@exemplo.com", STUDENT_LINK);
    expect((await send("GET", "/portal-requests")).status).toBe(403);
  });

  it("as opções trazem turma, plano e oferta; os quatro pedidos nascem abertos sem mexer na matrícula", async () => {
    const { row, home, klass, plan } = await setup();
    const options = await (await send("GET", `/portal/students/${ADULT}/request-options`)).json();
    expect(Object.keys(options).sort()).toEqual(required("PortalRequestOptions"));
    expect(options.modalities[0]).toMatchObject({ modalityRowId: row, classes: [{ id: JUDO_CLASS }, { id: klass }], plans: [{ id: plan }], closureRequestedAt: null });
    expect(options.offers).toEqual([expect.objectContaining({ unitId: CENTRO, modalityId: BOXE })]);
    // #500: a turma traz dias, horário e professor; o plano diz se cabe no aluno (contrato)
    const choice = options.modalities[0].classes[1]; // a turma nova (a [0] é a Judô Infantil)
    expect(Object.keys(choice).sort()).toEqual([...required("PortalRequestClassChoice"), "unavailableReason"].sort());
    expect(choice).toMatchObject({ schedule: [{ weekday: 5, startsAt: "20:00", endsAt: "21:00" }], teacher: expect.any(String), available: true, unavailableReason: null });
    // #1181: o adulto não cabe na Judô Infantil (RN-MAT-23)
    expect(options.modalities[0].classes[0]).toMatchObject({ id: JUDO_CLASS, available: false, unavailableReason: "AGE" });
    expect(openapi.components.schemas.PortalRequestClassChoice.properties.teacher).toMatchObject({ type: "string", nullable: true }); // RN-PRO-05 (#1185)
    expect(Object.keys(options.modalities[0].plans[0]).sort()).toEqual([...required("PortalRequestPlanChoice"), "unavailableReason"].sort());
    expect(options.modalities[0].plans[0]).toMatchObject({ available: true, unavailableReason: null });

    for (const body of [
      { kind: "CLASS_CHANGE", modalityRowId: row, targetClassId: klass },
      { kind: "PLAN_CHANGE", modalityRowId: row, targetPlanId: plan, note: "Mais aulas" },
      { kind: "NEW_MODALITY", targetUnitId: CENTRO, targetModalityId: BOXE },
    ]) {
      const created = await send("POST", `/portal/students/${ADULT}/requests`, body);
      expect(created.status).toBe(201);
      const view = await created.json();
      expect(Object.keys(view).sort()).toEqual(expect.arrayContaining(required("PortalRequest")));
      expect(view.status).toBe("OPEN");
    }
    const enrollment = await (await send("GET", `/portal/students/${ADULT}/request-options`)).json();
    expect(enrollment.modalities[0].currentClass.id).toBe(home);
    expect(enrollment.modalities[0].currentPlan.id).toBe(JUDO_PLAN);
    expect(await (await send("GET", `/portal/students/${ADULT}/requests`)).json()).toHaveLength(3);
  });

  it("dados inválidos dão 400; repetir dá 409 REQUEST_ALREADY_OPEN; aluno de outra conta 404", async () => {
    const { row, home, klass } = await setup();
    const bad = (body: unknown) => send("POST", `/portal/students/${ADULT}/requests`, body);
    expect((await bad({ kind: "NOPE" })).status).toBe(400);
    expect((await bad({ kind: "CLOSURE", modalityRowId: row, reason: "NOPE" })).status).toBe(400);
    expect((await bad({ kind: "CLASS_CHANGE", modalityRowId: row, targetClassId: home })).status).toBe(400);
    expect((await bad({ kind: "PLAN_CHANGE", modalityRowId: row, targetPlanId: JUDO_PLAN })).status).toBe(400);
    expect((await bad({ kind: "NEW_MODALITY", targetUnitId: CENTRO, targetModalityId: JUDO })).status).toBe(400);
    expect((await bad({ kind: "CLASS_CHANGE", modalityRowId: row, targetClassId: klass, note: "x".repeat(501) })).status).toBe(400);
    expect(await (await send("GET", `/portal/students/${ADULT}/requests`)).json()).toEqual([]);

    expect((await bad({ kind: "CLASS_CHANGE", modalityRowId: row, targetClassId: klass })).status).toBe(201);
    const again = await bad({ kind: "CLASS_CHANGE", modalityRowId: row, targetClassId: klass });
    expect(again.status).toBe(409);
    expect((await again.json()).code).toBe("REQUEST_ALREADY_OPEN");
    expect((await send("GET", `/portal/students/00000000-0000-0000-0000-000000000702/requests`)).status).toBe(404);
  });

  it("RN-MAT-16a: com as três chaves desligadas na unidade, os três pedidos dão 409 PORTAL_REQUEST_DISABLED, units traz contato e chaves e o encerramento passa", async () => {
    const { row, klass, plan } = await setup();
    await login("ana@exemplo.com");
    const unit = await (await send("GET", `/units/${CENTRO}`)).json();
    const off = { classChange: false, newModality: false, planChange: false };
    const saved = await fetch(`/api/v1/units/${CENTRO}`, { method: "PUT", headers: { ...json, "If-Match": String(unit.version) }, body: JSON.stringify({ ...unit, settings: { ...unit.settings, portalRequests: off } }) });
    expect(saved.status).toBe(200);
    await login("varios@exemplo.com", STUDENT_LINK);
    const options = await (await send("GET", `/portal/students/${ADULT}/request-options`)).json();
    expect(Object.keys(options.units[0]).sort()).toEqual(required("PortalRequestUnit"));
    expect(options.units).toEqual([expect.objectContaining({ unitId: CENTRO, phone: expect.any(String), ...off })]);
    for (const body of [
      { kind: "CLASS_CHANGE", modalityRowId: row, targetClassId: klass },
      { kind: "PLAN_CHANGE", modalityRowId: row, targetPlanId: plan },
      { kind: "NEW_MODALITY", targetUnitId: CENTRO, targetModalityId: BOXE },
    ]) {
      const refused = await send("POST", `/portal/students/${ADULT}/requests`, body);
      expect(refused.status).toBe(409);
      expect((await refused.json()).code).toBe("PORTAL_REQUEST_DISABLED");
    }
    expect(await (await send("GET", `/portal/students/${ADULT}/requests`)).json()).toEqual([]);
    expect(openapi.components.schemas.Error.properties.code.enum).toContain("PORTAL_REQUEST_DISABLED");
    expect((await send("POST", `/portal/students/${ADULT}/requests`, { kind: "CLOSURE", modalityRowId: row, reason: "FINANCIAL" })).status).toBe(201);
  });

  it("encerramento aberto marca a modalidade, trava troca de turma e de plano, e a gestão encerra", async () => {
    const { row, klass, plan } = await setup();
    expect((await send("POST", `/portal/students/${ADULT}/requests`, { kind: "CLOSURE", modalityRowId: row, reason: "FINANCIAL" })).status).toBe(201);
    expect((await send("POST", `/portal/students/${ADULT}/requests`, { kind: "CLASS_CHANGE", modalityRowId: row, targetClassId: klass })).status).toBe(409);
    expect((await send("POST", `/portal/students/${ADULT}/requests`, { kind: "PLAN_CHANGE", modalityRowId: row, targetPlanId: plan })).status).toBe(409);

    await login("ana@exemplo.com");
    const enrollment = await (await send("GET", `/students/${ADULT}/enrollment`)).json();
    expect(enrollment.status).toBe("ACTIVE");
    expect(enrollment.modalities[0].closureRequestedAt).not.toBeNull();
    const [closure] = (await (await send("GET", "/portal-requests")).json()).items;

    expect((await send("POST", `/students/${ADULT}/modalities/${row}/end`, { reason: "FINANCIAL" })).status).toBe(200);
    expect((await (await send("GET", `/portal-requests/${closure.id}`)).json()).status).toBe("CLOSED");
  });

  it("#1181: turma e plano fora da faixa etária são recusados com 400 no campo; encerrar fecha os outros pedidos da modalidade", async () => {
    const { row, klass, plan } = await setup();
    await login("ana@exemplo.com");
    const kids = (await (await send("GET", "/plans/options")).json()).ageRanges.find((r: { name: string }) => r.name === "Infantil");
    const kidsPlan = await (await send("POST", "/plans", { unitId: CENTRO, modalityId: JUDO, ageRangeId: kids.id, valueCents: 12000, weeklyFrequency: null, validOtherUnits: false })).json();
    await login("varios@exemplo.com", STUDENT_LINK);
    const options = await (await send("GET", `/portal/students/${ADULT}/request-options`)).json();
    expect(options.modalities[0].plans.find((p: { id: string }) => p.id === kidsPlan.id)).toMatchObject({ available: false, unavailableReason: "AGE" });
    for (const [body, field] of [
      [{ kind: "CLASS_CHANGE", modalityRowId: row, targetClassId: JUDO_CLASS }, "targetClassId"],
      [{ kind: "PLAN_CHANGE", modalityRowId: row, targetPlanId: kidsPlan.id }, "targetPlanId"],
    ] as const) {
      const refused = await send("POST", `/portal/students/${ADULT}/requests`, body);
      expect(refused.status).toBe(400);
      expect((await refused.json()).fields[0].field).toBe(field);
    }
    expect((await send("POST", `/portal/students/${ADULT}/requests`, { kind: "CLASS_CHANGE", modalityRowId: row, targetClassId: klass })).status).toBe(201);
    expect((await send("POST", `/portal/students/${ADULT}/requests`, { kind: "PLAN_CHANGE", modalityRowId: row, targetPlanId: plan })).status).toBe(201);
    expect((await send("POST", `/portal/students/${ADULT}/requests`, { kind: "NEW_MODALITY", targetUnitId: CENTRO, targetModalityId: BOXE })).status).toBe(201);

    await login("ana@exemplo.com");
    expect((await send("POST", `/students/${ADULT}/modalities/${row}/end`, { reason: "FINANCIAL" })).status).toBe(200);
    const all = (await (await send("GET", "/portal-requests?status=ALL")).json()).items as { kind: string; status: string }[];
    expect(Object.fromEntries(all.map((r) => [r.kind, r.status]))).toEqual({ CLASS_CHANGE: "CLOSED", PLAN_CHANGE: "CLOSED", NEW_MODALITY: "OPEN" });
  });

  it("a gestão lista os abertos com filtros, aprova, recusa e responde 409 ao decidir de novo", async () => {
    const { row, klass, plan } = await setup();
    await send("POST", `/portal/students/${ADULT}/requests`, { kind: "CLASS_CHANGE", modalityRowId: row, targetClassId: klass });
    await send("POST", `/portal/students/${ADULT}/requests`, { kind: "PLAN_CHANGE", modalityRowId: row, targetPlanId: plan });

    await login("varios@exemplo.com", ADMIN_LINK);
    const open = await (await send("GET", "/portal-requests")).json();
    expect(Object.keys(open).sort()).toEqual(["counts", "items", "page", "size", "total"]);
    expect(open.items.map((r: { kind: string }) => r.kind)).toEqual(["CLASS_CHANGE", "PLAN_CHANGE"]);
    // Contagens dos abertos, sem o filtro de tipo; prazo, turma e plano atuais em cada pedido.
    expect(open.counts).toEqual({ total: 2, CLASS_CHANGE: 1, NEW_MODALITY: 0, PLAN_CHANGE: 1, CLOSURE: 0 });
    expect(Object.keys(open.counts).sort()).toEqual(Object.keys(openapi.components.schemas.PortalRequestCounts.properties).sort());
    expect((await (await send("GET", "/portal-requests?kind=PLAN_CHANGE")).json()).counts.total).toBe(2);
    expect((await (await send("GET", `/portal-requests?unitId=00000000-0000-0000-0000-000000000022`)).json()).counts.total).toBe(0);
    const [{ createdAt, expiresAt, currentClass, currentPlan }] = open.items;
    expect(Date.parse(expiresAt) - Date.parse(createdAt.slice(0, 10))).toBeGreaterThanOrEqual(29 * 86_400_000);
    expect(expiresAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect([currentClass, currentPlan].every((v) => typeof v === "string")).toBe(true);
    expect((await (await send("GET", "/portal-requests?kind=PLAN_CHANGE")).json()).items).toHaveLength(1);
    expect((await (await send("GET", `/portal-requests?unitId=00000000-0000-0000-0000-000000000022`)).json()).items).toEqual([]);
    expect((await send("GET", "/portal-requests?status=NOPE")).status).toBe(400);

    const [first, second] = open.items;
    // RN-MAT-16 (#903): aprovar é aplicar a troca com o portalRequestId; pedido de outro tipo, 422; repetir, 409 sem mudar nada.
    const change = (id: string) => send("PUT", `/students/${ADULT}/modalities/${row}/class`, { primaryClassId: klass, otherClassIds: [], portalRequestId: id });
    expect((await change(second.id)).status).toBe(422);
    expect((await (await send("GET", `/portal-requests/${first.id}`)).json()).status).toBe("OPEN");
    expect((await change(first.id)).status).toBe(200);
    expect(await (await send("GET", `/portal-requests/${first.id}`)).json()).toMatchObject({ status: "APPROVED" });
    const repeated = await change(first.id);
    expect(repeated.status).toBe(409);
    expect((await repeated.json()).code).toBe("REQUEST_NOT_OPEN");

    expect((await send("POST", `/portal-requests/${second.id}/refuse`, {})).status).toBe(400);
    expect((await send("POST", `/portal-requests/${second.id}/refuse`, { reason: "OTHER", reasonText: "ok" })).status).toBe(400);
    expect((await (await send("GET", `/portal-requests/${second.id}`)).json()).status).toBe("OPEN");
    expect(await (await send("POST", `/portal-requests/${second.id}/refuse`, { reason: "NO_VACANCY" })).json()).toMatchObject({ status: "REFUSED", responseCode: "NO_VACANCY" });
    expect((await (await send("GET", "/portal-requests")).json()).items).toEqual([]);
    expect((await (await send("GET", "/portal-requests?status=ALL")).json()).items).toHaveLength(2);
    expect((await send("GET", "/portal-requests/00000000-0000-0000-0000-0000000009ff")).status).toBe(404);
  });
});
