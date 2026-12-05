import { pickReason } from "@/test/reason";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { App } from "@/App";
import { addDays, br, todayIso } from "@/features/agenda/agendaDates";
import { SessionProvider, type SessionView } from "@/features/auth/SessionProvider";
import { mockPermissions } from "@/mocks/permissions";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDeviceNarrow, setDevicePrefersDark } from "@/test/device";
import { ThemeProvider } from "@/theme/ThemeProvider";
import type { Holiday, NoClassDayItem, NoClassDayList } from "./useNoClassDays";

const session = (role: string): SessionView => ({
  account: { id: "a", email: "x@x.com", name: "X" },
  links: [{ id: "l1", organizationId: "o", organizationName: "Alfa", role, unitIds: [] }],
  activeLinkId: "l1",
  twoFactor: { enabled: false, required: false },
});

const day = (over: Partial<NoClassDayItem> = {}): NoClassDayItem => ({
  id: "d1",
  unit: { id: "u1", name: "Centro" },
  startsOn: addDays(todayIso(), 5),
  endsOn: addDays(todayIso(), 6),
  reason: null,
  reasonText: "Recesso de verão",
  origin: "COORDINATOR",
  allClasses: true,
  classes: [],
  notice: { mode: "NONE", sendAt: null, status: "NOT_NOTIFIED", sentAt: null },
  cancelledLessons: 2,
  canEdit: true,
  unitsInBatch: 1,
  createdBy: { id: "a1", name: "Ana Coord" },
  ...over,
});
// RN-AGE-09: feriado automático; o aviso sai 7 dias antes.
const holiday = (over: Partial<Holiday> = {}): Holiday => ({
  id: "h1",
  code: "TIRADENTES",
  date: addDays(todayIso(), 30),
  affectedLessons: 3,
  notice: { mode: "SCHEDULED", sendAt: "2027-01-02T12:00:00Z", status: "SCHEDULED", sentAt: null },
  ...over,
});
const view = (over: Partial<NoClassDayList> = {}): NoClassDayList => ({
  units: [{ id: "u1", name: "Centro" }],
  unit: { id: "u1", name: "Centro" },
  days: [day()],
  holidays: [
    holiday(),
    holiday({ id: "h2", code: "CHRISTMAS", date: addDays(todayIso(), 60), affectedLessons: 0, notice: { mode: "SCHEDULED", sendAt: "2027-02-01T12:00:00Z", status: "NOT_NOTIFIED", sentAt: null } }),
    holiday({ id: "h3", code: "NEW_YEAR", date: addDays(todayIso(), 90), affectedLessons: 1, notice: { mode: "SCHEDULED", sendAt: "2027-03-03T12:00:00Z", status: "SENT", sentAt: "2027-03-03T12:00:00Z" } }),
  ],
  ...over,
});

type Call = { method: string; url: URL; body?: Record<string, unknown> };

// Data fixa: quinta, 10/12/2026, meio-dia em São Paulo. Só Date, para o user-event e o MSW seguirem.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-10T15:00:00Z"));
});
afterEach(() => vi.useRealTimers());
let calls: Call[];

function setup(opts: { role?: string; width?: number; list?: () => Response | Promise<Response>; failWith?: number; classes?: boolean } = {}) {
  calls = [];
  window.innerWidth = opts.width ?? 1280;
  window.history.replaceState(null, "", "/feriados-e-recessos");
  const role = opts.role ?? "COORDINATOR";
  const lessons = [
    { id: "l1", date: addDays(todayIso(), 5), startsAt: "19:00", endsAt: "20:00", class: { id: "c1", name: "Jiu-Jitsu Adulto" }, title: null },
    { id: "l2", date: addDays(todayIso(), 6), startsAt: "18:00", endsAt: "19:00", class: null, title: "Seminário" },
  ];
  const record = async (request: Request) => calls.push({ method: request.method, url: new URL(request.url), body: request.method === "GET" ? undefined : await request.clone().json().catch(() => undefined) });
  server.use(
    http.get("/api/v1/auth/session", () => HttpResponse.json(session(role))),
    http.get("/api/v1/permissions", () => HttpResponse.json({ permissions: mockPermissions(role) })),
    http.get("/api/v1/units/reachable", () => HttpResponse.json({ allUnits: true, units: [{ id: "u1", name: "Centro", shortName: "c" }, { id: "u2", name: "Norte", shortName: "n" }] })),
    http.get("/api/v1/classes", () => (opts.classes === false ? HttpResponse.json({ items: [] }) : HttpResponse.json({ items: [{ id: "c1", name: "Jiu-Jitsu Adulto" }, { id: "c2", name: "Judô Infantil" }] }))),
    http.get("/api/v1/no-class-days/preview", async ({ request }) => {
      await record(request);
      return HttpResponse.json({ units: [{ unit: { id: "u1", name: "Centro" }, lessons }] });
    }),
    http.get("/api/v1/no-class-days", async ({ request }) => {
      await record(request);
      return opts.list ? opts.list() : HttpResponse.json(view());
    }),
    http.post("/api/v1/no-class-days", async ({ request }) => {
      await record(request);
      if (opts.failWith) return HttpResponse.json({ code: "X", fields: opts.failWith === 422 ? [{ field: "classIds", message: "escolha turmas ativas da unidade" }] : [] }, { status: opts.failWith });
      return HttpResponse.json([day({ id: "new" })], { status: 201 });
    }),
    http.put("/api/v1/no-class-days/:id", async ({ request }) => {
      await record(request);
      return HttpResponse.json(day());
    }),
    http.delete("/api/v1/no-class-days/:id", async ({ request }) => {
      await record(request);
      return opts.failWith ? HttpResponse.json({ code: "X" }, { status: opts.failWith }) : new HttpResponse(null, { status: 204 });
    }),
  );
  return render(
    <ThemeProvider>
      <MemoryRouter initialEntries={["/feriados-e-recessos"]}>
        <SessionProvider>
          <App />
        </SessionProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
}

const ready = () => screen.findByRole("heading", { name: "Feriados e Recessos", level: 1 });
const writes = () => calls.filter((c) => c.method !== "GET");

describe("NoClassDaysPage", () => {
  it("CA11: título sem subtítulo; Feriados com data e dia da semana, nome, aulas afetadas, aviso, Não Avisar e Ver Aulas; Recessos e Outros Dias com os lançados", async () => {
    setup();
    await ready();
    expect(screen.getByRole("heading", { level: 1 }).closest("header")!.querySelector("p")).toBeNull();
    const holidays = (await screen.findByRole("heading", { name: "Feriados" })).closest("section")!;
    const hRows = within(holidays).getAllByRole("row");
    // 10/12/2026 + 30 = 09/01/2027, um sábado.
    expect(within(hRows[1]).getByText(`${br(addDays(todayIso(), 30))} · sábado`)).toBeInTheDocument();
    expect(within(hRows[1]).getByText("Tiradentes")).toBeInTheDocument();
    expect(within(hRows[1]).getByText("3 aulas")).toBeInTheDocument();
    expect(within(hRows[1]).getByText("Agendado para 02/01")).toBeInTheDocument();
    expect(within(hRows[1]).getByRole("button", { name: `Não avisar Tiradentes, ${br(addDays(todayIso(), 30))}` })).toHaveTextContent("Não Avisar");
    const lessons = within(hRows[1]).getByRole("link", { name: `Ver as aulas de Tiradentes, ${br(addDays(todayIso(), 30))}` });
    expect(lessons).toHaveTextContent("Ver Aulas");
    expect(lessons).toHaveAttribute("href", `/agenda?semana=${addDays(todayIso(), 30)}`);
    expect(within(hRows[2]).getByText("Natal")).toBeInTheDocument();
    expect(within(hRows[2]).getByText("Nenhuma aula")).toBeInTheDocument();
    expect(within(hRows[2]).getByText("Não avisado")).toBeInTheDocument();
    // Aviso já enviado não oferece "Não Avisar".
    expect(within(hRows[3]).getByText("Enviado")).toBeInTheDocument();
    expect(within(hRows[3]).queryByRole("button")).toBeNull();
    const days = screen.getByRole("heading", { name: "Recessos e Outros Dias" }).closest("section")!;
    const row = within(days).getAllByRole("row")[1];
    expect(within(row).getByText(`${br(addDays(todayIso(), 5))} a ${br(addDays(todayIso(), 6))}`)).toBeInTheDocument();
    expect(within(row).getByText("Recesso de verão")).toBeInTheDocument();
    expect(within(row).getByText("Todas")).toBeInTheDocument();
    expect(within(row).getByText("Coordenador")).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Criado por" })).toBeInTheDocument();
    expect(within(row).getByText("Ana Coord")).toBeInTheDocument();
    expect(within(row).getByText("Não avisado")).toBeInTheDocument();
    expect(screen.queryByText(/sugerid|Ignorar|Confirmar/)).toBeNull();
  });

  it("CA11: selos Enviado e Agendado, origem com unidades, Avisar só sem aviso, ícone de desfazer com nome", async () => {
    const sent = day({ id: "d2", reason: null, reasonText: "Reforma", origin: "COORDINATOR", unitsInBatch: 2, notice: { mode: "NOW", sendAt: null, status: "SENT", sentAt: "2026-01-02T12:00:00Z" } });
    const sched = day({ id: "d3", reason: null, reasonText: "Obra", origin: "UNIT", notice: { mode: "SCHEDULED", sendAt: "2026-03-05T15:00:00Z", status: "SCHEDULED", sentAt: null } });
    setup({ list: () => HttpResponse.json(view({ days: [day(), sent, sched], holidays: [] })) });
    await ready();
    expect(await screen.findByText("Enviado")).toBeInTheDocument();
    expect(screen.getByText("Agendado para 05/03")).toBeInTheDocument();
    expect(screen.getByText("Coordenador (2 unidades)")).toBeInTheDocument();
    expect(screen.getByText("Unidade")).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: /^Avisar/ })).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Desfazer Reforma" })).toBeInTheDocument();
  });

  it("R5: Não Avisar chama a rota do feriado, mostra o aviso e refaz a lista; sem o aviso agendado o botão some", async () => {
    const user = userEvent.setup();
    let skipped = false;
    setup({
      list: () =>
        HttpResponse.json(view({ holidays: [holiday(skipped ? { notice: { mode: "NONE", sendAt: null, status: "NOT_NOTIFIED", sentAt: null } } : {})] })),
    });
    server.use(
      http.post("/api/v1/no-class-days/:id/skip-notice", ({ request }) => {
        calls.push({ method: request.method, url: new URL(request.url) });
        skipped = true;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    await ready();
    await user.click(await screen.findByRole("button", { name: `Não avisar Tiradentes, ${br(addDays(todayIso(), 30))}` }));
    expect(await screen.findByText("O feriado não será avisado.")).toBeInTheDocument();
    expect(writes()[0].url.pathname).toBe("/api/v1/no-class-days/h1/skip-notice");
    await waitFor(() => expect(screen.queryByRole("button", { name: /^Não avisar/ })).toBeNull());
    expect(await screen.findAllByText("Não avisado")).not.toHaveLength(0);
  });

  it("R5: Não Avisar com a API falhando mostra o erro e mantém o botão", async () => {
    const user = userEvent.setup();
    setup({ list: () => HttpResponse.json(view({ days: [], holidays: [holiday()] })) });
    server.use(http.post("/api/v1/no-class-days/:id/skip-notice", () => new HttpResponse(null, { status: 500 })));
    await ready();
    await user.click(await screen.findByRole("button", { name: /^Não avisar Tiradentes/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Não foi possível mudar o aviso. Tente de novo. Nada foi salvo.");
    expect(screen.getByRole("button", { name: /^Não avisar Tiradentes/ })).toBeInTheDocument();
  });

  it("CA11: com feriado e sem recesso, o vazio não aparece (sem nada, ver o teste dos quatro estados)", async () => {
    setup({ list: () => HttpResponse.json(view({ days: [], holidays: [holiday()] })) });
    await ready();
    expect(await screen.findByText("Tiradentes")).toBeInTheDocument();
    expect(screen.queryByText("Nenhum feriado ou recesso")).toBeNull();
    expect(screen.queryByRole("heading", { name: "Recessos e Outros Dias" })).toBeNull();
  });

  it("CA11: a 360 px o botão vai ao pé em largura total e feriados e recessos são cartões", async () => {
    setDeviceNarrow(true);
    setup({ width: 360 });
    await ready();
    expect(await screen.findByRole("heading", { name: "Feriados" })).toBeInTheDocument();
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.getByText("3 aulas · Agendado para 02/01")).toBeInTheDocument();
    expect(screen.getByText(/2 aulas canceladas · Não avisado/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^Ver as aulas de Tiradentes/ })).toBeInTheDocument();
    const button = screen.getByRole("button", { name: "Novo Recesso" });
    expect(button).toHaveClass("w-full");
    expect(screen.getByRole("heading", { level: 1 }).closest("header")!.contains(button)).toBe(false);
  });

  it("CA12: a janela oferece Avisar Agora, Agendar e Não Avisar, sem a nota das comunicações; agendar a menos de 24 h mostra o erro no campo e não envia", async () => {
    const user = userEvent.setup();
    setup();
    await ready();
    await user.click(await screen.findByRole("button", { name: "Novo Recesso" }));
    const dialog = await screen.findByRole("dialog", { name: "Novo Recesso" });
    for (const name of ["Avisar Agora", "Agendar", "Não Avisar"]) expect(within(dialog).getByRole("radio", { name })).toBeInTheDocument();
    expect(within(dialog).queryByText(/O envio chega com as comunicações/)).toBeNull();
    fireEvent.change(within(dialog).getByLabelText("De *"), { target: { value: addDays(todayIso(), 5) } });
    await pickReason(user, within(dialog), "OTHER", "Recesso");
    await user.click(within(dialog).getByRole("radio", { name: "Agendar" }));
    const sendAt = within(dialog).getByLabelText("Enviar em");
    expect(sendAt).toHaveAttribute("max", `${addDays(todayIso(), 4)}T00:00`);
    fireEvent.change(sendAt, { target: { value: `${addDays(todayIso(), 4)}T10:00` } });
    await user.click(within(dialog).getByRole("button", { name: "Lançar" }));
    expect(await within(dialog).findByText("O aviso precisa sair até 24 horas antes do início.")).toBeInTheDocument();
    expect(writes()).toHaveLength(0);
  });

  it("CA17: novo recesso com prévia das aulas, aviso agendado e turmas escolhidas", async () => {
    const user = userEvent.setup();
    setup();
    await ready();
    await user.click(await screen.findByRole("button", { name: "Novo Recesso" }));
    const dialog = await screen.findByRole("dialog", { name: "Novo Recesso" });
    // O aviso agendado sai até 24 h antes do início: o recesso começa em 5 dias.
    fireEvent.change(within(dialog).getByLabelText("De *"), { target: { value: addDays(todayIso(), 5) } });
    await pickReason(user, within(dialog), "OTHER", "Evento da academia");
    expect(await within(dialog).findByText(/^2 aulas ficam canceladas, de \d\d\/\d\d a \d\d\/\d\d\.$/)).toBeInTheDocument();
    expect(within(dialog).getByText("Nenhuma aula experimental marcada no período.")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("radio", { name: "Só algumas turmas" }));
    await user.click(within(dialog).getByRole("button", { name: "Lançar" }));
    expect(await within(dialog).findByText("Escolha ao menos uma turma.")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("checkbox", { name: "Judô Infantil" }));
    await waitFor(() => expect(calls.at(-1)!.url.searchParams.getAll("classIds")).toEqual(["c2"]));
    await user.click(within(dialog).getByRole("radio", { name: "Agendar" }));
    await user.type(within(dialog).getByLabelText("Enviar em"), `${addDays(todayIso(), 1)}T09:00`);
    await user.click(within(dialog).getByRole("button", { name: "Lançar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    const body = writes()[0].body as { classIds: string[]; notice: { mode: string; sendAt: string }; holiday?: boolean };
    expect(body.classIds).toEqual(["c2"]);
    expect(body.notice.mode).toBe("SCHEDULED");
    expect(new Date(body.notice.sendAt).getTime()).toBe(new Date(`${addDays(todayIso(), 1)}T09:00`).getTime());
    expect(body.holiday).toBeUndefined();
  });

  it("CA8: prévia sem aulas e prévia com erro e Tentar de novo", async () => {
    const user = userEvent.setup();
    setup();
    let fail = true;
    server.use(
      http.get("/api/v1/no-class-days/preview", () => (fail ? HttpResponse.json({ code: "X" }, { status: 500 }) : HttpResponse.json({ units: [{ unit: { id: "u1", name: "Centro" }, lessons: [] }] }))),
    );
    await ready();
    await user.click(await screen.findByRole("button", { name: "Novo Recesso" }));
    const dialog = await screen.findByRole("dialog", { name: "Novo Recesso" });
    fail = false;
    await user.click(await within(dialog).findByRole("button", { name: "Tentar de novo" }));
    expect(await within(dialog).findByText("Nenhuma aula será cancelada nesse período.")).toBeInTheDocument();
    expect(within(dialog).queryByText("A mensalidade não muda.")).toBeNull();
  });

  it("CA17: só o Coordenador escolhe várias unidades; com mais de uma, turmas ficam bloqueadas", async () => {
    const user = userEvent.setup();
    const two = view({ units: [{ id: "u1", name: "Centro" }, { id: "u2", name: "Norte" }] });
    setup({ list: () => HttpResponse.json(two) });
    await ready();
    await user.click(await screen.findByRole("button", { name: "Novo Recesso" }));
    const dialog = await screen.findByRole("dialog", { name: "Novo Recesso" });
    await user.click(within(dialog).getByRole("button", { name: "Norte" }));
    expect(within(dialog).getByText("Para limitar a turmas, escolha uma só unidade.")).toBeInTheDocument();
    await pickReason(user, within(dialog), "OTHER", "Recesso");
    await user.click(within(dialog).getByRole("button", { name: "Lançar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect((writes()[0].body as { unitIds: string[] }).unitIds).toEqual(["u1", "u2"]);
  });

  it("CA17: o Administrador não vê a escolha de várias unidades", async () => {
    const user = userEvent.setup();
    setup({ role: "ADMINISTRATOR", list: () => HttpResponse.json(view({ units: [{ id: "u1", name: "Centro" }, { id: "u2", name: "Norte" }] })) });
    await ready();
    await user.click(await screen.findByRole("button", { name: "Novo Recesso" }));
    const dialog = await screen.findByRole("dialog", { name: "Novo Recesso" });
    expect(within(dialog).queryByRole("button", { name: "Norte" })).toBeNull();
    expect(within(dialog).getByText("Unidade: Centro")).toBeInTheDocument();
  });

  it("CA26 (#82): Avisar abre o comunicado do dia ainda não avisado, com a unidade, o período e o motivo; o dia enviado não oferece o botão", async () => {
    const sent = day({ id: "d2", reason: null, reasonText: "Reforma", notice: { mode: "NOW", sendAt: null, status: "SENT", sentAt: "2026-01-02T10:00:00Z" } });
    setup({ list: () => HttpResponse.json(view({ days: [day(), sent] })) });
    await ready();
    const link = await screen.findByRole("link", { name: /^Avisar/ });
    const href = new URL(link.getAttribute("href")!, "http://x");
    expect(href.pathname).toBe("/comunicados/novo");
    expect(Object.fromEntries(href.searchParams)).toEqual({ type: "NO_CLASS_DAY", unitId: "u1", startsOn: addDays(todayIso(), 5), endsOn: addDays(todayIso(), 6), reason: "Recesso de verão", noClassDayId: "d1" });
    expect(screen.getAllByRole("link", { name: /^Avisar/ })).toHaveLength(1);
  });

  it("CA17: editar troca os campos pelo PUT; desfazer pede confirmação e envia o aviso das turmas", async () => {
    const user = userEvent.setup();
    setup();
    await ready();
    await user.click(await screen.findByRole("button", { name: "Editar Recesso de verão" }));
    const edit = await screen.findByRole("dialog", { name: "Editar Recesso" });
    const reason = within(edit).getByLabelText(/Descreva o motivo/);
    expect(reason).toHaveValue("Recesso de verão");
    await user.clear(reason);
    await user.type(reason, "Reforma");
    await user.click(within(edit).getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(writes()[0]).toMatchObject({ method: "PUT", body: { reason: "OTHER", reasonText: "Reforma", unitIds: ["u1"] } });
    expect(writes()[0].url.pathname).toBe("/api/v1/no-class-days/d1");

    await user.click(await screen.findByRole("button", { name: "Desfazer Recesso de verão" }));
    const undo = await screen.findByRole("dialog", { name: "Desfazer Recesso" });
    expect(within(undo).getByText("As aulas canceladas por este recesso voltam a Agendada.")).toBeInTheDocument();
    await user.click(within(undo).getByRole("checkbox", { name: "Avisar as turmas" }));
    await user.click(within(undo).getByRole("button", { name: "Desfazer" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(writes()[1].method).toBe("DELETE");
    expect(writes()[1].url.search).toBe("?notify=true");
  });

  it("CA17: dia que já começou não oferece editar nem desfazer", async () => {
    setup({ list: () => HttpResponse.json(view({ days: [day({ canEdit: false })] })) });
    await ready();
    await screen.findByText(/Recesso de verão/);
    expect(screen.queryByRole("button", { name: /^Editar/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Desfazer/ })).toBeNull();
  });

  it.each([
    [409, "Já existe recesso neste período, ou o dia já começou. Nada foi salvo."],
    [403, "Você não tem permissão para isto. Nada foi gravado."],
    [404, "Unidade ou turma não encontrada. Nada foi gravado."],
    [400, "Algum dado está errado. Confira os campos. Nada foi gravado."],
    [500, "Não foi possível salvar. Tente de novo. Nada foi gravado."],
  ])("CA17: erro %s do servidor aparece na janela, que segue aberta", async (status, text) => {
    const user = userEvent.setup();
    setup({ failWith: status });
    await ready();
    await user.click(await screen.findByRole("button", { name: "Novo Recesso" }));
    const dialog = await screen.findByRole("dialog", { name: "Novo Recesso" });
    await pickReason(user, within(dialog), "OTHER", "Recesso");
    await user.click(within(dialog).getByRole("button", { name: "Lançar" }));
    expect(await within(dialog).findByText(text)).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("CA17: erro 422 do campo de turmas aparece junto do campo", async () => {
    const user = userEvent.setup();
    setup({ failWith: 422 });
    await ready();
    await user.click(await screen.findByRole("button", { name: "Novo Recesso" }));
    const dialog = await screen.findByRole("dialog", { name: "Novo Recesso" });
    await pickReason(user, within(dialog), "OTHER", "Recesso");
    await user.click(within(dialog).getByRole("button", { name: "Lançar" }));
    expect(await within(dialog).findByText("escolha turmas ativas da unidade")).toBeInTheDocument();
  });

  it("CA17: erro ao desfazer aparece na janela", async () => {
    const user = userEvent.setup();
    setup({ failWith: 409 });
    await ready();
    await user.click(await screen.findByRole("button", { name: "Desfazer Recesso de verão" }));
    const undo = await screen.findByRole("dialog", { name: "Desfazer Recesso" });
    await user.click(within(undo).getByRole("button", { name: "Desfazer" }));
    expect(await within(undo).findByText("O dia já começou e não pode ser desfeito. Nada foi alterado.")).toBeInTheDocument();
  });

  it("CA17: carregando, vazio, erro com Tentar de novo e sem permissão", async () => {
    const user = userEvent.setup();
    let fail = true;
    setup({ list: () => (fail ? HttpResponse.json({ code: "INTERNAL_ERROR" }, { status: 500 }) : HttpResponse.json(view({ days: [], holidays: [] }))) });
    expect(await screen.findByText("Carregando...")).toBeInTheDocument();
    const retry = await screen.findByRole("button", { name: "Tentar de novo" });
    fail = false;
    await user.click(retry);
    expect(await screen.findByText("Nenhum feriado ou recesso")).toBeInTheDocument();
  });

  it("CA17: sem permissão quando o servidor responde 403", async () => {
    setup({ list: () => HttpResponse.json({ code: "FORBIDDEN" }, { status: 403 }) });
    expect(await screen.findByText("Você não tem acesso")).toBeInTheDocument();
  });

  it("CA17: com mais de uma unidade, escolher refaz a consulta da unidade", async () => {
    const user = userEvent.setup();
    setup({ list: () => HttpResponse.json(view({ units: [{ id: "u1", name: "Centro" }, { id: "u2", name: "Norte" }] })) });
    await user.selectOptions(await screen.findByLabelText("Unidade"), "u2");
    await waitFor(() => expect(calls.at(-1)!.url.searchParams.get("unitId")).toBe("u2"));
  });

  it("RNF-58 CA5: com unidade escolhida no topo a consulta leva a dela e o seletor de unidade some", async () => {
    localStorage.setItem("ctcore.unitScope.l1", "u2");
    setup({ list: () => HttpResponse.json(view({ units: [{ id: "u1", name: "Centro" }, { id: "u2", name: "Norte" }] })) });
    await ready();
    await waitFor(() => expect(calls.at(-1)!.url.searchParams.get("unitId")).toBe("u2"));
    expect(screen.queryByLabelText("Unidade")).toBeNull();
  });

  it("CA19: o arquivo de tradução da tela não menciona lista de espera, presença nem frequência", () => {
    const text = JSON.stringify(JSON.parse(readFileSync(join(process.cwd(), "src/i18n/pt-BR.json"), "utf8")).noClassDays);
    expect(text).not.toMatch(/presen|frequ|espera/i);
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("CA17: a 360 px, página e janela não têm violações no axe no tema %s", async (_n, dark) => {
    const user = userEvent.setup();
    setDevicePrefersDark(dark);
    const { container } = setup({ width: 360 });
    await ready();
    await screen.findByText(/Recesso de verão/);
    expect(await axeViolations(container)).toEqual([]);
    await user.click(screen.getByRole("button", { name: "Novo Recesso" }));
    const dialog = await screen.findByRole("dialog", { name: "Novo Recesso" });
    await within(dialog).findByText(/aulas ficam canceladas/);
    expect(await axeViolations(dialog)).toEqual([]);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  });
});
