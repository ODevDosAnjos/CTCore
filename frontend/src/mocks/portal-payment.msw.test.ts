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
const pay = (id: string | null, chargeIds: string[]) => send("POST", "/portal/payments", { id, chargeIds });
const action = (body: object) => send("POST", "/simulator/checkouts/demo/actions", body);
const code = async (res: Response) => ((await res.json()) as { code: string; fields: { field: string }[] });

// RF-PAG-02 e RN-COB-21 (issue 98): o simulado responde como o contrato, com o pagamento online fora por padrão (unidade não conectada).
describe("pagamento pelo portal x OpenAPI", () => {
  afterEach(() => vi.useRealTimers());

  it("o contrato declara as três rotas com os erros e sem taxa nem dado de cartão", () => {
    expect(Object.keys(openapi.paths["/portal/payments/options"].get.responses)).toEqual(expect.arrayContaining(["200", "401", "403", "404", "409", "422"]));
    expect(Object.keys(openapi.paths["/portal/payments"].post.responses)).toEqual(expect.arrayContaining(["201", "400", "401", "403", "404", "409", "422", "503"]));
    expect(Object.keys(openapi.paths["/portal/payments/{id}"].get.responses)).toEqual(expect.arrayContaining(["200", "401", "403", "404"]));
    expect(Object.keys(openapi.paths["/portal/charges/{id}"].get.responses)).toEqual(expect.arrayContaining(["200", "401", "403", "404"]));
    expect(required("PaymentStart")).toEqual(["chargeIds", "id"]);
    expect(JSON.stringify(openapi.components.schemas.PaymentStart)).not.toMatch(/amount|fee|method|card/i);
    expect(JSON.stringify(openapi.components.schemas.PaymentStarted)).not.toMatch(/providerId|cardNumber|cvv/i);
  });

  it("sem sessão 401; gestão 403", async () => {
    expect((await send("GET", `/portal/payments/options?ids=${SECOND}`)).status).toBe(401);
    expect((await pay(crypto.randomUUID(), [SECOND])).status).toBe(401);
    expect((await send("GET", `/portal/charges/${SECOND}`)).status).toBe(401);
    expect((await send("GET", `/portal/payments/${SECOND}`)).status).toBe(401);
    await login("ana@exemplo.com");
    expect((await send("GET", `/portal/payments/options?ids=${SECOND}`)).status).toBe(403);
    expect((await pay(crypto.randomUUID(), [SECOND])).status).toBe(403);
    expect((await send("GET", `/portal/charges/${SECOND}`)).status).toBe(403);
    expect((await send("GET", `/portal/payments/${SECOND}`)).status).toBe(403);
  });

  it("unidade não conectada: online falso, total da soma; iniciar dá 422 PAYMENT_ACCOUNT_NOT_CONNECTED", async () => {
    await login("familia@exemplo.com");
    const res = await send("GET", `/portal/payments/options?ids=${SECOND},${THIRD}`);
    expect(res.status).toBe(200);
    const o = await res.json();
    expect(keys(o)).toEqual(required("PaymentOptions"));
    expect(o).toMatchObject({ online: false, pendingBoleto: null, totalCents: 8000, unit: { id: CENTRO } });
    for (const c of o.charges) expect(keys(c)).toEqual([...openapi.components.schemas.PaymentOptions.properties.charges.items.required].sort());
    expect(o.charges[0]).toMatchObject({ chargeId: SECOND, studentId: CHILD_TWO, studentName: "Filho Fictício Dois", amountCents: 5000 });
    const off = await pay(crypto.randomUUID(), [SECOND]);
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

  it("unidade conectada: grava a tentativa e devolve o link; só o simulador aprova; repetir o id devolve a mesma", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-08T12:00:00Z"));
    await login("ana@exemplo.com");
    expect((await send("POST", "/payment-accounts", { nickname: "Matriz" })).status).toBe(201);
    await login("familia@exemplo.com");
    const o = await (await send("GET", `/portal/payments/options?ids=${SECOND},${THIRD}`)).json();
    expect(o).toMatchObject({ online: true, totalCents: 8000 });

    const id = crypto.randomUUID();
    const first = await pay(id, [SECOND, THIRD]);
    expect(first.status).toBe(201);
    const started = await first.json();
    expect(keys(started)).toEqual(required("PaymentStarted"));
    expect(started).toEqual({ id, status: "CREATED", result: "WAITING", method: null, amountCents: 8000, checkoutUrl: "/simulador/pagamento/demo", expiresAt: "2026-12-08T12:15:00.000Z", boleto: null, paidAt: null, timezone: null, receipts: [] });
    expect(await (await pay(id, [SECOND, THIRD])).json()).toEqual(started);
    expect((await send("GET", `/portal/payments/${crypto.randomUUID()}`)).status).toBe(404);

    // CA11: boleto gerado não paga; a cobrança segue aberta, com o vencimento.
    expect((await action({ action: "BOLETO" })).status).toBe(200);
    const boleto = (await (await send("GET", `/portal/payments/options?ids=${SECOND}`)).json()).pendingBoleto;
    expect(keys(boleto)).toEqual(required("PendingBoleto"));
    expect(await (await send("GET", `/portal/payments/${id}`)).json()).toMatchObject({ status: "CREATED", result: "WAITING", boleto });

    await action({ action: "APPROVE", method: "PIX" });
    const paid = await (await send("GET", `/portal/payments/${id}`)).json();
    expect(keys(paid)).toEqual(required("PaymentStarted"));
    expect(paid).toMatchObject({ status: "APPROVED", result: "PAID", method: "PIX", paidAt: "2026-12-08T12:00:00.000Z", timezone: "America/Sao_Paulo" });
    expect(paid.receipts).toHaveLength(2);
    expect(keys(paid.receipts[0])).toEqual([...openapi.components.schemas.PaymentStarted.properties.receipts.items.required].sort());
    expect((await send("GET", `/portal/payments/options?ids=${SECOND}`)).status).toBe(409);
  });

  // Issue 1187: os três casos do contrato que a volta e a lista precisam conhecer.
  describe("dinheiro que não deu baixa, voltou ou não vale mais", () => {
    const read = async (id: string) => (await send("GET", `/portal/payments/${id}`)).json();
    const listed = async (id: string) => ((await (await send("GET", "/portal/finance?scope=FAMILY")).json()).open as { id: string }[]).find((c) => c.id === id);
    const start = async (ids: string[]) => {
      const id = crypto.randomUUID();
      expect((await pay(id, ids)).status).toBe(201);
      return id;
    };
    const proof = (id: string) =>
      fetch("/api/v1/portal/charges/proof", {
        method: "POST",
        headers: { "Content-Type": "multipart/form-data; boundary=x" },
        body: `--x\nContent-Disposition: form-data; name="chargeIds"\n\n${id}\n--x\nContent-Disposition: form-data; name="file"; filename="c"\nContent-Type: image/png\n\nabc\n--x--\n`,
      });
    beforeEach(async () => {
      await login("ana@exemplo.com");
      expect((await send("POST", "/payment-accounts", { nickname: "Matriz" })).status).toBe(201);
      await login("familia@exemplo.com");
    });

    it("uma das cobranças deixa de estar aberta antes da aprovação: UNDER_REVIEW com o recibo da outra, e a lista avisa", async () => {
      const id = await start([SECOND, THIRD]);
      expect(await listed(SECOND)).toMatchObject({ paymentUnderReview: false });
      expect((await proof(SECOND)).status).toBe(201);
      await action({ action: "APPROVE", method: "PIX" });
      const got = await read(id);
      expect(keys(got)).toEqual(required("PaymentStarted"));
      expect(openapi.components.schemas.PaymentStarted.properties.result.enum).toContain(got.result);
      expect(got).toMatchObject({ status: "APPROVED", result: "UNDER_REVIEW", receipts: [{ chargeId: THIRD }] });
      expect(await listed(SECOND)).toMatchObject({ situation: "IN_REVIEW", paymentUnderReview: true });
    });

    it("nenhuma recebe baixa: UNDER_REVIEW sem recibo; pago em dobro no mesmo link, com o recibo do primeiro", async () => {
      const none = await start([SECOND]);
      expect((await proof(SECOND)).status).toBe(201);
      await action({ action: "APPROVE", method: "PIX" });
      expect(await read(none)).toMatchObject({ result: "UNDER_REVIEW", paidAt: null, receipts: [] });

      const twice = await start([THIRD]);
      await action({ action: "APPROVE", method: "PIX" });
      expect(await read(twice)).toMatchObject({ result: "PAID" });
      await action({ action: "APPROVE", method: "CREDIT_CARD" });
      expect(await read(twice)).toMatchObject({ result: "UNDER_REVIEW", receipts: [{ chargeId: THIRD }] });
    });

    it("devolvido no provedor: REFUNDED, sem recibo", async () => {
      const id = await start([THIRD]);
      await action({ action: "APPROVE", method: "PIX" });
      const { payments } = (await (await send("GET", "/simulator/checkouts/demo")).json()) as { payments: { id: string }[] };
      await action({ action: "REFUND", paymentId: payments[0].id });
      expect(await read(id)).toMatchObject({ status: "REFUNDED", result: "REFUNDED", paidAt: null, receipts: [] });
    });

    it("boleto de duas cobranças em que uma foi paga por outro link: outdated e sem endereço nas três leituras", async () => {
      const id = await start([SECOND, THIRD]);
      await action({ action: "BOLETO" });
      expect(await listed(THIRD)).toMatchObject({ boleto: { outdated: false } });
      await start([SECOND]);
      await action({ action: "APPROVE", method: "PIX" });
      const outdated = { dueOn: "2026-12-11", url: null, outdated: true };
      expect(await listed(THIRD)).toMatchObject({ boleto: outdated });
      const { pendingBoleto } = await (await send("GET", `/portal/payments/options?ids=${THIRD}`)).json();
      expect(pendingBoleto).toEqual(outdated);
      expect(keys(pendingBoleto)).toEqual(required("PendingBoleto"));
      expect(await read(id)).toMatchObject({ status: "CREATED", checkoutUrl: null, boleto: outdated });
    });
  });

  it("entradas inválidas 400 e 422; desconhecida 404; em conferência 409", async () => {
    await login("ana@exemplo.com");
    expect((await send("POST", "/payment-accounts", { nickname: "Matriz" })).status).toBe(201);
    await login("familia@exemplo.com");
    const bad = await pay(null, [SECOND]);
    expect(bad.status).toBe(400);
    expect((await code(bad)).fields[0].field).toBe("id");
    for (const ids of [[], [SECOND, SECOND]]) {
      const res = await pay(crypto.randomUUID(), ids);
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
    expect((await pay(crypto.randomUUID(), [SECOND])).status).toBe(409);
    expect(await (await send("GET", `/portal/charges/${SECOND}`)).json()).toMatchObject({ status: "IN_REVIEW", canPay: false });
  });
});
