import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { delay, http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { App } from "@/App";
import { SessionProvider, type SessionView } from "@/features/auth/SessionProvider";
import { mockPermissions } from "@/mocks/permissions";
import { queryClient } from "@/lib/queryClient";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDeviceNarrow, setDevicePrefersDark } from "@/test/device";
import { currentLocation, LocationProbe } from "@/test/location";
import { ThemeProvider } from "@/theme/ThemeProvider";
import type { AnnouncementDraft, AnnouncementEditable, AnnouncementTargets } from "./types";

const session: SessionView = {
  account: { id: "a", email: "x@x.com", name: "X" },
  links: [{ id: "l1", organizationId: "o", organizationName: "Alfa", role: "COORDINATOR", unitIds: [] }],
  activeLinkId: "l1",
  twoFactor: { enabled: false, required: false },
};
const targets: AnnouncementTargets = {
  organization: true,
  units: [{ id: "u1", name: "Unidade Centro" }],
  modalities: [{ id: "m1", name: "Jiu-Jitsu", unitId: "u1" }],
  classes: [{ id: "k1", name: "Jiu-Jitsu Adulto", unitId: "u1", modalityId: "m1" }],
};
const saved: AnnouncementEditable = {
  targetKind: "CLASS", unitId: "u1", classId: "k1", modalityId: null, studentIds: null, type: "GENERAL", title: "Seminário", body: "Sábado às 10h.",
  channels: ["PORTAL", "EMAIL"], pinnedUntil: "2099-02-01", sendAt: "2099-01-15T12:00:00Z",
};
const template = { title: "Modelo", body: "Texto do modelo." };
const templates = Object.fromEntries(["CANCELED_CLASS", "EXTRA_CLASS", "TEACHER_CHANGE", "SCHEDULE_CHANGE", "NO_CLASS_DAY", "GENERAL", "OTHER"].map((k) => [k, template]));
const failure = (status: number, code: string, fields: { field: string; message: string }[] = []) => HttpResponse.json({ code, message: "m", fields, traceId: "t" }, { status });

let previews: AnnouncementDraft[];
let puts: AnnouncementDraft[];

type Options = { current?: Partial<AnnouncementEditable>; get?: () => Response | Promise<Response>; put?: () => Response; units?: { id: string; name: string }[] };
function setup({ current, get, put, units = [] }: Options = {}) {
  queryClient.clear();
  previews = [];
  puts = [];
  server.use(
    http.get("/api/v1/auth/session", () => HttpResponse.json(session)),
    http.get("/api/v1/permissions", () => HttpResponse.json({ permissions: mockPermissions("COORDINATOR") })),
    http.get("/api/v1/units/reachable", () => HttpResponse.json({ allUnits: true, units })),
    http.get("/api/v1/announcements/targets", () => HttpResponse.json(targets)),
    http.get("/api/v1/announcements/templates", () => HttpResponse.json({ templates })),
    http.get("/api/v1/announcements/:id", () => get?.() ?? HttpResponse.json({ ...saved, ...current })),
    http.post("/api/v1/announcements/preview", async ({ request }) => {
      previews.push((await request.json()) as AnnouncementDraft);
      return HttpResponse.json({ recipients: 8, students: 8, adults: 6, guardians: 2, portal: 8, email: 7, channels: ["PORTAL"] });
    }),
    http.put("/api/v1/announcements/:id", async ({ request }) => {
      puts.push((await request.json()) as AnnouncementDraft);
      return put?.() ?? HttpResponse.json({ recipients: 8, students: 8, adults: 6, guardians: 2, portal: 8, email: 7, channels: ["PORTAL"] });
    }),
    http.get("/api/v1/announcements", () => HttpResponse.json({ items: [], page: 1, size: 25, total: 0 })),
  );
  return render(
    <ThemeProvider>
      <MemoryRouter initialEntries={["/operacao/comunicados/a9/editar"]}>
        <LocationProbe />
        <SessionProvider>
          <App />
        </SessionProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
}

const title = () => screen.findByRole("textbox", { name: "Título" });
const save = () => screen.getByRole("button", { name: /^Salvar$/ });
const combo = (name: string) => screen.getByRole("combobox", { name });
const sendAt = () => screen.getByLabelText("Data e Hora do Envio") as HTMLInputElement;

afterEach(() => setDeviceNarrow(false));

describe("EditAnnouncementPage (RN-COM-06, issue 1112)", () => {
  it.each([false, true])("CA4: abre na moldura com os dados gravados (celular: %s)", async (narrow) => {
    setDeviceNarrow(narrow);
    setup();
    expect(await title()).toHaveValue("Seminário");
    expect(screen.getByRole("heading", { name: "Editar Comunicado", level: 1 })).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: /^Menu Principal$/i, hidden: true })).toBeInTheDocument();
    expect(combo("Unidade")).toHaveValue("u1");
    expect(combo("Modalidade")).toHaveValue("m1");
    expect(combo("Turma")).toHaveValue("k1");
    expect(screen.getByDisplayValue("Sábado às 10h.")).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: /E-mail/ })).toBeChecked();
    expect(screen.getByDisplayValue("2099-02-01")).toBeInTheDocument();
    expect(sendAt().value).toMatch(/^2099-01-15T\d{2}:00$/);
    expect(screen.queryByText("Quando Enviar")).toBeNull();
  });

  it("CA5: salva a representação inteira, mantém o horário não tocado, avisa e volta à lista", async () => {
    const user = userEvent.setup();
    setup();
    await user.type(await title(), " de raspagens");
    await user.click(save());
    expect(await screen.findByText("Comunicado alterado.")).toBeInTheDocument();
    expect(puts).toEqual([
      { targetKind: "CLASS", classId: "k1", type: "GENERAL", title: "Seminário de raspagens", body: "Sábado às 10h.", channels: ["PORTAL", "EMAIL"], pinnedUntil: "2099-02-01", sendAt: saved.sendAt },
    ]);
    await waitFor(() => expect(currentLocation().pathname).toBe("/operacao/comunicados"));
  });

  it.each(["", "2000-01-01T10:00"])("CA6: data e hora \"%s\" fica no campo e não grava", async (value) => {
    const user = userEvent.setup();
    setup();
    await title();
    await user.clear(sendAt());
    if (value) await user.type(sendAt(), value);
    await user.click(save());
    expect(await screen.findByText("Escolha uma data e hora futuras.")).toBeInTheDocument();
    expect(puts).toHaveLength(0);
  });

  it.each([
    [failure(409, "ANNOUNCEMENT_ALREADY_SENT"), "Este comunicado já foi enviado e não pode ser editado."],
    [failure(409, "ANNOUNCEMENT_DAILY_LIMIT"), /já atingiu o limite de 20 comunicados/],
    [failure(403, "FORBIDDEN"), "Você não pode enviar comunicado para este destino."],
    [failure(400, "VALIDATION_ERROR", [{ field: "title", message: "x" }]), "Informe o título, de 1 a 120 caracteres."],
  ])("CA6: a recusa aparece na tela e o digitado fica (%#)", async (response, message) => {
    const user = userEvent.setup();
    setup({ put: () => response.clone() as Response });
    await user.type(await title(), "!");
    await user.click(save());
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(await title()).toHaveValue("Seminário!");
  });

  it("CA6: com uma unidade na barra, o limite diário manda escolher outro dia", async () => {
    const user = userEvent.setup();
    setup({ units: [{ id: "u1", name: "Unidade Centro" }], put: () => failure(409, "ANNOUNCEMENT_DAILY_LIMIT") });
    await user.type(await title(), "!");
    await user.click(save());
    expect(await screen.findByText(/Escolha outro dia/)).toBeInTheDocument();
    expect(screen.queryByText(/Limite de 20 comunicados hoje/)).toBeNull();
  });

  it("CA7: destino que não é mais oferecido abre vazio, com aviso, e não salva até escolher", async () => {
    const user = userEvent.setup();
    setup({ current: { classId: "desativada" } });
    await title();
    expect(screen.getByText(/O destino deste comunicado não está mais disponível/)).toBeInTheDocument();
    expect(combo("Unidade")).toHaveValue("");
    expect(save()).toBeDisabled();
    await user.selectOptions(combo("Unidade"), "u1");
    expect(save()).toBeEnabled();
    expect(screen.queryByText(/não está mais disponível/)).toBeNull();
  });

  it("CA8: alunos selecionados mostram a quantidade e a unidade, sem cascata, e vão iguais no PUT", async () => {
    const user = userEvent.setup();
    setup({ current: { targetKind: "STUDENTS", classId: null, studentIds: ["s1", "s2"] } });
    await title();
    expect(screen.getByText("2 alunos selecionados")).toBeInTheDocument();
    expect(screen.getByText("Unidade Centro")).toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: "Unidade" })).toBeNull();
    await user.click(save());
    await waitFor(() => expect(puts).toHaveLength(1));
    expect(puts[0]).toMatchObject({ targetKind: "STUDENTS", unitId: "u1", studentIds: ["s1", "s2"] });
  });

  it("CA9: a prévia segue o destino e o e-mail escolhidos", async () => {
    const user = userEvent.setup();
    setup();
    await title();
    await waitFor(() => expect(previews.at(-1)).toEqual({ targetKind: "CLASS", classId: "k1", channels: ["PORTAL", "EMAIL"] }));
    await user.click(screen.getByRole("checkbox", { name: /E-mail/ }));
    await user.selectOptions(combo("Turma"), "");
    await waitFor(() => expect(previews.at(-1)).toEqual({ targetKind: "MODALITY", modalityId: "m1", unitId: "u1", channels: ["PORTAL"] }));
  });

  it("CA10: carregando e erro com Tentar de novo", async () => {
    setup({ get: async () => (await delay(50), failure(500, "INTERNAL_ERROR")) });
    expect(await screen.findByRole("status")).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: /Tentar de novo/i })).toBeInTheDocument();
  });

  it.each([
    [403, "FORBIDDEN", "Você Não Tem Acesso"],
    [404, "NOT_FOUND", "Comunicado Não Encontrado"],
    [409, "ANNOUNCEMENT_ALREADY_SENT", "Comunicado Já Enviado"],
    [409, "CONFLICT", "Aviso de Dia sem Aula"],
  ])("CA10: %i %s explica e deixa voltar", async (status, code, text) => {
    setup({ get: () => failure(status, code) });
    expect((await screen.findAllByText(text)).length).toBeGreaterThan(0);
    expect(screen.getByRole("link", { name: "Voltar aos Comunicados" })).toHaveAttribute("href", "/operacao/comunicados");
  });

  it.each([false, true])("CA10: sem violação do axe (tema escuro: %s)", async (dark) => {
    setDevicePrefersDark(dark);
    const { container } = setup();
    await title();
    expect(await axeViolations(container)).toEqual([]);
  });
});
