import { longDate, methodRows, onlyMethod, registrarRows } from "./receiptRows";

const m = (method: string, count: number, totalCents: number, refundedCents = 0) => ({ method, count, totalCents, refundedCents });

describe("receiptRows (RF-COB-08, D2)", () => {
  it("soma crédito e débito em Cartão pelo portal, ordena como o canvas e monta o Total", () => {
    const { rows, total } = methodRows([m("PIX_KEY", 1, 16000), m("DEBIT_CARD", 2, 30000), m("PIX_MP", 3, 100000), m("CREDIT_CARD", 1, 46000), m("CASH", 4, 34000), m("BOLETO", 1, 18000)]);
    expect(rows.map((r) => r.key)).toEqual(["PIX_MP", "CARD", "BOLETO", "CASH", "PIX_KEY"]);
    expect(rows[1]).toEqual({ key: "CARD", count: 3, totalCents: 76000, refundedCents: 0 });
    expect(total).toEqual({ key: "TOTAL", count: 12, totalCents: 244000, refundedCents: 0 });
  });

  it("sem pagamentos o Total é zero", () => {
    expect(methodRows([]).total).toMatchObject({ count: 0, totalCents: 0 });
  });

  it("lançadores do maior valor ao menor; sem lançador fica com id nulo", () => {
    const rows = registrarRows([
      { registeredBy: { id: "c", name: "Carla" }, count: 2, totalCents: 5600, byMethod: [] },
      { registeredBy: null, count: 14, totalCents: 25720, byMethod: [] },
    ]);
    expect(rows.map((r) => r.id)).toEqual([null, "c"]);
  });

  it("filtrar por um meio refaz os totais com a quebra de cada lançador (issue 112)", () => {
    const ana = { id: "a", name: "Ana" };
    const data = {
      from: "2026-10-20", to: "2026-10-20", today: "2026-10-20", since: "2025-01-01", count: 4, totalCents: 1000, refundedCents: 0, netCents: 1000,
      byMethod: [m("CREDIT_CARD", 1, 300), m("DEBIT_CARD", 1, 200), m("CASH", 2, 500)],
      byRegistrar: [
        { registeredBy: ana, count: 2, totalCents: 500, byMethod: [m("CREDIT_CARD", 1, 300), m("DEBIT_CARD", 1, 200)] },
        { registeredBy: null, count: 2, totalCents: 500, byMethod: [m("CASH", 2, 500)] },
      ],
    };
    const card = onlyMethod(data, "CARD");
    expect(card).toMatchObject({ count: 2, totalCents: 500, byMethod: [m("CREDIT_CARD", 1, 300), m("DEBIT_CARD", 1, 200)] });
    expect(card.byRegistrar).toEqual([{ registeredBy: ana, count: 2, totalCents: 500, byMethod: data.byRegistrar[0].byMethod }]);
  });

  it("soma o devolvido por meio e o filtro refaz o líquido só com o meio escolhido (issue 1265)", () => {
    const byMethod = [m("CREDIT_CARD", 1, 300, 100), m("DEBIT_CARD", 1, 200, 50), m("TRANSFER", 0, 0, 40)];
    expect(methodRows(byMethod).total).toEqual({ key: "TOTAL", count: 2, totalCents: 500, refundedCents: 190 });
    const data = { from: "2026-10-20", to: "2026-10-20", today: "2026-10-20", since: "2025-01-01", count: 2, totalCents: 500, refundedCents: 190, netCents: 310, byMethod, byRegistrar: [] };
    expect(onlyMethod(data, "CARD")).toMatchObject({ count: 2, totalCents: 500, refundedCents: 150, netCents: 350 });
    expect(onlyMethod(data, "TRANSFER")).toMatchObject({ count: 0, totalCents: 0, refundedCents: 40, netCents: -40, byRegistrar: [] });
  });

  it("data por extenso em português, sem -feira", () => {
    expect(longDate("2026-10-08")).toBe("Quinta, 8 de outubro de 2026");
  });
});
