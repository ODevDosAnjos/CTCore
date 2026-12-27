import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { ToastProvider } from "@/components/ui/toast";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { ThemeProvider } from "@/theme/ThemeProvider";
import { PayDialog } from "./PayDialog";
import type { Payable } from "./types";

const payable = { id: "p1", description: "Aluguel do tatame", amountCents: 350000 } as Payable;
const onDone = vi.fn();
const onClose = vi.fn();
const NOW = () => new Date("2026-12-21T15:00:00Z");

function setup() {
  onDone.mockClear();
  onClose.mockClear();
  return render(
    <ThemeProvider>
      <ToastProvider>
        <PayDialog payable={payable} now={NOW} onClose={onClose} onDone={onDone} />
      </ToastProvider>
    </ThemeProvider>,
  );
}

describe("PayDialog (RN-CPG-05)", () => {
  it("mostra a conta e o valor, não tem campo de valor, abre com a data de hoje e só habilita com o meio", async () => {
    const user = userEvent.setup();
    setup();
    expect(screen.getByRole("dialog", { name: "Pagar Conta" })).toBeInTheDocument();
    expect(screen.getByText("Aluguel do tatame · R$ 3.500,00")).toBeInTheDocument();
    expect(screen.queryByLabelText(/^Valor/)).toBeNull();
    expect(screen.getByLabelText(/Data do Pagamento/)).toHaveValue("2026-12-21");
    expect(screen.getByLabelText(/Data do Pagamento/)).toHaveAttribute("max", "2026-12-21");
    expect(screen.getByRole("button", { name: "Pagar conta" })).toBeDisabled();
    await user.selectOptions(screen.getByLabelText(/Meio de Pagamento/), "PIX");
    expect(screen.getByRole("button", { name: "Pagar conta" })).toBeEnabled();
    fireEvent.change(screen.getByLabelText(/Data do Pagamento/), { target: { value: "2026-12-22" } });
    expect(screen.getByRole("button", { name: "Pagar conta" })).toBeDisabled();
  });

  it("envia data e meio em multipart e fecha (o File do jsdom não passa pelo fetch do Node; comprovante válido só libera o botão)", async () => {
    const user = userEvent.setup();
    let form = "";
    server.use(http.post("/api/v1/payables/p1/pay", async ({ request }) => ((form = await request.text()), HttpResponse.json(payable))));
    setup();
    await user.selectOptions(screen.getByLabelText(/Meio de Pagamento/), "PIX");
    await user.click(screen.getByRole("button", { name: "Pagar conta" }));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(form).toContain("2026-12-21");
    expect(form).toContain("PIX");
  });

  it("comprovante válido não bloqueia o envio", async () => {
    const user = userEvent.setup();
    setup();
    await user.selectOptions(screen.getByLabelText(/Meio de Pagamento/), "CASH");
    await user.upload(screen.getByLabelText(/Comprovante/), new File(["x"], "recibo.pdf", { type: "application/pdf" }));
    expect(screen.queryByText("Envie JPG, PNG, WebP ou PDF de até 5 MB.")).toBeNull();
    expect(screen.getByRole("button", { name: "Pagar conta" })).toBeEnabled();
  });

  it("comprovante de tipo errado bloqueia o envio com a mensagem", async () => {
    const user = userEvent.setup({ applyAccept: false });
    setup();
    await user.selectOptions(screen.getByLabelText(/Meio de Pagamento/), "CASH");
    await user.upload(screen.getByLabelText(/Comprovante/), new File(["x"], "a.exe", { type: "application/x-msdownload" }));
    expect(await screen.findByText("Envie JPG, PNG, WebP ou PDF de até 5 MB.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Pagar conta" })).toBeDisabled();
  });

  it("409 mostra a mensagem de conta que mudou e não fecha", async () => {
    const user = userEvent.setup();
    server.use(http.post("/api/v1/payables/p1/pay", () => HttpResponse.json({ code: "PAYABLE_NOT_OPEN" }, { status: 409 })));
    setup();
    await user.selectOptions(screen.getByLabelText(/Meio de Pagamento/), "PIX");
    await user.click(screen.getByRole("button", { name: "Pagar conta" }));
    expect(await screen.findByText(/não pode mais ser paga/)).toBeInTheDocument();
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
