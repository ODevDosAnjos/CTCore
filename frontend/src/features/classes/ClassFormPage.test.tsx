import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter, useLocation } from "react-router";
import { App } from "@/App";
import { SessionProvider, type SessionView } from "@/features/auth/SessionProvider";
import { mockPermissions } from "@/mocks/permissions";
import { queryClient } from "@/lib/queryClient";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { ThemeProvider } from "@/theme/ThemeProvider";
import type { ClassDetail, ClassOptions } from "./useClasses";

const session = (role: string): SessionView => ({
  account: { id: "a", email: "x@x.com", name: "X" },
  links: [{ id: "l1", organizationId: "o", organizationName: "Alfa", role, unitIds: [] }],
  activeLinkId: "l1",
  twoFactor: { enabled: false, required: false },
});
const JJ_STYLES = [{ code: "GI", name: "Gi" }, { code: "NO_GI", name: "No-Gi" }];
const options: ClassOptions = {
  units: [
    { id: "u1", name: "Centro", modalities: [{ id: "m1", name: "Jiu-Jitsu", styles: JJ_STYLES }, { id: "m2", name: "Judô", styles: [] }], teachers: [{ id: "t1", name: "Ana Souza", modalityIds: ["m1", "m2"] }, { id: "t2", name: "João Lima", modalityIds: ["m1", "m2"] }], holidays: [{ code: "TIRADENTES", date: "2026-04-21" }] },
  ],
  ageRanges: [{ id: "r1", name: "Adulto", minAge: 18, maxAge: null }],
  levels: [{ code: "BEGINNER", name: "Iniciante" }, { code: "COMPETITION", name: "Competição" }],
};
const detail = (over: Partial<ClassDetail> = {}): ClassDetail => ({
  id: "c1",
  name: "Jiu-Jitsu Adulto",
  unit: { id: "u1", name: "Centro" },
  modality: { id: "m1", name: "Jiu-Jitsu" },
  ageRange: { id: "r1", name: "Adulto", minAge: 18, maxAge: null },
  style: null,
  level: null,
  schedule: [{ weekday: 1, startsAt: "19:00", endsAt: "20:00" }],
  head: { id: "t1", name: "Ana Souza" },
  assistants: [{ id: "t2", name: "João Lima" }],
  activeStudents: 0,
  status: "ACTIVE",
  withoutActiveHead: false,
  nextClass: null,
  lastChange: { at: "2026-10-01T15:00:00Z", by: "Ana Souza" },
  students: [],
  deactivation: { allowed: true, blockingStudents: 0, blockingList: [] },
  ...over,
});

let sent: { method: string; url: string; body: Record<string, unknown> }[];
let current: ClassDetail;

// Endereço atual, para conferir para onde a tela navegou.
function Where() {
  const { pathname, search } = useLocation();
  return <aside aria-label="endereço" data-testid="where">{pathname + search}</aside>;
}

function setup(opts: { role?: string; path?: string; klass?: ClassDetail; optionsResponse?: () => Response | Promise<Response> } = {}) {
  queryClient.clear(); // cada abertura nova começa sem dado guardado
  const role = opts.role ?? "COORDINATOR";
  const path = opts.path ?? "/turmas";
  sent = [];
  current = opts.klass ?? detail();
  server.use(
    http.get("/api/v1/auth/session", () => HttpResponse.json(session(role))),
    http.get("/api/v1/permissions", () => HttpResponse.json({ permissions: mockPermissions(role) })),
    http.get("/api/v1/units/current", () => HttpResponse.json({ id: "u1", name: "Centro", coverUrl: null, paymentAccount: null })),
    http.get("/api/v1/modalities", () => HttpResponse.json([])),
    http.get("/api/v1/teachers", () => HttpResponse.json({ items: [], page: 1, size: 100, total: 0 })),
    http.get("/api/v1/age-ranges", () => HttpResponse.json({ items: [] })),
    // Uma linha em qualquer página: a lista guardada de "pagina=2" não pode estar fora do intervalo ao voltar do formulário.
    http.get("/api/v1/classes", () => HttpResponse.json({ items: [detail()], page: 1, size: 25, total: 60, counts: { active: 1, inactive: 0 } })),
    http.get("/api/v1/classes/options", () => (opts.optionsResponse ? opts.optionsResponse() : HttpResponse.json(options))),
    http.get("/api/v1/classes/c1", () => HttpResponse.json(current)),
    http.get("/api/v1/classes/n1", () => HttpResponse.json(detail({ id: "n1", name: "Muay Thai Noite" }))),
    http.post("/api/v1/classes", async ({ request }) => {
      sent.push({ method: "POST", url: "/classes", body: (await request.json()) as Record<string, unknown> });
      return HttpResponse.json(detail({ id: "n1", name: "Muay Thai Noite" }), { status: 201 });
    }),
    http.put("/api/v1/classes/c1", async ({ request }) => {
      const body = (await request.json()) as Record<string, unknown>;
      sent.push({ method: "PUT", url: "/classes/c1", body });
      current = detail({ name: "Jiu-Jitsu · Adulto · Seg 19h", schedule: body.schedule as ClassDetail["schedule"] });
      return HttpResponse.json({ ...current, scheduleChanged: true });
    }),
  );
  return render(
    <ThemeProvider>
      <MemoryRouter initialEntries={[path]}>
        <Where />
        <SessionProvider>
          <App />
        </SessionProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
}

// RNF-59 (issue 801): Nova turma e Editar turma são telas; o "dialog" dos testes antigos é o corpo da página.
const openNew = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(await screen.findByRole("link", { name: "Nova turma" }));
  await screen.findByRole("heading", { name: "Nova Turma", level: 1 });
  return document.body;
};
const openEdit = async (user: ReturnType<typeof userEvent.setup>) => {
  await screen.findByRole("heading", { name: current.name });
  await waitFor(() => expect(screen.getByRole("button", { name: "Editar" })).toBeEnabled());
  await user.click(screen.getByRole("button", { name: "Editar" }));
  await screen.findByRole("heading", { name: "Editar Turma", level: 1 });
  await screen.findByRole("button", { name: "Salvar turma" });
  return document.body;
};

describe("ClassFormPage (RF-TUR-03, RNF-59)", () => {
  it("cria: exige modalidade, titular e um horário, sem campo de unidade; envia o corpo do contrato e leva ao painel", async () => {
    const user = userEvent.setup();
    setup();
    const dialog = await openNew(user);
    // issue 656 CA8: sem campo de nome; a prévia espera a modalidade e os horários.
    expect(await within(dialog).findByRole("status", { name: "Nome da Turma" })).toHaveTextContent("Escolha a modalidade, os dias e o horário para ver o nome");
    expect(within(dialog).queryByRole("textbox", { name: "Nome da Turma" })).toBeNull();
    await user.click(within(dialog).getByRole("button", { name: "Salvar turma" }));
    for (const text of ["Escolha a modalidade.", "Escolha o professor titular.", "Marque ao menos um dia com horário."]) {
      expect(within(dialog).getByText(text)).toBeInTheDocument();
    }
    expect(sent).toEqual([]);

    expect(within(dialog).queryByLabelText("Academia")).toBeNull();
    await user.selectOptions(within(dialog).getByLabelText("Modalidade"), "Judô");
    await user.selectOptions(within(dialog).getByLabelText("Professor Titular"), "Ana Souza");
    await user.type(within(dialog).getByLabelText("Professores Auxiliares"), "joão");
    await user.click(within(dialog).getByRole("button", { name: "João Lima" }));
    await user.click(within(dialog).getByRole("checkbox", { name: "Sexta-feira" }));
    expect(within(dialog).queryByLabelText("Capacidade")).toBeNull(); // issue 1282: a turma não tem limite de alunos
    await user.click(within(dialog).getByRole("button", { name: "Salvar turma" }));

    expect(await screen.findByRole("heading", { name: "Muay Thai Noite" })).toBeInTheDocument();
    expect(sent).toEqual([
      {
        method: "POST",
        url: "/classes",
        body: {
          style: null,
          level: null,
          modalityId: "m2",
          ageRangeId: null,
          schedule: [{ weekday: 5, startsAt: "19:00", endsAt: "20:00" }],
          headTeacherId: "t1",
          assistantIds: ["t2"],
          unitId: "u1",
        },
      },
    ]);
  });

  it("validações de horário", async () => {
    const user = userEvent.setup();
    setup();
    const dialog = await openNew(user);
    await user.selectOptions(await within(dialog).findByLabelText("Modalidade"), "Judô");
    await user.selectOptions(within(dialog).getByLabelText("Professor Titular"), "Ana Souza");
    expect(within(dialog).queryByLabelText("Início")).toBeNull(); // sem dia marcado não há horário
    await user.click(within(dialog).getByRole("checkbox", { name: "Segunda-feira" }));
    expect(within(dialog).getByLabelText("Início de Segunda-feira")).toHaveValue("19:00");
    expect(within(dialog).getByLabelText("Término de Segunda-feira")).toHaveValue("20:00");
    await user.clear(within(dialog).getByLabelText("Término de Segunda-feira"));
    await user.type(within(dialog).getByLabelText("Término de Segunda-feira"), "18:00");
    await user.click(within(dialog).getByRole("button", { name: "Salvar turma" }));
    expect(within(dialog).getByText("O término deve ser depois do início.")).toBeInTheDocument();
    expect(sent).toEqual([]);
    // CA14: o erro some ao corrigir, sem novo envio
  });

  it("erro 400 aparece no campo e 409 de nome gerado aparece no aviso, com a janela aberta (issue 656 CA9)", async () => {
    const user = userEvent.setup();
    setup();
    const fill = async (dialog: HTMLElement) => {
      await user.selectOptions(await within(dialog).findByLabelText("Modalidade"), "Judô");
      await user.selectOptions(within(dialog).getByLabelText("Professor Titular"), "Ana Souza");
      await user.click(within(dialog).getByRole("checkbox", { name: "Segunda-feira" }));
    };
    server.use(http.post("/api/v1/classes", () => HttpResponse.json({ code: "VALIDATION_ERROR", fields: [{ field: "headTeacherId", message: "professor inativo" }] }, { status: 400 })));
    const dialog = await openNew(user);
    await fill(dialog);
    await user.click(within(dialog).getByRole("button", { name: "Salvar turma" }));
    expect(await within(dialog).findByText("Professor inativo.")).toBeInTheDocument();
    expect(within(dialog).getByLabelText("Professor Titular")).toHaveAttribute("aria-invalid", "true");

    server.use(http.post("/api/v1/classes", () => HttpResponse.json({ code: "CONFLICT" }, { status: 409 })));
    await user.click(within(dialog).getByRole("button", { name: "Salvar turma" }));
    expect(await within(dialog).findByText("Já existe uma turma ativa com este nome na academia. Mude a faixa etária, o estilo, o nível ou público, ou o horário. Nada foi salvo.")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Nova Turma", level: 1 })).toBeInTheDocument();

    server.use(http.post("/api/v1/classes", () => HttpResponse.json({ code: "INTERNAL_ERROR" }, { status: 500 })));
    await user.click(within(dialog).getByRole("button", { name: "Salvar turma" }));
    expect(await within(dialog).findByText(/nada foi salvo/)).toBeInTheDocument();
  });

  it("edita: abre preenchido com a unidade fixa; mudar horário mostra Avisar a turma marcada e voltar esconde; salva e o painel atualiza", async () => {
    const user = userEvent.setup();
    setup({ path: "/turmas/c1" });
    const dialog = await openEdit(user);
    expect(await within(dialog).findByRole("status", { name: "Nome da Turma" })).toHaveTextContent("Jiu-Jitsu Adulto");
    expect(within(dialog).queryByRole("combobox", { name: "Academia" })).toBeNull();
    expect(within(dialog).getByRole("heading", { name: "Editar Turma" })).toHaveClass("uppercase");
    expect(within(dialog).getByLabelText("Estilo")).toHaveValue("");
    expect(within(dialog).getByLabelText("Nível ou Público")).toHaveValue("");
    expect(within(dialog).getByText(/Última alteração em .* por Ana/)).toBeInTheDocument();
    expect(within(dialog).getByLabelText("Modalidade")).toHaveValue("Jiu-Jitsu");
    expect(within(dialog).getByLabelText("Modalidade")).toHaveAttribute("readonly");
    expect(within(dialog).queryByText("A unidade não muda depois de criada.")).toBeNull();
    expect(within(dialog).getByLabelText("Faixa Etária")).toHaveValue("r1");
    expect(within(dialog).getByLabelText("Professor Titular")).toHaveValue("t1");
    expect(within(dialog).getByRole("button", { name: "Remover João Lima" })).toBeInTheDocument();
    expect(within(dialog).getByRole("checkbox", { name: "Segunda-feira" })).toBeChecked();
    expect(within(dialog).getByRole("checkbox", { name: "Terça-feira" })).not.toBeChecked();
    expect(within(dialog).getByLabelText("Início de Segunda-feira")).toHaveValue("19:00");
    expect(within(dialog).getByLabelText("Término de Segunda-feira")).toHaveValue("20:00");
    expect(within(dialog).queryByLabelText("Início de Terça-feira")).toBeNull();
    expect(within(dialog).queryByRole("checkbox", { name: "Avisar a Turma" })).toBeNull();
    expect(within(dialog).queryByText(/Você mudou os horários/)).toBeNull();

    const end = within(dialog).getByLabelText("Término de Segunda-feira");
    await user.clear(end);
    await user.type(end, "21:00");
    expect(within(dialog).getByRole("checkbox", { name: "Avisar a Turma" })).toBeChecked();
    expect(within(dialog).getByText("Você mudou os horários. As aulas futuras dos dias alterados serão refeitas, menos as alteradas à mão.")).toBeInTheDocument();
    await user.clear(end);
    await user.type(end, "20:00");
    expect(within(dialog).queryByRole("checkbox", { name: "Avisar a Turma" })).toBeNull();
    await user.clear(end);
    await user.type(end, "21:00");
    await user.click(within(dialog).getByRole("checkbox", { name: "Avisar a Turma" }));
    // Horários mudaram: a prévia passa ao nome gerado.
    expect(within(dialog).getByRole("status", { name: "Nome da Turma" })).toHaveTextContent("Jiu-Jitsu · Adulto · Seg 19h");
    await user.click(within(dialog).getByRole("button", { name: "Salvar turma" }));
    expect(await screen.findByRole("heading", { name: "Jiu-Jitsu · Adulto · Seg 19h" })).toBeInTheDocument();
    expect(sent[0].body).not.toHaveProperty("name");
    expect(sent[0].body).toMatchObject({ style: null, level: null, notifyClass: false, schedule: [{ weekday: 1, startsAt: "19:00", endsAt: "21:00" }], assistantIds: ["t2"] });
    expect(sent[0].body).not.toHaveProperty("unitId");
  });

  it("edição sem mudar horários não envia notifyClass", async () => {
    const user = userEvent.setup();
    setup({ path: "/turmas/c1" });
    const dialog = await openEdit(user);
    await within(dialog).findByRole("status", { name: "Nome da Turma" });
    await user.click(within(dialog).getByRole("button", { name: "Salvar turma" }));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0].body).not.toHaveProperty("notifyClass");
  });

  it("#1183 D2: trocar só o titular mostra Avisar a Turma marcada, sem o aviso das aulas refeitas, e envia notifyClass", async () => {
    const user = userEvent.setup();
    setup({ path: "/turmas/c1" });
    const dialog = await openEdit(user);
    const head = await within(dialog).findByLabelText("Professor Titular");
    const other = within(head).getAllByRole("option").find((o) => !["", "t1"].includes((o as HTMLOptionElement).value))!;
    await user.selectOptions(head, other);
    expect(within(dialog).getByRole("checkbox", { name: "Avisar a Turma" })).toBeChecked();
    expect(within(dialog).queryByText(/Você mudou os horários/)).toBeNull();
    await user.selectOptions(head, "t1");
    expect(within(dialog).queryByRole("checkbox", { name: "Avisar a Turma" })).toBeNull();
    await user.selectOptions(head, other);
    await user.click(within(dialog).getByRole("button", { name: "Salvar turma" }));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0].body).toMatchObject({ notifyClass: true });
  });

  it("CA11: titular inativo abre a janela curta; escolhido outro titular, os demais campos aparecem", async () => {
    const user = userEvent.setup();
    setup({ path: "/turmas/c1", klass: detail({ head: { id: "t9", name: "Sérgio Lopes" } }) });
    const dialog = await openEdit(user);
    expect(await within(dialog).findByLabelText("Professor Titular")).toHaveValue("");
    expect(within(dialog).getByText("Para salvar, troque o titular")).toBeInTheDocument();
    expect(within(dialog).queryByRole("option", { name: "Sérgio Lopes" })).toBeNull();
    expect(within(dialog).getByText("Sérgio Lopes está inativo. Escolha outro titular.")).toBeInTheDocument();
    expect(within(dialog).getByLabelText("Modalidade")).toHaveAttribute("readonly");
    expect(within(dialog).getByLabelText("Professores Auxiliares")).toBeInTheDocument();
    for (const hidden of ["Faixa Etária", "Estilo", "Nível ou Público"]) expect(within(dialog).queryByLabelText(hidden)).toBeNull();
    expect(within(dialog).queryByRole("checkbox", { name: "Segunda-feira" })).toBeNull();
    await user.click(within(dialog).getByRole("button", { name: "Salvar turma" }));
    expect(within(dialog).getByLabelText("Professor Titular")).toHaveAttribute("aria-invalid", "true");
    expect(sent).toEqual([]);

    await user.selectOptions(within(dialog).getByLabelText("Professor Titular"), "Ana Souza");
    expect(within(dialog).getByRole("checkbox", { name: "Segunda-feira" })).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Salvar turma" }));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0].body).toMatchObject({ headTeacherId: "t1", notifyClass: true });
  });

  it("CA11: titular que deixou de ensinar a modalidade usa a frase 'não ensina'", async () => {
    const user = userEvent.setup();
    setup({ path: "/turmas/c1", klass: detail({ modality: { id: "m3", name: "Muay Thai" }, head: { id: "t1", name: "Ana Souza" } }) });
    const dialog = await openEdit(user);
    expect(await within(dialog).findByText("Ana Souza não ensina Muay Thai. Escolha outro professor que a ensine.")).toBeInTheDocument();
  });

  it("CA10: auxiliares filtram por nome entre os professores da modalidade, sem o titular; chips removem", async () => {
    const user = userEvent.setup();
    setup();
    const dialog = await openNew(user);
    await user.selectOptions(await within(dialog).findByLabelText("Modalidade"), "Judô");
    await user.selectOptions(within(dialog).getByLabelText("Professor Titular"), "Ana Souza");
    const search = within(dialog).getByLabelText("Professores Auxiliares");
    await user.type(search, "a");
    expect(within(dialog).queryByRole("button", { name: "Ana Souza" })).toBeNull();
    await user.clear(search);
    await user.type(search, "lim");
    await user.click(within(dialog).getByRole("button", { name: "João Lima" }));
    await user.click(within(dialog).getByRole("button", { name: "Remover João Lima" }));
    expect(within(dialog).queryByRole("button", { name: "Remover João Lima" })).toBeNull();
  });

  it("#910 CA4: na edição, marcar outro dia usa o mesmo horário e salva um item por dia", async () => {
    const user = userEvent.setup();
    setup({ path: "/turmas/c1" });
    const dialog = await openEdit(user);
    await user.click(within(dialog).getByRole("checkbox", { name: "Sexta-feira" }));
    await user.click(within(dialog).getByRole("checkbox", { name: "Quarta-feira" }));
    expect(within(dialog).getByRole("status", { name: "Nome da Turma" })).toHaveTextContent("Jiu-Jitsu · Adulto · Seg, Qua e Sex 19h");
    await user.click(within(dialog).getByRole("button", { name: "Salvar turma" }));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0].body.schedule).toEqual([1, 3, 5].map((weekday) => ({ weekday, startsAt: "19:00", endsAt: "20:00" })));
    expect(sent[0].body).toMatchObject({ notifyClass: true });
  });

  it("RN-TUR-01 (issue 1282): marcar um dia copia o horário do anterior; mudar um não muda os outros; envia um item por dia", async () => {
    const user = userEvent.setup();
    setup();
    const dialog = await openNew(user);
    await within(dialog).findByRole("status", { name: "Nome da Turma" });
    const day = (name: string) => within(dialog).getByRole("checkbox", { name });
    const hours = (name: string) => ["Início", "Término"].map((part) => (within(dialog).getByLabelText(`${part} de ${name}`) as HTMLInputElement).value);
    const change = (label: string, value: string) => fireEvent.change(within(dialog).getByLabelText(label), { target: { value } });
    await user.selectOptions(within(dialog).getByLabelText("Modalidade"), "Judô");
    await user.selectOptions(within(dialog).getByLabelText("Professor Titular"), "Ana Souza");

    await user.click(day("Sexta-feira"));
    change("Início de Sexta-feira", "20:00");
    change("Término de Sexta-feira", "21:00");
    await user.click(day("Segunda-feira")); // sem dia antes, copia o próximo
    expect(hours("Segunda-feira")).toEqual(["20:00", "21:00"]);
    change("Início de Segunda-feira", "19:00");
    change("Término de Segunda-feira", "20:00");
    expect(hours("Sexta-feira")).toEqual(["20:00", "21:00"]);
    await user.click(day("Quarta-feira")); // copia o anterior, não o seguinte
    expect(hours("Quarta-feira")).toEqual(["19:00", "20:00"]);
    expect(within(dialog).getByRole("status", { name: "Nome da Turma" })).toHaveTextContent("Judô · Seg e Qua 19h, Sex 20h");

    await user.click(day("Sexta-feira"));
    expect(within(dialog).queryByLabelText("Início de Sexta-feira")).toBeNull();
    await user.click(day("Sexta-feira")); // volta com o horário que tinha
    expect(hours("Sexta-feira")).toEqual(["20:00", "21:00"]);

    await user.click(within(dialog).getByRole("button", { name: "Salvar turma" }));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0].body.schedule).toEqual([
      { weekday: 1, startsAt: "19:00", endsAt: "20:00" },
      { weekday: 3, startsAt: "19:00", endsAt: "20:00" },
      { weekday: 5, startsAt: "20:00", endsAt: "21:00" },
    ]);
  });

  it("issue 1282: o erro de ordem fica no próprio dia; o feriado da edição é só o dos dias que mudaram", async () => {
    const user = userEvent.setup();
    setup({ path: "/turmas/c1", klass: detail({ schedule: [{ weekday: 1, startsAt: "19:00", endsAt: "20:00" }, { weekday: 2, startsAt: "20:00", endsAt: "21:00" }] }) });
    const dialog = await openEdit(user);
    await within(dialog).findByRole("status", { name: "Nome da Turma" });
    const change = (label: string, value: string) => fireEvent.change(within(dialog).getByLabelText(label), { target: { value } });
    change("Término de Segunda-feira", "18:00");
    expect(within(dialog).queryByText(/Tiradentes/)).toBeNull(); // o feriado cai na terça, que não mudou
    await user.click(within(dialog).getByRole("button", { name: "Salvar turma" }));
    expect(within(dialog).getAllByText("O término deve ser depois do início.")).toHaveLength(1);
    expect(within(dialog).getByLabelText("Término de Segunda-feira")).toHaveAttribute("aria-invalid", "true");
    expect(within(dialog).getByLabelText("Término de Segunda-feira")).toHaveAccessibleDescription("O término deve ser depois do início.");
    expect(within(dialog).getByLabelText("Término de Terça-feira")).not.toHaveAttribute("aria-invalid");
    expect(sent).toEqual([]);
    change("Término de Segunda-feira", "20:00");
    change("Início de Terça-feira", "18:00");
    expect(within(dialog).queryByText("O término deve ser depois do início.")).toBeNull();
    expect(within(dialog).getByText(/Tiradentes · ter, 21\/04/)).toBeInTheDocument();
  });

  it("opções: com erro oferece Tentar de novo; carregando mostra Carregando; 403 mostra sem permissão", async () => {
    const user = userEvent.setup();
    let fail = true;
    const { unmount } = setup({ optionsResponse: () => (fail ? HttpResponse.json({ code: "INTERNAL_ERROR" }, { status: 500 }) : HttpResponse.json(options)) });
    const dialog = await openNew(user);
    const retry = await within(dialog).findByRole("button", { name: "Tentar de Novo" });
    fail = false;
    await user.click(retry);
    expect(await within(dialog).findByRole("status", { name: "Nome da Turma" })).toBeInTheDocument();
    unmount();

    const second = setup({ optionsResponse: () => new Promise(() => undefined) });
    const loading = await openNew(user);
    expect(within(loading).getByText("Carregando…")).toBeInTheDocument();
    second.unmount();

    setup({ optionsResponse: () => HttpResponse.json({ code: "FORBIDDEN" }, { status: 403 }) });
    const denied = await openNew(user);
    expect(await within(denied).findByText("Você Não Tem Acesso")).toBeInTheDocument();
  });

  it("quem não tem CLASSES_MANAGE não vê Nova turma", async () => {
    setup({ role: "TEACHER" });
    await waitFor(() => expect(screen.queryByText("Carregando…")).toBeNull());
    expect(screen.queryByRole("link", { name: "Nova turma" })).toBeNull();
  });

  it("CA8 (issue 801): Nova turma é link para a tela com a consulta; a trilha tem Operação e Turmas; Cancelar volta à lista com a consulta sem gravar", async () => {
    const user = userEvent.setup();
    setup({ path: "/turmas?pagina=2&status=ACTIVE" });
    await user.click(await screen.findByRole("link", { name: "Nova turma" }));
    await screen.findByRole("heading", { name: "Nova Turma", level: 1 });
    expect(screen.getByTestId("where").textContent).toBe("/turmas/nova?pagina=2&status=ACTIVE");
    const trail = screen.getByRole("navigation", { name: "Você Está em" });
    expect(within(trail).getByRole("link", { name: "Turmas" })).toHaveAttribute("href", "/turmas?pagina=2&status=ACTIVE");
    expect(screen.queryByRole("dialog")).toBeNull();
    await user.click(await screen.findByRole("button", { name: "Cancelar" }));
    expect(await screen.findByRole("heading", { name: "Turmas", level: 1 })).toBeInTheDocument();
    expect(screen.getByTestId("where").textContent).toBe("/turmas?pagina=2&status=ACTIVE");
    expect(sent).toEqual([]);
  });

  it("CA8 (issue 801): Editar turma tem a trilha até a ficha e Cancelar volta à ficha sem gravar", async () => {
    const user = userEvent.setup();
    setup({ path: "/turmas/c1?pagina=2" });
    await openEdit(user);
    expect(screen.getByTestId("where").textContent).toBe("/turmas/c1/editar?pagina=2");
    const trail = screen.getByRole("navigation", { name: "Você Está em" });
    await waitFor(() => expect(within(trail).getByRole("link", { name: "Jiu-Jitsu Adulto" })).toHaveAttribute("href", "/turmas/c1?pagina=2"));
    await user.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(await screen.findByRole("heading", { name: "Jiu-Jitsu Adulto", level: 1 })).toBeInTheDocument();
    expect(screen.getByTestId("where").textContent).toBe("/turmas/c1?pagina=2");
    expect(sent).toEqual([]);
  });

  it("Editar fica desativado em turma desativada", async () => {
    setup({ path: "/turmas/c1", klass: detail({ status: "INACTIVE" }) });
    await screen.findByRole("heading", { name: "Jiu-Jitsu Adulto" });
    expect(screen.getByRole("button", { name: "Editar" })).toBeDisabled();
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("a 360 px a janela não tem violações no axe no tema %s", async (_n, dark) => {
    setDevicePrefersDark(dark);
    window.innerWidth = 360;
    const user = userEvent.setup();
    setup({ path: "/turmas/c1", klass: detail({ schedule: [{ weekday: 1, startsAt: "19:00", endsAt: "20:00" }, { weekday: 5, startsAt: "20:00", endsAt: "21:00" }] }) });
    const dialog = await openEdit(user);
    await within(dialog).findByRole("status", { name: "Nome da Turma" });
    expect(await axeViolations(dialog)).toEqual([]);
  });

  it("issue 656 CA8, RN-TUR-01: a prévia mostra o nome gerado com faixa, estilo, nível e horários", async () => {
    const user = userEvent.setup();
    setup();
    const dialog = await openNew(user);
    const name = await within(dialog).findByRole("status", { name: "Nome da Turma" });
    await user.selectOptions(within(dialog).getByLabelText("Modalidade"), "Jiu-Jitsu");
    await user.selectOptions(within(dialog).getByLabelText("Faixa Etária"), "Adulto");
    await user.selectOptions(within(dialog).getByLabelText("Estilo"), "No-Gi");
    await user.selectOptions(within(dialog).getByLabelText("Nível ou Público"), "Iniciante");
    expect(name).toHaveTextContent("Escolha a modalidade, os dias e o horário para ver o nome");
    await user.click(within(dialog).getByRole("checkbox", { name: "Segunda-feira" }));
    await user.click(within(dialog).getByRole("checkbox", { name: "Quarta-feira" }));
    expect(name).toHaveTextContent("Jiu-Jitsu · Adulto · No-Gi · Iniciante · Seg e Qua 19h");
    await user.selectOptions(within(dialog).getByLabelText("Professor Titular"), "Ana Souza");
    await user.click(within(dialog).getByRole("button", { name: "Salvar turma" }));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0].body).toMatchObject({ style: "NO_GI", level: "BEGINNER", ageRangeId: "r1" });
  });

  it("RN-MOD-05: Estilo só aparece em modalidade com lista, mostra só os dela e é limpo ao trocar; o nível vale para todas", async () => {
    const user = userEvent.setup();
    setup();
    const dialog = await openNew(user);
    await within(dialog).findByRole("status", { name: "Nome da Turma" });
    expect(within(dialog).queryByLabelText("Estilo")).toBeNull(); // sem modalidade escolhida
    expect(within(dialog).getByLabelText("Nível ou Público")).toBeInTheDocument();
    await user.selectOptions(within(dialog).getByLabelText("Modalidade"), "Jiu-Jitsu");
    const style = within(dialog).getByLabelText("Estilo");
    expect(within(style).getAllByRole("option").map((o) => o.textContent)).toEqual(["Nenhum", "Gi", "No-Gi"]);
    await user.selectOptions(style, "Gi");
    await user.selectOptions(within(dialog).getByLabelText("Nível ou Público"), "Competição");
    await user.selectOptions(within(dialog).getByLabelText("Modalidade"), "Judô");
    expect(within(dialog).queryByLabelText("Estilo")).toBeNull();
    expect(within(dialog).getByLabelText("Nível ou Público")).toHaveValue("COMPETITION");
    await user.selectOptions(within(dialog).getByLabelText("Modalidade"), "Jiu-Jitsu");
    expect(within(dialog).getByLabelText("Estilo")).toHaveValue("");
    await user.selectOptions(within(dialog).getByLabelText("Modalidade"), "Judô");
    await user.selectOptions(within(dialog).getByLabelText("Professor Titular"), "Ana Souza");
    await user.click(within(dialog).getByRole("checkbox", { name: "Segunda-feira" }));
    await user.click(within(dialog).getByRole("button", { name: "Salvar turma" }));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0].body).toMatchObject({ modalityId: "m2", style: null, level: "COMPETITION" });
  });

  it("RN-MOD-05: a edição abre com o estilo e o nível gravados e o erro do servidor cai no campo Estilo", async () => {
    const user = userEvent.setup();
    setup({ path: "/turmas/c1", klass: detail({ style: JJ_STYLES[0], level: { code: "BEGINNER", name: "Iniciante" } }) });
    server.use(http.put("/api/v1/classes/c1", () => HttpResponse.json({ code: "VALIDATION_ERROR", fields: [{ field: "style", message: "escolha um estilo da modalidade" }] }, { status: 400 })));
    const dialog = await openEdit(user);
    expect(await within(dialog).findByLabelText("Estilo")).toHaveValue("GI");
    expect(within(dialog).getByLabelText("Nível ou Público")).toHaveValue("BEGINNER");
    await user.click(within(dialog).getByRole("button", { name: "Salvar turma" }));
    expect(await within(dialog).findByText("Escolha um estilo da modalidade.")).toBeInTheDocument();
    expect(within(dialog).getByLabelText("Estilo")).toHaveAttribute("aria-invalid", "true");
  });

  it("issue 656 CA10: avisa os feriados das próximas 8 semanas nos dias da turma; na edição só depois de mudar os horários", async () => {
    const user = userEvent.setup();
    setup();
    const dialog = await openNew(user);
    await within(dialog).findByRole("status", { name: "Nome da Turma" });
    await user.click(within(dialog).getByRole("checkbox", { name: "Segunda-feira" }));
    expect(within(dialog).queryByText(/Tiradentes/)).toBeNull();
    await user.click(within(dialog).getByRole("checkbox", { name: "Terça-feira" }));
    expect(within(dialog).getByText("Feriados nos dias da turma nas próximas 8 semanas: Tiradentes · ter, 21/04")).toBeInTheDocument();
  });

  it("issue 656 CA10: na edição o aviso de feriado só aparece com horário mudado", async () => {
    const user = userEvent.setup();
    setup({ path: "/turmas/c1", klass: detail({ schedule: [{ weekday: 2, startsAt: "19:00", endsAt: "20:00" }] }) });
    const dialog = await openEdit(user);
    await within(dialog).findByRole("status", { name: "Nome da Turma" });
    expect(within(dialog).queryByText(/Tiradentes/)).toBeNull();
    const end = within(dialog).getByLabelText("Término de Terça-feira");
    await user.clear(end);
    await user.type(end, "21:00");
    expect(within(dialog).getByText(/Tiradentes · ter, 21\/04/)).toBeInTheDocument();
  });
});
