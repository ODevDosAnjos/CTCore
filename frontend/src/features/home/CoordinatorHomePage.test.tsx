import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { delay, http, HttpResponse } from "msw";
import { MemoryRouter, useLocation } from "react-router";
import { App } from "@/App";
import { SessionProvider, type SessionView } from "@/features/auth/SessionProvider";
import { mockPermissions } from "@/mocks/permissions";
import { server } from "@/mocks/server";
import { portalShellOk } from "@/test/portalShell";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { ThemeProvider } from "@/theme/ThemeProvider";
import type { CoordinatorHomeData } from "./CoordinatorHomePage";

// RF-INI-01: Início do Coordenador com o MSW de duas unidades.
const A = "00000000-0000-0000-0000-0000000012a1";
const B = "00000000-0000-0000-0000-0000000012a2";
const reachable = [
  { id: A, name: "Barra", shortName: "barra" },
  { id: B, name: "Tijuca", shortName: "tijuca" },
];
const allView: CoordinatorHomeData = {
  activeStudents: 190,
  receivedCents: 2757000,
  receivableCents: 1372000,
  overdueCents: 385500,
  overdueCount: 23,
  units: [
    { id: A, name: "Barra", activeStudents: 128, receivedCents: 1845000, pendingProofs: 3, openRequests: 0 },
    { id: B, name: "Tijuca", activeStudents: 64, receivedCents: 912000, pendingProofs: 1, openRequests: 2 },
  ],
  deletionRequests: [],
};
const pedido = { id: "r1", requestedAt: "2026-11-01T15:00:00Z", dueAt: "2026-11-21T15:00:00Z", students: [{ id: "s1", name: "Bia Souza" }, { id: "s2", name: "Caio Souza" }] };
const oneView: CoordinatorHomeData = { ...allView, activeStudents: 64, units: [allView.units[1]] };

const session = (role: string): SessionView => ({
  account: { id: "a", email: "x@x.example", name: "Marcos Leão" },
  links: [{ id: "l1", organizationId: "o", organizationName: "Alfa", role, unitIds: [] }],
  activeLinkId: "l1",
  twoFactor: { enabled: false, required: false },
});

function Where() {
  const l = useLocation();
  return <span data-testid="where">{l.pathname + l.search}</span>;
}

const calls: string[] = [];
function setup(role = "COORDINATOR", home: (url: URL) => Response | Promise<Response> = (url) => HttpResponse.json(url.searchParams.get("unitId") ? oneView : allView)) {
  calls.length = 0;
  server.use(
    http.get("/api/v1/auth/session", () => HttpResponse.json(session(role))),
    // Professor usa a moldura do portal (issue 789).
    portalShellOk,
    http.get("/api/v1/permissions", () => HttpResponse.json({ permissions: mockPermissions(role) })),
    http.get("/api/v1/units/reachable", () => HttpResponse.json({ allUnits: role === "COORDINATOR", units: reachable })),
    http.get("/api/v1/home/coordinator", ({ request }) => {
      const url = new URL(request.url);
      calls.push(url.search);
      return home(url);
    }),
  );
  return render(
    <ThemeProvider>
      <MemoryRouter initialEntries={["/"]}>
        <SessionProvider>
          <App />
          <Where />
        </SessionProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
}
const ready = () => screen.findByRole("heading", { name: /^Pendências por unidade$/i, level: 2 });
const pendings = () => within(screen.getByRole("region", { name: /^Pendências por unidade$/i }));
const stat = (label: string) => screen.getByText(label, { selector: "p" }).parentElement as HTMLElement;

// Quarta-feira, 11/11/2026, meio-dia em São Paulo.
beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-11T15:00:00Z"));
});
afterEach(() => vi.useRealTimers());

describe("CoordinatorHomePage (RF-INI-01)", () => {
  it("CA1, CA4: saudação, data, cartões com a divisão por unidade e pendências com a linha somada", async () => {
    setup();
    await ready();
    expect(screen.getByRole("heading", { name: /^Olá, Marcos$/i, level: 1 })).toBeInTheDocument();
    expect(screen.getByText("quarta-feira, 11 de novembro")).toBeInTheDocument();
    expect(screen.queryByText("Bem-vindo ao ctcore")).not.toBeInTheDocument();
    expect(calls).toEqual([""]);
    expect(within(stat("Alunos Ativos")).getByText("190")).toBeInTheDocument();
    expect(within(stat("Alunos Ativos")).getByText("Barra: 128 · Tijuca: 64")).toBeInTheDocument();
    expect(within(stat("Recebido no Mês")).getByText(/Barra: R\$\s18\.450,00 · Tijuca: R\$\s9\.120,00/)).toBeInTheDocument();
    expect(within(stat("A Receber")).getByText(/R\$\s13\.720,00/)).toBeInTheDocument();
    expect(within(stat("Em Atraso")).getByText(/R\$\s3\.855,00/)).toBeInTheDocument();
    expect(within(stat("Em Atraso")).getByRole("link", { name: /^23 cobranças$/i })).toHaveAttribute("href", "/cobrancas/atrasados");
    const rows = pendings().getAllByRole("row").slice(1).map((r) => r.textContent);
    expect(rows).toEqual(["Barra303", "Tijuca123", "Todas as Unidades426"]);
    // Número zero e a linha somada não são atalho.
    expect(pendings().getAllByRole("button").map((b) => b.getAttribute("aria-label"))).toEqual(["Comprovantes da Barra: 3", "Comprovantes da Tijuca: 1", "Pedidos da Tijuca: 2"]);
  });

  it("CA5: o atalho escolhe a unidade da linha no topo e abre a tela que resolve", async () => {
    const user = userEvent.setup();
    setup();
    await ready();
    await user.click(pendings().getByRole("button", { name: /^Pedidos da Tijuca: 2$/i }));
    expect(screen.getByTestId("where")).toHaveTextContent("/operacao/pedidos");
    expect(localStorage.getItem("ctcore.unitScope.l1")).toBe(B);
  });

  it("CA5: Comprovantes abre a conferência", async () => {
    const user = userEvent.setup();
    setup();
    await ready();
    await user.click(pendings().getByRole("button", { name: /^Comprovantes da Barra: 3$/i }));
    expect(screen.getByTestId("where")).toHaveTextContent("/cobrancas/conferencia");
    expect(localStorage.getItem("ctcore.unitScope.l1")).toBe(A);
  });

  it("CA5: Em atraso abre os atrasados", async () => {
    const user = userEvent.setup();
    setup();
    await ready();
    await user.click(screen.getByRole("link", { name: /^23 cobranças$/i }));
    expect(screen.getByTestId("where")).toHaveTextContent("/cobrancas/atrasados");
  });

  it("CA6: com uma unidade escolhida, a chamada leva unitId e não há divisão nem linha somada", async () => {
    localStorage.setItem("ctcore.unitScope.l1", B);
    setup();
    await ready();
    expect(calls).toEqual([`?unitId=${B}`]);
    expect(within(stat("Alunos Ativos")).getByText("64")).toBeInTheDocument();
    expect(screen.queryByText(/Barra: /)).not.toBeInTheDocument();
    expect(pendings().queryByText("Todas as Unidades")).not.toBeInTheDocument();
    expect(pendings().getAllByRole("row")).toHaveLength(2);
  });

  it("CA7: nada de sprint futura aparece", async () => {
    setup();
    await ready();
    const text = screen.getByRole("main").textContent ?? "";
    for (const absent of ["Assinatura", "Primeiros passos", "Precisa de atenção", "Relatório consolidado", "Bloqueios", "Autocadastros", "Em breve"]) {
      expect(text).not.toContain(absent);
    }
  });

  it("CA1: o Professor vê o Início de hoje, sem chamar a rota nova", async () => {
    setup("TEACHER");
    expect(await screen.findByRole("heading", { name: /^Olá/, level: 1 })).toBeInTheDocument();
    expect(calls).toEqual([]);
  });

  it("CA9: carregando enquanto a rota demora", async () => {
    setup("COORDINATOR", async () => {
      await delay("infinite");
      return HttpResponse.json(allView);
    });
    expect(await screen.findByText("Carregando…")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /^Pendências por unidade$/i })).not.toBeInTheDocument();
  });

  it("CA9: erro com Tentar de novo, que refaz a chamada", async () => {
    const user = userEvent.setup();
    let fail = true;
    setup("COORDINATOR", () => (fail ? HttpResponse.json({ code: "INTERNAL", message: "x" }, { status: 500 }) : HttpResponse.json(allView)));
    const retry = await screen.findByRole("button", { name: /^Tentar de Novo$/i });
    const before = calls.length;
    fail = false;
    await user.click(retry);
    await ready();
    expect(calls.length).toBeGreaterThan(before);
  });

  it("CA9: organização sem unidade ativa mostra o vazio", async () => {
    setup("COORDINATOR", () => HttpResponse.json({ ...allView, units: [] }));
    expect(await screen.findByText("Nenhuma unidade ativa")).toBeInTheDocument();
  });

  it("CA9: 403 mostra o sem permissão", async () => {
    setup("COORDINATOR", () => HttpResponse.json({ code: "FORBIDDEN", message: "x" }, { status: 403 }));
    expect(await screen.findByText("Você Não Tem Acesso")).toBeInTheDocument();
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("CA9: sem violações no axe no tema %s", async (_n, dark) => {
    setDevicePrefersDark(dark);
    const { container } = setup();
    await ready();
    expect(await axeViolations(container)).toEqual([]);
  });

  it.each([
    ["2026-11-21T15:00:00Z", "faltam 10 dias"],
    ["2026-11-12T15:00:00Z", "falta 1 dia"],
    ["2026-11-11T20:00:00Z", "vence hoje"],
    ["2026-11-08T15:00:00Z", "prazo vencido há 3 dias"],
  ])("RF-LGP-03 CA6: pedido com prazo %s mostra %s, nome como link para a ficha e a data do pedido", async (dueAt, label) => {
    setup("COORDINATOR", () => HttpResponse.json({ ...allView, deletionRequests: [{ ...pedido, dueAt }] }));
    await ready();
    const section = within(screen.getByRole("region", { name: /^Pedidos de exclusão de dados$/i }));
    expect(section.getByRole("link", { name: "Bia Souza" })).toHaveAttribute("href", "/alunos/s1");
    expect(section.getByRole("link", { name: "Caio Souza" })).toHaveAttribute("href", "/alunos/s2");
    expect(section.getByText(`Pedido em 01/11/2026 · ${label}`)).toBeInTheDocument();
  });

  it("RF-LGP-03 CA7: sem pedido a seção não existe", async () => {
    setup();
    await ready();
    expect(screen.queryByRole("heading", { name: /Pedidos de exclusão/i })).not.toBeInTheDocument();
  });

  it("RF-LGP-03 CA7: com a unidade escolhida no topo a seção continua", async () => {
    localStorage.setItem("ctcore.unitScope.l1", B);
    setup("COORDINATOR", () => HttpResponse.json({ ...oneView, deletionRequests: [pedido] }));
    expect(await screen.findByRole("heading", { name: /^Pedidos de exclusão de dados$/i, level: 2 })).toBeInTheDocument();
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("RF-LGP-03 CA8: seção de pedidos sem violações no axe no tema %s", async (_n, dark) => {
    setDevicePrefersDark(dark);
    const { container } = setup("COORDINATOR", () => HttpResponse.json({ ...allView, deletionRequests: [pedido] }));
    await ready();
    expect(await axeViolations(container)).toEqual([]);
  });
});
