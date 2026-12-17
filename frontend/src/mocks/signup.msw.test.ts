import { resetSignupEmailMock } from "./signup";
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
    expect([bad.status, (await bad.json()).code]).toEqual([400, "CONFIRMATION_INVALID"]);
    expect((await send("POST", "/public/signup/email/confirm", { code: "limite" })).status).toBe(429);
    expect((await send("POST", "/public/signup/email/confirm", { code: "erro" })).status).toBe(500);
    const ok = await send("POST", "/public/signup/email/confirm", { code: "valido" });
    expect([ok.status, await ok.json()]).toEqual([200, { signupId: id }]);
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
