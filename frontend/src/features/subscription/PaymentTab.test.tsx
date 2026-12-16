import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { setup, view } from "./testSetup";

const at = "/configuracoes/assinatura?aba=pagamento";
let calls: { path: string; body?: Record<string, unknown>; headers?: Record<string, string | null> }[];
beforeEach(() => {
  calls = [];
});
const record = (method: "put" | "post", path: string, answer: () => Response) =>
  server.use(
    http[method](`/api/v1${path}`, async ({ request }) => {
      calls.push({ path, body: (await request.json().catch(() => ({}))) as Record<string, unknown>, headers: { reauth: request.headers.get("X-Reauth-Token") } });
      return answer();
    }),
  );

describe("PaymentTab · cartão", () => {
  it("CA11: troca o cartão mandando só o código de uso único", async () => {
    const user = userEvent.setup();
    setup("COORDINATOR", at);
    record("put", "/subscription/card", () => HttpResponse.json({ saved: true, renewAutomatically: true }));
    expect(await screen.findByText(/Cartão guardado, renovação automática/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Trocar cartão" }));
    await user.type(screen.getByLabelText(/Número do cartão/), "4242424242424242");
    await user.type(screen.getByLabelText(/Nome impresso/), "Fulano de Tal");
    await user.type(screen.getByLabelText(/Validade/), "12/99");
    await user.type(screen.getByLabelText(/Código de segurança/), "123");
    await user.click(screen.getByRole("button", { name: "Guardar Cartão" }));
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(Object.keys(calls[0]!.body!)).toEqual(["cardToken"]);
    expect(String(calls[0]!.body!.cardToken)).toMatch(/^sim-card-4242-/);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("CA11: provedor desligado mostra o erro e mantém a janela", async () => {
    const user = userEvent.setup();
    setup("COORDINATOR", at, { view: { ...view, card: { saved: false, renewAutomatically: false } } });
    record("put", "/subscription/card", () => HttpResponse.json({ code: "PAYMENT_UNAVAILABLE" }, { status: 503 }));
    await user.click(await screen.findByRole("button", { name: "Cadastrar cartão" }));
    await user.type(screen.getByLabelText(/Número do cartão/), "4242424242424242");
    await user.type(screen.getByLabelText(/Nome impresso/), "Fulano de Tal");
    await user.type(screen.getByLabelText(/Validade/), "12/99");
    await user.type(screen.getByLabelText(/Código de segurança/), "123");
    await user.click(screen.getByRole("button", { name: "Guardar Cartão" }));
    expect(await screen.findByText(/pagamento está indisponível/)).toBeInTheDocument();
  });
});

describe("PaymentTab · dados de cobrança", () => {
  it("CA12: mostra o titular com máscara e salva só dígitos; vazio limpa", async () => {
    const user = userEvent.setup();
    setup("COORDINATOR", at);
    record("put", "/subscription/billing", () => HttpResponse.json(view.billing));
    const doc = await screen.findByLabelText(/^CNPJ ou CPF/);
    expect(doc).toHaveValue("11.222.333/0001-81");
    await user.clear(screen.getByLabelText(/^E-mail das Faturas/));
    await user.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]!.body).toEqual({ holderName: "Academia Alfa Ltda", holderDocument: "11222333000181", billingEmail: null });
  });

  it("CA12: documento ou e-mail inválido não envia e mostra o erro no campo", async () => {
    const user = userEvent.setup();
    setup("COORDINATOR", at);
    record("put", "/subscription/billing", () => HttpResponse.json(view.billing));
    const doc = await screen.findByLabelText(/^CNPJ ou CPF/);
    await user.clear(doc);
    await user.type(doc, "12345678900");
    await user.clear(screen.getByLabelText(/^E-mail das Faturas/));
    await user.type(screen.getByLabelText(/^E-mail das Faturas/), "sem-arroba");
    await user.click(screen.getByRole("button", { name: "Salvar" }));
    expect(await screen.findByText(/CPF ou CNPJ digitado não é válido/)).toBeInTheDocument();
    expect(screen.getByText("Informe um e-mail válido.")).toBeInTheDocument();
    expect(calls).toHaveLength(0);
  });

  it("CA12: o erro do servidor cai no campo", async () => {
    const user = userEvent.setup();
    setup("COORDINATOR", at);
    record("put", "/subscription/billing", () => HttpResponse.json({ code: "VALIDATION_ERROR", fields: [{ field: "billingEmail", message: "x" }] }, { status: 400 }));
    await user.click(await screen.findByRole("button", { name: "Salvar" }));
    expect(await screen.findByText("Informe um e-mail válido.")).toBeInTheDocument();
  });
});

describe("PaymentTab · caminhos de erro e fechar", () => {
  it("erro sem campo ao salvar a cobrança mostra o aviso geral", async () => {
    const user = userEvent.setup();
    setup("COORDINATOR", at);
    record("put", "/subscription/billing", () => HttpResponse.json({ code: "INTERNAL" }, { status: 500 }));
    await user.click(await screen.findByRole("button", { name: "Salvar" }));
    expect(await screen.findByText(/Não foi possível salvar/)).toBeInTheDocument();
  });

  it("Esc fecha a janela do cartão", async () => {
    const user = userEvent.setup();
    setup("COORDINATOR", at);
    await user.click(await screen.findByRole("button", { name: "Trocar cartão" }));
    await screen.findByRole("dialog");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it.each([
    ["INVALID_TWO_FACTOR_CODE", 401, /O código não confere/, true],
    ["TOO_MANY", 429, /Muitas tentativas/, false],
    ["INTERNAL", 500, /Não foi possível cancelar/, false],
  ])("cancelar: erro %s aparece na janela, e Esc fecha", async (code, status, text, twoFactor) => {
    const user = userEvent.setup();
    setup("COORDINATOR", at, { twoFactor });
    await user.click(await screen.findByRole("button", { name: "Cancelar Assinatura" }));
    const dialog = await screen.findByRole("dialog", { name: "Cancelar Assinatura" });
    record("post", "/auth/reauth", () => HttpResponse.json({ code }, { status }));
    await user.type(within(dialog).getByLabelText("Digite a palavra"), "CANCELAR");
    await user.type(within(dialog).getByLabelText("Sua Senha"), "senha-teste-1");
    if (twoFactor) await user.type(within(dialog).getByLabelText(/Código das Duas Etapas/), "123456");
    await user.click(within(dialog).getByRole("button", { name: "Confirmar Cancelamento" }));
    expect(await within(dialog).findByText(text)).toBeInTheDocument();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
});

describe("PaymentTab · cancelar", () => {
  const open = async (user: ReturnType<typeof userEvent.setup>, twoFactor = false) => {
    setup("COORDINATOR", at, { twoFactor });
    await user.click(await screen.findByRole("button", { name: "Cancelar Assinatura" }));
    return screen.findByRole("dialog", { name: "Cancelar Assinatura" });
  };

  it("RF-ASS-03, RN-ASS-10, CA14: mostra a data e o prazo e só cancela com a palavra e a senha, com o token de reautenticação", async () => {
    const user = userEvent.setup();
    const dialog = await open(user);
    expect(dialog).toHaveTextContent("até 01/01/2027");
    expect(dialog).toHaveTextContent("30 dias, até 31/01/2027");
    record("post", "/auth/reauth", () => HttpResponse.json({ reauthToken: "tok-1" }));
    record("post", "/subscription/cancel", () => HttpResponse.json({ accessUntil: "2027-01-01", exportUntil: "2027-01-31" }));
    await user.type(within(dialog).getByLabelText("Sua Senha"), "senha-teste-1");
    await user.click(within(dialog).getByRole("button", { name: "Confirmar Cancelamento" }));
    expect(await within(dialog).findByText("Digite exatamente CANCELAR.")).toBeInTheDocument();
    expect(calls).toHaveLength(0);
    await user.type(within(dialog).getByLabelText("Digite a palavra"), "cancelar");
    await user.click(within(dialog).getByRole("button", { name: "Confirmar Cancelamento" }));
    await waitFor(() => expect(calls.map((c) => c.path)).toEqual(["/auth/reauth", "/subscription/cancel"]));
    expect(calls[0]!.body).toEqual({ action: "CANCEL_SUBSCRIPTION", password: "senha-teste-1" });
    expect(calls[1]!.headers!.reauth).toBe("tok-1");
    expect(calls[1]!.body).toEqual({ confirmation: "CANCELAR" });
  });

  it("RF-ASS-03, RN-ASS-10, CA14: senha errada não cancela e mostra o erro no campo", async () => {
    const user = userEvent.setup();
    const dialog = await open(user);
    record("post", "/auth/reauth", () => HttpResponse.json({ code: "INVALID_CREDENTIALS" }, { status: 401 }));
    record("post", "/subscription/cancel", () => HttpResponse.json({}));
    await user.type(within(dialog).getByLabelText("Digite a palavra"), "CANCELAR");
    await user.type(within(dialog).getByLabelText("Sua Senha"), "errada");
    await user.click(within(dialog).getByRole("button", { name: "Confirmar Cancelamento" }));
    expect(await within(dialog).findByText("A senha não confere.")).toBeInTheDocument();
    expect(calls.map((c) => c.path)).toEqual(["/auth/reauth"]);
  });

  it("RF-ASS-03, RN-ASS-10, CA14: com duas etapas pede o código e o manda na reautenticação", async () => {
    const user = userEvent.setup();
    const dialog = await open(user, true);
    record("post", "/auth/reauth", () => HttpResponse.json({ reauthToken: "tok-2" }));
    record("post", "/subscription/cancel", () => HttpResponse.json({}));
    await user.type(within(dialog).getByLabelText("Digite a palavra"), "CANCELAR");
    await user.type(within(dialog).getByLabelText("Sua Senha"), "senha-teste-1");
    await user.type(within(dialog).getByLabelText(/Código das Duas Etapas/), "123456");
    await user.click(within(dialog).getByRole("button", { name: "Confirmar Cancelamento" }));
    await waitFor(() => expect(calls).toHaveLength(2));
    expect(calls[0]!.body).toEqual({ action: "CANCEL_SUBSCRIPTION", password: "senha-teste-1", code: "123456" });
  });

  it("CA15: com cancelamento agendado não há botão de cancelar e o texto traz as datas", async () => {
    setup("COORDINATOR", at, { view: { ...view, status: "CANCEL_SCHEDULED" } });
    expect(await screen.findByText("A assinatura funciona até 01/01/2027; exporte seus dados até 31/01/2027.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Cancelar Assinatura" })).toBeNull();
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("CA16: a janela de cancelar passa no axe a 360 px no tema %s", async (_n, dark) => {
    const user = userEvent.setup();
    setDevicePrefersDark(dark);
    window.innerWidth = 360;
    const dialog = await open(user, true);
    expect(await axeViolations(dialog)).toEqual([]);
  });
});

describe("PaymentTab · cancelada", () => {
  it("RF-ASS-03, CA4: Cancelada mostra o prazo de exportação e não oferece cancelar", async () => {
    setup("COORDINATOR", at, { view: { ...view, status: "CANCELED", exportUntil: "2027-01-31" } });
    expect(await screen.findByText(/cancelada; exporte seus dados até 31\/01\/2027/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Cancelar assinatura" })).toBeNull();
  });

  it("RF-ASS-03, CA4: Encerrada mostra que o prazo acabou e não oferece cancelar", async () => {
    setup("COORDINATOR", at, { view: { ...view, status: "CLOSED" } });
    expect(await screen.findByText(/encerrada e o prazo de exportação acabou/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Cancelar assinatura" })).toBeNull();
  });
});
