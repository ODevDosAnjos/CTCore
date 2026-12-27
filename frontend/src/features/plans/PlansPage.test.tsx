import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { check, openFilters } from "@/test/filters";
import { http, HttpResponse } from "msw";
import { MemoryRouter, useLocation } from "react-router";
import { App } from "@/App";
import { SessionProvider, type SessionView } from "@/features/auth/SessionProvider";
import { mockPermissions } from "@/mocks/permissions";
import { server } from "@/mocks/server";
import { expectTeacherAtHome, portalShellOk } from "@/test/portalShell";
import { axeViolations } from "@/test/axe";
import { setDeviceNarrow } from "@/test/device";
import { ThemeProvider } from "@/theme/ThemeProvider";
import type { PlanDetail, PlanOptions, PlanRow } from "./usePlans";

const session = (role: string): SessionView => ({
  account: { id: "a", email: "x@x.com", name: "X" },
  links: [{ id: "l1", organizationId: "o", organizationName: "Alfa", role, unitIds: [] }],
  activeLinkId: "l1",
  twoFactor: { enabled: false, required: false },
});
const jiu = { id: "m1", name: "Jiu-Jitsu" };
const muay = { id: "m2", name: "Muay Thai" };
const unit = { id: "u1", name: "Tijuca" };
const adulto = { id: "a3", name: "Adulto" };
const infantil = { id: "a1", name: "Infantil" };
const plan = (id: string, name: string, over: Partial<PlanRow> = {}): PlanRow => ({
  id,
  unit,
  modality: jiu,
  ageRange: adulto,
  name,
  valueCents: 18000,
  weeklyFrequency: 3,
  validOtherUnits: true,
  studentsUsing: 58,
  status: "ACTIVE",
  ...over,
});
// RN-PLA-07 (item 653): nomes gerados; um plano sem faixa etária.
const rows = (): PlanRow[] => [
  plan("p1", "Jiu-Jitsu · 3x por semana · Adulto"),
  plan("p2", "Jiu-Jitsu · Livre", { ageRange: null, valueCents: 22000, weeklyFrequency: null, studentsUsing: 21 }),
  plan("p3", "Jiu-Jitsu · 2x por semana · Infantil", { ageRange: infantil, valueCents: 15000, weeklyFrequency: 2, studentsUsing: 22, validOtherUnits: false }),
  plan("p4", "Muay Thai · 2x por semana · Adulto", { modality: muay, valueCents: 16000, weeklyFrequency: 2, studentsUsing: 30, validOtherUnits: false }),
  plan("p5", "Jiu-Jitsu · 2x por semana · Adulto", { valueCents: 15000, weeklyFrequency: 2, studentsUsing: 3, validOtherUnits: false, status: "INACTIVE" }),
];
const options = (cross: PlanOptions["crossUnitTraining"] = "plan"): PlanOptions => ({
  crossUnitTraining: cross,
  units: [{ id: "u1", name: "Tijuca", modalities: [{ ...jiu, classDays: 3 }, { ...muay, classDays: 3 }] }],
  ageRanges: [infantil, adulto],
});
const detail = (p: PlanRow): PlanDetail => ({
  ...p,
  lastChange: null,
  deactivation: { at: "2026-08-01T15:00:00Z", by: "Carla Mendes" },
  valueHistory: [
    { startsOn: "2025-03-01", valueCents: 15000, changedBy: "Carla Mendes" },
    { startsOn: "2024-01-01", valueCents: 13000, changedBy: null },
  ],
});

let listCalls: URLSearchParams[];
let activated: string[];

function setup(
  opts: { role?: string; list?: () => Response; cross?: PlanOptions["crossUnitTraining"]; planes?: PlanRow[]; activate?: () => Response; permissions?: Record<string, string>; path?: string } = {},
) {
  listCalls = [];
  activated = [];
  const role = opts.role ?? "COORDINATOR";
  const data = opts.planes ?? rows();
  window.history.replaceState(null, "", "/planos");
  server.use(
    http.get("/api/v1/auth/session", () => HttpResponse.json(session(role))),
    portalShellOk, // o Professor usa a moldura do portal (issue 789)
    http.get("/api/v1/permissions", () => HttpResponse.json({ permissions: { ...mockPermissions(role), ...opts.permissions } })),
    http.get("/api/v1/units/reachable", () => HttpResponse.json({ allUnits: true, units: [{ id: "u1", name: "Tijuca", shortName: "t" }, { id: "u2", name: "Centro", shortName: "c" }] })),
    http.get("/api/v1/modalities", () => HttpResponse.json([{ ...jiu, active: true }, { ...muay, active: true }])),
    http.get("/api/v1/plans/options", () => HttpResponse.json(options(opts.cross))),
    http.get("/api/v1/plans", ({ request }) => {
      const q = new URL(request.url).searchParams;
      listCalls.push(q);
      if (opts.list) return opts.list();
      const found = data
        .filter((r) => !q.get("modalityId") || r.modality.id === q.get("modalityId"))
        .filter((r) => !q.get("validOtherUnits") || String(r.validOtherUnits) === q.get("validOtherUnits"));
      return HttpResponse.json({ items: found, page: 1, size: 25, total: found.length });
    }),
    http.get("/api/v1/plans/:id", ({ params }) => HttpResponse.json(detail(data.find((r) => r.id === params.id)!))),
    http.post("/api/v1/plans/:id/activate", ({ params }) => {
      activated.push(params.id as string);
      return opts.activate ? opts.activate() : HttpResponse.json(plan(params.id as string, "x"));
    }),
  );
  function Where() {
    return <span data-testid="where">{useLocation().pathname}</span>;
  }
  return render(
    <ThemeProvider>
      <MemoryRouter initialEntries={[opts.path ?? "/planos"]}>
        <SessionProvider>
          <App />
          <Where />
        </SessionProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
}

describe("PlansPage · tela (RF-PLA-01, RF-PLA-02, RN-PLA-07)", () => {
  afterEach(() => setDeviceNarrow(false));

  it("CA10: título Planos, sem resumo nem pílula de Benefícios, um só Novo plano que abre a janela", async () => {
    const user = userEvent.setup();
    setup();
    await screen.findByText("Jiu-Jitsu · 3x por semana · Adulto");
    expect(screen.getByRole("heading", { level: 1, name: "Planos" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Planos e benefícios" })).toBeNull();
    expect(screen.queryByRole("navigation", { name: "Planos e benefícios" })).toBeNull();
    expect(within(screen.getByRole("main")).queryByRole("link", { name: /Benefícios/ })).toBeNull();
    const create = screen.getAllByRole("button", { name: "Novo plano" });
    expect(create).toHaveLength(1);
    await user.click(create[0]);
    expect(await screen.findByRole("dialog", { name: "Novo Plano" })).toBeInTheDocument();
  });

  it("CA6: com várias unidades, Unidade é coluna própria (o nome não leva mais a unidade) e Alunos fica centralizado", async () => {
    setup();
    const table = within(await screen.findByRole("table"));
    const headers = table.getAllByRole("columnheader");
    expect(headers.map((h) => h.textContent)).toContain("Unidade");
    const column = headers.findIndex((h) => h.textContent === "Unidade");
    const row = table.getByText("Jiu-Jitsu · Livre").closest("tr")!;
    const cells = within(row).getAllByRole("cell");
    expect(cells[column]).toHaveTextContent("Tijuca");
    expect(within(table.getByText("Jiu-Jitsu · Livre").parentElement!).queryByText("Tijuca")).toBeNull();
    const students = headers.findIndex((h) => h.textContent === "Alunos");
    expect(cells[students].className).toMatch(/text-center/);
  });

  it("CA11: cada linha mostra a faixa (ou —), Sim ou Não em Outras unidades e Editar; o filtro Modalidade leva modalityId", async () => {
    const user = userEvent.setup();
    setup();
    const table = within(await screen.findByRole("table"));
    expect(table.getAllByRole("row")).toHaveLength(6);
    expect(table.getByRole("columnheader", { name: "Faixa Etária" })).toBeInTheDocument();
    const livre = within(table.getByText("Jiu-Jitsu · Livre").closest("tr")!);
    expect(livre.getByText("—")).toBeInTheDocument();
    expect(livre.getByText("R$ 220,00")).toBeInTheDocument();
    expect(livre.getByText("Livre")).toBeInTheDocument();
    expect(livre.getByText("21")).toBeInTheDocument();
    expect(livre.getByText("Sim")).toBeInTheDocument();
    expect(livre.getByText("Ativo")).toBeInTheDocument();
    expect(livre.getByRole("button", { name: "Ações do plano Jiu-Jitsu · Livre" })).toBeVisible();
    const kids = within(table.getByText("Jiu-Jitsu · 2x por semana · Infantil").closest("tr")!);
    expect(kids.getByText("Infantil")).toBeInTheDocument();
    expect(kids.getByText("Não")).toBeInTheDocument();
    expect(within(table.getByText("Jiu-Jitsu · 2x por semana · Adulto").closest("tr")!).getByText("Desativado")).toBeInTheDocument();
    expect(screen.getByRole("searchbox", { name: "Buscar" })).toBeInTheDocument();
    await check(user, await openFilters(user), "Modalidade", "Muay Thai");
    await waitFor(() => expect(listCalls.at(-1)!.get("modalityId")).toBe("m2"));
    await waitFor(() => expect(screen.queryByText("Jiu-Jitsu · 3x por semana · Adulto")).toBeNull());
    expect(screen.getByText("Muay Thai · 2x por semana · Adulto")).toBeInTheDocument();
  });

  it("#1200 CA14: no celular, o nome do cartão do plano traz a ação, o valor e a situação", async () => {
    setDeviceNarrow(true);
    try {
      setup();
      const card = await screen.findByRole("button", { name: /^Editar o plano Jiu-Jitsu · 2x por semana · Adulto/ });
      expect(card).toHaveAccessibleName(/R\$\s*150,00/);
      expect(card).toHaveAccessibleName(/Desativado/);
    } finally {
      setDeviceNarrow(false);
    }
  });

  it("CA11: o filtro Outras unidades: Sim deixa só os planos que valem em outras unidades", async () => {
    const user = userEvent.setup();
    setup({ cross: "plan" });
    await screen.findByText("Jiu-Jitsu · 2x por semana · Infantil");
    await check(user, await openFilters(user), "Outras Unidades", "Sim");
    await waitFor(() => expect(listCalls.at(-1)!.get("validOtherUnits")).toBe("true"));
    await waitFor(() => expect(screen.queryByText("Jiu-Jitsu · 2x por semana · Infantil")).toBeNull());
    expect(screen.getByText("Jiu-Jitsu · 3x por semana · Adulto")).toBeInTheDocument();
    expect(screen.getByText("Jiu-Jitsu · Livre")).toBeInTheDocument();
  });

  it.each(["allowed", "denied"] as const)("CA14: com a política %s não há coluna nem filtro Outras unidades", async (cross) => {
    const user = userEvent.setup();
    setup({ cross });
    await screen.findByRole("table");
    await waitFor(() => expect(screen.queryByRole("columnheader", { name: "Outras Unidades" })).toBeNull());
    const dialog = await openFilters(user);
    expect(within(dialog).getByRole("group", { name: "Modalidade" })).toBeInTheDocument();
    expect(within(dialog).queryByRole("group", { name: "Outras Unidades" })).toBeNull();
  });

  it("CA4: o endereço antigo leva a /planos", async () => {
    setup({ path: "/planos/lista" });
    await screen.findByRole("table");
    expect(screen.getByTestId("where")).toHaveTextContent(/^\/planos$/);
  });

  it("CA10: a 390 px um cartão por plano com a faixa, um só Novo plano em largura total, sem tabela nem abas", async () => {
    setDeviceNarrow(true);
    window.innerWidth = 390;
    setup();
    const card = (await screen.findByText("Jiu-Jitsu · 3x por semana · Adulto")).closest("li")!;
    expect(screen.queryByRole("table")).toBeNull();
    expect(within(card).getByText("3x por semana · Adulto · 58 alunos")).toBeInTheDocument();
    expect(within(card).getByText("R$ 180,00")).toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "Planos e benefícios" })).toBeNull();
    expect(screen.getAllByRole("listitem").filter((li) => li.textContent?.includes("alunos"))).toHaveLength(5);
    const create = screen.getAllByRole("button", { name: "Novo plano" });
    expect(create).toHaveLength(1);
    expect(screen.getByRole("search")).toContainElement(create[0]);
    expect(within(screen.getByText("Jiu-Jitsu · 2x por semana · Adulto").closest("li")!).getByText("Desativado")).toBeInTheDocument();
  });

  it("acesso: a lista com 403 mostra sem permissão", async () => {
    setup({ list: () => HttpResponse.json({ code: "FORBIDDEN" }, { status: 403 }) });
    expect(await screen.findByText("Você Não Tem Acesso")).toBeInTheDocument();
  });

  it("acesso: com PLANS = NONE a rota mostra 'sem acesso' e não consulta a lista (D1 da issue 675)", async () => {
    setup({ permissions: { PLANS: "NONE" } });
    await screen.findByText("Esta área não está disponível para o seu perfil");
    expect(listCalls).toHaveLength(0);
  });

  it("acesso: Professor vê a tela de sem permissão e não consulta a lista", async () => {
    setup({ role: "TEACHER" });
    await expectTeacherAtHome();
    expect(listCalls).toHaveLength(0);
  });

  it("estados: erro da lista com Tentar de novo; depois vazio", async () => {
    const user = userEvent.setup();
    let fail = true;
    setup({ list: () => (fail ? HttpResponse.json({ code: "INTERNAL_ERROR" }, { status: 500 }) : HttpResponse.json({ items: [], page: 1, size: 25, total: 0 })) });
    const retry = await screen.findByRole("button", { name: "Tentar de Novo" });
    fail = false;
    await user.click(retry);
    expect(await screen.findByText("Nenhum Plano Ainda")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Novo plano" })).toHaveLength(1);
  });

  it("RN-PLA-06: Editar no plano desativado abre a gaveta de consulta; Reativar plano chama a API, fecha e recarrega", async () => {
    const user = userEvent.setup();
    setup();
    await user.click(await screen.findByRole("button", { name: "Ações do plano Jiu-Jitsu · 2x por semana · Adulto" }));
    await user.click(screen.getByRole("menuitem", { name: "Editar" }));
    const drawer = within(await screen.findByRole("dialog", { name: "Jiu-Jitsu · 2x por semana · Adulto" }));
    expect(await drawer.findByText("Desativado em 01/08/2026 por Carla Mendes")).toBeInTheDocument();
    expect(drawer.getByText("Plano desativado: só consulta. Reative para editar ou voltar a oferecer.")).toBeInTheDocument();
    expect(drawer.getByText("Alunos que Ainda Usam")).toBeInTheDocument();
    expect(drawer.getByText("Vale em Outras Unidades").nextSibling).toHaveTextContent("Não");
    const history = drawer.getAllByRole("row").slice(1);
    expect(history[0]).toHaveTextContent("01/03/2025R$ 150,00Carla Mendes");
    expect(history[1]).toHaveTextContent("01/01/2024R$ 130,00—");
    expect(drawer.queryByRole("textbox")).toBeNull();
    const before = listCalls.length;
    await user.click(drawer.getByRole("button", { name: "Reativar plano" }));
    await waitFor(() => expect(activated).toEqual(["p5"]));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(listCalls.length).toBeGreaterThan(before));
    expect(screen.getByTestId("toast-live")).toHaveTextContent("Plano reativado.");
  });

  it("issue 676 CA5: o plano desativado abre em /planos/<id> sobre a lista; fechar volta a /planos", async () => {
    const user = userEvent.setup();
    setup({ path: "/planos/p5" });
    const drawer = within(await screen.findByRole("dialog", { name: "Jiu-Jitsu · 2x por semana · Adulto" }));
    expect(await drawer.findByText("Desativado em 01/08/2026 por Carla Mendes")).toBeInTheDocument();
    await waitFor(() => expect(listCalls.length).toBeGreaterThan(0));
    await user.click(drawer.getByRole("button", { name: "Fechar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByTestId("where")).toHaveTextContent("/planos");
  });

  it("RN-PLA-07: reativar com a mesma combinação ativa (409) mostra o conflito e a gaveta continua aberta", async () => {
    const user = userEvent.setup();
    setup({ activate: () => HttpResponse.json({ code: "CONFLICT" }, { status: 409 }) });
    await user.click(await screen.findByRole("button", { name: "Ações do plano Jiu-Jitsu · 2x por semana · Adulto" }));
    await user.click(screen.getByRole("menuitem", { name: "Editar" }));
    const drawer = within(await screen.findByRole("dialog"));
    await drawer.findByText("Desativado em 01/08/2026 por Carla Mendes");
    await user.click(drawer.getByRole("button", { name: "Reativar plano" }));
    expect(await drawer.findByText(/Já existe um plano ativo com esta modalidade, frequência e faixa etária/)).toBeInTheDocument();
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("estados: a 360 px não tem violações no axe no tema %s", async (_n, dark) => {
    setDeviceNarrow(true, dark);
    window.innerWidth = 360;
    if (dark) document.documentElement.classList.add("dark");
    const { container } = setup();
    await screen.findByText("Jiu-Jitsu · 3x por semana · Adulto");
    expect(await axeViolations(container)).toEqual([]);
  });
});
