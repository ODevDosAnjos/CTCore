import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import { vi } from "vitest";
import { concluding } from "./concluding";

// RN-ACE-32 (issue 1287): o simulado recusa o mesmo que o servidor ao Administrador sem as liberações ("restrito@exemplo.com").
const openapi = parse(readFileSync(join(process.cwd(), "../docs/openapi.yaml"), "utf8"));
const json = { "Content-Type": "application/json" };
const ADULT = "00000000-0000-0000-0000-000000000701";
const CENTRO = "00000000-0000-0000-0000-000000000021";
const bjj = { unitId: CENTRO, modalityId: "00000000-0000-0000-0000-000000000103", primaryClassId: "00000000-0000-0000-0000-000000000601", planId: "00000000-0000-0000-0000-000000000602", dueDay: 5 };
const login = (email: string) => fetch("/api/v1/auth/login", { method: "POST", headers: json, body: JSON.stringify({ email, password: "segredo123" }) });
const send = (method: string, path: string, body?: unknown) => fetch(`/api/v1${path}`, { method, headers: json, body: body === undefined ? undefined : JSON.stringify(body) });
const get = async (path: string) => (await send("GET", path)).json();

describe("liberações do Administrador no simulado x OpenAPI", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-10-20T15:00:00Z"));
  });
  afterEach(() => vi.useRealTimers());

  it("sem a chave, cancelar e estornar são 403 e as ações do painel não vêm; renegociar e registrar pagamento continuam", async () => {
    await login("ana@exemplo.com");
    const done = await concluding(send, `/students/${ADULT}/enrollment/conclude`, { modalities: [bjj], units: [{ unitId: CENTRO }] });
    expect(done.status).toBe(201);
    const id: string = (await done.json()).charges[0].id;
    const row: string = (await get(`/students/${ADULT}/enrollment`)).modalities[0].id;

    await login("restrito@exemplo.com");
    expect((await get(`/charges/${id}`)).actions).toEqual({ cancel: false, renegotiate: true, registerPayment: true, refund: false });
    expect((await send("POST", `/charges/${id}/cancel`, { reason: "DUPLICATE" })).status).toBe(403);
    expect((await send("POST", "/charges/cancel", { chargeIds: [id], reason: "DUPLICATE" })).status).toBe(403);
    expect((await send("POST", `/students/${ADULT}/modalities/${row}/next-charge/cancel`, { reason: "DUPLICATE" })).status).toBe(403);
    const end = (action: string) => send("POST", `/students/${ADULT}/modalities/${row}/end`, { reason: "FINANCIAL", charges: [{ chargeId: id, action, ...(action === "CANCEL" ? { reason: "DUPLICATE" } : {}) }] });
    expect((await end("CANCEL")).status).toBe(403);
    expect((await get(`/charges/${id}`)).charge.status).not.toBe("CANCELED");
    expect((await send("POST", `/charges/${id}/payments`, { method: "CASH" })).status).toBe(201);
    expect((await send("POST", `/charges/${id}/refund`, { key: "00000000-0000-0000-0000-0000000000f1", kind: "PARTIAL", amountCents: 100, reason: "STUDENT_REQUEST" })).status).toBe(403);
  });

  it("sem o faturamento: total e pago nulos, só o dia de hoje e sem o resumo; por aluno os totais são dele", async () => {
    await login("ana@exemplo.com");
    await concluding(send, `/students/${ADULT}/enrollment/conclude`, { modalities: [bjj], units: [{ unitId: CENTRO }] });
    await login("restrito@exemplo.com");
    const { totals } = await get("/charges");
    expect(totals.amountCents).toBeNull();
    expect(totals.paidCents).toBeNull();
    expect(totals.openCents).toBeGreaterThan(0);
    expect((await get(`/charges?studentId=${ADULT}`)).totals.amountCents).toBeGreaterThan(0);
    expect(openapi.components.schemas.ChargeList.allOf[1].properties.totals.properties.amountCents.nullable).toBe(true);
    expect((await send("GET", `/billing/daily-receipts?unitId=${CENTRO}`)).status).toBe(200);
    expect((await send("GET", `/billing/daily-receipts?unitId=${CENTRO}&from=2026-10-19`)).status).toBe(403);
    expect((await send("GET", "/payables/summary")).status).toBe(403);
  });
});
