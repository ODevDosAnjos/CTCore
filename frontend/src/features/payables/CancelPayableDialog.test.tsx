import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { ToastProvider } from "@/components/ui/toast";
import { server } from "@/mocks/server";
import { pickReason } from "@/test/reason";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { ThemeProvider } from "@/theme/ThemeProvider";
import { CancelPayableDialog } from "./CancelPayableDialog";
import type { Payable } from "./types";

const onDone = vi.fn();
const onClose = vi.fn();
const payable = { id: "p3", description: "Conta de água", amountCents: 18000, dueOn: "2026-12-01" } as Payable;

function setup() {
  onDone.mockClear();
  onClose.mockClear();
  return render(
    <ThemeProvider>
      <ToastProvider>
        <CancelPayableDialog payable={payable} onClose={onClose} onDone={onDone} />
      </ToastProvider>
    </ThemeProvider>,
  );
}

describe("CancelPayableDialog (RN-CPG-06)", () => {
  it("só habilita com motivo e envia motivo e texto", async () => {
    const user = userEvent.setup();
    const posted: unknown[] = [];
    server.use(http.post("/api/v1/payables/p3/cancel", async ({ request }) => (posted.push(await request.json()), HttpResponse.json(payable))));
    setup();
    expect(screen.getByRole("dialog", { name: "Cancelar Conta" })).toBeInTheDocument();
    expect(screen.getByText(/Conta de água/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cancelar conta" })).toBeDisabled();
    await pickReason(user, screen, "OTHER", "Lançada por engano");
    await user.click(screen.getByRole("button", { name: "Cancelar conta" }));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(posted).toEqual([{ reason: "OTHER", reasonText: "Lançada por engano" }]);
  });

  it("409 mostra a mensagem e não fecha", async () => {
    const user = userEvent.setup();
    server.use(http.post("/api/v1/payables/p3/cancel", () => HttpResponse.json({ code: "PAYABLE_NOT_OPEN" }, { status: 409 })));
    setup();
    await pickReason(user, screen, "OTHER", "Lançada por engano");
    await user.click(screen.getByRole("button", { name: "Cancelar conta" }));
    expect(await screen.findByText(/não está mais em aberto/)).toBeInTheDocument();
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
