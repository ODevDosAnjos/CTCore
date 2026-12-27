import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { App } from "@/App";
import { SessionProvider, type SessionView } from "@/features/auth/SessionProvider";
import { mockPermissions } from "@/mocks/permissions";
import { queryClient } from "@/lib/queryClient";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDeviceNarrow, setDevicePrefersDark } from "@/test/device";
import { ThemeProvider } from "@/theme/ThemeProvider";
import type { AppNotification, NotificationList } from "./useNotifications";
import { notificationTarget, relativeTime } from "./notificationActions";

const session = (role: string): SessionView => ({
  account: { id: "a", email: "x@x.com", name: "X" },
  links: [{ id: "l1", organizationId: "o", organizationName: "Alfa", role, unitIds: [] }],
  activeLinkId: "l1",
  twoFactor: { enabled: false, required: false },
});
const note = (id: string, type: AppNotification["type"], group: AppNotification["group"], read: boolean, params: AppNotification["params"] = {}): AppNotification => ({
  id,
  type,
  group,
  createdAt: new Date(Date.now() - (group === "TODAY" ? 5 * 60_000 : group === "WEEK" ? 3 * 86_400_000 : 9 * 86_400_000)).toISOString(),
  readAt: read ? "2026-10-24T10:00:00Z" : null,
  refType: type === "EMAIL_PROBLEM" ? "student" : "charge",
  refId: "00000000-0000-0000-0000-0000000000b1",
  params,
  unitId: null,
  unitName: null,
});
// Página única: os campos de paginação não mudam estes casos.
const one = (items: AppNotification[], unreadCount: number): NotificationList => ({ items, unreadCount, page: 1, size: 25, total: items.length });
const initial = (): NotificationList => ({
  page: 1,
  size: 25,
  total: 4,
  items: [
    note("1", "PAYMENT_RECEIVED", "TODAY", false, { studentName: "Maria Souza", amountCents: 15000 }),
    note("2", "STUDENT_MAJORITY", "TODAY", true, { studentName: "João Lima" }),
    note("3", "EMAIL_PROBLEM", "WEEK", false),
    note("4", "INVITE_PENDING", "WEEK", true, { personName: "Paula Reis" }),
  ],
  unreadCount: 2,
});

let data: NotificationList;
let readAlls: number;
let readOne: string[];
let prefsCalls: number;

function setup(role: string, over: { list?: (info: { request: Request }) => Response | Promise<Response>; count?: () => Response | Promise<Response>; prefs?: boolean } = {}) {
  queryClient.clear(); // cada abertura nova começa sem dado guardado
  data = initial();
  readAlls = 0;
  readOne = [];
  prefsCalls = 0;
  server.use(
    http.get("/api/v1/auth/session", () => HttpResponse.json(session(role))),
    http.get("/api/v1/permissions", () => HttpResponse.json({ permissions: mockPermissions(role) })),
    http.get("/api/v1/units/reachable", () => HttpResponse.json({ allUnits: false, units: [] })),
    http.get("/api/v1/notifications/unread-count", over.count ?? (() => HttpResponse.json({ count: data.unreadCount }))),
    http.get("/api/v1/notifications", over.list ?? (() => HttpResponse.json(data))),
    http.post("/api/v1/notifications/read-all", () => {
      readAlls += 1;
      const changed = data.unreadCount;
      data = one(data.items.map((n) => ({ ...n, readAt: n.readAt ?? "2026-10-24T11:00:00Z" })), 0);
      return HttpResponse.json({ changed });
    }),
    http.post("/api/v1/notifications/:id/read", ({ params }) => {
      readOne.push(String(params.id));
      return new HttpResponse(null, { status: 204 });
    }),
    http.get("/api/v1/notifications/preferences", () => {
      prefsCalls += 1;
      return HttpResponse.json({ receiveAll: false, canReceiveAll: role === "COORDINATOR" });
    }),
  );
  return render(
    <ThemeProvider>
      <MemoryRouter>
        <SessionProvider>
          <App />
        </SessionProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
}

const bell = () => screen.findByRole("button", { name: /^Notificações/ });
async function openPanel(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await bell());
  return screen.findByRole("dialog", { name: "Notificações" });
}

describe("notificationActions", () => {
  it("leva cada tipo à tela do objeto e mede o tempo em minutos, horas e dias", () => {
    expect(notificationTarget({ type: "EMAIL_PROBLEM", refType: "student", refId: "x" })).toBe("/alunos/x");
    expect(notificationTarget({ type: "EMAIL_PROBLEM", refType: "guardian", refId: "x" })).toBe("/alunos");
    expect(notificationTarget({ type: "PAYMENT_RECEIVED", refType: "charge", refId: "x" })).toBe("/cobrancas");
    expect(notificationTarget({ type: "INVITE_PENDING", refType: "invite", refId: "x" })).toBe("/administradores");
    // Issue 1188 (RF-NOT-01): a ficha do convidado; sem o id, a lista do papel.
    const invite = (params: Record<string, unknown>) => notificationTarget({ type: "INVITE_PENDING", refType: "invite", refId: "x", params });
    expect(invite({ role: "ADMINISTRATOR", recordId: "r" })).toBe("/administradores/r");
    expect(invite({ role: "TEACHER", recordId: "r" })).toBe("/professores/r");
    expect(invite({ role: "STUDENT", recordId: "r" })).toBe("/alunos/r");
    expect(invite({ role: "GUARDIAN", recordId: "r" })).toBe("/alunos/r?aba=responsaveis");
    expect(["ADMINISTRATOR", "TEACHER", "STUDENT", "GUARDIAN", "COORDINATOR"].map((role) => invite({ role }))).toEqual(["/administradores", "/professores", "/alunos", "/alunos", "/administradores"]);
    expect(invite({ role: "COORDINATOR", recordId: "r" })).toBe("/administradores");
    expect(notificationTarget({ type: "PORTAL_REQUEST", refType: "portal_request", refId: "x" })).toBe("/operacao/pedidos");
    expect(notificationTarget({ type: "PAYMENT_PROOF", refType: "payment_proof", refId: "x" })).toBe("/cobrancas/conferencia");
    expect(notificationTarget({ type: "CLOSURE_REQUEST", refType: "portal_request", refId: "x" })).toBe("/operacao/pedidos");
    const now = new Date("2026-10-24T12:00:00Z");
    expect(relativeTime("2026-10-24T11:59:40Z", now)).toEqual({ key: "now", count: 0 });
    expect(relativeTime("2026-10-24T11:15:00Z", now)).toEqual({ key: "minutes", count: 45 });
    expect(relativeTime("2026-10-24T07:00:00Z", now)).toEqual({ key: "hours", count: 5 });
    expect(relativeTime("2026-10-21T12:00:00Z", now)).toEqual({ key: "days", count: 3 });
  });
});

describe("NotificationPanel (RF-NOT-01)", () => {
  it("issue 112: com 60 avisos mostra 25 e \"Ver mais\", que traz mais 25, depois 10, e some; o contador é o total", async () => {
    const user = userEvent.setup();
    const all = Array.from({ length: 60 }, (_, i) => note(String(i + 1), "PAYMENT_RECEIVED", "TODAY", false, { studentName: `Aluno ${i + 1}`, amountCents: 100 }));
    setup("COORDINATOR", {
      count: () => HttpResponse.json({ count: 60 }),
      list: ({ request }) => {
        const p = new URL(request.url).searchParams;
        const page = Number(p.get("page")), size = Number(p.get("size"));
        return HttpResponse.json({ items: all.slice((page - 1) * size, page * size), unreadCount: 60, page, size, total: 60 });
      },
    });
    const panel = await openPanel(user);
    expect(await within(panel).findAllByRole("link")).toHaveLength(25);
    await user.click(within(panel).getByRole("button", { name: "Ver mais" }));
    await waitFor(() => expect(within(panel).getAllByRole("link")).toHaveLength(50));
    await user.click(within(panel).getByRole("button", { name: "Ver mais" }));
    await waitFor(() => expect(within(panel).getAllByRole("link")).toHaveLength(60));
    expect(within(panel).queryByRole("button", { name: "Ver mais" })).not.toBeInTheDocument();
    expect(within(panel).getByRole("button", { name: /Não lidas\s*60/i })).toBeInTheDocument();
  });

  it("RN-PAG-13: o pagamento recusado mostra título, aluno e valor, e leva a Cobranças", async () => {
    const user = userEvent.setup();
    const refused = { ...note("9", "PAYMENT_REFUSED", "TODAY", false, { studentName: "Maria Souza", amountCents: 15000 }), createdAt: "2026-10-24T10:00:00Z" };
    setup("ADMINISTRATOR", { list: () => HttpResponse.json({ items: [refused], unreadCount: 1 }) });
    const panel = await openPanel(user);
    const link = await within(panel).findByRole("link", { name: /Pagamento recusado.*O pagamento online de R\$.*150,00 de Maria Souza foi recusado/i });
    expect(link).toHaveAttribute("href", "/cobrancas");
  });

  it("RN-PAG-16 (issue 104): a contestação mostra título, aluno e valor, e leva a Cobranças", async () => {
    const user = userEvent.setup();
    const disputed = { ...note("10", "PAYMENT_DISPUTED", "TODAY", false, { studentName: "Maria Souza", amountCents: 15000 }), createdAt: "2026-10-24T10:00:00Z" };
    setup("COORDINATOR", { list: () => HttpResponse.json({ items: [disputed], unreadCount: 1 }) });
    const panel = await openPanel(user);
    const link = await within(panel).findByRole("link", { name: /Pagamento contestado.*O pagamento de R\$.*150,00 de Maria Souza foi contestado no cartão/i });
    expect(link).toHaveAttribute("href", "/cobrancas");
  });

  it("RN-NOT-04 (issue 155, CA12): o pedido de aula experimental mostra nome e WhatsApp e leva ao Início", async () => {
    const user = userEvent.setup();
    const asked = { ...note("12", "TRIAL_REQUEST", "TODAY", false, { name: "Visitante Sintético", phone: "21900000155" }), createdAt: "2026-10-24T10:00:00Z", refType: "trial_request" };
    setup("ADMINISTRATOR", { list: () => HttpResponse.json({ items: [asked], unreadCount: 1 }) });
    const panel = await openPanel(user);
    const link = await within(panel).findByRole("link", { name: /Pedido de Aula Experimental.*Visitante Sintético pediu uma aula experimental. WhatsApp: \(21\) 90000-0155/i });
    expect(link).toHaveAttribute("href", "/");
  });

  it("#1185 CA6 (RN-PRO-05): turma sem professor ativo mostra a turma e quem saiu, e leva à ficha dela", async () => {
    const user = userEvent.setup();
    const orphan = { ...note("13", "CLASS_WITHOUT_TEACHER", "TODAY", false, { classId: "c1", className: "Judô Noite", teacherName: "Rafael Duarte" }), createdAt: "2026-10-24T10:00:00Z", refType: "training_class", refId: null };
    setup("ADMINISTRATOR", { list: () => HttpResponse.json({ items: [orphan], unreadCount: 1 }) });
    const panel = await openPanel(user);
    const link = await within(panel).findByRole("link", { name: /Turma sem Professor Ativo.*Judô Noite ficou sem titular: Rafael Duarte foi inativado\./i });
    expect(link).toHaveAttribute("href", "/turmas/c1");
    expect(notificationTarget({ ...orphan, params: {} })).toBe("/turmas?withoutActiveHead=true");
  });

  it("RF-LGP-02 (issue 118): o pedido de exclusão de dados mostra título e texto e leva ao Início", async () => {
    const user = userEvent.setup();
    const asked = { ...note("11", "DATA_DELETION_REQUEST", "TODAY", false, {}), createdAt: "2026-10-24T10:00:00Z", refType: "deletion_request" };
    setup("COORDINATOR", { list: () => HttpResponse.json({ items: [asked], unreadCount: 1 }) });
    const panel = await openPanel(user);
    const link = await within(panel).findByRole("link", { name: /Pedido de exclusão de dados.*Uma pessoa pediu a exclusão dos dados dela/i });
    expect(link).toHaveAttribute("href", "/");
  });

  it("CA15: mostra os grupos, filtra as não lidas, leva ao objeto e marca todas como lidas", async () => {
    const user = userEvent.setup();
    setup("ADMINISTRATOR");
    expect(await screen.findByRole("button", { name: "Notificações, 2 não lidas" })).toBeInTheDocument();
    const panel = await openPanel(user);
    expect(await within(panel).findByRole("heading", { name: "Hoje" })).toBeInTheDocument();
    expect(within(panel).getByRole("heading", { name: "Esta Semana" })).toBeInTheDocument();
    expect(within(panel).getByText(/Maria Souza pagou R\$.*150,00/)).toBeInTheDocument();
    // CA3/CA4: a linha inteira é o link; título, detalhe e "Não Lida" só no item não lido; sem botão de ação
    const paid = within(panel).getByRole("link", { name: /Pagamento recebido.*Maria Souza pagou.*Não lida/i });
    expect(paid).toHaveAttribute("href", "/cobrancas");
    const invite = within(panel).getByRole("link", { name: /Convite sem aceite/i });
    expect(invite).toHaveAttribute("href", "/administradores");
    expect(invite).not.toHaveTextContent("Não Lida");
    expect(within(panel).queryByRole("link", { name: "Ver cobranças" })).not.toBeInTheDocument();
    expect(within(panel).queryByRole("switch")).not.toBeInTheDocument();
    expect(within(panel).getByText("As notificações somem depois de 30 dias")).toBeInTheDocument();

    await user.click(within(panel).getByRole("button", { name: /^Não lidas/i }));
    expect(within(panel).getByRole("button", { name: /^Não lidas/i })).toHaveTextContent("2");
    expect(within(panel).getAllByRole("listitem")).toHaveLength(2);
    expect(within(panel).queryByText(/João Lima/)).not.toBeInTheDocument();

    await user.click(within(panel).getByRole("button", { name: "Marcar Todas Como Lidas" }));
    expect(await within(panel).findByText("Tudo Lido")).toBeInTheDocument();
    expect(within(panel).getByText("As notificações somem depois de 30 dias")).toBeInTheDocument();
    expect(readAlls).toBe(1);
    await waitFor(() => expect(screen.getByRole("button", { name: "Notificações", hidden: true })).toBeInTheDocument());
  });

  it("CA4: clicar no item navega e fecha o painel", async () => {
    const user = userEvent.setup();
    setup("ADMINISTRATOR");
    const panel = await openPanel(user);
    await user.click(await within(panel).findByRole("link", { name: /Pagamento recebido/i }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Notificações" })).not.toBeInTheDocument());
  });

  it("CA8: clicar numa não lida a marca (só ela) e baixa o contador do sino; numa já lida só navega, sem chamar a rota", async () => {
    const user = userEvent.setup();
    setup("ADMINISTRATOR", { count: () => HttpResponse.json({ count: 2 - readOne.length }) });
    expect(await screen.findByRole("button", { name: "Notificações, 2 não lidas" })).toBeInTheDocument();
    let panel = await openPanel(user);
    await user.click(await within(panel).findByRole("link", { name: /Pagamento recebido/i }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Notificações" })).not.toBeInTheDocument());
    expect(readOne).toEqual(["1"]);
    expect(await screen.findByRole("button", { name: "Notificações, 1 não lida" })).toBeInTheDocument();

    panel = await openPanel(user);
    await user.click(await within(panel).findByRole("link", { name: /Convite sem aceite/i }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Notificações" })).not.toBeInTheDocument());
    expect(readOne).toEqual(["1"]);
  });

  it("CA9: a notificação de 9 dias aparece sob o título Anteriores", async () => {
    const user = userEvent.setup();
    setup("ADMINISTRATOR", { list: () => HttpResponse.json({ items: [...initial().items, note("5", "STUDENT_MAJORITY", "OLDER", false, { studentName: "Ana Prado" })], unreadCount: 3 }) });
    const panel = await openPanel(user);
    const heading = await within(panel).findByRole("heading", { name: "Anteriores" });
    expect(within(heading.closest("section") as HTMLElement).getByText(/Ana Prado/)).toBeInTheDocument();
  });

  it("CA6: no celular o painel é tela cheia, o botão é Marcar lidas e Voltar fecha devolvendo o foco ao sino", async () => {
    const user = userEvent.setup();
    setDeviceNarrow(true);
    setup("ADMINISTRATOR");
    const button = await bell();
    const panel = await openPanel(user);
    expect(panel).toHaveClass("fixed", "inset-0");
    expect(await within(panel).findByRole("button", { name: "Marcar Lidas" })).toBeInTheDocument();
    await user.click(within(panel).getByRole("button", { name: "Voltar" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(button).toHaveFocus();
    setDevicePrefersDark(false);
  });

  it("CA15: contador acima de 99 mostra 99+ e em zero o sino fica sem número", async () => {
    const first = setup("ADMINISTRATOR", { count: () => HttpResponse.json({ count: 150 }) });
    expect(await screen.findByText("99+")).toBeInTheDocument();
    first.unmount();
    setup("ADMINISTRATOR", { count: () => HttpResponse.json({ count: 0 }) });
    const button = await bell();
    expect(button).toHaveAccessibleName("Notificações");
    expect(within(button).queryByText(/\d/)).not.toBeInTheDocument();
  });

  it("CA11 (#490): o painel do Coordenador não tem Receber tudo e não consulta as preferências; sobram filtros e Marcar todas como lidas", async () => {
    const user = userEvent.setup();
    setup("COORDINATOR");
    const panel = await openPanel(user);
    expect(await within(panel).findByRole("button", { name: "Marcar Todas Como Lidas" })).toBeInTheDocument();
    expect(within(panel).getByRole("group", { name: "Filtrar Notificações" })).toBeInTheDocument();
    expect(within(panel).queryByText("Receber Tudo")).not.toBeInTheDocument();
    expect(within(panel).queryByRole("switch")).not.toBeInTheDocument();
    expect(prefsCalls).toBe(0);
  });

  it("CA17: carregando, vazio, erro com tentar de novo e sem permissão", async () => {
    const user = userEvent.setup();
    const loading = setup("ADMINISTRATOR", { list: () => new Promise<Response>(() => {}) });
    expect(await within(await openPanel(user)).findByRole("status")).toHaveTextContent(/carregando/i);
    loading.unmount();

    const empty = setup("ADMINISTRATOR", { list: () => HttpResponse.json({ items: [], unreadCount: 0 }) });
    const emptyPanel = await openPanel(user);
    expect(await within(emptyPanel).findByRole("heading", { name: "Nenhuma Notificação" })).toBeInTheDocument();
    expect(within(emptyPanel).getByText("As notificações somem depois de 30 dias")).toBeInTheDocument();
    empty.unmount();

    let fail = true;
    const broken = setup("ADMINISTRATOR", { list: () => (fail ? HttpResponse.json({ code: "INTERNAL_ERROR" }, { status: 500 }) : HttpResponse.json(initial())) });
    const panel = await openPanel(user);
    const retry = await within(panel).findByRole("button", { name: "Tentar de Novo" });
    fail = false;
    await user.click(retry);
    expect(await within(panel).findByRole("heading", { name: "Hoje" })).toBeInTheDocument();
    broken.unmount();

    setup("ADMINISTRATOR", { list: () => HttpResponse.json({ code: "FORBIDDEN" }, { status: 403 }) });
    expect(await within(await openPanel(user)).findByRole("heading", { name: "Você Não Tem Acesso" })).toBeInTheDocument();
  });

  it("CA17: perfil sem permissão não mostra o sino", async () => {
    setup("ADMINISTRATOR", { count: () => HttpResponse.json({ code: "FORBIDDEN" }, { status: 403 }) });
    await screen.findAllByRole("link", { name: "Início", hidden: true });
    await waitFor(() => expect(screen.queryByRole("button", { name: /^Notificações/ })).not.toBeInTheDocument());
  });

  it("CA17: Esc fecha o painel e o foco volta ao sino", async () => {
    const user = userEvent.setup();
    setup("ADMINISTRATOR");
    const button = await bell();
    await user.click(button);
    await screen.findByRole("dialog", { name: "Notificações" });
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(button).toHaveFocus();
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("CA17: a 360 px não tem violações no axe no tema %s", async (_n, dark) => {
    const user = userEvent.setup();
    setDevicePrefersDark(dark);
    window.innerWidth = 360;
    setup("COORDINATOR");
    const panel = await openPanel(user);
    await within(panel).findByRole("heading", { name: "Hoje" });
    expect(await axeViolations(document.body)).toEqual([]);
  });

  it("CA7, CA8 (#783, RN-NOT-08): o sino segue a unidade do topo; só em Todas as unidades os itens mostram o nome da unidade", async () => {
    const user = userEvent.setup();
    setup("COORDINATOR");
    const A = "00000000-0000-0000-0000-0000000000a1";
    const B = "00000000-0000-0000-0000-0000000000b1";
    const asked: string[] = [];
    const inUnit = (n: AppNotification, unitId: string | null, unitName: string | null): AppNotification => ({ ...n, unitId, unitName });
    const listFor = (unitId: string | null): NotificationList => {
      const items = [inUnit(data.items[0], A, "Unidade A"), inUnit(data.items[2], B, "Unidade B"), inUnit(data.items[3], null, null)].filter(
        (n) => unitId === null || n.unitId === null || n.unitId === unitId,
      );
      return one(items, items.filter((n) => n.readAt === null).length);
    };
    server.use(
      http.get("/api/v1/units/reachable", () =>
        HttpResponse.json({ allUnits: true, units: [{ id: A, name: "Unidade A", shortName: "a" }, { id: B, name: "Unidade B", shortName: "b" }] }),
      ),
      http.get("/api/v1/notifications/unread-count", ({ request }) => {
        asked.push(new URL(request.url).search);
        return HttpResponse.json({ count: listFor(new URL(request.url).searchParams.get("unitId")).unreadCount });
      }),
      http.get("/api/v1/notifications", ({ request }) => HttpResponse.json(listFor(new URL(request.url).searchParams.get("unitId")))),
    );
    // Começa em Todas as unidades: sem unitId e com o nome da unidade só nos itens que têm unidade.
    await waitFor(() => expect(asked.at(-1)).toBe(""));
    let panel = await openPanel(user);
    const unitA = await within(panel).findByRole("link", { name: /Pagamento recebido/i });
    expect(unitA).toHaveTextContent("Unidade: Unidade A");
    expect(within(panel).getByRole("link", { name: /E-mail com problema/i })).toHaveTextContent("Unidade: Unidade B");
    expect(within(panel).getByRole("link", { name: /Convite sem aceite/i })).not.toHaveTextContent("Unidade");
    await user.keyboard("{Escape}");
    // Trocar a unidade busca o contador de novo com unitId; o nome da unidade sai dos itens.
    await user.click((await screen.findAllByRole("button", { name: /^Unidade ativa/i }))[0]);
    await user.click(screen.getByRole("button", { name: "Unidade B" }));
    await waitFor(() => expect(asked.at(-1)).toBe(`?unitId=${B}`));
    await waitFor(() => expect(screen.getByRole("button", { name: /^Notificações, 1 não lida/i })).toBeInTheDocument());
    panel = await openPanel(user);
    expect(await within(panel).findByRole("link", { name: /E-mail com problema/i })).toBeInTheDocument();
    expect(within(panel).queryByRole("link", { name: /Pagamento recebido/i })).not.toBeInTheDocument();
    expect(within(panel).queryByText(/Unidade B/)).not.toBeInTheDocument();
  });
});
