import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { App } from "@/App";
import { SessionProvider, type SessionView } from "@/features/auth/SessionProvider";
import { mockPermissions } from "@/mocks/permissions";
import { queryClient } from "@/lib/queryClient";
import { server } from "@/mocks/server";
import { portalShellOk } from "@/test/portalShell";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { ThemeProvider } from "@/theme/ThemeProvider";
import type { StudentBirthday } from "./types";

type Role = SessionView["links"][number]["role"];
const session = (role: Role): SessionView => ({
  account: { id: "a", email: "x@x.com", name: "X" },
  links: [{ id: "l1", organizationId: "o", organizationName: "Alfa", role, unitIds: [] }],
  activeLinkId: "l1",
  twoFactor: { enabled: false, required: false },
});
const adult: StudentBirthday = {
  id: "s1", name: "Ana Souza", photoUrl: null, age: 35, ageRange: { id: "r1", name: "Adulto" }, registeredUnit: { id: "u1", name: "Centro" },
};
const minor: StudentBirthday = {
  id: "s2", name: "Pedro Lima", photoUrl: null, age: 10, ageRange: { id: "r2", name: "Infantil" }, registeredUnit: { id: "u1", name: "Centro" },
};

function setup(role: Role, birthdays: () => Response | Promise<Response>) {
  queryClient.clear(); // cada abertura nova começa sem dado guardado
  server.use(
    http.get("/api/v1/auth/session", () => HttpResponse.json(session(role))),
    // Professor usa a moldura do portal (issue 789).
    portalShellOk,
    http.get("/api/v1/permissions", () => HttpResponse.json({ permissions: mockPermissions(role as "COORDINATOR") })),
    http.get("/api/v1/units/reachable", () => HttpResponse.json({ allUnits: false, units: [{ id: "u1", name: "Centro", shortName: "centro" }] })),
    http.get("/api/v1/home/administrator", () => HttpResponse.json({ activeStudents: 1, receivedCents: 0, overdueCents: 0, overdueCount: 0, units: [{ id: "u1", name: "Centro" }], lessonsToday: [] })),
    // Sem caso de pagamento no Início (issue 922): o único erro na tela é o do cartão testado.
    http.get("/api/v1/billing/payment-cases", () => HttpResponse.json({ items: [] })),
    http.get("/api/v1/students/birthdays", birthdays),
  );
  return render(
    <ThemeProvider>
      <MemoryRouter initialEntries={["/"]}>
        <SessionProvider>
          <App />
        </SessionProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
}

describe("cartão Aniversariantes de hoje (RF-ALU-06)", () => {
  beforeEach(() => localStorage.clear());

  it("CA7: nome, idade e faixa; sem botão de conversa (RNF-42)", async () => {
    setup("ADMINISTRATOR", () => HttpResponse.json([adult, minor]));
    expect(await screen.findByText("Ana Souza")).toBeInTheDocument();
    expect(screen.getAllByText("35 anos · Adulto")).toHaveLength(1);
    expect(screen.getAllByText("AS")).toHaveLength(1);
    expect(screen.queryByRole("link", { name: /WhatsApp/ })).toBeNull();
  });

  it("CA8: Professor vê a linha (issue 955); Coordenador não vê o cartão", async () => {
    const { unmount } = setup("TEACHER", () => HttpResponse.json([minor]));
    expect(await screen.findByText("Aniversariantes de hoje: Pedro Lima (10 anos)")).toBeInTheDocument();
    unmount();
    setup("COORDINATOR", () => HttpResponse.json([]));
    await screen.findByRole("heading", { level: 1 });
    expect(screen.queryByRole("heading", { name: /^Aniversariantes de Hoje$/i })).toBeNull();
  });

  it("CA9: erro com Tentar de novo, vazio e sem permissão", async () => {
    const user = userEvent.setup();
    let fail = true;
    const { unmount } = setup("ADMINISTRATOR", () => (fail ? HttpResponse.json({ code: "X" }, { status: 500 }) : HttpResponse.json([])));
    expect(await screen.findByRole("button", { name: /^Tentar de Novo$/i })).toBeInTheDocument();
    fail = false;
    await user.click(screen.getByRole("button", { name: /^Tentar de Novo$/i }));
    expect(await screen.findByText("Ninguém Faz Aniversário Hoje")).toBeInTheDocument();
    unmount();
    setup("ADMINISTRATOR", () => HttpResponse.json({ code: "FORBIDDEN" }, { status: 403 }));
    expect(await screen.findByText("Você Não Tem Acesso")).toBeInTheDocument();
  });

  it("CA9: mostra o carregamento enquanto espera", async () => {
    setup("ADMINISTRATOR", () => new Promise<Response>(() => undefined));
    await waitFor(() => expect(screen.getAllByText("Carregando…").length).toBeGreaterThan(0));
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("CA9: a 360 px não tem violações no axe no tema %s", async (_n, dark) => {
    setDevicePrefersDark(dark);
    window.innerWidth = 360;
    setup("ADMINISTRATOR", () => HttpResponse.json([adult, minor]));
    await screen.findByText("Pedro Lima");
    expect(await axeViolations(document.body)).toEqual([]);
  });
});
