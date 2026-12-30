import { pickReason } from "@/test/reason";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { check, openFilters, pickQuick } from "@/test/filters";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { App } from "@/App";
import { SessionProvider, type SessionView } from "@/features/auth/SessionProvider";
import { setScenarios } from "@/mocks/handlers";
import { mockPermissions } from "@/mocks/permissions";
import { queryClient } from "@/lib/queryClient";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDeviceNarrow, setDevicePrefersDark } from "@/test/device";
import { ThemeProvider } from "@/theme/ThemeProvider";
import type { BenefitRow } from "./useBenefits";

const session = (role: string): SessionView => ({
  account: { id: "a", email: "x@x.com", name: "Carla Mendes" },
  links: [{ id: "l1", organizationId: "o", organizationName: "Alfa", role, unitIds: [] }],
  activeLinkId: "l1",
  twoFactor: { enabled: false, required: false },
});
const jiu = { id: "m1", name: "Jiu-Jitsu" };
const muay = { id: "m2", name: "Muay Thai" };
const benefit = (over: Partial<BenefitRow>): BenefitRow => ({
  id: "b1",
  student: { id: "s1", name: "Davi Nogueira" },
  unit: { id: "u1", name: "Tijuca" },
  modality: jiu,
  type: "PERCENT",
  value: 50,
  reason: null,
  reasonText: "Atleta da equipe kids",
  grantedBy: "Carla Mendes",
  validUntil: "2026-12-31",
  status: "ACTIVE",
  plan: { id: "p1", name: "Kids 2x" },
  modalityRowId: "r1",
  monthlyValueCents: 7500,
  planValueCents: 15000,
  nextChargeMonth: "2026-11",
  ...over,
});
const all = [
  benefit({}),
  benefit({ id: "b2", student: { id: "s2", name: "Pedro Henrique Dias" }, value: 100, reason: null, reasonText: "Professor auxiliar", validUntil: null, monthlyValueCents: 0 }),
  benefit({ id: "b4", student: { id: "s4", name: "Marina Teixeira" }, type: "AMOUNT", value: 3000, reason: null, reasonText: "Indicou 2 alunos", validUntil: "2026-11-30", monthlyValueCents: 15000 }),
  benefit({ id: "b5", student: { id: "s5", name: "Olívia Ramos" }, modality: muay, value: 60, reason: null, reasonText: "Campanha de retorno", validUntil: "2026-09-30", status: "EXPIRED" }),
];
const counts = { active: 14, closed: 9 };

let calls: URLSearchParams[];

function setup(opts: { role?: string; list?: () => Response | Promise<Response>; permissions?: Record<string, string> } = {}) {
  queryClient.clear(); // cada abertura nova começa sem dado guardado
  calls = [];
  const role = opts.role ?? "COORDINATOR";
  window.history.replaceState(null, "", "/beneficios");
  server.use(
    http.get("/api/v1/auth/session", () => HttpResponse.json(session(role))),
    http.get("/api/v1/permissions", () => HttpResponse.json({ permissions: { ...mockPermissions(role), ...opts.permissions } })),
    http.get("/api/v1/units/reachable", () => HttpResponse.json({ allUnits: true, units: [{ id: "u1", name: "Tijuca", shortName: "t" }, { id: "u2", name: "Centro", shortName: "c" }] })),
    http.get("/api/v1/modalities", () => HttpResponse.json([{ ...jiu, active: true }, { ...muay, active: true }])),
    http.get("/api/v1/benefits", ({ request }) => {
      const q = new URL(request.url).searchParams;
      calls.push(q);
      if (opts.list) return opts.list();
      const found = all.filter((b) => (!q.get("modalityId") || b.modality.id === q.get("modalityId")) && (q.get("status") !== "CLOSED" ? b.status === "ACTIVE" : b.status !== "ACTIVE"));
      return HttpResponse.json({ items: found, page: 1, size: 25, total: found.length, counts });
    }),
  );
  return render(
    <ThemeProvider>
      <MemoryRouter initialEntries={["/beneficios"]}>
        <SessionProvider>
          <App />
        </SessionProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
}

describe("BenefitsPage (RF-BEN-01)", () => {
  afterEach(() => setDeviceNarrow(false));

  it("CA1: sem subtítulo (com unidade e em todas), botão Conceder com o + (Lista B)", async () => {
    const user = userEvent.setup();
    setup();
    await screen.findByText("Davi Nogueira");
    expect(screen.queryByText(/no máximo um benefício ativo/)).toBeNull();
    const grant = screen.getByRole("button", { name: /^Conceder benefício$/i });
    expect(grant.querySelector("svg")).not.toBeNull();
    await user.click((await screen.findAllByRole("button", { name: /^Unidade ativa/i }))[0]);
    await user.click(screen.getByRole("button", { name: /^Tijuca$/i }));
    expect(screen.queryByText(/no máximo um benefício ativo/)).toBeNull();
    await waitFor(() => expect(calls.at(-1)!.get("unitId")).toBe("u1"));
  });

  it("issue 954 CA14: o padrão Ativos não vira etiqueta nem conta em Filtros; Todos tira a situação; outra escolha vira etiqueta e Limpar volta ao padrão", async () => {
    const user = userEvent.setup();
    setup();
    await screen.findByText("Davi Nogueira");
    expect(screen.queryByRole("list", { name: /Filtros ligados/i })).toBeNull();
    expect(screen.getByRole("button", { name: /^Filtros$/ })).toBeInTheDocument();
    await pickQuick(user, /^Todos$/);
    await waitFor(() => expect(calls.at(-1)!.has("status")).toBe(false));
    expect(screen.queryByRole("list", { name: /Filtros ligados/i })).toBeNull();
    await pickQuick(user, /^Encerrados/);
    await waitFor(() => expect(calls.at(-1)!.get("status")).toBe("CLOSED"));
    const chips = await screen.findByRole("list", { name: /Filtros ligados/i });
    await user.click(within(chips).getByRole("button", { name: /^Limpar$/ }));
    await waitFor(() => expect(calls.at(-1)!.get("status")).toBe("ACTIVE"));
    expect(screen.queryByRole("list", { name: /Filtros ligados/i })).toBeNull();
  });

  it("CA2 e #654 CA14: só as abas Ativos e Encerrados, com contagem; Encerrados leva status=CLOSED; nada de benefício alto", async () => {
    const user = userEvent.setup();
    setup();
    await screen.findByText("Davi Nogueira");
    const dialog = await openFilters(user);
    expect(within(dialog).getByRole("radio", { name: /^Ativos\s*14$/ })).toBeChecked();
    expect(within(dialog).queryByRole("radio", { name: /altos/ })).toBeNull();
    expect(calls.at(-1)!.get("status")).toBe("ACTIVE");
    expect(calls.at(-1)!.has("high")).toBe(false);
    await user.click(within(dialog).getByRole("radio", { name: /^Encerrados\s*9$/ }));
    await waitFor(() => expect(calls.at(-1)!.get("status")).toBe("CLOSED"));
    expect(await screen.findByText("Olívia Ramos")).toBeInTheDocument();
    expect(screen.queryByText(/Benefício alto|Benefícios altos|Acima de 50%/)).toBeNull();
  });

  it("CA3: pílulas Tipo e Modalidade, sem filtro de unidade, sem caixa Benefícios altos e sem placeholder Aluno; a modalidade vai na chamada", async () => {
    const user = userEvent.setup();
    setup();
    await screen.findByText("Davi Nogueira");
    expect(screen.getByRole("button", { name: /^Filtros/ })).toBeInTheDocument();
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.queryByRole("button", { name: /^Unidade:/ })).toBeNull();
    expect(screen.queryByPlaceholderText("Aluno")).toBeNull();
    const dialog = await openFilters(user);
    await check(user, dialog, "Modalidade", "Muay Thai");
    await waitFor(() => expect(calls.at(-1)!.get("modalityId")).toBe("m2"));
    await check(user, dialog, "Tipo", "Desconto");
    await waitFor(() => expect(calls.at(-1)!.get("type")).toBe("AMOUNT"));
  });

  it("#654 CA14: em Todas as unidades as colunas são Aluno, Unidade, Modalidade, Plano, Tipo, Valor, Motivo, Lançado por, Validade e Situação; com uma unidade, sem Unidade", async () => {
    const user = userEvent.setup();
    setup();
    await screen.findByText("Davi Nogueira");
    const headers = () => screen.getAllByRole("columnheader").map((h) => h.textContent?.trim()).filter(Boolean);
    expect(headers()).toEqual(["Aluno", "Unidade", "Modalidade", "Plano", "Tipo", "Valor", "Motivo", "Lançado por", "Validade", "Situação", "Ações"]); // "Ações" é o rótulo oculto da coluna de Editar
    expect(within(screen.getByText("Davi Nogueira").closest("tr")!).getByText("Kids 2x")).toBeInTheDocument();
    await user.click((await screen.findAllByRole("button", { name: /^Unidade ativa/i }))[0]);
    await user.click(screen.getByRole("button", { name: /^Tijuca$/i }));
    await waitFor(() => expect(headers()).not.toContain("Unidade"));
    expect(headers()).toContain("Plano");
  });

  it("CA4: linhas com avatar, valor, validade e situação, sem selo nem nota de rodapé", async () => {
    setup({ list: () => HttpResponse.json({ items: all, page: 1, size: 25, total: all.length, counts }) });
    const table = within(await screen.findByRole("table"));
    const davi = within(table.getByText("Davi Nogueira").closest("tr")!);
    expect(davi.getByText("Jiu-Jitsu")).toBeInTheDocument();
    expect(davi.getByText("Bolsa")).toBeInTheDocument();
    expect(davi.getByText("50%")).toBeInTheDocument();
    expect(davi.getByText("Atleta da equipe kids")).toBeInTheDocument();
    expect(davi.getByText("Carla Mendes")).toBeInTheDocument();
    expect(davi.getByText("até 12/2026")).toBeInTheDocument();
    expect(davi.getByText("Ativa")).toBeInTheDocument();
    expect(table.getByText("DN")).toBeInTheDocument();
    const pedro = within(table.getByText("Pedro Henrique Dias").closest("tr")!);
    expect(pedro.getByText("100%")).toBeInTheDocument();
    expect(pedro.queryByText("Benefício alto")).toBeNull();
    expect(pedro.getByText("sem validade")).toBeInTheDocument();
    expect(within(table.getByText("Marina Teixeira").closest("tr")!).getByText("Desconto")).toBeInTheDocument();
    expect(within(table.getByText("Marina Teixeira").closest("tr")!).getByText("R$ 30,00")).toBeInTheDocument();
    const olivia = within(table.getByText("Olívia Ramos").closest("tr")!);
    expect(olivia.getByText("venceu 30/09")).toBeInTheDocument();
    expect(olivia.getByText("Encerrado")).toBeInTheDocument();
    expect(screen.queryByText(/^Benefício acima de 50%/)).toBeNull();
  });

  it("#654 CA12: ativo e vencido têm Editar (com o nome no aria-label), o encerrado não tem ação e não há Encerrar na linha", async () => {
    const ended = benefit({ id: "b6", student: { id: "s6", name: "Rui Campos" }, status: "ENDED" });
    const items = [all[0], all[3], ended];
    setup({ list: () => HttpResponse.json({ items, page: 1, size: 25, total: items.length, counts }) });
    const table = within(await screen.findByRole("table"));
    expect(table.getByRole("button", { name: /^Ações do benefício de Davi Nogueira$/i })).toBeInTheDocument();
    expect(table.getByRole("button", { name: /^Ações do benefício de Olívia Ramos$/i })).toBeInTheDocument();
    expect(within(table.getByText("Rui Campos").closest("tr")!).queryByRole("button")).toBeNull();
    expect(table.queryByRole("button", { name: /^Encerrar/ })).toBeNull();
  });

  it("CA5 e #654 CA12: Editar abre a edição; Encerrar benefício troca pela janela de encerrar, que envia o motivo e recarrega", async () => {
    const user = userEvent.setup();
    const posted: unknown[] = [];
    server.use(
      http.post("/api/v1/benefits/preview", () => HttpResponse.json({ plan: { id: "p1", name: "Kids 2x", valueCents: 15000 }, current: all[0], newMonthlyValueCents: 7500, effectiveFrom: "2026-11" })),
      http.post("/api/v1/benefits/b1/end", async ({ request }) => {
        posted.push(await request.json());
        return HttpResponse.json({ ...all[0], status: "ENDED" });
      }),
    );
    setup();
    await screen.findByText("Davi Nogueira");
    await user.click(screen.getByRole("button", { name: /^Ações do benefício de Davi Nogueira$/i }));
    await user.click(screen.getByRole("menuitem", { name: "Editar" }));
    expect(await screen.findByRole("dialog", { name: /^Editar Benefício$/i })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^Encerrar benefício$/i }));
    expect(await screen.findByRole("dialog", { name: /^Encerrar Benefício$/i })).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: /^Editar Benefício$/i })).toBeNull();
    await pickReason(user, screen, "OTHER", "Mudou de cidade");
    const before = calls.length;
    await user.click(screen.getByRole("button", { name: /^Encerrar benefício$/i }));
    await waitFor(() => expect(posted).toEqual([{ reason: "OTHER", reasonText: "Mudou de cidade" }]));
    await waitFor(() => expect(calls.length).toBeGreaterThan(before));
  });

  it("CA5: com BENEFITS = NONE a rota mostra 'sem acesso' e não mostra os botões (D1 da #675)", async () => {
    setup({ permissions: { BENEFITS: "NONE" } });
    expect(await screen.findByRole("heading", { name: /^Esta área não está disponível para o seu perfil$/i })).toBeInTheDocument();
    expect(screen.queryByText("Davi Nogueira")).toBeNull();
    expect(screen.queryByRole("button", { name: /^Conceder benefício$/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Ações do benefício de / })).toBeNull();
  });

  it("CA6: a 390 px cartões, Conceder benefício em largura total, sem tabela", async () => {
    setDeviceNarrow(true);
    window.innerWidth = 390;
    setup();
    const card = (await screen.findByText("Davi Nogueira")).closest("li")!;
    expect(screen.queryByRole("table")).toBeNull();
    expect(within(card).getByText(/^Jiu-Jitsu/)).toBeInTheDocument();
    expect(within(card).getByText("até 12/2026")).toBeInTheDocument();
    expect(within(card).getByText("Ativa")).toBeInTheDocument();
    expect(within(card).getByRole("button", { name: /^Ações do benefício de Davi Nogueira$/i })).toBeInTheDocument();
    expect(within(screen.getByRole("search")).getByRole("button", { name: /^Conceder benefício$/i })).toBeInTheDocument();
  });

  it("CA15: vazio por aba, erro com Tentar de novo, sem permissão e sem resultado", async () => {
    const user = userEvent.setup();
    let fail = true;
    const view = setup({ list: () => (fail ? HttpResponse.json({ code: "INTERNAL_ERROR" }, { status: 500 }) : HttpResponse.json({ items: [], page: 1, size: 25, total: 0, counts })) });
    const retry = await screen.findByRole("button", { name: /^Tentar de Novo$/i });
    fail = false;
    await user.click(retry);
    expect(await screen.findByText("Nenhum Benefício Ativo")).toBeInTheDocument();
    await pickQuick(user, /^Encerrados/);
    expect(await screen.findByText("Nenhum Benefício Encerrado")).toBeInTheDocument();
    view.unmount();
    setup({ list: () => HttpResponse.json({ code: "FORBIDDEN" }, { status: 403 }) });
    expect(await screen.findByText("Você Não Tem Acesso")).toBeInTheDocument();
  });

  it("R13: Professor não chega à tela", async () => {
    setup({ role: "TEACHER" });
    await waitFor(() => expect(screen.queryByText("Carregando…")).toBeNull());
    expect(screen.queryByRole("heading", { name: /^Benefícios$/i })).toBeNull();
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("CA15: a 360 px não tem violações no axe no tema %s", async (_n, dark) => {
    setDevicePrefersDark(dark);
    window.innerWidth = 360;
    const { container } = setup();
    await screen.findByText("Davi Nogueira");
    expect(await axeViolations(container)).toEqual([]);
  });
});

// #1254: sem as rotas trocadas do `setup()`, a tela lê o servidor simulado com cenários, como no `npm run dev`. O `setup.ts` os desliga depois de cada teste.
describe("BenefitsPage com o cenário do mock (#1254)", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-11T15:00:00Z"));
    setScenarios(true);
  });
  afterEach(() => vi.useRealTimers());

  it("o benefício antigo, sem código de motivo, mostra o texto", async () => {
    await fetch("/api/v1/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: "ana@exemplo.com", password: "segredo123" }) });
    render(
      <ThemeProvider>
        <MemoryRouter initialEntries={["/beneficios"]}>
          <SessionProvider>
            <App />
          </SessionProvider>
        </MemoryRouter>
      </ThemeProvider>,
    );
    expect((await screen.findAllByText("Bolsa integral do projeto social")).length).toBeGreaterThan(0);
  });
});
