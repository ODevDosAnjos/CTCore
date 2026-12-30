import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { App } from "@/App";
import { SessionProvider, type SessionView } from "@/features/auth/SessionProvider";
import { mockPermissions, NO_KEYS } from "@/mocks/permissions";
import { queryClient } from "@/lib/queryClient";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDeviceNarrow, setDevicePrefersDark } from "@/test/device";
import { check, openFilters, pickQuick } from "@/test/filters";
import { pickReason } from "@/test/reason";
import { ThemeProvider } from "@/theme/ThemeProvider";
import type { Payable } from "./types";

const session = (role: string): SessionView => ({
  account: { id: "a", email: "x@x.com", name: "Ana Souza" },
  links: [{ id: "l1", organizationId: "o", organizationName: "Alfa", role, unitIds: [] }],
  activeLinkId: "l1",
  twoFactor: { enabled: false, required: false },
});
const payable = (over: Partial<Payable>): Payable => ({
  id: "p1",
  unitId: "u1",
  unitName: "Tijuca",
  description: "Aluguel do tatame",
  category: "RENT",
  categoryText: null,
  teacherId: null,
  teacherName: null,
  amountCents: 350000,
  referenceAmountCents: null,
  dueOn: "2026-12-20",
  status: "PAYABLE",
  kind: "FIXED",
  observation: null,
  recurrenceId: "r1",
  recurrenceActive: true,
  paidOn: null,
  method: null,
  receiptUrl: null,
  paidBy: null,
  paidAt: null,
  cancelReason: null,
  cancelReasonText: null,
  canceledBy: null,
  canceledAt: null,
  createdBy: "Ana Souza",
  createdAt: "2026-11-30T12:00:00Z",
  ...over,
});
const rows = [
  payable({}),
  payable({ id: "p2", description: "Conta de energia", category: "ENERGY", amountCents: null, referenceAmountCents: 42000, kind: "VARIABLE", createdBy: null }),
  payable({ id: "p3", description: "Conta de água", category: "WATER", amountCents: 18000, kind: "ONE_TIME", status: "OVERDUE", dueOn: "2026-12-01", recurrenceId: null, recurrenceActive: false }),
  payable({ id: "p4", description: "Tatames novos", category: "MATERIAL_EQUIPMENT", amountCents: 120000, kind: "ONE_TIME", status: "PAID", paidOn: "2026-12-02", method: "PIX", recurrenceId: null, recurrenceActive: false }),
  payable({ id: "p5", description: "Limpeza em duplicidade", category: "CLEANING_MAINTENANCE", amountCents: 25000, kind: "ONE_TIME", status: "CANCELED", recurrenceId: null, recurrenceActive: false }),
  payable({ id: "p6", description: "Pix do professor", category: "TEACHER_PAY", teacherId: "t1", teacherName: "Rui Lima", amountCents: 90000, kind: "ONE_TIME", recurrenceId: null, recurrenceActive: false }),
  payable({ id: "p7", description: "Outro gasto", category: "OTHER", categoryText: "Cartório", amountCents: 5000, kind: "ONE_TIME", recurrenceId: null, recurrenceActive: false }),
];
const counts = { payable: 5, overdue: 2, paidThisMonth: 3, all: 11 };

let calls: URLSearchParams[];

function setup(opts: { role?: string; items?: Payable[]; list?: () => Response | Promise<Response>; permissions?: Record<string, string>; units?: number } = {}) {
  queryClient.clear();
  calls = [];
  const role = opts.role ?? "COORDINATOR";
  window.history.replaceState(null, "", "/contas-a-pagar");
  const units = [{ id: "u1", name: "Tijuca", shortName: "t" }, { id: "u2", name: "Centro", shortName: "c" }].slice(0, opts.units ?? 2);
  server.use(
    http.get("/api/v1/auth/session", () => HttpResponse.json(session(role))),
    http.get("/api/v1/permissions", () => HttpResponse.json({ permissions: { ...mockPermissions(role), ...opts.permissions } })),
    http.get("/api/v1/units/reachable", () => HttpResponse.json({ allUnits: true, units })),
    http.get("/api/v1/payables", ({ request }) => {
      calls.push(new URL(request.url).searchParams);
      if (opts.list) return opts.list();
      const items = opts.items ?? rows;
      return HttpResponse.json({ items, page: 1, size: 25, total: items.length, counts, totalCents: 708000 });
    }),
  );
  return render(
    <ThemeProvider>
      <MemoryRouter initialEntries={["/contas-a-pagar"]}>
        <SessionProvider>
          <App />
        </SessionProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
}
const pickUnit = async (user: ReturnType<typeof userEvent.setup>, name: string) => {
  await user.click((await screen.findAllByRole("button", { name: /^Unidade ativa/i }))[0]);
  await user.click(screen.getByRole("button", { name }));
};

describe("PayablesPage (RF-CPG-02)", () => {
  afterEach(() => {
    setDeviceNarrow(false);
    vi.useRealTimers();
  });

  it("RN-ACE-32: o Administrador sem o faturamento não vê o botão Resumo do Mês; com ele, vê", async () => {
    const first = setup({ role: "ADMINISTRATOR", permissions: mockPermissions("ADMINISTRATOR", NO_KEYS) });
    await screen.findByText("Aluguel do tatame");
    expect(screen.queryByRole("link", { name: "Resumo do Mês" })).toBeNull();
    first.unmount();
    setup({ role: "ADMINISTRATOR" });
    expect(await screen.findByRole("link", { name: "Resumo do Mês" })).toBeInTheDocument();
  });

  it("CA2: a aba A pagar abre ativa, as quatro abas trazem a contagem do servidor e Vencidas leva status=OVERDUE", async () => {
    const user = userEvent.setup();
    setup();
    await screen.findByText("Aluguel do tatame");
    expect(calls.at(-1)!.get("status")).toBe("PAYABLE");
    const dialog = await openFilters(user);
    expect(within(dialog).getByRole("radio", { name: /^A pagar\s*5$/ })).toBeChecked();
    expect(within(dialog).getByRole("radio", { name: /^Vencidas\s*2$/ })).toBeInTheDocument();
    expect(within(dialog).getByRole("radio", { name: /^Pagas no mês\s*3$/ })).toBeInTheDocument();
    expect(within(dialog).getByRole("radio", { name: /^Todas\s*11$/ })).toBeInTheDocument();
    await user.click(within(dialog).getByRole("radio", { name: /^Vencidas/ }));
    await waitFor(() => expect(calls.at(-1)!.get("status")).toBe("OVERDUE"));
    await user.click(within(dialog).getByRole("radio", { name: /^Todas/ }));
    await waitFor(() => expect(calls.at(-1)!.has("status")).toBe(false));
  });

  it("CA3: Pagas no mês manda status=PAID com o primeiro e o último dia do mês pela data da unidade", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-31T23:30:00-03:00"));
    const user = userEvent.setup();
    setup();
    await screen.findByText("Aluguel do tatame");
    await pickQuick(user, /^Pagas no mês/);
    await waitFor(() => expect(calls.at(-1)!.get("status")).toBe("PAID"));
    expect(calls.at(-1)!.get("paidFrom")).toBe("2026-12-01");
    expect(calls.at(-1)!.get("paidTo")).toBe("2026-12-31");
  });

  it("CA4: colunas, valor à direita, A confirmar com o valor anterior, Sistema em Criado por e categoria com o texto de Outro e o professor", async () => {
    setup({ units: 1 });
    const table = within(await screen.findByRole("table"));
    expect(screen.getAllByRole("columnheader").map((h) => h.textContent?.trim()).filter(Boolean)).toEqual(["Descrição", "Categoria", "Vencimento", "Valor", "Tipo", "Situação", "Criado por", "Ações"]);
    expect(screen.getByRole("columnheader", { name: "Valor" }).className).toMatch(/text-right|text-end/);
    const energy = within(table.getByText("Conta de energia").closest("tr")!);
    expect(energy.getByText("A confirmar")).toBeInTheDocument();
    expect(energy.getByText("Anterior R$ 420,00")).toBeInTheDocument();
    expect(energy.getByText("Sistema")).toBeInTheDocument();
    expect(energy.getByText("Variável")).toBeInTheDocument();
    expect(within(table.getByText("Aluguel do tatame").closest("tr")!).getByText("R$ 3.500,00").closest("td")!.className).toMatch(/text-right|text-end/);
    expect(table.getByText("Cartório")).toBeInTheDocument();
    expect(table.getByText("Pagamento de Professor · Rui Lima")).toBeInTheDocument();
    expect(table.getByText("Vencida")).toBeInTheDocument();
    expect(table.getByText("Paga")).toBeInTheDocument();
    expect(table.getByText("Cancelada")).toBeInTheDocument();
  });

  it("CA5 e CA9: em Todas as unidades há a coluna Unidade, não há Nova conta e o menu só traz Ver Histórico; com uma unidade, é o contrário", async () => {
    const user = userEvent.setup();
    setup();
    await screen.findByText("Aluguel do tatame");
    expect(screen.getAllByRole("columnheader").map((h) => h.textContent?.trim())).toContain("Unidade");
    expect(screen.queryByRole("button", { name: /^Nova conta$/i })).toBeNull();
    for (const name of ["Aluguel do tatame", "Tatames novos", "Limpeza em duplicidade"]) {
      await user.click(screen.getByRole("button", { name: `Ações de ${name}` }));
      expect(screen.getAllByRole("menuitem").map((i) => i.textContent)).toEqual(["Ver Histórico"]);
      await user.keyboard("{Escape}");
    }
    await pickUnit(user, "Tijuca");
    await waitFor(() => expect(screen.getAllByRole("columnheader").map((h) => h.textContent?.trim())).not.toContain("Unidade"));
    expect(calls.at(-1)!.get("unitId")).toBe("u1");
    expect(screen.getByRole("button", { name: /^Nova conta$/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Ações de Aluguel do tatame$/ })).toBeInTheDocument();
  });

  it("CA6: duas categorias e um atalho de período vão ao servidor como category=A,B, dueFrom e dueTo; etiquetas saem uma a uma; a página volta para a 1", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-15T15:00:00Z"));
    const user = userEvent.setup();
    setup({ units: 1 });
    await screen.findByText("Aluguel do tatame");
    const dialog = await openFilters(user);
    await check(user, dialog, "Categoria", "Aluguel");
    await check(user, dialog, "Categoria", "Água");
    await user.click(within(dialog).getByRole("button", { name: /^7 dias$/i }));
    await waitFor(() => expect(calls.at(-1)!.get("dueTo")).toBe("2026-12-15"));
    const last = calls.at(-1)!;
    expect(last.get("category")).toBe("RENT,WATER");
    expect(last.get("dueFrom")).toBe("2026-12-09");
    expect(last.get("page")).toBe("1");
    expect(last.has("from")).toBe(false);
    const chips = await screen.findByRole("list", { name: /Filtros ligados/i });
    expect(within(chips).getByText("Categoria: Aluguel")).toBeInTheDocument();
    await user.click(within(within(chips).getByText("Categoria: Aluguel").closest("li")!).getByRole("button"));
    await waitFor(() => expect(calls.at(-1)!.get("category")).toBe("WATER"));
    expect(calls.at(-1)!.get("dueFrom")).toBe("2026-12-09");
  });

  it("CA7: o total do filtro e a quantidade vêm do servidor, acima da tabela", async () => {
    setup();
    await screen.findByText("Aluguel do tatame");
    const totals = within(screen.getByLabelText("Totais da lista"));
    expect(totals.getByText("Total do filtro").nextElementSibling).toHaveTextContent("R$ 7.080,00");
    expect(totals.getByText("Contas").nextElementSibling).toHaveTextContent("7");
    expect(screen.queryByRole("row", { name: /Total/ })).toBeNull();
  });

  it("CA10: o menu traz só as ações da situação, Cancelar por último, com o nome acessível Ações de <descrição>", async () => {
    const user = userEvent.setup();
    setup({ units: 1 });
    await screen.findByText("Aluguel do tatame");
    const names = async (label: string) => {
      await user.click(screen.getByRole("button", { name: `Ações de ${label}` }));
      const found = screen.getAllByRole("menuitem").map((i) => i.textContent);
      await user.keyboard("{Escape}");
      return found;
    };
    expect(await names("Aluguel do tatame")).toEqual(["Pagar", "Editar", "Ver Histórico", "Parar Recorrência", "Cancelar"]);
    expect(await names("Conta de energia")).toEqual(["Confirmar Valor", "Editar", "Ver Histórico", "Parar Recorrência", "Cancelar"]);
    expect(await names("Conta de água")).toEqual(["Pagar", "Editar", "Ver Histórico", "Cancelar"]);
    expect(await names("Tatames novos")).toEqual(["Desfazer Pagamento", "Ver Histórico"]);
    expect(await names("Limpeza em duplicidade")).toEqual(["Ver Histórico"]);
  });

  it("CA10: conta paga com recorrência ativa: desfazer, histórico e parar a recorrência, nessa ordem", async () => {
    const user = userEvent.setup();
    setup({ units: 1, items: [payable({ id: "p9", description: "Internet", status: "PAID", paidOn: "2026-12-02" })] });
    await screen.findByText("Internet");
    await user.click(screen.getByRole("button", { name: "Ações de Internet" }));
    expect(screen.getAllByRole("menuitem").map((i) => i.textContent)).toEqual(["Desfazer Pagamento", "Ver Histórico", "Parar Recorrência"]);
  });

  it("RN-CPG-07: Desfazer Pagamento abre a janela e recarrega a lista; Ver Histórico abre a gaveta da conta sobre a lista, com os filtros", async () => {
    const user = userEvent.setup();
    const posted: unknown[] = [];
    const paid = payable({ id: "p4", description: "Tatames novos", status: "PAID", paidOn: "2026-12-02", method: "PIX", paidAt: "2026-12-02T15:00:00Z" });
    server.use(
      http.post("/api/v1/payables/p4/undo-payment", async ({ request }) => (posted.push(await request.json()), HttpResponse.json(paid))),
      http.get("/api/v1/payables/p4", () => HttpResponse.json({ ...paid, undonePayments: [] })),
    );
    setup({ units: 1, items: [paid] });
    await screen.findByText("Tatames novos");
    const before = calls.length;
    await user.click(screen.getByRole("button", { name: "Ações de Tatames novos" }));
    await user.click(screen.getByRole("menuitem", { name: "Desfazer Pagamento" }));
    const dialog = await screen.findByRole("dialog", { name: "Desfazer Pagamento" });
    await pickReason(user, within(dialog), "PAID_WRONG_ACCOUNT");
    await user.click(within(dialog).getByRole("button", { name: "Desfazer pagamento" }));
    await waitFor(() => expect(posted).toEqual([{ paidAt: "2026-12-02T15:00:00Z", reason: "PAID_WRONG_ACCOUNT" }]));
    await waitFor(() => expect(calls.length).toBeGreaterThan(before));

    await user.click(await screen.findByRole("button", { name: "Ações de Tatames novos" }));
    await user.click(screen.getByRole("menuitem", { name: "Ver Histórico" }));
    expect(await screen.findByRole("dialog", { name: "Tatames novos" })).toBeInTheDocument();
  });

  it("CA13: Parar recorrência confirma, chama a rota e recarrega a lista", async () => {
    const user = userEvent.setup();
    const stopped: string[] = [];
    server.use(
      http.post("/api/v1/payables/p1/stop-recurrence", () => {
        stopped.push("p1");
        return HttpResponse.json(payable({ recurrenceActive: false }));
      }),
    );
    setup({ units: 1 });
    await screen.findByText("Aluguel do tatame");
    const before = calls.length;
    await user.click(screen.getByRole("button", { name: "Ações de Aluguel do tatame" }));
    await user.click(screen.getByRole("menuitem", { name: "Parar Recorrência" }));
    const dialog = await screen.findByRole("dialog", { name: "Parar Recorrência" });
    expect(within(dialog).getByText(/As contas já criadas ficam como estão/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Sim, Parar" }));
    await waitFor(() => expect(stopped).toEqual(["p1"]));
    await waitFor(() => expect(calls.length).toBeGreaterThan(before));
  });

  it("CA14: vazio com texto por aba, erro com Tentar de novo e sem permissão", async () => {
    const user = userEvent.setup();
    let fail = true;
    const view = setup({ list: () => (fail ? HttpResponse.json({ code: "INTERNAL_ERROR" }, { status: 500 }) : HttpResponse.json({ items: [], page: 1, size: 25, total: 0, counts, totalCents: 0 })) });
    const retry = await screen.findByRole("button", { name: /^Tentar de Novo$/i });
    fail = false;
    await user.click(retry);
    expect(await screen.findByText("Nenhuma Conta a Pagar")).toBeInTheDocument();
    await pickQuick(user, /^Vencidas/);
    expect(await screen.findByText("Nenhuma Conta Vencida")).toBeInTheDocument();
    view.unmount();
    setup({ list: () => HttpResponse.json({ code: "FORBIDDEN" }, { status: 403 }) });
    expect(await screen.findByText("Você Não Tem Acesso")).toBeInTheDocument();
  });

  it("CA1: Professor não chega à tela", async () => {
    setup({ role: "TEACHER" });
    await waitFor(() => expect(screen.queryByText("Carregando…")).toBeNull());
    expect(screen.queryByRole("heading", { name: /^Contas a Pagar$/i })).toBeNull();
  });

  it("CA14: a 390 px sai em cartões, sem tabela, com a ação Nova conta", async () => {
    setDeviceNarrow(true);
    window.innerWidth = 390;
    setup({ units: 1 });
    const card = (await screen.findByText("Conta de energia")).closest("li")!;
    expect(screen.queryByRole("table")).toBeNull();
    expect(within(card).getByText(/A confirmar/)).toBeInTheDocument();
    expect(within(card).getByText("Criado por Sistema")).toBeInTheDocument();
    expect(within(card).getByRole("button", { name: "Ações de Conta de energia" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Nova conta$/i })).toBeInTheDocument();
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("CA14: a 360 px não tem violações no axe no tema %s", async (_n, dark) => {
    setDevicePrefersDark(dark);
    window.innerWidth = 360;
    const { container } = setup({ units: 1 });
    await screen.findByText("Aluguel do tatame");
    expect(await axeViolations(container)).toEqual([]);
  });
});
