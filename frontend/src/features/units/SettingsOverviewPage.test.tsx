import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter, useLocation } from "react-router";
import { App } from "@/App";
import { SessionProvider, type SessionView } from "@/features/auth/SessionProvider";
import { queryClient } from "@/lib/queryClient";
import { mockPermissions } from "@/mocks/permissions";
import { server } from "@/mocks/server";
import { expectTeacherAtHome, portalShellOk } from "@/test/portalShell";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { ThemeProvider } from "@/theme/ThemeProvider";
import type { Overview, OverviewUnit } from "./SettingsOverviewPage";

// RF-ORG-10: Configurações › Visão geral com o MSW de duas unidades.
const A = "00000000-0000-0000-0000-0000000006a1";
const B = "00000000-0000-0000-0000-0000000006a2";
const unit = (id: string, name: string, over: Partial<OverviewUnit> = {}): OverviewUnit => ({
  id, name, shortName: name.toLowerCase(), administratorCount: 1, enrollmentFeeEnabled: true, enrollmentFeeCents: 8000, dueDay: 10, remindersOn: 3,
  directoryEnabled: true, linksOn: 2, portalRequestsOn: 2, trialLimit: 2, teacherPermissionsOn: 2,
  modalities: [{ id: "m1", name: "Jiu-Jitsu" }, { id: "m2", name: "Judô" }], ...over,
});
const coordinatorView: Overview = {
  units: [unit(A, "Tijuca"), unit(B, "Barra", { administratorCount: 0, enrollmentFeeEnabled: false, enrollmentFeeCents: 0, remindersOn: 0, modalities: [] })],
  people: [
    { linkId: "p1", name: "Marcos Leão", role: "COORDINATOR", units: [], twoFactorEnabled: true, lastAccessAt: null },
    { linkId: "p2", name: "Carla Mendes", role: "ADMINISTRATOR", units: [{ id: A, name: "Tijuca" }, { id: B, name: "Barra" }], twoFactorEnabled: false, lastAccessAt: null },
  ],
};
const adminView: Overview = { units: [unit(A, "Tijuca")], people: null };

const session = (role: string): SessionView => ({
  account: { id: "a", email: "x@x.example", name: "X" },
  links: [{ id: "l1", organizationId: "o", organizationName: "Alfa", role, unitIds: [] }],
  activeLinkId: "l1",
  twoFactor: { enabled: false, required: false },
});

function Where() {
  const l = useLocation();
  return <span data-testid="where">{l.pathname + l.search}</span>;
}

function setup(role: string, overview: () => Response | Promise<Response> = () => HttpResponse.json(role === "COORDINATOR" ? coordinatorView : adminView)) {
  server.use(
    http.get("/api/v1/auth/session", () => HttpResponse.json(session(role))),
    portalShellOk, // o Professor usa a moldura do portal (issue 789)
    http.get("/api/v1/permissions", () => HttpResponse.json({ permissions: mockPermissions(role) })),
    http.get("/api/v1/units/reachable", () => HttpResponse.json({ allUnits: role === "COORDINATOR", units: [] })),
    http.get("/api/v1/organization/overview", overview),
  );
  return render(
    <ThemeProvider>
      <MemoryRouter initialEntries={["/configuracoes/visao-geral"]}>
        <SessionProvider>
          <App />
          <Where />
        </SessionProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
}
const main = async () => {
  await screen.findByRole("heading", { name: "Por Unidade", level: 2 });
  return within(screen.getByRole("main"));
};
const unitsTable = () => within(screen.getByRole("region", { name: "Por Unidade" }));

describe("SettingsOverviewPage (RF-ORG-10)", () => {
  it("CA8: Visão geral é o primeiro item de Configurações no menu", async () => {
    setup("COORDINATOR");
    await main();
    const nav = within(screen.getAllByRole("navigation")[0]);
    const settings = nav.getAllByRole("link").map((a) => a.textContent);
    expect(settings.indexOf("Visão Geral")).toBe(settings.indexOf("Organização") - 1);
  });

  it("CA9 e CA10: o quadro por unidade mostra os valores formatados, cada célula leva à aba e a unidade sem Administrador avisa em texto", async () => {
    const user = userEvent.setup();
    setup("COORDINATOR");
    await main();
    const table = unitsTable();
    for (const label of ["Taxa de Matrícula", "Dia de Vencimento", "Lembretes Ligados", "Diretório", "Links Ligados", "Pedidos pelo Portal Ligados", "Limite de Aulas Experimentais", "Permissões do Professor Ligadas", "Modalidades Oferecidas"]) {
      expect(table.getByRole("rowheader", { name: label })).toBeInTheDocument();
    }
    const row = (label: string) => within(table.getByRole("rowheader", { name: label }).closest("tr")!);
    const hrefs = (label: string) => row(label).getAllByRole("link").map((a) => a.getAttribute("href"));
    expect(row("Taxa de Matrícula").getAllByRole("link").map((a) => a.textContent)).toEqual(["R$ 80,00", "Não Cobra"]);
    expect(row("Dia de Vencimento").getAllByRole("link")[0]).toHaveTextContent("Dia 10");
    expect(row("Lembretes Ligados").getAllByRole("link").map((a) => a.textContent)).toEqual(["3 de 4", "0 de 4"]);
    expect(row("Diretório").getAllByRole("link")[0]).toHaveTextContent("Sim");
    expect(row("Links Ligados").getAllByRole("link")[0]).toHaveTextContent("2 de 2");
    expect(row("Pedidos pelo Portal Ligados").getAllByRole("link")[0]).toHaveTextContent("2 de 3");
    expect(row("Limite de Aulas Experimentais").getAllByRole("link")[0]).toHaveTextContent("2");
    expect(row("Permissões do Professor Ligadas").getAllByRole("link")[0]).toHaveTextContent("2 de 5");
    expect(row("Modalidades Oferecidas").getAllByRole("link").map((a) => a.textContent)).toEqual(["Jiu-Jitsu, Judô", "Nenhuma"]);
    const base = `/configuracoes/unidades/${A}?aba=`;
    expect(hrefs("Taxa de Matrícula")[0]).toBe(`${base}payments`);
    expect(hrefs("Dia de Vencimento")[0]).toBe(`${base}payments`);
    for (const label of ["Diretório", "Links Ligados", "Pedidos pelo Portal Ligados", "Limite de Aulas Experimentais"]) expect(hrefs(label)[0]).toBe(`${base}links`);
    expect(hrefs("Permissões do Professor Ligadas")[0]).toBe(`${base}teacher`);
    expect(hrefs("Modalidades Oferecidas")[0]).toBe(`${base}data`);
    // CA10: aviso só na Barra, em texto, com link para Administradores; nada de Mercado Pago, meios de pagamento ou Pix (issue 97).
    const warning = table.getByRole("link", { name: "Sem Administrador" });
    expect(warning).toHaveAttribute("href", "/administradores");
    expect(table.getAllByText("Sem Administrador")).toHaveLength(1);
    expect(screen.queryByText(/Mercado Pago|meios de pagamento|Pix/i)).not.toBeInTheDocument();

    await user.click(row("Lembretes Ligados").getByRole("link", { name: "3 de 4" }));
    expect(screen.getByTestId("where")).toHaveTextContent(`${base}reminders`);
  });

  it("CA11: o quadro por pessoa mostra o Coordenador com Todas e Ligada, e o Administrador com Desligada em texto e Nunca entrou", async () => {
    setup("COORDINATOR");
    await main();
    const people = within(screen.getByRole("region", { name: "Por Pessoa" }));
    const rows = people.getAllByRole("row").slice(1).map((r) => within(r));
    expect(rows[0].getByText("Marcos Leão")).toBeInTheDocument();
    expect(rows[0].getByText("Todas")).toBeInTheDocument();
    expect(rows[0].getByText("Ligada")).toBeInTheDocument();
    expect(rows[0].queryAllByRole("link")).toHaveLength(0);
    expect(rows[1].getByRole("link", { name: "Carla Mendes" })).toHaveAttribute("href", "/administradores");
    expect(rows[1].getByRole("link", { name: "Administrador" })).toHaveAttribute("href", "/administradores");
    expect(rows[1].getByRole("link", { name: "Tijuca, Barra" })).toHaveAttribute("href", "/administradores");
    expect(rows[1].getByRole("link", { name: "Desligada" })).toHaveAttribute("href", "/configuracoes/dados-e-seguranca?aba=duas-etapas");
    expect(rows[1].getAllByText("Nunca Entrou")).toHaveLength(1);
  });

  it("CA12: o Administrador vê só as colunas da unidade dele e não vê o quadro por pessoa", async () => {
    setup("ADMINISTRATOR");
    await main();
    expect(unitsTable().getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["Configuração", "Tijuca"]);
    expect(screen.queryByRole("region", { name: "Por Pessoa" })).not.toBeInTheDocument();
  });

  it("CA13: erro com Tentar de novo e, com a API de volta, os quadros", async () => {
    const user = userEvent.setup();
    let fail = true;
    setup("COORDINATOR", () => (fail ? HttpResponse.json({ code: "INTERNAL_ERROR" }, { status: 500 }) : HttpResponse.json(coordinatorView)));
    const retry = await screen.findByRole("button", { name: "Tentar de Novo" });
    fail = false;
    await user.click(retry);
    await main();
  });

  it("CA13: sem unidade ativa mostra Nenhuma unidade ativa; 403 mostra sem permissão; durante a carga, carregando", async () => {
    const { unmount } = setup("COORDINATOR", () => HttpResponse.json({ units: [], people: [] }));
    expect(await screen.findByText("Nenhuma unidade ativa")).toBeInTheDocument();
    unmount();
    queryClient.clear();
    const second = setup("COORDINATOR", () => HttpResponse.json({ code: "FORBIDDEN" }, { status: 403 }));
    expect(await screen.findByRole("heading", { name: "Você Não Tem Acesso" })).toBeInTheDocument();
    second.unmount();
    queryClient.clear();
    setup("COORDINATOR", () => new Promise<Response>(() => {}));
    await screen.findByRole("heading", { name: "Visão Geral", level: 1 });
    expect(within(screen.getByRole("main")).getAllByRole("status").length).toBeGreaterThan(0);
  });

  it("CA8: o Professor recebe a tela de área indisponível", async () => {
    setup("TEACHER");
    await expectTeacherAtHome();
  });

  it.each([
    ["claro", false, "COORDINATOR"],
    ["escuro", true, "COORDINATOR"],
    ["claro", false, "ADMINISTRATOR"],
    ["escuro", true, "ADMINISTRATOR"],
  ])("CA15: sem violações no axe no tema %s (%s)", async (_n, dark, role) => {
    setDevicePrefersDark(dark);
    const { container } = setup(role as string);
    await main();
    expect(await axeViolations(container)).toEqual([]);
  });
});
