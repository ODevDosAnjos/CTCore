import { render, screen } from "@testing-library/react";
import { vi } from "vitest";
import { SupportContact, platformContact } from "./SupportContact";

afterEach(() => vi.unstubAllEnvs());

describe("SupportContact (CA2)", () => {
  it("plataforma: e-mail configurado", () => {
    vi.stubEnv("VITE_SUPPORT_EMAIL", "ajuda@ctcore.test");
    render(<SupportContact contact={platformContact()} />);
    expect(screen.getByRole("link", { name: "ajuda@ctcore.test" })).toHaveAttribute("href", "mailto:ajuda@ctcore.test");
    expect(screen.getAllByRole("link")).toHaveLength(1);
  });

  it("padrão de e-mail quando a variável falta", () => {
    vi.stubEnv("VITE_SUPPORT_EMAIL", "");
    render(<SupportContact contact={platformContact()} />);
    expect(screen.getByText("suporte@ctcore.com.br")).toBeInTheDocument();
  });

  it("unidade: telefone e e-mail", () => {
    render(<SupportContact title="Sua unidade" contact={{ phone: "(92) 3333-4444", email: "u@x.com" }} />);
    expect(screen.getByRole("region", { name: "Sua unidade" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "(92) 3333-4444" })).toHaveAttribute("href", "tel:9233334444");
    expect(screen.getByRole("link", { name: "u@x.com" })).toBeInTheDocument();
    expect(screen.getAllByRole("link")).toHaveLength(2);
  });
});
