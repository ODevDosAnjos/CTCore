import { render, screen, within } from "@testing-library/react";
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
const event = { id: "e1", kind: "SEMINAR", unit: { id: "u1", name: "Centro" }, title: "Seminário de raspagens", date: addDays(todayIso(), 2), startsAt: "10:00", endsAt: "11:00", notes: "Traga o kimono.", canEdit: true, createdBy: null };

let deleted = false;
function setup(path: string, opts: { status?: number; canEdit?: boolean } = {}) {
  queryClient.clear();
  deleted = false;
  window.innerWidth = 1280;
  window.history.replaceState(null, "", path);
  server.use(
    http.get("/api/v1/auth/session", () => HttpResponse.json(session("COORDINATOR"))),
    http.get("/api/v1/permissions", () => HttpResponse.json({ permissions: mockPermissions("COORDINATOR") })),
    http.get("/api/v1/units/reachable", () => HttpResponse.json({ allUnits: true, units: [{ id: "u1", name: "Centro", shortName: "c" }] })),
    http.get("/api/v1/agenda", () => HttpResponse.json({ units: [{ id: "u1", name: "Centro" }], unit: { id: "u1", name: "Centro" }, teachers: [], modalities: [], lessons: [], noClassDays: [], events: [event] })),
    http.get("/api/v1/agenda/events/e1", () => (opts.status ? HttpResponse.json({ code: "X" }, { status: opts.status }) : HttpResponse.json({ ...event, canEdit: opts.canEdit ?? true }))),
    http.delete("/api/v1/agenda/events/e1", () => {
      deleted = true;
      return new HttpResponse(null, { status: 204 });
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

describe("Painel do evento (issue 909)", () => {
  it("abre dentro da Agenda, mostra o evento e apaga com confirmação", async () => {
    const user = userEvent.setup();
    setup("/agenda/eventos/e1");
    expect(await screen.findByText("Traga o kimono.")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Agenda", hidden: true })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^Ações de / }));
    await user.click(await screen.findByRole("menuitem", { name: /^Apagar$/ }));
    const confirm = await screen.findByRole("dialog", { name: "Apagar Evento" });
    await user.click(within(confirm).getByRole("button", { name: "Apagar" }));
    await vi.waitFor(() => expect(deleted).toBe(true));
  });

  it("sem permissão de edição não mostra Editar nem Apagar", async () => {
    setup("/agenda/eventos/e1", { canEdit: false });
    await screen.findByText("Traga o kimono.");
    expect(screen.queryByRole("button", { name: /^Ações de / })).toBeNull();
    expect(screen.queryByRole("menuitem")).toBeNull();
  });

  it("evento inexistente (404) mostra o estado vazio", async () => {
    setup("/agenda/eventos/e1", { status: 404 });
    expect(await screen.findByText("Evento Não Encontrado")).toBeInTheDocument();
  });
});
