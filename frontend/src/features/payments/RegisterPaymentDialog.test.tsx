import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { SessionProvider } from "@/features/auth/SessionProvider";
import { ReadOnlyContext } from "@/features/subscription/ReadOnlyContext";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { ToastProvider } from "@/components/ui/toast";
import { ThemeProvider } from "@/theme/ThemeProvider";
import { RegisterPaymentDialog } from "./RegisterPaymentDialog";

const charge = { student: "Marina Teixeira", label: "Jiu-Jitsu · 10/2026", dueOn: "2026-10-10", unitName: "Tijuca" };
const session = { account: { id: "a", email: "x@x.com", name: "Carla Mendes" }, links: [{ id: "l1", organizationId: "o", organizationName: "Alfa", role: "ADMINISTRATOR", unitIds: [] }], activeLinkId: "l1", twoFactor: { enabled: false, required: false } };

function setup(props: Partial<Parameters<typeof RegisterPaymentDialog>[0]> = {}, readOnly: boolean | string = false) {
  server.use(http.get("/api/v1/auth/session", () => HttpResponse.json(session)));
  return render(
    <ThemeProvider>
<ToastProvider>
      <SessionProvider>
        <ReadOnlyContext.Provider value={readOnly}>
          <RegisterPaymentDialog chargeId="c1" charge={charge} amountCents={5000} payerEmail="marina.teixeira@email.example" onClose={() => {}} onPaid={() => {}} {...props} />
        </ReadOnlyContext.Provider>
      </SessionProvider>
    </ToastProvider>
</ThemeProvider>,
  );
}

describe("RegisterPaymentDialog (RF-COB-04)", () => {
  it("CA9 (#422): a janela não tem violações no axe nos dois temas", async () => {
    for (const dark of [false, true]) {
      setDevicePrefersDark(dark);
      const { unmount } = setup();
      await screen.findByRole("dialog", { name: "Registrar Pagamento" });
      expect(await axeViolations(document.body)).toEqual([]);
      unmount();
    }
  });

  it("CA7/CA8: bloco da cobrança, quatro meios em cartões, valor desabilitado, e-mail do pagador, sem Lançado por", async () => {
    setup();
    const dialog = within(await screen.findByRole("dialog", { name: "Registrar Pagamento" }));
    expect(dialog.getByText("Marina Teixeira · Jiu-Jitsu · 10/2026 · vence 10/10/2026")).toBeInTheDocument();
    expect(dialog.getByText("Valor da cobrança: R$ 50,00")).toBeInTheDocument();
    expect(dialog.getAllByRole("radio").map((r) => r.closest("label")?.textContent)).toEqual(["Dinheiro", "Pix na Chave da Academia", "Cartão na Maquininha", "Transferência"]);
    expect(dialog.getByRole("radio", { name: "Dinheiro" })).toBeChecked();
    expect(dialog.getByLabelText("Valor")).toBeDisabled();
    expect(dialog.getByText("Igual ao da cobrança: não existe pagamento parcial")).toBeInTheDocument();
    expect(dialog.getByText("Para marina.teixeira@email.example · recibo da Tijuca")).toBeInTheDocument();
    expect(dialog.queryByText(/Lançado por/)).toBeNull();
  });

  it("CA8: sem e-mail cadastrado a caixa fica desmarcada e desabilitada e o recibo não é pedido", async () => {
    let body: Record<string, unknown> = {};
    server.use(
      http.post("/api/v1/charges/c1/payments", async ({ request }) => {
        body = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({ id: "p", chargeId: "c1", receipt: { number: 3, code: "ABCDEF0123456789" }, receiptEmail: "NOT_REQUESTED" }, { status: 201 });
      }),
    );
    setup({ payerEmail: null });
    const dialog = within(await screen.findByRole("dialog", { name: "Registrar Pagamento" }));
    const box = dialog.getByLabelText("Enviar Recibo por E-mail");
    expect(box).not.toBeChecked();
    expect(box).toBeDisabled();
    expect(dialog.getByText(/sem e-mail cadastrado/)).toBeInTheDocument();
    await userEvent.setup().click(dialog.getByRole("button", { name: "Registrar pagamento" }));
    await dialog.findByText("Recibo Número 3");
    expect(screen.getByTestId("toast-live")).toHaveTextContent("Pagamento registrado.");
    expect(dialog.queryByRole("status")).toBeNull();
    expect(body).toMatchObject({ method: "CASH", amountCents: 5000, sendReceipt: false });
  });

  it("data passada vai como paidAt, desmarcar o e-mail não pede envio, e o aviso do e-mail aparece no sucesso", async () => {
    let body: Record<string, unknown> = {};
    server.use(
      http.post("/api/v1/charges/c1/payments", async ({ request }) => {
        body = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({ id: "p", chargeId: "c1", receipt: { number: 3, code: "ABCDEF0123456789" }, receiptEmail: "FAILED" }, { status: 201 });
      }),
    );
    const onPaid = vi.fn();
    setup({ onPaid });
    const dialog = within(await screen.findByRole("dialog", { name: "Registrar Pagamento" }));
    const user = userEvent.setup();
    fireEvent.change(dialog.getByLabelText("Data do Pagamento"), { target: { value: "2026-01-02" } });
    await user.click(dialog.getByLabelText("Enviar Recibo por E-mail"));
    await user.click(dialog.getByRole("button", { name: "Registrar pagamento" }));
    expect(await dialog.findByText("Recibo Número 3")).toBeInTheDocument();
    expect(dialog.getByText(/e-mail do recibo não saiu/)).toBeInTheDocument();
    expect(body).toMatchObject({ method: "CASH", amountCents: 5000, sendReceipt: false });
    expect(new Date(body.paidAt as string).getFullYear()).toBe(2026);
    expect(onPaid).toHaveBeenCalledOnce();
  });

  it("#652 CA8: não há Lançado por nem a nota de taxa do pagamento manual", async () => {
    setup();
    const dialog = await screen.findByRole("dialog", { name: "Registrar Pagamento" });
    expect(dialog).not.toHaveTextContent(/Lançado por/);
    expect(dialog).not.toHaveTextContent(/sem taxa/i);
  });

  it("RN-ASS-28: com a assinatura em Somente leitura o pagamento é registrado", async () => {
    server.use(http.post("/api/v1/charges/c1/payments", () => HttpResponse.json({ id: "p", chargeId: "c1", receipt: { number: 3, code: "ABCDEF0123456789" }, receiptEmail: "SENT" }, { status: 201 })));
    setup({}, true);
    const dialog = within(await screen.findByRole("dialog", { name: "Registrar Pagamento" }));
    const submit = dialog.getByRole("button", { name: "Registrar pagamento" });
    expect(submit).not.toHaveAttribute("aria-disabled");
    await userEvent.setup().click(submit);
    expect(await dialog.findByText("Recibo Número 3")).toBeInTheDocument();
  });

  it("RN-PNL-03: o suporte sem liberação continua sem registrar, com o motivo", async () => {
    let sent = 0;
    server.use(http.post("/api/v1/charges/c1/payments", () => ((sent += 1), HttpResponse.json({}, { status: 201 }))));
    setup({}, "Suporte somente para consulta.");
    const dialog = within(await screen.findByRole("dialog", { name: "Registrar Pagamento" }));
    const submit = dialog.getByRole("button", { name: "Registrar pagamento" });
    expect(submit).toHaveAttribute("aria-disabled", "true");
    expect(submit).toHaveAccessibleDescription("Suporte somente para consulta.");
    await userEvent.setup().click(submit);
    expect(sent).toBe(0);
  });

  describe("#652 Baixar recibo (D4)", () => {
    const files: { name: string; blob: Blob }[] = [];
    let blob: Blob | undefined;
    beforeEach(() => {
      files.length = 0;
      URL.createObjectURL = vi.fn((b: Blob) => ((blob = b), "blob:1"));
      URL.revokeObjectURL = vi.fn();
      vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
        if (this.download) files.push({ name: this.download, blob: blob! });
      });
      server.use(
        http.post("/api/v1/charges/c1/payments", () => HttpResponse.json({ id: "p", chargeId: "c1", receipt: { number: 1, code: "ABCDEF0123456789" }, receiptEmail: "SENT" }, { status: 201 })),
      );
    });
    afterEach(() => vi.restoreAllMocks());

    async function pay() {
      setup();
      const dialog = within(await screen.findByRole("dialog", { name: "Registrar Pagamento" }));
      const user = userEvent.setup();
      await user.click(dialog.getByRole("button", { name: "Registrar pagamento" }));
      await user.click(await dialog.findByRole("button", { name: "Baixar Recibo" }));
    }

    it("CA6: baixa recibo-1.pdf com o conteúdo da rota com sessão", async () => {
      server.use(http.get("/api/v1/receipts/ABCDEF0123456789/pdf", () => new HttpResponse("%PDF-1.4\n%%EOF\n", { headers: { "Content-Type": "application/pdf" } })));
      await pay();
      await vi.waitFor(() => expect(files).toHaveLength(1));
      expect(files[0].name).toBe("recibo-1.pdf");
      expect(await files[0].blob.text()).toMatch(/^%PDF/);
    });

    it.each([404, 500])("CA7: a rota responde %i: aviso de erro e nenhum arquivo", async (status) => {
      server.use(http.get("/api/v1/receipts/ABCDEF0123456789/pdf", () => HttpResponse.json({ code: "X" }, { status })));
      await pay();
      expect(await screen.findByText("Não foi possível baixar o recibo. Tente de novo.")).toBeInTheDocument();
      expect(files).toHaveLength(0);
    });
  });
});
