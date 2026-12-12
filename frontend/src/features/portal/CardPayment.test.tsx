import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ToastProvider } from "@/components/ui/toast";
import { axeViolations } from "@/test/axe";
import { setDeviceNarrow, setDevicePrefersDark } from "@/test/device";
import { ThemeProvider } from "@/theme/ThemeProvider";
import { CardPayment } from "./CardPayment";
import type { PaymentStarted } from "./usePortalPayment";

const attempt = (status: PaymentStarted["status"]): PaymentStarted => ({
  id: "x", status, method: "CREDIT_CARD", amountCents: 5000, pixCode: null, expiresAt: null, paidAt: null, timezone: null, receipts: [],
});
const noop = () => {};
const view = (over: Partial<Parameters<typeof CardPayment>[0]> = {}) =>
  render(
    <ThemeProvider>
      <ToastProvider>
        <CardPayment
          amountCents={5000}
          chargeCount={1}
          pixOn
          busy={false}
          last4="0002"
          onPay={noop}
          onBack={noop}
          onTryAnother={noop}
          onPix={noop}
          onClose={noop}
          now={() => new Date("2026-12-08T12:00:00Z").getTime()}
          {...over}
        />
      </ToastProvider>
    </ThemeProvider>,
  );

// RF-PAG-04 (issue 100): passos do cartão na janela "Pagar".
describe("CardPayment (RF-PAG-04)", () => {
  it("CA9: recusado com uma cobrança fica no singular; os botões levam a cada caminho", async () => {
    const onTryAnother = vi.fn();
    const onPix = vi.fn();
    const onClose = vi.fn();
    const user = userEvent.setup();
    view({ started: attempt("REFUSED"), onTryAnother, onPix, onClose });
    const dialog = within(screen.getByRole("dialog", { name: "Pagar com Cartão" }));
    expect(dialog.getByText("Nada foi cobrado. A mensalidade continua em aberto.")).toBeInTheDocument();
    expect(dialog.getByText("O banco do cartão final 0002 não autorizou. Você pode tentar outro cartão ou pagar com Pix na hora.")).toBeInTheDocument();
    await user.click(dialog.getByRole("button", { name: "Tentar outro cartão" }));
    await user.click(dialog.getByRole("button", { name: "Pagar com Pix" }));
    await user.click(dialog.getByRole("button", { name: "Pagar depois" }));
    expect(onTryAnother).toHaveBeenCalledTimes(1);
    expect(onPix).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("CA8: aprovado chama a atualização uma vez, mesmo redesenhando", () => {
    const onConfirmed = vi.fn();
    const { rerender } = view({ started: attempt("APPROVED"), onConfirmed });
    expect(screen.getByText("Pagamento Confirmado")).toBeInTheDocument();
    rerender(
      <ThemeProvider>
        <ToastProvider>
          <CardPayment amountCents={5000} chargeCount={1} pixOn busy={false} started={attempt("APPROVED")} onPay={noop} onBack={noop} onTryAnother={noop} onPix={noop} onClose={noop} onConfirmed={onConfirmed} />
        </ToastProvider>
      </ThemeProvider>,
    );
    expect(onConfirmed).toHaveBeenCalledTimes(1);
    expect(screen.getAllByRole("button", { name: "Fechar" }).some((b) => b.textContent === "Fechar")).toBe(true);
  });

  it("CA11: o axe passa no formulário, confirmando e recusado, nos dois temas e no celular", async () => {
    for (const dark of [false, true]) {
      setDevicePrefersDark(dark);
      setDeviceNarrow(dark);
      for (const started of [undefined, attempt("CREATED"), attempt("REFUSED")]) {
        const { unmount } = view({ started });
        await screen.findByRole("dialog", { name: "Pagar com Cartão" });
        await waitFor(async () => expect(await axeViolations(document.body)).toEqual([]));
        unmount();
      }
    }
  });
});
