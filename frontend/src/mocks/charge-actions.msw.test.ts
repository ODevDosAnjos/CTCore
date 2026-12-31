import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import { concluding } from "./concluding";

const openapi = parse(readFileSync(join(process.cwd(), "../docs/openapi.yaml"), "utf8"));
const json = { "Content-Type": "application/json" };
const login = async (email: string, linkId?: string) => {
  await fetch("/api/v1/auth/login", { method: "POST", headers: json, body: JSON.stringify({ email, password: "segredo123" }) });
  if (linkId) await fetch("/api/v1/auth/session/link", { method: "PUT", headers: json, body: JSON.stringify({ linkId }) });
};
const send = (method: string, path: string, body?: unknown) => fetch(`/api/v1${path}`, { method, headers: json, body: body === undefined ? undefined : JSON.stringify(body) });
const ADULT = "00000000-0000-0000-0000-000000000701"; // RN-MAT-23 (#659): o adulto cabe na turma Jiu-Jitsu Adulto
const CENTRO = "00000000-0000-0000-0000-000000000021";
const ADMIN_LINK = "00000000-0000-0000-0000-000000000011";
const TEACHER_LINK = "00000000-0000-0000-0000-000000000013";
const MISSING = "00000000-0000-0000-0000-0000000000de";
const bjj = { unitId: CENTRO, modalityId: "00000000-0000-0000-0000-000000000103", primaryClassId: "00000000-0000-0000-0000-000000000601", planId: "00000000-0000-0000-0000-000000000602" };

// Matricula o aluno menor (uma mensalidade de R$ 200,00) e cria mais duas avulsas de R$ 200,00 (não há geração adiantada, issue 651);
// devolve o id da linha e as cobranças.
async function charges() {
  const done = await concluding(send, `/students/${ADULT}/enrollment/conclude`, { modalities: [bjj], units: [{ unitId: CENTRO }] });
  expect(done.status).toBe(201);
  const body = await done.json();
  const rowId = body.enrollment.modalities[0].id as string;
  const more = [];
  for (const n of [1, 2]) {
    const made = await send("POST", `/students/${ADULT}/charges`, { requestId: crypto.randomUUID(), unitId: CENTRO, description: `Avulsa ${n}`, amountCents: 20000, dueOn: "2099-01-10" });
    expect(made.status).toBe(201);
    more.push(await made.json());
  }
  return { rowId, ids: [...body.charges, ...more].map((c: { id: string }) => c.id) as string[] };
}
const detail = async (id: string) => (await send("GET", `/charges/${id}`)).json();
const reneg = (chargeIds: string[], over: Record<string, unknown> = {}) => send("POST", "/charges/renegotiate", { chargeIds, firstDueOn: "2099-01-31", installments: 3, reason: "OTHER", reasonText: "Acordo", ...over });

describe("painel, cancelar e renegociar x OpenAPI (RF-COB-02, #73, CA21)", () => {
  it("o contrato declara as três rotas com 400/401/403/404/409, studentId e a decisão do encerramento", () => {
    expect(Object.keys(openapi.paths["/charges/{id}"].get.responses)).toEqual(expect.arrayContaining(["200", "401", "403", "404"]));
    expect(Object.keys(openapi.paths["/charges/{id}/cancel"].post.responses)).toEqual(expect.arrayContaining(["200", "400", "401", "403", "404", "409"]));
    expect(Object.keys(openapi.paths["/charges/renegotiate"].post.responses)).toEqual(expect.arrayContaining(["201", "400", "401", "403", "404", "409"]));
    expect(openapi.paths["/charges"].get.parameters.map((p: { name?: string }) => p.name)).toContain("studentId");
    expect(openapi.components.schemas.ModalityEndInput.properties.charges.items.required).toEqual(["chargeId", "action"]);
  });

  it("sem sessão 401; Professor 403; cobrança que não existe 404; os corpos inválidos dão 400", async () => {
    expect((await send("GET", `/charges/${MISSING}`)).status).toBe(401);
    await login("varios@exemplo.com", TEACHER_LINK);
    for (const [m, p] of [["GET", `/charges/${MISSING}`], ["POST", `/charges/${MISSING}/cancel`], ["POST", "/charges/renegotiate"]]) expect((await send(m, p, m === "GET" ? undefined : { reason: "DUPLICATE" })).status).toBe(403);
    await login("ana@exemplo.com");
    expect((await send("GET", `/charges/${MISSING}`)).status).toBe(404);
    expect((await send("POST", `/charges/${MISSING}/cancel`, { reason: "DUPLICATE" })).status).toBe(404);
    expect((await reneg([MISSING])).status).toBe(404);
    await login("varios@exemplo.com", ADMIN_LINK);
    expect((await send("GET", `/charges/${MISSING}`)).status).toBe(404);
  });

  it("devolve o painel no formato do contrato e cancela com motivo; repetir é 200 e paga/renegociada é 409", async () => {
    await login("ana@exemplo.com");
    const { ids } = await charges();
    const panel = await detail(ids[0]);
    expect(Object.keys(panel).sort()).toEqual([...openapi.components.schemas.ChargeDetail.required].sort());
    expect(Object.keys(panel.charge).sort()).toEqual([...openapi.components.schemas.ChargeRow.required].sort());
    expect(panel).toMatchObject({ payments: [], reminders: [], origin: null, replacedBy: [], actions: { cancel: true, renegotiate: true, registerPayment: true, refund: false } });
    for (const [bad, expected] of [[{}, "reason"], [{ reason: "HOLIDAY" }, "reason"], [{ reason: "OTHER", reasonText: "   " }, "reasonText"], [{ reason: "OTHER", reasonText: "x".repeat(201) }, "reasonText"], [{ reason: "OTHER" }, "reasonText"]] as const) {
      const res = await send("POST", `/charges/${ids[0]}/cancel`, bad);
      expect(res.status).toBe(400);
      expect((await res.json()).fields[0].field).toBe(expected);
    }
    const ok = await send("POST", `/charges/${ids[0]}/cancel`, { reason: "OTHER", reasonText: "x".repeat(200) });
    expect(ok.status).toBe(200);
    expect(await ok.json()).toMatchObject({ charge: { status: "CANCELED" }, reason: "OTHER", reasonText: "x".repeat(200), actions: { cancel: false, renegotiate: false } });
    expect((await send("POST", `/charges/${ids[0]}/cancel`, { reason: "AGREEMENT" })).status).toBe(200);
    expect((await detail(ids[0])).reasonText).toBe("x".repeat(200));
    expect((await send("POST", `/charges/${ids[1]}/payments`, { method: "CASH" })).status).toBe(201);
    expect((await send("POST", `/charges/${ids[1]}/cancel`, { reason: "DUPLICATE" })).status).toBe(409);
    expect((await reneg([ids[1]])).status).toBe(409);
    const paid = await detail(ids[1]);
    expect(paid.payments[0]).toMatchObject({ method: "CASH", origin: "MANAGEMENT", status: "CONFIRMED", receipt: { number: 1 } });
    const list = await (await send("GET", "/charges?status=CANCELED")).json();
    expect(list.items.map((r: { id: string }) => r.id)).toEqual([ids[0]]);
  });

  it("renegocia em parcelas mensais, com o resto dos centavos na primeira, e mostra origem e substituídas", async () => {
    await login("ana@exemplo.com");
    const { ids } = await charges();
    const res = await reneg([ids[0]], { amountCents: 10000 });
    expect(res.status).toBe(201);
    const made = await res.json();
    expect(made.map((c: { amountCents: number }) => c.amountCents)).toEqual([3334, 3333, 3333]);
    expect(made.map((c: { dueOn: string }) => c.dueOn)).toEqual(["2099-01-31", "2099-02-28", "2099-03-31"]);
    expect(made.every((c: { type: string; status: string }) => c.type === "INSTALLMENT" && c.status === "PENDING")).toBe(true);
    expect(Object.keys(made[0]).sort()).toEqual([...openapi.components.schemas.ChargeRow.required].sort());
    const original = await detail(ids[0]);
    expect(original).toMatchObject({ charge: { status: "RENEGOTIATED" }, reason: "OTHER", reasonText: "Acordo", actions: { cancel: false } });
    expect(original.replacedBy.map((r: { id: string }) => r.id)).toEqual(made.map((c: { id: string }) => c.id));
    expect((await detail(made[1].id)).origin).toMatchObject({ id: ids[0], status: "RENEGOTIATED" });
    expect((await send("POST", `/charges/${ids[0]}/cancel`, { reason: "DUPLICATE" })).status).toBe(409);
    expect((await reneg([ids[0]])).status).toBe(409);
  });

  it("várias cobranças somam; o total só muda com uma; as validações dão 400 com o campo e nada muda", async () => {
    await login("ana@exemplo.com");
    const { ids } = await charges();
    const field = async (res: Response) => {
      expect(res.status).toBe(400);
      return (await res.json()).fields[0].field;
    };
    expect(await field(await reneg([ids[1], ids[2]], { amountCents: 14000 }))).toBe("amountCents");
    expect(await field(await reneg([ids[0]], { installments: 0 }))).toBe("installments");
    expect(await field(await reneg([ids[0]], { installments: 7 }))).toBe("installments");
    expect(await field(await reneg([ids[0]], { firstDueOn: "2020-01-01" }))).toBe("firstDueOn");
    expect(await field(await reneg([ids[0]], { firstDueOn: "2099-02-30" }))).toBe("firstDueOn");
    expect(await field(await reneg([ids[0]], { amountCents: 0 }))).toBe("amountCents");
    expect(await field(await reneg([ids[0]], { amountCents: 2 }))).toBe("amountCents");
    expect(await field(await reneg([ids[0]], { amountCents: 10_000_001, installments: 1 }))).toBe("amountCents"); // teto da cobrança avulsa (issue 647)
    expect(openapi.components.schemas.ChargeRenegotiateInput.properties.amountCents.maximum).toBe(10_000_000);
    expect(await field(await reneg([]))).toBe("chargeIds");
    expect(await field(await reneg([ids[0], ids[0]]))).toBe("chargeIds");
    expect(await field(await reneg([ids[0]], { reason: "HOLIDAY" }))).toBe("reason");
    expect((await detail(ids[0])).charge.status).not.toBe("RENEGOTIATED");
    // #1186: ids[0] é mensalidade; ids[1] e ids[2], avulsas.
    expect(await field(await reneg([ids[0], ids[1]]))).toBe("chargeIds");
    const sum = await reneg([ids[1], ids[2]], { installments: 2 });
    expect(sum.status).toBe(201);
    expect((await sum.json()).reduce((t: number, c: { amountCents: number }) => t + c.amountCents, 0)).toBe(40000);
    const single = await (await reneg([ids[0]], { amountCents: 8000, installments: 1 })).json();
    expect(single).toHaveLength(1);
    expect(single[0]).toMatchObject({ amountCents: 8000, dueOn: "2099-01-31" });
  });

  it("estorna parcial e total (RF-PAG-08, issue 104): validações 400, 409 fora da paga, key repetida, recibo com sufixo e cancelado", async () => {
    await login("ana@exemplo.com");
    const { ids } = await charges();
    const refund = (id: string, body: Record<string, unknown>) => send("POST", `/charges/${id}/refund`, body);
    const ask = (over: Record<string, unknown> = {}) => ({ key: crypto.randomUUID(), kind: "PARTIAL", amountCents: 5000, reason: "STUDENT_REQUEST", ...over });
    expect(Object.keys(openapi.paths["/charges/{id}/refund"].post.responses)).toEqual(expect.arrayContaining(["200", "400", "401", "403", "404", "409"]));
    expect((await refund(ids[1], ask())).status).toBe(409);
    expect((await send("POST", `/charges/${ids[1]}/payments`, { method: "CASH" })).status).toBe(201);
    expect((await detail(ids[1])).actions.refund).toBe(true);
    for (const [bad, field] of [[{ key: undefined }, "key"], [{ kind: "X" }, "kind"], [{ amountCents: 0 }, "amountCents"], [{ amountCents: 20000 }, "amountCents"], [{ reason: "HOLIDAY" }, "reason"], [{ reason: "OTHER" }, "reasonText"]] as const) {
      const res = await refund(ids[1], ask(bad));
      expect(res.status).toBe(400);
      expect((await res.json()).fields[0].field).toBe(field);
    }
    expect((await refund(ids[1], ask({ kind: "TOTAL", amountCents: 100 }))).status).toBe(409);
    const first = ask();
    const res = await refund(ids[1], first);
    expect(res.status).toBe(200);
    const panel = await res.json();
    expect(Object.keys(panel).sort()).toEqual([...openapi.components.schemas.ChargeDetail.required].sort());
    expect(Object.keys(panel.payments[0]).sort()).toEqual([...openapi.components.schemas.ChargeDetail.properties.payments.items.required].sort());
    expect(Object.keys(panel.refunds[0]).sort()).toEqual([...openapi.components.schemas.ChargeDetail.properties.refunds.items.required].sort());
    expect(panel).toMatchObject({ charge: { status: "PAID" }, payments: [{ status: "CONFIRMED", refundedCents: 5000, receipt: { number: 1, suffix: "A", canceled: false } }], refunds: [{ kind: "PARTIAL", amountCents: 5000, reason: "STUDENT_REQUEST" }] });
    expect((await (await refund(ids[1], first)).json()).refunds).toHaveLength(1);
    expect((await refund(ids[2], { ...first })).status).toBe(409);
    const pub = await (await send("GET", `/public/receipts/${panel.payments[0].receipt.code}`)).json();
    expect(Object.keys(pub).sort()).toEqual([...openapi.components.schemas.PublicReceipt.required].sort());
    expect(pub).toMatchObject({ suffix: "A", amountCents: 15000, canceled: false });
    expect(pub.note).toMatch(/^Estorno parcial de R\$\s50,00 em \d{2}\/\d{2}\/\d{4}$/);
    const total = await (await refund(ids[1], ask({ kind: "TOTAL", amountCents: 15000 }))).json();
    expect(total).toMatchObject({ charge: { status: "REFUNDED" }, payments: [{ status: "REFUNDED", receipt: { suffix: "A", canceled: true } }], actions: { refund: false } });
    expect(total.refunds.map((f: { kind: string }) => f.kind)).toEqual(["PARTIAL", "TOTAL"]);
    expect(await (await send("GET", `/public/receipts/${panel.payments[0].receipt.code}`)).json()).toMatchObject({ canceled: true, amountCents: 15000 });
    expect((await refund(ids[1], ask())).status).toBe(409);
  });

  it("GET /charges aceita studentId (404 para aluno desconhecido) e o encerramento lista e decide as cobranças em aberto", async () => {
    await login("ana@exemplo.com");
    const { rowId, ids } = await charges();
    expect((await send("GET", `/charges?studentId=${MISSING}`)).status).toBe(404);
    expect((await send("GET", "/charges?studentId=x")).status).toBe(400);
    const byStudent = await (await send("GET", `/charges?studentId=${ADULT}`)).json();
    expect(byStudent.total).toBe(ids.length);
    const preview = await (await send("GET", `/students/${ADULT}/modalities/${rowId}/end-preview`)).json();
    expect(preview.openCharges.map((c: { id: string }) => c.id)).toEqual([ids[0]]); // as avulsas não são da modalidade
    expect(Object.keys(preview.openCharges[0]).sort()).toEqual([...openapi.components.schemas.EndPreview.properties.openCharges.items.required].sort());
    const end = (charges: unknown[]) => send("POST", `/students/${ADULT}/modalities/${rowId}/end`, { reason: "FINANCIAL", charges });
    expect((await end([{ chargeId: ids[0], action: "CANCEL" }])).status).toBe(400);
    expect((await end([{ chargeId: MISSING, action: "KEEP" }])).status).toBe(400);
    expect((await end([{ chargeId: ids[0], action: "X" }])).status).toBe(400);
    expect((await end([{ chargeId: ids[0], action: "KEEP" }, { chargeId: ids[0], action: "KEEP" }])).status).toBe(400);
    expect((await detail(ids[0])).charge.status).not.toBe("CANCELED");
    expect((await end([{ chargeId: ids[1], action: "KEEP" }])).status).toBe(400);
    expect((await end([{ chargeId: ids[0], action: "CANCEL", reason: "DUPLICATE" }])).status).toBe(200);
    expect((await detail(ids[0])).charge.status).toBe("CANCELED");
    expect((await detail(ids[1])).charge.status).not.toBe("CANCELED");
    expect((await detail(ids[2])).charge.status).not.toBe("CANCELED");
  });
});
