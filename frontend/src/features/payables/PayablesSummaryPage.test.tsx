import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { App } from "@/App";
import { SessionProvider, type SessionView } from "@/features/auth/SessionProvider";
import { mockPermissions } from "@/mocks/permissions";
import { queryClient } from "@/lib/queryClient";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDeviceNarrow, setDevicePrefersDark } from "@/test/device";
import { ThemeProvider } from "@/theme/ThemeProvider";
import type { MonthTotals, PayableSummary } from "./types";

const session = (role: string): SessionView => ({
  account: { id: "a", email: "x@x.com", name: "Ana Souza" },
  links: [{ id: "l1", organizationId: "o", organizationName: "Alfa", role, unitIds: [] }],
  activeLinkId: "l1",
  twoFactor: { enabled: false, required: false },
});
const totals = (month: string, over: Partial<MonthTotals> = {}): MonthTotals => ({
  month, receivedCents: 480000, refundedCents: 0, receivedCount: 12, paidCents: 200000, paidCount: 4,
  paidByCategory: [{ category: "RENT", totalCents: 150000, count: 1 }, { category: "ENERGY", totalCents: 30000, count: 1 }, { category: "OTHER", totalCents: 20000, count: 2 }],
  resultCents: 280000, toPayCents: 60000, toPayCount: 3, toConfirmCount: 1, ...over,
});
const summary = (over: Partial<PayableSummary> = {}): PayableSummary => ({
  month: "2026-12", currentMonth: "2026-12", since: "2026-09", unitId: null, current: totals("2026-12"), previous: totals("2026-11", { receivedCents: 450000, paidCents: 100000, resultCents: 350000, toPayCents: 40000 }), ...over,
});
const quiet = (month: string): MonthTotals => totals(month, { receivedCents: 0, receivedCount: 0, paidCents: 0, paidCount: 0, paidByCategory: [], resultCents: 0, toPayCents: 0, toPayCount: 0, toConfirmCount: 0 });

let calls: URLSearchParams[];

function setup(opts: { role?: string; at?: string; summary?: (q: URLSearchParams) => Response | Promise<Response>; permissions?: Record<string, string> } = {}) {
  queryClient.clear();
  calls = [];
  const role = opts.role ?? "COORDINATOR";
  const units = [{ id: "u1", name: "Tijuca", shortName: "t" }, { id: "u2", name: "Centro", shortName: "c" }];
  server.use(
    http.get("/api/v1/auth/session", () => HttpResponse.json(session(role))),
    http.get("/api/v1/permissions", () => HttpResponse.json({ permissions: { ...mockPermissions(role), ...opts.permissions } })),
    http.get("/api/v1/units/reachable", () => HttpResponse.json({ allUnits: true, units })),
    http.get("/api/v1/payables", () => HttpResponse.json({ items: [], page: 1, size: 25, total: 0, counts: { payable: 0, overdue: 0, paidThisMonth: 0, all: 0 }, totalCents: 0 })),
    http.get("/api/v1/payables/summary", ({ request }) => {
      const q = new URL(request.url).searchParams;
      calls.push(q);
      return opts.summary ? opts.summary(q) : HttpResponse.json(summary({ month: q.get("month") ?? "2026-12", unitId: q.get("unitId") }));
    }),
  );
  return render(
    <ThemeProvider>
      <MemoryRouter initialEntries={[opts.at ?? "/contas-a-pagar/resumo"]}>
        <SessionProvider>
          <App />
        </SessionProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
}

describe("PayablesSummaryPage (RF-CPG-03)", () => {
  afterEach(() => setDeviceNarrow(false));

  it("RN-ACE-32: sem o faturamento o endereço direto não abre o resumo nem o pede ao servidor", async () => {
    setup({ role: "ADMINISTRATOR", permissions: { REVENUE: "NONE" } });
    expect(await screen.findByText("Esta área não está disponível para o seu perfil")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 1, name: "Resumo do Mês" })).toBeNull();
    expect(calls).toEqual([]);
  });

  it("CA16 e CA18: mostra o mês corrente com os quatro números, o mês anterior e o Pago por categoria; Todas as unidades consulta sem unitId", async () => {
    setup();
    expect(await screen.findByRole("heading", { level: 1, name: "Resumo do Mês" })).toBeInTheDocument();
    await screen.findByText("R$ 4.800,00");
    expect(calls[0].has("unitId")).toBe(false);
    expect(calls[0].has("month")).toBe(false);
    expect(screen.getByRole("combobox", { name: "Mês" })).toHaveValue("2026-12");
    expect(screen.getByText("R$ 2.800,00")).toBeInTheDocument();
    expect(screen.getByText("Mês anterior: R$ 4.500,00")).toBeInTheDocument();
    expect(screen.getByText("Mês anterior: R$ 1.000,00")).toBeInTheDocument();
    expect(screen.getByText("Mês anterior: R$ 400,00")).toBeInTheDocument();
    const list = within(screen.getByRole("region", { name: "Pago por Categoria" }));
    expect(list.getByText(/Aluguel/)).toBeInTheDocument();
    expect(list.getByText(/2 contas/)).toBeInTheDocument();
    expect(screen.getByText(/1 conta com valor a confirmar fica fora/)).toBeInTheDocument();
  });

  it("CA16: trocar o mês muda o endereço e o conteúdo; mês inválido no endereço vale o corrente", async () => {
    const user = userEvent.setup();
    setup({ at: "/contas-a-pagar/resumo?mes=dezembro" });
    await screen.findByText("R$ 4.800,00");
    expect(calls[0].has("month")).toBe(false);
    const select = screen.getByRole("combobox", { name: "Mês" });
    expect(within(select).getAllByRole("option").map((o) => o.textContent)).toEqual(["Dezembro de 2026", "Novembro de 2026", "Outubro de 2026", "Setembro de 2026"]);
    await user.selectOptions(select, "2026-11");
    await waitFor(() => expect(calls.at(-1)!.get("month")).toBe("2026-11"));
    await waitFor(() => expect(screen.getByRole("combobox", { name: "Mês" })).toHaveValue("2026-11"));
  });

  it("CA16: mês no endereço fora do que o servidor aceita (422) vale o corrente", async () => {
    setup({ at: "/contas-a-pagar/resumo?mes=2099-01", summary: (q) => (q.get("month") ? HttpResponse.json({ code: "UNPROCESSABLE", fields: [{ field: "month", message: "x" }] }, { status: 422 }) : HttpResponse.json(summary())) });
    await screen.findByText("R$ 4.800,00");
    expect(calls.map((q) => q.get("month"))).toEqual(["2099-01", null]);
  });

  it("CA17: sem mês anterior a comparação mostra traço; resultado negativo ganha sinal e o tom de alerta", async () => {
    setup({ summary: () => HttpResponse.json(summary({ previous: null, current: totals("2026-12", { receivedCents: 10000, paidCents: 50000, resultCents: -40000 }) })) });
    await screen.findByText("-R$ 400,00");
    expect(screen.getAllByText("Mês anterior: —")).toHaveLength(4);
    const note = screen.getByText("-R$ 400,00").parentElement!.querySelector("[data-tone]");
    expect(note).toHaveAttribute("data-tone", "danger");
  });

  it.each([
    [totals("2026-11", { receivedCents: 450000 }), "Devolvido: R$ 150,00 · Mês anterior: R$ 4.500,00"],
    [null, "Devolvido: R$ 150,00 · Mês anterior: —"],
  ])("1265: com devolução no mês, a nota do Recebido diz quanto saiu (anterior: %o)", async (previous, note) => {
    setup({ summary: () => HttpResponse.json(summary({ previous, current: totals("2026-12", { receivedCents: -5000, refundedCents: 15000 }) })) });
    const value = await screen.findByText("-R$ 50,00");
    expect(value.parentElement!.querySelector("[data-tone]")).toHaveTextContent(note);
    expect(screen.getAllByText(/Devolvido/)).toHaveLength(1);
  });

  it("CA18: com uma unidade escolhida no topo a consulta leva o unitId", async () => {
    const user = userEvent.setup();
    setup();
    await screen.findByText("R$ 4.800,00");
    await user.click((await screen.findAllByRole("button", { name: /^Unidade ativa/i }))[0]);
    await user.click(screen.getByRole("button", { name: "Tijuca" }));
    await waitFor(() => expect(calls.at(-1)!.get("unitId")).toBe("u1"));
  });

  it("CA19: mês sem movimento mostra o texto próprio, mantendo a escolha do mês", async () => {
    setup({ summary: () => HttpResponse.json(summary({ current: quiet("2026-12"), previous: quiet("2026-11") })) });
    expect(await screen.findByText("Nenhum Movimento no Mês")).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Mês" })).toBeInTheDocument();
  });

  it("CA19: erro com Tentar de novo, sem permissão e carregando", async () => {
    const user = userEvent.setup();
    let fail = true;
    setup({ summary: () => (fail ? HttpResponse.json({ code: "INTERNAL_ERROR" }, { status: 500 }) : HttpResponse.json(summary())) });
    expect(await screen.findByText("Não Foi Possível Carregar o Resumo")).toBeInTheDocument();
    fail = false;
    await user.click(screen.getByRole("button", { name: /Tentar de novo/i }));
    await screen.findByText("R$ 4.800,00");
  });

  it("CA19: 403 do servidor mostra o estado sem permissão", async () => {
    setup({ summary: () => HttpResponse.json({ code: "FORBIDDEN" }, { status: 403 }) });
    expect(await screen.findByText("Você Não Tem Acesso")).toBeInTheDocument();
  });

  it("CA14: o Professor vai ao Início e não vê o resumo", async () => {
    setup({ role: "TEACHER" });
    await waitFor(() => expect(screen.queryByRole("heading", { level: 1, name: "Resumo do Mês" })).not.toBeInTheDocument());
    expect(calls).toHaveLength(0);
  });

  it("CA15: o botão do cabeçalho da lista abre o resumo e a trilha volta à lista com os filtros", async () => {
    const user = userEvent.setup();
    setup({ at: "/contas-a-pagar?view=ALL&category=RENT" });
    await user.click(await screen.findByRole("link", { name: "Resumo do Mês" }));
    await screen.findByText("R$ 4.800,00");
    const trail = screen.getByRole("navigation", { name: /Você está em/i });
    expect(within(trail).getByRole("link", { name: "Contas a Pagar" })).toHaveAttribute("href", "/contas-a-pagar?view=ALL&category=RENT");
    expect(trail).toHaveTextContent(/Contas a Pagar.*Resumo do Mês/);
    await user.click(within(trail).getByRole("link", { name: "Contas a Pagar" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Contas a Pagar" })).toBeInTheDocument();
  });

  it.each([false, true])("CA19: axe limpo a 360 px (escuro: %s)", async (dark) => {
    setDeviceNarrow(true);
    setDevicePrefersDark(dark);
    const { container } = setup();
    await screen.findByText("R$ 4.800,00");
    expect(await axeViolations(container)).toEqual([]);
  });
});
