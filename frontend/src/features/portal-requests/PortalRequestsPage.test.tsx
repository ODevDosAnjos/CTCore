import { pickReason } from "@/test/reason";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { App } from "@/App";
import i18n from "@/i18n";
import { SessionProvider, type SessionView } from "@/features/auth/SessionProvider";
import { mockPermissions } from "@/mocks/permissions";
import { queryClient } from "@/lib/queryClient";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { check, openFilters, options, rowAction } from "@/test/filters";
import { ThemeProvider } from "@/theme/ThemeProvider";
import { choiceRoutes, enrollmentOf, modalityRow } from "@/features/students/enrollmentFixtures";
import { requestDeadline, requestDetail, requestSummary } from "./RequestSummary";
import type { PortalRequest } from "./types";

const session = (role: string): SessionView => ({
  account: { id: "a", email: "x@x.com", name: "X" },
  links: [{ id: "l1", organizationId: "o", organizationName: "Alfa", role, unitIds: [] }],
  activeLinkId: "l1",
  twoFactor: { enabled: false, required: false },
});
// Data do dia daqui a n dias (fuso da unidade), igual à que a tela usa para contar o prazo.
const DAYS = (n: number) => new Date(Date.parse(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date()) + "T00:00:00Z") + n * 86_400_000).toISOString().slice(0, 10);
const request = (over: Partial<PortalRequest>): PortalRequest => ({
  id: "r1",
  kind: "CLASS_CHANGE",
  status: "OPEN",
  studentId: "s1",
  studentName: "Aluno Adulto Fictício",
  unitId: "u1",
  unit: "Centro",
  modalityRowId: "m1",
  modality: "Judô",
  targetClassId: "k2",
  targetClass: "Judô Noite",
  targetPlanId: null,
  targetPlan: null,
  targetModalityId: null,
  targetUnitId: null,
  targetUnit: null,
  reason: null,
  reasonText: null,
  note: "Troco por causa do trabalho",
  response: null,
  responseCode: null,
  createdAt: "2026-10-20T15:00:00Z",
  decidedAt: null,
  expiresAt: DAYS(29),
  currentClass: "Judô Manhã",
  currentPlan: "Judô 2x",
  ...over,
});
const all = [
  request({}),
  request({ id: "r2", kind: "CLOSURE", targetClassId: null, targetClass: null, reason: "SCHEDULE", reasonText: null, note: null, studentName: "Aluno Menor Fictício", studentId: "s2", expiresAt: DAYS(7) }),
];
const counts = { total: 4, CLASS_CHANGE: 1, NEW_MODALITY: 1, PLAN_CHANGE: 1, CLOSURE: 1 };

let calls: URLSearchParams[];
let decisions: { url: string; body: unknown }[];

function setup(role = "COORDINATOR", list?: () => Response | Promise<Response>) {
  queryClient.clear(); // cada abertura nova começa sem dado guardado
  calls = [];
  decisions = [];
  window.history.replaceState(null, "", "/operacao/pedidos");
  const decide =
    (status: string) =>
    async ({ request: req, params }: { request: Request; params: Record<string, unknown> }) => {
      const body = await req.json().catch(() => ({}));
      decisions.push({ url: req.url, body });
      return HttpResponse.json({ ...all.find((r) => r.id === params.id)!, status, response: (body as { message?: string }).message ?? null });
    };
  server.use(
    http.get("/api/v1/auth/session", () => HttpResponse.json(session(role))),
    http.get("/api/v1/permissions", () => HttpResponse.json({ permissions: mockPermissions(role) })),
    http.get("/api/v1/units/reachable", () => HttpResponse.json({ allUnits: true, units: [{ id: "u1", name: "Centro", shortName: "c" }, { id: "u2", name: "Norte", shortName: "n" }] })),
    http.get("/api/v1/portal-requests", ({ request: req }) => {
      calls.push(new URL(req.url).searchParams);
      return list ? list() : HttpResponse.json({ items: all, page: 1, size: 25, total: all.length, counts });
    }),
    http.post("/api/v1/portal-requests/:id/refuse", decide("REFUSED")),
  );
  return render(
    <ThemeProvider>
      <MemoryRouter initialEntries={["/operacao/pedidos"]}>
        <SessionProvider>
          <App />
        </SessionProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
}

const ready = () => screen.findByRole("heading", { name: /^Pedidos$/i, level: 1 });

describe("PortalRequestsPage (RF-MAT-04)", () => {
  it("RNF-58 CA2: com unidade escolhida no topo a consulta leva a dela e não há filtro Unidade", async () => {
    localStorage.setItem("ctcore.unitScope.l1", "u2");
    setup();
    await screen.findAllByText("Aluno Adulto Fictício");
    expect(calls.at(-1)!.get("unitId")).toBe("u2");
    expect(within(await openFilters(userEvent.setup())).queryByRole("group", { name: /^Unidade$/i })).toBeNull();
  });

  it("CA1, CA3, CA4, CA5: cabeçalho, abas, colunas, detalhe, prazo e ações", async () => {
    setup();
    await ready();
    expect(screen.queryByText(/Tudo que chegou pelo portal/)).toBeNull();
    // issue 954: com uma aba só (Pedidos do Portal) não há barra de abas.
    expect(screen.queryByRole("tablist")).toBeNull();
    expect(screen.queryByRole("navigation", { name: /^Pedidos$/i })).toBeNull();
    expect(screen.queryByText(/Aguardando aprovação/)).toBeNull();
    expect((await screen.findAllByRole("columnheader")).map((h) => h.textContent)).toEqual(["", "Aluno", "Pedido", "Detalhe", "Recebido em", "Prazo", "Ações"]);
    const row = (await screen.findAllByText("Aluno Adulto Fictício"))[0].closest("tr")!;
    expect(within(row).getByText("AF")).toBeInTheDocument();
    expect(within(row).getByText("Centro")).toBeInTheDocument();
    expect(within(row).getByText("Troca de Turma")).toBeInTheDocument();
    expect(within(row).getByText("Judô: Judô Manhã → Judô Noite")).toBeInTheDocument();
    expect(within(row).getByText("20/10/2026")).toBeInTheDocument();
    expect(within(row).getByText("expira em 29 dias")).toBeInTheDocument();
    expect(within(row).getByRole("link", { name: /^Aluno Adulto Fictício$/i })).toHaveAttribute("href", "/alunos/s1");
    expect(within(row).getByRole("button", { name: /^Ações do pedido de Aluno Adulto Fictício$/i })).toBeInTheDocument();
    const closure = screen.getAllByText("Aluno Menor Fictício")[0].closest("tr")!;
    expect(within(closure).getByText(/^Judô · motivo: horário · encerra sozinho em \d\d\/\d\d se ninguém agir$/)).toBeInTheDocument();
    expect(within(closure).getByText("faltam 6 dias")).toBeInTheDocument();
    expect(within(closure).queryByRole("button", { name: /^Aprovar/ })).toBeNull();
    expect(within(closure).getByRole("button", { name: /^Ações do pedido de Aluno Menor Fictício$/i })).toBeInTheDocument();
    expect(screen.queryByText("Pedidos sem resposta expiram em 30 dias e o aluno é avisado. Ao recusar, você escreve a mensagem que o aluno vai ver.")).toBeNull();
    expect(calls.at(-1)!.get("status")).toBeNull();
    expect(screen.queryByLabelText("Situação")).toBeNull();
  });

  it("CA8: aniversário e pedido de nova modalidade não repetem \"Unidade\" no nome da unidade", () => {
    const r = request({ kind: "NEW_MODALITY", targetUnit: "Unidade Norte" });
    for (const text of [requestSummary(i18n.t, r), requestDetail(i18n.t, r)]) expect(text).toBe("Judô na unidade Norte");
    for (const key of ["birthdays.messageStudent", "birthdays.messageGuardian"]) expect(i18n.t(key, { unit: "Unidade Norte", name: "Ana", contact: "Bia" })).toContain("A equipe da unidade Norte ");
    expect(i18n.t("announcements.targetList.UNIT", { name: "Unidade Norte" })).toBe("Unidade · Norte");
  });

  it("CA4: prazo no último dia vira expira hoje, no encerramento e nos demais", () => {
    const t = (k: string, o?: Record<string, unknown>) => `${k}${o ? JSON.stringify(o) : ""}`;
    expect(requestDeadline(t, request({ expiresAt: DAYS(0) }))).toBe("portalRequests.deadline.today");
    expect(requestDeadline(t, request({ kind: "CLOSURE", expiresAt: DAYS(1) }))).toBe("portalRequests.deadline.today");
    expect(requestDeadline(t, request({ kind: "CLOSURE", expiresAt: DAYS(7) }))).toBe('portalRequests.deadline.left{"count":6}');
    expect(requestDeadline(t, request({ expiresAt: DAYS(29) }))).toBe('portalRequests.deadline.expires{"count":29}');
  });

  it("CA2: pílulas com contagem filtram por tipo sem mudar as contagens; unidade refaz; sem filtro de situação", async () => {
    const user = userEvent.setup();
    setup();
    await screen.findAllByText("Aluno Adulto Fictício");
    const dialog = await openFilters(user, /^Filtros/);
    const pills = [/^Todos\s*4$/, /^Troca de Turma\s*1$/, /^Nova Modalidade\s*1$/, /^Troca de Plano\s*1$/, /^Encerramento\s*1$/];
    for (const name of pills) expect(within(dialog).getByRole("radio", { name })).toBeInTheDocument();
    await user.click(within(dialog).getByRole("radio", { name: /^Encerramento\s*1$/ }));
    await waitFor(() => expect(calls.at(-1)!.get("kind")).toBe("CLOSURE"));
    expect(within(dialog).getByRole("radio", { name: /^Todos\s*4$/ })).toBeInTheDocument();
    await waitFor(() => expect(options(dialog, "Unidade")).toContain("Centro"));
    await check(user, dialog, "Unidade", "Centro");
    await waitFor(() => expect(calls.at(-1)!.get("unitId")).toBe("u1"));
  });

  it("issue 799 CA9: marca dois, recusa com um motivo para os dois e a seleção zera", async () => {
    const user = userEvent.setup();
    let body: unknown;
    setup();
    server.use(
      http.post("/api/v1/portal-requests/refuse", async ({ request: req }) => {
        body = await req.json();
        return HttpResponse.json({ refused: 2 });
      }),
    );
    await screen.findAllByText("Aluno Adulto Fictício");
    for (const name of ["Aluno Adulto Fictício", "Aluno Menor Fictício"]) await user.click(within(screen.getAllByText(name)[0].closest("tr")!).getByRole("checkbox"));
    expect(screen.getByText("2 selecionados")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Recusar" }));
    const dialog = await screen.findByRole("dialog", { name: "Recusar Pedidos" });
    await pickReason(user, within(dialog), "NO_VACANCY");
    await user.click(within(dialog).getByRole("button", { name: "Recusar" }));
    await waitFor(() => expect(screen.queryByText("2 selecionados")).toBeNull());
    expect(body).toEqual({ requestIds: ["r1", "r2"], reason: "NO_VACANCY" });
  });

  it("CA19: Recusar abre a janela, exige o motivo da lista (Outro, 3 caracteres) e some o pedido da lista aberta", async () => {
    const user = userEvent.setup();
    setup();
    await rowAction(user, undefined, "Ações do pedido de Aluno Adulto Fictício", "Recusar");
    const dialog = await screen.findByRole("dialog", { name: /^Recusar Pedido$/i });
    const submit = within(dialog).getByRole("button", { name: /^Recusar pedido$/i });
    expect(submit).toBeDisabled();
    await pickReason(user, within(dialog), "OTHER", "ab");
    expect(submit).toBeDisabled();
    await user.type(within(dialog).getByLabelText(/Descreva o Motivo/), "c");
    server.use(http.get("/api/v1/portal-requests", () => HttpResponse.json({ items: [all[1]], page: 1, size: 25, total: 1 })));
    await user.click(submit);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(decisions).toEqual([{ url: expect.stringContaining("/portal-requests/r1/refuse"), body: { reason: "OTHER", reasonText: "abc" } }]);
    expect(await screen.findByText("Pedido recusado.")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText("Troco por causa do trabalho")).toBeNull());
  });

  it("CA6: a janela traz resumo e a lista de motivos; o encerramento tem título, subtítulo e botões próprios", async () => {
    const user = userEvent.setup();
    setup();
    await rowAction(user, undefined, "Ações do pedido de Aluno Adulto Fictício", "Recusar");
    let dialog = await screen.findByRole("dialog", { name: /^Recusar Pedido$/i });
    expect(within(dialog).getByText("Resumo")).toBeInTheDocument();
    expect(within(dialog).getByText("O pedido fica Recusado.")).toBeInTheDocument();
    expect(within(dialog).getByRole("option", { name: /^Sem vaga$/i })).toBeInTheDocument();
    expect(within(dialog).queryByRole("textbox")).toBeNull();
    await user.click(within(dialog).getByRole("button", { name: /^Cancelar$/i }));
    await rowAction(user, undefined, "Ações do pedido de Aluno Menor Fictício", "Recusar");
    dialog = await screen.findByRole("dialog", { name: /^Recusar Encerramento$/i });
    expect(within(dialog).getByText(/^Aluno Menor Fictício · Judô · pedido de \d\d\/\d\d · encerra sozinho em \d\d\/\d\d$/)).toBeInTheDocument();
    expect(within(dialog).getByText("Judô volta a ficar Ativa.")).toBeInTheDocument();
    expect(within(dialog).getByText("Aluno recebe a sua mensagem por e-mail e no portal.")).toBeInTheDocument();
    expect(within(dialog).getAllByRole("button", { name: /^Voltar$/i }).at(-1)).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: /^Recusar e Enviar Mensagem$/i })).toBeDisabled();
  });

  // Matrícula do aluno para a janela do fluxo; Aprovar não chama a API (RN-MAT-16, #903).
  const approving = (enrollment = enrollmentOf([modalityRow()])) => {
    server.use(...choiceRoutes(), http.get("/api/v1/students/s1/enrollment", () => HttpResponse.json(enrollment)));
  };
  const approve = (user: ReturnType<typeof userEvent.setup>) => rowAction(user, undefined, "Ações do pedido de Aluno Adulto Fictício", "Aprovar");
  const flow = (name: string | RegExp) => screen.findByRole("dialog", { name });
  const confirm = (kind: "class" | "plan") => (kind === "class" ? /^Trocar Aluno Adulto Fictício de Turma\?$/ : /^Trocar Aluno Adulto Fictício de Plano\?$/);

  it("CA9 (#903): Aprovar abre a janela de confirmação sem chamar a API; a lista não muda; Não fecha sem mudar nada", async () => {
    const user = userEvent.setup();
    setup();
    approving();
    await screen.findAllByText("Aluno Adulto Fictício");
    const before = calls.length;
    await approve(user);
    const dialog = await flow(confirm("class"));
    expect(await within(dialog).findByLabelText("Nova Turma Principal")).toHaveValue("k2");
    expect(within(dialog).getByText(/^O que muda: de .+ para .+\.$/)).toBeInTheDocument();
    expect(within(dialog).getByText(/^A partir de quando: agora/)).toBeInTheDocument();
    expect(within(dialog).getByText(/^Quem é avisado: o aluno, por e-mail/)).toBeInTheDocument();
    expect(within(dialog).queryByText(/Pedido aprovado/)).toBeNull();
    expect(decisions).toEqual([]);
    expect(calls.length).toBe(before);
    expect(window.location.pathname).toBe("/operacao/pedidos");
    await user.click(within(dialog).getByRole("button", { name: /^Não$/i }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getAllByText("Aluno Adulto Fictício").length).toBeGreaterThan(0);
    expect(decisions).toEqual([]);
  });

  it("CA10 (#903): troca de plano abre a janela do plano com a vigência e o aviso", async () => {
    const user = userEvent.setup();
    setup(undefined, () => HttpResponse.json({ items: [request({ kind: "PLAN_CHANGE", targetClassId: null, targetPlanId: "p2" })], page: 1, size: 25, total: 1, counts }));
    approving();
    await approve(user);
    const dialog = await flow(confirm("plan"));
    expect(await within(dialog).findByRole("radio", { name: /Plano Trimestral/ })).toBeChecked();
    expect(within(dialog).getByText(/^A partir de quando: /)).toBeInTheDocument();
    expect(within(dialog).getByText(/^Quem é avisado: /)).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: /^Sim, trocar de plano$/i })).toBeInTheDocument();
  });

  it("CA10 (#903): Sim troca com o portalRequestId, fecha, avisa e recarrega a lista no mesmo endereço", async () => {
    const user = userEvent.setup();
    setup();
    approving();
    let sent: unknown;
    server.use(
      http.put("/api/v1/students/s1/modalities/m1/class", async ({ request: req }) => {
        sent = await req.json();
        return HttpResponse.json(enrollmentOf([modalityRow()]));
      }),
    );
    await approve(user);
    const dialog = await flow(confirm("class"));
    await within(dialog).findByLabelText("Nova Turma Principal");
    const before = calls.length;
    await user.click(within(dialog).getByRole("button", { name: /^Sim, trocar de turma$/i }));
    expect(await screen.findByText("Turma trocada.")).toBeInTheDocument();
    expect(sent).toMatchObject({ primaryClassId: "k2", portalRequestId: "r1" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(calls.length).toBeGreaterThan(before));
    expect(window.location.pathname).toBe("/operacao/pedidos");
  });

  it("CA12 (#903): erro de regra aparece na janela, que segue aberta; pedido já decidido (409) avisa e recarrega a lista", async () => {
    const user = userEvent.setup();
    setup();
    approving();
    server.use(http.put("/api/v1/students/s1/modalities/m1/class", () => HttpResponse.json({ code: "REQUEST_NOT_OPEN" }, { status: 409 })));
    await approve(user);
    const dialog = await flow(confirm("class"));
    await within(dialog).findByLabelText("Nova Turma Principal");
    const before = calls.length;
    await user.click(within(dialog).getByRole("button", { name: /^Sim, trocar de turma$/i }));
    expect(await within(dialog).findByText("Este pedido já foi decidido por outra pessoa. Nada foi trocado.")).toBeInTheDocument();
    expect(await screen.findByText("Este pedido já foi decidido. Atualize a lista.")).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    await waitFor(() => expect(calls.length).toBeGreaterThan(before));
  });

  it("CA11 (#903): modalidade já encerrada mostra o erro na janela, sem travar a lista", async () => {
    const user = userEvent.setup();
    setup();
    approving(enrollmentOf([modalityRow({ status: "ENDED", endedAt: "2026-10-21T12:00:00Z" })]));
    await approve(user);
    expect(await screen.findByRole("button", { name: /^Tentar de Novo$/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /^Pedidos$/i, level: 1, hidden: true })).toBeInTheDocument();
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("CA13 (#903): a janela de confirmação da troca de turma não tem violações no axe a 360 px no tema %s", async (_n, dark) => {
    setDevicePrefersDark(dark);
    window.innerWidth = 360;
    setup();
    approving();
    await approve(userEvent.setup());
    const dialog = await flow(confirm("class"));
    await within(dialog).findByLabelText("Nova Turma Principal");
    expect(await axeViolations(dialog)).toEqual([]);
  });

  it("CA19: vazio, erro com nova tentativa e sem permissão", async () => {
    const user = userEvent.setup();
    let fail = true;
    const view = setup("COORDINATOR", () => (fail ? HttpResponse.json({ code: "INTERNAL_ERROR" }, { status: 500 }) : HttpResponse.json({ items: [], page: 1, size: 25, total: 0 })));
    const retry = await screen.findByRole("button", { name: /^Tentar de Novo$/i });
    fail = false;
    await user.click(retry);
    expect(await screen.findByText("Nenhum Pedido")).toBeInTheDocument();
    view.unmount();
    setup("COORDINATOR", () => HttpResponse.json({ code: "FORBIDDEN" }, { status: 403 }));
    expect(await screen.findByText("Você Não Tem Acesso")).toBeInTheDocument();
  });

  it("CA19: o item Pedidos aparece no menu Pessoas", async () => {
    setup("ADMINISTRATOR");
    await ready();
    expect(screen.getAllByRole("link", { name: /^Pedidos$/i })[0]).toHaveAttribute("href", "/operacao/pedidos");
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("CA19: a 360 px não tem violações no axe no tema %s", async (_n, dark) => {
    setDevicePrefersDark(dark);
    window.innerWidth = 360;
    const { container } = setup();
    await screen.findAllByText("Aluno Adulto Fictício");
    expect(await axeViolations(container)).toEqual([]);
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("CA10: a janela de recusa não tem violações no axe no tema %s", async (_n, dark) => {
    setDevicePrefersDark(dark);
    window.innerWidth = 360;
    setup();
    await rowAction(userEvent.setup(), undefined, "Ações do pedido de Aluno Adulto Fictício", "Recusar");
    const dialog = await screen.findByRole("dialog", { name: /^Recusar Pedido$/i });
    expect(await axeViolations(dialog)).toEqual([]);
  });
});
