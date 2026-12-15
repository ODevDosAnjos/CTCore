import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { delay, http, HttpResponse } from "msw";
import { MemoryRouter, useLocation } from "react-router";
import { App } from "@/App";
import { ThemeProvider } from "@/theme/ThemeProvider";
import { SessionProvider } from "@/features/auth/SessionProvider";
import { queryClient } from "@/lib/queryClient";
import { mockPermissions } from "@/mocks/permissions";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { check, openFilters } from "@/test/filters";

const belt = (name: string, color: string, degree: number) => ({ name, color, secondaryColor: null, degree });
const row = (over: Record<string, unknown> = {}) => ({
  id: "g1",
  student: { id: "s1", name: "Aluno Adulto Fictício" },
  unit: { id: "u1", name: "Centro" },
  modality: { id: "m1", name: "Jiu-Jitsu" },
  trainingClass: { id: "c1", name: "Adulto Noite" },
  previous: belt("Azul", "#0000CD", 1),
  current: belt("Azul", "#0000CD", 2),
  achievedOn: "2026-09-12",
  registeredBy: "Carla Mendes",
  ...over,
});
const options = {
  modalities: [
    { id: "m1", name: "Jiu-Jitsu", levels: [{ id: "l1", name: "Azul" }] },
    { id: "m2", name: "Judô", levels: [{ id: "l2", name: "Azul" }] },
  ],
  classes: [{ id: "c1", name: "Adulto Noite", modalityId: "m1" }],
};
const list = (items: unknown[]) => ({ items, page: 1, size: 25, total: items.length, summary: { graduations: items.length, degrees: 1, beltChanges: 0 } });

let requests: URLSearchParams[] = [];
function Address() {
  const l = useLocation();
  return <output data-testid="address">{l.pathname + l.search}</output>;
}

const address = () => screen.getByTestId("address").textContent;

function setup({ path = "/graduacao", items = [row()] as unknown[], status = 200, role = "COORDINATOR" } = {}) {
  queryClient.clear();
  requests = [];
  server.use(
    http.get("/api/v1/auth/session", () =>
      HttpResponse.json({
        account: { id: "a1", email: "ana@exemplo.com", name: "Ana" },
        twoFactor: { enabled: true, required: false },
        links: [{ id: "l1", organizationId: "o1", organizationName: "Academia Alfa", role, unitIds: [], unitNames: ["Centro"], startsOn: "2026-01-10", studentNames: [], lastAccessAt: null }],
        activeLinkId: "l1",
      }),
    ),
    http.get("/api/v1/permissions", () => HttpResponse.json({ permissions: mockPermissions(role) })),
    http.get("/api/v1/units/reachable", () => HttpResponse.json({ allUnits: true, units: [{ id: "u1", name: "Unidade Centro", shortName: "Centro" }, { id: "u2", name: "Unidade Norte", shortName: "Norte" }] })),
    http.get("/api/v1/graduations/options", () => HttpResponse.json(options)),
    http.get("/api/v1/graduations", async ({ request }) => {
      if (status === 0) await delay("infinite");
      requests.push(new URL(request.url).searchParams);
      return status === 200 ? HttpResponse.json(list(items)) : new HttpResponse(null, { status });
    }),
  );
  return render(
    <ThemeProvider>
      <MemoryRouter initialEntries={[path]}>
        <SessionProvider>
          <App />
          <Address />
        </SessionProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
}

describe("Operação › Graduações (RF-GRA-01)", () => {
  it("CA1, CA5, CA12: linha com os campos, resumo e menu", async () => {
    setup({ items: [row(), row({ id: "g2", previous: null, registeredBy: null })] });
    const table = await screen.findByRole("table");
    const [, first, second] = within(table).getAllByRole("row");
    for (const text of ["Aluno Adulto Fictício", "Centro", "Jiu-Jitsu", "Adulto Noite", "Azul · 1 grau", "Azul · 2 graus", "12/09/2026", "Carla Mendes"]) {
      expect(first).toHaveTextContent(text);
    }
    expect(within(second).getAllByText("—")).toHaveLength(2);
    const summary = screen.getByLabelText("Totais da lista");
    for (const text of ["Graduações2", "Novos graus1", "Trocas de faixa0"]) expect(summary).toHaveTextContent(text);
    expect(screen.getAllByRole("link", { name: "Graduações" }).length).toBeGreaterThan(0);
  });

  it("CA1: linha sem matrícula nem data (nulos do contrato) mostra travessão", async () => {
    setup({ items: [row({ unit: null, trainingClass: null, achievedOn: null })] });
    const [, first] = within(await screen.findByRole("table")).getAllByRole("row");
    expect(within(first).getAllByText("—")).toHaveLength(3);
  });

  it("CA12: filtros no endereço e no pedido; nível traz o nome da modalidade quando há mais de uma", async () => {
    const user = userEvent.setup();
    setup({ path: "/graduacao?q=aluno&from=2026-09-01&to=2026-09-30" });
    await screen.findByRole("table");
    expect(requests.at(-1)!.get("q")).toBe("aluno");
    expect(requests.at(-1)!.get("from")).toBe("2026-09-01");
    const dialog = await openFilters(user);
    expect(within(dialog).getByRole("checkbox", { name: "Azul (Judô)" })).toBeInTheDocument();
    await check(user, dialog, "Modalidade", "Jiu-Jitsu");
    await waitFor(() => expect(requests.at(-1)!.get("modalityId")).toBe("m1"));
    expect(address()).toContain("modalityId=m1");
    expect(within(dialog).getByRole("checkbox", { name: "Azul" })).toBeInTheDocument();
  });

  it("CA12: segue a unidade escolhida e não mostra a coluna Unidade; a linha abre a ficha", async () => {
    const user = userEvent.setup();
    localStorage.setItem("ctcore.unitScope.l1", "u1");
    setup();
    const table = await screen.findByRole("table");
    await waitFor(() => expect(requests.at(-1)!.get("unitId")).toBe("u1"));
    expect(within(table).queryByRole("columnheader", { name: "Unidade" })).not.toBeInTheDocument();
    await user.click(within(await screen.findByRole("table")).getByText("Adulto Noite"));
    expect(address()).toBe("/alunos/s1");
    localStorage.clear();
  });

  it("CA12: carregando", async () => {
    setup({ status: 0 });
    expect(await screen.findByRole("heading", { name: "Graduações" })).toBeInTheDocument();
    expect(await screen.findByText("Carregando…")).toBeInTheDocument();
  });

  it("CA12: vazio", async () => {
    setup({ items: [] });
    expect(await screen.findByText("Nenhuma Graduação Registrada")).toBeInTheDocument();
  });

  it.each([
    [500, /Tentar/],
    [403, /Você Não Tem Acesso/],
  ])("CA12: resposta %i mostra o estado próprio", async (status, text) => {
    setup({ status });
    expect((await screen.findAllByText(text, {}, { timeout: 5000 })).length).toBeGreaterThan(0);
  });

  it.each([false, true])("CA12: axe sem violação (escuro: %s)", async (dark) => {
    setDevicePrefersDark(dark);
    const { container } = setup();
    await screen.findByRole("table");
    expect(await axeViolations(container)).toEqual([]);
  });
});
