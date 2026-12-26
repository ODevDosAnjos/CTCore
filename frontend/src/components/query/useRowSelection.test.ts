import { act, renderHook } from "@testing-library/react";
import { useRowSelection } from "./useRowSelection";

type Row = { id: string };

describe("useRowSelection (issue 799, CA2)", () => {
  it("mantém o marcado entre páginas, zera ao trocar de unidade e passa do limite com 101", () => {
    const { result, rerender } = renderHook(({ unit }) => useRowSelection<Row>(unit), { initialProps: { unit: "u1" } });
    act(() => result.current.select(["a"], [{ id: "a" }]));
    act(() => result.current.select(["a", "b"], [{ id: "b" }]));
    expect(result.current.keys).toEqual(["a", "b"]);
    rerender({ unit: "u2" });
    expect(result.current.count).toBe(0);
    const rows = Array.from({ length: 101 }, (_, i) => ({ id: `r${i}` }));
    act(() => result.current.select(rows.map((r) => r.id), rows));
    expect(result.current.tooMany).toBe(true);
    act(() => result.current.clear());
    expect(result.current.count).toBe(0);
  });
});
