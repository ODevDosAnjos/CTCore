import { createEvent, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { delay, http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { App } from "@/App";
import { SessionProvider, type SessionView } from "@/features/auth/SessionProvider";
import { mockPermissions } from "@/mocks/permissions";
import { server } from "@/mocks/server";
import { portalShellOk } from "@/test/portalShell";
import { axeViolations } from "@/test/axe";
import { setDeviceNarrow, setDevicePrefersDark } from "@/test/device";
import { ThemeProvider } from "@/theme/ThemeProvider";
import type { AnnouncementDraft, AnnouncementTargets } from "./types";

const session = (role: string): SessionView => ({
  account: { id: "a", email: "x@x.com", name: "X" },
  links: [{ id: "l1", organizationId: "o", organizationName: "Alfa", role, unitIds: [] }],
  activeLinkId: "l1",
  twoFactor: { enabled: false, required: false },
});
const full: AnnouncementTargets = {
  organization: true,
  units: [{ id: "u1", name: "Unidade Centro" }],
  modalities: [{ id: "m1", name: "Jiu-Jitsu", unitId: "u1" }],
  classes: [
    { id: "k1", name: "Jiu-Jitsu Adulto", unitId: "u1", modalityId: "m1", groupLink: "https://chat.example.com/jj" },
    { id: "k2", name: "Judô Infantil", unitId: "u1", modalityId: "m2", groupLink: null },
  ],
};
const teacher: AnnouncementTargets = { organization: false, units: [], modalities: [], classes: [full.classes[0]] };
const preview = (recipients: number, whatsapp: unknown = null) => HttpResponse.json({ recipients, students: recipients, adults: recipients - 2, guardians: 2, portal: recipients, email: recipients - 1, whatsapp, channels: ["PORTAL"] });
const failure = (status: number, code: string, fields: { field: string; message: string }[] = []) => HttpResponse.json({ code, message: "m", fields, traceId: "t" }, { status });

const platform = {
  CANCELED_CLASS: { title: "Aula Cancelada", body: "A aula de {turma} do dia {data}, às {horario}, foi cancelada. Avisaremos quando houver reposição." },
  TEACHER_CHANGE: { title: "Troca de Professor", body: "A aula de {turma} terá outro professor a partir de {data}." },
  SCHEDULE_CHANGE: { title: "Mudança de Horário", body: "A aula de {turma} muda de horário a partir de {data}. O novo horário é {horario}." },
  NO_CLASS_DAY: { title: "Recesso", body: "Não haverá aula em {periodo}: {motivo}." },
  GENERAL: { title: "Aviso Geral", body: "" },
  EXTRA_CLASS: { title: "Aula Avulsa", body: "Teremos uma aula avulsa de {turma} no dia {data}, às {horario}." },
  OTHER: { title: "", body: "" },
};

let previews: AnnouncementDraft[];
let creates: AnnouncementDraft[];

type Options = { role?: string; templates?: typeof platform; targets?: AnnouncementTargets; targetsResponse?: () => Response; create?: () => Response; path?: string; daily?: number; orgUsed?: number };
function setup({ role = "COORDINATOR", templates = platform, targets = full, targetsResponse, create, path = "/operacao/comunicados/novo", daily, orgUsed }: Options = {}) {
  previews = [];
  creates = [];
  window.history.replaceState(null, "", path);
  server.use(
    http.get("/api/v1/auth/session", () => HttpResponse.json(session(role))),
    // Professor usa a moldura do portal (issue 789).
    portalShellOk,
    http.get("/api/v1/permissions", () => HttpResponse.json({ permissions: mockPermissions(role as never) })),
    http.get("/api/v1/units/reachable", () => HttpResponse.json(daily === undefined ? { allUnits: true, units: [] } : { allUnits: false, units: [{ id: "u1", name: "Tijuca", shortName: "Tij" }] })),
    http.get("/api/v1/announcements/daily-limit", () => HttpResponse.json({ unit: { id: "u1", name: "Tijuca", used: daily ?? 0, limit: 20 }, organization: orgUsed === undefined ? null : { used: orgUsed, limit: 20 } })),
    http.get("/api/v1/announcements/targets", () => targetsResponse?.() ?? HttpResponse.json(targets)),
    http.get("/api/v1/announcements/templates", () => HttpResponse.json({ templates })),
    http.post("/api/v1/announcements/preview", async ({ request }) => {
      const draft = (await request.json()) as AnnouncementDraft;
      previews.push(draft);
      return preview(draft.targetKind === "CLASS" ? 8 : 25, draft.channels.includes("WHATSAPP") ? { mode: "GROUP", groupLink: "https://chat.example.com/jj" } : null);
    }),
    http.post("/api/v1/announcements", async ({ request }) => {
      creates.push((await request.json()) as AnnouncementDraft);
      return create?.() ?? HttpResponse.json({ id: "n1", status: "SENT", recipients: 8 }, { status: 201 });
    }),
    http.get("/api/v1/announcements", () => HttpResponse.json({ items: [], page: 1, size: 25, total: 0 })),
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

const ready = () => screen.findByRole("heading", { name: /^Novo Comunicado$/i, level: 1 });
const field = (name: string) => screen.getByRole("combobox", { name });
const optionNames = (name: string) => within(field(name)).getAllByRole("option").map((o) => o.textContent);
const fields = () => screen.getAllByRole("combobox").map((c) => c.id).filter((id) => id.startsWith("ann-")).filter((id) => ["ann-unit", "ann-modality", "ann-class"].includes(id));

describe("NewAnnouncementPage (RF-COM-02)", () => {
  it("CA4 (#720): só o título; o subtítulo da contagem aparece quando faltam 5 ou menos", async () => {
    const { unmount } = setup({ daily: 3 });
    await ready();
    await screen.findByRole("combobox", { name: /^Unidade$/i });
    expect(screen.queryByText(/comunicados hoje/)).toBeNull();
    expect(screen.queryByText(/Escolha para quem o aviso vai/)).toBeNull();
    expect(screen.queryByText(/Unidade Tijuca/)).toBeNull();
    unmount();
    setup({ daily: 16 });
    await ready();
    expect(await screen.findByText("16 de 20 comunicados hoje")).toBeInTheDocument();
  });


  it("CA1, CA5, CA9: Unidade › Modalidade › Turma só com o próprio nome; o Professor vê só Turma, com as turmas dele", async () => {
    const user = userEvent.setup();
    const { unmount } = setup();
    await ready();
    await screen.findByRole("combobox", { name: /^Unidade$/i });
    expect(fields()).toEqual(["ann-unit"]);
    expect(optionNames("Unidade")).toEqual(["Escolha a Unidade", "Organização Inteira", "Unidade Centro"]);
    await user.selectOptions(field("Unidade"), "Unidade Centro");
    expect(fields()).toEqual(["ann-unit", "ann-modality", "ann-class"]);
    expect(optionNames("Modalidade")).toEqual(["Todas as Modalidades", "Jiu-Jitsu"]);
    expect(optionNames("Turma")).toEqual(["Todas as Turmas", "Jiu-Jitsu Adulto", "Judô Infantil"]);
    await waitFor(() => expect(previews.at(-1)).toMatchObject({ targetKind: "UNIT", unitId: "u1" }));
    await user.selectOptions(field("Modalidade"), "Jiu-Jitsu");
    expect(optionNames("Turma")).toEqual(["Todas as Turmas", "Jiu-Jitsu Adulto"]);
    await waitFor(() => expect(previews.at(-1)).toMatchObject({ targetKind: "MODALITY", modalityId: "m1", unitId: "u1" }));
    await user.selectOptions(field("Turma"), "Jiu-Jitsu Adulto");
    await waitFor(() => expect(previews.at(-1)).toMatchObject({ targetKind: "CLASS", classId: "k1" }));
    expect(await screen.findByText("Vai para 8 alunos de Jiu-Jitsu, turma Jiu-Jitsu Adulto, Unidade Centro")).toBeInTheDocument();
    await user.selectOptions(field("Unidade"), "Organização Inteira");
    expect(fields()).toEqual(["ann-unit"]);
    unmount();
    setup({ role: "TEACHER", targets: teacher });
    await ready();
    await screen.findByRole("combobox", { name: /^Turma$/i });
    expect(fields()).toEqual(["ann-class"]);
    expect(optionNames("Turma")).toEqual(["Escolha a Turma", "Jiu-Jitsu Adulto"]);
  });

  it("CA4: o Professor escolhe só a turma; sem ela, Enviar fica desabilitado, e o envio é CLASS", async () => {
    const user = userEvent.setup();
    setup({ role: "TEACHER", targets: teacher });
    await ready();
    await screen.findByRole("combobox", { name: /^Turma$/i });
    expect(screen.getByRole("button", { name: /^Enviar comunicado$/i })).toBeDisabled();
    await user.selectOptions(field("Turma"), "Jiu-Jitsu Adulto");
    expect(await screen.findByText("Vai para 8 alunos da turma Jiu-Jitsu Adulto")).toBeInTheDocument();
    await user.type(screen.getByLabelText("Título"), "Aviso");
    await user.type(screen.getByLabelText("Texto"), "Corpo");
    await user.click(screen.getByRole("button", { name: /^Enviar comunicado$/i }));
    await waitFor(() => expect(creates).toHaveLength(1));
    expect(creates[0]).toMatchObject({ targetKind: "CLASS", classId: "k1" });
  });

  it("CA6: a frase só unidade, com 1 aluno, contando e com erro", async () => {
    const user = userEvent.setup();
    setup();
    await ready();
    await user.selectOptions(await screen.findByRole("combobox", { name: /^Unidade$/i }), "Unidade Centro");
    expect(await screen.findByText("Vai para 25 alunos de Unidade Centro")).toBeInTheDocument();
    server.use(http.post("/api/v1/announcements/preview", async () => { await delay(100); return HttpResponse.json({ recipients: 1, students: 1, adults: 1, guardians: 0, portal: 1, email: 1, whatsapp: null, channels: ["PORTAL"] }); }));
    await user.selectOptions(field("Modalidade"), "Jiu-Jitsu");
    expect(screen.getByText("Contando…")).toBeInTheDocument();
    expect(await screen.findByText("Vai para 1 aluno de Jiu-Jitsu, Unidade Centro")).toBeInTheDocument();
    server.use(http.post("/api/v1/announcements/preview", () => failure(500, "ERROR")));
    await user.selectOptions(field("Modalidade"), "Todas as Modalidades");
    expect(await screen.findAllByText(/Não foi possível contar os destinatários/)).not.toHaveLength(0);
  });

  it("Issue 658 CA7, CA2: Organização inteira é um destino da própria tela; a prévia, o envio e a contagem do cabeçalho são os da organização", async () => {
    const user = userEvent.setup();
    setup({ daily: 3, orgUsed: 17 });
    await ready();
    await screen.findByRole("combobox", { name: /^Unidade$/i });
    expect(screen.queryByText(/comunicados hoje/)).toBeNull();
    await user.selectOptions(field("Unidade"), "Organização Inteira");
    expect(field("Unidade")).toHaveValue("ORGANIZATION");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(fields()).toEqual(["ann-unit"]);
    expect(await screen.findByText("Vai para 25 alunos da organização inteira")).toBeInTheDocument();
    expect(await screen.findByText("17 de 20 comunicados hoje")).toBeInTheDocument();
    await waitFor(() => expect(previews.at(-1)).toMatchObject({ targetKind: "ORGANIZATION" }));
    await user.type(screen.getByLabelText("Título"), "Recesso");
    await user.type(screen.getByLabelText("Texto"), "Sem aula.");
    await user.click(screen.getByRole("button", { name: /^Enviar comunicado$/i }));
    await waitFor(() => expect(creates).toHaveLength(1));
    expect(creates[0]).toMatchObject({ targetKind: "ORGANIZATION" });
    expect(creates[0]).not.toHaveProperty("unitId");
  });

  it("Issue 658 CA8: o Administrador não vê Organização inteira", async () => {
    setup({ role: "ADMINISTRATOR", targets: { ...full, organization: false } });
    await ready();
    await screen.findByRole("combobox", { name: /^Unidade$/i });
    // D2: uma só unidade possível já vem escolhida; trocar a unidade limpa Modalidade e Turma.
    expect(optionNames("Unidade")).toEqual(["Escolha a Unidade", "Unidade Centro"]);
    expect(field("Unidade")).toHaveValue("u1");
    expect(screen.queryByText(/Organização Inteira/)).toBeNull();
  });

  it("CA5, CA9: no celular a cascata é a mesma, com os nomes puros e Organização inteira na lista de Unidade", async () => {
    setDeviceNarrow(true);
    try {
      const user = userEvent.setup();
      setup();
      const select = await screen.findByRole("combobox", { name: /^Unidade$/i });
      expect(within(select).getByRole("option", { name: /^Organização inteira$/i })).toBeInTheDocument();
      await user.selectOptions(select, "Unidade Centro");
      expect(optionNames("Modalidade")).toEqual(["Todas as Modalidades", "Jiu-Jitsu"]);
      for (const o of screen.getAllByRole("option")) expect(o.textContent).not.toContain(" · ");
      await user.selectOptions(select, "Organização Inteira");
      expect(select).toHaveValue("ORGANIZATION");
      await waitFor(() => expect(previews.at(-1)).toMatchObject({ targetKind: "ORGANIZATION" }));
      expect(screen.queryByRole("dialog")).toBeNull();
    } finally {
      setDeviceNarrow(false);
    }
  });

  it("Issue 658 CA10: Aula avulsa vem pronta com turma, data e horário e editável; Outro começa vazio e o 400 do título vazio aparece no campo", async () => {
    const user = userEvent.setup();
    setup({ path: "/operacao/comunicados/novo?classId=k1&date=2026-11-03&time=19:00", create: () => failure(400, "VALIDATION_ERROR", [{ field: "title", message: "x" }]) });
    await ready();
    await screen.findByRole("combobox", { name: /^Unidade$/i });
    const chips = within(screen.getByRole("group", { name: /^Tipo$/i })).getAllByRole("radio").map((r) => r.closest("label")?.textContent);
    expect(chips).toEqual(["Aula Cancelada", "Aula Avulsa", "Troca de Professor", "Alteração de Horário", "Recesso", "Aviso Geral", "Outro"]);
    await user.click(screen.getByRole("radio", { name: /^Aula avulsa$/i }));
    expect(screen.getByLabelText("Título")).toHaveValue("Aula Avulsa");
    expect(screen.getByLabelText("Texto")).toHaveValue("Teremos uma aula avulsa de Jiu-Jitsu Adulto no dia 03/11/2026, às 19:00.");
    await user.type(screen.getByLabelText("Título"), " extra");
    expect(screen.getByLabelText("Título")).toHaveValue("Aula Avulsa extra");
    await user.click(screen.getByRole("radio", { name: /^Outro$/i }));
    await user.click(screen.getByRole("button", { name: /^Trocar o Texto$/i }));
    expect(screen.getByLabelText("Título")).toHaveValue("");
    expect(screen.getByLabelText("Texto")).toHaveValue("");
    await user.click(screen.getByRole("button", { name: /^Enviar comunicado$/i }));
    expect(await screen.findByText("Informe o título, de 1 a 120 caracteres.")).toBeInTheDocument();
    expect(creates[0]).toMatchObject({ type: "OTHER", title: "" });
  });

  describe("janela do agendamento (issue 658, CA15, CA17)", () => {
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date("2026-11-03T12:00:00Z"));
    });
    afterEach(() => {
      vi.useRealTimers();
      setDeviceNarrow(false);
    });

    it("CA15: aberto da aula, o campo vai de agora ao início da aula; fora disso mostra o erro e não envia; Enviar agora some com o campo", async () => {
      const user = userEvent.setup();
      setup({ path: "/operacao/comunicados/novo?classId=k1&type=CANCELED_CLASS&date=2026-11-03&time=19:00", create: () => HttpResponse.json({ id: "n1", status: "SCHEDULED", recipients: null }, { status: 201 }) });
      await ready();
      await screen.findByRole("combobox", { name: /^Unidade$/i });
      await user.click(screen.getByRole("radio", { name: /^Agendar/ }));
      const field = screen.getByLabelText("Data e Hora do Envio");
      expect(field).toHaveAttribute("max", "2026-11-03T19:00");
      expect(field.getAttribute("min")).toMatch(/^2026-11-03T\d{2}:00$/);
      await user.type(field, "2026-11-03T19:30");
      await user.click(screen.getByRole("button", { name: /^Agendar comunicado$/i }));
      expect(await screen.findByText("Escolha uma data e hora entre agora e o início da aula.")).toBeInTheDocument();
      expect(creates).toHaveLength(0);
      await user.click(screen.getByRole("radio", { name: /^Enviar Agora$/i }));
      expect(screen.queryByLabelText("Data e Hora do Envio")).toBeNull();
      expect(screen.getByRole("button", { name: /^Enviar comunicado$/i })).toBeInTheDocument();
      await user.click(screen.getByRole("radio", { name: /^Agendar/ }));
      await user.clear(screen.getByLabelText("Data e Hora do Envio"));
      await user.type(screen.getByLabelText("Data e Hora do Envio"), "2026-11-03T18:00");
      await user.click(screen.getByRole("button", { name: /^Agendar comunicado$/i }));
      await waitFor(() => expect(creates).toHaveLength(1));
      expect(creates[0]).toMatchObject({ sendAt: new Date("2026-11-03T18:00").toISOString(), aboutDate: "2026-11-03", aboutTime: "19:00" });
    });

    it("CA17: no celular a janela de agendar tem Voltar e um só Agendar, com os mesmos limites", async () => {
      const user = userEvent.setup();
      setDeviceNarrow(true);
      setup({ path: "/operacao/comunicados/novo?classId=k1&type=CANCELED_CLASS&date=2026-11-03&time=19:00", create: () => HttpResponse.json({ id: "n1", status: "SCHEDULED", recipients: null }, { status: 201 }) });
      await screen.findByRole("combobox", { name: /^Unidade$/i });
      await user.click(screen.getByRole("button", { name: /^Agendar$/i }));
      const dialog = await screen.findByRole("dialog", { name: /^Agendar Comunicado$/i });
      expect(within(dialog).getAllByRole("button").map((b) => b.textContent).filter((n) => n === "Voltar" || n === "Agendar")).toEqual(["Voltar", "Agendar"]);
      const field = within(dialog).getByLabelText("Data e Hora do Envio");
      expect(field).toHaveAttribute("max", "2026-11-03T19:00");
      await user.type(field, "2026-11-04T10:00");
      await user.click(within(dialog).getByRole("button", { name: /^Agendar$/i }));
      expect(await within(dialog).findByText("Escolha uma data e hora entre agora e o início da aula.")).toBeInTheDocument();
      expect(creates).toHaveLength(0);
      await user.click(within(dialog).getByRole("button", { name: /^Voltar$/i }));
      expect(screen.queryByRole("dialog", { name: /^Agendar Comunicado$/i })).toBeNull();
    });
  });

  it("CA7 (#450): sem Push nem Salvar rascunho (RNF-57) e o envio não leva PUSH", async () => {
    const user = userEvent.setup();
    setup();
    await ready();
    await user.selectOptions(await screen.findByRole("combobox", { name: /^Unidade$/i }), "Unidade Centro");
    await user.selectOptions(field("Turma"), "Jiu-Jitsu Adulto");
    expect(screen.queryByRole("switch", { name: /^Push$/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Salvar rascunho$/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Lista numerada$/i })).toBeNull();
    await user.type(screen.getByLabelText("Título"), "Aviso");
    await user.type(screen.getByLabelText("Texto"), "Corpo");
    await user.click(screen.getByRole("button", { name: /^Enviar comunicado$/i }));
    await waitFor(() => expect(creates).toHaveLength(1));
    expect(creates[0].channels).not.toContain("PUSH");
  });

  it("CA23: sem destino não há prévia e Enviar fica desabilitado; com destino a prévia conta pessoas e canais e se atualiza com os canais", async () => {
    const user = userEvent.setup();
    setup();
    await ready();
    await screen.findByRole("combobox", { name: /^Unidade$/i });
    expect(screen.getByRole("status", { name: /^Para Quem Vai$/i })).toHaveTextContent("Escolha o destino para ver quem recebe.");
    expect(screen.getByRole("button", { name: /^Enviar comunicado$/i })).toBeDisabled();
    await user.selectOptions(field("Unidade"), "Unidade Centro");
    await user.selectOptions(field("Turma"), "Jiu-Jitsu Adulto");
    expect(await screen.findByText("8 alunos")).toBeInTheDocument();
    expect(screen.getByText("recebem: 6 adultos e 2 responsáveis de menores")).toBeInTheDocument();
    expect(screen.getByText("Portal: 8 · E-mail: 7 (1 desligou os avisos da academia)")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Enviar comunicado$/i })).toBeEnabled();
    await user.click(screen.getByRole("checkbox", { name: /^WhatsApp/ }));
    expect(await screen.findByText("WhatsApp: grupo da turma")).toBeInTheDocument();
    expect(previews.at(-1)).toMatchObject({ targetKind: "CLASS", classId: "k1", channels: ["PORTAL", "WHATSAPP"] });
    await user.selectOptions(field("Turma"), "Todas as Turmas");
    expect(await screen.findByText("25 alunos")).toBeInTheDocument();
  });

  it("CA23: escolher o tipo preenche título e texto; mudar depois de editar pergunta antes de trocar", async () => {
    const user = userEvent.setup();
    setup({ path: "/operacao/comunicados/novo?classId=k1" });
    await ready();
    await screen.findByRole("combobox", { name: /^Unidade$/i });
    await user.click(screen.getByRole("radio", { name: /^Alteração de Horário$/i }));
    expect(screen.getByLabelText("Título")).toHaveValue("Mudança de Horário");
    expect(screen.getByLabelText("Texto")).toHaveValue("A aula de Jiu-Jitsu Adulto muda de horário a partir de [data]. O novo horário é [horário].");
    await user.click(screen.getByRole("radio", { name: /^Troca de Professor$/i }));
    expect(screen.getByLabelText("Título")).toHaveValue("Troca de Professor");
    await user.type(screen.getByLabelText("Título"), " nova");
    await user.click(screen.getByRole("radio", { name: /^Aviso Geral$/i }));
    expect(screen.getByRole("alert")).toHaveTextContent("substitui o título e o texto");
    await user.click(screen.getByRole("button", { name: /^Manter Meu Texto$/i }));
    expect(screen.getByLabelText("Título")).toHaveValue("Troca de Professor nova");
    await user.click(screen.getByRole("radio", { name: /^Aviso Geral$/i }));
    await user.click(screen.getByRole("button", { name: /^Trocar o Texto$/i }));
    expect(screen.getByLabelText("Título")).toHaveValue("Aviso Geral");
    expect(screen.getByLabelText("Texto")).toHaveValue("");
  });

  it("CA26: a URL preenche turma, tipo, data e horário no texto pronto", async () => {
    setup({ path: "/operacao/comunicados/novo?classId=k1&type=CANCELED_CLASS&date=2026-11-03&time=19:00" });
    await ready();
    await screen.findByRole("combobox", { name: /^Unidade$/i });
    expect(field("Unidade")).toHaveValue("u1");
    expect(field("Modalidade")).toHaveValue("m1");
    expect(field("Turma")).toHaveValue("k1");
    expect(screen.getByRole("radio", { name: /^Aula Cancelada$/i })).toBeChecked();
    expect(screen.getByLabelText("Texto")).toHaveValue("A aula de Jiu-Jitsu Adulto do dia 03/11/2026, às 19:00, foi cancelada. Avisaremos quando houver reposição.");
    expect(await screen.findByText("8 alunos")).toBeInTheDocument();
  });

  it("CA26: type=GENERAL com a turma abre Aviso geral com a turma escolhida", async () => {
    setup({ path: "/operacao/comunicados/novo?classId=k1&type=GENERAL&date=2026-11-03&time=19:00" });
    await ready();
    await screen.findByRole("combobox", { name: /^Unidade$/i });
    expect(field("Unidade")).toHaveValue("u1");
    expect(field("Modalidade")).toHaveValue("m1");
    expect(field("Turma")).toHaveValue("k1");
    expect(screen.getByRole("radio", { name: /^Aviso Geral$/i })).toBeChecked();
    expect(screen.getByLabelText("Título")).toHaveValue("Aviso Geral");
    expect(screen.getByLabelText("Texto")).toHaveValue("");
  });

  it("CA26: type desconhecido cai em Aviso geral com texto vazio", async () => {
    setup({ path: "/operacao/comunicados/novo?classId=k1&type=INVENTADO" });
    await ready();
    await screen.findByRole("combobox", { name: /^Unidade$/i });
    expect(screen.getByRole("radio", { name: /^Aviso Geral$/i })).toBeChecked();
    expect(screen.getByLabelText("Título")).toHaveValue("");
    expect(screen.getByLabelText("Texto")).toHaveValue("");
  });

  it("CA18: o texto próprio do servidor é o inicial do tipo, com {turma}, {data} e {horario} preenchidos e [marcador] no que a tela não sabe", async () => {
    const own = { ...platform, CANCELED_CLASS: { title: "Hoje não tem {turma}", body: "Sem {turma} em {data} às {horario} ({unidade}). {inventado}" } };
    setup({ templates: own, path: "/operacao/comunicados/novo?classId=k1&type=CANCELED_CLASS&date=2026-11-03" });
    await ready();
    await screen.findByRole("combobox", { name: /^Unidade$/i });
    expect(screen.getByLabelText("Título")).toHaveValue("Hoje não tem Jiu-Jitsu Adulto");
    expect(screen.getByLabelText("Texto")).toHaveValue("Sem Jiu-Jitsu Adulto em 03/11/2026 às [horário] ([unidade]). {inventado}");
  });

  it("CA26: o dia sem aula chega pela URL com a unidade, o período, o motivo e o vínculo ao dia", async () => {
    const user = userEvent.setup();
    setup({ path: "/operacao/comunicados/novo?type=NO_CLASS_DAY&unitId=u1&startsOn=2026-12-24&endsOn=2026-12-26&reason=Recesso&noClassDayId=d1" });
    await ready();
    await screen.findByRole("combobox", { name: /^Unidade$/i });
    expect(field("Unidade")).toHaveValue("u1");
    expect(field("Turma")).toHaveValue("");
    expect(screen.getByLabelText("Texto")).toHaveValue("Não haverá aula em 24/12/2026 a 26/12/2026: Recesso.");
    await screen.findByText("25 alunos");
    await user.click(screen.getByRole("button", { name: /^Enviar comunicado$/i }));
    await waitFor(() => expect(creates).toHaveLength(1));
    expect(creates[0]).toMatchObject({ targetKind: "UNIT", unitId: "u1", type: "NO_CLASS_DAY", noClassDayId: "d1" });
  });

  it("CA25: o campo de agendamento só aparece em Agendar; enviar leva a /comunicados com a confirmação", async () => {
    const user = userEvent.setup();
    setup({ path: "/operacao/comunicados/novo?classId=k1" });
    await ready();
    await screen.findByRole("combobox", { name: /^Unidade$/i });
    expect(screen.queryByLabelText("Data e Hora do Envio")).toBeNull();
    await user.type(screen.getByLabelText("Título"), "Recesso");
    await user.type(screen.getByLabelText("Texto"), "Sem aula na sexta.");
    await user.click(screen.getByRole("checkbox", { name: /^E-mail$/i }));
    await user.click(screen.getByRole("radio", { name: /^Agendar/ }));
    expect(screen.getByRole("button", { name: /^Agendar comunicado$/i })).toBeDisabled();
    await user.type(screen.getByLabelText("Data e Hora do Envio"), "2099-01-01T10:00");
    await user.click(screen.getByRole("radio", { name: /^Enviar Agora$/i }));
    expect(screen.queryByLabelText("Data e Hora do Envio")).toBeNull();
    await user.click(screen.getByRole("button", { name: /^Enviar comunicado$/i }));
    expect(await screen.findByRole("heading", { name: /^Comunicados$/i, level: 1 })).toBeInTheDocument();
    expect(screen.getByTestId("toast-live")).toHaveTextContent("Comunicado enviado.");
    await screen.findByText("Nenhum Comunicado Ainda");
    expect(screen.queryByRole("status")).toBeNull();
    expect(creates).toEqual([{ targetKind: "CLASS", classId: "k1", type: "GENERAL", title: "Recesso", body: "Sem aula na sexta.", channels: ["PORTAL", "EMAIL"] }]);
  });

  it("CA25: agendar envia o instante escolhido e a confirmação é de agendado", async () => {
    const user = userEvent.setup();
    setup({ path: "/operacao/comunicados/novo?classId=k1", create: () => HttpResponse.json({ id: "n1", status: "SCHEDULED", recipients: null }, { status: 201 }) });
    await ready();
    await screen.findByRole("combobox", { name: /^Unidade$/i });
    await user.type(screen.getByLabelText("Título"), "Aviso");
    await user.type(screen.getByLabelText("Texto"), "Texto");
    await user.click(screen.getByRole("radio", { name: /^Agendar/ }));
    await user.type(screen.getByLabelText("Data e Hora do Envio"), "2099-01-01T10:00");
    await user.type(screen.getByLabelText("Fixar no topo do portal até (opcional)"), "2099-01-05");
    await user.click(screen.getByRole("button", { name: /^Agendar comunicado$/i }));
    expect(await screen.findByText("Comunicado agendado.")).toBeInTheDocument();
    expect(creates[0].sendAt).toBe(new Date("2099-01-01T10:00").toISOString());
    expect(creates[0].pinnedUntil).toBe("2099-01-05");
  });

  it("CA24: WhatsApp em grupo deixa o link do grupo na confirmação", async () => {
    const user = userEvent.setup();
    setup({ path: "/operacao/comunicados/novo?classId=k1" });
    await ready();
    await screen.findByRole("combobox", { name: /^Unidade$/i });
    await user.type(screen.getByLabelText("Título"), "Aviso");
    await user.type(screen.getByLabelText("Texto"), "Texto");
    await user.click(screen.getByRole("checkbox", { name: /^WhatsApp/ }));
    await screen.findByText("WhatsApp: grupo da turma");
    await user.click(screen.getByRole("button", { name: /^Enviar comunicado$/i }));
    expect(await screen.findByRole("link", { name: /^Abrir o Grupo da Turma$/i })).toHaveAttribute("href", "https://chat.example.com/jj");
  });

  it("CA24: 400 com campo mostra a mensagem junto do campo, mantém o formulário e leva o foco ao primeiro erro", async () => {
    const user = userEvent.setup();
    setup({ path: "/operacao/comunicados/novo?classId=k1", create: () => failure(400, "VALIDATION_ERROR", [{ field: "body", message: "x" }, { field: "title", message: "y" }]) });
    await ready();
    await screen.findByRole("combobox", { name: /^Unidade$/i });
    await user.type(screen.getByLabelText("Texto"), "Meu texto");
    await user.click(screen.getByRole("button", { name: /^Enviar comunicado$/i }));
    const title = screen.getByLabelText("Título");
    await waitFor(() => expect(title).toHaveFocus());
    expect(title).toHaveAccessibleDescription("Informe o título, de 1 a 120 caracteres.");
    expect(screen.getByLabelText("Texto")).toHaveValue("Meu texto");
    expect(screen.getByText(/Informe o texto, de 1 a 2.000/)).toBeInTheDocument();
  });

  it("CA24: 409 do limite e 403 aparecem no topo, sem perder o que foi escrito", async () => {
    const user = userEvent.setup();
    let status = 409;
    setup({ path: "/operacao/comunicados/novo?classId=k1", create: () => (status === 409 ? failure(409, "ANNOUNCEMENT_DAILY_LIMIT") : failure(403, "FORBIDDEN")) });
    await ready();
    await screen.findByRole("combobox", { name: /^Unidade$/i });
    await user.type(screen.getByLabelText("Título"), "Aviso");
    await user.type(screen.getByLabelText("Texto"), "Texto");
    await user.click(screen.getByRole("button", { name: /^Enviar comunicado$/i }));
    const alert = await screen.findByText(/limite de 20 comunicados por dia/);
    await waitFor(() => expect(alert).toHaveFocus());
    expect(screen.getByLabelText("Título")).toHaveValue("Aviso");
    status = 403;
    await user.click(screen.getByRole("button", { name: /^Enviar comunicado$/i }));
    expect(await screen.findByText("Você não pode enviar comunicado para este destino.")).toBeInTheDocument();
    expect(screen.getByLabelText("Texto")).toHaveValue("Texto");
  });

  it("CA25: carregando, erro com Tentar de novo, sem permissão e vazio do Professor sem turma", async () => {
    const user = userEvent.setup();
    let mode: "error" | "ok" = "error";
    const first = setup({ targetsResponse: () => (mode === "error" ? failure(500, "X") : HttpResponse.json(full)) });
    expect(screen.getByText("Carregando…")).toBeInTheDocument();
    const retry = await screen.findByRole("button", { name: /^Tentar de Novo$/i });
    mode = "ok";
    await user.click(retry);
    expect(await screen.findByRole("combobox", { name: /^Unidade$/i })).toBeInTheDocument();
    first.unmount();
    const second = setup({ targetsResponse: () => failure(403, "FORBIDDEN") });
    expect(await screen.findByText("Você Não Tem Acesso")).toBeInTheDocument();
    second.unmount();
    setup({ role: "TEACHER", targets: { organization: false, units: [], modalities: [], classes: [] } });
    expect(await screen.findByText("Você não tem turmas liberadas para enviar comunicado.")).toBeInTheDocument();
  });

  it("CA25: a 360 px o axe não acusa violação nos dois temas", async () => {
    for (const dark of [false, true]) {
      setDevicePrefersDark(dark);
      window.innerWidth = 360;
      const { container, unmount } = setup({ path: "/operacao/comunicados/novo?classId=k1&type=CANCELED_CLASS&date=2026-11-03&time=19:00" });
      await ready();
      await screen.findByText("8 alunos");
      expect(await axeViolations(container)).toEqual([]);
      unmount();
    }
  });

  describe("imagem (issue 658, CA18, CA19, CA20)", () => {
    let uploads: File[];
    beforeEach(() => {
      uploads = [];
      // O arquivo enviado é lido do FormData (o corpo multipart com o File do jsdom não é lido pelo Node).
      const append = FormData.prototype.append as (name: string, value: string | Blob, filename?: string) => void;
      vi.spyOn(FormData.prototype, "append").mockImplementation(function (this: FormData, name: string, value: string | Blob, ...rest: [string?]) {
        if (name === "file") uploads.push(value as File);
        return append.call(this, name, value, ...rest);
      });
      server.use(http.post("/api/v1/announcements/image", () => HttpResponse.json({ name: "announcement-1.png", url: "/a.png" })));
      // jsdom não decodifica imagem: o decodificador devolve 4000 x 3000 e o canvas guarda o tamanho desenhado.
      vi.stubGlobal("createImageBitmap", vi.fn(async () => ({ width: 4000, height: 3000, close: vi.fn() })));
      HTMLCanvasElement.prototype.getContext = vi.fn(() => ({ drawImage: vi.fn() })) as never;
      HTMLCanvasElement.prototype.toBlob = vi.fn(function (this: HTMLCanvasElement, cb: BlobCallback, type: string) {
        cb(new Blob([`${this.width}x${this.height}`], { type }));
      }) as never;
    });
    afterEach(() => {
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
    });
    const png = () => new File(["x".repeat(100)], "faixa.png", { type: "image/png" });
    const page = async () => {
      setup({ path: "/operacao/comunicados/novo?classId=k1" });
      await ready();
      await screen.findByRole("combobox", { name: /^Unidade$/i });
    };

    it("CA18, CA19: escolher envia a imagem reduzida a 1600 x 1200 e mostra a prévia com Trocar e Remover", async () => {
      const user = userEvent.setup();
      await page();
      await user.upload(screen.getByLabelText("Imagem (Opcional)"), png());
      expect(await screen.findByRole("button", { name: /^Trocar$/i })).toBeInTheDocument();
      expect(screen.getByText("faixa.png")).toBeInTheDocument();
      expect(uploads).toHaveLength(1);
      expect(await uploads[0].text()).toBe("1600x1200");
      await user.click(screen.getByRole("button", { name: /^Remover$/i }));
      expect(screen.queryByText("faixa.png")).toBeNull();
    });

    it("CA18: soltar e colar uma imagem enviam; colar texto num campo não é interceptado", async () => {
      await page();
      fireEvent.drop(screen.getByTestId("file-drop-zone"), { dataTransfer: { files: [png()] } });
      expect(await screen.findByText("faixa.png")).toBeInTheDocument();
      await userEvent.setup().click(screen.getByRole("button", { name: /^Remover$/i }));
      const title = screen.getByLabelText("Título");
      const text = createEvent.paste(title, { clipboardData: { files: [], getData: () => "Aviso" } });
      fireEvent(title, text);
      expect(text.defaultPrevented).toBe(false);
      expect(uploads).toHaveLength(1);
      const image = createEvent.paste(title, { clipboardData: { files: [png()], getData: () => "" } });
      fireEvent(title, image);
      expect(image.defaultPrevented).toBe(true);
      expect(await screen.findByText("faixa.png")).toBeInTheDocument();
      expect(uploads).toHaveLength(2);
    });

    it("CA20: GIF ou PDF escolhido, solto ou colado mostra o erro de formato e nada vai à API", async () => {
      const user = userEvent.setup({ applyAccept: false });
      await page();
      await user.upload(screen.getByLabelText("Imagem (Opcional)"), new File(["g"], "a.gif", { type: "image/gif" }));
      expect(await screen.findByText("Envie uma imagem JPG, PNG ou WebP.")).toBeInTheDocument();
      fireEvent.drop(screen.getByTestId("file-drop-zone"), { dataTransfer: { files: [new File(["p"], "a.pdf", { type: "application/pdf" })] } });
      fireEvent.paste(screen.getByLabelText("Texto"), { clipboardData: { files: [new File(["p"], "b.pdf", { type: "application/pdf" })], getData: () => "" } });
      await waitFor(() => expect(screen.getByText("Envie uma imagem JPG, PNG ou WebP.")).toBeInTheDocument());
      expect(uploads).toHaveLength(0);
    });
  });

  it("R14/R15: a coluna Prévia mostra como aparece no portal; Portal é travado", async () => {
    const user = userEvent.setup();
    setup({ path: "/operacao/comunicados/novo?classId=k1" });
    await ready();
    await screen.findByRole("combobox", { name: /^Unidade$/i });
    await user.type(screen.getByLabelText("Título"), "Seminário");
    await user.type(screen.getByLabelText("Texto"), "Sábado tem seminário de raspagens com o professor Rafael, aberto a todas as faixas.");
    const preview = screen.getByRole("complementary", { name: /^Prévia$/i });
    expect(within(preview).getByText("Seminário")).toBeInTheDocument();
    expect(within(preview).getByText(/^Sábado tem seminário de raspagens.*…$/)).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: /^Portal/ })).toBeDisabled();
    expect(screen.getByRole("checkbox", { name: /^Portal/ })).toBeChecked();
  });

  it("R14: data de fixação passada mostra o erro no campo", async () => {
    const user = userEvent.setup();
    setup({ path: "/operacao/comunicados/novo?classId=k1", create: () => failure(400, "VALIDATION_ERROR", [{ field: "pinnedUntil", message: "x" }]) });
    await ready();
    await screen.findByRole("combobox", { name: /^Unidade$/i });
    await user.type(screen.getByLabelText("Título"), "Aviso");
    await user.type(screen.getByLabelText("Texto"), "Texto");
    await user.click(screen.getByRole("button", { name: /^Enviar comunicado$/i }));
    expect(await screen.findByText("Use hoje ou uma data futura.")).toBeInTheDocument();
  });

  describe("no celular (R16, CA14)", () => {
    afterEach(() => setDeviceNarrow(false));
    const mobile = async (create?: () => Response) => {
      setDeviceNarrow(true);
      setup({ path: "/operacao/comunicados/novo?classId=k1", create });
      await screen.findByRole("combobox", { name: /^Unidade$/i });
    };

    it("é tela cheia: voltar, título, ordem dos campos, Resumo e a barra com Agendar e Enviar", async () => {
      const user = userEvent.setup();
      await mobile();
      expect(screen.getByRole("heading", { name: /^Novo Comunicado$/i, level: 1 })).toBeInTheDocument();
      expect(screen.getByRole("link", { name: /^Voltar aos Comunicados$/i })).toHaveAttribute("href", "/operacao/comunicados");
      expect(field("Turma")).toHaveValue("k1");
      expect(screen.getByRole("combobox", { name: /^Tipo$/i })).toHaveValue("GENERAL");
      const order = ["Unidade", "Tipo", "Título", "Texto", "Canais"].map((n) => screen.getByText(n, { selector: "legend, label" }));
      order.forEach((el, i) => i > 0 && expect(order[i - 1].compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy());
      expect(screen.getByRole("checkbox", { name: /^Abrir o Grupo no WhatsApp$/i })).toBeInTheDocument();
      expect(screen.queryByRole("switch", { name: /^Push$/i })).toBeNull();
      expect(await screen.findByText("Vai para 8 pessoas, 7 por e-mail.")).toBeInTheDocument();
      await user.type(screen.getByLabelText("Título"), "Aviso");
      await user.type(screen.getByLabelText("Texto"), "Texto");
      expect(screen.getByText("5 / 2.000")).toBeInTheDocument();
      await user.click(screen.getByRole("button", { name: /^Enviar comunicado$/i }));
      expect(await screen.findByText(/^Comunicado enviado\.$/i)).toBeInTheDocument();
      expect(creates).toEqual([{ targetKind: "CLASS", classId: "k1", type: "GENERAL", title: "Aviso", body: "Texto", channels: ["PORTAL"] }]);
    });

    it("Agendar abre a janela de data e hora: sem data ou no passado dá erro; com data futura cria o agendado", async () => {
      const user = userEvent.setup();
      await mobile(() => HttpResponse.json({ id: "n1", status: "SCHEDULED", recipients: null }, { status: 201 }));
      await user.type(screen.getByLabelText("Título"), "Aviso");
      await user.type(screen.getByLabelText("Texto"), "Texto");
      await user.click(screen.getByRole("button", { name: /^Agendar$/i }));
      const dialog = await screen.findByRole("dialog", { name: /^Agendar Comunicado$/i });
      const confirm = within(dialog).getByRole("button", { name: /^Agendar$/i });
      await user.click(confirm);
      expect(await within(dialog).findByText("Escolha uma data e hora futuras.")).toBeInTheDocument();
      await user.type(within(dialog).getByLabelText("Data e Hora do Envio"), "2001-01-01T10:00");
      await user.click(confirm);
      expect(within(dialog).getByText("Escolha uma data e hora futuras.")).toBeInTheDocument();
      expect(creates).toHaveLength(0);
      await user.clear(within(dialog).getByLabelText("Data e Hora do Envio"));
      await user.type(within(dialog).getByLabelText("Data e Hora do Envio"), "2099-01-01T10:00");
      await user.click(confirm);
      expect(await screen.findByText("Comunicado agendado.")).toBeInTheDocument();
      expect(creates[0].sendAt).toBe(new Date("2099-01-01T10:00").toISOString());
    });

    it("axe a 360 px nos dois temas", async () => {
      for (const dark of [false, true]) {
        setDeviceNarrow(true, dark);
        window.innerWidth = 360;
        const { unmount } = setup({ path: "/operacao/comunicados/novo?classId=k1&type=CANCELED_CLASS&date=2026-11-03&time=19:00" });
        await screen.findByText("Vai para 8 pessoas, 7 por e-mail.");
        expect(await axeViolations(document.body)).toEqual([]);
        unmount();
      }
    });
  });
});
