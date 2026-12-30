import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { App } from "@/App";
import { SessionProvider, type SessionView } from "@/features/auth/SessionProvider";
import { mockPermissions } from "@/mocks/permissions";
import { queryClient } from "@/lib/queryClient";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDeviceNarrow } from "@/test/device";
import { ThemeProvider } from "@/theme/ThemeProvider";
import type { DailyReceipts } from "./types";

const session: SessionView = {
  account: { id: "a", email: "x@x.com", name: "X" },
  links: [{ id: "l1", organizationId: "o", organizationName: "Alfa", role: "COORDINATOR", unitIds: [] }],
  activeLinkId: "l1",
  twoFactor: { enabled: false, required: false },
};
const ana = { id: "p1", name: "Ana Admin" };
// Hoje da unidade 20/10/2026, criada em 15/10/2026 (issue 652): os limites vêm do servidor, sem ler o relógio do navegador.
const TODAY = "2026-10-20";
const SINCE = "2026-10-15";
const data = (over: Partial<DailyReceipts> = {}): DailyReceipts => ({
  from: TODAY,
  to: TODAY,
  today: TODAY,
  since: SINCE,
  totalCents: 41000,
  refundedCents: 0,
  netCents: 41000,
  count: 6,
  byMethod: [
    { method: "PIX_MP", count: 1, totalCents: 10000, refundedCents: 0 },
    { method: "CREDIT_CARD", count: 1, totalCents: 8000, refundedCents: 0 },
    { method: "DEBIT_CARD", count: 1, totalCents: 3000, refundedCents: 0 },
    { method: "BOLETO", count: 1, totalCents: 1800, refundedCents: 0 },
    { method: "CASH", count: 2, totalCents: 18200, refundedCents: 0 },
  ],
  byRegistrar: [
    { registeredBy: ana, count: 2, totalCents: 18200, byMethod: [{ method: "CASH", count: 2, totalCents: 18200 }] },
    {
      registeredBy: null,
      count: 4,
      totalCents: 22800,
      byMethod: [
        { method: "PIX_MP", count: 1, totalCents: 10000 },
        { method: "CREDIT_CARD", count: 1, totalCents: 8000 },
        { method: "DEBIT_CARD", count: 1, totalCents: 3000 },
        { method: "BOLETO", count: 1, totalCents: 1800 },
      ],
    },
  ],
  ...over,
});

// Devolvidos R$ 50,00 de um pagamento em dinheiro e R$ 100,00 de uma transferência de outro dia (issue 1265).
const refunded = () =>
  data({
    refundedCents: 15000,
    netCents: 26000,
    byMethod: [...data().byMethod.map((m) => (m.method === "CASH" ? { ...m, refundedCents: 5000 } : m)), { method: "TRANSFER", count: 0, totalCents: 0, refundedCents: 10000 }],
  });

let calls: URLSearchParams[];

function setup(opts: { receipts?: () => Response | Promise<Response>; units?: () => Response | Promise<Response> | undefined; allUnits?: boolean; query?: string; permissions?: Record<string, string> } = {}) {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-10-20T15:00:00Z"));
  queryClient.clear(); // cada abertura nova começa sem dado guardado
  calls = [];
  window.history.replaceState(null, "", "/cobrancas/recebimentos");
  server.use(
    http.get("/api/v1/auth/session", () => HttpResponse.json(session)),
    http.get("/api/v1/permissions", () => HttpResponse.json({ permissions: { ...mockPermissions("COORDINATOR"), COLLECTIONS: "FULL", ...opts.permissions } })),
    http.get("/api/v1/units/reachable", () =>
      opts.units?.() ?? HttpResponse.json({ allUnits: opts.allUnits ?? false, units: [{ id: "u1", name: "Centro", shortName: "c" }, ...(opts.allUnits ? [{ id: "u2", name: "Norte", shortName: "n" }] : [])] }),
    ),
    http.get("/api/v1/billing/daily-receipts", ({ request }) => {
      calls.push(new URL(request.url).searchParams);
      return opts.receipts ? opts.receipts() : HttpResponse.json(data());
    }),
    http.get("/api/v1/charges", () => HttpResponse.json({ items: [], page: 1, size: 20, total: 0 })),
  );
  return render(
    <ThemeProvider>
      <MemoryRouter initialEntries={[`/cobrancas/recebimentos${opts.query ?? ""}`]}>
        <SessionProvider>
          <App />
        </SessionProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
}

const ready = () => screen.findByRole("heading", { name: "Recebimentos", level: 1 });

describe("DailyReceiptsPage (RF-COB-08, #479)", () => {
  afterEach(() => {
    vi.useRealTimers();
    setDeviceNarrow(false);
  });

  it("#912 CA9: o padrão é Hoje, com a data por extenso; o primeiro pedido vai sem datas; sem setas de dia, sem Exportar CSV nem Voltar", async () => {
    setup();
    await ready();
    await screen.findAllByText("Total");
    expect(await screen.findByText("Terça, 20 de outubro de 2026")).toBeInTheDocument();
    expect(calls[0].has("from")).toBe(false);
    expect(screen.getByRole("button", { name: "Hoje" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByRole("button", { name: "Dia Anterior" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Exportar CSV/ })).toBeNull();
    expect(screen.queryByRole("link", { name: "Voltar às cobranças" })).toBeNull();
    await screen.findAllByText("Total");
  });

  it("RN-ACE-32: sem o faturamento só o dia de hoje: sem filtro de período, e as datas do endereço não valem", async () => {
    setup({ query: "?from=2026-10-16&to=2026-10-17", permissions: { REVENUE: "NONE" } });
    await ready();
    await screen.findAllByText("Total");
    expect(screen.queryByRole("button", { name: "Ontem" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Escolher Datas" })).toBeNull();
    expect(calls.every((c) => !c.has("from") && !c.has("to"))).toBe(true);
    expect(screen.getByText("Terça, 20 de outubro de 2026")).toBeInTheDocument();
  });

  it("#912 CA9: datas escolhidas mandam from e to ao servidor e o subtítulo mostra o período; Ontem vale um dia", async () => {
    const user = userEvent.setup();
    setup();
    await ready();
    await screen.findAllByText("Total");
    await user.click(screen.getByRole("button", { name: "Escolher Datas" }));
    fireEvent.change(screen.getByLabelText("Início"), { target: { value: "2026-10-16" } });
    fireEvent.change(screen.getByLabelText("Fim"), { target: { value: TODAY } });
    await waitFor(() => expect(calls.at(-1)!.get("from")).toBe("2026-10-16"));
    expect(calls.at(-1)!.get("to")).toBe(TODAY);
    expect(await screen.findByText("De 16/10/2026 a 20/10/2026")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Ontem" }));
    await waitFor(() => expect(calls.at(-1)!.get("from")).toBe("2026-10-19"));
    expect(calls.at(-1)!.get("to")).toBe("2026-10-19");
  });

  it.each([["2026-10-14", "2026-10-21"], ["2026-10-01", "2026-10-20"]])("#912 CA9: período %s a %s fora do que o servidor aceita mostra o aviso e não faz o pedido", async (from, to) => {
    const user = userEvent.setup();
    setup();
    await ready();
    await screen.findAllByText("Total");
    await user.click(screen.getByRole("button", { name: "Escolher Datas" }));
    const before = calls.length;
    fireEvent.change(screen.getByLabelText("Início"), { target: { value: from } });
    fireEvent.change(screen.getByLabelText("Fim"), { target: { value: to } });
    expect(await screen.findByText("Escolha um período entre 15/10/2026 e hoje, de até 366 dias.")).toBeInTheDocument();
    expect(calls.slice(before).some((c) => c.get("from") === from && c.get("to") === to)).toBe(false);
  });

  it.each(["?from=abc", "?from=2026-02-30&to=x"])("#912 RNF-27: data inválida no endereço (%s) vale o padrão Hoje", async (query) => {
    setup({ query });
    await ready();
    await screen.findAllByText("Total");
    expect(await screen.findByText("Terça, 20 de outubro de 2026")).toBeInTheDocument();
    expect(calls[0].has("from")).toBe(false);
    expect(calls[0].has("to")).toBe(false);
  });

  it("#912 CA8: um cartão por meio e o total com a barra; clicar em Pix deixa os blocos só com Pix e marca o cartão; de novo, volta tudo", async () => {
    const user = userEvent.setup();
    setup();
    await ready();
    const pix = await screen.findByRole("button", { name: /Pix pelo Portal/ });
    expect(screen.getByText("Recebido no período")).toBeInTheDocument();
    expect(screen.getByText("6 pagamentos")).toBeInTheDocument();
    await user.click(pix);
    expect(pix).toHaveAttribute("aria-pressed", "true");
    const [byMethod, byRegistrar] = screen.getAllByRole("table");
    expect(within(byMethod).getAllByRole("row")).toHaveLength(3);
    expect(within(byRegistrar).queryByText("Ana Admin")).toBeNull();
    expect(within(byRegistrar).getByText("Sistema").closest("tr")).toHaveTextContent(/1.*100,00/);
    await user.click(pix);
    expect(pix).toHaveAttribute("aria-pressed", "false");
    expect(within(screen.getAllByRole("table")[0]).getAllByRole("row")).toHaveLength(6);
  });

  it("CA4, CA5, CA6: por meio com cartão somado, sem taxa, e Total; por quem criou com o sistema; sem lista nem cartões de total", async () => {
    setup();
    await ready();
    await screen.findAllByText("Total");
    const [byMethod, byRegistrar] = screen.getAllByRole("table");
    expect(screen.getAllByRole("table")).toHaveLength(2);
    expect(within(byMethod).getAllByRole("row").slice(1, -1).map((r) => within(r).getAllByRole("cell")[0].textContent)).toEqual(["Pix pelo Portal", "Cartão pelo Portal", "Boleto", "Dinheiro"]);
    expect(within(byMethod).getByText("Cartão pelo Portal").closest("tr")).toHaveTextContent(/2.*110,00$/);
    expect(screen.queryByText("Taxa Repassada")).toBeNull();
    expect(within(byMethod).getByText("Dinheiro").closest("tr")).toHaveTextContent(/2.*182,00$/);
    expect(within(byMethod).getByText("Total").closest("tr")).toHaveTextContent(/6.*410,00$/);
    expect(within(byRegistrar).getByText("Sistema").closest("tr")).toHaveTextContent(/4.*228,00/);
    expect(within(byRegistrar).getByText("Ana Admin").closest("tr")).toHaveTextContent(/2.*182,00/);
    expect(screen.queryByText("Pagamentos do dia")).toBeNull();
    expect(screen.queryByText("Total recebido")).toBeNull();
    // Sem devolução no período a tela não fala nela nem ganha total em "Por Quem Criou".
    expect(screen.queryByText(/Devolvido/)).toBeNull();
    expect(within(byRegistrar).queryByText("Total")).toBeNull();
  });

  it("1265: o número grande é o líquido; \"Devolvido\" tem linha própria nas duas tabelas e o meio só com devolução ganha cartão", async () => {
    setup({ receipts: () => HttpResponse.json(refunded()) });
    await ready();
    await screen.findAllByText("Total");
    expect(screen.getByText("Recebido no período").parentElement).toHaveTextContent(/R\$\s260,00.*6 pagamentos.*Devolvido.*-R\$\s150,00/);
    expect(screen.getByRole("button", { name: /Dinheiro/ })).toHaveTextContent(/R\$\s182,00.*Devolvido: R\$\s50,00/);
    expect(screen.getByRole("button", { name: /Transferência/ })).toHaveTextContent(/Devolvido: R\$\s100,00/);
    const [byMethod, byRegistrar] = screen.getAllByRole("table");
    // Cabeçalho, quatro meios que receberam, Devolvido e Total.
    expect(within(byMethod).getAllByRole("row")).toHaveLength(7);
    expect(within(byMethod).queryByText("Transferência")).toBeNull();
    expect(within(byMethod).getByText("Devolvido").closest("tr")).toHaveTextContent(/-R\$\s150,00$/);
    expect(within(byMethod).getByText("Total").closest("tr")).toHaveTextContent(/6.*R\$\s260,00$/);
    expect(within(byRegistrar).getByText("Ana Admin").closest("tr")).toHaveTextContent(/2.*182,00$/);
    expect(within(byRegistrar).getByText("Devolvido").closest("tr")).toHaveTextContent(/-R\$\s150,00$/);
    expect(within(byRegistrar).getByText("Total").closest("tr")).toHaveTextContent(/6.*R\$\s260,00$/);
  });

  it("1265: filtrar pelo meio só com devolução mostra só a saída", async () => {
    const user = userEvent.setup();
    setup({ receipts: () => HttpResponse.json(refunded()) });
    await ready();
    await user.click(await screen.findByRole("button", { name: /Transferência/ }));
    const [byMethod, byRegistrar] = screen.getAllByRole("table");
    expect(within(byMethod).getAllByRole("row")).toHaveLength(3);
    expect(within(byMethod).getByText("Total").closest("tr")).toHaveTextContent(/0.*-R\$\s100,00$/);
    expect(within(byRegistrar).queryByText("Ana Admin")).toBeNull();
  });

  it("1265: período só com devolução não é vazio e mostra o recebido negativo", async () => {
    setup({ receipts: () => HttpResponse.json(data({ count: 0, totalCents: 0, refundedCents: 5000, netCents: -5000, byMethod: [{ method: "CASH", count: 0, totalCents: 0, refundedCents: 5000 }], byRegistrar: [] })) });
    await ready();
    await screen.findAllByText("Total");
    expect(screen.getByText("Recebido no período").parentElement).toHaveTextContent(/-R\$\s50,00/);
    expect(screen.queryByText("Nenhum Recebimento Neste Dia")).toBeNull();
  });

  it("1265: com devolução, a 360 px a linha vira cartão e o axe não acusa violação", async () => {
    setDeviceNarrow(true);
    window.innerWidth = 360;
    const { container } = setup({ receipts: () => HttpResponse.json(refunded()) });
    await ready();
    await screen.findAllByText("Total");
    expect(screen.queryAllByRole("table")).toHaveLength(0);
    expect(screen.getAllByText("Devolvido", { selector: "p" })).toHaveLength(2);
    expect(await axeViolations(container)).toEqual([]);
  });

  it("CA7: com todas as unidades pede a unidade; dia vazio, erro com nova tentativa e 403", async () => {
    const user = userEvent.setup();
    setup({ allUnits: true });
    await ready();
    await waitFor(() => expect(screen.getByText("Escolha uma Unidade", { selector: "p, h2, h3" })).toBeInTheDocument());
    expect(calls).toHaveLength(0);
    await user.selectOptions(await screen.findByRole("combobox", { name: "Unidade" }), "u2");
    await screen.findAllByText("Total");
    expect(calls.at(-1)!.get("unitId")).toBe("u2");
  });

  it("CA7: carregando, erro com tentar de novo e dia sem pagamento", async () => {
    const user = userEvent.setup();
    let mode: "error" | "empty" = "error";
    setup({ receipts: () => (mode === "error" ? HttpResponse.json({}, { status: 500 }) : HttpResponse.json(data({ count: 0, totalCents: 0, byMethod: [], byRegistrar: [] }))) });
    await ready();
    expect(screen.getAllByRole("status").length).toBeGreaterThan(0);
    const retry = await screen.findByRole("button", { name: "Tentar de Novo" });
    mode = "empty";
    await user.click(retry);
    expect(await screen.findByText("Nenhum Recebimento Neste Dia")).toBeInTheDocument();
  });

  it("CA7: 403 da rota vira sem permissão", async () => {
    setup({ receipts: () => HttpResponse.json({}, { status: 403 }) });
    await ready();
    expect(await screen.findByText("Você Não Tem Acesso")).toBeInTheDocument();
  });

  // O seletor de unidade da barra também tem "Tentar de Novo": as buscas ficam na área central.
  const noUnitContent = () => {
    const main = within(screen.getByRole("main"));
    expect(main.queryByText("Escolha uma Unidade")).toBeNull();
    expect(main.queryByRole("combobox", { name: "Unidade" })).toBeNull();
    expect(main.queryByRole("button", { name: "Hoje" })).toBeNull();
    expect(calls).toHaveLength(0);
  };

  it("#1096 CA1: com as unidades ainda carregando, a área central mostra carregando", async () => {
    setup({ units: () => new Promise<Response>(() => {}) });
    await ready();
    expect(within(screen.getByRole("main")).getByRole("status")).toBeInTheDocument();
    noUnitContent();
  });

  it("#1096 CA2: falha nas unidades mostra o erro, e tentar de novo traz os recebimentos", async () => {
    const user = userEvent.setup();
    let fail = true;
    setup({ units: () => (fail ? HttpResponse.json({}, { status: 500 }) : undefined) });
    await ready();
    const retry = await within(screen.getByRole("main")).findByRole("button", { name: "Tentar de Novo" });
    noUnitContent();
    fail = false;
    await user.click(retry);
    expect((await screen.findAllByText("Total")).length).toBeGreaterThan(0);
    expect(calls.length).toBeGreaterThan(0);
  });

  it("#1096 CA3: 403 nas unidades vira sem permissão", async () => {
    setup({ units: () => HttpResponse.json({}, { status: 403 }) });
    await ready();
    const main = within(screen.getByRole("main"));
    expect(await main.findByText("Você Não Tem Acesso")).toBeInTheDocument();
    expect(main.queryByRole("button", { name: "Tentar de Novo" })).toBeNull();
    noUnitContent();
  });

  it.each([["claro", false], ["escuro", true]] as const)("CA13: a 360 px vira cartões, sem tabela, e o axe não acusa violação no tema %s", async (_n, dark) => {
    setDeviceNarrow(true, dark);
    window.innerWidth = 360;
    const { container } = setup();
    await ready();
    await screen.findAllByText("Total");
    expect(screen.queryAllByRole("table")).toHaveLength(0);
    expect(await screen.findByText("Sistema")).toBeInTheDocument();
    expect(await axeViolations(container)).toEqual([]);
  });
});
