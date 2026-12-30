import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";

const openapi = parse(readFileSync(join(process.cwd(), "../docs/openapi.yaml"), "utf8"));
const json = { "Content-Type": "application/json" };
const see = (code: string) => fetch(`/api/v1/public/charges/${code}`);
const start = (code: string) => fetch(`/api/v1/public/charges/${code}/payments`, { method: "POST" });
const approve = () => fetch("/api/v1/simulator/checkouts/demo/actions", { method: "POST", headers: json, body: JSON.stringify({ action: "APPROVE" }) });
const keys = (o: object) => Object.keys(o).sort();
const required = (name: string): string[] => [...openapi.components.schemas[name].required].sort();

// RN-COB-21 (issue 1290): o simulado responde como o contrato, sem sessão.
describe("link de pagamento x OpenAPI", () => {
  it("o contrato declara as duas rotas sem sessão, sem corpo no pedido e sem id interno na resposta", () => {
    const view = openapi.paths["/public/charges/{code}"].get;
    const payment = openapi.paths["/public/charges/{code}/payments"].post;
    expect(view.security).toEqual([]);
    expect(payment.security).toEqual([]);
    expect(payment.requestBody).toBeUndefined();
    expect(Object.keys(view.responses)).toEqual(expect.arrayContaining(["200", "404", "429"]));
    expect(Object.keys(payment.responses)).toEqual(expect.arrayContaining(["201", "403", "404", "409", "422", "429", "503"]));
    const { properties } = openapi.components.schemas.PublicCharge;
    const names = [properties, properties.receipt.properties, properties.pendingBoleto.properties].flatMap((p) => Object.keys(p));
    expect(names.filter((n) => /^id$|Id$|cpf|email|phone|url/i.test(n))).toEqual([]);
  });

  it("cada situação tem exatamente as chaves do contrato; código desconhecido é 404", async () => {
    for (const [code, status] of [["link-aberto", "OPEN"], ["link-pago", "PAID"], ["link-antigo", "CLOSED"], ["link-indisponivel", "UNAVAILABLE"],
      ["link-conferencia", "IN_REVIEW"], ["link-sem-online", "OPEN"], ["link-boleto", "OPEN"]]) {
      const res = await see(code);
      expect(res.status, code).toBe(200);
      const body = await res.json();
      expect(keys(body), code).toEqual(required("PublicCharge"));
      expect(body.status, code).toBe(status);
    }
    expect(keys((await (await see("link-pago")).json()).receipt)).toEqual([...openapi.components.schemas.PublicCharge.properties.receipt.required].sort());
    expect((await see("outro")).status).toBe(404);
  });

  it("o pagamento aprovado na página simulada deixa a cobrança paga", async () => {
    const res = await start("link-aberto");
    expect(res.status).toBe(201);
    expect(keys(await res.json())).toEqual(required("PublicChargePayment"));
    expect((await approve()).status).toBe(200);
    const after = await (await see("link-aberto")).json();
    expect(after).toMatchObject({ status: "PAID", online: false, receipt: { number: 7 } });
    expect((await start("link-aberto")).status).toBe(409);
  });

  it.each([["outro", 404, "NOT_FOUND"], ["link-pago", 409, "CHARGE_NOT_PAYABLE"], ["link-indisponivel", 503, "PAYMENT_UNAVAILABLE"],
    ["link-sem-online", 422, "PAYMENT_ACCOUNT_NOT_CONNECTED"]])("iniciar em %s responde %i %s", async (code, status, error) => {
    const res = await start(code);
    expect(res.status).toBe(status);
    expect(((await res.json()) as { code: string }).code).toBe(error);
  });
});
