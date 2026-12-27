import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { axeViolations } from "@/test/axe";
import { PortalUnitBrand } from "./PortalUnitBrand";

const centro: { id: string; name: string; coverUrl: string | null } = { id: "u1", name: "Unidade Centro", coverUrl: null };
const norte = { id: "u2", name: "Unidade Norte", coverUrl: "data:image/png;base64,AAAA" };
const show = (units: (typeof centro)[], onSelect = vi.fn(), selected?: string) =>
  render(
    <MemoryRouter>
      <PortalUnitBrand units={units} selected={selected} onSelect={onSelect} home="/" fallback="ctcore" />
    </MemoryRouter>,
  );

describe("PortalUnitBrand (issue 954 CA16)", () => {
  it("uma unidade: o nome dela é o link para o Início, com as iniciais quando não há foto", async () => {
    const { container } = show([centro]);
    expect(screen.getByRole("link", { name: "Unidade Centro" })).toHaveAttribute("href", "/");
    expect(container.querySelector("[data-initials]")?.getAttribute("data-initials")).toBe("UC");
    expect(await axeViolations(container)).toEqual([]);
  });

  it("sem unidade, cai no nome do sistema e nunca no da organização", () => {
    show([]);
    expect(screen.getByRole("link", { name: "ctcore" })).toBeInTheDocument();
  });

  it("duas unidades: o nome da atual é o seletor, que lista só as duas e troca a escolhida", async () => {
    const onSelect = vi.fn();
    show([centro, norte], onSelect, "u2");
    const trigger = screen.getByRole("button", { name: /Unidade Norte/ });
    await userEvent.setup().click(trigger);
    const options = screen.getAllByRole("button").filter((b) => b !== trigger);
    expect(options.map((b) => b.textContent)).toEqual(["Unidade Centro", "Unidade Norte"]);
    await userEvent.setup().click(options[0]);
    expect(onSelect).toHaveBeenCalledWith("u1");
  });
});
