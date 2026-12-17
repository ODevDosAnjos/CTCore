import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter, Route, Routes } from "react-router";
import { FIRST_INVOICE_IDS, firstInvoiceMock, resetFirstInvoiceMock, SIGNUP_ID } from "@/mocks/signup";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { ThemeProvider } from "@/theme/ThemeProvider";
import { AcceptPaymentPage } from "./AcceptPaymentPage";

function open(id: string = SIGNUP_ID) {
  return render(
    <ThemeProvider>
      <MemoryRouter initialEntries={[`/cadastro/aceite/${id}`]}>
        <Routes>
          <Route path="/cadastro/aceite/:signupId" element={<AcceptPaymentPage />} />
          <Route path="/cadastro" element={<h1>Tela do cadastro</h1>} />
          <Route path="/entrar" element={<h1>Tela de entrada</h1>} />
        </Routes>
      </MemoryRouter>
    </ThemeProvider>,
  );
}

async function accept(user: ReturnType<typeof userEvent.setup>) {
  for (const name of [/Termos de uso/, /tratamento de dados/, /política de privacidade/]) await user.click(await screen.findByRole("checkbox", { name }));
}

async function payByCard(user: ReturnType<typeof userEvent.setup>, number: string) {
  await user.type(screen.getByLabelText(/Número do cartão/), number);
  await user.type(screen.getByLabelText(/Nome impresso no cartão/), "Maria Teste");
  await user.type(screen.getByLabelText(/Validade \(MM\/AA\)/), "12/45");
  await user.type(screen.getByLabelText(/Código de segurança/), "123");
}

describe("AcceptPaymentPage (RF-CAD-03)", () => {
  beforeEach(() => resetFirstInvoiceMock());
  afterEach(() => vi.useRealTimers());

  it("CA1: mostra a etapa 3 de 3, a base, o total e os três aceites sem marcar", async () => {
    open();
    expect(await screen.findByText("Etapa 3 de 3: Aceite e Pagamento")).toBeInTheDocument();
    expect(screen.getByText("Plano base")).toBeInTheDocument();
    expect(screen.getByText("Total da primeira fatura")).toBeInTheDocument();
    for (const box of screen.getAllByRole("checkbox", { name: /Li e aceito/ })) expect(box).not.toBeChecked();
  });

  it("CA2: com cupom mostra o desconto e o total menor", async () => {
    open(FIRST_INVOICE_IDS.coupon);
    expect(await screen.findByText(/Desconto do cupom \(20%, 3 ciclos\)/)).toBeInTheDocument();
    const total = screen.getByText("Total da primeira fatura").closest("div")!;
    expect(within(total).getByText(/120,00/)).toBeInTheDocument();
  });

  it("CA5: o botão só habilita com os três aceites marcados", async () => {
    const user = userEvent.setup();
    open();
    await user.click(await screen.findByRole("checkbox", { name: /Termos de uso/ }));
    expect(screen.getByText("Marque os três aceites para continuar.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Pagar .* e Ativar/ })).toBeDisabled();
    await user.click(screen.getByRole("checkbox", { name: /tratamento de dados/ }));
    await user.click(screen.getByRole("checkbox", { name: /política de privacidade/ }));
    expect(screen.getByRole("button", { name: /Pagar .* e Ativar/ })).toBeEnabled();
    expect(firstInvoiceMock.payments).toBe(0);
  });

  it("CA6: cartão aprovado ativa a academia e oferece Entrar", async () => {
    const user = userEvent.setup();
    open();
    await accept(user);
    await payByCard(user, "4242424242424242");
    await user.click(screen.getByRole("button", { name: /Pagar .* e Ativar/ }));
    expect(await screen.findByRole("heading", { name: "Sua Academia Está Ativa" })).toBeInTheDocument();
    await user.click(screen.getByRole("link", { name: "Entrar" }));
    expect(await screen.findByRole("heading", { name: "Tela de entrada" })).toBeInTheDocument();
  });

  it("CA7: cartão recusado avisa que nada foi cobrado e deixa tentar de novo", async () => {
    const user = userEvent.setup();
    open();
    await accept(user);
    await payByCard(user, "4000000000000002");
    await user.click(screen.getByRole("button", { name: /Pagar .* e Ativar/ }));
    expect(await screen.findByText(/O cartão foi recusado e nada foi cobrado/)).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Sua Academia Está Ativa" })).not.toBeInTheDocument();
  });

  it("CA8: total zerado pelo cupom ativa sem escolher forma de pagamento", async () => {
    const user = userEvent.setup();
    open(FIRST_INVOICE_IDS.free);
    await accept(user);
    expect(screen.queryByText("Forma de Pagamento")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Ativar Minha Academia" }));
    expect(await screen.findByRole("heading", { name: "Sua Academia Está Ativa" })).toBeInTheDocument();
  });

  it("CA9: Pix fica pendente, consulta sozinho a cada 5 s e ativa quando o servidor confirma", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    open();
    await accept(user);
    await user.click(screen.getByRole("radio", { name: /Pix/ }));
    await user.click(screen.getByRole("button", { name: "Gerar Pix" }));
    expect(await screen.findByRole("heading", { name: "Aguardando o Pagamento" })).toBeInTheDocument();
    expect(screen.getByText("00020126SIMULADOR-PIX-0001")).toBeInTheDocument();
    await act(() => vi.advanceTimersByTimeAsync(11000));
    expect(await screen.findByRole("heading", { name: "Sua Academia Está Ativa" })).toBeInTheDocument();
  });

  it("CA10: cadastro inexistente ou vencido oferece recomeçar", async () => {
    const user = userEvent.setup();
    open("00000000-0000-0000-0000-00000000dead");
    expect(await screen.findByRole("heading", { name: "Cadastro Vencido" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Recomeçar o Cadastro" }));
    expect(await screen.findByRole("heading", { name: "Tela do cadastro" })).toBeInTheDocument();
  });

  it("CA10: e-mail ainda não confirmado manda voltar ao cadastro", async () => {
    const user = userEvent.setup();
    open(FIRST_INVOICE_IDS.emailPending);
    expect(await screen.findByRole("heading", { name: "Confirme o E-mail Primeiro" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Voltar ao Cadastro" }));
    expect(await screen.findByRole("heading", { name: "Tela do cadastro" })).toBeInTheDocument();
  });

  it("CA10: erro ao carregar mostra Tentar de Novo", async () => {
    const user = userEvent.setup();
    open(FIRST_INVOICE_IDS.error);
    const retry = await screen.findByRole("button", { name: "Tentar de Novo" });
    server.use(http.get("*/public/signup/:id/first-invoice", () => HttpResponse.json({ code: "INTERNAL_ERROR" }, { status: 500 })));
    await user.click(retry);
    expect(await screen.findByRole("button", { name: "Tentar de Novo" })).toBeInTheDocument();
  });

  it("CA10: pagamento indisponível (503) mantém a tela e avisa que nada foi cobrado", async () => {
    server.use(http.post("*/public/signup/:id/payment", () => HttpResponse.json({ code: "PAYMENT_UNAVAILABLE" }, { status: 503 })));
    const user = userEvent.setup();
    open();
    await accept(user);
    await user.click(screen.getByRole("radio", { name: /Pix/ }));
    await user.click(screen.getByRole("button", { name: "Gerar Pix" }));
    expect(await screen.findByText(/O pagamento está indisponível agora/)).toBeInTheDocument();
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("CA11: sem violações no axe a 360 px no tema %s", async (_n, dark) => {
    setDevicePrefersDark(dark);
    window.innerWidth = 360;
    const { container } = open(FIRST_INVOICE_IDS.coupon);
    await screen.findByText("Plano base");
    expect(await axeViolations(container)).toEqual([]);
  });
});
