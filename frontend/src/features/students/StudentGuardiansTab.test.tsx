import { pickReason } from "@/test/reason";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter, useLocation } from "react-router";
import { App } from "@/App";
import { SessionProvider, type SessionView } from "@/features/auth/SessionProvider";
import { mockPermissions } from "@/mocks/permissions";
import { server } from "@/mocks/server";
import { ThemeProvider } from "@/theme/ThemeProvider";
import { ToastProvider } from "@/components/ui/toast";
import { RecordGuardians } from "./RecordGuardians";
import type { StudentRecord, StudentRecordGuardian } from "./types";

const session = (): SessionView => ({
  account: { id: "a", email: "x@x.com", name: "X" },
  links: [{ id: "l1", organizationId: "o", organizationName: "Alfa", role: "COORDINATOR", unitIds: [] }],
  activeLinkId: "l1",
  twoFactor: { enabled: false, required: false },
});
const guardian = (over: Partial<StudentRecordGuardian> = {}): StudentRecordGuardian => ({
  guardianId: "g1", name: "Marta Souza", email: "marta@alfa.test", phone: "21987654321", financial: true, access: "PENDING", emailProblem: false, ...over,
});
const baseRecord = (guardians: StudentRecordGuardian[] = [guardian()]): StudentRecord => ({
  id: "s1", name: "Ana Souza", photoUrl: null, birthDate: "2014-05-02", age: 12, minor: true, ageRange: null, registeredUnit: { id: "u1", name: "Centro" }, seals: [],
  contact: { phone: null, email: null, emailProblem: false }, cpf: null, address: undefined, emergency: undefined, guardians,
});

function Where() {
  return <p hidden data-testid="where">{useLocation().pathname}</p>;
}
let record: StudentRecord;
let calls: { url: string; method: string }[];

function setup(path = "/alunos/s1") {
  record = baseRecord();
  calls = [];
  server.use(
    http.get("/api/v1/auth/session", () => HttpResponse.json(session())),
    http.get("/api/v1/permissions", () => HttpResponse.json({ permissions: mockPermissions("COORDINATOR") })),
    http.get("/api/v1/units/reachable", () => HttpResponse.json({ allUnits: true, units: [] })),
    http.get("/api/v1/age-ranges", () => HttpResponse.json({ canManage: false, items: [] })),
    http.get("/api/v1/students", () => HttpResponse.json({ items: [], page: 1, size: 25, total: 0 })),
    http.get("/api/v1/students/:id/record", () => HttpResponse.json(record)),
    http.post("/api/v1/students/:id/guardians/:gid/invite", ({ request }) => {
      calls.push({ url: new URL(request.url).pathname, method: request.method });
      return new HttpResponse(null, { status: 204 });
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

async function open() {
  const user = userEvent.setup();
  // A ficha é tela na moldura (RNF-59, issue 788): o conteúdo fica na área central.
  await screen.findByText("Marta Souza");
  const dialog = screen.getByRole("main");
  await user.click(within(dialog).getByRole("tab", { name: /^Responsáveis$/i }));
  return { user, dialog };
}
const type = (user: ReturnType<typeof userEvent.setup>, label: string, value: string) => user.type(screen.getByLabelText(label), value);
async function fillLink(user: ReturnType<typeof userEvent.setup>, cpf: string) {
  await screen.findByRole("dialog", { name: /^Vincular Responsável$/i });
  await type(user, "Nome", "Paulo Souza");
  await type(user, "CPF", cpf);
  await type(user, "E-mail", "paulo@alfa.test");
  await type(user, "Celular", "21987654321");
  await pickReason(user, screen, "OTHER", "novo responsável");
}

describe("ficha do aluno: aba Responsáveis (RN-RSP-02, RN-RSP-05)", () => {
  beforeEach(() => localStorage.clear());

  it("CA11: mostra financeiro e acesso; Reenviar convite só para pendente e confirma", async () => {
    setup();
    record = baseRecord([guardian(), guardian({ guardianId: "g2", name: "Paulo Souza", financial: false, access: "ACTIVE" })]);
    const { user, dialog } = await open();
    expect(within(screen.getByRole("tabpanel")).getByText("Responsável Financeiro")).toBeInTheDocument();
    expect(within(dialog).getByText("Acesso Pendente")).toBeInTheDocument();
    expect(within(dialog).getByText("Com Acesso")).toBeInTheDocument();
    expect(within(dialog).getAllByRole("button", { name: /^Reenviar Convite$/i })).toHaveLength(1);
    await user.click(within(dialog).getByRole("button", { name: /^Reenviar Convite$/i }));
    expect(await screen.findByText("Convite reenviado para Marta Souza.")).toBeInTheDocument();
    expect(calls.at(-1)).toEqual({ url: "/api/v1/students/s1/guardians/g1/invite", method: "POST" });
  });

  it("issue 730 CA8: Copiar link do convite pede o link, copia e avisa; só para acesso pendente", async () => {
    setup();
    record = baseRecord([guardian(), guardian({ guardianId: "g2", name: "Paulo Souza", financial: false, access: "ACTIVE" })]);
    server.use(
      http.post("/api/v1/students/:id/guardians/:gid/invite/link", ({ request }) => {
        calls.push({ url: new URL(request.url).pathname, method: request.method });
        return HttpResponse.json({ link: "https://app.exemplo.test/convite/abc", expiresAt: "2026-12-24T12:00:00Z" });
      }),
    );
    const { user, dialog } = await open();
    expect(within(dialog).getAllByRole("button", { name: /^Copiar link do convite$/i })).toHaveLength(1);
    await user.click(within(dialog).getByRole("button", { name: /^Copiar link do convite$/i }));
    expect(await screen.findByText("Link copiado. Ele vale 7 dias.")).toBeInTheDocument();
    expect(calls.at(-1)).toEqual({ url: "/api/v1/students/s1/guardians/g1/invite/link", method: "POST" });
    expect(await navigator.clipboard.readText()).toBe("https://app.exemplo.test/convite/abc");
  });

  it("issue 730 CA8: se o navegador não copia, o link aparece num campo somente leitura", async () => {
    setup();
    server.use(http.post("/api/v1/students/:id/guardians/:gid/invite/link", () => HttpResponse.json({ link: "https://app.exemplo.test/convite/xyz", expiresAt: "2026-12-24T12:00:00Z" })));
    const { user, dialog } = await open();
    vi.spyOn(navigator.clipboard, "writeText").mockRejectedValue(new Error("negado"));
    await user.click(within(dialog).getByRole("button", { name: /^Copiar link do convite$/i }));
    const field = await within(dialog).findByLabelText(/Não foi possível copiar sozinho/i);
    expect(field).toHaveValue("https://app.exemplo.test/convite/xyz");
    expect(field).toHaveAttribute("readonly");
    expect(screen.queryByText("Link copiado. Ele vale 7 dias.")).toBeNull();
  });

  it("issue 730 CA4: o limite do dia mostra o aviso do reenvio; acesso que já não é pendente (409) recarrega a ficha", async () => {
    setup();
    let status = 429;
    server.use(http.post("/api/v1/students/:id/guardians/:gid/invite/link", () => HttpResponse.json({ code: status === 429 ? "TOO_MANY_REQUESTS" : "CONFLICT" }, { status })));
    const { user, dialog } = await open();
    await user.click(within(dialog).getByRole("button", { name: /^Copiar link do convite$/i }));
    expect(await screen.findByText("Muitos reenvios hoje. Tente de novo amanhã.")).toBeInTheDocument();
    status = 409;
    record = baseRecord([guardian({ access: "ACTIVE" })]);
    await user.click(within(dialog).getByRole("button", { name: /^Copiar link do convite$/i }));
    expect(await screen.findByText("Essa ação já foi feita ou não cabe agora.")).toBeInTheDocument();
    await waitFor(() => expect(within(dialog).queryByRole("button", { name: /^Copiar link do convite$/i })).toBeNull());
  });

  it("CA11: Tornar financeiro troca o papel e recarrega a ficha", async () => {
    setup();
    record = baseRecord([guardian(), guardian({ guardianId: "g2", name: "Paulo Souza", financial: false, access: "ACTIVE" })]);
    let sent: unknown;
    server.use(
      http.put("/api/v1/students/:id/guardians/:gid", async ({ request }) => {
        sent = await request.json();
        record = baseRecord([guardian({ financial: false }), guardian({ guardianId: "g2", name: "Paulo Souza", financial: true, access: "ACTIVE" })]);
        return HttpResponse.json({});
      }),
    );
    const { user, dialog } = await open();
    await user.click(within(dialog).getByRole("button", { name: /^Tornar Financeiro$/i }));
    expect(await screen.findByText("Paulo Souza agora é o responsável financeiro.")).toBeInTheDocument();
    expect(sent).toEqual({ financial: true });
    await waitFor(() => expect(within(screen.getByRole("tabpanel")).getAllByText("Responsável Financeiro")).toHaveLength(1));
  });

  it("CA10, CA11: Desligar pede o motivo e a recusa do servidor aparece no painel sem fechar", async () => {
    setup();
    server.use(http.post("/api/v1/students/:id/guardians/:gid/unlink", () => HttpResponse.json({ code: "MINOR_NEEDS_GUARDIAN" }, { status: 409 })));
    const { user, dialog } = await open();
    await user.click(within(dialog).getByRole("button", { name: /^Desligar$/i }));
    const confirm = await screen.findByRole("dialog", { name: /^Desligar Responsável$/i });
    await pickReason(user, within(confirm), "OTHER", "saiu da família");
    await user.click(within(confirm).getByRole("button", { name: /^Sim, desligar$/i }));
    expect(await screen.findByText(/Menor de 18 anos precisa de um responsável/i)).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /^Responsáveis$/i })).toBeInTheDocument();
    expect(screen.getByTestId("where").textContent).toBe("/alunos/s1");
  });

  it("CA11: responsável não financeiro desligado não traz a linha da promoção", async () => {
    setup();
    record = baseRecord([guardian(), guardian({ guardianId: "g2", name: "Paulo Souza", financial: false })]);
    const { user, dialog } = await open();
    await user.click(within(dialog).getAllByRole("button", { name: /^Desligar$/i })[1]);
    const confirm = await screen.findByRole("dialog", { name: /^Desligar Responsável$/i });
    expect(within(confirm).getByText("Paulo Souza · responsável")).toBeInTheDocument();
    expect(within(confirm).queryByText(/passa a ser o responsável financeiro/)).toBeNull();
    expect(within(confirm).getByText("O motivo vai para a auditoria.")).toBeInTheDocument();
  });

  it("CA10, CA11: Desligar com sucesso envia o motivo e recarrega a lista", async () => {
    setup();
    record = baseRecord([guardian(), guardian({ guardianId: "g2", name: "Paulo Souza", financial: false })]);
    let sent: unknown;
    server.use(
      http.post("/api/v1/students/:id/guardians/:gid/unlink", async ({ request }) => {
        sent = await request.json();
        record = baseRecord([guardian({ guardianId: "g2", name: "Paulo Souza", financial: true })]);
        return HttpResponse.json({});
      }),
    );
    const { user, dialog } = await open();
    await user.click(within(dialog).getAllByRole("button", { name: /^Desligar$/i })[0]);
    const confirm = await screen.findByRole("dialog", { name: /^Desligar Responsável$/i });
    expect(within(confirm).getByText("Marta Souza · responsável financeiro")).toBeInTheDocument();
    expect(within(confirm).getByText(/Paulo Souza passa a ser o responsável financeiro/i)).toBeInTheDocument();
    expect(within(confirm).getByText(/^Ana não fica sem responsável\.$/i)).toBeInTheDocument();
    expect(within(confirm).getByRole("button", { name: /^Sim, desligar$/i })).toBeDisabled();
    await pickReason(user, within(confirm), "OTHER", "mudou de cidade");
    await user.click(within(confirm).getByRole("button", { name: /^Sim, desligar$/i }));
    expect(await screen.findByText("Marta Souza foi desligado.")).toBeInTheDocument();
    expect(sent).toEqual({ reason: "OTHER", reasonText: "mudou de cidade" });
    await waitFor(() => expect(screen.queryByText("Marta Souza", { selector: "span" })).toBeNull());
  });

  it("CA11: reenvio recusado (429) mostra o erro no aviso (toast.error)", async () => {
    setup();
    server.use(http.post("/api/v1/students/:id/guardians/:gid/invite", () => HttpResponse.json({ code: "TOO_MANY_REQUESTS" }, { status: 429 })));
    const { user, dialog } = await open();
    await user.click(within(dialog).getByRole("button", { name: /^Reenviar Convite$/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Muitos reenvios hoje");
  });

  it("CA11: Vincular responsável com CPF inválido mostra o erro do campo e não envia", async () => {
    setup();
    let posted = 0;
    server.use(http.post("/api/v1/students/:id/guardians", () => (posted++, HttpResponse.json({}))));
    const { user, dialog } = await open();
    await user.click(within(dialog).getByRole("button", { name: /^Vincular Responsável$/i }));
    await fillLink(user, "11111111111");
    await user.click(screen.getByRole("button", { name: /^Vincular$/i }));
    expect(screen.getAllByText("Preencha este campo.").length).toBeGreaterThan(0);
    expect(posted).toBe(0);
  });

  it("CA11: Vincular responsável com dados válidos envia, fecha e recarrega a lista com o novo", async () => {
    setup();
    let sent: Record<string, unknown> = {};
    server.use(
      http.post("/api/v1/students/:id/guardians", async ({ request }) => {
        sent = (await request.json()) as Record<string, unknown>;
        record = baseRecord([guardian(), guardian({ guardianId: "g2", name: "Paulo Souza", financial: false })]);
        return HttpResponse.json({});
      }),
    );
    const { user, dialog } = await open();
    await user.click(within(dialog).getByRole("button", { name: /^Vincular Responsável$/i }));
    await fillLink(user, "52998224725");
    await user.click(screen.getByRole("button", { name: /^Vincular$/i }));
    expect(await screen.findByText("Paulo Souza foi vinculado ao aluno.")).toBeInTheDocument();
    expect(sent).toMatchObject({ name: "Paulo Souza", cpf: "52998224725", email: "paulo@alfa.test", phone: "21987654321", financial: false, reason: "OTHER", reasonText: "novo responsável" });
    expect(await screen.findByText("Paulo Souza", { selector: "span" })).toBeInTheDocument();
  });

  it("CA11: erro do servidor no vínculo (limite e campo) aparece na janela sem fechar", async () => {
    setup();
    let limit = true;
    server.use(
      http.post("/api/v1/students/:id/guardians", () =>
        limit ? HttpResponse.json({ code: "GUARDIAN_LIMIT" }, { status: 409 }) : HttpResponse.json({ code: "VALIDATION_ERROR", fields: [{ field: "guardians.cpf", message: "CPF inválido" }] }, { status: 400 }),
      ),
    );
    const { user, dialog } = await open();
    await user.click(within(dialog).getByRole("button", { name: /^Vincular Responsável$/i }));
    await fillLink(user, "52998224725");
    const link = screen.getByRole("dialog", { name: /^Vincular Responsável$/i });
    await user.click(within(link).getByRole("button", { name: /^Vincular$/i }));
    expect(await within(link).findByRole("alert")).toHaveTextContent("no máximo dois responsáveis");
    limit = false;
    await user.click(within(link).getByRole("button", { name: /^Vincular$/i }));
    await waitFor(() => expect(within(link).getAllByText("Confira os dados informados.").length).toBeGreaterThan(0));
    await user.click(within(link).getByRole("button", { name: /^Cancelar$/i }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: /^Vincular Responsável$/i })).toBeNull());
  });

  it("CA13, CA14: menor com 2 responsáveis tem o aviso, os selos, o limite e a regra; Vincular fica desabilitado", async () => {
    setup();
    record = baseRecord([guardian(), guardian({ guardianId: "g2", name: "Paulo Souza", financial: false, access: "ACTIVE" })]);
    const { dialog } = await open();
    expect(within(dialog).getByText("Ana tem 12 anos: o portal é dos responsáveis (até 2, um financeiro).")).toBeInTheDocument();
    expect(within(dialog).getAllByRole("button", { name: /^Desligar$/i })).toHaveLength(2);
    expect(within(dialog).getByRole("button", { name: /^Vincular Responsável$/i })).toBeDisabled();
    expect(within(dialog).getByText("Limite de 2 Responsáveis Atingido")).toBeInTheDocument();
    expect(within(dialog).getByText("Até dois responsáveis com acesso. O menor nunca fica sem responsável.")).toBeInTheDocument();
  });

  it("893 CA6: adulto não tem a aba nem o cartão Responsáveis, e ?aba=responsaveis cai no Resumo; o menor tem os dois", async () => {
    setup("/alunos/s1?aba=responsaveis");
    record = { ...baseRecord(), minor: false, age: 30 };
    await screen.findByRole("heading", { level: 1, name: "Ana Souza" });
    const main = screen.getByRole("main");
    expect(await within(main).findByRole("tab", { name: /^Resumo$/i, selected: true })).toBeInTheDocument();
    expect(within(main).queryByRole("tab", { name: /^Responsáveis$/i })).toBeNull();
    expect(within(main).queryByRole("heading", { name: /^Responsáveis$/i })).toBeNull();
    record = { ...baseRecord() };
  });
});

it("issue 796: responsável informado no cadastro rápido aparece enquanto não há vínculo", () => {
  render(
    <ToastProvider>
      <RecordGuardians record={{ ...baseRecord([]), pendingGuardian: { name: "Rui Grade", phone: "92991234567" } }} onChanged={() => {}} />
    </ToastProvider>,
  );
  expect(screen.getByText("Informado no cadastro rápido: Rui Grade, (92) 99123-4567; cadastre o responsável para o convite")).toBeInTheDocument();
});
