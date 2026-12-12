import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";

const openapi = parse(readFileSync(join(process.cwd(), "../docs/openapi.yaml"), "utf8"));
const json = { "Content-Type": "application/json" };
const send = (method: string, path: string, body?: unknown) => fetch(`/api/v1${path}`, { method, headers: json, body: body === undefined ? undefined : JSON.stringify(body) });
const login = (email: string) => send("POST", "/auth/login", { email, password: "segredo123" });
const CENTRO = "00000000-0000-0000-0000-000000000021";
const CHILD_TWO = "00000000-0000-0000-0000-000000000703";
const SECOND = "00000000-0000-0000-0000-0000000007c1";
const THIRD = "00000000-0000-0000-0000-0000000007c3";
const keys = (o: object) => Object.keys(o).sort();
const required = (name: string): string[] => [...openapi.components.schemas[name].required].sort();
const pay = (id: string | null, chargeIds: string[], method: string | null, cardToken?: string) => send("POST", "/portal/payments", { id, chargeIds, method, cardToken });
const CARD_OK = "sim-card-4242-00000000-0000-4000-8000-000000000001";
const code = async (res: Response) => ((await res.json()) as { code: string; fields: { field: string }[] });

// RF-PAG-02 e RN-COB-21 (issue 98): o simulado responde como o contrato, com o pagamento online fora por padrão (unidade não conectada).
describe("pagamento pelo portal x OpenAPI", () => {
  afterEach(() => vi.useRealTimers());

  it("o contrato declara as três rotas com os erros e sem taxa, boleto nem dado de cartão", () => {
    expect(Object.keys(openapi.paths["/portal/payments/options"].get.responses)).toEqual(expect.arrayContaining(["200", "401", "403", "404", "409", "422"]));
    expect(Object.keys(openapi.paths["/portal/payments"].post.responses)).toEqual(expect.arrayContaining(["201", "400", "401", "403", "404", "409", "422", "503"]));
    expect(Object.keys(openapi.paths["/portal/payments/{id}"].get.responses)).toEqual(expect.arrayContaining(["200", "401", "403", "404"]));
    expect(Object.keys(openapi.paths["/portal/charges/{id}"].get.responses)).toEqual(expect.arrayContaining(["200", "401", "403", "404"]));
    expect(openapi.components.schemas.PaymentOptions.properties.methods.items.enum).toEqual(["PIX", "CREDIT_CARD", "DEBIT_CARD"]);
    expect(required("PaymentStart")).toEqual(["chargeIds", "id", "method"]);
    expect(JSON.stringify(openapi.components.schemas.PaymentStart)).not.toMatch(/amount|fee|BOLETO/i);
    expect(JSON.stringify(openapi.components.schemas.PaymentStarted)).not.toMatch(/providerId|cardNumber|cvv/i);
  });

  it("sem sessão 401; gestão 403", async () => {
    expect((await send("GET", `/portal/payments/options?ids=${SECOND}`)).status).toBe(401);
    expect((await pay(crypto.randomUUID(), [SECOND], "PIX")).status).toBe(401);
    expect((await send("GET", `/portal/charges/${SECOND}`)).status).toBe(401);
    expect((await send("GET", `/portal/payments/${SECOND}`)).status).toBe(401);
    await login("ana@exemplo.com");
    expect((await send("GET", `/portal/payments/options?ids=${SECOND}`)).status).toBe(403);
    expect((await pay(crypto.randomUUID(), [SECOND], "PIX")).status).toBe(403);
    expect((await send("GET", `/portal/charges/${SECOND}`)).status).toBe(403);
    expect((await send("GET", `/portal/payments/${SECOND}`)).status).toBe(403);
  });

  it("unidade não conectada: online falso, sem meios, total da soma; iniciar dá 422 PAYMENT_ACCOUNT_NOT_CONNECTED", async () => {
    await login("familia@exemplo.com");
    const res = await send("GET", `/portal/payments/options?ids=${SECOND},${THIRD}`);
    expect(res.status).toBe(200);
    const o = await res.json();
    expect(keys(o)).toEqual(required("PaymentOptions"));
    expect(o).toMatchObject({ online: false, methods: [], totalCents: 8000, unit: { id: CENTRO } });
    for (const c of o.charges) expect(keys(c)).toEqual([...openapi.components.schemas.PaymentOptions.properties.charges.items.required].sort());
    expect(o.charges[0]).toMatchObject({ chargeId: SECOND, studentId: CHILD_TWO, studentName: "Filho Fictício Dois", amountCents: 5000 });
    const off = await pay(crypto.randomUUID(), [SECOND], "PIX");
    expect(off.status).toBe(422);
    expect((await code(off)).code).toBe("PAYMENT_ACCOUNT_NOT_CONNECTED");
  });

  it("link do e-mail: aberta com canPay, paga com recibo, desconhecida 404", async () => {
    await login("familia@exemplo.com");
    const open = await (await send("GET", `/portal/charges/${SECOND}`)).json();
    expect(keys(open)).toEqual(required("PortalChargeLink"));
    expect(open).toMatchObject({ id: SECOND, studentId: CHILD_TWO, status: "OPEN", canPay: true, receipt: null });
    const history = (await (await send("GET", `/portal/finance?studentId=${CHILD_TWO}`)).json()).history as { id: string; receipt: { code: string } }[];
    const paid = await (await send("GET", `/portal/charges/${history[0].id}`)).json();
    expect(paid).toMatchObject({ studentId: CHILD_TWO, status: "PAID", canPay: false, receipt: { code: history[0].receipt.code } });
    expect((await send("GET", `/portal/charges/${crypto.randomUUID()}`)).status).toBe(404);
  });

  it("unidade conectada: Pix, crédito e débito; inicia uma vez pelo id; entradas inválidas 400 e 422; em conferência 409", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-08T12:00:00Z"));
    await login("ana@exemplo.com");
    expect((await send("POST", `/units/${CENTRO}/payment-connection`)).status).toBe(200);
    await login("familia@exemplo.com");
    const o = await (await send("GET", `/portal/payments/options?ids=${SECOND},${THIRD}`)).json();
    expect(o).toMatchObject({ online: true, methods: ["PIX", "CREDIT_CARD", "DEBIT_CARD"], totalCents: 8000 });

    const id = crypto.randomUUID();
    const first = await pay(id, [SECOND, THIRD], "PIX");
    expect(first.status).toBe(201);
    const started = await first.json();
    expect(keys(started)).toEqual(required("PaymentStarted"));
    expect(started).toEqual({ id, status: "CREATED", method: "PIX", amountCents: 8000, pixCode: `SIMULADOR-PIX-${id}`, expiresAt: "2026-12-08T12:30:00.000Z", paidAt: null, timezone: null, receipts: [] });
    expect(await (await pay(id, [SECOND, THIRD], "PIX")).json()).toEqual(started);

    // Issue 99: a situação devolve a tentativa; cartão sem código nem validade; id desconhecido 404.
    const status = await send("GET", `/portal/payments/${id}`);
    expect(status.status).toBe(200);
    expect(await status.json()).toEqual(started);
    expect((await send("GET", `/portal/payments/${crypto.randomUUID()}`)).status).toBe(404);
    const card = await (await pay(crypto.randomUUID(), [SECOND], "CREDIT_CARD", CARD_OK)).json();
    expect(card).toMatchObject({ method: "CREDIT_CARD", status: "APPROVED", pixCode: null, expiresAt: null });
    // Issue 102 (CA8): a aprovada traz data e hora, fuso da unidade e um recibo por cobrança, no formato do contrato.
    expect(keys(card)).toEqual(required("PaymentStarted"));
    expect(card).toMatchObject({ paidAt: "2026-12-08T12:00:00.000Z", timezone: "America/Sao_Paulo" });
    expect(card.receipts).toHaveLength(1);
    expect(keys(card.receipts[0])).toEqual([...openapi.components.schemas.PaymentStarted.properties.receipts.items.required].sort());
    expect(card.receipts[0]).toMatchObject({ chargeId: SECOND });

    // Issue 100 (CA6): o cartão exige cardToken (até 200); o Pix não leva; final 0002 é recusado, os outros aprovados, e o mesmo id repete.
    expect(openapi.components.schemas.PaymentStart.properties.cardToken).toMatchObject({ type: "string", maxLength: 200 });
    const tokenCases: [string, string | undefined][] = [["CREDIT_CARD", undefined], ["DEBIT_CARD", " "], ["CREDIT_CARD", "x".repeat(201)], ["PIX", CARD_OK]];
    for (const [method, token] of tokenCases) {
      const res = await pay(crypto.randomUUID(), [SECOND], method, token);
      expect(res.status).toBe(400);
      expect((await code(res)).fields[0].field).toBe("cardToken");
    }
    const refusedId = crypto.randomUUID();
    const refused = await (await pay(refusedId, [SECOND, THIRD], "DEBIT_CARD", "sim-card-0002-x")).json();
    expect(keys(refused)).toEqual(required("PaymentStarted"));
    expect(refused).toEqual({ id: refusedId, status: "REFUSED", method: "DEBIT_CARD", amountCents: 8000, pixCode: null, expiresAt: null, paidAt: null, timezone: null, receipts: [] });
    expect(await (await pay(refusedId, [SECOND, THIRD], "DEBIT_CARD", "sim-card-0002-x")).json()).toEqual(refused);
    expect((await (await pay(crypto.randomUUID(), [SECOND], "DEBIT_CARD", "sim-card-1111-y")).json()).status).toBe("APPROVED");

    for (const [body, field] of [[pay(crypto.randomUUID(), [SECOND], "BOLETO"), "method"], [pay(crypto.randomUUID(), [SECOND], null), "method"], [pay(null, [SECOND], "PIX"), "id"]] as const) {
      const res = await body;
      expect(res.status).toBe(400);
      expect((await code(res)).fields[0].field).toBe(field);
    }
    for (const ids of [[], [SECOND, SECOND]]) {
      const res = await pay(crypto.randomUUID(), ids, "PIX");
      expect(res.status).toBe(422);
      expect((await code(res)).fields[0].field).toBe("chargeIds");
    }
    expect((await send("GET", "/portal/payments/options?ids=")).status).toBe(422);
    expect((await send("GET", `/portal/payments/options?ids=${crypto.randomUUID()}`)).status).toBe(404);

    const body = `--x\nContent-Disposition: form-data; name="chargeIds"\n\n${SECOND}\n--x\nContent-Disposition: form-data; name="file"; filename="c"\nContent-Type: image/png\n\nabc\n--x--\n`;
    expect((await fetch("/api/v1/portal/charges/proof", { method: "POST", headers: { "Content-Type": "multipart/form-data; boundary=x" }, body })).status).toBe(201);
    const review = await send("GET", `/portal/payments/options?ids=${SECOND}`);
    expect(review.status).toBe(409);
    expect((await code(review)).code).toBe("CHARGE_NOT_PAYABLE");
    expect((await pay(crypto.randomUUID(), [SECOND], "PIX")).status).toBe(409);
    expect(await (await send("GET", `/portal/charges/${SECOND}`)).json()).toMatchObject({ status: "IN_REVIEW", canPay: false });
  });
});
