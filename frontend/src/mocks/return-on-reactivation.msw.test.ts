import { blockMockOverdue, setScenarios } from "./handlers";

const json = { "Content-Type": "application/json" };
const send = (method: string, path: string, body?: unknown) => fetch(`/api/v1${path}`, { method, headers: json, body: body === undefined ? undefined : JSON.stringify(body) });
const get = async (path: string) => (await send("GET", path)).json();

// RN-INA-05 (#1276): o simulado diz o que volta antes de registrar e traz a modalidade de volta pelo pagamento, como o servidor.
describe("volta do bloqueio no simulado", () => {
  afterEach(() => setScenarios(false));
  it("a prévia diz quem volta, com o mesmo valor da reativação; registrado o pagamento, a modalidade volta", async () => {
    setScenarios(true); // há mensalidade em atraso
    blockMockOverdue();
    await send("POST", "/auth/login", { email: "ana@exemplo.com", password: "segredo123" });
    const overdue = (await get("/charges?status=OVERDUE&size=100")).items as { id: string; student: { id: string } }[];
    // A primeira cobrança vencida que, paga sozinha, traz uma modalidade de volta.
    let found: { id: string; student: string; row: string; amount: number } | undefined;
    for (const c of overdue) {
      const { returns } = await get(`/charges/return-preview?ids=${c.id}`);
      if (returns.length === 1) {
        found = { id: c.id, student: c.student.id, row: returns[0].modalityRowId, amount: returns[0].amountCents };
        break;
      }
    }
    expect(found).toBeDefined();
    const reactivation = await get(`/students/${found!.student}/reactivation`);
    expect((reactivation.lines as { modalityRowId: string; amountCents: number }[]).find((l) => l.modalityRowId === found!.row)!.amountCents).toBe(found!.amount);

    expect((await send("POST", `/charges/${found!.id}/payments`, { method: "CASH" })).status).toBe(201);
    const rows = (await get(`/students/${found!.student}/enrollment`)).modalities as { id: string; status: string }[];
    expect(rows.find((m) => m.id === found!.row)!.status).toBe("ACTIVE");
  });

  // O mesmo caminho do e2e de bloqueio: o aluno paga a vencida na página do provedor e a modalidade volta.
  it("o portal avisa nas opções do pagamento, e aprovado o pagamento a modalidade volta", async () => {
    setScenarios(true);
    blockMockOverdue();
    const login = (email: string) => send("POST", "/auth/login", { email, password: "segredo123" });
    await login("ana@exemplo.com");
    expect((await send("POST", "/payment-accounts", { nickname: "Matriz" })).status).toBe(201);
    await login("aluno@exemplo.com");
    const open = (await get("/portal/finance")).open as { id: string; studentId: string; situation: string; amountCents: number }[];
    const late = open.find((c) => c.situation === "OVERDUE")!;

    const options = await get(`/portal/payments/options?ids=${late.id}`);
    expect(options.returns).toHaveLength(1);
    expect((await send("POST", "/portal/payments", { id: crypto.randomUUID(), chargeIds: [late.id] })).status).toBe(201);
    expect((await send("POST", "/simulator/checkouts/demo/actions", { action: "APPROVE", method: "PIX" })).status).toBe(200);

    await login("ana@exemplo.com");
    const rows = (await get(`/students/${late.studentId}/enrollment`)).modalities as { id: string; status: string }[];
    expect(rows.find((m) => m.id === options.returns[0].modalityRowId)!.status).toBe("ACTIVE");
  });
});
