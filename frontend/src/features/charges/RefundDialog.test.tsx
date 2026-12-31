import { pickReason } from "@/test/reason";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { ToastProvider } from "@/components/ui/toast";
import { ThemeProvider } from "@/theme/ThemeProvider";
import { RefundDialog } from "./RefundDialog";
import type { ChargeDetail, ChargePayment } from "./types";

const payment = (over: Partial<ChargePayment> = {}): ChargePayment => ({
  id: "p1", amountCents: 15000, method: "CASH", origin: "MANAGEMENT", paidAt: "2026-12-07T15:00:00Z", registeredBy: { id: "a", name: "Bia Admin" }, observation: null,
  status: "CONFIRMED", receipt: { number: 153, code: "ABC", suffix: "", canceled: false }, refundedCents: 0, ...over,
});
const detail = (p: ChargePayment = payment()): ChargeDetail => ({
  charge: {
    id: "c1", student: { id: "s1", name: "Bruno Lima", photoUrl: null }, unit: { id: "u1", name: "Centro" }, type: "ONE_OFF", modality: null,
    referenceMonth: null, description: "Seminário", amountCents: 15000, dueOn: "2026-12-10", status: "PAID", payment: null, daysLate: null,
  },
  createdOn: "2026-12-01", toleranceDays: 0, composition: { plan: null, planCents: 15000, benefitType: null, benefitCents: 0, amountCents: 15000, periodStart: null, periodEnd: null, proratedDays: 0, proratedCents: 0 },
  payer: { id: "s1", name: "Bruno Lima", kind: "STUDENT", email: null }, origin: null, replacedBy: [], reason: null, reasonText: null, canceledAt: null, canceledBy: null,
  renegotiatedBy: null, renegotiatedAt: null, payments: [p], refunds: [], reminders: [], actions: { cancel: false, renegotiate: false, registerPayment: false, refund: true },
});

function setup(d = detail(), reply: () => Response = () => HttpResponse.json(d)) {
  const sent: Record<string, unknown>[] = [];
  const onDone = vi.fn();
  const onClose = vi.fn();
  server.use(
    http.post("/api/v1/charges/c1/refund", async ({ request }) => {
      sent.push((await request.json()) as Record<string, unknown>);
      return reply();
    }),
  );
  render(
    <ThemeProvider>
      <ToastProvider>
        <RefundDialog detail={d} onClose={onClose} onDone={onDone} />
      </ToastProvider>
    </ThemeProvider>,
  );
  return { sent, onDone, onClose };
}

describe("RefundDialog (RF-PAG-08)", () => {
  it("CA16: total resume o pagamento, avisa que a devolução é por fora, só habilita com motivo e envia o líquido com a chave", async () => {
    const { sent, onDone, onClose } = setup();
    const dialog = within(await screen.findByRole("dialog", { name: "Estornar" }));
    expect(dialog.getByText("Bruno Lima · Seminário")).toBeInTheDocument();
    expect(dialog.getByText("Pago em 07/12/2026 · Dinheiro · R$ 150,00")).toBeInTheDocument();
    expect(dialog.getByText("Recibo nº 0153")).toBeInTheDocument();
    expect(dialog.getByText(/fora do sistema/)).toBeInTheDocument();
    expect(dialog.getByText("A cobrança fica Estornada e o recibo nº 0153 é cancelado.")).toBeInTheDocument();
    const confirm = dialog.getByRole("button", { name: "Estornar R$ 150,00" });
    expect(confirm).toBeDisabled();
    const user = userEvent.setup();
    await pickReason(user, dialog, "STUDENT_REQUEST");
    await user.click(confirm);
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(screen.getByTestId("toast-live")).toHaveTextContent("Estorno registrado.");
    expect(sent).toEqual([{ key: expect.stringMatching(/^[0-9a-f-]{36}$/), kind: "TOTAL", amountCents: 15000, reason: "STUDENT_REQUEST" }]);
    expect(onClose).toHaveBeenCalled();
  });

  it("CA16: parcial pede o valor (menor que o líquido), mostra o recibo novo com sufixo e, avisa que a devolução é por fora", async () => {
    const { sent } = setup(detail(payment({ method: "BOLETO", refundedCents: 5000, receipt: { number: 153, code: "ABC", suffix: "A", canceled: false } })));
    const dialog = within(await screen.findByRole("dialog", { name: "Estornar" }));
    expect(dialog.getByText(/fora do sistema/)).toBeInTheDocument();
    const user = userEvent.setup();
    await user.click(dialog.getByRole("radio", { name: /Parcial/ }));
    await pickReason(user, dialog, "SERVICE_NOT_PROVIDED");
    const value = dialog.getByRole("textbox", { name: /Valor a Devolver/ });
    await user.type(value, "10000");
    // O líquido é R$ 100,00: o último dígito, que chegaria a ele, não entra (o parcial vai até o líquido menos 1 centavo).
    expect(dialog.getByRole("button", { name: "Estornar R$ 10,00" })).toBeEnabled();
    await user.clear(value);
    await user.type(value, "2000");
    expect(dialog.getByText("O recibo nº 0153-A é cancelado e nasce o recibo nº 0153-B de R$ 80,00.")).toBeInTheDocument();
    await user.click(dialog.getByRole("button", { name: "Estornar R$ 20,00" }));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toMatchObject({ kind: "PARTIAL", amountCents: 2000, reason: "SERVICE_NOT_PROVIDED" });
  });

  it("CA16: 400 vai para o campo, 409 para o alto, a janela segue aberta e a nova tentativa repete a chave", async () => {
    let status = 400;
    const { sent, onClose } = setup(detail(), () =>
      HttpResponse.json(status === 400 ? { code: "VALIDATION_ERROR", fields: [{ field: "reasonText", message: "de 3 a 200 caracteres" }] } : { code: "CONFLICT", fields: [] }, { status }),
    );
    const dialog = within(await screen.findByRole("dialog", { name: "Estornar" }));
    const user = userEvent.setup();
    await pickReason(user, dialog, "OTHER", "abc");
    await user.click(dialog.getByRole("button", { name: "Estornar R$ 150,00" }));
    expect(await dialog.findByText("De 3 a 200 caracteres.")).toBeInTheDocument();
    status = 409;
    await user.click(dialog.getByRole("button", { name: "Estornar R$ 150,00" }));
    expect(await dialog.findByRole("alert")).toHaveTextContent("já foi alterada por outra pessoa");
    expect(sent[1].key).toBe(sent[0].key);
    expect(onClose).not.toHaveBeenCalled();
  });

  it("CA17: não tem violações no axe nos dois temas", async () => {
    for (const dark of [false, true]) {
      setDevicePrefersDark(dark);
      const { unmount } = render(
        <ThemeProvider>
          <ToastProvider>
            <RefundDialog detail={detail()} onClose={() => {}} onDone={() => {}} />
          </ToastProvider>
        </ThemeProvider>,
      );
      await screen.findByRole("dialog", { name: "Estornar" });
      expect(await axeViolations(document.body)).toEqual([]);
      unmount();
    }
  });
});
