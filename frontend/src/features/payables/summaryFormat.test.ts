import { isQuiet, monthLabel, monthOptions, signedMoney, validMonth } from "./summaryFormat";
import type { MonthTotals } from "./types";

const totals = (over: Partial<MonthTotals> = {}): MonthTotals => ({
  month: "2026-12", receivedCents: 0, receivedCount: 0, paidCents: 0, paidCount: 0, paidByCategory: [], resultCents: 0, toPayCents: 0, toPayCount: 0, toConfirmCount: 0, ...over,
});

describe("summaryFormat (RF-CPG-03)", () => {
  it("só aceita o mês no formato AAAA-MM", () => {
    expect(validMonth("2026-12")).toBe("2026-12");
    for (const bad of ["", "dezembro", "2026-13", "2026-00", "2026-1", "26-12"]) expect(validMonth(bad)).toBe("");
  });

  it("nomeia o mês em português com a inicial maiúscula", () => {
    expect(monthLabel("2026-12")).toBe("Dezembro de 2026");
    expect(monthLabel("2027-03")).toBe("Março de 2027");
  });

  it("lista os meses do corrente até a criação, do mais novo ao mais antigo, passando pela virada do ano", () => {
    expect(monthOptions("2026-11", "2027-02")).toEqual(["2027-02", "2027-01", "2026-12", "2026-11"]);
    expect(monthOptions("2026-12", "2026-12")).toEqual(["2026-12"]);
    expect(monthOptions("2027-01", "2026-12")).toEqual([]);
  });

  it("dinheiro com sinal para o resultado negativo", () => {
    expect(signedMoney(150000)).toBe("R$ 1.500,00");
    expect(signedMoney(-150050)).toBe("-R$ 1.500,50");
    expect(signedMoney(0)).toBe("R$ 0,00");
  });

  it("sem movimento só quando nada se moveu no mês nem no anterior", () => {
    expect(isQuiet(totals(), null)).toBe(true);
    expect(isQuiet(totals(), totals())).toBe(true);
    expect(isQuiet(totals(), totals({ receivedCount: 1 }))).toBe(false);
    expect(isQuiet(totals({ toConfirmCount: 1 }), null)).toBe(false);
  });
});
