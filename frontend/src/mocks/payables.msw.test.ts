import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import { server } from "@/mocks/server";

const openapi = parse(readFileSync(join(process.cwd(), "../docs/openapi.yaml"), "utf8"));
const json = { "Content-Type": "application/json" };
const send = (method: string, path: string, body?: unknown) => fetch(`/api/v1${path}`, { method, headers: json, body: body === undefined ? undefined : JSON.stringify(body) });
const login = async (email: string, linkId?: string) => {
  await send("POST", "/auth/login", { email, password: "segredo123" });
  if (linkId) await send("PUT", "/auth/session/link", { linkId });
};
const ADMIN_LINK = "00000000-0000-0000-0000-000000000011";
const STUDENT_LINK = "00000000-0000-0000-0000-000000000012";
const TEACHER_LINK = "00000000-0000-0000-0000-000000000013";
const CENTRO = "00000000-0000-0000-0000-000000000021";
const NORTE = "00000000-0000-0000-0000-000000000022";
const MISSING = "00000000-0000-0000-0000-0000000000de";
const required = (name: string): string[] => [...openapi.components.schemas[name].required].sort();
const input = (extra: Record<string, unknown> = {}) => ({ unitId: CENTRO, description: "Internet do mês", category: "INTERNET_PHONE", amountCents: 12000, dueOn: "2030-01-10", kind: "ONE_TIME", ...extra });
// FormData e File do jsdom não passam pelo fetch do Node; o corpo multipart vai montado à mão.
const multipart = (paidOn: string, method: string, file?: { type: string; size: number }) => {
  const part = (k: string, v: string) => `--x\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`;
  const upload = file ? `--x\r\nContent-Disposition: form-data; name="file"; filename="c"\r\nContent-Type: ${file.type}\r\n\r\n${"a".repeat(file.size)}\r\n` : "";
  return `${part("paidOn", paidOn)}${part("method", method)}${upload}--x--\r\n`;
};
const pay = (id: string, body: string) => fetch(`/api/v1/payables/${id}/pay`, { method: "POST", headers: { "Content-Type": "multipart/form-data; boundary=x" }, body });
const list = async (query = "") => (await send("GET", `/payables${query}`)).json();
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

describe("contas a pagar x OpenAPI (RF-CPG-01, #792)", () => {
  it("o contrato declara as nove operações e os códigos novos", () => {
    for (const [path, method, codes] of [
      ["/payables", "get", ["200", "400", "401", "403"]],
      ["/payables", "post", ["201", "400", "403", "404", "422"]],
      ["/payables/{id}", "get", ["200", "403", "404"]],
      ["/payables/{id}", "put", ["200", "403", "404", "409", "422"]],
      ["/payables/{id}/confirm-amount", "post", ["200", "403", "404", "409", "422"]],
      ["/payables/{id}/pay", "post", ["200", "403", "404", "409", "422"]],
      ["/payables/{id}/cancel", "post", ["200", "403", "404", "409", "422"]],
      ["/payables/{id}/undo-payment", "post", ["200", "400", "401", "403", "404", "409", "422"]],
      ["/payables/{id}/stop-recurrence", "post", ["200", "403", "404", "409"]],
    ] as const) expect(Object.keys(openapi.paths[path][method].responses)).toEqual(expect.arrayContaining([...codes]));
    expect(openapi.components.schemas.Error.properties.code.enum).toEqual(expect.arrayContaining(["PAYABLE_NOT_OPEN", "PAYABLE_AMOUNT_NOT_CONFIRMED", "PAYABLE_PAYMENT_CHANGED", "RECURRENCE_NOT_ACTIVE"]));
  });

  it("sem sessão 401; Professor e portal 403; Administrador não lança em outra unidade", async () => {
    expect((await send("GET", "/payables")).status).toBe(401);
    await login("varios@exemplo.com", TEACHER_LINK);
    expect((await send("GET", "/payables")).status).toBe(403);
    expect((await send("POST", "/payables", input())).status).toBe(403);
    await login("varios@exemplo.com", STUDENT_LINK);
    expect((await send("GET", `/payables/${MISSING}`)).status).toBe(403);
    await login("varios@exemplo.com", ADMIN_LINK);
    expect((await send("POST", "/payables", input({ unitId: NORTE }))).status).toBe(403);
  });

  it("lista no formato do contrato, com uma conta em cada situação, contagens e total", async () => {
    await login("ana@exemplo.com");
    const page = await list();
    expect(Object.keys(page).sort()).toEqual(expect.arrayContaining(["counts", "items", "totalCents"]));
    expect(Object.keys(page.counts).sort()).toEqual(required("PayableCounts"));
    expect(Object.keys(page.items[0]).sort()).toEqual(required("Payable"));
    expect(new Set(page.items.map((p: { status: string }) => p.status))).toEqual(new Set(["PAYABLE", "OVERDUE", "PAID", "CANCELED"]));
    expect(page.counts.all).toBe(5);
    expect(page.totalCents).toBe(350000 + 18000 + 120000 + 25000);
    expect((await list("?status=OVERDUE")).items).toHaveLength(1);
    expect((await list("?category=WATER,ENERGY")).total).toBe(2);
    expect((await send("GET", "/payables?status=LATE")).status).toBe(400);
    expect((await send("GET", "/payables?dueFrom=ontem")).status).toBe(400);
  });

  it("lança, valida e edita", async () => {
    await login("ana@exemplo.com");
    expect(await (await send("POST", "/payables", input({ unitId: undefined }))).json()).toMatchObject({ code: "UNPROCESSABLE", fields: [{ field: "unitId" }] });
    expect((await send("POST", "/payables", input({ description: "ab" }))).status).toBe(422);
    expect((await send("POST", "/payables", input({ category: "OTHER" }))).status).toBe(422);
    expect((await send("POST", "/payables", input({ amountCents: 0 }))).status).toBe(422);
    expect((await send("POST", "/payables", input({ unitId: MISSING }))).status).toBe(404);
    const created = await send("POST", "/payables", input({ kind: "FIXED" }));
    expect(created.status).toBe(201);
    const p = await created.json();
    expect(Object.keys(p).sort()).toEqual(required("Payable"));
    expect(p).toMatchObject({ status: "PAYABLE", recurrenceActive: true });
    const edited = await send("PUT", `/payables/${p.id}`, input({ kind: "FIXED", description: "Internet fibra" }));
    expect((await edited.json()).description).toBe("Internet fibra");
    expect((await send("PUT", `/payables/${p.id}`, input({ kind: "ONE_TIME" }))).status).toBe(422);
    expect((await send("GET", `/payables/${MISSING}`)).status).toBe(404);
  });

  it("variável: pagar sem valor é 409; confirma o valor, paga com comprovante e a conta fecha", async () => {
    await login("ana@exemplo.com");
    const v = await (await send("POST", "/payables", input({ kind: "VARIABLE", amountCents: null }))).json();
    expect(v.amountCents).toBeNull();
    expect((await pay(v.id, multipart(today(), "PIX"))).status).toBe(409);
    expect((await send("POST", `/payables/${v.id}/confirm-amount`, { amountCents: 0 })).status).toBe(422);
    expect((await (await send("POST", `/payables/${v.id}/confirm-amount`, { amountCents: 9900 })).json()).amountCents).toBe(9900);
    expect((await send("POST", `/payables/${v.id}/confirm-amount`, { amountCents: 9900 })).status).toBe(409);
    expect((await pay(v.id, multipart("2099-01-01", "PIX"))).status).toBe(422);
    expect((await pay(v.id, multipart(today(), "NADA"))).status).toBe(422);
    expect((await pay(v.id, multipart(today(), "PIX", { type: "text/plain", size: 10 }))).status).toBe(422);
    const paid = await (await pay(v.id, multipart(today(), "PIX", { type: "application/pdf", size: 10 }))).json();
    expect(paid).toMatchObject({ status: "PAID", method: "PIX" });
    expect(paid.receiptUrl).toContain("comprovante");
    expect((await pay(v.id, multipart(today(), "PIX"))).status).toBe(409);
    expect((await send("PUT", `/payables/${v.id}`, input({ kind: "VARIABLE" }))).status).toBe(409);
  });

  it("desfaz o pagamento (RN-CPG-07): valida, recusa o que mudou, guarda no histórico e não aparece na lista", async () => {
    const undo = (id: string, body: unknown) => send("POST", `/payables/${id}/undo-payment`, body);
    expect((await undo(MISSING, {})).status).toBe(401);
    await login("varios@exemplo.com", TEACHER_LINK);
    expect((await undo(MISSING, {})).status).toBe(403);
    await login("ana@exemplo.com");
    const contractDetail = [...required("Payable"), ...openapi.components.schemas.PayableDetail.allOf[1].required].sort();
    // Pelo nome: o teste da variável, acima, deixa outra conta paga no mesmo mock.
    const paid = (await list("?status=PAID")).items.find((p: { description: string }) => p.description === "Tatames novos");
    const detail = async () => (await send("GET", `/payables/${paid.id}`)).json();
    const born = await detail();
    expect(Object.keys(born).sort()).toEqual(contractDetail);
    expect(born.undonePayments).toHaveLength(1);
    expect(Object.keys(born.undonePayments[0]).sort()).toEqual(required("PayableUndonePayment"));

    expect((await undo(paid.id, { paidAt: paid.paidAt })).status).toBe(422);
    expect((await undo(paid.id, { paidAt: paid.paidAt, reason: "OTHER", reasonText: "a" })).status).toBe(422);
    expect((await undo(MISSING, { reason: "PAID_WRONG_VALUE" })).status).toBe(404);
    const stale = await undo(paid.id, { paidAt: "2000-01-01T00:00:00.000Z", reason: "PAID_WRONG_VALUE" });
    expect(stale.status).toBe(409);
    expect((await stale.json()).code).toBe("PAYABLE_PAYMENT_CHANGED");

    const reopened = await (await undo(paid.id, { paidAt: paid.paidAt, reason: "OTHER", reasonText: "Paguei duas vezes" })).json();
    expect(Object.keys(reopened).sort()).toEqual(required("Payable"));
    expect(reopened).toMatchObject({ status: "OVERDUE", paidOn: null, method: null, receiptUrl: null, paidBy: null, paidAt: null });
    expect((await undo(paid.id, { paidAt: paid.paidAt, reason: "PAID_WRONG_VALUE" })).status).toBe(409);
    const after = await detail();
    expect(after.undonePayments).toHaveLength(2);
    expect(after.undonePayments[0]).toMatchObject({ paidAt: paid.paidAt, method: "PIX", reason: "OTHER", reasonText: "Paguei duas vezes", amountCents: 120000 });
    expect(after.undonePayments[0].receiptUrl).toContain("comprovante");
    expect((await list()).items.every((p: object) => !("undonePayments" in p))).toBe(true);
    expect((await list("?status=PAID")).items.map((p: { id: string }) => p.id)).not.toContain(paid.id);
  });

  it("cancela com motivo e para a recorrência", async () => {
    await login("ana@exemplo.com");
    const p = await (await send("POST", "/payables", input({ kind: "FIXED" }))).json();
    expect((await send("POST", `/payables/${p.id}/cancel`, {})).status).toBe(422);
    expect((await send("POST", `/payables/${p.id}/cancel`, { reason: "OTHER", reasonText: "a" })).status).toBe(422);
    expect((await (await send("POST", `/payables/${p.id}/stop-recurrence`)).json()).recurrenceActive).toBe(false);
    expect((await send("POST", `/payables/${p.id}/stop-recurrence`)).status).toBe(409);
    const canceled = await (await send("POST", `/payables/${p.id}/cancel`, { reason: "OTHER", reasonText: "Combinado com o locador" })).json();
    expect(canceled).toMatchObject({ status: "CANCELED", cancelReason: "OTHER", cancelReasonText: "Combinado com o locador" });
    expect((await send("POST", `/payables/${p.id}/cancel`, { reason: "DUPLICATE" })).status).toBe(409);
  });
});

describe("resumo do mês x OpenAPI (RF-CPG-03, #794)", () => {
  // Dia 20 (issue 1078): o mock cria contas de "hoje - 18" a "hoje + 10 dias" e o resumo as quer no mesmo mês.
  // As contas nascem na carga do módulo, por isso ele é recarregado depois de fixar o relógio.
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-20T15:00:00Z"));
    vi.resetModules();
    server.use(...(await import("@/mocks/handlers")).handlers);
  });
  afterEach(() => vi.useRealTimers());
  const summary = (query = "") => send("GET", `/payables/summary${query}`);
  const shift = (by: number) => { const d = new Date(); return `${new Date(d.getFullYear(), d.getMonth() + by, 1).getFullYear()}-${String(new Date(d.getFullYear(), d.getMonth() + by, 1).getMonth() + 1).padStart(2, "0")}`; };

  it("o contrato declara a rota, os códigos e os esquemas que o mock devolve", async () => {
    expect(Object.keys(openapi.paths["/payables/summary"].get.responses)).toEqual(expect.arrayContaining(["200", "400", "401", "403", "404", "422"]));
    await login("ana@exemplo.com");
    const body = await (await summary()).json();
    expect(Object.keys(body).sort()).toEqual(required("PayableSummary"));
    expect(Object.keys(body.current).sort()).toEqual(required("PayableMonthTotals"));
    expect(Object.keys(body.current.paidByCategory[0]).sort()).toEqual(required("PayableSummaryCategory"));
  });

  it("mês corrente por padrão, com o anterior, o Pago por categoria e o A pagar das contas do cenário", async () => {
    await login("ana@exemplo.com");
    const body = await (await summary()).json();
    expect(body).toMatchObject({ month: shift(0), currentMonth: shift(0), unitId: null, previous: { month: shift(-1) } });
    expect(body.current.receivedCents).toBe(480000);
    expect(body.current.resultCents).toBe(body.current.receivedCents - body.current.paidCents);
    expect(body.current.toPayCount).toBeGreaterThan(0);
    expect(body.current.toConfirmCount).toBe(1);
    const old = await (await summary(`?month=${shift(-6)}`)).json();
    expect(old.previous).toBeNull();
    expect((await (await summary(`?unitId=${NORTE}`)).json()).current.receivedCents).toBe(0);
  });

  it("a conta desfeita sai do Pago do resumo e volta para o A pagar (RN-CPG-07)", async () => {
    await login("ana@exemplo.com");
    const paid = (await list("?status=PAID")).items[0];
    const before = (await (await summary()).json()).current;
    expect((await send("POST", `/payables/${paid.id}/undo-payment`, { paidAt: paid.paidAt, reason: "PAID_WRONG_ACCOUNT" })).status).toBe(200);
    const after = (await (await summary()).json()).current;
    expect(after.paidCents).toBe(before.paidCents - paid.amountCents);
    expect(after.paidCount).toBe(before.paidCount - 1);
    expect(after.toPayCents).toBe(before.toPayCents + paid.amountCents);
  });

  it("422 em month inválido, futuro ou anterior à criação; 403 e 404 por perfil e unidade", async () => {
    await login("ana@exemplo.com");
    for (const bad of ["dezembro", "2026-13", shift(1), shift(-7)]) {
      const r = await summary(`?month=${bad}`);
      expect(r.status).toBe(422);
      expect((await r.json()).fields[0].field).toBe("month");
    }
    expect((await summary(`?unitId=${MISSING}`)).status).toBe(404);
    await login("varios@exemplo.com", ADMIN_LINK);
    expect((await summary(`?unitId=${NORTE}`)).status).toBe(403);
    await login("varios@exemplo.com", TEACHER_LINK);
    expect((await summary()).status).toBe(403);
  });
});
