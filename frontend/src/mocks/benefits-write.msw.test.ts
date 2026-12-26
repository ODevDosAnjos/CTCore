import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";

const openapi = parse(readFileSync(join(process.cwd(), "../docs/openapi.yaml"), "utf8"));
const json = { "Content-Type": "application/json" };
const login = async (email: string, linkId?: string) => {
  await fetch("/api/v1/auth/login", { method: "POST", headers: json, body: JSON.stringify({ email, password: "segredo123" }) });
  if (linkId) await fetch("/api/v1/auth/session/link", { method: "PUT", headers: json, body: JSON.stringify({ linkId }) });
};
const send = (method: string, path: string, body?: unknown) => fetch(`/api/v1${path}`, { method, headers: json, body: body === undefined ? undefined : JSON.stringify(body) });
const ADULT = "00000000-0000-0000-0000-000000000701";
const CENTRO = "00000000-0000-0000-0000-000000000021";
const JUDO = "00000000-0000-0000-0000-000000000104";
const JUDO_PLAN = "00000000-0000-0000-0000-000000000601"; // R$ 150,00

// Matricula o aluno adulto no Judô (plano de R$ 150, vencimento dia 5) e devolve o id da modalidade. RN-MAT-23 (#659): o adulto não cabe na
// Judô Infantil; a turma dele é uma turma de Judô sem faixa etária.
const enroll = async () => {
  const klass = await (await send("POST", "/classes", { unitId: CENTRO, capacity: 10, modalityId: JUDO, schedule: [{ weekday: 6, startsAt: "09:00", endsAt: "10:00" }], headTeacherId: "00000000-0000-0000-0000-000000000502" })).json();
  const r = await (await send("POST", `/students/${ADULT}/modalities`, { modalities: [{ unitId: CENTRO, modalityId: JUDO, primaryClassId: klass.id, planId: JUDO_PLAN, dueDay: 5 }] })).json();
  return r.modalities[0].id as string;
};
const body = (row: string, over: Record<string, unknown> = {}) => ({ studentId: ADULT, modalityRowId: row, type: "PERCENT", value: 30, reason: "FAMILY", ...over });

describe("conceder benefício x OpenAPI (RF-BEN-02, CA15)", () => {
  it("o contrato declara as rotas, os esquemas e o selo Bolsista", () => {
    expect(Object.keys(openapi.paths["/benefits"].post.responses)).toEqual(expect.arrayContaining(["201", "400", "401", "403", "404", "409"]));
    expect(Object.keys(openapi.paths["/benefits/preview"].post.responses)).toEqual(expect.arrayContaining(["200", "400", "401", "403", "404"]));
    expect(openapi.components.schemas.BenefitPreview.required).toEqual(["plan", "current", "newMonthlyValueCents", "effectiveFrom"]);
    expect(Object.keys(openapi.paths["/benefits/{id}"].put.responses)).toEqual(expect.arrayContaining(["200", "400", "401", "403", "404", "409"]));
    expect(openapi.components.schemas.StudentSeal.enum).toContain("SCHOLARSHIP");
  });

  it("sem sessão 401; Professor 403", async () => {
    expect((await send("POST", "/benefits/preview", body("x"))).status).toBe(401);
    await login("varios@exemplo.com", "00000000-0000-0000-0000-000000000013");
    expect((await send("POST", "/benefits", body("x"))).status).toBe(403);
    expect((await send("POST", "/benefits/preview", body("x"))).status).toBe(403);
  });

  it("preview: 30%, R$ 50, R$ 200 e 100% sobre R$ 150; não grava", async () => {
    await login("ana@exemplo.com");
    const row = await enroll();
    const cases: [string, number, number][] = [["PERCENT", 30, 10500], ["AMOUNT", 5000, 10000], ["AMOUNT", 15000, 0], ["PERCENT", 100, 0]];
    for (const [type, value, monthly] of cases) {
      const p = await (await send("POST", "/benefits/preview", body(row, { type, value }))).json();
      expect(Object.keys(p).sort()).toEqual([...openapi.components.schemas.BenefitPreview.required].sort());
      expect(p).toMatchObject({ newMonthlyValueCents: monthly, current: null, plan: { valueCents: 15000 } });
      expect(p.effectiveFrom).toMatch(/^\d{4}-\d{2}$/);
    }
    expect((await (await send("GET", "/benefits")).json()).total).toBe(5);
  });

  it("desconto em reais acima do valor do plano é recusado (400 em value); o valor do plano inteiro vale (issue 647)", async () => {
    await login("ana@exemplo.com");
    const row = await enroll();
    for (const path of ["/benefits/preview", "/benefits"]) {
      const bad = await send("POST", path, body(row, { type: "AMOUNT", value: 15001 }));
      expect(bad.status).toBe(400);
      expect((await bad.json()).fields[0].field).toBe("value");
    }
    expect((await send("POST", "/benefits", body(row, { type: "AMOUNT", value: 15000 }))).status).toBe(201);
  });

  it("concede (201 no formato da lista) e dá o selo Bolsista; o segundo na modalidade dá 409 (RN-BEN-01)", async () => {
    await login("ana@exemplo.com");
    const row = await enroll();
    const created = await send("POST", "/benefits", { ...body(row), grantedBy: "Invasor" });
    expect(created.status).toBe(201);
    const first = await created.json();
    expect(Object.keys(first).sort()).toEqual([...openapi.components.schemas.BenefitRow.required].sort());
    expect(first).toMatchObject({ status: "ACTIVE", type: "PERCENT", value: 30, monthlyValueCents: 10500, grantedBy: "Ana" });
    const list = await (await send("GET", "/benefits")).json();
    expect(list.total).toBe(6);
    expect((await (await send("GET", "/students?seal=SCHOLARSHIP")).json()).items.map((s: { name: string }) => s.name)).toEqual(["Aluno Adulto Fictício"]);

    expect(first.modalityRowId).toBe(row);
    for (const over of [{ type: "AMOUNT", value: 5000 }, { type: "AMOUNT", value: 5000, replaceExisting: true }]) {
      expect((await send("POST", "/benefits", body(row, over))).status).toBe(409);
    }
    const preview = await (await send("POST", "/benefits/preview", body(row, { type: "AMOUNT", value: 5000 }))).json();
    expect(preview).toMatchObject({ current: { id: first.id, value: 30 } });
    const after = await (await send("GET", "/benefits?status=ACTIVE")).json();
    expect(after.items.filter((b: { student: { id: string } }) => b.student.id === ADULT)).toMatchObject([{ id: first.id, value: 30 }]);
  });

  it("RF-BEN-03: edita tipo, valor, validade e motivo (200, mesmo id); 400 acima do plano; encerrado 409; Professor 403; inexistente 404", async () => {
    await login("ana@exemplo.com");
    const row = await enroll();
    const first = await (await send("POST", "/benefits", body(row))).json();
    const edit = { type: "AMOUNT", value: 5000, validUntil: "2999-12-31", reason: "PROMOTION" };
    const bad = await send("PUT", `/benefits/${first.id}`, { ...edit, value: 15001 });
    expect(bad.status).toBe(400);
    expect((await bad.json()).fields[0].field).toBe("value");
    const ok = await send("PUT", `/benefits/${first.id}`, edit);
    expect(ok.status).toBe(200);
    const edited = await ok.json();
    expect(Object.keys(edited).sort()).toEqual([...openapi.components.schemas.BenefitRow.required].sort());
    expect(edited).toMatchObject({ id: first.id, modalityRowId: row, type: "AMOUNT", value: 5000, validUntil: "2999-12-31", reason: "PROMOTION", monthlyValueCents: 10000, status: "ACTIVE" });
    expect((await send("PUT", "/benefits/00000000-0000-0000-0000-00000000ffff", edit)).status).toBe(404);
    await send("POST", `/benefits/${first.id}/end`, { reason: "CONDITION_CHANGED" });
    expect((await send("PUT", `/benefits/${first.id}`, edit)).status).toBe(409);
    await login("varios@exemplo.com", "00000000-0000-0000-0000-000000000013");
    expect((await send("PUT", `/benefits/${first.id}`, edit)).status).toBe(403);
  });

  it("recusas: 400 com o campo, 404 de aluno e modalidade desconhecidos", async () => {
    await login("ana@exemplo.com");
    const row = await enroll();
    const field = async (over: Record<string, unknown>) => {
      const r = await send("POST", "/benefits", body(row, over));
      expect(r.status).toBe(400);
      return (await r.json()).fields[0].field as string;
    };
    expect(await field({ type: "X" })).toBe("type");
    expect(await field({ value: 0 })).toBe("value");
    expect(await field({ value: 101 })).toBe("value");
    expect(await field({ value: 10.5 })).toBe("value");
    expect(await field({ type: "AMOUNT", value: 100_000_000 })).toBe("value");
    expect(await field({ reason: " " })).toBe("reason");
    expect(await field({ reason: "OTHER", reasonText: "ab" })).toBe("reasonText");
    expect(await field({ validUntil: "2000-01-01" })).toBe("validUntil");
    expect((await send("POST", "/benefits", body(row, { studentId: "00000000-0000-0000-0000-00000000ffff" }))).status).toBe(404);
    expect((await send("POST", "/benefits", body("00000000-0000-0000-0000-00000000ffff"))).status).toBe(404);
    expect((await send("POST", "/benefits", body(row, { validUntil: "2999-12-31" }))).status).toBe(201);
  });
});
