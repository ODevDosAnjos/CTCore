import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { ToastProvider } from "@/components/ui/toast";
import { ReadOnlyContext } from "@/features/subscription/ReadOnlyContext";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { pickReason } from "@/test/reason";
import { ThemeProvider } from "@/theme/ThemeProvider";
import type { Payable } from "./types";
import { UndoPaymentDialog } from "./UndoPaymentDialog";

const onDone = vi.fn();
const onClose = vi.fn();
// Microssegundos: o `paidAt` tem de voltar ao servidor como veio.
const payable = { id: "p4", description: "Tatames novos", amountCents: 120000, paidOn: "2026-12-02", method: "PIX", paidAt: "2026-12-02T15:00:00.123457Z" } as Payable;

function setup(readOnly = false) {
  onDone.mockClear();
  onClose.mockClear();
  return render(
    <ThemeProvider>
      <ToastProvider>
        <ReadOnlyContext.Provider value={readOnly}>
          <UndoPaymentDialog payable={payable} onClose={onClose} onDone={onDone} />
        </ReadOnlyContext.Provider>
      </ToastProvider>
    </ThemeProvider>,
  );
}

const answer = (status: number, body: object = payable) => {
  const posted: unknown[] = [];
  server.use(http.post("/api/v1/payables/p4/undo-payment", async ({ request }) => (posted.push(await request.json()), HttpResponse.json(body, { status }))));
  return posted;
};

describe("UndoPaymentDialog (RN-CPG-07)", () => {
  it("mostra a conta e o pagamento, só habilita com motivo e envia o paidAt como veio", async () => {
    const user = userEvent.setup();
    const posted = answer(200);
    setup();
    const dialog = screen.getByRole("dialog", { name: "Desfazer Pagamento" });
    expect(within(dialog).getByText("Tatames novos · R$ 1.200,00")).toBeInTheDocument();
    expect(within(dialog).getByText("Pago em 02/12/2026 · Pix")).toBeInTheDocument();
    expect(within(dialog).getByText("A conta volta a ficar em aberto. O pagamento e o comprovante ficam no histórico.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Desfazer pagamento" })).toBeDisabled();
    await pickReason(user, screen, "PAID_WRONG_ACCOUNT");
    await user.click(screen.getByRole("button", { name: "Desfazer pagamento" }));
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
    expect(onClose).toHaveBeenCalled();
    expect(posted).toEqual([{ paidAt: "2026-12-02T15:00:00.123457Z", reason: "PAID_WRONG_ACCOUNT" }]);
    expect(await screen.findByText("Pagamento desfeito.")).toBeInTheDocument();
  });

  it("Outro exige o texto e o manda", async () => {
    const user = userEvent.setup();
    const posted = answer(200);
    setup();
    await pickReason(user, screen, "OTHER", "Paguei duas vezes");
    await user.click(screen.getByRole("button", { name: "Desfazer pagamento" }));
    await waitFor(() => expect(posted).toEqual([{ paidAt: payable.paidAt, reason: "OTHER", reasonText: "Paguei duas vezes" }]));
  });

  it("409: diz que o pagamento mudou, recarrega a lista e a janela fica aberta", async () => {
    const user = userEvent.setup();
    answer(409, { code: "PAYABLE_PAYMENT_CHANGED" });
    setup();
    await pickReason(user, screen, "PAID_WRONG_VALUE");
    await user.click(screen.getByRole("button", { name: "Desfazer pagamento" }));
    expect(await screen.findByText("Este pagamento já foi desfeito ou mudou. Nada foi salvo. A lista foi atualizada.")).toBeInTheDocument();
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.queryByText("Pagamento desfeito.")).toBeNull();
  });

  it("outra falha não recarrega a lista", async () => {
    const user = userEvent.setup();
    answer(403, { code: "FORBIDDEN" });
    setup();
    await pickReason(user, screen, "PAID_WRONG_VALUE");
    await user.click(screen.getByRole("button", { name: "Desfazer pagamento" }));
    expect(await screen.findByText("Você não tem permissão para desfazer pagamentos nesta academia.")).toBeInTheDocument();
    expect(onDone).not.toHaveBeenCalled();
  });

  it("em Somente leitura o botão fica travado, mesmo com o motivo", async () => {
    const user = userEvent.setup();
    const posted = answer(200);
    setup(true);
    await pickReason(user, screen, "PAID_WRONG_VALUE");
    const button = screen.getByRole("button", { name: "Desfazer pagamento" });
    await user.click(button);
    expect(button).toHaveAttribute("aria-disabled", "true");
    expect(posted).toEqual([]);
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("a 360 px não tem violações no axe no tema %s", async (_n, dark) => {
    setDevicePrefersDark(dark);
    window.innerWidth = 360;
    setup();
    expect(await axeViolations(document.body)).toEqual([]);
  });
});
