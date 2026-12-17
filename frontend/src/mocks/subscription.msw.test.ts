import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import { setMockSubscriptionStatus } from "./handlers";

const openapi = parse(readFileSync(join(process.cwd(), "../docs/openapi.yaml"), "utf8"));
const json = { "Content-Type": "application/json" };
const login = async (email: string, linkId?: string) => {
  await fetch("/api/v1/auth/login", { method: "POST", headers: json, body: JSON.stringify({ email, password: "segredo123" }) });
  if (linkId) await fetch("/api/v1/auth/session/link", { method: "PUT", headers: json, body: JSON.stringify({ linkId }) });
};
const send = (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) =>
  fetch(`/api/v1${path}`, { method, headers: { ...json, ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
const OPEN_INVOICE = "00000000-0000-0000-0000-000000000a02";
const ADMIN_LINK = "00000000-0000-0000-0000-000000000011"; // varios@exemplo.com: Administrador da Academia Alfa

describe("assinatura x OpenAPI (issue 127, RN-ASS-06, 09, 10)", () => {
  it("o contrato declara as quatro rotas e os campos que o simulado devolve", () => {
    expect(Object.keys(openapi.paths["/subscription"])).toEqual(["get"]);
    expect(Object.keys(openapi.paths["/subscription/card"])).toEqual(["put"]);
    expect(Object.keys(openapi.paths["/subscription/billing"])).toEqual(["put"]);
    expect(Object.keys(openapi.paths["/subscription/card"].put.responses)).toEqual(expect.arrayContaining(["200", "400", "403", "404", "503"]));
    expect(Object.keys(openapi.paths["/subscription/billing"].put.responses)).toEqual(expect.arrayContaining(["200", "400", "403", "404"]));
    expect(Object.keys(openapi.paths["/subscription/invoices"])).toEqual(["get"]);
    expect(Object.keys(openapi.paths["/subscription/invoices/{id}/payments"].post.responses)).toEqual(expect.arrayContaining(["200", "400", "403", "404", "409", "503"]));
    expect(Object.keys(openapi.paths["/subscription/cancel"].post.responses)).toEqual(expect.arrayContaining(["200", "400", "403", "409"]));
  });

  it("o Coordenador lê a assinatura inteira e as faturas, no formato do contrato", async () => {
    await login("ana@exemplo.com");
    const subscription = await (await send("GET", "/subscription")).json();
    expect(Object.keys(subscription).sort()).toEqual(Object.keys(openapi.components.schemas.Subscription.properties).sort());
    expect(subscription).toMatchObject({ status: "ACTIVE", notice: null, seatsNow: 2, seatsPeak: 3, exportDays: 30, card: { saved: false, renewAutomatically: false } });
    expect(subscription.seatList).toHaveLength(subscription.seatsNow);
    expect(Object.keys(subscription.seatList[0]).sort()).toEqual([...openapi.components.schemas.SubscriptionSeat.required].sort());
    expect(Object.keys(subscription.billing).sort()).toEqual([...openapi.components.schemas.SubscriptionBilling.required].sort());
    expect(Object.keys(subscription.card).sort()).toEqual([...openapi.components.schemas.SubscriptionCard.required].sort());
    expect(Object.keys(subscription.nextInvoice).sort()).toEqual([...openapi.components.schemas.SubscriptionForecast.required].sort());
    const invoices = await (await send("GET", "/subscription/invoices")).json();
    expect(invoices).toHaveLength(2);
    expect(Object.keys(invoices[0]).sort()).toEqual(Object.keys(openapi.components.schemas.SubscriptionInvoice.properties).sort());
    expect(invoices[0].totalCents).toBe(invoices[0].baseCents + invoices[0].seatsCents - invoices[0].discountCents);
  });

  it("o Administrador lê só a situação e o aviso e não vê faturas, paga nem cancela", async () => {
    await login("varios@exemplo.com", ADMIN_LINK);
    expect(await (await send("GET", "/subscription")).json()).toEqual({ status: "ACTIVE", notice: null });
    expect((await send("GET", "/subscription/invoices")).status).toBe(403);
    expect((await send("POST", `/subscription/invoices/${OPEN_INVOICE}/payments`, { method: "PIX" }, { "Idempotency-Key": "k" })).status).toBe(403);
    expect((await send("POST", "/subscription/cancel", { confirmation: "CANCELAR" }, { "X-Reauth-Token": "t" })).status).toBe(403);
  });

  it("paga: exige a chave, valida o método, Pix fica pendente, cartão recusado mantém aberta e cartão aprovado quita", async () => {
    await login("ana@exemplo.com");
    const pay = (body: unknown, key: string | null = "k1") => send("POST", `/subscription/invoices/${OPEN_INVOICE}/payments`, body, key ? { "Idempotency-Key": key } : {});
    expect((await pay({ method: "PIX" }, null)).status).toBe(400);
    expect((await pay({ method: "CASH" })).status).toBe(400);
    expect((await pay({ method: "CREDIT_CARD" })).status).toBe(400);
    expect(await (await pay({ method: "PIX" })).json()).toEqual({ status: "PENDING", pixCode: "SIMULADOR-PIX-00000000" });
    expect(await (await pay({ method: "CREDIT_CARD", cardToken: "sim-card-0002-x" })).json()).toEqual({ status: "REFUSED", pixCode: null });
    expect(await (await pay({ method: "CREDIT_CARD", cardToken: "sim-card-4242-x", renewAutomatically: true })).json()).toEqual({ status: "PAID", pixCode: null });
    expect(await (await pay({ method: "PIX" }, "k2")).json()).toEqual({ status: "PAID", pixCode: null });
    expect((await send("POST", "/subscription/invoices/00000000-0000-0000-0000-00000000ffff/payments", { method: "PIX" }, { "Idempotency-Key": "k" })).status).toBe(404);
  });

  it("troca o cartão (token obrigatório) e grava os dados de cobrança com validação; o Administrador recebe 403 nas duas", async () => {
    await login("ana@exemplo.com");
    expect((await send("PUT", "/subscription/card", { cardToken: " " })).status).toBe(400);
    expect(await (await send("PUT", "/subscription/card", { cardToken: "sim-card-4242-x" })).json()).toEqual({ saved: true, renewAutomatically: true });
    expect((await (await send("GET", "/subscription")).json()).card).toEqual({ saved: true, renewAutomatically: true });
    for (const [body, field] of [[{ holderDocument: "123" }, "holderDocument"], [{ billingEmail: "sem-arroba" }, "billingEmail"], [{ holderName: "x".repeat(161) }, "holderName"]] as const) {
      const res = await send("PUT", "/subscription/billing", body);
      expect(res.status).toBe(400);
      expect((await res.json()).fields.map((f: { field: string }) => f.field)).toContain(field);
    }
    expect(await (await send("PUT", "/subscription/billing", { holderName: " Dojo ", holderDocument: "11.222.333/0001-81", billingEmail: "a@exemplo.com" })).json()).toEqual({ holderName: "Dojo", holderDocument: "11222333000181", billingEmail: "a@exemplo.com" });
    expect(await (await send("PUT", "/subscription/billing", {})).json()).toEqual({ holderName: null, holderDocument: null, billingEmail: null });
    await login("varios@exemplo.com", ADMIN_LINK);
    expect((await send("PUT", "/subscription/card", { cardToken: "x" })).status).toBe(403);
    expect((await send("PUT", "/subscription/billing", {})).status).toBe(403);
  });

  it("cancela com o token e a palavra, uma vez só, e devolve as datas", async () => {
    await login("ana@exemplo.com");
    expect((await send("POST", "/subscription/cancel", { confirmation: "CANCELAR" })).status).toBe(403);
    expect((await send("POST", "/subscription/cancel", { confirmation: "talvez" }, { "X-Reauth-Token": "t" })).status).toBe(400);
    const done = await send("POST", "/subscription/cancel", { confirmation: " cancelar " }, { "X-Reauth-Token": "t" });
    expect(done.status).toBe(200);
    expect(Object.keys(await done.json()).sort()).toEqual([...openapi.components.schemas.SubscriptionCancellation.required].sort());
    expect((await send("POST", "/subscription/cancel", { confirmation: "CANCELAR" }, { "X-Reauth-Token": "t" })).status).toBe(409);
    expect((await (await send("GET", "/subscription")).json()).status).toBe("CANCEL_SCHEDULED");
  });
});

describe("somente leitura no mock (RF-ASS-05)", () => {
  afterEach(() => setMockSubscriptionStatus("ACTIVE"));

  it("escrita da gestão volta 403 SUBSCRIPTION_READ_ONLY; GET, /subscription e /auth seguem livres", async () => {
    await login("ana@exemplo.com");
    setMockSubscriptionStatus("READ_ONLY");
    const blocked = await send("POST", "/units", {});
    expect(blocked.status).toBe(403);
    expect((await blocked.json()).code).toBe("SUBSCRIPTION_READ_ONLY");
    expect((await send("GET", "/units")).status).not.toBe(403);
    expect((await send("PUT", "/subscription/billing", { holderName: "A", holderDocument: null, billingEmail: null })).status).not.toBe(403);
    expect((await send("PUT", "/auth/session/link", { linkId: "x" })).status).not.toBe(403);
  });
});
