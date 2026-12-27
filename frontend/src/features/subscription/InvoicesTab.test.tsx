import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { vi } from "vitest";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { invoices, setup } from "./testSetup";

const at = "/configuracoes/assinatura?aba=faturas";
let payments: { key: string | null; body: string }[];
const onPay = (status = 200) =>
  server.use(
    http.post("/api/v1/subscription/invoices/:id/payments", async ({ request }) => {
      payments.push({ key: request.headers.get("Idempotency-Key"), body: await request.text() });
      return status === 200 ? HttpResponse.json({ attemptId: "t1", checkoutUrl: "/simulador/pagamento/abc" }) : HttpResponse.json({ code: "PAYMENT_UNAVAILABLE" }, { status });
    }),
  );
beforeEach(() => {
  payments = [];
});

describe("InvoicesTab", () => {
  it("CA6: da mais nova para a mais antiga; paga tem Recibo, aberta tem Pagar", async () => {
    setup("COORDINATOR", at);
    const items = within((await screen.findByRole("button", { name: /Pagar a fatura/ })).closest("ul")!).getAllByRole("listitem");
    expect(items.map((i) => i.textContent?.slice(0, 23))).toEqual(["01/12/2026 a 01/01/2027", "01/11/2026 a 01/12/2026", "01/10/2026 a 01/11/2026"]);
    expect(within(items[0]!).getByRole("button", { name: /Pagar a fatura/ })).toBeInTheDocument();
    expect(within(items[1]!).getByRole("button", { name: /Recibo da fatura/ })).toBeInTheDocument();
    expect(within(items[0]!).queryByRole("button", { name: /Recibo/ })).toBeNull();
  });

  it("CA6: sem faturas mostra o estado vazio", async () => {
    setup("COORDINATOR", at, { invoices: [] });
    expect(await screen.findByText("Nenhuma fatura ainda")).toBeInTheDocument();
  });

  it("issue 1005: Pagar vai direto à página do provedor, com a chave e sem corpo", async () => {
    const user = userEvent.setup();
    setup("COORDINATOR", at);
    onPay();
    await user.click(await screen.findByRole("button", { name: /Pagar a fatura/ }));
    await waitFor(() => expect(payments).toHaveLength(1));
    expect(payments[0]!.key).toBeTruthy();
    expect(payments[0]!.body).toBe("");
  });

  it("CA8: provedor desligado (503) mostra erro claro e a fatura segue aberta", async () => {
    const user = userEvent.setup();
    setup("COORDINATOR", at);
    onPay(503);
    await user.click(await screen.findByRole("button", { name: /Pagar a fatura/ }));
    expect(await screen.findByText(/pagamento está indisponível/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Pagar a fatura/ })).toBeEnabled();
  });

  it("CA11: fatura com boleto mostra o aviso, o vencimento e o link", async () => {
    setup("COORDINATOR", at, { invoices: [{ ...invoices[1]!, boleto: { dueOn: "2026-12-11", url: "https://boleto.test/1", outdated: false } }] });
    expect(await screen.findByText(/Boleto gerado, aguardando confirmação, com vencimento em 11\/12\/2026\. Não pague duas vezes/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Abrir boleto" })).toHaveAttribute("href", "https://boleto.test/1");
  });

  it("CA19: a volta com pagamento confirmado mostra Fatura paga", async () => {
    server.use(http.get("/api/v1/subscription/payments/t1", () => HttpResponse.json({ status: "APPROVED", result: "PAID", boleto: null, checkoutUrl: null, expiresAt: null })));
    setup("COORDINATOR", at + "&pagamento=t1&resultado=sucesso");
    expect(await screen.findByText(/Fatura paga/)).toBeInTheDocument();
    await userEvent.setup().click(screen.getAllByRole("button", { name: "Fechar" })[0]!);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("CA10: o recibo mostra a composição e Imprimir chama a impressão do navegador", async () => {
    const user = userEvent.setup();
    const print = vi.spyOn(window, "print").mockImplementation(() => {});
    setup("COORDINATOR", at);
    await user.click((await screen.findAllByRole("button", { name: /Recibo da fatura/ }))[0]!);
    const dialog = await screen.findByRole("dialog", { name: "Recibo" });
    expect(await within(dialog).findByText("Academia Alfa Ltda")).toBeInTheDocument();
    expect(within(dialog).getByText("11.222.333/0001-81")).toBeInTheDocument();
    expect(within(dialog).getByText("Pix")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Imprimir" }));
    expect(print).toHaveBeenCalledOnce();
    await user.click(within(dialog).getAllByRole("button", { name: "Fechar" })[0]!);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    print.mockRestore();
  });

  it.each([
    ["DEBIT_CARD", "Cartão"],
    ["MP_BALANCE", "Saldo do Mercado Pago"],
  ] as const)("issue 1005: o recibo de fatura paga com %s mostra o nome do meio", async (paymentMethod, name) => {
    const user = userEvent.setup();
    setup("COORDINATOR", at, { invoices: [{ ...invoices[0]!, status: "PAID", paidAt: "2026-10-10T13:00:00Z", paymentMethod }] });
    await user.click(await screen.findByRole("button", { name: /Recibo da fatura/ }));
    expect(await within(await screen.findByRole("dialog", { name: "Recibo" })).findByText(name)).toBeInTheDocument();
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("CA16: faturas e recibo passam no axe a 360 px no tema %s", async (_n, dark) => {
    const user = userEvent.setup();
    setDevicePrefersDark(dark);
    window.innerWidth = 360;
    setup("COORDINATOR", at, { invoices: [{ ...invoices[1]!, boleto: { dueOn: "2026-12-11", url: "https://boleto.test/1", outdated: false } }, invoices[0]!] });
    await screen.findByRole("button", { name: /Pagar a fatura/ });
    expect(await axeViolations(document.body)).toEqual([]);
    await user.click((await screen.findAllByRole("button", { name: /Recibo da fatura/ }))[0]!);
    const dialog = await screen.findByRole("dialog", { name: "Recibo" });
    await within(dialog).findByText("Academia Alfa Ltda");
    expect(await axeViolations(dialog)).toEqual([]);
  });
});
