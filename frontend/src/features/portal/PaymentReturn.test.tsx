import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { currentLocation, LocationProbe } from "@/test/location";
import { ThemeProvider } from "@/theme/ThemeProvider";
import { PaymentReturn } from "./PaymentReturn";
import type { ReturnedAttempt } from "./usePaymentReturn";

const NOW = Date.parse("2026-12-08T12:00:00Z");
const attempt = (over: Partial<ReturnedAttempt> = {}): ReturnedAttempt => ({
  status: "CREATED",
  result: "WAITING",
  checkoutUrl: "/simulador/pagamento/abc",
  expiresAt: "2026-12-08T12:15:00Z",
  boleto: null,
  ...over,
});
let replies: ReturnedAttempt[];
beforeEach(() => {
  server.use(http.get("/api/v1/portal/payments/x", () => HttpResponse.json(replies.length > 1 ? replies.shift() : replies[0])));
});
afterEach(() => vi.useRealTimers());

const view = (resultado: string | null = "sucesso", onClose = vi.fn(), onPaid = vi.fn()) =>
  render(
    <ThemeProvider>
      <MemoryRouter initialEntries={["/portal/financeiro"]}>
        <PaymentReturn path="/portal/payments/x" resultado={resultado} onClose={onClose} onPaid={onPaid} paid={() => <p>Pago de verdade</p>} now={() => NOW} />
        <LocationProbe />
      </MemoryRouter>
    </ThemeProvider>,
  );

// Issue 1005 (R14, CA19): a volta da página do provedor.
describe("PaymentReturn", () => {
  it("confirma sozinha: Confirmando o pagamento e depois Pago, avisando a tela uma vez; o endereço de sucesso não confirma nada", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    replies = [attempt(), attempt({ status: "APPROVED", result: "PAID" })];
    const onPaid = vi.fn();
    view("sucesso", vi.fn(), onPaid);
    expect(await screen.findByText("Confirmando o pagamento", { selector: "p" })).toBeInTheDocument();
    expect(onPaid).not.toHaveBeenCalled();
    await act(() => vi.advanceTimersByTimeAsync(5_000));
    expect(await screen.findByText("Pago de verdade")).toBeInTheDocument();
    await waitFor(() => expect(onPaid).toHaveBeenCalledTimes(1));
  });

  it("sem resposta em 60 s: Ainda Não Confirmado", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    replies = [attempt()];
    view();
    await screen.findByText("Confirmando o pagamento", { selector: "p" });
    await act(() => vi.advanceTimersByTimeAsync(60_000));
    expect(screen.getByText("Ainda Não Confirmado")).toBeInTheDocument();
  });

  it("boleto pendente: Ainda Não Confirmado, com o vencimento e o link, mesmo voltando como pendente", async () => {
    replies = [attempt({ boleto: { dueOn: "2026-12-11", url: "https://boleto.test/1", outdated: false } })];
    view("pendente");
    expect(await screen.findByText("Ainda Não Confirmado")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Abrir boleto" })).toBeInTheDocument();
  });

  it.each(["falha", "abandono"])("volta com %s: Não Concluído, e Tentar de novo reabre o link que ainda vale", async (resultado) => {
    replies = [attempt()];
    const user = userEvent.setup();
    view(resultado);
    expect(await screen.findByText("Não Concluído")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(currentLocation().pathname).toBe("/simulador/pagamento/abc");
  });

  it.each(["UNDER_REVIEW", "REFUNDED"] as const)("#1187 CA13: %s é da tela, mesmo voltando com falha: recarrega uma vez, para de consultar e não oferece tentar de novo", async (result) => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let reads = 0;
    server.use(http.get("/api/v1/portal/payments/x", () => (reads++, HttpResponse.json(attempt({ result })))));
    const onPaid = vi.fn();
    view("falha", vi.fn(), onPaid);
    expect(await screen.findByText("Pago de verdade")).toBeInTheDocument();
    await act(() => vi.advanceTimersByTimeAsync(20_000));
    expect(reads).toBe(1);
    expect(onPaid).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: "Tentar de novo" })).toBeNull();
  });

  it("#1187 CA5: boleto que não vale mais: Ainda Não Confirmado, com o aviso e sem o link", async () => {
    replies = [attempt({ checkoutUrl: null, boleto: { dueOn: "2026-12-11", url: null, outdated: true } })];
    view("pendente");
    expect(await screen.findByText("Ainda Não Confirmado")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("não vale mais");
    expect(screen.queryByRole("link", { name: "Abrir boleto" })).toBeNull();
  });

  it("#1187 CA8: link em aberto de cobrança que mudou: Tentar de novo volta à lista, não à página do provedor", async () => {
    replies = [attempt({ checkoutUrl: null })];
    const onClose = vi.fn();
    const user = userEvent.setup();
    view("falha", onClose);
    await user.click(await screen.findByRole("button", { name: "Tentar de novo" }));
    expect(onClose).toHaveBeenCalled();
    expect(currentLocation().pathname).toBe("/portal/financeiro");
  });

  it("link cancelado pelo servidor: Não Concluído, e Tentar de novo volta à lista", async () => {
    replies = [attempt({ status: "CANCELED", result: "NOT_COMPLETED" })];
    const onClose = vi.fn();
    const user = userEvent.setup();
    view("sucesso", onClose);
    await user.click(await screen.findByRole("button", { name: "Tentar de novo" }));
    expect(onClose).toHaveBeenCalled();
  });

  it("403, 404 e erro com Tentar de Novo; axe nos dois temas", async () => {
    for (const [status, text] of [[403, "Você Não Tem Acesso"], [404, "Pagamento não encontrado"]] as const) {
      server.use(http.get("/api/v1/portal/payments/x", () => HttpResponse.json({ code: "X" }, { status })));
      const v = view();
      expect(await screen.findByText(text, { exact: false })).toBeInTheDocument();
      v.unmount();
    }
    server.use(http.get("/api/v1/portal/payments/x", () => HttpResponse.json({ code: "X" }, { status: 500 })));
    const v = view();
    expect(await screen.findByRole("button", { name: "Tentar de Novo" })).toBeInTheDocument();
    v.unmount();
    server.use(http.get("/api/v1/portal/payments/x", () => HttpResponse.json(attempt())));
    for (const dark of [false, true]) {
      setDevicePrefersDark(dark);
      const w = view("falha");
      await screen.findByText("Não Concluído");
      await waitFor(async () => expect(await axeViolations(document.body)).toEqual([]));
      w.unmount();
    }
  });
});
