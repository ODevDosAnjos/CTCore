import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { ToastProvider } from "@/components/ui/toast";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { ThemeProvider } from "@/theme/ThemeProvider";
import { ConfirmAmountDialog } from "./ConfirmAmountDialog";
import type { Payable } from "./types";

const onDone = vi.fn();
const onClose = vi.fn();
const base = { id: "p2", description: "Conta de energia", amountCents: null, referenceAmountCents: 42000 } as Payable;

function setup(payable: Payable = base) {
  onDone.mockClear();
  onClose.mockClear();
  return render(
    <ThemeProvider>
      <ToastProvider>
        <ConfirmAmountDialog payable={payable} onClose={onClose} onDone={onDone} />
      </ToastProvider>
    </ThemeProvider>,
  );
}

describe("ConfirmAmountDialog (RN-CPG-03)", () => {
  it("mostra o valor anterior, exige valor e envia os centavos", async () => {
    const user = userEvent.setup();
    const posted: unknown[] = [];
    server.use(http.post("/api/v1/payables/p2/confirm-amount", async ({ request }) => (posted.push(await request.json()), HttpResponse.json(base))));
    setup();
    expect(screen.getByRole("dialog", { name: "Confirmar Valor" })).toBeInTheDocument();
    expect(screen.getByText("R$ 420,00")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Confirmar valor" })).toBeDisabled();
    await user.type(screen.getByLabelText(/^Valor(?! Anterior)/), "45000");
    await user.click(screen.getByRole("button", { name: "Confirmar valor" }));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(posted).toEqual([{ amountCents: 45000 }]);
  });

  it("sem valor anterior não mostra a linha do anterior", () => {
    setup({ ...base, referenceAmountCents: null });
    expect(screen.queryByText("Valor Anterior")).toBeNull();
  });

  it("409 mostra a mensagem e não fecha", async () => {
    const user = userEvent.setup();
    server.use(http.post("/api/v1/payables/p2/confirm-amount", () => HttpResponse.json({ code: "PAYABLE_NOT_OPEN" }, { status: 409 })));
    setup();
    await user.type(screen.getByLabelText(/^Valor(?! Anterior)/), "100");
    await user.click(screen.getByRole("button", { name: "Confirmar valor" }));
    expect(await screen.findByText(/já foi confirmado/)).toBeInTheDocument();
    expect(onDone).not.toHaveBeenCalled();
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
