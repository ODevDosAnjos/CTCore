import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { App } from "@/App";
import { SessionProvider, type SessionView } from "@/features/auth/SessionProvider";
import type { PortalRequest } from "@/features/portal-requests/types";
import { queryClient } from "@/lib/queryClient";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDeviceNarrow, setDevicePrefersDark } from "@/test/device";
import { ThemeProvider } from "@/theme/ThemeProvider";

const session = (role: string): SessionView => ({
  account: { id: "a", email: "x@x.com", name: "X" },
  links: [{ id: "l1", organizationId: "o", organizationName: "Alfa", role, unitIds: [] }],
  activeLinkId: "l1",
  twoFactor: { enabled: false, required: false },
});
const done: PortalRequest = {
  id: "r1", kind: "PLAN_CHANGE", status: "REFUSED", studentId: "s1", studentName: "Aluno", unitId: "u1", unit: "Centro", modalityRowId: "m1", modality: "Judô", targetClassId: null, targetClass: null,
  targetPlanId: "p2", targetPlan: "Judô Livre", targetModalityId: null, targetUnitId: null, targetUnit: null, reason: null, reasonText: null, note: null, responseCode: null, response: "Fale com a recepção.", createdAt: "2026-10-20T15:00:00Z", decidedAt: "2026-10-21T15:00:00Z", expiresAt: "2026-11-19", currentClass: "Judô Manhã", currentPlan: "Judô 2x",
};
const open: PortalRequest = { ...done, id: "r2", kind: "CLASS_CHANGE", status: "OPEN", response: null, decidedAt: null, targetClass: "Judô Noite", expiresAt: "2099-01-01" };
const approved: PortalRequest = { ...done, id: "r3", kind: "NEW_MODALITY", status: "APPROVED", response: null, modality: "Boxe", targetUnit: "Centro", createdAt: "2026-10-10T15:00:00Z" };
const judo = (closureRequestedAt: string | null, id = "m1", name = "Judô") => ({
  modalityRowId: id, modalityId: "d1", modality: name, unitId: "u1", unit: "Centro", currentClass: { id: "k1", name: "Judô Manhã" }, currentPlan: { id: "p1", name: "Judô 2x" }, closureRequestedAt,
  classes: [{ id: "k2", name: "Judô Noite", schedule: [{ weekday: 2, startsAt: "19:00", endsAt: "20:00" }, { weekday: 4, startsAt: "19:00", endsAt: "20:00" }], teacher: "Thiago Moreira" as string | null, available: true, unavailableReason: null as "AGE" | null }],
  plans: [{ id: "p2", name: "Judô Livre", valueCents: 22000, available: true, unavailableReason: null }, { id: "p3", name: "Judô Kids", valueCents: 15000, available: false, unavailableReason: "AGE" }],
});
const offers = [{ unitId: "u1", unit: "Centro", modalityId: "d2", modality: "Boxe" }, { unitId: "u2", unit: "Norte", modalityId: "d3", modality: "Muay Thai" }];
type Switches = { classChange: boolean; newModality: boolean; planChange: boolean };
const ON: Switches = { classChange: true, newModality: true, planChange: true };
// RN-MAT-16a: contato e chaves de cada unidade das modalidades e das ofertas.
const unitsWith = (centro: Partial<Switches> = {}, norte: Partial<Switches> = {}) => [
  { unitId: "u1", unit: "Centro", phone: "2133334444", email: "centro@academia.example", ...ON, ...centro },
  { unitId: "u2", unit: "Norte", phone: null, email: "norte@academia.example", ...ON, ...norte },
];
const options = (rows = [judo(null)], list = offers, units = unitsWith()) => ({ modalities: rows, offers: list, units });

let posted: unknown[];
function setup(over: { students?: () => Response; requests?: PortalRequest[]; options?: ReturnType<typeof options>; role?: string } = {}) {
  queryClient.clear(); // cada abertura nova começa sem dado guardado
  posted = [];
  window.history.replaceState(null, "", "/portal/pedidos");
  server.use(
    http.get("/api/v1/portal/shell", () =>
      HttpResponse.json({ organization: { name: "Academia Alfa", logoUrl: null }, reduced: false, unreadAnnouncements: 0, unit: { name: "Centro", address: "Rua A, 1", phone: "(21) 97000-1200" } }),
    ),
    http.get("/api/v1/auth/session", () => HttpResponse.json(session(over.role ?? "STUDENT"))),
    http.get("/api/v1/portal/term", () => HttpResponse.json([])),
    http.get("/api/v1/portal/students", over.students ?? (() => HttpResponse.json([{ id: "s1", name: "Aluno Adulto Fictício", photoUrl: null, self: true }]))),
    http.get("/api/v1/portal/students/:id/request-options", ({ params }) => HttpResponse.json(params.id === "s2" ? options([judo(null, "m9", "Boxe")]) : (over.options ?? options()))),
    http.get("/api/v1/portal/students/:id/requests", ({ params }) => HttpResponse.json(params.id === "s2" ? [] : (over.requests ?? [done]))),
    http.post("/api/v1/portal/students/:id/requests", async ({ request }) => {
      posted.push(await request.json());
      return HttpResponse.json(done, { status: 201 });
    }),
  );
  return render(
    <ThemeProvider>
      <MemoryRouter initialEntries={["/portal/pedidos"]}>
        <SessionProvider>
          <App />
        </SessionProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
}
const ask = async (user: ReturnType<typeof userEvent.setup>, title: string) => user.click(await screen.findByRole("button", { name: new RegExp(`^Pedir: ${title}$`, "i") }));

afterEach(() => setDeviceNarrow(false));

describe("PortalRequestsPage do portal (RF-MAT-04, #500)", () => {
  it("CA1, CA14: cabeçalho, quatro cartões, sem seletor de aluno nem cartão antigo; axe nos dois temas", async () => {
    for (const dark of [false, true]) {
      setDevicePrefersDark(dark);
      const { container, unmount } = setup();
      expect(await screen.findByRole("heading", { name: /^Pedidos$/i, level: 1 })).toBeInTheDocument();
      expect(screen.getByText("Meus Dados", { selector: "p" })).toBeInTheDocument();
      expect(screen.queryByText("A academia sempre confirma. Pedidos sem resposta expiram em 30 dias e você é avisado.")).toBeNull();
      for (const title of ["Trocar de Turma", "Nova Modalidade", "Trocar de Plano", "Solicitar Encerramento"]) expect(await screen.findByRole("button", { name: new RegExp(`^Pedir: ${title}$`, "i") })).toBeEnabled();
      expect(screen.getByText("A academia tem 7 dias para conversar com você")).toBeInTheDocument();
      expect(screen.queryByText("Fazer um Pedido")).toBeNull();
      expect(screen.queryByRole("list", { name: /^Alunos$/i })).toBeNull();
      expect(await axeViolations(container)).toEqual([]);
      unmount();
    }
  });

  it("CA1: no celular tem Voltar, sem subtítulo, e só o título nos cartões", async () => {
    setDeviceNarrow(true);
    setup();
    expect(await screen.findByRole("button", { name: /^Voltar$/i })).toBeInTheDocument();
    expect(screen.queryByText("A academia sempre confirma. Sem resposta em 30 dias, o pedido expira.")).toBeNull();
    expect(await screen.findByRole("button", { name: /^Pedir: Trocar de turma$/i })).toHaveTextContent(/^Trocar de turma$/i);
    expect(screen.queryByText(/^Escolha outra turma da mesma modalidade$/i)).toBeNull();
  });

  it("CA2: sem modalidade ativa os três cartões ficam desabilitados; sem oferta, Nova modalidade", async () => {
    const { unmount } = setup({ options: options([], offers.slice(0, 1)) });
    expect(await screen.findByRole("button", { name: /^Pedir: Trocar de turma$/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /^Pedir: Trocar de plano$/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /^Pedir: Solicitar encerramento$/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /^Pedir: Nova modalidade$/i })).toBeEnabled();
    unmount();
    setup({ options: options([judo(null)], []) });
    expect(await screen.findByRole("button", { name: /^Pedir: Nova modalidade$/i })).toBeDisabled();
  });

  it("CA3: responsável com dois alunos escolhe o aluno e a tela recarrega", async () => {
    const user = userEvent.setup();
    setup({ students: () => HttpResponse.json([{ id: "s1", name: "Filho Um", photoUrl: null, self: false }, { id: "s2", name: "Filho Dois", photoUrl: null, self: false }]) });
    expect(await screen.findByText("Recusado")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^Filho Dois$/i }));
    expect(await screen.findByText("Nenhum Pedido Ainda")).toBeInTheDocument();
  });

  it("CA4, CA5, CA6: a tabela mostra tipo, detalhe, data, situação e a nota de cada pedido", async () => {
    setup({ requests: [open, done, approved] });
    expect(await screen.findByRole("columnheader", { name: /^Situação$/i })).toBeInTheDocument();
    expect(screen.getByText("Aguardando a Academia")).toBeInTheDocument();
    expect(screen.getByText("Judô: Judô Manhã → Judô Noite")).toBeInTheDocument();
    expect(screen.getByText(/^expira em \d+ dias$/)).toBeInTheDocument();
    expect(screen.getByText(/^“Fale com a recepção\.”$/i)).toBeInTheDocument();
    expect(within(screen.getByRole("table")).queryByText(/WhatsApp/i)).toBeNull();
    expect(screen.getAllByText(/^20\/10\/2026$/i).length).toBeGreaterThan(0);
    expect(screen.getByText("Aprovado").dataset.tone).toBe("ok");
    expect(screen.getByText("Recusado").dataset.tone).toBe("neutral");
    expect(screen.getByText("Aguardando a Academia").dataset.tone).toBe("warn");
  });

  it("CA4: no celular os pedidos viram cartões com \"Aguardando\"", async () => {
    setDeviceNarrow(true);
    setup({ requests: [open] });
    expect(await screen.findByText("Aguardando")).toBeInTheDocument();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("CA6: troca de turma lista a turma com dias, horário e professor e envia o pedido", async () => {
    const user = userEvent.setup();
    setup();
    await ask(user, "Trocar de Turma");
    const dialog = await screen.findByRole("dialog", { name: /^Pedir Troca de Turma$/i });
    expect(within(dialog).getByText("Judô · Centro")).toBeInTheDocument();
    const submit = within(dialog).getByRole("button", { name: /^Enviar Pedido$/i });
    expect(submit).toBeDisabled();
    expect(within(dialog).getAllByRole("option").map((o) => o.textContent).slice(1)).toEqual(["Judô Noite · Ter e Qui 19h · Thiago Moreira"]);
    expect(within(dialog).getByText("Plano e mensalidade não mudam. A troca vale quando a academia aprovar.")).toBeInTheDocument();
    await user.selectOptions(within(dialog).getByLabelText(/^Nova turma principal/i), "k2");
    await user.type(within(dialog).getByLabelText(/^Mensagem para a Academia/), "Troco por causa do trabalho");
    await user.click(submit);
    await waitFor(() => expect(posted).toEqual([{ kind: "CLASS_CHANGE", note: "Troco por causa do trabalho", modalityRowId: "m1", targetClassId: "k2" }]));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("CA11: com duas modalidades \"Modalidade\" é seletor e a lista de turmas muda", async () => {
    const user = userEvent.setup();
    const outra = { ...judo(null, "m2", "Boxe"), classes: [{ id: "k9", name: "Boxe Noite", schedule: [{ weekday: 1, startsAt: "20:30", endsAt: "21:30" }], teacher: "Ana Lima", available: true, unavailableReason: null }, { id: "k8", name: "Boxe Manhã", schedule: [{ weekday: 1, startsAt: "08:30", endsAt: "09:30" }], teacher: null, available: true, unavailableReason: null }] };
    setup({ options: options([judo(null), outra]) });
    await ask(user, "Trocar de Turma");
    const dialog = await screen.findByRole("dialog", { name: /^Pedir Troca de Turma$/i });
    expect(within(dialog).queryByLabelText(/^Nova turma principal/i)).toBeNull();
    await user.selectOptions(within(dialog).getByLabelText(/^Modalidade/), "m2");
    expect(within(dialog).getAllByRole("option").map((o) => o.textContent).slice(-2)).toEqual(["Boxe Noite · Seg 20h30 · Ana Lima", "Boxe Manhã · Seg 8h30 · Professor a Definir"]);
  });

  it("#1181 CA7: turma fora da faixa etária aparece desabilitada com o motivo; a outra continua disponível", async () => {
    const user = userEvent.setup();
    const base = judo(null);
    setup({ options: options([{ ...base, classes: [...base.classes, { ...base.classes[0], id: "k3", name: "Judô Adulto", available: false, unavailableReason: "AGE" }] }]) });
    await ask(user, "Trocar de Turma");
    const dialog = await screen.findByRole("dialog", { name: /^Pedir Troca de Turma$/i });
    expect(within(dialog).getByRole("option", { name: "Judô Adulto · Ter e Qui 19h · Thiago Moreira · Fora da Faixa Etária" })).toBeDisabled();
    expect(within(dialog).getByRole("option", { name: "Judô Noite · Ter e Qui 19h · Thiago Moreira" })).toBeEnabled();
  });

  it("CA7: troca de plano mostra o plano atual, valores e o plano fora da idade desabilitado", async () => {
    const user = userEvent.setup();
    setup();
    await ask(user, "Trocar de Plano");
    const dialog = await screen.findByRole("dialog", { name: /^Pedir Troca de Plano$/i });
    expect(within(dialog).getByText("Judô 2x")).toBeInTheDocument();
    expect(within(dialog).getByText("R$ 220,00")).toBeInTheDocument();
    expect(within(dialog).getByRole("radio", { name: /Judô Kids/ })).toBeDisabled();
    expect(within(dialog).getByText("Fora da Faixa Etária")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("radio", { name: /Judô Livre/ }));
    await user.click(within(dialog).getByRole("button", { name: /^Enviar Pedido$/i }));
    await waitFor(() => expect(posted).toEqual([{ kind: "PLAN_CHANGE", modalityRowId: "m1", targetPlanId: "p2" }]));
  });

  it("CA8: nova modalidade tem unidade e modalidade separadas, resumo com 3 itens e envia os dois", async () => {
    const user = userEvent.setup();
    setup();
    await ask(user, "Nova Modalidade");
    const dialog = await screen.findByRole("dialog", { name: /^Pedir Nova Modalidade$/i });
    await user.selectOptions(within(dialog).getByLabelText(/^Unidade/), "u2");
    expect(within(dialog).getByLabelText(/^Modalidade/).textContent).toBe("EscolhaMuay Thai");
    expect(within(dialog).getAllByRole("listitem")).toHaveLength(3);
    await user.selectOptions(within(dialog).getByLabelText(/^Modalidade/), "d3");
    await user.click(within(dialog).getByRole("button", { name: /^Enviar Pedido$/i }));
    await waitFor(() => expect(posted).toEqual([{ kind: "NEW_MODALITY", targetUnitId: "u2", targetModalityId: "d3" }]));
  });

  it("CA9: solicitar encerramento exige o motivo, mostra o resumo e envia motivo e conversa", async () => {
    const user = userEvent.setup();
    setup({ options: options([judo(null), judo(null, "m2", "Boxe")]) });
    await ask(user, "Solicitar Encerramento");
    const dialog = await screen.findByRole("dialog", { name: /^Solicitar Encerramento$/i });
    await user.selectOptions(within(dialog).getByLabelText(/^Modalidade/), "m1");
    const submit = within(dialog).getByRole("button", { name: /^Enviar Pedido$/i });
    expect(submit).toBeDisabled();
    expect(within(dialog).getByText(/fica “Encerramento solicitado” hoje, \d\d\/\d\d\/\d{4}\./i)).toBeInTheDocument();
    expect(within(dialog).getByText("Boxe continua normal.")).toBeInTheDocument();
    await user.selectOptions(within(dialog).getByLabelText(/^Motivo/), "FINANCIAL");
    await user.type(within(dialog).getByLabelText("Quer contar mais? (opcional)"), "Mudei de emprego");
    await user.click(submit);
    await waitFor(() => expect(posted).toEqual([{ kind: "CLOSURE", modalityRowId: "m1", reason: "FINANCIAL", note: "Mudei de emprego" }]));
  });

  it("CA10: com encerramento aberto, Pedir troca de turma e de plano só mostra o aviso e nada é enviado", async () => {
    const user = userEvent.setup();
    setup({ options: options([judo("2026-10-20T15:00:00Z", "m1", "Muay Thai")]) });
    for (const [title, dialogName] of [["Trocar de Turma", "Pedir Troca de Turma"], ["Trocar de Plano", "Pedir Troca de Plano"]]) {
      await ask(user, title);
      const dialog = await screen.findByRole("dialog", { name: dialogName });
      expect(within(dialog).getByText(/Há um pedido de encerramento aberto para o Muay Thai\. Enquanto ele estiver aberto/)).toBeInTheDocument();
      expect(within(dialog).getByText("Muay Thai · Centro")).toBeInTheDocument();
      expect(within(dialog).queryByRole("button", { name: /^Enviar Pedido$/i })).toBeNull();
      await user.click(within(dialog).getByRole("button", { name: /^Entendi$/i }));
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    }
    expect(posted).toEqual([]);
    await ask(user, "Solicitar Encerramento");
    expect(await screen.findByRole("dialog", { name: /^Solicitar Encerramento$/i })).toBeInTheDocument();
  });

  it("RN-MAT-16a CA4: troca de turma desligada na unidade da modalidade escolhida mostra Fale com a academia com o contato, sem turma nem enviar; a outra unidade segue normal", async () => {
    const user = userEvent.setup();
    const norte = { ...judo(null, "m2", "Boxe"), unitId: "u2", unit: "Norte" };
    setup({ options: options([judo(null), norte], offers, unitsWith({ classChange: false })) });
    await ask(user, "Trocar de Turma");
    const dialog = await screen.findByRole("dialog", { name: /^Pedir Troca de Turma$/i });
    await user.selectOptions(within(dialog).getByLabelText(/^Modalidade/), "m1");
    expect(within(dialog).getByText("Fale com a Academia")).toBeInTheDocument();
    expect(within(dialog).getByText(/A Centro não recebe este pedido pelo portal/)).toBeInTheDocument();
    expect(within(dialog).getByText("(21) 3333-4444")).toBeInTheDocument();
    expect(within(dialog).getByText("centro@academia.example")).toBeInTheDocument();
    expect(within(dialog).queryByRole("link", { name: /WhatsApp/i })).toBeNull();
    expect(within(dialog).queryByLabelText(/^Nova turma principal/i)).toBeNull();
    expect(within(dialog).queryByRole("button", { name: /^Enviar Pedido$/i })).toBeNull();
    await user.selectOptions(within(dialog).getByLabelText(/^Modalidade/), "m2");
    expect(within(dialog).queryByText("Fale com a Academia")).toBeNull();
    expect(within(dialog).getByLabelText(/^Nova turma principal/i)).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: /^Enviar Pedido$/i })).toBeInTheDocument();
    await user.selectOptions(within(dialog).getByLabelText(/^Modalidade/), "m1");
    await user.click(within(dialog).getByRole("button", { name: /^Entendi$/i }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(posted).toEqual([]);
  });

  it("RN-MAT-16a CA4: troca de plano desligada já abre no aviso; nova modalidade avisa só na unidade desligada, sem WhatsApp", async () => {
    const user = userEvent.setup();
    setup({ options: options([judo(null)], offers, unitsWith({ planChange: false }, { newModality: false })) });
    await ask(user, "Trocar de Plano");
    let dialog = await screen.findByRole("dialog", { name: /^Pedir Troca de Plano$/i });
    expect(within(dialog).getByText("Fale com a Academia")).toBeInTheDocument();
    expect(within(dialog).queryByRole("radio")).toBeNull();
    expect(within(dialog).queryByRole("button", { name: /^Enviar Pedido$/i })).toBeNull();
    await user.click(within(dialog).getByRole("button", { name: /^Entendi$/i }));
    await ask(user, "Nova Modalidade");
    dialog = await screen.findByRole("dialog", { name: /^Pedir Nova Modalidade$/i });
    await user.selectOptions(within(dialog).getByLabelText(/^Unidade/), "u2");
    expect(within(dialog).getByText(/A Norte não recebe este pedido pelo portal/)).toBeInTheDocument();
    expect(within(dialog).getByText("norte@academia.example")).toBeInTheDocument();
    expect(within(dialog).queryByRole("link", { name: /^WhatsApp da unidade$/i })).toBeNull();
    expect(within(dialog).queryByLabelText(/^Modalidade/)).toBeNull();
    expect(within(dialog).queryByRole("button", { name: /^Enviar Pedido$/i })).toBeNull();
    await user.selectOptions(within(dialog).getByLabelText(/^Unidade/), "u1");
    expect(within(dialog).queryByText("Fale com a Academia")).toBeNull();
    expect(within(dialog).getByRole("button", { name: /^Enviar Pedido$/i })).toBeInTheDocument();
  });

  it("RN-MAT-16a CA6: com as três chaves desligadas o encerramento tem o botão de enviar e envia; 409 PORTAL_REQUEST_DISABLED mostra a mensagem própria", async () => {
    const user = userEvent.setup();
    setup({ options: options([judo(null)], offers, unitsWith({ classChange: false, newModality: false, planChange: false })) });
    await ask(user, "Solicitar Encerramento");
    const dialog = await screen.findByRole("dialog", { name: /^Solicitar Encerramento$/i });
    expect(within(dialog).queryByText("Fale com a Academia")).toBeNull();
    await user.selectOptions(within(dialog).getByLabelText(/^Motivo/), "FINANCIAL");
    server.use(http.post("/api/v1/portal/students/:id/requests", () => HttpResponse.json({ code: "PORTAL_REQUEST_DISABLED", message: "x" }, { status: 409 })));
    await user.click(within(dialog).getByRole("button", { name: /^Enviar Pedido$/i }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("A unidade não recebe este pedido pelo portal. Fale com a academia. Nada foi salvo.");
  });

  it("CA12: 409 mostra o aviso na janela e não fecha; 403 mostra a mensagem do servidor", async () => {
    const user = userEvent.setup();
    setup();
    server.use(http.post("/api/v1/portal/students/:id/requests", () => HttpResponse.json({ code: "REQUEST_ALREADY_OPEN", message: "x" }, { status: 409 })));
    await ask(user, "Trocar de Plano");
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("radio", { name: /Judô Livre/ }));
    await user.click(within(dialog).getByRole("button", { name: /^Enviar Pedido$/i }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Já existe um pedido igual em aberto.");
    server.use(http.post("/api/v1/portal/students/:id/requests", () => HttpResponse.json({ code: "FORBIDDEN", message: "x" }, { status: 403 })));
    await user.click(within(dialog).getByRole("button", { name: /^Enviar Pedido$/i }));
    expect(await within(dialog).findByText("Só o aluno adulto ou o responsável financeiro pode fazer pedidos.")).toBeInTheDocument();
  });

  it("CA14: sem pedidos mostra o vazio; falha mostra erro com nova tentativa; 403 mostra sem permissão", async () => {
    const { unmount } = setup({ requests: [] });
    expect(await screen.findByText("Nenhum Pedido Ainda")).toBeInTheDocument();
    unmount();
    const err = setup({ students: () => new HttpResponse(null, { status: 500 }) });
    expect(await screen.findByRole("button", { name: /tentar de novo/i })).toBeInTheDocument();
    err.unmount();
    setup({ students: () => HttpResponse.json({ code: "FORBIDDEN", message: "x" }, { status: 403 }) });
    expect(await screen.findByText("Você Não Tem Acesso")).toBeInTheDocument();
  });
});
