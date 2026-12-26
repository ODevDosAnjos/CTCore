import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi } from "vitest";
import { PeriodFilter } from "@/components/query/PeriodFilter";

// Issue 163 (RN-REL-02): os atalhos de relatório no filtro de período único.
const now = () => new Date("2026-10-26T15:00:00Z");

describe("PeriodFilter de relatório", () => {
  it("CA1: sem período marca '6 Meses'; o atalho entrega from e to; 'Escolher Datas' fica sozinho marcado", async () => {
    const onChange = vi.fn();
    render(<PeriodFilter variant="report" from="" to="" onChange={onChange} now={now} />);
    const pressed = () => screen.getAllByRole("button", { pressed: true }).map((b) => b.textContent);
    expect(pressed()).toEqual(["6 Meses"]);
    expect(screen.queryByRole("button", { name: "Hoje" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "12 Meses" }));
    expect(onChange).toHaveBeenCalledWith("2025-11-01", "2026-10-26");
    await userEvent.click(screen.getByRole("button", { name: "Escolher Datas" }));
    expect(pressed()).toEqual(["Escolher Datas"]);
  });
});
