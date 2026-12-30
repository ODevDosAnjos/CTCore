import { pickReason } from "@/test/reason";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { App } from "@/App";
import { SessionProvider, type SessionView } from "@/features/auth/SessionProvider";
import { mockPermissions, NO_KEYS } from "@/mocks/permissions";
import { server } from "@/mocks/server";
import { expectTeacherAtHome, portalShellOk } from "@/test/portalShell";
import { axeViolations } from "@/test/axe";
import { setDeviceNarrow, setDevicePrefersDark } from "@/test/device";
import { gate } from "@/test/gate";
import { ThemeProvider } from "@/theme/ThemeProvider";
import { enrollmentOf, modalityRow } from "@/features/students/enrollmentFixtures";
import { openFilters, pickQuick } from "@/test/filters";
import { SITUATIONS, type ChargeRow } from "./types";

const session = (role: string): SessionView => ({
  account: { id: "a", email: "x@x.com", name: "X" },
  links: [{ id: "l1", organizationId: "o", organizationName: "Alfa", role, unitIds: [] }],
  activeLinkId: "l1",
  twoFactor: { enabled: false, required: false },
});
const charge = (over: Partial<ChargeRow> = {}): ChargeRow => ({
  id: "c1",
  student: { id: "s1", name: "Ana Souza", photoUrl: null },
  unit: { id: "u1", name: "Centro" },
  type: "MONTHLY",
  modality: { id: "m1", name: "Jiu-Jitsu" },
  referenceMonth: "2026-03-01",
  description: null,
  amountCents: 12000,
  dueOn: "2026-03-05",
  status: "OVERDUE",
  payment: null,
  daysLate: 25,
  createdBy: { id: "a1", name: "Bia Admin" },
  ...over,
});
const paid = charge({
  id: "c2",
  student: { id: "s2", name: "João Pereira", photoUrl: "https://files.example/foto.png" },
  status: "PAID",
  daysLate: null,
  createdBy: null,
  payment: { method: "PIX_MP", paidAt: "2026-03-04T15:00:00Z", amountCents: 18090 },
});
const fee = charge({ id: "c3", student: { id: "s3", name: "Maria Lima", photoUrl: null }, type: "ENROLLMENT_FEE", modality: null, referenceMonth: null, description: "Taxa de Matrícula", status: "PENDING", daysLate: null });
const counts = { overdue: 4, dueToday: 2, inReview: 1, paidMonth: 7, all: 128 };
const totals = (count: number, amountCents: number) => ({ count, amountCents, paidCents: 18090, openCents: amountCents - 18090, overdueCents: 12000 });

let calls: URLSearchParams[];

function setup(role = "COORDINATOR", list?: (p: URLSearchParams) => Response | Promise<Response>, path = "/cobrancas", permissions: Record<string, string> = mockPermissions(role)) {
  calls = [];
  window.history.replaceState(null, "", path);
  server.use(
    http.get("/api/v1/auth/session", () => HttpResponse.json(session(role))),
    portalShellOk, // o Professor usa a moldura do portal (issue 789)
    http.get("/api/v1/permissions", () => HttpResponse.json({ permissions })),
    http.get("/api/v1/units/reachable", () => HttpResponse.json({ allUnits: true, units: [{ id: "u1", name: "Centro", shortName: "c" }, { id: "u2", name: "Norte", shortName: "n" }] })),
    http.get("/api/v1/age-ranges", () => HttpResponse.json({ canManage: false, items: [] })),
    http.get("/api/v1/modalities", () => HttpResponse.json([{ id: "m1", name: "Jiu-Jitsu", active: true }])),
    http.get("/api/v1/classes", () => HttpResponse.json({ items: [{ id: "k1", name: "Turma Noite" }], page: 1, size: 100, total: 1 })),
    http.get("/api/v1/charges", ({ request }) => {
      const p = new URL(request.url).searchParams;
      calls.push(p);
      if (list) return list(p);
      return HttpResponse.json({ items: [charge(), paid, fee], page: 1, size: 25, total: 3, counts, totals: totals(3, 36000) });
    }),
  );
  return render(
    <ThemeProvider>
      <MemoryRouter initialEntries={[path]}>
        <SessionProvider>
          <App />
        </SessionProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
}

const ready = () => screen.findByRole("heading", { name: /^Cobranças$/i, level: 1 });
const tableRow = (name: string) => screen.getAllByText(name).map((e) => e.closest("tr")).find(Boolean)!;

describe("ChargesPage (RF-COB-01)", () => {
  it("#912 CA1: no alto só o título e a ação Nova; sem Recebimentos, Prévia da Geração nem Ver Atrasados", async () => {
    setup("ADMINISTRATOR");
    await ready();
    await screen.findAllByText("Ana Souza");
    expect(screen.getAllByRole("button", { name: /^Nova cobrança$/i })).toHaveLength(1);
    const header = screen.getByRole("heading", { name: /^Cobranças$/i, level: 1 }).closest("header")!;
    for (const name of ["Recebimentos", "Prévia da Geração", "Ver Atrasados"]) expect(within(header).queryByRole("link", { name })).toBeNull();
  });

  it("CA6: colunas com aluno (foto ou avatar), Tipo, Modalidade e Mês separados, valor, vencimento, situação com dias, meio sem valor e sem coluna Unidade; pede vencimento decrescente", async () => {
    setup();
    await ready();
    await screen.findAllByText("Ana Souza");
    const row = tableRow("Ana Souza");
    expect(within(row).getByText("AS")).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: /^Tipo$/ })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: /^Modalidade$/ })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: /^Mês$/ })).toBeInTheDocument();
    expect(within(row).getByText("Jiu-Jitsu")).toBeInTheDocument();
    expect(within(row).getByText("03/2026")).toBeInTheDocument();
    expect(within(row).getByText("Mensalidade")).toBeInTheDocument();
    expect(within(row).getByText(/120,00/)).toBeInTheDocument();
    expect(within(row).getByText("05/03/2026")).toBeInTheDocument();
    expect(within(row).getByText("Em Atraso")).toBeInTheDocument();
    expect(within(row).getByText("25 dias")).toBeInTheDocument();
    expect(within(row).getAllByText("—")).toHaveLength(1);
    expect(screen.getByRole("columnheader", { name: /^Criado por$/i })).toBeInTheDocument();
    expect(within(row).getByText("Bia Admin")).toBeInTheDocument();
    expect(within(row).queryByText("Centro")).toBeNull();
    expect(screen.queryByRole("columnheader", { name: /^Unidade$/i })).toBeNull();
    const other = tableRow("João Pereira");
    expect(within(other).getByText("Paga")).toBeInTheDocument();
    expect(within(other).getByText(/^Pix/)).toBeInTheDocument();
    expect(within(other).queryByText(/180,90/)).toBeNull();
    expect(within(tableRow("Maria Lima")).getAllByText("—")).toHaveLength(3);
    expect(within(other).queryByText(/dias?$/)).toBeNull();
    expect(within(other).getByText("Sistema")).toBeInTheDocument();
    expect(document.querySelector("img[src='https://files.example/foto.png']")).not.toBeNull();
    expect(within(tableRow("Maria Lima")).getByText(/^Taxa de matrícula$/i)).toBeInTheDocument();
    // RNF-51: sem ordem escolhida a rota usa a criação, a mais recente primeiro.
    expect(calls.at(-1)!.get("sort")).toBe("createdAt,desc");
    expect(calls.at(-1)!.get("size")).toBe("25");
  });

  it("CA1 (R1): sem subtítulo; sem Exportar CSV; Nova cobrança abre a janela; somem os botões antigos", async () => {
    const user = userEvent.setup();
    setup("ADMINISTRATOR");
    await ready();
    expect(screen.queryByText(/sem juros, multa/)).toBeNull();
    expect(screen.queryByRole("button", { name: /^Exportar CSV$/i })).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("button", { name: /^Gerar próximas mensalidades$/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Nova Cobrança Avulsa$/i })).toBeNull();
    expect(within(screen.getByRole("heading", { name: /^Cobranças$/i, level: 1 }).closest("header")!).queryByRole("link", { name: /^Atrasos$/i })).toBeNull();
    await user.click(screen.getByRole("button", { name: /^Nova cobrança$/i }));
    expect(await screen.findByRole("dialog", { name: /^Nova Cobrança Avulsa$/i })).toBeInTheDocument();
  });

  it("CA4 (R3): as opções ficam sem número até a primeira resposta; depois Todas mostra o total do alcance e as outras as contagens", async () => {
    const user = userEvent.setup();
    const hold = gate();
    setup("COORDINATOR", async () => {
      await hold.opened;
      return HttpResponse.json({ items: [charge()], page: 1, size: 25, total: 1, counts, totals: totals(1, 12000) });
    });
    await ready();
    const dialog = await openFilters(user);
    expect(within(dialog).getByRole("radio", { name: /^Todas$/i })).toBeChecked();
    expect(within(dialog).getByRole("radio", { name: /^Em Atraso$/i })).toBeInTheDocument();
    hold.release();
    expect(await within(dialog).findByRole("radio", { name: /^Todas\s*128$/i })).toBeInTheDocument();
    expect(within(dialog).getByRole("radio", { name: /^Em Atraso\s*4$/i })).toBeInTheDocument();
  });

  it("CA9 (R8): erro 500 mostra o cartão com os dois botões, mantendo cabeçalho e abas; Tentar de novo recarrega", async () => {
    const user = userEvent.setup();
    let fail = false;
    setup("COORDINATOR", () => (fail ? HttpResponse.json({ code: "X", message: "m", fields: [], traceId: "t" }, { status: 500 }) : HttpResponse.json({ items: [charge()], page: 1, size: 25, total: 1, counts, totals: totals(1, 12000) })));
    await screen.findAllByText("Ana Souza");
    fail = true;
    await pickQuick(user, /^Em Atraso/i);
    await user.keyboard("{Escape}");
    expect(await screen.findByText(/^Não foi possível carregar as cobranças$/i)).toBeInTheDocument();
    expect(screen.getByText(/^A conexão caiu\. Nada foi salvo\. Tente de novo\.$/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Falar com o suporte$/i })).toBeInTheDocument(); // issue 134: a equipe abre o chamado
    expect(screen.getByRole("heading", { name: /^Cobranças$/i, level: 1 })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Filtros/ })).toBeInTheDocument();
    fail = false;
    await user.click(screen.getByRole("button", { name: /^Tentar de Novo$/i }));
    expect((await screen.findAllByText("Ana Souza")).length).toBeGreaterThan(0);
  });

  it("CA9: 403 do servidor mostra sem permissão dentro do cartão", async () => {
    setup("COORDINATOR", () => HttpResponse.json({ code: "FORBIDDEN", message: "m", fields: [], traceId: "t" }, { status: 403 }));
    expect(await screen.findByText("Você Não Tem Acesso")).toBeInTheDocument();
  });

  it("CA9: sem filtro o vazio é o de nada ainda; com filtro, sem resultado e Limpar filtros", async () => {
    const user = userEvent.setup();
    const empty = () => HttpResponse.json({ items: [], page: 1, size: 25, total: 0, counts, totals: totals(0, 0) });
    setup("COORDINATOR", empty);
    expect(await screen.findByText("Nada por Aqui Ainda")).toBeInTheDocument();
    await pickQuick(user, /^Em Atraso/i);
    await user.keyboard("{Escape}");
    expect(await screen.findByRole("button", { name: /^Limpar Filtros$/i })).toBeInTheDocument();
  });

  it("R3: a etiqueta do filtro rápido tira só ele", async () => {
    const user = userEvent.setup();
    setup("COORDINATOR");
    await screen.findAllByText("Ana Souza");
    await pickQuick(user, /^Em Atraso/i);
    await user.keyboard("{Escape}");
    await user.click(await screen.findByRole("button", { name: /^Remover filtro/ }));
    await waitFor(() => expect(screen.queryByRole("button", { name: /^Remover filtro/ })).toBeNull());
  });

  it("CA16/R12: cada situação aparece com texto traduzido", async () => {
    const rows = SITUATIONS.map((status, i) => charge({ id: `x${i}`, student: { id: `s${i}`, name: `Aluno ${i}`, photoUrl: null }, status, daysLate: null }));
    setup("COORDINATOR", () => HttpResponse.json({ items: rows, page: 1, size: 25, total: 9, counts, totals: totals(9, 108000) }));
    await screen.findAllByText("Aluno 0");
    const names = ["Pendente", "Vence Hoje", "Em Atraso", "Em Conferência", "Paga", "Paga com Atraso", "Cancelada", "Renegociada", "Estornada"];
    const table = screen.getAllByRole("table")[0];
    for (const n of names) expect(within(table).getByText(n)).toBeInTheDocument();
  });

  it("CA4, CA7: o endereço vira a consulta, a aba fica ativa, o rodapé traz a soma e Pago/Em aberto do filtro e trocar a aba volta à página 1", async () => {
    const user = userEvent.setup();
    setup("COORDINATOR", () => HttpResponse.json({ items: [charge()], page: 2, size: 25, total: 30, counts, totals: totals(30, 360000) }), "/cobrancas?quick=OVERDUE&pagina=2");
    await screen.findAllByText("Ana Souza");
    expect(calls.at(-1)!.get("quick")).toBe("OVERDUE");
    expect(calls.at(-1)!.get("page")).toBe("2");
    const dialog = await openFilters(user);
    expect(within(dialog).getByRole("radio", { name: /^Em Atraso\s*4$/i })).toBeChecked();
    expect(within(dialog).getByRole("radio", { name: /^Vence hoje\s*2$/i })).not.toBeChecked();
    expect(within(dialog).getByRole("radio", { name: /^Em conferência\s*1$/i })).toBeInTheDocument();
    expect(within(dialog).getByRole("radio", { name: /^Pagas no mês\s*7$/i })).toBeInTheDocument();
    await user.keyboard("{Escape}");
    // R5: os totais do filtro ficam acima da tabela (não em rodapé) e não mudam com a página.
    const summary = screen.getByLabelText("Totais da lista");
    const table = screen.getByRole("table");
    expect(table.querySelector("tfoot")).toBeNull();
    expect(summary.compareDocumentPosition(table) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(summary).getByText("30 cobranças")).toBeInTheDocument();
    expect(within(summary).getByText("R$ 3.600,00")).toBeInTheDocument();
    expect(within(summary).getByRole("button", { name: /Em aberto/ })).toHaveTextContent(/3\.419,10.*120,00 em atraso/);
    expect(within(summary).getByRole("button", { name: /Pago/ })).toHaveTextContent(/180,90/);
    expect(screen.getByText("26–30 de 30")).toBeInTheDocument();
    const again = await openFilters(user);
    await user.click(within(again).getByRole("radio", { name: /^Vence hoje/i }));
    await waitFor(() => expect(calls.at(-1)!.get("quick")).toBe("DUE_TODAY"));
    expect(calls.at(-1)!.get("page")).toBe("1");
    await user.click(within(again).getByRole("radio", { name: /^Todas/i }));
    await waitFor(() => expect(calls.at(-1)!.get("quick")).toBeNull());
  });

  it("CA5 (R4): período, situação, tipo, modalidade e turma (vários valores) combinam na consulta; sem seletor de unidade; a busca guarda q", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-10-15T15:00:00Z"));
    try {
      const user = userEvent.setup();
      setup();
      await screen.findAllByText("Ana Souza");
      const dialog = await openFilters(user);
      const check = (group: string, option: string) => user.click(within(within(dialog).getByRole("group", { name: group })).getByRole("checkbox", { name: option }));
      expect(within(dialog).queryByRole("group", { name: /^Unidade$/i })).toBeNull();
      await user.click(within(dialog).getByRole("button", { name: /^7 dias$/i }));
      await check("Situação", "Paga");
      await check("Situação", "Em Atraso");
      // RN-PLA-05: nada cria mais a diferença de reajuste; o tipo sai do filtro (RNF-57).
      const types = within(within(dialog).getByRole("group", { name: "Tipo" }));
      expect(types.getAllByRole("checkbox")).toHaveLength(4);
      expect(types.queryByRole("checkbox", { name: "Diferença de Reajuste" })).toBeNull();
      await check("Tipo", "Mensalidade");
      await waitFor(() => expect(within(within(dialog).getByRole("group", { name: /^Modalidade$/i })).queryAllByRole("checkbox").length).toBeGreaterThan(0));
      await check("Modalidade", "Jiu-Jitsu");
      await waitFor(() => expect(within(within(dialog).getByRole("group", { name: /^Turma$/i })).queryAllByRole("checkbox").length).toBeGreaterThan(0));
      await check("Turma", "Turma Noite");
      await user.keyboard("{Escape}");
      await user.type(screen.getByRole("searchbox", { name: /^Buscar$/i }), "ana");
      await waitFor(() => expect(calls.at(-1)!.get("q")).toBe("ana"));
      const p = calls.at(-1)!;
      expect(Object.fromEntries(["from", "to", "status", "type", "unitId", "modalityId", "classId", "period"].map((k) => [k, p.get(k)]))).toEqual({
        from: "2026-10-09", to: "2026-10-15", status: "PAID,OVERDUE", type: "MONTHLY", unitId: null, modalityId: "m1", classId: "k1", period: null,
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it("ordenar por valor pede amount,asc e depois amount,desc", async () => {
    const user = userEvent.setup();
    setup();
    await screen.findAllByText("Ana Souza");
    await user.click(screen.getByRole("button", { name: /^Ordenar por Valor$/i }));
    await waitFor(() => expect(calls.at(-1)!.get("sort")).toBe("amount,asc"));
    await user.click(screen.getByRole("button", { name: /^Ordenar por Valor$/i }));
    await waitFor(() => expect(calls.at(-1)!.get("sort")).toBe("amount,desc"));
  });

  it("CA6 (D6): clicar na linha abre o painel; o menu ... tem rótulo, Abrir cobrança funciona e sem Estornar", async () => {
    const user = userEvent.setup();
    server.use(http.get("/api/v1/charges/:id", () => HttpResponse.json({ code: "NOT_FOUND", message: "m", fields: [], traceId: "t" }, { status: 404 })));
    setup();
    await screen.findAllByText("Ana Souza");
    await user.click(within(tableRow("João Pereira")).getByText("05/03/2026"));
    expect(await screen.findByText("Cobrança não encontrada.")).toBeInTheDocument();
    cleanup();
    setup();
    await screen.findAllByText("Ana Souza");
    const menu = screen.getByRole("button", { name: /^Ações da cobrança de Ana Souza: Jiu-Jitsu · 03\/2026$/i });
    expect(menu).toHaveAttribute("aria-expanded", "false");
    await user.click(menu);
    for (const name of ["Registrar Pagamento", "Cancelar cobrança", "Renegociar"]) expect(screen.getByRole("menuitem", { name })).not.toHaveAttribute("aria-disabled");
    expect(screen.queryByRole("menuitem", { name: /^Estornar$/i })).toBeNull();
    await user.click(screen.getByRole("menuitem", { name: /^Abrir cobrança$/i }));
    expect(await screen.findByText("Cobrança não encontrada.")).toBeInTheDocument();
  });

  it("CA17 (R10): o menu da linha abre as janelas só em cobrança em aberto e recarrega a lista ao concluir", async () => {
    const user = userEvent.setup();
    server.use(http.post("/api/v1/charges/c1/cancel", () => HttpResponse.json({})));
    setup();
    await screen.findAllByText("Ana Souza");
    const joao = screen.getByRole("button", { name: /^Ações da cobrança de João Pereira: Jiu-Jitsu · 03\/2026$/i });
    await user.click(joao);
    expect(screen.getByRole("menuitem", { name: /^Cancelar cobrança$/i })).toHaveAttribute("aria-disabled", "true");
    await user.click(joao);
    const before = calls.length;
    await user.click(screen.getByRole("button", { name: /^Ações da cobrança de Ana Souza: Jiu-Jitsu · 03\/2026$/i }));
    await user.click(screen.getByRole("menuitem", { name: /^Cancelar Cobrança$/i }));
    const dialog = await screen.findByRole("dialog", { name: /^Cancelar Cobrança$/i });
    await pickReason(user, within(dialog), "OTHER", "Duplicada");
    await user.click(within(dialog).getByRole("button", { name: /^Cancelar Cobrança$/i }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(calls.length).toBeGreaterThan(before));
  });

  it("issue 799 CA1, CA11: a barra só existe com linha marcada, marcar não abre o painel, paga desabilita e cancelar envia os ids", async () => {
    const user = userEvent.setup();
    let body: unknown;
    server.use(
      http.post("/api/v1/charges/cancel", async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({ canceled: 1, alreadyCanceled: 0 });
      }),
    );
    setup();
    await screen.findAllByText("Ana Souza");
    expect(screen.queryByRole("button", { name: "Limpar Seleção" })).toBeNull();
    await user.click(within(tableRow("Ana Souza")).getByRole("checkbox"));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByText("1 selecionado")).toBeInTheDocument();
    await user.click(within(tableRow("João Pereira")).getByRole("checkbox"));
    expect(screen.getByRole("button", { name: "Cancelar" })).toBeDisabled();
    expect(screen.getByText("1 das marcadas não pode ser cancelada")).toBeInTheDocument();
    await user.click(within(tableRow("João Pereira")).getByRole("checkbox"));
    await user.click(screen.getByRole("button", { name: "Cancelar" }));
    const dialog = await screen.findByRole("dialog", { name: "Cancelar Cobranças" });
    await pickReason(user, within(dialog), "OTHER", "Duplicada");
    await user.click(within(dialog).getByRole("button", { name: "Cancelar" }));
    await waitFor(() => expect(screen.queryByText("1 selecionado")).toBeNull());
    expect(body).toEqual({ chargeIds: ["c1"], reason: "OTHER", reasonText: "Duplicada" });
  });

  it("issue 1279: Registrar Pagamento só com todas as marcadas em aberto; depois de um 409 a seleção é limpa e a lista relida", async () => {
    const user = userEvent.setup();
    let body: Record<string, unknown> = {};
    let refuse = true;
    server.use(
      http.post("/api/v1/charges/payments", async ({ request }) => {
        body = (await request.json()) as Record<string, unknown>;
        if (refuse) return HttpResponse.json({ code: "CHARGE_NOT_PAYABLE", message: "m", traceId: "t", fields: [{ field: "items[0]", message: "Ana Souza: a cobrança não está mais em aberto" }] }, { status: 409 });
        return HttpResponse.json({ paid: 2, totalCents: 24000, receipts: { queued: 2, withoutAddress: 0 } }, { status: 201 });
      }),
    );
    setup();
    await screen.findAllByText("Ana Souza");
    await user.click(within(tableRow("Ana Souza")).getByRole("checkbox"));
    await user.click(within(tableRow("João Pereira")).getByRole("checkbox"));
    expect(screen.getByRole("button", { name: "Registrar Pagamento" })).toBeDisabled();
    expect(screen.getByText("1 das marcadas não pode ser paga")).toBeInTheDocument();
    await user.click(within(tableRow("João Pereira")).getByRole("checkbox"));
    await user.click(within(tableRow("Maria Lima")).getByRole("checkbox"));
    await user.click(screen.getByRole("button", { name: "Registrar Pagamento" }));
    const first = await screen.findByRole("dialog", { name: "Registrar Pagamentos" });
    expect(within(first).getByText("2 cobranças · R$ 240,00")).toBeInTheDocument();
    await user.click(within(first).getByRole("button", { name: "Registrar pagamentos" }));
    expect(await within(first).findByText("Ana Souza: a cobrança não está mais em aberto")).toBeInTheDocument();
    expect(body).toMatchObject({ items: [{ chargeId: "c1", amountCents: 12000 }, { chargeId: "c3", amountCents: 12000 }] });
    const before = calls.length;
    await user.click(within(first).getByRole("button", { name: "Cancelar" }));
    await waitFor(() => expect(screen.queryByText("2 selecionados")).toBeNull());
    await waitFor(() => expect(calls.length).toBeGreaterThan(before));
    refuse = false;
    await screen.findAllByText("Ana Souza");
    await user.click(within(tableRow("Ana Souza")).getByRole("checkbox"));
    await user.click(within(tableRow("Maria Lima")).getByRole("checkbox"));
    await user.click(screen.getByRole("button", { name: "Registrar Pagamento" }));
    const second = await screen.findByRole("dialog", { name: "Registrar Pagamentos" });
    await user.click(within(second).getByRole("button", { name: "Registrar pagamentos" }));
    expect(await screen.findByText("2 pagamentos registrados. 2 recibos serão enviados por e-mail.")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText("2 selecionados")).toBeNull());
  });

  it("issue 1279 (RN-ASS-28): em Somente leitura o pagamento das marcadas segue livre e o cancelamento não", async () => {
    const user = userEvent.setup();
    server.use(
      http.get("/api/v1/subscription", () =>
        HttpResponse.json({ status: "READ_ONLY", notice: "READ_ONLY", cycleStart: null, cycleEnd: null, seatsNow: null, seatsPeak: null, discount: null, nextInvoice: null, courtesyUntil: null, exportUntil: null, seatList: null, exportDays: null, billing: null }),
      ),
    );
    setup();
    await screen.findAllByText("Ana Souza");
    await user.click(within(tableRow("Ana Souza")).getByRole("checkbox"));
    // Travado, o botão leva o motivo junto no nome acessível.
    await waitFor(() => expect(screen.getByRole("button", { name: /^Cancelar/ })).toHaveAttribute("aria-disabled", "true"));
    expect(screen.getByRole("button", { name: "Registrar Pagamento" })).not.toHaveAttribute("aria-disabled");
  });

  it("RN-ACE-32: sem cancelar não há caixas nem Cancelar no menu da linha; sem faturamento não há Total nem Pago", async () => {
    const user = userEvent.setup();
    const hidden = { count: 3, amountCents: null, paidCents: null, openCents: 24000, overdueCents: 12000 };
    setup("ADMINISTRATOR", () => HttpResponse.json({ items: [charge(), paid, fee], page: 1, size: 25, total: 3, counts, totals: hidden }), "/cobrancas", mockPermissions("ADMINISTRATOR", NO_KEYS));
    await screen.findAllByText("Ana Souza");
    expect(screen.queryByRole("checkbox")).toBeNull();
    const summary = screen.getByLabelText("Totais da lista");
    expect(within(summary).getByRole("button", { name: /Em aberto/ })).toHaveTextContent(/240,00.*120,00 em atraso/);
    expect(within(summary).getAllByRole("button")).toHaveLength(1);
    expect(within(summary).queryByText(/Total|Pago/)).toBeNull();
    expect(screen.getByRole("button", { name: /^Nova cobrança$/i })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^Ações da cobrança de Ana Souza: Jiu-Jitsu · 03\/2026$/i }));
    expect(screen.getByRole("menuitem", { name: "Registrar Pagamento" })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Renegociar" })).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: /cancelar/i })).toBeNull();
  });

  it("issue 799 CA3: quem só consulta cobranças não tem caixas", async () => {
    setup("ADMINISTRATOR", undefined, "/cobrancas", { ...mockPermissions("ADMINISTRATOR"), COLLECTIONS: "VIEW" });
    await screen.findAllByText("Ana Souza");
    expect(screen.queryByRole("checkbox")).toBeNull();
  });

  it("CA10: Professor não vê Cobranças no menu e a rota o leva a Sem acesso", async () => {
    setup("TEACHER");
    await expectTeacherAtHome();
    expect(screen.queryByRole("heading", { name: /^Cobranças$/i })).toBeNull();
    expect(screen.queryByRole("link", { name: /^Cobranças e Pagamentos$/i })).toBeNull();
  });

  it("CA18: a 360 px o axe não acusa violação nos dois temas", async () => {
    for (const dark of [false, true]) {
      setDevicePrefersDark(dark);
      window.innerWidth = 360;
      const { container, unmount } = setup();
      await ready();
      await screen.findAllByText("Ana Souza");
      expect(await axeViolations(container)).toEqual([]);
      unmount();
    }
  });
});

describe("ChargesPage · celular (R7)", () => {
  afterEach(() => setDeviceNarrow(false));

  it("CA8: a 390 px o título fica sem Mês/Ano e contagem, só a linha de pílulas e os cartões; busca e filtros ficam na folha; Nova cobrança vai ao pé", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-10-15T15:00:00Z"));
    try {
      const user = userEvent.setup();
      setDeviceNarrow(true);
      window.innerWidth = 390;
      setup("ADMINISTRATOR");
      await ready();
      const card = (await screen.findByText("Ana Souza")).closest("li")!;
      expect(screen.queryByRole("table")).toBeNull();
      expect(screen.queryByText("Outubro/2026 · 3 cobranças")).toBeNull();
      expect(within(card).getByText("Jiu-Jitsu · 03/2026")).toBeInTheDocument();
      expect(within(card).getByText("Em Atraso")).toBeInTheDocument();
      expect(within(card).getByText("venceu 05/03 · 25 dias")).toBeInTheDocument();
      expect(within(card).getByText(/120,00/)).toBeInTheDocument();
      expect(screen.queryByRole("searchbox")).toBeNull();
      expect(screen.queryByRole("link", { name: /^Prévia da Geração$/i })).toBeNull();
      const create = screen.getAllByRole("button", { name: /^Nova cobrança$/i });
      expect(create).toHaveLength(1);
      expect(screen.getByRole("search")).toContainElement(create[0]);
      const sheet = await openFilters(user, /^Filtros$/i);
      expect(within(sheet).getByRole("searchbox")).toBeInTheDocument();
      expect(within(sheet).getByText("Período")).toBeInTheDocument();
      expect(within(sheet).getByRole("group", { name: /^Situação$/i })).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("issue 1065 CA1: o nome do botão da coluna Tipo contém o texto visível e abre o painel", async () => {
    const user = userEvent.setup();
    server.use(http.get("/api/v1/charges/:id", () => HttpResponse.json({ code: "NOT_FOUND", message: "m", fields: [], traceId: "t" }, { status: 404 })));
    setup();
    const type = await screen.findByRole("button", { name: "Abrir cobrança de Ana Souza: Jiu-Jitsu · 03/2026, Mensalidade" });
    expect(type).toHaveTextContent("Mensalidade");
    await user.click(type);
    expect(await screen.findByText("Cobrança não encontrada.")).toBeInTheDocument();
  });

  it("issue 799 CA1: a caixa do cartão marca sem abrir o painel e mostra a barra", async () => {
    const user = userEvent.setup();
    setDeviceNarrow(true);
    setup();
    const card = (await screen.findByText("Ana Souza")).closest("li")!;
    await user.click(within(card).getByRole("checkbox"));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByText("1 selecionado")).toBeInTheDocument();
  });

  it("CA8: na folha de filtros a busca e a situação entram na consulta", async () => {
    const user = userEvent.setup();
    setDeviceNarrow(true);
    setup();
    await screen.findByText("Ana Souza");
    const sheet = await openFilters(user, /^Filtros$/i);
    await user.type(within(sheet).getByRole("searchbox"), "ana");
    await user.click(within(within(sheet).getByRole("group", { name: /^Situação$/i })).getByRole("checkbox", { name: /^Paga$/i }));
    await waitFor(() => expect(calls.at(-1)!.get("q")).toBe("ana"));
    await waitFor(() => expect(calls.at(-1)!.get("status")).toBe("PAID"));
  });

  it("CA8: tocar no cartão abre o painel da cobrança", async () => {
    const user = userEvent.setup();
    server.use(http.get("/api/v1/charges/:id", () => HttpResponse.json({ code: "NOT_FOUND", message: "m", fields: [], traceId: "t" }, { status: 404 })));
    setDeviceNarrow(true);
    setup();
    await screen.findByText("Ana Souza");
    await user.click(screen.getByRole("button", { name: /^Abrir cobrança de Ana Souza: Jiu-Jitsu · 03\/2026$/i }));
    expect(await screen.findByText("Cobrança não encontrada.")).toBeInTheDocument();
  });

  it("#912 CA3, CA4: o Total fecha com Pago, Em aberto e Outras (só quando maior que zero), e Em aberto mostra o que está em atraso", async () => {
    // Pago 400, Em aberto 800 (200 em atraso) e uma cancelada de 300: Total 1.500.
    const t = { count: 5, amountCents: 150000, paidCents: 40000, openCents: 80000, overdueCents: 20000 };
    setup("COORDINATOR", () => HttpResponse.json({ items: [charge()], page: 1, size: 25, total: 5, counts, totals: t }));
    const summary = await screen.findByLabelText("Totais da lista");
    expect(within(summary).getByText("R$ 1.500,00")).toBeInTheDocument();
    expect(within(summary).getByText("5 cobranças")).toBeInTheDocument();
    expect(within(summary).getByText("Outras")).toBeInTheDocument();
    expect(within(summary).getByText("R$ 300,00")).toBeInTheDocument();
    expect(within(summary).getByText(/canceladas, renegociadas e estornadas/)).toBeInTheDocument();
    expect(within(summary).getByRole("button", { name: /Em aberto/ })).toHaveTextContent("R$ 200,00 em atraso");
  });

  it("#912 CA4: sem cancelada, renegociada nem estornada o Outras não aparece", async () => {
    setup("COORDINATOR", () => HttpResponse.json({ items: [charge()], page: 1, size: 25, total: 2, counts, totals: { count: 2, amountCents: 120000, paidCents: 40000, openCents: 80000, overdueCents: 0 } }));
    const summary = await screen.findByLabelText("Totais da lista");
    expect(within(summary).queryByText("Outras")).toBeNull();
  });

  it("#912 CA5: Em aberto aplica os quatro status no endereço e fica marcado; de novo tira; Pago aplica PAID,PAID_LATE", async () => {
    const user = userEvent.setup();
    setup();
    const open = await screen.findByRole("button", { name: /Em aberto/ });
    expect(open).toHaveAttribute("aria-pressed", "false");
    await user.click(open);
    await waitFor(() => expect(calls.at(-1)!.get("status")).toBe("PENDING,DUE_TODAY,OVERDUE,IN_REVIEW"));
    expect(await screen.findByRole("button", { name: /Em aberto/ })).toHaveAttribute("aria-pressed", "true");
    await user.click(screen.getByRole("button", { name: /Em aberto/ }));
    await waitFor(() => expect(calls.at(-1)!.has("status")).toBe(false));
    await user.click(screen.getByRole("button", { name: /Pago/ }));
    await waitFor(() => expect(calls.at(-1)!.get("status")).toBe("PAID,PAID_LATE"));
    expect(await screen.findByRole("button", { name: /Pago/ })).toHaveAttribute("aria-pressed", "true");
  });

  it("CA8: no celular os totais do filtro ficam acima dos cartões", async () => {
    setDeviceNarrow(true);
    setup("COORDINATOR", () => HttpResponse.json({ items: [charge()], page: 1, size: 25, total: 11, counts, totals: totals(11, 191000) }), "/cobrancas?quick=OVERDUE");
    await screen.findByText("Ana Souza");
    const summary = screen.getByLabelText("Totais da lista");
    expect(within(summary).getByText("11 cobranças")).toBeInTheDocument();
    expect(within(summary).getByText("R$ 1.910,00")).toBeInTheDocument();
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("CA8: os cartões a 360 px não têm violações no axe no tema %s", async (_n, dark) => {
    setDeviceNarrow(true, dark);
    window.innerWidth = 360;
    const { container } = setup();
    await screen.findByText("Ana Souza");
    expect(container.querySelector("table")).toBeNull();
    expect(await axeViolations(container)).toEqual([]);
  });
});

describe("botões de criação (RF-COB-07, CA1, CA2)", () => {
  it("COLLECTIONS completo vê Nova cobrança; só consulta não vê", async () => {
    const { unmount } = setup("ADMINISTRATOR");
    await ready();
    expect(await screen.findByRole("button", { name: /^Nova cobrança$/i })).toBeInTheDocument();
    unmount();
    setup("COORDINATOR", undefined, "/cobrancas", { ...mockPermissions("COORDINATOR"), COLLECTIONS: "READ" });
    await ready();
    await screen.findAllByText("Ana Souza");
    // As permissões chegam depois das linhas (e o cache da primeira montagem ainda diz FULL): espera o botão sair.
    await waitFor(() => expect(screen.queryByRole("button", { name: /^Nova cobrança$/i })).toBeNull());
  });

  it("criar a avulsa fecha a janela e recarrega a lista", async () => {
    const user = userEvent.setup();
    server.use(
      http.get("/api/v1/students", () => HttpResponse.json({ items: [{ id: "s1", name: "Ana Souza" }], page: 1, size: 25, total: 1 })),
      http.get("/api/v1/students/s1/enrollment", () => HttpResponse.json(enrollmentOf([modalityRow()]))),
      http.post("/api/v1/students/s1/charges", () => HttpResponse.json(charge({ id: "n1", type: "ONE_OFF" }), { status: 201 })),
    );
    setup("COORDINATOR");
    await ready();
    await screen.findAllByText("Ana Souza");
    const before = calls.length;
    await user.click(screen.getByRole("button", { name: /^Nova cobrança$/i }));
    await user.type(screen.getByLabelText("Buscar aluno pelo nome (mínimo 2 letras)"), "an");
    await user.click(await screen.findByRole("button", { name: /^Ana Souza$/i }));
    const form = within(screen.getByRole("dialog"));
    await user.type(await form.findByLabelText(/Descrição/), "Kimono");
    await user.type(form.getByLabelText(/^Valor/), "10000");
    fireEvent.change(form.getByLabelText(/^Vencimento/), { target: { value: "2099-01-10" } });
    await user.click(screen.getByRole("button", { name: /^Criar cobrança$/i }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(calls.length).toBeGreaterThan(before));
  });

  it("R13, D2: o atalho Em conferência ligado mostra o link para a conferência", async () => {
    const user = userEvent.setup();
    setup("COORDINATOR", undefined, "/cobrancas?quick=IN_REVIEW");
    await screen.findAllByText("Ana Souza");
    expect(within(await openFilters(user)).getByRole("link", { name: /^Abrir Conferência$/i })).toHaveAttribute("href", "/cobrancas/conferencia");
    cleanup();
    setup("COORDINATOR");
    await screen.findAllByText("Ana Souza");
    expect(within(await openFilters(user)).queryByRole("link", { name: /^Abrir Conferência$/i })).toBeNull();
  });
});
