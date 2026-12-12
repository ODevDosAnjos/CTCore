import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "@/theme/ThemeProvider";
import { PortalChargeLinkDialog } from "./PortalChargeLinkDialog";
import type { PortalChargeLink, usePortalChargeLink } from "./usePortalPayment";

type Link = ReturnType<typeof usePortalChargeLink>;
const ready = (over: Partial<PortalChargeLink>): Link => ({ status: "ready", data: { id: "c1", studentId: "s1", status: "OPEN", canPay: false, receipt: null, ...over }, reload: () => {} });
const view = (link: Link, onClose = vi.fn()) =>
  render(
    <ThemeProvider>
      <PortalChargeLinkDialog link={link} onClose={onClose} />
    </ThemeProvider>,
  );

// RN-COB-21 (issue 98, CA13): o link do e-mail para uma cobrança que não está para pagar mostra a situação dela.
describe("PortalChargeLinkDialog (RN-COB-21)", () => {
  it("paga: avisa e baixa o recibo", () => {
    view(ready({ status: "PAID", receipt: { number: 7, code: "RC-7", suffix: "" } }));
    const dialog = within(screen.getByRole("dialog", { name: "Cobrança" }));
    expect(dialog.getByText("Cobrança Paga")).toBeInTheDocument();
    expect(dialog.getByText("Esta cobrança já foi paga. O recibo nº 7 está disponível.")).toBeInTheDocument();
    expect(dialog.getByRole("link", { name: "Baixar Recibo" }).getAttribute("href")).toContain("RC-7");
  });

  it("em conferência, encerrada, de quem não paga e não encontrada mostram a mensagem; Fechar fecha", async () => {
    const cases: [Link, string][] = [
      [ready({ status: "IN_REVIEW" }), "Cobrança em Conferência"],
      [ready({ status: "CLOSED" }), "Cobrança Encerrada"],
      [ready({ status: "OPEN", canPay: false }), "Pagamento pelo Responsável Financeiro"],
      [{ status: "notFound", data: undefined, reload: () => {} }, "Cobrança Não Encontrada"],
    ];
    for (const [link, title] of cases) {
      const onClose = vi.fn();
      const { unmount } = view(link, onClose);
      const dialog = within(screen.getByRole("dialog", { name: "Cobrança" }));
      expect(dialog.getByText(title)).toBeInTheDocument();
      expect(dialog.queryByRole("link")).toBeNull();
      await userEvent.click(dialog.getAllByRole("button", { name: "Fechar" }).at(-1)!);
      expect(onClose).toHaveBeenCalled();
      unmount();
    }
  });

  it("carregando, erro e sem permissão", () => {
    for (const [status, text] of [["loading", "Carregando"], ["error", "Tentar de Novo"], ["forbidden", "Você Não Tem Acesso"]] as const) {
      const { unmount } = view({ status, data: undefined, reload: () => {} });
      expect(screen.getAllByText(text, { exact: false }).length).toBeGreaterThan(0);
      unmount();
    }
  });
});
