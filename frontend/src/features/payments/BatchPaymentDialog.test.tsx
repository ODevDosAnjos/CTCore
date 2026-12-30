import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { ToastProvider } from "@/components/ui/toast";
import { SessionProvider } from "@/features/auth/SessionProvider";
import type { ChargeRow } from "@/features/charges/types";
import { ReadOnlyContext } from "@/features/subscription/ReadOnlyContext";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { gate } from "@/test/gate";
import { ThemeProvider } from "@/theme/ThemeProvider";
import { BatchPaymentDialog } from "./BatchPaymentDialog";

const onDone = vi.fn();
const onClose = vi.fn();
const onStale = vi.fn();
const session = { account: { id: "a", email: "x@x.com", name: "Carla Mendes" }, links: [{ id: "l1", organizationId: "o", organizationName: "Alfa", role: "ADMINISTRATOR", unitIds: [] }], activeLinkId: "l1", twoFactor: { enabled: false, required: false } };
const charge = (id: string, name: string, amountCents: number): ChargeRow => ({
  id, student: { id: `s-${id}`, name, photoUrl: null }, unit: { id: "u1", name: "Centro" }, type: "ONE_OFF", modality: null, referenceMonth: null, description: "Kimono A2",
  amountCents, dueOn: "2026-12-10", status: "PENDING", payment: null, daysLate: null, createdBy: null,
});
const charges = [charge("c1", "Maria Lima", 5000), charge("c2", "João Pereira", 7000)];
const paid = (queued: number, withoutAddress: number) => ({ paid: 2, totalCents: 12000, receipts: { queued, withoutAddress } });
const fail = (status: number, code: string, fields: { field: string; message: string }[] = []) => () => HttpResponse.json({ code, message: "m", traceId: "t", fields }, { status });

let sent: Record<string, unknown>[];

function setup(post: () => Response | Promise<Response> = () => HttpResponse.json(paid(1, 1), { status: 201 }), readOnly: boolean | string = false) {
  sent = [];
  onDone.mockClear();
  onClose.mockClear();
  onStale.mockClear();
  server.use(
    http.get("/api/v1/auth/session", () => HttpResponse.json(session)),
    http.post("/api/v1/charges/payments", async ({ request }) => {
      sent.push((await request.json()) as Record<string, unknown>);
      return post();
    }),
  );
  return render(
    <ThemeProvider>
      <ToastProvider>
        <SessionProvider>
          <ReadOnlyContext.Provider value={readOnly}>
            <BatchPaymentDialog charges={charges} onClose={onClose} onDone={onDone} onStale={onStale} />
          </ReadOnlyContext.Provider>
        </SessionProvider>
      </ToastProvider>
    </ThemeProvider>,
  );
}

const open = async () => within(await screen.findByRole("dialog", { name: "Registrar Pagamentos" }));
const confirm = () => screen.getByRole("button", { name: "Registrar pagamentos" });

describe("Pagamento em grupo (issue 1279, RF-COB-04)", () => {
  it("mostra as cobranças e o total, envia o valor conferido de cada uma e conta os recibos", async () => {
    const user = userEvent.setup();
    setup();
    const dialog = await open();
    const list = within(dialog.getByRole("region", { name: "Cobranças marcadas" }));
    expect(list.getByText("Maria Lima")).toBeInTheDocument();
    expect(list.getByText("R$ 70,00")).toBeInTheDocument();
    expect(dialog.getByText("2 cobranças · R$ 120,00")).toBeInTheDocument();
    expect(dialog.getByRole("radio", { name: "Dinheiro" })).toBeChecked();
    expect(dialog.getByRole("checkbox", { name: "Enviar o recibo por e-mail a cada pagador" })).toBeChecked();
    await user.click(dialog.getByRole("radio", { name: "Transferência" }));
    await user.type(dialog.getByLabelText("Observação (Opcional)"), "  no balcão  ");
    await user.click(confirm());
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
    expect(screen.getByTestId("toast-live")).toHaveTextContent("2 pagamentos registrados. 1 recibo será enviado por e-mail. 1 ficou sem envio, porque o pagador não tem e-mail válido.");
    expect(onClose).toHaveBeenCalled();
    expect(onStale).not.toHaveBeenCalled();
    expect(sent).toEqual([{ requestId: expect.stringMatching(/^[0-9a-f-]{36}$/), method: "TRANSFER", sendReceipt: true, observation: "no balcão", items: [{ chargeId: "c1", amountCents: 5000 }, { chargeId: "c2", amountCents: 7000 }] }]);
  });

  it("data de outro dia vai junto; data futura ou vazia não envia; sem recibo o aviso não fala dele", async () => {
    const user = userEvent.setup();
    setup(() => HttpResponse.json(paid(0, 0), { status: 201 }));
    const dialog = await open();
    const day = dialog.getByLabelText("Data do Pagamento");
    for (const value of ["2999-01-01", ""]) {
      fireEvent.change(day, { target: { value } });
      expect(dialog.getByText("Informe a data do pagamento; ela não pode ser futura.")).toBeInTheDocument();
      expect(confirm()).toBeDisabled();
    }
    fireEvent.change(day, { target: { value: "2026-01-05" } });
    await user.click(dialog.getByRole("checkbox", { name: "Enviar o recibo por e-mail a cada pagador" }));
    await user.click(confirm());
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
    expect(sent[0]).toMatchObject({ sendReceipt: false, paidAt: new Date("2026-01-05T12:00:00").toISOString() });
    expect(sent[0]).not.toHaveProperty("observation");
    expect(screen.getByTestId("toast-live")).toHaveTextContent("2 pagamentos registrados.");
    expect(screen.getByTestId("toast-live")).not.toHaveTextContent(/recibo|sem envio/);
  });

  it("409 diz os nomes, mantém o requestId no reenvio e relê a lista só ao fechar", async () => {
    const user = userEvent.setup();
    setup(fail(409, "CHARGE_NOT_PAYABLE", [{ field: "items[1]", message: "João Pereira: a cobrança não está mais em aberto" }]));
    const dialog = await open();
    await user.click(confirm());
    expect(await dialog.findByText("João Pereira: a cobrança não está mais em aberto")).toBeInTheDocument();
    await user.click(confirm());
    await waitFor(() => expect(sent).toHaveLength(2));
    expect(sent[1].requestId).toBe(sent[0].requestId);
    expect(onStale).not.toHaveBeenCalled();
    await user.click(dialog.getByRole("button", { name: "Cancelar" }));
    expect(onStale).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onDone).not.toHaveBeenCalled();
  });

  it.each([
    [404, "NOT_FOUND", "Alguma cobrança não existe mais ou não está ao seu alcance. Nada foi salvo.", 1],
    [409, "CONFLICT", "Este pedido já tinha sido enviado com outros dados. Feche e confira a lista antes de registrar de novo.", 1],
    [403, "FORBIDDEN", "Você não tem permissão para registrar pagamentos. Nada foi salvo.", 0],
  ])("erro %s fica em texto na janela", async (status, code, text, reloads) => {
    const user = userEvent.setup();
    setup(fail(status, code));
    const dialog = await open();
    await user.click(confirm());
    expect(await dialog.findByRole("alert")).toHaveTextContent(text);
    await user.click(dialog.getByRole("button", { name: "Cancelar" }));
    expect(onStale).toHaveBeenCalledTimes(reloads);
  });

  it("duplo clique envia uma vez", async () => {
    const user = userEvent.setup();
    const hold = gate();
    setup(async () => (await hold.opened, HttpResponse.json(paid(2, 0), { status: 201 })));
    await open();
    await user.click(confirm());
    await user.click(confirm());
    hold.release();
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
    expect(sent).toHaveLength(1);
    expect(screen.getByTestId("toast-live")).toHaveTextContent("2 recibos serão enviados por e-mail.");
  });

  it("RN-ASS-28: livre em Somente leitura; o suporte sem liberação segue travado", async () => {
    const { unmount } = setup(undefined, true);
    await open();
    expect(confirm()).not.toHaveAttribute("aria-disabled");
    unmount();
    setup(undefined, "Somente consulta");
    await open();
    expect(confirm()).toHaveAttribute("aria-disabled", "true");
  });

  it("não tem violações no axe nos dois temas", async () => {
    for (const dark of [false, true]) {
      setDevicePrefersDark(dark);
      const { unmount } = setup();
      await open();
      expect(await axeViolations(document.body)).toEqual([]);
      unmount();
    }
  });
});
