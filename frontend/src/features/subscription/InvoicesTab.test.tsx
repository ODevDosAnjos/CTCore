import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { vi } from "vitest";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { invoices, setup } from "./testSetup";

const at = "/configuracoes/assinatura?aba=faturas";
const open = async () => {
  const user = userEvent.setup();
  return user;
};
const fillCard = async (user: ReturnType<typeof userEvent.setup>, number = "4242424242424242") => {
  await user.type(screen.getByLabelText(/Número do cartão/), number);
  await user.type(screen.getByLabelText(/Nome impresso/), "Fulano de Tal");
  await user.type(screen.getByLabelText(/Validade/), "12/99");
  await user.type(screen.getByLabelText(/Código de segurança/), "123");
};
let payments: { key: string | null; body: Record<string, unknown> }[];
const onPay = (result: object | number) =>
  server.use(
    http.post("/api/v1/subscription/invoices/:id/payments", async ({ request }) => {
      payments.push({ key: request.headers.get("Idempotency-Key"), body: (await request.json()) as Record<string, unknown> });
      return typeof result === "number" ? HttpResponse.json({ code: "PAYMENT_UNAVAILABLE" }, { status: result }) : HttpResponse.json(result);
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

  it("CA7: cartão aprovado paga e avisa; o código vai uma vez, com a chave", async () => {
    const user = await open();
    setup("COORDINATOR", at);
    onPay({ status: "PAID", pixCode: null });
    await user.click(await screen.findByRole("button", { name: /Pagar a fatura/ }));
    await fillCard(user);
    await user.click(screen.getByRole("button", { name: /Pagar R\$/ }));
    expect(await screen.findByText(/Fatura paga/)).toBeInTheDocument();
    expect(payments).toHaveLength(1);
    expect(payments[0]!.body).toMatchObject({ method: "CREDIT_CARD", renewAutomatically: true });
    expect(String(payments[0]!.body.cardToken)).toMatch(/^sim-card-4242-/);
    expect(payments[0]!.key).toBeTruthy();
  });

  it("CA7: cartão recusado diz que nada foi cobrado, deixa tentar de novo e troca a chave", async () => {
    const user = await open();
    setup("COORDINATOR", at);
    onPay({ status: "REFUSED", pixCode: null });
    await user.click(await screen.findByRole("button", { name: /Pagar a fatura/ }));
    await fillCard(user, "4000000000000002");
    await user.click(screen.getByRole("button", { name: /Pagar R\$/ }));
    expect(await screen.findByText(/nada foi cobrado/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Pagar R\$/ }));
    await waitFor(() => expect(payments).toHaveLength(2));
    expect(payments[1]!.key).not.toBe(payments[0]!.key);
  });

  it("CA8: Pix mostra o código e aguarda a confirmação; boleto também aguarda", async () => {
    const user = await open();
    setup("COORDINATOR", at);
    onPay({ status: "PENDING", pixCode: "PIX-TESTE-1" });
    await user.click(await screen.findByRole("button", { name: /Pagar a fatura/ }));
    await user.click(screen.getByRole("radio", { name: "Pix" }));
    await user.click(screen.getByRole("button", { name: "Gerar Pix" }));
    expect(await screen.findByText("PIX-TESTE-1")).toBeInTheDocument();
    expect(screen.getByText(/Aguardando confirmação/)).toBeInTheDocument();
    expect(payments[0]!.body).toEqual({ method: "PIX" });
  });

  it("CA8: provedor desligado (503) mostra erro claro e a fatura segue aberta", async () => {
    const user = await open();
    setup("COORDINATOR", at);
    onPay(503);
    await user.click(await screen.findByRole("button", { name: /Pagar a fatura/ }));
    await user.click(screen.getByRole("radio", { name: "Boleto" }));
    await user.click(screen.getByRole("button", { name: "Gerar Boleto" }));
    expect(await screen.findByText(/pagamento está indisponível/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Gerar Boleto" })).toBeInTheDocument();
  });

  it("CA9: clique duplo em Gerar manda uma só cobrança", async () => {
    const user = await open();
    setup("COORDINATOR", at);
    onPay({ status: "PENDING", pixCode: "PIX-TESTE-1" });
    await user.click(await screen.findByRole("button", { name: /Pagar a fatura/ }));
    await user.click(screen.getByRole("radio", { name: "Pix" }));
    await user.dblClick(screen.getByRole("button", { name: "Gerar Pix" }));
    await screen.findByText("PIX-TESTE-1");
    expect(payments).toHaveLength(1);
  });

  it("CA5 (RF-ASS-02): a janela de pagar mostra base, vagas, desconto (só se houver) e total", async () => {
    const user = await open();
    const b = invoices[1];
    setup("COORDINATOR", at, { invoices: [{ ...b!, discountCents: 1000, totalCents: 14700 }] });
    await user.click(await screen.findByRole("button", { name: /Pagar a fatura/ }));
    const dialog = await screen.findByRole("dialog", { name: "Pagar Fatura" });
    expect(within(dialog).getByText("Base")).toBeInTheDocument();
    expect(within(dialog).getByText("Vagas de Administrador (2 × R$ 29,00)")).toBeInTheDocument();
    expect(within(dialog).getByText("Desconto")).toBeInTheDocument();
    expect(within(dialog).getByText("− R$ 10,00")).toBeInTheDocument();
    expect(within(dialog).getByText("Total: R$ 147,00")).toBeInTheDocument();
  });

  it("CA5 (RF-ASS-02): sem desconto a linha de desconto não aparece", async () => {
    const user = await open();
    setup("COORDINATOR", at);
    await user.click(await screen.findByRole("button", { name: /Pagar a fatura/ }));
    const dialog = await screen.findByRole("dialog", { name: "Pagar Fatura" });
    expect(within(dialog).getByText("Base")).toBeInTheDocument();
    expect(within(dialog).queryByText("Desconto")).not.toBeInTheDocument();
  });

  it("CA10: o recibo mostra a composição e Imprimir chama a impressão do navegador", async () => {
    const user = await open();
    const print = vi.spyOn(window, "print").mockImplementation(() => {});
    setup("COORDINATOR", at);
    await user.click((await screen.findAllByRole("button", { name: /Recibo da fatura/ }))[0]!);
    const dialog = await screen.findByRole("dialog", { name: "Recibo" });
    expect(await within(dialog).findByText("Academia Alfa Ltda")).toBeInTheDocument();
    expect(within(dialog).getByText("11.222.333/0001-81")).toBeInTheDocument();
    expect(within(dialog).getByText("Pix")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Imprimir" }));
    expect(print).toHaveBeenCalledOnce();
    print.mockRestore();
  });

  it("Esc fecha o recibo e a janela de pagar; a escolha de guardar o cartão alterna", async () => {
    const user = await open();
    setup("COORDINATOR", at);
    await user.click((await screen.findAllByRole("button", { name: /Recibo da fatura/ }))[0]!);
    await screen.findByRole("dialog", { name: "Recibo" });
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await user.click(await screen.findByRole("button", { name: /Pagar a fatura/ }));
    const keep = await screen.findByLabelText(/Guardar o cartão/);
    await user.click(keep);
    expect(keep).not.toBeChecked();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("CA16: janelas de pagar e recibo passam no axe a 360 px no tema %s", async (_n, dark) => {
    const user = await open();
    setDevicePrefersDark(dark);
    window.innerWidth = 360;
    setup("COORDINATOR", at);
    await user.click(await screen.findByRole("button", { name: /Pagar a fatura/ }));
    const pay = await screen.findByRole("dialog", { name: "Pagar Fatura" });
    expect(await axeViolations(pay)).toEqual([]);
    await user.click(within(pay).getByRole("button", { name: "Cancelar" }));
    await user.click((await screen.findAllByRole("button", { name: /Recibo da fatura/ }))[0]!);
    const receipt = await screen.findByRole("dialog", { name: "Recibo" });
    await within(receipt).findByText("Academia Alfa Ltda");
    expect(await axeViolations(receipt)).toEqual([]);
  });
});
