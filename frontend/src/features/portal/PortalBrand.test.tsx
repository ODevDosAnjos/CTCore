import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { axeViolations } from "@/test/axe";
import { PortalBrand } from "./PortalBrand";

const show = (imageUrl?: string | null) =>
  render(
    <MemoryRouter>
      <PortalBrand name="Academia Centro" imageUrl={imageUrl} home="/" />
    </MemoryRouter>,
  );

describe("PortalBrand (RF-ORG-05)", () => {
  it("o nome da academia é o link para o Início, com as iniciais quando não há imagem, sem nada para abrir", async () => {
    const { container } = show();
    expect(screen.getByRole("link", { name: "Academia Centro" })).toHaveAttribute("href", "/");
    expect(container.querySelector("[data-initials]")?.getAttribute("data-initials")).toBe("AC");
    expect(screen.queryByRole("button")).toBeNull();
    expect(await axeViolations(container)).toEqual([]);
  });

  it("com imagem, ela ocupa o lugar das iniciais", () => {
    const { container } = show("data:image/png;base64,AAAA");
    expect(container.querySelector("img")).toHaveAttribute("src", "data:image/png;base64,AAAA");
    expect(container.querySelector("[data-initials]")).toBeNull();
  });
});
