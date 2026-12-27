import { firstInvoiceMock, resetFirstInvoiceMock, resetSignupEmailMock } from "./signup";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";

// RF-CAD-01: os três handlers públicos do cadastro na forma do contrato.
const openapi = parse(readFileSync(join(process.cwd(), "../docs/openapi.yaml"), "utf8"));
const send = (method: string, path: string, body?: unknown) =>
  fetch(`/api/v1${path}`, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
const valid = { academyName: "A", document: "52998224725", responsibleName: "M", email: "m@exemplo.test", phone: "11912345678", password: "Zq7wertyuiop",
  modalityIds: ["00000000-0000-0000-0000-0000000005a1"], city: "C", uf: "SP", source: "GOOGLE" };

describe("Cadastro x OpenAPI (RF-CAD-01)", () => {
  it("o contrato declara as três rotas públicas", () => {
    expect(openapi.paths["/public/signup/options"].get.security).toEqual([]);
    expect(Object.keys(openapi.paths["/public/signup"].post.responses)).toEqual(expect.arrayContaining(["201", "400", "409", "422", "429"]));
    expect(Object.keys(openapi.paths["/public/signup/coupon-check"].post.responses)).toEqual(expect.arrayContaining(["200", "429"]));
  });

  it("as opções trazem os campos do contrato", async () => {
    const body = await (await send("GET", "/public/signup/options")).json();
    for (const k of openapi.components.schemas.SignupOptions.required) expect(body).toHaveProperty(k);
    expect(body.sources).toEqual(openapi.components.schemas.SignupOptions.properties.sources.items.enum);
  });

  it("a conferência devolve valid ou o motivo do contrato", async () => {
    const ok = await (await send("POST", "/public/signup/coupon-check", { code: "bemvindo10" })).json();
    expect(ok).toMatchObject({ valid: true, kind: "PERCENT", value: 10, cyclesTotal: 3 });
    const reasons = openapi.components.schemas.CouponCheckAnswer.properties.reason.enum;
    for (const code of ["NADA", "INATIVO", "VENCIDO", "ESGOTADO", "USADO"]) {
      const v = await (await send("POST", "/public/signup/coupon-check", { code })).json();
      expect(v.valid).toBe(false);
      expect(reasons).toContain(v.reason);
    }
  });

  it("o envio dá 201 com signupId, 409 no documento repetido, 422 no cupom inválido e 400 com campo", async () => {
    const created = await send("POST", "/public/signup", valid);
    expect(created.status).toBe(201);
    expect(await created.json()).toHaveProperty("signupId");
    const dup = await send("POST", "/public/signup", { ...valid, document: "11222333000181" });
    expect([dup.status, (await dup.json()).code]).toEqual([409, "SIGNUP_DOCUMENT_EXISTS"]);
    expect((await send("POST", "/public/signup", { ...valid, document: "11222333000181", confirmDuplicate: true })).status).toBe(201);
    const coupon = await send("POST", "/public/signup", { ...valid, couponCode: "VENCIDO" });
    expect([coupon.status, (await coupon.json()).code]).toEqual([422, "COUPON_INVALID"]);
    const bad = await send("POST", "/public/signup", { ...valid, document: "11111111111111" });
    expect(bad.status).toBe(400);
    expect((await bad.json()).fields[0].field).toBe("document");
    expect((await send("POST", "/public/signup", { ...valid, email: "limite@exemplo.test" })).status).toBe(429);
  });
});

describe("Confirmação do e-mail x OpenAPI (RF-CAD-02)", () => {
  const id = "00000000-0000-0000-0000-0000000005b1";
  beforeEach(() => resetSignupEmailMock());

  it("o contrato declara as três rotas públicas e o estado só traz o que o contrato lista", async () => {
    for (const p of ["/public/signup/{signupId}/email-status", "/public/signup/{signupId}/email/resend", "/public/signup/email/confirm"]) {
      expect(Object.values(openapi.paths[p])[0]).toHaveProperty("security", []);
    }
    const body = await (await send("GET", `/public/signup/${id}/email-status`)).json();
    for (const k of openapi.components.schemas.SignupEmailStatus.required) expect(body).toHaveProperty(k);
    expect(Object.keys(body).sort()).toEqual([...openapi.components.schemas.SignupEmailStatus.required].sort());
    expect((await send("GET", "/public/signup/00000000-0000-0000-0000-000000000000/email-status")).status).toBe(404);
  });

  it("o link valido confirma e o resto dá CONFIRMATION_INVALID, 429 ou 500", async () => {
    expect(openapi.components.schemas.Error.properties.code.enum).toContain("CONFIRMATION_INVALID");
    const bad = await send("POST", "/public/signup/email/confirm", { code: "qualquer" });
    expect([bad.status, await bad.json()]).toMatchObject([400, { code: "CONFIRMATION_INVALID", fields: [] }]);
    const expired = await send("POST", "/public/signup/email/confirm", { code: "vencido" });
    expect([expired.status, await expired.json()]).toMatchObject([400, { code: "CONFIRMATION_INVALID", fields: [{ field: "signupId", message: id }] }]);
    expect((await send("POST", "/public/signup/email/confirm", { code: "limite" })).status).toBe(429);
    expect((await send("POST", "/public/signup/email/confirm", { code: "erro" })).status).toBe(500);
    const ok = await send("POST", "/public/signup/email/confirm", { code: "valido" });
    expect([ok.status, await ok.json()]).toEqual([200, { signupId: id }]);
    expect((await send("POST", "/public/signup/email/confirm", { code: "vencido" })).status).toBe(200);
    expect((await (await send("GET", `/public/signup/${id}/email-status`)).json()).confirmed).toBe(true);
  });

  it("o reenvio espera 60 s depois de cada envio e dá 429 com retryAfterSeconds", async () => {
    expect((await send("POST", `/public/signup/${id}/email/resend`)).status).toBe(204);
    const early = await send("POST", `/public/signup/${id}/email/resend`);
    expect([early.status, (await early.json()).fields[0]]).toEqual([429, { field: "retryAfterSeconds", message: "60" }]);
    for (let i = 0; i < 12; i++) await send("GET", `/public/signup/${id}/email-status`);
    expect((await send("POST", `/public/signup/${id}/email/resend`)).status).toBe(204);
  });
});

describe("Primeira fatura e pagamento x OpenAPI (RF-CAD-03)", () => {
  const id = "00000000-0000-0000-0000-0000000005b1";
  const accepted = { TERMS: true, DPA: true, PRIVACY: true };
  const versions = { TERMS: 1, DPA: 1, PRIVACY: 1 };
  const pay = (body: unknown, key: string | null = "k1", signup = id) =>
    fetch(`/api/v1/public/signup/${signup}/payment`, { method: "POST", headers: { "Content-Type": "application/json", ...(key ? { "Idempotency-Key": key } : {}) }, body: JSON.stringify(body) });
  beforeEach(() => resetFirstInvoiceMock());

  it("o contrato declara as duas rotas públicas e os campos da fatura", async () => {
    expect(openapi.paths["/public/signup/{signupId}/first-invoice"].get.security).toEqual([]);
    expect(openapi.paths["/public/signup/{signupId}/payment"].post.security).toEqual([]);
    const body = await (await send("GET", `/public/signup/${id}/first-invoice`)).json();
    for (const k of openapi.components.schemas.SignupFirstInvoice.required) expect(body).toHaveProperty(k);
    expect(body.state).toBe("AWAITING");
  });

  it("erros: 404 desconhecido, 409 e-mail pendente, 500", async () => {
    expect((await send("GET", "/public/signup/00000000-0000-0000-0000-00000000dead/first-invoice")).status).toBe(404);
    const pending = await send("GET", "/public/signup/00000000-0000-0000-0000-0000000005b4/first-invoice");
    expect([pending.status, (await pending.json()).code]).toEqual([409, "SIGNUP_EMAIL_PENDING"]);
    expect((await send("GET", "/public/signup/00000000-0000-0000-0000-0000000005b6/first-invoice")).status).toBe(500);
  });

  it("pagamento exige os três aceites e a chave; devolve o link, e a organização só nasce com o pagamento aprovado no simulador", async () => {
    const bad = await pay({ accepted: { TERMS: true } }, null);
    expect(bad.status).toBe(400);
    const fields = (await bad.json()).fields.map((f: { field: string }) => f.field);
    expect(fields).toEqual(expect.arrayContaining(["Idempotency-Key", "accepted.DPA", "accepted.PRIVACY"]));
    const started = await (await pay({ accepted, versions })).json();
    expect(started).toEqual({ status: "PENDING", checkoutUrl: "/simulador/pagamento/demo" });
    for (const k of openapi.components.schemas.SignupPaymentResult.required) expect(started).toHaveProperty(k);
    const act = (action: string) => fetch("/api/v1/simulator/checkouts/demo/actions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action }) });
    const read = async () => (await (await send("GET", `/public/signup/${id}/first-invoice`)).json()) as { state: string; result: string | null; boleto: unknown };
    await act("REFUSE");
    expect(await read()).toMatchObject({ state: "AWAITING", result: "NOT_COMPLETED" });
    await pay({ accepted, versions });
    await act("BOLETO");
    expect((await read()).boleto).toMatchObject({ dueOn: "2026-12-11" });
    await act("APPROVE");
    expect(await read()).toMatchObject({ state: "ACTIVE", result: "PAID" });
    expect(await (await pay({ accepted, versions })).json()).toMatchObject({ status: "PAID" });
  });

  it("#1199: 409 do CPF ou CNPJ até confirmar, e 422 do cupom até a consulta mostrar o motivo e o total cheio", async () => {
    const coupon = "00000000-0000-0000-0000-0000000005b2";
    const read = async () => (await send("GET", `/public/signup/${coupon}/first-invoice`)).json();
    expect(await read()).toMatchObject({ totalCents: 12000, couponReason: null });
    Object.assign(firstInvoiceMock, { duplicate: true, couponLost: "EXHAUSTED" });
    const duplicate = await pay({ accepted, versions }, "k1", coupon);
    expect([duplicate.status, (await duplicate.json()).code]).toEqual([409, "SIGNUP_DOCUMENT_EXISTS"]);
    const lost = await pay({ accepted, versions, confirmDuplicate: true }, "k2", coupon);
    expect([lost.status, await lost.json()]).toMatchObject([422, { code: "COUPON_INVALID", fields: [{ field: "couponCode", message: "EXHAUSTED" }] }]);
    expect(await read()).toMatchObject({ totalCents: 15000, discount: null, couponReason: "EXHAUSTED" });
    expect((await pay({ accepted, versions }, "k3", coupon)).status).toBe(200);
  });
});
