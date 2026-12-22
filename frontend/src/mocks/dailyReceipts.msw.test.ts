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
const ADULT = "00000000-0000-0000-0000-000000000701"; // RN-MAT-23 (#659): o adulto cabe na turma Jiu-Jitsu Adulto
const CENTRO = "00000000-0000-0000-0000-000000000021";
const day = (path: string) => send("GET", `/billing/daily-receipts${path}`);
const bjj = { unitId: CENTRO, modalityId: "00000000-0000-0000-0000-000000000103", primaryClassId: "00000000-0000-0000-0000-000000000601", planId: "00000000-0000-0000-0000-000000000602", dueDay: 5 };

describe("recebimentos do dia x OpenAPI (RF-COB-08, #77)", () => {
  it("o contrato declara a rota e os campos", () => {
    const op = openapi.paths["/billing/daily-receipts"].get;
    expect(Object.keys(op.responses)).toEqual(expect.arrayContaining(["200", "400", "401", "403"]));
    expect(op.parameters.map((p: { name: string }) => p.name)).toEqual(["unitId", "from", "to"]);
  });

  it("200: o pagamento do balcão entra no total, por meio e por lançador, com os campos do contrato", async () => {
    await login("ana@exemplo.com");
    const done = await send("POST", `/students/${ADULT}/enrollment/conclude`, { modalities: [bjj], units: [{ unitId: CENTRO }] });
    const [charge] = (await done.json()).charges;
    expect((await send("POST", `/charges/${charge.id}/payments`, { method: "PIX_KEY" })).status).toBe(201);

    const body = await (await day(`?unitId=${CENTRO}`)).json();
    expect(Object.keys(body).sort()).toEqual([...openapi.components.schemas.DailyReceipts.required].sort());
    expect(body).toMatchObject({ totalCents: 20000, count: 1, byMethod: [{ method: "PIX_KEY", count: 1, totalCents: 20000 }] });
    expect(body.byRegistrar).toHaveLength(1);
    expect(body.byRegistrar[0]).toMatchObject({ count: 1, totalCents: 20000 });
    expect(body.byRegistrar[0].registeredBy.id).toBeTruthy();
    const [p] = body.payments;
    expect(Object.keys(p).sort()).toEqual([...openapi.components.schemas.DailyReceipts.properties.payments.items.required].sort());
    expect(p).toMatchObject({ method: "PIX_KEY", amountCents: 20000, receiptNumber: 1 });
    expect(p.reference).toMatch(/ · \d{2}\/\d{4}$/);

    const past = await (await day(`?unitId=${CENTRO}&from=2025-01-01`)).json();
    expect(past).toMatchObject({ from: "2025-01-01", to: "2025-01-01", since: "2025-01-01", totalCents: 0, count: 0, byMethod: [], byRegistrar: [], payments: [] });
  });

  it("400: sem unitId, data malformada, futura, to antes de from ou intervalo longo; 401 sem sessão; 403 para Professor", async () => {
    expect((await day(`?unitId=${CENTRO}`)).status).toBe(401);
    await login("ana@exemplo.com");
    expect((await day("")).status).toBe(400);
    expect((await day(`?unitId=${CENTRO}&from=31/12`)).status).toBe(400);
    const future = await day(`?unitId=${CENTRO}&from=2999-01-01`);
    expect(future.status).toBe(400);
    expect((await future.json()).fields[0].field).toBe("from");
    expect((await day(`?unitId=${CENTRO}&from=2026-01-02&to=2026-01-01`)).status).toBe(400);
    expect((await day(`?unitId=${CENTRO}&from=2025-01-01&to=2026-06-01`)).status).toBe(400);
    await login("varios@exemplo.com", "00000000-0000-0000-0000-000000000013");
    expect((await day(`?unitId=${CENTRO}`)).status).toBe(403);
  });
});

describe("recebimentos do dia: taxa repassada por meio (#479, CA15)", () => {
  it("cada item de byMethod traz feePassedCents (zero nos manuais) e o contrato exige o campo", async () => {
    expect(openapi.components.schemas.DailyReceipts.properties.byMethod.items.required).toContain("feePassedCents");
    await login("ana@exemplo.com");
    const done = await send("POST", `/students/${ADULT}/enrollment/conclude`, { modalities: [bjj], units: [{ unitId: CENTRO }] });
    const [charge] = (await done.json()).charges;
    await send("POST", `/charges/${charge.id}/payments`, { method: "CASH" });
    const body = await (await day(`?unitId=${CENTRO}`)).json();
    expect(body.byMethod[0]).toEqual({ method: "CASH", count: 1, totalCents: 20000, feePassedCents: 0 });
  });
});

describe("recebimentos do dia: limites do calendário (#652, CA11)", () => {
  it("devolve today e since; data anterior à criação da unidade é 400 no campo date; fora do alcance, since igual a today", async () => {
    expect(openapi.components.schemas.DailyReceipts.required).toEqual(expect.arrayContaining(["today", "since"]));
    await login("ana@exemplo.com");
    const body = await (await day(`?unitId=${CENTRO}`)).json();
    expect(body.since).toBe("2025-01-01");
    expect(body.today).toBe(body.from);
    const before = await day(`?unitId=${CENTRO}&from=2024-12-31`);
    expect(before.status).toBe(400);
    expect((await before.json()).fields[0].field).toBe("from");
    await login("varios@exemplo.com", "00000000-0000-0000-0000-000000000011");
    const foreign = await (await day("?unitId=00000000-0000-0000-0000-000000000022")).json();
    expect(foreign.since).toBe(foreign.today);
    const foreignPast = await day("?unitId=00000000-0000-0000-0000-000000000022&from=2024-12-31");
    expect(foreignPast.status).toBe(200);
    const past = await foreignPast.json();
    expect(past.count).toBe(0);
    expect(past.since).toBe(past.today);
  });
});
