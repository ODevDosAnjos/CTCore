import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi } from "vitest";
import { buildChips, FilterChips } from "./FilterChips";

const t = ((k: string) => (k === "query.period" ? "Período" : k)) as never;
const sections = [{ key: "modalityId", label: "Modalidade", options: [{ id: "j", name: "Judô" }, { id: "k", name: "Karatê" }] }];
const quick = { label: "Situação", value: "ACTIVE", options: [{ id: "ACTIVE", name: "Ativos" }], onChange: vi.fn(), onClear: vi.fn() };

describe("FilterChips (R3)", () => {
  it("CA4: uma etiqueta por filtro ligado, com o nome do filtro e o valor", () => {
    const get = (k: string) => ({ modalityId: "j,k" })[k] ?? "";
    const chips = buildChips({ sections, quick, get, set: vi.fn(), t });
    expect(chips.map((c) => c.text)).toEqual(["Situação: Ativos", "Modalidade: Judô", "Modalidade: Karatê"]);
  });

  it("CA4: tirar uma etiqueta mexe só naquele valor", () => {
    const set = vi.fn();
    const chips = buildChips({ sections, get: (k) => (k === "modalityId" ? "j,k" : ""), set, t });
    chips[0].onRemove();
    expect(set).toHaveBeenCalledWith("modalityId", "k");
  });

  it("a opção padrão do filtro rápido não vira etiqueta e o período vira uma só", () => {
    const set = vi.fn();
    const get = (k: string) => ({ from: "2026-12-01", to: "2026-12-07" })[k] ?? "";
    const chips = buildChips({ sections, quick: { ...quick, defaultId: "ACTIVE" }, period: true, get, set, t });
    expect(chips.map((c) => c.text)).toEqual(["Período: 01/12/2026 – 07/12/2026"]);
    chips[0].onRemove();
    expect(set).toHaveBeenCalledWith("from", "");
    expect(set).toHaveBeenCalledWith("to", "");
  });

  it("clicar na etiqueta a tira e Limpar chama o limpar geral; sem etiqueta nada aparece", async () => {
    const onRemove = vi.fn();
    const onClear = vi.fn();
    const { rerender } = render(<FilterChips chips={[{ id: "x", text: "Situação: Ativos", onRemove }]} onClear={onClear} />);
    await userEvent.click(screen.getByRole("button", { name: "Remover filtro Situação: Ativos" }));
    expect(onRemove).toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Limpar" }));
    expect(onClear).toHaveBeenCalled();
    rerender(<FilterChips chips={[]} onClear={onClear} />);
    expect(screen.queryByRole("list")).toBeNull();
  });
});
