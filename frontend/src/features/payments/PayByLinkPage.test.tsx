import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { delay, http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { App } from "@/App";
import { SessionProvider } from "@/features/auth/SessionProvider";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { currentLocation, LocationProbe } from "@/test/location";
import { ThemeProvider } from "@/theme/ThemeProvider";
import type { PublicCharge } from "./PayByLinkPage";

const open = (address: string) =>
  render(
    <ThemeProvider>
      <MemoryRouter initialEntries={[`/pagar/${address}`]}>
        <SessionProvider>
          <App />
          <LocationProbe />
        </SessionProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
const charge: PublicCharge = {
  status: "OPEN", academyName: "Academia Alfa", studentFirstName: "Lia", reference: "Jiu-Jitsu · nov/2026", dueOn: "2026-11-10", amountCents: 12000,
  online: true, paymentUnderReview: false, pendingBoleto: null, paidAt: null, timezone: "America/Sao_Paulo", receipt: null,
};
const paid: PublicCharge = { ...charge, status: "PAID", online: false, paidAt: "2026-11-04T15:00:00Z", receipt: { number: 7, suffix: "", code: "ABCDEF0123456789" } };
const gone = { status: "CLOSED", academyName: null, studentFirstName: null, reference: null, dueOn: null, amountCents: null, online: false, paymentUnderReview: false, pendingBoleto: null, paidAt: null, timezone: null, receipt: null } as PublicCharge;
const error = (status: number, code: string) => HttpResponse.json({ code, message: code, changed: false, fields: [], traceId: "t" }, { status });
const answer = (...list: PublicCharge[]) => server.use(http.get("/api/v1/public/charges/:code", () => HttpResponse.json(list.length > 1 ? list.shift()! : list[0])));

afterEach(() => vi.useRealTimers());

describe("PayByLinkPage (RN-COB-21, issue 1290)", () => {
  it("em aberto: os dados mínimos e Pagar, sem sessão, sem moldura e sem violações no axe nos dois temas; Pagar leva à página do provedor", async () => {
    for (const dark of [false, true]) {
      setDevicePrefersDark(dark);
      const { unmount } = open("link-aberto");
      expect(await screen.findByRole("heading", { level: 1, name: "Cobrança de Lia" })).toBeInTheDocument();
      for (const text of ["Academia Alfa", "Jiu-Jitsu · nov/2026", "R$ 120,00", "10/11/2026"]) expect(screen.getByText(text)).toBeInTheDocument();
      expect(screen.queryByRole("navigation")).toBeNull();
      expect(document.title).toBe("Pagar Cobrança");
      expect(await axeViolations(document.body)).toEqual([]);
      unmount();
    }
    open("link-aberto");
    await userEvent.setup().click(await screen.findByRole("button", { name: "Pagar R$ 120,00" }));
    expect(await screen.findByRole("button", { name: "Aprovar" })).toBeInTheDocument();
    expect(currentLocation().pathname).toBe("/simulador/pagamento/demo");
  });

  it("paga: confirmação, data no fuso da unidade e o PDF do recibo, sem passar o endereço adiante", async () => {
    open("link-pago");
    expect(await screen.findByText("Pagamento confirmado.")).toBeInTheDocument();
    expect(screen.getByText("04/11/2026 12h00")).toBeInTheDocument();
    const receipt = screen.getByRole("link", { name: "Baixar Recibo 7" });
    expect(receipt).toHaveAttribute("href", "/api/v1/public/receipts/ABCDEF0123456789/pdf");
    expect(receipt).toHaveAttribute("rel", "noreferrer");
    expect(screen.queryByRole("button", { name: /^Pagar/ })).toBeNull();
    expect(await axeViolations(document.body)).toEqual([]);
  });

  it("paga sem recibo e sem fuso, e recibo com sufixo", async () => {
    answer({ ...paid, paidAt: null, receipt: null });
    const first = open("x");
    expect(await screen.findByText("Pagamento confirmado.")).toBeInTheDocument();
    expect(screen.queryByText("Pago em")).toBeNull();
    expect(screen.queryByRole("link", { name: /Baixar Recibo/ })).toBeNull();
    first.unmount();
    answer({ ...paid, timezone: null, receipt: { number: 7, suffix: "A", code: "B" } });
    open("y");
    expect(await screen.findByRole("link", { name: "Baixar Recibo 7-A" })).toBeInTheDocument();
    expect(screen.getByText("04/11/2026 12h00")).toBeInTheDocument();
  });

  it.each([
    ["link-antigo", "Este Link Não Vale Mais", "Fale com a academia."],
    ["link-indisponivel", "Pagamento Indisponível no Momento", "Fale com a academia."],
    ["nao-existe", "Link Não Encontrado", /Confira se o endereço está completo/],
  ])("%s: só o aviso, sem dado de ninguém e sem violações no axe", async (code, title, text) => {
    open(code);
    expect(await screen.findByRole("heading", { name: title })).toBeInTheDocument();
    expect(screen.getByText(text)).toBeInTheDocument();
    for (const data of ["Academia Alfa", "R$ 120,00", /Lia/]) expect(screen.queryByText(data)).toBeNull();
    expect(screen.queryByRole("button", { name: /^Pagar/ })).toBeNull();
    expect(await axeViolations(document.body)).toEqual([]);
  });

  it("em conferência, sem pagamento online, com boleto e com dinheiro em análise", async () => {
    const review = open("link-conferencia");
    expect(await screen.findByText("O comprovante do Pix está em conferência na academia.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Pagar/ })).toBeNull();
    review.unmount();

    const offline = open("link-sem-online");
    expect(await screen.findByText("Pagamento online indisponível. Fale com a academia.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Entrar no Portal" })).toHaveAttribute("href", "/portal/financeiro");
    expect(screen.queryByRole("button", { name: /^Pagar/ })).toBeNull();
    expect(await axeViolations(document.body)).toEqual([]);
    offline.unmount();

    const boleto = open("link-boleto");
    expect(await screen.findByText(/boleto desta cobrança, com vencimento em 12\/11\/2026/)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /boleto/i })).toBeNull();
    expect(screen.getByRole("button", { name: "Pagar R$ 120,00" })).toBeInTheDocument();
    boleto.unmount();

    answer({ ...charge, paymentUnderReview: true });
    open("x");
    expect(await screen.findByRole("alert")).toHaveTextContent("Já há um pagamento desta cobrança em conferência");
    expect(screen.getByRole("button", { name: "Pagar R$ 120,00" })).toBeInTheDocument();
  });

  it("carregando, muitas tentativas e erro com nova tentativa", async () => {
    server.use(http.get("/api/v1/public/charges/:code", async () => (await delay(50), error(429, "TOO_MANY_REQUESTS"))));
    const first = open("x");
    expect(screen.getByRole("status")).toBeInTheDocument();
    expect(await screen.findByText("Muitas tentativas. Tente de novo mais tarde.")).toBeInTheDocument();
    expect(await axeViolations(document.body)).toEqual([]);
    first.unmount();

    let fail = true;
    server.use(http.get("/api/v1/public/charges/:code", () => (fail ? new HttpResponse(null, { status: 500 }) : HttpResponse.json(charge))));
    open("y");
    const retry = await screen.findByRole("button", { name: /Tentar de novo/i });
    fail = false;
    await userEvent.setup().click(retry);
    expect(await screen.findByRole("heading", { name: "Cobrança de Lia" })).toBeInTheDocument();
  });

  it.each([
    [503, "PAYMENT_UNAVAILABLE", "Pagamento online indisponível. Fale com a academia."],
    [429, "TOO_MANY_REQUESTS", "Muitas tentativas. Tente de novo mais tarde."],
    [500, "INTERNAL_ERROR", "Não foi possível abrir o pagamento. Nada foi cobrado. Tente de novo."],
  ])("Pagar com erro %i %s: avisa e continua na página", async (status, code, message) => {
    answer(charge);
    server.use(http.post("/api/v1/public/charges/:code/payments", () => error(status, code)));
    open("x");
    await userEvent.setup().click(await screen.findByRole("button", { name: "Pagar R$ 120,00" }));
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(currentLocation().pathname).toBe("/pagar/x");
    expect(screen.getAllByText(message)).toHaveLength(1);
  });

  it.each([
    [409, "CHARGE_NOT_PAYABLE", () => HttpResponse.json(paid), "Pagamento confirmado."],
    [404, "NOT_FOUND", () => error(404, "NOT_FOUND"), "Link Não Encontrado"],
  ])("Pagar com %i %s: relê a cobrança e mostra a situação", async (status, code, next, text) => {
    let asked = false;
    server.use(
      http.get("/api/v1/public/charges/:code", () => (asked ? next() : HttpResponse.json(charge))),
      http.post("/api/v1/public/charges/:code/payments", () => ((asked = true), error(status, code))),
    );
    open("x");
    await userEvent.setup().click(await screen.findByRole("button", { name: "Pagar R$ 120,00" }));
    expect(await screen.findByText(text)).toBeInTheDocument();
  });

  it("na volta do provedor confirma sozinha; uma consulta que falha no meio não apaga a tela", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let reads = 0;
    server.use(http.get("/api/v1/public/charges/:code", () => {
      reads++;
      if (reads === 1) return HttpResponse.json(charge);
      return reads === 2 ? new HttpResponse(null, { status: 500 }) : HttpResponse.json(paid);
    }));
    open("x?resultado=sucesso");
    expect(await screen.findByRole("heading", { name: "Confirmando o pagamento" })).toBeInTheDocument();
    expect(await axeViolations(document.body)).toEqual([]);
    await act(() => vi.advanceTimersByTimeAsync(5_000));
    expect(screen.getByRole("heading", { name: "Confirmando o pagamento" })).toBeInTheDocument();
    await act(() => vi.advanceTimersByTimeAsync(5_000));
    expect(await screen.findByText("Pagamento confirmado.")).toBeInTheDocument();
  });

  it("sem resposta em 60 s: Ainda Não Confirmado, com o aviso do boleto, e volta à cobrança", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    answer(charge);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const first = open("x?resultado=sucesso");
    await screen.findByRole("heading", { name: "Confirmando o pagamento" });
    await act(() => vi.advanceTimersByTimeAsync(60_000));
    expect(screen.getByRole("heading", { name: "Ainda Não Confirmado" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Voltar à Cobrança" }));
    expect(await screen.findByRole("button", { name: "Pagar R$ 120,00" })).toBeInTheDocument();
    expect(currentLocation().search).toBe("");
    first.unmount();

    answer({ ...charge, pendingBoleto: { dueOn: "2026-11-12" } });
    open("y?resultado=pendente");
    expect(await screen.findByRole("heading", { name: "Ainda Não Confirmado" })).toBeInTheDocument();
    expect(screen.getByText(/vencimento em 12\/11\/2026/)).toBeInTheDocument();
  });

  it("volta com falha: Não Concluído; o endereço nunca decide a situação", async () => {
    answer(charge);
    const first = open("x?resultado=falha");
    expect(await screen.findByRole("heading", { name: "Não Concluído" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Voltar à Cobrança" })).toBeInTheDocument();
    first.unmount();

    answer(gone);
    open("y?resultado=sucesso");
    expect(await screen.findByRole("heading", { name: "Este Link Não Vale Mais" })).toBeInTheDocument();
  });
});
