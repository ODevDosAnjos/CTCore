import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import { concluding } from "./concluding";

const openapi = parse(readFileSync(join(process.cwd(), "../docs/openapi.yaml"), "utf8"));
const json = { "Content-Type": "application/json" };
const send = (method: string, path: string, body?: unknown) => fetch(`/api/v1${path}`, { method, headers: json, body: body === undefined ? undefined : JSON.stringify(body) });
const ADULT = "00000000-0000-0000-0000-000000000701";
const MINOR = "00000000-0000-0000-0000-000000000702";
const CENTRO = "00000000-0000-0000-0000-000000000021";
const day = (plus: number) => new Date(Date.now() + plus * 86_400_000).toISOString().slice(0, 10);
const enroll = async (student: string) => {
  const done = await concluding(send, `/students/${student}/enrollment/conclude`, {
    modalities: [student === MINOR
      ? { unitId: CENTRO, modalityId: "00000000-0000-0000-0000-000000000104", primaryClassId: "00000000-0000-0000-0000-000000000602", planId: "00000000-0000-0000-0000-000000000601" }
      : { unitId: CENTRO, modalityId: "00000000-0000-0000-0000-000000000103", primaryClassId: "00000000-0000-0000-0000-000000000601", planId: "00000000-0000-0000-0000-000000000602", dueDay: 5 }],
    units: [{ unitId: CENTRO }],
  });
  expect(done.status).toBe(201);
};
type Row = { id: string; amountCents: number; status: string; student: { id: string } };
const charges = async () => (await (await send("GET", "/charges?type=ONE_OFF")).json()).items as Row[];
// Duas avulsas em aberto, a do adulto (sem e-mail) primeiro e a do menor (responsável com e-mail) depois.
const two = async () => {
  await send("POST", "/auth/login", { email: "ana@exemplo.com", password: "segredo123" });
  await enroll(ADULT);
  await enroll(MINOR);
  const made = await send("POST", "/charges/one-off", { requestId: crypto.randomUUID(), unitId: CENTRO, studentIds: [ADULT, MINOR], description: "Kimono A2", amountCents: 25000, dueOn: day(7) });
  expect(made.status).toBe(201);
  const rows = await charges();
  return [ADULT, MINOR].map((student) => rows.find((r) => r.student.id === student)!);
};
const body = (rows: Row[], over: Record<string, unknown> = {}) => ({ requestId: crypto.randomUUID(), method: "CASH", sendReceipt: true, items: rows.map((r) => ({ chargeId: r.id, amountCents: r.amountCents })), ...over });
const pay = (b: unknown) => send("POST", "/charges/payments", b);

describe("pagamento em grupo x OpenAPI (issue 1279, RF-COB-04)", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-04T15:00:00Z"));
  });
  afterEach(() => vi.useRealTimers());

  it("o contrato declara a rota, os códigos e os corpos", () => {
    const op = openapi.paths["/charges/payments"].post;
    expect(Object.keys(op.responses)).toEqual(expect.arrayContaining(["200", "201", "400", "401", "403", "404", "409"]));
    expect(openapi.components.schemas.PaymentBatchInput.required).toEqual(["requestId", "method", "items"]);
    expect(openapi.components.schemas.PaymentBatchResult.required).toEqual(["paid", "totalCents", "receipts"]);
  });

  it("sem sessão é 401", async () => {
    expect((await pay({})).status).toBe(401);
  });

  it("201 paga as duas e conta os recibos; repetir o requestId é 200 sem pagar de novo; dados diferentes são 409", async () => {
    const rows = await two();
    const b = body(rows);
    const done = await pay(b);
    expect(done.status).toBe(201);
    const result = { paid: 2, totalCents: 50000, receipts: { queued: 1, withoutAddress: 1 } };
    expect(await done.json()).toEqual(result);
    const again = await pay({ ...b, items: [...b.items].reverse() });
    expect(again.status).toBe(200);
    expect(await again.json()).toEqual(result);
    expect((await pay({ ...b, method: "TRANSFER" })).status).toBe(409);
    expect((await charges()).map((r) => r.status)).toEqual(["PAID", "PAID"]);
  });

  it("409 diz cada cobrança que não pode ser paga e não paga nenhuma", async () => {
    const [adult, minor] = await two();
    const stale = await pay(body([adult, { ...minor, amountCents: 1 }]));
    expect(stale.status).toBe(409);
    expect(await stale.json()).toMatchObject({ code: "CONFLICT", fields: [{ field: "items[1]", message: "Aluno Menor Fictício: o valor mudou" }] });
    expect((await charges()).map((r) => r.status)).not.toContain("PAID");
    expect((await pay(body([minor]))).status).toBe(201);
    const paid = await pay(body([adult, minor]));
    expect(paid.status).toBe(409);
    expect(await paid.json()).toMatchObject({ code: "CHARGE_NOT_PAYABLE", fields: [{ field: "items[1]", message: "Aluno Menor Fictício: a cobrança não está mais em aberto" }] });
    expect((await charges()).filter((r) => r.status === "PAID")).toHaveLength(1);
  });

  it("400 com o campo e 404 para cobrança que não existe", async () => {
    const rows = await two();
    const [first] = body(rows).items;
    const bad: [string, Record<string, unknown>][] = [
      ["requestId", { requestId: undefined }],
      ["method", { method: "BITCOIN" }],
      ["paidAt", { paidAt: "2999-01-01T00:00:00Z" }],
      ["observation", { observation: "x".repeat(201) }],
      ["items", { items: [] }],
      ["items", { items: [first, first] }],
      ["items", { items: [{ chargeId: first.chargeId }] }],
    ];
    for (const [field, over] of bad) {
      const res = await pay(body(rows, over));
      expect(res.status, field).toBe(400);
      expect((await res.json()).fields[0].field).toBe(field);
    }
    expect((await pay(body(rows, { items: [first, { chargeId: "00000000-0000-0000-0000-00000000dead", amountCents: 1 }] }))).status).toBe(404);
    expect((await charges()).map((r) => r.status)).not.toContain("PAID");
  });
});
