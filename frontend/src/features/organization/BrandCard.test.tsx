import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi } from "vitest";
import { ToastProvider } from "@/components/ui/toast";
import { BrandCard } from "./BrandCard";
import type { OrganizationView } from "./useOrganization";

const view: OrganizationView = {
  name: "Academia Leão",
  holderDocument: null,
  holderName: null,
  logoUrl: null,
  website: null,
  instagram: null,
  facebook: null,
  youtube: null,
  version: 0,
  lastChange: null,
  rules: { deactivationDays: 30, formerStudentRetentionMonths: 12, trialRetentionMonths: 6, crossUnitTraining: "plan", notifyGraduation: true },
  coordinator: null,
};
const show = (v: OrganizationView, canEdit = true, removeLogo = vi.fn()) =>
  render(
    <ToastProvider>
    <BrandCard
      view={v}
      canEdit={canEdit}
      name={v.name}
      onName={vi.fn()}
      holderName={v.holderName ?? ""}
      onHolderName={vi.fn()}
      holder=""
      onHolder={vi.fn()}
      onHolderBlur={vi.fn()}
      uploadLogo={vi.fn()}
      removeLogo={removeLogo}
    />
    </ToastProvider>,
  );

describe("BrandCard (R2)", () => {
  it("falha ao remover a logo mostra o aviso de erro (RNF-44)", async () => {
    show({ ...view, logoUrl: "https://x.example/l.png" }, true, vi.fn().mockRejectedValue(new Error("x")));
    await userEvent.click(screen.getByRole("button", { name: "Remover Logo" }));
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Sim, remover a logo" }));
    expect(await within(await screen.findByRole("alert")).findByText("Não foi possível atualizar a logo. Tente de novo.")).toBeInTheDocument();
  });

  it("CA2: sem logo mostra as iniciais e Enviar logo, sem Remover, com a nota do tamanho", () => {
    show(view);
    expect(screen.getByText("AL")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Enviar Logo" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Remover Logo" })).not.toBeInTheDocument();
    expect(screen.getByText("JPG, PNG ou WebP · cortado em quadrado, 512 px")).toBeInTheDocument();
    expect(screen.queryByText(/sempre com "feito com ctcore" no rodapé/)).not.toBeInTheDocument();
  });

  it("CA2: com logo mostra a miniatura, Trocar logo e Remover logo", () => {
    show({ ...view, logoUrl: "data:image/png;base64,AAAA" });
    expect(screen.getByRole("img", { name: "Logo da Organização" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Trocar Logo" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Remover Logo" })).toBeInTheDocument();
  });

  it("issue 768, CA5: o titular tem nome (até 160) e documento em campos separados; em leitura, os dois desabilitados", () => {
    show({ ...view, holderName: "Leão Ltda." }, false);
    expect(screen.getByLabelText("Titular (Razão Social ou Nome)")).toHaveValue("Leão Ltda.");
    expect(screen.getByLabelText("Titular (Razão Social ou Nome)")).toHaveAttribute("maxlength", "160");
    expect(screen.getByLabelText("Titular (Razão Social ou Nome)")).toBeDisabled();
    expect(screen.getByLabelText("CNPJ ou CPF do Titular")).toBeDisabled();
  });

  it("o nome é obrigatório e, somente leitura, não há botões de logo", () => {
    show(view, false);
    expect(screen.getByLabelText(/^Nome da organização/i)).toBeDisabled();
    expect(screen.queryByRole("button", { name: /logo/ })).not.toBeInTheDocument();
  });
});
