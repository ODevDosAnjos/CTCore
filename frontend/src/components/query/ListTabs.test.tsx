import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi } from "vitest";
import { ListTabs } from "./ListTabs";

it("issue 954 CA9: com uma aba só não há barra; com duas, a barra aparece e escolhe", async () => {
  const onSelect = vi.fn();
  const { rerender } = render(<ListTabs label="Abas" tabs={[{ id: "a", label: "Pedidos", count: 3 }]} active="a" onSelect={onSelect} />);
  expect(screen.queryByRole("tablist")).toBeNull();
  rerender(<ListTabs label="Abas" tabs={[{ id: "a", label: "Pedidos", count: 3 }, { id: "b", label: "Outra" }]} active="a" onSelect={onSelect} />);
  expect(screen.getAllByRole("tab")).toHaveLength(2);
  expect(screen.getByRole("tab", { name: /Pedidos/ })).toHaveAttribute("aria-selected", "true");
  await userEvent.setup().click(screen.getByRole("tab", { name: "Outra" }));
  expect(onSelect).toHaveBeenCalledWith("b");
});
