import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { App } from "@/App";
import { SessionProvider, type SessionView } from "@/features/auth/SessionProvider";
import { mockPermissions } from "@/mocks/permissions";
import { queryClient } from "@/lib/queryClient";
import { server } from "@/mocks/server";
import { ThemeProvider } from "@/theme/ThemeProvider";
import { addDays, todayIso } from "./agendaDates";

const session = (role: string): SessionView => ({
  account: { id: "a", email: "x@x.com", name: "X" },
  links: [{ id: "l1", organizationId: "o", organizationName: "Alfa", role, unitIds: [] }],
  activeLinkId: "l1",
  twoFactor: { enabled: false, required: false },
});

let posted: unknown;
function setup(role = "COORDINATOR") {
  queryClient.clear();
  posted = undefined;
  window.innerWidth = 1280;
  window.history.replaceState(null, "", "/agenda");
  server.use(
    http.get("/api/v1/auth/session", () => HttpResponse.json(session(role))),
    http.get("/api/v1/permissions", () => HttpResponse.json({ permissions: mockPermissions(role) })),
    http.get("/api/v1/units/reachable", () => HttpResponse.json({ allUnits: true, units: [{ id: "u1", name: "Centro", shortName: "c" }] })),
    http.get("/api/v1/agenda", () =>
      HttpResponse.json({ units: [{ id: "u1", name: "Centro" }], unit: { id: "u1", name: "Centro" }, teachers: [{ id: "t1", name: "Ana" }], modalities: [{ id: "m1", name: "Judô" }], lessons: [], noClassDays: [], events: [] }),
    ),
    http.post("/api/v1/agenda/events", async ({ request }) => {
      posted = await request.json();
      return HttpResponse.json({ id: "e1", kind: "SEMINAR", unit: { id: "u1", name: "Centro" }, title: "Seminário de raspagens", date: addDays(todayIso(), 2), startsAt: "10:00", endsAt: "11:00", notes: null, canEdit: true, createdBy: null }, { status: 201 });
    }),
  );
  return render(
    <ThemeProvider>
      <MemoryRouter initialEntries={["/agenda"]}>
        <SessionProvider>
          <App />
        </SessionProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
}

// Cada tipo é uma janela própria: sempre buscar a janela de novo depois de trocar o tipo.
const open = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(await screen.findByRole("button", { name: "Novo evento" }));
  return screen.findByRole("dialog", { name: "Novo Evento" });
};

describe("RF-AGE-04 (issue 909): Novo evento", () => {
  it("CA1: a gestão escolhe entre Aula, Seminário, Reunião, Recesso e Outro; não há Exame de faixa", async () => {
    const user = userEvent.setup();
    setup();
    await open(user);
    for (const name of ["Aula", "Seminário", "Reunião", "Recesso", "Outro"]) expect(within(screen.getByRole("dialog")).getByRole("radio", { name })).toBeInTheDocument();
    expect(within(screen.getByRole("dialog")).queryByRole("radio", { name: /exame/i })).toBeNull();
  });

  it("CA2: Seminário grava no formato do contrato e a janela fecha", async () => {
    const user = userEvent.setup();
    setup();
    await open(user);
    await user.click(within(screen.getByRole("dialog")).getByRole("radio", { name: "Seminário" }));
    await user.type(within(screen.getByRole("dialog")).getByLabelText(/^Título/), "Seminário de raspagens");
    fireEvent.change(within(screen.getByRole("dialog")).getByLabelText("Data"), { target: { value: addDays(todayIso(), 2) } });
    await user.type(within(screen.getByRole("dialog")).getByLabelText("Início"), "10:00");
    await user.type(within(screen.getByRole("dialog")).getByLabelText("Término"), "11:00");
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: /^Criar/ }));
    await vi.waitFor(() => expect(posted).toMatchObject({ unitId: "u1", kind: "SEMINAR", title: "Seminário de raspagens", startsAt: "10:00", endsAt: "11:00" }));
    await vi.waitFor(() => expect(screen.queryByRole("dialog", { name: "Novo Evento" })).toBeNull());
  });

  it("CA3: título vazio é recusado sem chamar o servidor", async () => {
    const user = userEvent.setup();
    setup();
    await open(user);
    await user.click(within(screen.getByRole("dialog")).getByRole("radio", { name: "Outro" }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: /^Criar/ }));
    expect(await within(screen.getByRole("dialog")).findByText(/Informe o título/)).toBeInTheDocument();
    expect(posted).toBeUndefined();
  });

  it("CA4: Reunião é só da equipe e não tem Avisar os alunos; Seminário tem", async () => {
    const user = userEvent.setup();
    setup();
    await open(user);
    await user.click(within(screen.getByRole("dialog")).getByRole("radio", { name: "Seminário" }));
    expect(within(screen.getByRole("dialog")).getByRole("switch", { name: /Avisar os Alunos/i })).toBeInTheDocument();
    await user.click(within(screen.getByRole("dialog")).getByRole("radio", { name: "Reunião" }));
    expect(within(screen.getByRole("dialog")).queryByRole("switch", { name: /Avisar os Alunos/i })).toBeNull();
    expect(within(screen.getByRole("dialog")).getByText(/só da equipe/)).toBeInTheDocument();
  });

  it("CA5: Recesso avisa na hora e na véspera, sem a escolha Quando avisar", async () => {
    const user = userEvent.setup();
    setup();
    await open(user);
    await user.click(within(screen.getByRole("dialog")).getByRole("radio", { name: "Recesso" }));
    expect(await within(screen.getByRole("dialog")).findByText(/avisados na hora e de novo na véspera/)).toBeInTheDocument();
    expect(within(screen.getByRole("dialog")).queryByText(/Quando avisar/i)).toBeNull();
  });
});
