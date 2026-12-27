import { shortcutRange } from "@/components/query/PeriodFilter";
import i18n from "@/i18n";
import { monthLabel, previousPeriodLabel, variationText, type ReportPeriod } from "./period";

// Issue 163 (RN-REL-02): atalhos com o dia fixo, nome do período anterior e variação.
const period = (from: string, previousFrom: string, previousTo: string): ReportPeriod => ({ from, to: from, previousFrom, previousTo, months: [] });
const t = i18n.t;

describe("período de relatório", () => {
  it.each([
    ["thisMonth", "2026-10-01", "2026-10-26"],
    ["lastMonth", "2026-09-01", "2026-09-30"],
    ["m3", "2026-08-01", "2026-10-26"],
    ["m6", "2026-05-01", "2026-10-26"],
    ["m12", "2025-11-01", "2026-10-26"],
    ["year", "2026-01-01", "2026-10-26"],
  ] as const)("CA1: %s", (key, from, to) => {
    expect(shortcutRange(key, "2026-10-26")).toEqual([from, to]);
  });

  it("CA1: mês passado e 3 meses na virada do ano", () => {
    expect(shortcutRange("lastMonth", "2027-01-10")).toEqual(["2026-12-01", "2026-12-31"]);
    expect(shortcutRange("m3", "2027-01-10")).toEqual(["2026-11-01", "2027-01-10"]);
  });

  it("CA4: nome do período anterior", () => {
    expect(previousPeriodLabel(period("2026-10-01", "2026-09-01", "2026-09-30"), t)).toBe("setembro");
    expect(previousPeriodLabel(period("2026-10-01", "2026-09-01", "2026-09-26"), t)).toBe("setembro, até o dia 26");
    expect(previousPeriodLabel(period("2026-05-01", "2025-11-01", "2026-04-26"), t)).toBe("nov/2025 a abr/2026");
    expect(previousPeriodLabel(period("2026-09-12", "2026-09-02", "2026-09-11"), t)).toBe("02/09 a 11/09/2026");
    expect(previousPeriodLabel(period("2026-01-05", "2025-12-30", "2026-01-04"), t)).toBe("30/12/2025 a 04/01/2026");
    expect(monthLabel("2026-10")).toBe("out/2026");
  });

  it("CA4: variação com sinal e seta; anterior zero não tem percentual", () => {
    const p = period("2026-10-01", "2026-09-01", "2026-09-30");
    expect(variationText(108, 100, p, t)).toBe("↑ +8% vs. setembro");
    expect(variationText(95, 100, p, t)).toBe("↓ -5% vs. setembro");
    expect(variationText(100, 100, p, t)).toBe("→ 0% vs. setembro");
    expect(variationText(999, 1000, p, t)).toBe("→ 0% vs. setembro");
    expect(variationText(-50, -100, p, t)).toBe("↑ +50% vs. setembro");
    expect(variationText(100, 0, p, t)).toBe("sem comparação");
  });
});
