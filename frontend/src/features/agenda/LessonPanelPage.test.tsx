import { pickReason } from "@/test/reason";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { App } from "@/App";
import {
  SessionProvider,
  type SessionView,
} from "@/features/auth/SessionProvider";
import { mockPermissions } from "@/mocks/permissions";
import { queryClient } from "@/lib/queryClient";
import { server } from "@/mocks/server";
import { portalShellOk } from "@/test/portalShell";
import { axeViolations } from "@/test/axe";
import { gate } from "@/test/gate";
import { setDevicePrefersDark } from "@/test/device";
import { ThemeProvider } from "@/theme/ThemeProvider";
import { todayIso } from "./agendaDates";
import type { AgendaData } from "./useAgenda";
import type { LessonDetail } from "./useLesson";

const session = (role: string): SessionView => ({
  account: { id: "a", email: "x@x.com", name: "X" },
  links: [
    {
      id: "l1",
      organizationId: "o",
      organizationName: "Alfa",
      role,
      unitIds: [],
    },
  ],
  activeLinkId: "l1",
  twoFactor: { enabled: false, required: false },
});

const detail = (over: Partial<LessonDetail> = {}): LessonDetail => ({
  id: "les1",
  date: "2026-03-10",
  startsAt: "19:00",
  endsAt: "20:00",
  status: "SCHEDULED",
  cancelReason: null,
  cancelReasonCode: null,
  class: { id: "c1", name: "Jiu-Jitsu Adulto" },
  title: null,
  unit: { id: "u1", name: "Centro" },
  modality: { id: "m1", name: "Jiu-Jitsu" },
  teacher: { id: "t1", name: "Ana Souza" },
  visibilityClass: null,
  head: null,
  substitute: false,
  activeStudents: 0,
  trialClasses: 0,
  canEdit: true,
  canCancel: true,
  canViewClass: true,
  followingEdited: 0,
  followingCount: 0,
  followingUntil: null,
  canTeachAnyway: false,
  ...over,
});

let asked: string[] = [];
type Opts = {
  role?: string;
  width?: number;
  lesson?: LessonDetail;
  status?: number;
  respond?: () => Response | Promise<Response>;
  path?: string;
};
function setup(opts: Opts = {}) {
  queryClient.clear(); // cada abertura nova começa sem dado guardado
  asked = [];
  window.innerWidth = opts.width ?? 1280;
  const path = opts.path ?? "/agenda/aulas/les1";
  window.history.replaceState(null, "", path);
  const role = opts.role ?? "COORDINATOR";
  server.use(
    http.get("/api/v1/auth/session", () => HttpResponse.json(session(role))),
    // Professor usa a moldura do portal (issue 789).
    portalShellOk,
    http.get("/api/v1/permissions", () =>
      HttpResponse.json({ permissions: mockPermissions(role) }),
    ),
    http.get("/api/v1/units/reachable", () =>
      HttpResponse.json({
        allUnits: true,
        units: [{ id: "u1", name: "Centro", shortName: "c" }],
      }),
    ),
    http.get("/api/v1/announcements/templates", () => HttpResponse.json({ templates: { CANCELED_CLASS: { title: "Aula Cancelada", body: "A aula de {turma} foi cancelada." }, TEACHER_CHANGE: { title: "Troca de Professor", body: "Novo professor." }, SCHEDULE_CHANGE: { title: "Mudança de Horário", body: "Novo horário." }, NO_CLASS_DAY: { title: "Recesso", body: "Sem aula." }, GENERAL: { title: "Aviso Geral", body: "" }, EXTRA_CLASS: { title: "Aula Avulsa", body: "Aula extra em {data}." } } })),
    http.post("/api/v1/announcements/preview", () => HttpResponse.json({ recipients: 5, portal: 5, email: 4, channels: ["PORTAL"] })),
    http.get("/api/v1/students/simple", ({ request }) => {
      asked.push(new URL(request.url).searchParams.get("lessonId") ?? "");
      return HttpResponse.json([{ id: "s9", name: "Bia Lima", photoUrl: null, belt: null, beltColor: null, beltSecondaryColor: null, degree: 0, blocked: false }]);
    }),
    http.get("/api/v1/agenda/lessons/:id", () =>
      opts.respond
        ? opts.respond()
        : opts.status
          ? HttpResponse.json({ code: "X" }, { status: opts.status })
          : HttpResponse.json(opts.lesson ?? detail()),
    ),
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

// R7 (issue 895): a ação visível é o botão do rodapé; as demais ficam no "⋯" "Ações de <aula>".
async function pick(user: ReturnType<typeof userEvent.setup>, name: RegExp) {
  const direct = screen.queryByRole("button", { name });
  if (direct) return user.click(direct);
  await user.click(screen.getByRole("button", { name: /^Ações de / }));
  await user.click(await screen.findByRole("menuitem", { name }));
}

const ready = () =>
  screen.findByRole("heading", { name: /^Jiu-Jitsu Adulto$/i, level: 2 });

describe("LessonPanelPage", () => {
  it("CA9, CA6: horário, turma, modalidade, professor, alunos, experimentais e ações do Coordenador", async () => {
    setup();
    await ready();
    const drawer = screen.getByRole("dialog");
    expect(within(drawer).getByText("Terça, 10/03/2026 · 19h–20h · Centro")).toBeInTheDocument();
    expect(within(drawer).getByText("Jiu-Jitsu")).toBeInTheDocument();
    expect(within(drawer).getByText("Professor da Aula").nextElementSibling).toHaveTextContent("Ana Souza");
    expect(within(drawer).getByText("Alunos da Turma").nextElementSibling).toHaveTextContent("0 Ativos");
    expect(within(drawer).getByText("Aulas Experimentais").nextElementSibling).toHaveTextContent("Nenhuma Marcada");
    expect(within(drawer).getByText("Agendada")).toBeInTheDocument();
    expect(within(drawer).queryByText("Substituição")).toBeNull();
    expect(within(drawer).queryByText(/WhatsApp/i)).toBeNull();
    // R7 (issue 895): Avisar Turma é a ação visível; Editar, Ver Turma e, por último e em vermelho, Cancelar Aula ficam no "⋯".
    expect(await screen.findByRole("button", { name: /^Avisar Turma$/i })).toBeEnabled();
    await userEvent.click(within(drawer).getByRole("button", { name: /^Ações de Jiu-Jitsu Adulto$/i }));
    const items = screen.getAllByRole("menuitem");
    expect(items.map((i) => i.textContent)).toEqual(["Editar aula", "Ver Turma", "Cancelar aula"]);
    expect(items[2]).toHaveClass("text-danger-foreground");
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("CA17 (#1182): aula sem professor mostra Professor a Definir, sem avatar, sem violação no axe no tema %s", async (_n, dark) => {
    setDevicePrefersDark(dark);
    setup({ lesson: detail({ teacher: null }) });
    await ready();
    const line = within(screen.getByRole("dialog")).getByText("Professor da Aula").nextElementSibling!;
    expect(line.textContent).toBe("Professor a Definir");
    expect(await axeViolations(document.body)).toEqual([]);
  });

  it("CA32: o painel mostra a lista simples dos alunos da aula, pedida pelo id da aula", async () => {
    setup({ role: "TEACHER" });
    await ready();
    expect(await screen.findByText("Bia Lima")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /^Alunos da Aula$/i })).toBeInTheDocument();
    expect(new Set(asked)).toEqual(new Set(["les1"]));
  });

  it("443 CA1, CA2: o Professor com a permissão vê o nome como link da ficha; sem ela, o aviso; a gestão fica sem link nem aviso", async () => {
    setup({ role: "TEACHER" });
    await ready();
    expect(await screen.findByRole("link", { name: /^Bia Lima$/i })).toHaveAttribute("href", "/agenda/aulas/les1/alunos/s9");
    expect(screen.queryByText("A ficha do aluno não abre sem a permissão.")).toBeNull();
    cleanup();
    setup({ role: "TEACHER" });
    server.use(http.get("/api/v1/permissions", () => HttpResponse.json({ permissions: { ...mockPermissions("TEACHER"), STUDENT_RECORD: "NONE" } })));
    await ready();
    expect(await screen.findByText("A ficha do aluno não abre sem a permissão.")).toBeInTheDocument();
    expect(screen.getByText("Bia Lima")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /^Bia Lima$/i })).toBeNull();
    cleanup();
    setup();
    await ready();
    await screen.findByText("Bia Lima");
    expect(screen.queryByRole("link", { name: /^Bia Lima$/i })).toBeNull();
    expect(screen.queryByText("A ficha do aluno não abre sem a permissão.")).toBeNull();
  });

  it("CA9: substituição mostra o selo e o titular; cancelada mostra a situação e o motivo, sem Cancelar Aula nem Editar Aula", async () => {
    setup({
      lesson: detail({
        substitute: true,
        head: { id: "t2", name: "João Pereira" },
        status: "CANCELLED",
        cancelReason: "Chuva forte",
        canEdit: false,
        canCancel: false,
      }),
    });
    await ready();
    expect(screen.getAllByText("Substituição").length).toBeGreaterThan(0);
    expect(screen.getByText("João Pereira")).toBeInTheDocument();
    expect(screen.getAllByText("Cancelada").length).toBeGreaterThan(0);
    expect(screen.getByText("Chuva forte")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Editar Aula$/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Cancelar Aula$/i })).toBeNull();
  });

  it("CA9 (649): aula avulsa mostra Criado por com a conta", async () => {
    setup({ lesson: detail({ class: null, title: "Seminário", createdBy: { id: "a1", name: "Ana Coord" } }) });
    await screen.findByRole("heading", { name: /^Seminário$/i, level: 2 });
    expect(within(screen.getByRole("dialog")).getByText("Criado por").nextElementSibling).toHaveTextContent("Ana Coord");
  });

  it("issue 655 CA14: na aula avulsa, Avisar turma fica habilitado e abre o comunicado Aula avulsa para a unidade ou a turma de visibilidade", async () => {
    const user = userEvent.setup();
    const { unmount } = setup({ lesson: detail({ class: null, title: "Judô · 12/12", visibilityClass: null }) });
    await screen.findByRole("heading", { name: /^Judô · 12\/12$/i, level: 2 });
    await user.click(screen.getByRole("button", { name: /^Avisar Turma$/i }));
    let notice = await screen.findByRole("dialog", { name: /^Avisar Turma$/i }, { timeout: 5000 });
    expect(await within(notice).findByLabelText("Tipo", undefined, { timeout: 5000 })).toHaveValue("EXTRA_CLASS");
    expect(within(notice).getByLabelText("Título")).toHaveValue("Aula Avulsa");
    const unit = within(notice).getByRole("combobox", { name: /^Unidade$/i });
    expect(unit).toBeDisabled();
    expect(unit).toHaveValue("u1");
    unmount();
    setup({ lesson: detail({ class: null, title: "Judô · 12/12", visibilityClass: { id: "c7", name: "Judô Kids" } }) });
    await screen.findByRole("heading", { name: /^Judô · 12\/12$/i, level: 2 });
    await user.click(screen.getByRole("button", { name: /^Avisar Turma$/i }));
    notice = await screen.findByRole("dialog", { name: /^Avisar Turma$/i }, { timeout: 5000 });
    expect(await within(notice).findByLabelText("Tipo", undefined, { timeout: 5000 })).toHaveValue("EXTRA_CLASS");
    expect(within(notice).getByRole("combobox", { name: /^Turma$/i })).toHaveValue("c7");
  });

  it("issue 655 CA14 (895 CA6): sem a permissão de comunicados, Avisar turma da avulsa não aparece, nem desabilitada", async () => {
    setup({ lesson: detail({ class: null, title: "Judô · 12/12" }) });
    let asked = 0;
    server.use(
      http.get("/api/v1/permissions", () => {
        asked++;
        return HttpResponse.json({ permissions: { ...mockPermissions("COORDINATOR"), ANNOUNCEMENTS: "NONE" } });
      }),
    );
    await screen.findByRole("heading", { name: /^Judô · 12\/12$/i, level: 2 });
    await waitFor(() => expect(asked).toBeGreaterThan(0));
    expect(await screen.findByRole("button", { name: /^Editar Aula$/i })).toBeEnabled();
    expect(screen.queryByRole("button", { name: /^Avisar Turma$/i })).toBeNull();
  });

  it("CA9 (649): aula avulsa sem conta mostra Sistema", async () => {
    setup({ lesson: detail({ class: null, title: "Seminário", createdBy: null }) });
    await screen.findByRole("heading", { name: /^Seminário$/i, level: 2 });
    expect(within(screen.getByRole("dialog")).getByText("Criado por").nextElementSibling).toHaveTextContent("Sistema");
  });

  it("CA9 (649): a aula da turma não mostra Criado por", async () => {
    setup();
    await ready();
    expect(screen.queryByText("Criado por")).toBeNull();
  });

  it("CA6: Professor não vê Ver turma e a aula não traz grupo", async () => {
    setup({
      role: "TEACHER",
      lesson: detail({ canViewClass: false }),
    });
    await ready();
    expect(screen.queryByRole("link", { name: /^Ver Turma$/i })).toBeNull();
    expect(screen.queryByRole("link", { name: /^Abrir Grupo$/i })).toBeNull();
    expect(screen.queryByText("Grupo de WhatsApp")).toBeNull();
  });

  it("CA8: a gaveta abre sobre a agenda e Esc a fecha, deixando a agenda", async () => {
    const user = userEvent.setup();
    setup({ path: "/agenda/aulas/les1?semana=2026-03-10" });
    await ready();
    expect(screen.getByRole("heading", { name: /^Agenda$/i, level: 1, hidden: true })).toBeInTheDocument();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByRole("heading", { name: /^Agenda$/i, level: 1 })).toBeInTheDocument();
    expect(screen.getByText("8 a 14 de março de 2026")).toBeInTheDocument();
  });

  it("CA10: carregando, erro com Tentar de novo, sem permissão e aula não encontrada", async () => {
    const user = userEvent.setup();
    let fail = true;
    const loading = gate();
    const requested = gate();
    setup({
      respond: async () => {
        requested.release();
        await loading.opened;
        return fail ? HttpResponse.json({ code: "INTERNAL_ERROR" }, { status: 500 }) : HttpResponse.json(detail());
      },
    });
    // "Carregando…" também aparece na sessão e na rota; só após a requisição da aula é o estado dela.
    await requested.opened;
    expect(within(screen.getByRole("dialog")).getByText("Carregando…")).toBeInTheDocument();
    loading.release();
    const retry = await within(screen.getByRole("dialog")).findByRole("button", { name: /^Tentar de Novo$/i });
    fail = false;
    await user.click(retry);
    await ready();
  });

  it("CA10: 403 e 404", async () => {
    const { unmount } = setup({ status: 403 });
    expect(await screen.findByText("Você Não Tem Acesso")).toBeInTheDocument();
    unmount();
    setup({ status: 404 });
    expect(await screen.findByText("Aula Não Encontrada")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /^Voltar à Agenda$/i }),
    ).toBeInTheDocument();
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("CA10: a 360 px não tem violações no axe no tema %s", async (_n, dark) => {
    setDevicePrefersDark(dark);
    const { container } = setup({
      width: 360,
      lesson: detail({
        substitute: true,
        head: { id: "t2", name: "João Pereira" },
      }),
    });
    await ready();
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(
      document.documentElement.clientWidth || 360,
    );
    expect(await axeViolations(container)).toEqual([]);
  });

  describe("RF-AGE-03: janelas Editar Aula e Cancelar Aula", () => {
    const teachers = [
      { id: "t1", name: "Ana Souza" },
      { id: "t2", name: "João Pereira" },
    ];
    const stubTeachers = (status = 200) =>
      server.use(
        http.get("/api/v1/agenda", () =>
          status === 200
            ? HttpResponse.json({
                units: [],
                unit: { id: "u1", name: "Centro" },
                teachers,
                modalities: [],
                lessons: [],
                noClassDays: [],
                events: [],
              })
            : HttpResponse.json({ code: "X" }, { status }),
        ),
      );
    // O painel lê a aula de novo depois de gravar: `current` troca quando a gravação responde.
    const stateful = (changed: LessonDetail, initial: LessonDetail = detail()) => {
      let current = initial;
      const sent: unknown[] = [];
      server.use(
        http.get("/api/v1/agenda/lessons/:id", () => HttpResponse.json(current)),
        http.put("/api/v1/agenda/lessons/:id", async ({ request }) => {
          sent.push(await request.json());
          current = changed;
          return HttpResponse.json(changed);
        }),
        http.post("/api/v1/agenda/lessons/:id/cancel", async ({ request }) => {
          sent.push(await request.json());
          current = changed;
          return HttpResponse.json(changed);
        }),
      );
      return sent;
    };

    it("CA11: editar com esta e as seguintes e trocar o professor atualiza o painel", async () => {
      const user = userEvent.setup();
      setup();
      stubTeachers();
      const sent = stateful(
        detail({ startsAt: "18:30", substitute: true, head: teachers[0], teacher: teachers[1] }),
      );
      await ready();
      await pick(user, /^Editar Aula$/i);
      const dialog = await screen.findByRole("dialog", { name: /^Editar Aula$/i });
      await screen.findByRole("option", { name: /^João Pereira$/i });
      fireEvent.change(within(dialog).getByLabelText("Início"), { target: { value: "18:30" } });
      await user.selectOptions(within(dialog).getByLabelText("Professor da Aula"), "t2");
      await user.click(within(dialog).getByRole("radio", { name: /Esta e as seguintes/i }));
      await user.click(within(dialog).getByRole("button", { name: /^Salvar aula$/i }));
      expect((await screen.findAllByText("Substituição")).length).toBeGreaterThan(0);
      expect(screen.queryByRole("dialog", { name: /^Editar Aula$/i })).toBeNull();
      expect(screen.getByTestId("toast-live")).toHaveTextContent("Aula salva.");
      expect(sent).toEqual([
        { scope: "FOLLOWING", date: "2026-03-10", startsAt: "18:30", endsAt: "20:00", teacherId: "t2" },
      ]);
      expect(screen.getByText("Terça, 10/03/2026 · 18h30–20h · Centro")).toBeInTheDocument();
    });

    it("CA10: editar trocando o professor com Avisar a turma ligado abre o comunicado Troca de professor; desligado, só salva", async () => {
      const user = userEvent.setup();
      setup();
      stubTeachers();
      stateful(detail({ substitute: true, head: teachers[0], teacher: teachers[1] }));
      await ready();
      await pick(user, /^Editar Aula$/i);
      const dialog = await screen.findByRole("dialog", { name: /^Editar Aula$/i });
      await screen.findByRole("option", { name: /^João Pereira$/i });
      await user.selectOptions(within(dialog).getByLabelText("Professor da Aula"), "t2");
      await user.click(within(dialog).getByRole("switch", { name: /^Avisar a Turma$/i }));
      await user.click(within(dialog).getByRole("button", { name: /^Salvar aula$/i }));
      const notice = await screen.findByRole("dialog", { name: /^Avisar Turma$/i }, { timeout: 5000 });
      expect(await within(notice).findByLabelText("Tipo", undefined, { timeout: 5000 })).toHaveValue("TEACHER_CHANGE");
      expect(within(notice).getByRole("combobox", { name: /^Turma$/i })).toHaveValue("c1");
    });

    it("CA11 (issue 801): Editar, Corrigir e Cancelar Aula abrem sozinhas (um só dialog, sem gaveta por baixo) e a gaveta volta ao fechar; o aviso da turma também", async () => {
      const user = userEvent.setup();
      setup();
      stubTeachers();
      stateful(detail({ substitute: true, head: teachers[0], teacher: teachers[1] }));
      await ready();
      expect(screen.getAllByRole("dialog")).toHaveLength(1);
      for (const name of ["Editar Aula", "Cancelar Aula"]) {
        await pick(user, new RegExp(`^${name}$`, "i"));
        const dialog = await screen.findByRole("dialog", { name });
        expect(screen.getAllByRole("dialog")).toEqual([dialog]);
        // Fora do DOM, não só escondida pelo modal: o botão da gaveta não existe nem para a árvore oculta.
        expect(screen.queryByRole("button", { name: /^Avisar Turma$/i, hidden: true })).toBeNull();
        await user.click(within(dialog).getByRole("button", { name: /^Fechar$/i }));
        await waitFor(() => expect(screen.getAllByRole("dialog")).toHaveLength(1));
        expect(screen.getByRole("button", { name: /^Avisar Turma$/i })).toBeInTheDocument();
      }
      await pick(user, /^Editar Aula$/i);
      const edit = await screen.findByRole("dialog", { name: /^Editar Aula$/i });
      await screen.findByRole("option", { name: /^João Pereira$/i });
      await user.selectOptions(within(edit).getByLabelText("Professor da Aula"), "t2");
      await user.click(within(edit).getByRole("switch", { name: /^Avisar a Turma$/i }));
      await user.click(within(edit).getByRole("button", { name: /^Salvar aula$/i }));
      const notice = await screen.findByRole("dialog", { name: /^Avisar Turma$/i }, { timeout: 5000 });
      expect(screen.getAllByRole("dialog")).toEqual([notice]);
      expect(screen.queryByRole("button", { name: /^Avisar Turma$/i, hidden: true })).toBeNull();
    });

    it("CA10: editar sem Avisar a turma só salva", async () => {
      const user = userEvent.setup();
      setup();
      stubTeachers();
      stateful(detail({ startsAt: "18:30" }));
      await ready();
      await pick(user, /^Editar Aula$/i);
      const dialog = await screen.findByRole("dialog", { name: /^Editar Aula$/i });
      await screen.findByRole("option", { name: /^João Pereira$/i });
      fireEvent.change(within(dialog).getByLabelText("Início"), { target: { value: "18:30" } });
      await user.click(within(dialog).getByRole("button", { name: /^Salvar aula$/i }));
      await screen.findByText("Terça, 10/03/2026 · 18h30–20h · Centro");
      expect(screen.queryByRole("dialog", { name: /^Avisar Turma$/i })).toBeNull();
    });

    it("CA6 (#895): a 390 px o rodapé é uma linha: Avisar Turma visível e o ⋯ com Editar, Ver Turma e Cancelar Aula por último", async () => {
      setup({ width: 390 });
      await ready();
      const notify = await screen.findByRole("button", { name: /^Avisar Turma$/i });
      expect(notify.parentElement).toHaveClass("flex-nowrap");
      await userEvent.click(screen.getByRole("button", { name: /^Ações de / }));
      expect(screen.getAllByRole("menuitem").map((m) => m.textContent)).toEqual(["Editar aula", "Ver Turma", "Cancelar aula"]);
    });

    it("CA11: 409 e 422 aparecem na janela; fica aberta", async () => {
      const user = userEvent.setup();
      setup();
      stubTeachers();
      await ready();
      server.use(
        http.put("/api/v1/agenda/lessons/:id", () =>
          HttpResponse.json({ code: "CONFLICT", fields: [] }, { status: 409 }),
        ),
      );
      await pick(user, /^Editar Aula$/i);
      await screen.findByRole("option", { name: /^João Pereira$/i });
      await user.click(screen.getByRole("button", { name: /^Salvar aula$/i }));
      expect(await screen.findByText(/já existe aula da turma neste horário/i)).toBeInTheDocument();
      server.use(
        http.put("/api/v1/agenda/lessons/:id", () =>
          HttpResponse.json(
            { code: "UNPROCESSABLE", fields: [{ field: "teacherId", message: "Professor não ensina a modalidade." }] },
            { status: 422 },
          ),
        ),
      );
      await user.click(screen.getByRole("button", { name: /^Salvar aula$/i }));
      expect(await screen.findByText("Professor não ensina a modalidade.")).toBeInTheDocument();
      expect(screen.getByRole("dialog", { name: /^Editar Aula$/i })).toBeInTheDocument();
    });

    it("CA11: término antes do início é recusado na janela sem chamar o servidor", async () => {
      const user = userEvent.setup();
      setup();
      stubTeachers();
      await ready();
      await pick(user, /^Editar Aula$/i);
      await screen.findByRole("option", { name: /^João Pereira$/i });
      fireEvent.change(screen.getByLabelText(/^Término$/i), { target: { value: "18:00" } });
      await user.click(screen.getByRole("button", { name: /^Salvar aula$/i }));
      expect(await screen.findByText(/o término depois do início/)).toBeInTheDocument();
    });

    it("CA12: opções com erro 500 têm Tentar de novo; 403 mostra sem permissão", async () => {
      const user = userEvent.setup();
      setup();
      stubTeachers(500);
      await ready();
      await pick(user, /^Editar Aula$/i);
      const retry = await within(screen.getByRole("dialog")).findByRole("button", { name: /^Tentar de Novo$/i });
      stubTeachers();
      await user.click(retry);
      expect(await screen.findByRole("option", { name: /^João Pereira$/i })).toBeInTheDocument();
      await user.click(screen.getByRole("button", { name: /^Cancelar$/i }));
      stubTeachers(403);
      await pick(user, /^Editar Aula$/i);
      expect(await screen.findByText("Você Não Tem Acesso")).toBeInTheDocument();
    });

    it("CA7: aula concluída abre Corrigir professor, com motivo, sem data nem hora", async () => {
      const user = userEvent.setup();
      setup({ lesson: detail({ status: "COMPLETED", canCancel: false }) });
      stubTeachers();
      const sent = stateful(detail({ status: "COMPLETED", canCancel: false, teacher: teachers[1], substitute: true, head: teachers[0] }), detail({ status: "COMPLETED", canCancel: false }));
      await ready();
      expect(screen.queryByRole("button", { name: /^Editar Aula$/i })).toBeNull();
      await pick(user, /^Corrigir Professor$/i);
      const dialog = await screen.findByRole("dialog", { name: /^Corrigir Professor$/i });
      await screen.findByRole("option", { name: /^João Pereira$/i });
      expect(within(dialog).queryByLabelText("Data")).toBeNull();
      await user.selectOptions(within(dialog).getByLabelText("Professor que Deu a Aula"), "t2");
      await user.click(within(dialog).getByRole("button", { name: /^Salvar Correção$/i }));
      expect(await within(dialog).findByText("Informe o motivo da correção.")).toBeInTheDocument();
      await pickReason(user, within(dialog), "OTHER", "Troca registrada");
      await user.click(within(dialog).getByRole("button", { name: /^Salvar Correção$/i }));
      expect((await screen.findAllByText("Substituição")).length).toBeGreaterThan(0);
      expect(sent).toEqual([
        { scope: "THIS", date: "2026-03-10", startsAt: "19:00", endsAt: "20:00", teacherId: "t2", reason: "OTHER", reasonText: "Troca registrada" },
      ]);
    });

    it("CA11, D4: cancelar pede o texto em Outro, envia os canais e o painel mostra Cancelada, o motivo e o aviso pronto", async () => {
      const user = userEvent.setup();
      setup();
      const sent = stateful(
        detail({ status: "CANCELLED", cancelReason: "Chuva forte", cancelReasonCode: "OTHER", canEdit: false, canCancel: false }),
      );
      await ready();
      await pick(user, /^Cancelar Aula$/i);
      const dialog = await screen.findByRole("dialog", { name: /^Cancelar Aula$/i });
      expect(within(dialog).getByRole("checkbox", { name: /^Portal$/i })).toBeDisabled();
      await user.click(within(dialog).getByRole("button", { name: /^Cancelar Aula$/i }));
      expect(await within(dialog).findByText("Escolha o motivo.")).toBeInTheDocument();
      await pickReason(user, within(dialog), "OTHER");
      await user.click(within(dialog).getByRole("button", { name: /^Cancelar Aula$/i }));
      expect(await within(dialog).findByText("Descreva o motivo em 3 a 200 caracteres.")).toBeInTheDocument();
      await user.type(within(dialog).getByLabelText(/Descreva o Motivo/), "Chuva forte");
      await user.click(within(dialog).getByRole("checkbox", { name: /^E-mail$/i }));
      await user.click(within(dialog).getByRole("button", { name: /^Cancelar Aula$/i }));
      expect(await screen.findByText("Aviso Pronto")).toBeInTheDocument();
      expect(screen.getByTestId("toast-live")).toHaveTextContent("Aula cancelada.");
      expect(sent).toEqual([{ reason: "OTHER", reasonText: "Chuva forte", channels: ["EMAIL"] }]);
      expect(screen.getAllByText("Cancelada").length).toBeGreaterThan(0);
      expect(
        screen.getByText("A aula de Jiu-Jitsu Adulto de 10/03/2026, das 19:00 às 20:00, foi cancelada. Motivo: Chuva forte."),
      ).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /^Cancelar Aula$/i })).toBeNull();
      await user.click(await screen.findByRole("button", { name: /^Avisar Turma$/i }));
      const notice = await screen.findByRole("dialog", { name: /^Avisar Turma$/i }, { timeout: 5000 });
      expect(await within(notice).findByLabelText("Tipo", undefined, { timeout: 5000 })).toHaveValue("CANCELED_CLASS");
      expect(within(notice).getByRole("combobox", { name: /^Turma$/i })).toHaveValue("c1");
    });

    it("CA11: motivo por código é traduzido; não há WhatsApp; 409 aparece na janela", async () => {
      const user = userEvent.setup();
      setup();
      await ready();
      server.use(
        http.post("/api/v1/agenda/lessons/:id/cancel", () =>
          HttpResponse.json({ code: "CONFLICT", fields: [] }, { status: 409 }),
        ),
      );
      await pick(user, /^Cancelar Aula$/i);
      const dialog = await screen.findByRole("dialog", { name: /^Cancelar Aula$/i });
      expect(within(dialog).queryByRole("checkbox", { name: /WhatsApp/i })).toBeNull();
      await pickReason(user, within(dialog), "HOLIDAY");
      await user.click(within(dialog).getByRole("button", { name: /^Cancelar Aula$/i }));
      expect(await within(dialog).findByText(/já concluída ou cancelada/)).toBeInTheDocument();
      await user.click(within(dialog).getAllByRole("button", { name: /^Voltar$/i }).at(-1)!);
      expect(screen.queryByRole("dialog", { name: /^Cancelar Aula$/i })).toBeNull();
    });

    it("CA12: cancelada por código mostra o texto traduzido no painel", async () => {
      setup({
        lesson: detail({ status: "CANCELLED", cancelReasonCode: "HOLIDAY", canEdit: false, canCancel: false }),
      });
      await ready();
      expect(screen.getAllByText("Feriado").length).toBeGreaterThan(0);
    });

    it("CA14 (issue 657): aula cancelada pelo feriado com canTeachAnyway mostra Dar Aula Mesmo Assim; ao usar, a aula volta a Agendada com aviso", async () => {
      const user = userEvent.setup();
      let taught = false;
      const holiday = detail({ status: "CANCELLED", cancelReason: "Tiradentes", cancelReasonCode: "HOLIDAY", canEdit: false, canCancel: false, canTeachAnyway: true });
      setup({ respond: () => HttpResponse.json(taught ? detail() : holiday) });
      server.use(
        http.post("/api/v1/agenda/lessons/:id/teach-anyway", ({ params }) => {
          taught = params.id === "les1";
          return HttpResponse.json(detail());
        }),
      );
      await ready();
      await pick(user, /^Dar Aula Mesmo Assim$/i);
      expect(await screen.findByText("A aula voltou para Agendada.")).toBeInTheDocument();
      expect(taught).toBe(true);
      expect(await within(screen.getByRole("dialog")).findByText("Agendada")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /^Dar Aula Mesmo Assim$/i })).toBeNull();
    });

    it("CA14 (issue 657): sem canTeachAnyway o botão não aparece; 409 mostra a mensagem e mantém a aula cancelada", async () => {
      const user = userEvent.setup();
      setup({ lesson: detail({ status: "CANCELLED", cancelReasonCode: "HOLIDAY", canEdit: false, canCancel: false }) });
      await ready();
      expect(screen.queryByRole("button", { name: /^Dar Aula Mesmo Assim$/i })).toBeNull();
      cleanup();
      setup({ lesson: detail({ status: "CANCELLED", cancelReasonCode: "HOLIDAY", canEdit: false, canCancel: false, canTeachAnyway: true }) });
      server.use(http.post("/api/v1/agenda/lessons/:id/teach-anyway", () => HttpResponse.json({ code: "CONFLICT" }, { status: 409 })));
      await ready();
      await pick(user, /^Dar Aula Mesmo Assim$/i);
      expect(await screen.findByText("A aula já terminou ou não está mais cancelada pelo feriado. Nada foi salvo.")).toBeInTheDocument();
      expect(within(screen.getByRole("dialog")).getByText("Cancelada")).toBeInTheDocument();
      await user.click(screen.getByRole("button", { name: /^Ações de / }));
      expect(screen.getByRole("menuitem", { name: /^Dar Aula Mesmo Assim$/i })).toBeInTheDocument();
    });

    it("CA12: botões somem quando canEdit e canCancel são falsos", async () => {
      setup({ role: "TEACHER", lesson: detail({ canEdit: false, canCancel: false }) });
      await ready();
      expect(screen.queryByRole("button", { name: /^Editar Aula$/i })).toBeNull();
      expect(screen.queryByRole("button", { name: /^Cancelar Aula$/i })).toBeNull();
    });

    it.each([
      ["claro", false, "Editar Aula"],
      ["escuro", true, "Cancelar Aula"],
    ])("CA12: a 360 px, a janela aberta não tem violações no axe no tema %s", async (_n, dark, button) => {
      const user = userEvent.setup();
      setDevicePrefersDark(dark);
      setup({ width: 360 });
      stubTeachers();
      await ready();
      await pick(user, new RegExp(`^${button}$`, "i"));
      await screen.findByRole("dialog", { name: button });
      if (button === "Editar Aula") await screen.findByRole("option", { name: /^João Pereira$/i });
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(
        document.documentElement.clientWidth || 360,
      );
      expect(await axeViolations(document.body)).toEqual([]);
    });
  });

  it("CA9: no celular, o cartão da lista do dia leva ao painel", async () => {
    const day = todayIso();
    const view: AgendaData = {
      units: [{ id: "u1", name: "Centro" }],
      unit: { id: "u1", name: "Centro" },
      teachers: [],
      modalities: [],
      lessons: [
        {
          ...detail({ id: "x1", date: day }),
          teacher: { id: "t1", name: "Ana Souza" },
        },
      ],
      noClassDays: [],
      events: [],
    };
    server.use(http.get("/api/v1/agenda", () => HttpResponse.json(view)));
    setup({ width: 360, path: "/agenda" });
    const card = await screen.findByRole("link", { name: /Jiu-Jitsu Adulto/ });
    expect(card).toHaveAttribute("href", "/agenda/aulas/x1");
  });
});
