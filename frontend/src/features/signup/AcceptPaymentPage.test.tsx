import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter, Route, Routes } from "react-router";
import { FIRST_INVOICE_IDS, firstInvoiceMock, resetFirstInvoiceMock, SIGNUP_ID } from "@/mocks/signup";
import { server } from "@/mocks/server";
import { resetPlatformDocuments, setMockDocumentVersion } from "@/mocks/platformDocuments";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { ThemeProvider } from "@/theme/ThemeProvider";
import { AcceptPaymentPage } from "./AcceptPaymentPage";

function open(id: string = SIGNUP_ID, search = "") {
  return render(
    <ThemeProvider>
      <MemoryRouter initialEntries={[`/cadastro/aceite/${id}${search}`]}>
        <Routes>
          <Route path="/cadastro/aceite/:signupId" element={<AcceptPaymentPage />} />
          <Route path="/cadastro" element={<h1>Tela do cadastro</h1>} />
          <Route path="/entrar" element={<h1>Tela de entrada</h1>} />
          <Route path="/simulador/pagamento/:id" element={<h1>Página do provedor</h1>} />
        </Routes>
      </MemoryRouter>
    </ThemeProvider>,
  );
}

async function accept(user: ReturnType<typeof userEvent.setup>) {
  for (const name of [/Termos de uso/, /tratamento de dados/, /política de privacidade/]) await user.click(await screen.findByRole("checkbox", { name }));
}

describe("AcceptPaymentPage (RF-CAD-03)", () => {
  beforeEach(() => {
    resetFirstInvoiceMock();
    resetPlatformDocuments();
  });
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
    expect(screen.getByRole("button", { name: /^Pagar R\$/ })).toBeDisabled();
    await user.click(screen.getByRole("checkbox", { name: /tratamento de dados/ }));
    await user.click(screen.getByRole("checkbox", { name: /política de privacidade/ }));
    expect(screen.getByRole("button", { name: /^Pagar R\$/ })).toBeEnabled();
    expect(firstInvoiceMock.payments).toBe(0);
  });

  it("RF-PNL-07 CA8: Ler abre o texto atual; versão nova depois de a tela abrir desmarca os aceites e nada é pago", async () => {
    const user = userEvent.setup();
    open();
    await user.click(await screen.findByRole("button", { name: "Ler os Termos de uso" }));
    expect(within(await screen.findByRole("dialog")).getByRole("heading", { name: "1. O que é o ctcore" })).toBeInTheDocument();
    expect(await axeViolations(document.body)).toEqual([]);
    await user.keyboard("{Escape}");
    await accept(user);
    setMockDocumentVersion("TERMS", 2);
    await user.click(screen.getByRole("button", { name: /^Pagar R\$/ }));
    expect(await screen.findByText(/ganharam uma versão nova/)).toBeInTheDocument();
    for (const box of screen.getAllByRole("checkbox", { name: /Li e aceito/ })) expect(box).not.toBeChecked();
    expect(firstInvoiceMock.payments).toBe(0);
  });

  it("issue 1005: Pagar leva à página do provedor, só com os aceites", async () => {
    const user = userEvent.setup();
    open();
    await accept(user);
    await user.click(screen.getByRole("button", { name: /^Pagar R\$/ }));
    expect(await screen.findByRole("heading", { name: "Página do provedor" })).toBeInTheDocument();
    expect(firstInvoiceMock.payments).toBe(1);
  });

  it("CA19: a volta com falha mostra Não Concluído e Tentar de novo volta ao pagamento", async () => {
    firstInvoiceMock.result = "WAITING";
    const user = userEvent.setup();
    open(SIGNUP_ID, "?retorno=falha");
    expect(await screen.findByRole("heading", { name: "Não Concluído" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByText("Plano base")).toBeInTheDocument();
  });

  it("CA11: boleto pendente mostra o vencimento e o link, e Pagar avisa", async () => {
    Object.assign(firstInvoiceMock, { result: "WAITING", boleto: { dueOn: "2026-12-11", url: "https://boleto.test/1", outdated: false } });
    open(SIGNUP_ID, "?retorno=pendente");
    expect(await screen.findByRole("heading", { name: "Ainda Não Confirmado" })).toBeInTheDocument();
    expect(screen.getByText(/Vence em 11\/12\/2026/)).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole("button", { name: "Voltar ao pagamento" }));
    expect(await screen.findByText(/Não pague duas vezes/)).toBeInTheDocument();
  });

  it("CA19: a volta consulta sozinha a cada 5 s e ativa quando o servidor confirma", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    firstInvoiceMock.result = "WAITING";
    open(SIGNUP_ID, "?retorno=sucesso");
    expect(await screen.findByRole("heading", { name: "Confirmando o Pagamento" })).toBeInTheDocument();
    firstInvoiceMock.activated = true;
    await act(() => vi.advanceTimersByTimeAsync(5000));
    await waitFor(() => expect(screen.getByRole("heading", { name: "Sua Academia Está Ativa" })).toBeInTheDocument());
  });

  it("CA8: total zerado pelo cupom ativa sem escolher forma de pagamento", async () => {
    const user = userEvent.setup();
    open(FIRST_INVOICE_IDS.free);
    await accept(user);
    expect(screen.queryByText(/página do Mercado Pago/)).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Ativar Minha Academia" }));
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
    await user.click(screen.getByRole("button", { name: /^Pagar R\$/ }));
    expect(await screen.findByText(/O pagamento está indisponível agora/)).toBeInTheDocument();
  });

  it("CA3: 503 sem corpo ao pagar não afirma que nada foi cobrado", async () => {
    server.use(http.post("*/public/signup/:id/payment", () => new HttpResponse(null, { status: 503 })));
    const user = userEvent.setup();
    open();
    await accept(user);
    await user.click(screen.getByRole("button", { name: /^Pagar R\$/ }));
    expect(await screen.findByText(/não dá para saber se foi salvo/)).toBeInTheDocument();
    expect(screen.queryByText(/O pagamento está indisponível agora/)).not.toBeInTheDocument();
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
