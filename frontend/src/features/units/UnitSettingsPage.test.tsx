import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { useEffect } from "react";
import { MemoryRouter, useLocation } from "react-router";
import { App } from "@/App";
import { SessionProvider, type SessionView } from "@/features/auth/SessionProvider";
import { mockPermissions } from "@/mocks/permissions";
import { server } from "@/mocks/server";
import { expectTeacherAtHome, portalShellOk } from "@/test/portalShell";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { ThemeProvider } from "@/theme/ThemeProvider";
import { vi } from "vitest";
import type { UnitDetail } from "./useUnitSettings";

const session = (role: string): SessionView => ({
  account: { id: "a", email: "x@x.com", name: "X" },
  links: [{ id: "l1", organizationId: "o", organizationName: "Alfa", role, unitIds: [] }],
  activeLinkId: "l1",
  twoFactor: { enabled: false, required: false },
});
const A = "00000000-0000-0000-0000-00000000000a";
const B = "00000000-0000-0000-0000-00000000000b";
const detail = (id: string, name: string): UnitDetail => ({
  id,
  name,
  shortName: name.toLowerCase().replace(" ", "-"),
  postalCode: null,
  address: null,
  city: null,
  latitude: null,
  longitude: null,
  phone: null,
  email: null,
  cnpj: null,
  legalName: null,
  active: true,
  timezone: "America/Sao_Paulo",
  version: 0,
  lastChange: null,
  about: null,
  instagram: null,
  openingHours: [],
  coverPhoto: null,
  photos: [],
  settings: {
    dueDay: 10,
    enrollmentFeeEnabled: false,
    enrollmentFeeCents: 0,
    feesCents: { cash: 0, pix: 0, bankSlip: 0, creditCard: 0, debitCard: 0, automaticDebit: 0, manualPix: 0, terminalCard: 0, transfer: 0 },
    pixKey: null,
    paymentAccount: "NOT_CONNECTED",
    paymentAccountAt: null,
    paymentAccountBy: null,
    onlineMethods: { pix: true, creditCard: true, debitCard: true, bankSlip: true, automaticDebit: true },
    pixKeyFallbackEnabled: true,
    reminders: {
      before: { enabled: true, days: 3 },
      due: { enabled: true },
      afterFirst: { enabled: true, days: 3 },
      afterSecond: { enabled: true, days: 10 },
    },
    remindersEnabled: true,
    remindersHour: 9,
    teacherPermissions: { announcements: true, agendaEdit: true, studentContacts: true, trialClasses: true, studentRecord: false },
    directoryEnabled: false,
    trialLinkEnabled: true,
    selfRegistrationLinkEnabled: true,
    trialLimit: 2,
    portalRequests: { classChange: true, newModality: true, planChange: true },
  },
});
const reach = (d: UnitDetail) => ({ id: d.id, name: d.name, shortName: d.shortName });

type Sent = { name: string; settings: Record<string, unknown> } & Record<string, unknown>;
let stored: Record<string, UnitDetail>;
let puts: { id: string; body: Sent }[];

let address = "";
function Address() {
  const { pathname, search } = useLocation();
  useEffect(() => {
    address = pathname + search;
  }, [pathname, search]);
  return null;
}

function setup(
  role: string,
  opts: { units?: UnitDetail[]; path?: string; read?: () => Response | Promise<Response>; reachable?: () => Response; organization?: () => Response } = {},
) {
  const units = opts.units ?? [detail(A, "Unidade A")];
  stored = Object.fromEntries(units.map((u) => [u.id, u]));
  puts = [];
  server.use(
    http.get("/api/v1/auth/session", () => HttpResponse.json(session(role))),
    portalShellOk, // o Professor usa a moldura do portal (issue 789)
    http.get("/api/v1/permissions", () => HttpResponse.json({ permissions: mockPermissions(role) })),
    http.get("/api/v1/units/reachable", opts.reachable ?? (() => HttpResponse.json({ allUnits: role === "COORDINATOR", units: units.map(reach) }))),
    // Issue 635: o cartão "Vale para todas as unidades" lê só as regras de GET /organization.
    http.get("/api/v1/organization", opts.organization ?? (() => HttpResponse.json({ rules: { deactivationDays: 30, formerStudentRetentionMonths: 12, trialRetentionMonths: 6, crossUnitTraining: "plan" } }))),
    http.get("/api/v1/units/:id/modalities", () => HttpResponse.json({ canManage: true, items: [{ id: "m1", name: "Judô", offered: true, classCount: 1, planCount: 3, graduationEnabled: true }] })),
    http.get("/api/v1/units/mine", () => HttpResponse.json([])), // a faixa de pagamentos da moldura (issue 97) lê as unidades; não é leitura da unidade aberta
    http.get("/api/v1/units/:id", opts.read ?? (({ params }) => HttpResponse.json(stored[String(params.id)]))),
    http.put("/api/v1/units/:id", async ({ request, params }) => {
      const body = (await request.json()) as Sent;
      puts.push({ id: String(params.id), body });
      if (body.settings.pixKey === "recusada") {
        return HttpResponse.json({ code: "VALIDATION_ERROR", fields: [{ field: "settings.pixKey", message: "chave recusada pelo servidor" }] }, { status: 400 });
      }
      const current = stored[String(params.id)]!;
      stored[current.id] = { ...current, ...body, settings: { ...current.settings, ...body.settings } } as UnitDetail;
      return HttpResponse.json(stored[current.id]);
    }),
  );
  return render(
    <ThemeProvider>
      <MemoryRouter initialEntries={[opts.path ?? `/configuracoes/unidades/${units[0]?.id ?? A}`]}>
        <SessionProvider>
          <App />
          <Address />
        </SessionProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
}

const ready = async (title = "Unidade A") => {
  await screen.findByRole("heading", { name: title, level: 1 });
  await screen.findByLabelText("Nome");
};
const save = () => screen.getByRole("button", { name: /^Salvar$/i });
const discard = () => screen.getByRole("button", { name: /^Descartar$/i });
const openTab = (user: ReturnType<typeof userEvent.setup>, name: string) => user.click(screen.getByRole("tab", { name: new RegExp(`^${name}`) }));

describe("UnitSettingsPage (RF-ORG-04)", () => {
  it("CA1: mostra o título sem subtítulo, a última alteração e as cinco abas na ordem da especificação", async () => {
    setup("COORDINATOR", { units: [{ ...detail(A, "Tijuca"), lastChange: { at: "2026-05-20T15:30:00Z", by: "Bia" } }] });
    await ready("Unidade Tijuca");
    expect(screen.queryByText("tijuca · cada unidade tem seus dados, recebimentos e links")).not.toBeInTheDocument();
    expect(screen.getByText("Última alteração em 20/05/2026 12h30 por Bia")).toBeInTheDocument();
    expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual(["Dados", "Cobrança", "Lembretes", "Divulgação", "Permissões do Professor"]);
  });


  it("CA8: a aba ativa vem de ?aba= (F5 mantém); aba inválida abre Dados sem erro", async () => {
    setup("COORDINATOR", { path: `/configuracoes/unidades/${A}?aba=payments` });
    await screen.findByRole("heading", { name: /^Unidade A$/i, level: 1 });
    expect(await screen.findByRole("tab", { name: /Cobrança/ })).toHaveAttribute("aria-selected", "true");
    cleanup();
    setup("COORDINATOR", { path: `/configuracoes/unidades/${A}?aba=nada` });
    await ready();
    expect(screen.getByRole("tab", { name: /Dados/ })).toHaveAttribute("aria-selected", "true");
  });
  it("CA2: o que foi digitado numa aba continua depois de trocar de aba e voltar, inclusive nos campos com máscara", async () => {
    const user = userEvent.setup();
    setup("COORDINATOR");
    await ready();
    await user.type(screen.getByLabelText("Nome"), "!");
    fireEvent.change(screen.getByLabelText("Telefone"), { target: { value: "21999998888" } });
    await openTab(user, "Lembretes");
    expect(screen.queryByLabelText("Nome")).not.toBeInTheDocument();
    await openTab(user, "Dados");
    expect(screen.getByLabelText("Nome")).toHaveValue("Unidade A!");
    expect(screen.getByLabelText("Telefone")).toHaveValue("(21) 99999-8888");
  });

  it("CA3: sem alteração os dois botões ficam desabilitados; alterado, ativos; Descartar volta tudo ao salvo; Salvar mostra Salvo", async () => {
    const user = userEvent.setup();
    setup("COORDINATOR");
    await ready();
    expect(save()).toBeDisabled();
    expect(discard()).toBeDisabled();
    await user.type(screen.getByLabelText("Nome"), "!");
    await openTab(user, "Permissões do Professor");
    await user.click(screen.getByRole("switch", { name: /^Ver Ficha do Aluno$/i }));
    expect(save()).toBeEnabled();
    expect(discard()).toBeEnabled();
    await user.click(discard());
    expect(screen.getByRole("switch", { name: /^Ver Ficha do Aluno$/i })).not.toBeChecked();
    await openTab(user, "Dados");
    expect(screen.getByLabelText("Nome")).toHaveValue("Unidade A");
    expect(save()).toBeDisabled();
    expect(discard()).toBeDisabled();
    await user.type(screen.getByLabelText("Nome"), "!");
    await user.click(save());
    expect(await screen.findByText("Salvo")).toBeInTheDocument();
    expect(puts).toHaveLength(1);
    expect(save()).toBeDisabled();
    expect(discard()).toBeDisabled();
  });

  it("CA17: salva as cinco abas num único PUT, em centavos, com o telefone limpo", async () => {
    const user = userEvent.setup({ delay: null });
    setup("COORDINATOR");
    await ready();
    fireEvent.change(screen.getByLabelText("Telefone"), { target: { value: "21999998888" } });
    await openTab(user, "Cobrança");
    fireEvent.change(screen.getByLabelText("Dia de Vencimento"), { target: { value: "20" } });
    await user.click(screen.getByRole("switch", { name: /^Cobrar Taxa de Matrícula$/i }));
    fireEvent.change(screen.getByLabelText("Valor da Taxa"), { target: { value: "15000" } });
    expect(screen.getByLabelText("Valor da Taxa")).toHaveValue("R$ 150,00");
    fireEvent.change(screen.getByLabelText("Pix"), { target: { value: "199" } });
    await openTab(user, "Lembretes");
    await user.click(screen.getByRole("switch", { name: /^3 dias depois$/i }));
    await openTab(user, "Cobrança"); // os campos que mudaram de aba mantêm o valor ao voltar
    expect(screen.getByLabelText("Valor da Taxa")).toHaveValue("R$ 150,00");
    await openTab(user, "Divulgação");
    await user.click(screen.getByRole("switch", { name: /^Pedido de Aula Experimental$/i }));
    await user.selectOptions(screen.getByLabelText("Limite de Aulas Experimentais por Pessoa"), "3");
    await openTab(user, "Permissões do Professor");
    await user.click(screen.getByRole("switch", { name: /^Editar e Cancelar Aulas$/i }));
    await user.click(screen.getByRole("switch", { name: /^Ver Ficha do Aluno$/i }));
    await user.click(save());
    expect(await screen.findByText("Salvo")).toBeInTheDocument();
    expect(puts).toHaveLength(1);
    const { settings, ...data } = puts[0]!.body;
    expect(data).toMatchObject({ name: "Unidade A", phone: "21999998888", cnpj: null, latitude: null });
    expect(settings.dueDay).toBe(20);
    expect(settings).toMatchObject({ enrollmentFeeEnabled: true, enrollmentFeeCents: 15000, trialLinkEnabled: false, directoryEnabled: false, trialLimit: 3 });
    expect(settings.reminders).toEqual({
      before: { enabled: true, days: 3 },
      due: { enabled: true },
      afterFirst: { enabled: false, days: 3 },
      afterSecond: { enabled: true, days: 10 },
    });
    expect((settings.feesCents as Record<string, number>).pix).toBe(199);
    expect(settings.teacherPermissions).toEqual({ announcements: true, agendaEdit: false, studentContacts: true, trialClasses: true, studentRecord: true });
    await openTab(user, "Dados");
    expect(screen.getByLabelText("Telefone")).toHaveValue("(21) 99999-8888");
  });

  it("#638 CA7: desligar, mudar o dia, religar, salvar e reabrir mostra o que foi salvo, com os quatro no PUT", async () => {
    const user = userEvent.setup();
    setup("COORDINATOR", { path: `/configuracoes/unidades/${A}?aba=reminders` });
    await user.click(await screen.findByRole("switch", { name: /^3 dias depois$/i }));
    const field = screen.getByLabelText("Dias Depois no 1º Lembrete");
    await user.clear(field);
    await user.type(field, "5");
    await user.click(screen.getByRole("switch", { name: /^5 dias depois$/i }));
    await user.click(screen.getByRole("switch", { name: /^No Dia do Vencimento$/i }));
    await user.click(save());
    expect(await screen.findByText("Salvo")).toBeInTheDocument();
    expect(puts[0]!.body.settings.reminders).toEqual({
      before: { enabled: true, days: 3 },
      due: { enabled: false },
      afterFirst: { enabled: true, days: 5 },
      afterSecond: { enabled: true, days: 10 },
    });
    await openTab(user, "Dados");
    await openTab(user, "Lembretes");
    expect(screen.getByRole("switch", { name: /^5 dias depois$/i })).toBeChecked();
    expect(screen.getByRole("switch", { name: /^No Dia do Vencimento$/i })).not.toBeChecked();
    expect(screen.getByLabelText("Dias Depois no 1º Lembrete")).toHaveValue("5");
  });

  it.each([
    ["Dias Antes do Vencimento", "", "Informe um número de 1 a 30."],
    ["Dias Antes do Vencimento", "0", "Informe um número de 1 a 30."], // o campo só aceita dígitos até o limite: 31 vira 3
    ["Dias Depois no 1º Lembrete", "0", "Informe um número de 1 a 60."],
    ["Dias Depois no 2º Lembrete", "0", "Informe um número de 1 a 60."],
    ["Dias Depois no 2º Lembrete", "3", "Use um dia diferente do 1º lembrete depois."],
  ])("#638 CA8: %s com '%s' mostra a mensagem, marca a aba e não envia", async (label, value, message) => {
    setup("COORDINATOR", { path: `/configuracoes/unidades/${A}?aba=reminders` });
    fireEvent.change(await screen.findByLabelText(label), { target: { value } });
    expect(screen.getByText(message)).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Lembretes/ })).toContainElement(screen.getByRole("img", { name: /^Há erro nesta aba$/i }));
    expect(save()).toBeDisabled();
    fireEvent.submit(save().closest("form")!);
    expect(puts).toHaveLength(0);
  });

  it("RN-MAT-16a CA8: desligar a troca de turma, salvar e reabrir mostra o que foi salvo, com as três chaves no PUT", async () => {
    const user = userEvent.setup();
    setup("COORDINATOR", { path: `/configuracoes/unidades/${A}?aba=links` });
    await user.click(await screen.findByRole("switch", { name: /^Troca de turma$/i }));
    await user.click(save());
    expect(await screen.findByText("Salvo")).toBeInTheDocument();
    expect(puts[0]!.body.settings.portalRequests).toEqual({ classChange: false, newModality: true, planChange: true });
    await openTab(user, "Dados");
    await openTab(user, "Divulgação");
    expect(screen.getByRole("switch", { name: /^Troca de turma$/i })).not.toBeChecked();
    expect(screen.getByRole("switch", { name: /^Nova modalidade$/i })).toBeChecked();
    expect(screen.getByRole("switch", { name: /^Troca de plano$/i })).toBeChecked();
  });

  it("#638 CA8: erro 400 do servidor em settings.reminders abre a aba Lembretes", async () => {
    const user = userEvent.setup();
    setup("COORDINATOR");
    await ready();
    server.use(
      http.put("/api/v1/units/:id", () =>
        HttpResponse.json({ code: "VALIDATION_ERROR", fields: [{ field: "settings.reminders.before.days", message: "dia recusado" }] }, { status: 400 }),
      ),
    );
    await user.type(screen.getByLabelText("Nome"), "!");
    await user.click(save());
    expect(await screen.findByText("dia recusado")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Lembretes/ })).toHaveAttribute("aria-selected", "true");
  });

  it("CA17: erro 400 do servidor abre a aba do campo, marca a aba e aparece junto do campo", async () => {
    const user = userEvent.setup();
    setup("COORDINATOR");
    await ready();
    await openTab(user, "Cobrança");
    await user.selectOptions(screen.getByLabelText("Tipo"), "RANDOM");
    await user.type(screen.getByLabelText("Chave"), "recusada");
    await user.click(save());
    expect(await screen.findByText("chave recusada pelo servidor")).toBeInTheDocument();
    expect(screen.getByLabelText("Chave")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByRole("tab", { name: /Cobrança/ })).toContainElement(screen.getByRole("img", { name: /^Há erro nesta aba$/i }));
    expect(screen.getByRole("alert", { name: "" })).toHaveTextContent("Não foi possível salvar");
  });

  it("CA17: o erro do servidor em outra aba leva à aba do campo", async () => {
    const user = userEvent.setup();
    setup("COORDINATOR");
    await ready();
    await openTab(user, "Cobrança");
    await user.selectOptions(screen.getByLabelText("Tipo"), "RANDOM");
    await user.type(screen.getByLabelText("Chave"), "recusada");
    await openTab(user, "Dados");
    await user.click(save());
    expect(await screen.findByText("chave recusada pelo servidor")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Cobrança/ })).toHaveAttribute("aria-selected", "true");
  });

  it.each([
    ["settings.dueDay", "Cobrança", true],
    ["settings.enrollmentFeeEnabled", "Cobrança", false],
    ["settings.enrollmentFeeCents", "Cobrança", true],
    ["settings.directoryEnabled", "Divulgação", false],
    ["settings.trialLinkEnabled", "Divulgação", false],
    ["settings.selfRegistrationLinkEnabled", "Divulgação", false],
    ["settings.portalRequests", "Divulgação", false],
    ["settings.portalRequests.newModality", "Divulgação", false],
  ])("#748 CA4: a recusa de %s, com outra aba aberta, abre %s e marca a aba", async (field, tab, hasMessage) => {
    const user = userEvent.setup();
    setup("COORDINATOR");
    await ready();
    server.use(http.put("/api/v1/units/:id", () => HttpResponse.json({ code: "VALIDATION_ERROR", fields: [{ field, message: "recusado pelo servidor" }] }, { status: 400 })));
    await openTab(user, "Lembretes");
    await user.click(screen.getByRole("switch", { name: /^3 dias depois$/i }));
    await user.click(save());
    await waitFor(() => expect(screen.getByRole("tab", { name: new RegExp(`^${tab}`) })).toHaveAttribute("aria-selected", "true"));
    expect(screen.getByRole("tab", { name: new RegExp(`^${tab}`) })).toContainElement(screen.getByRole("img", { name: "Há erro nesta aba" }));
    if (hasMessage) expect(screen.getByText("recusado pelo servidor")).toBeInTheDocument();
  });

  it("RN-AEX-02: a aba Divulgação mostra o limite gravado, de 1 a 3, e o 400 nele, com outra aba aberta, abre Divulgação com a mensagem no campo", async () => {
    const user = userEvent.setup();
    setup("COORDINATOR", { units: [{ ...detail(A, "Unidade A"), settings: { ...detail(A, "Unidade A").settings, trialLimit: 1 } }] });
    await ready();
    server.use(
      http.put("/api/v1/units/:id", () =>
        HttpResponse.json({ code: "VALIDATION_ERROR", fields: [{ field: "settings.trialLimit", message: "limite recusado pelo servidor" }] }, { status: 400 }),
      ),
    );
    await openTab(user, "Divulgação");
    const limit = screen.getByLabelText("Limite de Aulas Experimentais por Pessoa");
    expect(limit).toHaveValue("1");
    expect(within(limit).getAllByRole("option").map((o) => o.textContent)).toEqual(["1", "2", "3"]);
    expect(screen.getByText("Contado pelo telefone, somando as modalidades.")).toBeInTheDocument();
    await user.selectOptions(limit, "2");
    await openTab(user, "Dados");
    await user.click(save());
    expect(await screen.findByText("limite recusado pelo servidor")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Divulgação/ })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByLabelText("Limite de Aulas Experimentais por Pessoa")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByRole("tab", { name: /Divulgação/ })).toContainElement(screen.getByRole("img", { name: /^Há erro nesta aba$/i }));
  });

  it("CA17: CEP novo vai sem coordenadas (o servidor busca)", async () => {
    const user = userEvent.setup();
    const withCoords = { ...detail(A, "Unidade A"), postalCode: "01001000", latitude: -1.5, longitude: 2.5 };
    setup("COORDINATOR", { units: [withCoords] });
    await ready();
    expect(screen.getByLabelText("CEP")).toHaveValue("01001-000");
    await user.clear(screen.getByLabelText("CEP"));
    await user.type(screen.getByLabelText("CEP"), "20040020");
    await user.click(save());
    await screen.findByText("Salvo");
    expect(puts[0]!.body).toMatchObject({ postalCode: "20040020", latitude: null, longitude: null });
  });

  it("CA5: nome vazio, e-mail inválido, nenhum vencimento ou coordenadas incompletas mostram o erro no campo, bloqueiam o Salvar e marcam a aba", async () => {
    const user = userEvent.setup();
    setup("COORDINATOR");
    await ready();
    await user.type(screen.getByLabelText("E-mail"), "ruim");
    expect(screen.getByText("Confira o e-mail digitado.")).toBeInTheDocument();
    expect(save()).toBeDisabled();
    expect(screen.getByRole("tab", { name: /Dados/ })).toContainElement(screen.getByRole("img", { name: /^Há erro nesta aba$/i }));
    await user.clear(screen.getByLabelText("E-mail"));
    expect(save()).toBeDisabled(); // nada mudou de fato
    await user.clear(screen.getByLabelText("Nome"));
    expect(screen.getByText("Informe o nome da unidade.")).toBeInTheDocument();
    await user.type(screen.getByLabelText("Nome"), "N");
    await openTab(user, "Cobrança");
    fireEvent.change(screen.getByLabelText("Dia de Vencimento"), { target: { value: "4" } });
    expect(screen.getAllByText("Use um dia de 5 a 28.").length).toBeGreaterThan(0);
    expect(save()).toBeDisabled();
    // Só Cobrança fica marcada: o nome já foi corrigido.
    expect(screen.getByRole("tab", { name: /Cobrança/ })).toContainElement(screen.getByRole("img", { name: /^Há erro nesta aba$/i }));
    fireEvent.change(screen.getByLabelText("Dia de Vencimento"), { target: { value: "7" } });
    await openTab(user, "Dados");
    await user.click(screen.getByText("Ajustar Latitude e Longitude"));
    await user.type(screen.getByLabelText("Latitude"), "10");
    expect(screen.getByText(/Informe latitude e longitude juntas/)).toBeInTheDocument();
    expect(save()).toBeDisabled();
  });

  it("CA5: Enter com erro, em outra aba, abre a aba Dados e leva o foco ao primeiro campo inválido", async () => {
    const user = userEvent.setup();
    setup("COORDINATOR");
    await ready();
    await user.type(screen.getByLabelText("E-mail"), "ruim");
    await openTab(user, "Cobrança");
    fireEvent.change(screen.getByLabelText("Dia de Vencimento"), { target: { value: "" } }); // Dados vem antes de Cobrança
    await user.type(screen.getByLabelText("Chave"), "{Enter}");
    expect(screen.getByRole("tab", { name: /Dados/ })).toHaveAttribute("aria-selected", "true");
    await waitFor(() => expect(screen.getByLabelText("E-mail")).toHaveFocus());
    expect(puts).toHaveLength(0);
    // Trocar de aba depois não puxa o foco de volta.
    await openTab(user, "Lembretes");
    expect(screen.getByRole("tab", { name: /Lembretes/ })).toHaveAttribute("aria-selected", "true");
  });

  it("#748 CA5: sem dia de vencimento, o Enter em outra aba abre Cobrança com a mensagem, sem gravar", async () => {
    const user = userEvent.setup();
    setup("COORDINATOR");
    await ready();
    await openTab(user, "Cobrança");
    fireEvent.change(screen.getByLabelText("Dia de Vencimento"), { target: { value: "" } });
    await openTab(user, "Dados");
    expect(screen.getByRole("tab", { name: /Dados/ })).not.toContainElement(screen.getByRole("img", { name: /^Há erro nesta aba$/i }));
    await user.type(screen.getByLabelText("Nome"), "{Enter}");
    expect(screen.getByRole("tab", { name: /Cobrança/ })).toHaveAttribute("aria-selected", "true");
    expect(screen.getAllByText("Use um dia de 5 a 28.").length).toBeGreaterThan(0);
    expect(save()).toBeDisabled();
    expect(puts).toHaveLength(0);
  });

  it("CA6: com a taxa de matrícula desligada o valor fica desabilitado; ligada e vazia, grava 0", async () => {
    const user = userEvent.setup();
    setup("COORDINATOR");
    await ready();
    await openTab(user, "Cobrança");
    expect(screen.getByLabelText("Valor da Taxa")).toBeDisabled();
    await user.click(screen.getByRole("switch", { name: /^Cobrar Taxa de Matrícula$/i }));
    expect(screen.getByLabelText("Valor da Taxa")).toBeEnabled();
    await user.click(save());
    await screen.findByText("Salvo");
    expect(puts[0]!.body.settings).toMatchObject({ enrollmentFeeEnabled: true, enrollmentFeeCents: 0 });
  });

  it("CA7: o cartão de modalidades mostra as modalidades da unidade com a graduação e o diretório não aparece (RNF-57)", async () => {
    const user = userEvent.setup();
    setup("COORDINATOR");
    await ready();
    expect(await screen.findByRole("heading", { name: /^Modalidades oferecidas na /i })).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: /^Judô$/i })).toBeChecked();
    expect(screen.getByRole("heading", { name: /^Modalidades oferecidas na /i }).compareDocumentPosition(screen.getByRole("heading", { name: /^Dados da Unidade$/i })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByText("Fuso Horário")).toBeInTheDocument();
    expect(screen.getByLabelText("Fuso Horário")).toBeDisabled();
    expect(screen.getByLabelText("Fuso Horário")).toHaveDisplayValue("Brasília (UTC−3)");
    // #748 CA2: vencimento, taxa de matrícula e diretório saíram de Dados.
    expect(screen.queryByLabelText("Dia de Vencimento")).not.toBeInTheDocument();
    expect(screen.queryByRole("switch", { name: /^Cobrar Taxa de Matrícula$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("switch", { name: /diretório/ })).not.toBeInTheDocument();
    await openTab(user, "Divulgação");
    expect(screen.queryByRole("switch", { name: /diretório/ })).not.toBeInTheDocument();
    expect(save()).toBeDisabled();
  });

  it("CA8: o valor salvo do diretório segue o mesmo no PUT", async () => {
    const user = userEvent.setup();
    const on = detail(A, "Unidade A");
    on.settings.directoryEnabled = true;
    setup("COORDINATOR", { units: [on] });
    await ready();
    await user.type(screen.getByLabelText("Nome"), "!");
    await user.click(save());
    await screen.findByText("Salvo");
    expect(puts[0]!.body.settings).toMatchObject({ directoryEnabled: true });
  });

  // Um cenário por teste: somados num só, sessão + permissões + dados de cada etapa estouravam os 20 s sob carga.
  it("CA18: carregando mostra o aviso de carregando", async () => {
    setup("COORDINATOR", { read: () => new Promise<Response>(() => {}) });
    // #519: o aviso de carregando da sessão e o da tela têm o mesmo texto; findBy sozinho devolvia um nó que já tinha sido trocado.
    await waitFor(() => expect(screen.getByText("Carregando…")).toBeInTheDocument());
  });

  it("CA18: erro de leitura mostra Tentar de novo e recarrega", async () => {
    const user = userEvent.setup();
    let fail = true;
    setup("COORDINATOR", {
      read: () => (fail ? HttpResponse.json({ code: "INTERNAL_ERROR" }, { status: 500 }) : HttpResponse.json(stored[A])),
    });
    const retry = await screen.findByRole("button", { name: /^Tentar de Novo$/i });
    fail = false;
    await user.click(retry);
    await ready();
  });

  it("CA18: unidade não encontrada mostra Você não tem acesso", async () => {
    setup("COORDINATOR", { read: () => HttpResponse.json({ code: "NOT_FOUND" }, { status: 404 }) });
    expect(await screen.findByRole("heading", { name: /^Você Não Tem Acesso$/i })).toBeInTheDocument();
  });

  it("CA18: Administrador sem alcance (403) mostra Você não tem acesso", async () => {
    setup("ADMINISTRATOR", { reachable: () => HttpResponse.json({ code: "FORBIDDEN" }, { status: 403 }) });
    expect(await screen.findByRole("heading", { name: /^Você Não Tem Acesso$/i })).toBeInTheDocument();
  });

  it("CA18: Professor vê que a área não está disponível para o perfil", async () => {
    setup("TEACHER");
    await expectTeacherAtHome();
  });

  const AB = [detail(A, "Unidade A"), detail(B, "Unidade B")];
  const choose = async (user: ReturnType<typeof userEvent.setup>, name: string | RegExp) => {
    await user.click((await screen.findAllByRole("button", { name: /^Unidade ativa/i }))[0]);
    await user.click(screen.getByRole("button", { name }));
  };

  it("#746 CA3: a unidade é a do endereço, mesmo não sendo a primeira; vira a do topo e o PUT é dela, com If-Match", async () => {
    const user = userEvent.setup();
    setup("COORDINATOR", { units: AB, path: `/configuracoes/unidades/${B}` });
    await ready("Unidade B");
    expect(screen.getByLabelText("Nome")).toHaveValue("Unidade B");
    expect((await screen.findAllByRole("button", { name: /^Unidade ativa: Unidade B$/i })).length).toBeGreaterThan(0);
    expect(address).toBe(`/configuracoes/unidades/${B}`);
    let version: string | null = null;
    server.events.on("request:start", ({ request }) => {
      if (request.method === "PUT") version = request.headers.get("If-Match");
    });
    await user.type(screen.getByLabelText("Nome"), "!");
    await user.click(save());
    await screen.findByText("Salvo");
    server.events.removeAllListeners();
    expect(puts.map((p) => p.id)).toEqual([B]);
    expect(version).toBe("0");
  });

  it("#746 CA4: outra unidade no topo muda endereço e tela, na mesma aba; \"Todas as unidades\" volta à lista", async () => {
    const user = userEvent.setup();
    setup("COORDINATOR", { units: AB, path: `/configuracoes/unidades/${A}?aba=payments` });
    server.use(http.get("/api/v1/units", () => HttpResponse.json([])));
    await screen.findByRole("heading", { name: /^Unidade A$/i, level: 1 });
    await choose(user, "Unidade B");
    await screen.findByRole("heading", { name: /^Unidade B$/i, level: 1 });
    expect(address).toBe(`/configuracoes/unidades/${B}?aba=payments`);
    expect(await screen.findByRole("tab", { name: /Cobrança/ })).toHaveAttribute("aria-selected", "true");
    await choose(user, /^Todas as unidades/i);
    await screen.findByRole("heading", { name: /^Unidades$/i, level: 1 });
    expect(address).toBe("/configuracoes/unidades");
  });

  it("#746 CA4: Administrador com duas unidades troca no topo e o formulário recarrega com a outra", async () => {
    const user = userEvent.setup();
    setup("ADMINISTRATOR", { units: AB });
    await ready();
    expect(screen.queryByRole("option", { name: /^Todas as unidades$/i })).not.toBeInTheDocument();
    await choose(user, "Unidade B");
    await waitFor(() => expect(screen.getByLabelText("Nome")).toHaveValue("Unidade B"));
    expect(address).toBe(`/configuracoes/unidades/${B}`);
  });

  it.each([
    ["COORDINATOR", `/configuracoes/unidade?aba=payments&unidade=${B}`, `/configuracoes/unidades/${B}?aba=payments`],
    ["ADMINISTRATOR", "/configuracoes/unidade?aba=payments", `/configuracoes/unidades/${A}?aba=payments`],
    ["COORDINATOR", "/configuracoes/unidade?aba=payments", "/configuracoes/unidades"],
    ["ADMINISTRATOR", "/configuracoes/unidade?aba=links", `/configuracoes/unidades/${A}?aba=links`],
  ])("#746 CA7: %s em %s vai para %s", async (role, path, target) => {
    // O Coordenador com duas unidades começa em "Todas as Unidades"; o Administrador, na primeira dele.
    localStorage.clear();
    setup(role, { units: AB, path });
    server.use(http.get("/api/v1/units", () => HttpResponse.json([])));
    await waitFor(() => expect(address).toBe(target));
  });

  // #519: um `it` por aba e tema (antes era um só com 6 rodadas do axe e estourava os 20 s com a máquina carregada).
  const axeCases = ([["claro", false], ["escuro", true]] as const).flatMap(([n, dark]) =>
    ["Dados", "Cobrança", "Lembretes", "Divulgação", "Permissões do Professor", "Dados com erros"].map((tab) => [n, dark, tab] as const),
  );
  it.each(axeCases)("CA18: a 360 px não tem violações no axe no tema %s, na aba %s", async (_n, dark, tab) => {
    const user = userEvent.setup();
    setDevicePrefersDark(dark);
    window.innerWidth = 360;
    const { container } = setup("COORDINATOR");
    await ready();
    await screen.findByRole("checkbox", { name: /^Judô$/i });
    if (tab === "Dados com erros") {
      await user.clear(screen.getByLabelText("Nome"));
      await user.type(screen.getByLabelText("E-mail"), "ruim");
    } else if (tab !== "Dados") await openTab(user, tab);
    expect(await axeViolations(container)).toEqual([]);
  });
});

const BIA = { at: "2026-05-20T15:30:00Z", by: "Bia" };
const DIALOG = "Estes dados foram alterados por outra pessoa";

// A outra pessoa já salvou: o servidor está na versão 3 com outro nome; o primeiro PUT responde 409.
function conflicting(putStatuses: number[] = [409]) {
  const sent: { version: string | null; body: Sent }[] = [];
  const reads = { count: 0 };
  setup("COORDINATOR", {
    units: [{ ...detail(A, "Unidade A"), name: "Nome da outra pessoa", version: 3, lastChange: BIA }],
    read: () => {
      reads.count += 1;
      return HttpResponse.json(stored[A]);
    },
  });
  server.use(
    http.put("/api/v1/units/:id", async ({ request }) => {
      const body = (await request.json()) as Sent;
      sent.push({ version: request.headers.get("If-Match"), body });
      const status = putStatuses[Math.min(sent.length - 1, putStatuses.length - 1)];
      if (status === 409) return HttpResponse.json({ code: "EDIT_CONFLICT", message: "x", changed: false, fields: [], traceId: "t" }, { status });
      stored[A] = { ...stored[A]!, ...body, version: stored[A]!.version + 1 } as unknown as UnitDetail;
      return HttpResponse.json(stored[A]);
    }),
  );
  return { sent, reads };
}

describe("UnitSettingsPage: razão social (RN-MAT-21)", () => {
  it("issue 768, CA5: grava a razão social, reabre com o valor, apagar manda nulo e o 400 aparece no campo", async () => {
    const user = userEvent.setup();
    setup("COORDINATOR", { units: [{ ...detail(A, "Unidade A"), legalName: "Dojo Antigo Ltda." }] });
    await ready();
    const field = () => screen.getByLabelText("Razão Social (Opcional)");
    expect(field()).toHaveValue("Dojo Antigo Ltda.");
    expect(field()).toHaveAttribute("maxlength", "160");
    await user.clear(field());
    await user.type(field(), "  Dojo Novo Ltda. ");
    await user.click(save());
    expect(await screen.findByText("Salvo")).toBeInTheDocument();
    expect(puts[0]!.body.legalName).toBe("Dojo Novo Ltda.");
    await user.clear(field());
    await user.click(save());
    await waitFor(() => expect(puts).toHaveLength(2));
    expect(puts[1]!.body.legalName).toBeNull();
    server.use(
      http.put("/api/v1/units/:id", () => HttpResponse.json({ code: "VALIDATION_ERROR", fields: [{ field: "legalName", message: "no máximo 160 caracteres" }] }, { status: 400 })),
    );
    await user.type(field(), "x");
    await user.click(save());
    expect(await screen.findByText("no máximo 160 caracteres")).toBeInTheDocument();
    expect(field()).toHaveAttribute("aria-invalid", "true");
  });
});

describe("UnitSettingsPage: nome curto (RN-ORG-15, D3 da #484)", () => {
  it("a aba Dados ajusta o nome curto uma vez: PATCH, valor novo na tela e o botão some; 409 mostra a mensagem", async () => {
    const user = userEvent.setup();
    const patches: unknown[] = [];
    setup("COORDINATOR");
    server.use(
      http.patch("/api/v1/units/:id/short-name", async ({ request }) => {
        const body = (await request.json()) as { shortName: string };
        patches.push(body);
        return body.shortName === "em-uso" ? HttpResponse.json({ code: "CONFLICT", fields: [] }, { status: 409 }) : HttpResponse.json({});
      }),
    );
    await user.click(await screen.findByRole("button", { name: /^Ajustar Nome Curto$/i }));
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText("Novo Nome Curto"), "em-uso");
    await user.click(within(dialog).getByRole("button", { name: /^Ajustar$/i }));
    expect(await within(dialog).findByText("Este nome curto não está disponível. Escolha outro.")).toBeInTheDocument();
    await user.clear(within(dialog).getByLabelText("Novo Nome Curto"));
    await user.type(within(dialog).getByLabelText("Novo Nome Curto"), "centro-novo");
    await user.click(within(dialog).getByRole("button", { name: /^Ajustar$/i }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(patches).toEqual([{ shortName: "em-uso" }, { shortName: "centro-novo" }]);
    expect(screen.getByLabelText("Nome Curto")).toHaveValue("centro-novo");
    expect(screen.queryByRole("button", { name: /^Ajustar Nome Curto$/i })).toBeNull();
  });
});

describe("UnitSettingsPage: última alteração e edição simultânea (RF-ORG-08, RNF-15)", () => {
  it("CA9: sem registro mostra 'Ainda sem alterações'", async () => {
    setup("COORDINATOR");
    await ready();
    expect(screen.getByText("Ainda sem alterações")).toBeInTheDocument();
  });

  it("CA4: o 409 abre a janela com quem alterou e os campos diferentes das cinco abas, com os dois valores; a gravação levou o If-Match lido", async () => {
    const user = userEvent.setup();
    const { sent } = conflicting();
    await ready("Unidade Nome da outra pessoa");
    await user.clear(screen.getByLabelText("Nome"));
    await user.type(screen.getByLabelText("Nome"), "Meu nome");
    await user.type(screen.getByLabelText("Razão Social (Opcional)"), "Minha Ltda.");
    await openTab(user, "Permissões do Professor");
    await user.click(await screen.findByRole("switch", { name: /^Editar e Cancelar Aulas$/i }));
    await user.click(save());
    const dialog = await screen.findByRole("dialog", { name: DIALOG });
    expect(sent[0]?.version).toBe("3");
    const legal = (await within(dialog).findByText("Razão Social (Opcional)")).closest("li")!;
    expect(legal).toHaveTextContent("Seu Valor: Minha Ltda.");
    expect(await within(dialog).findByText("Última alteração em 20/05/2026 12h30 por Bia")).toBeInTheDocument();
    const nome = within(dialog).getByText("Nome").closest("li")!;
    expect(nome).toHaveTextContent("Seu Valor: Meu nome");
    expect(nome).toHaveTextContent("Valor Atual: Nome da outra pessoa");
    const agenda = within(dialog).getByText("Editar e Cancelar Aulas").closest("li")!;
    expect(agenda).toHaveTextContent("Seu Valor: Não");
    expect(agenda).toHaveTextContent("Valor Atual: Sim");
    expect(within(dialog).getAllByRole("listitem")).toHaveLength(3);
    expect(within(dialog).getByRole("button", { name: /^Recarregar$/i })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: /^Sobrescrever$/i })).toBeInTheDocument();
  });

  it("CA4: Recarregar preenche o formulário com o atual, fecha e deixa o Salvar desabilitado", async () => {
    const user = userEvent.setup();
    conflicting();
    await ready("Unidade Nome da outra pessoa");
    await user.clear(screen.getByLabelText("Nome"));
    await user.type(screen.getByLabelText("Nome"), "Meu nome");
    await user.click(save());
    const dialog = await screen.findByRole("dialog", { name: DIALOG });
    await user.click(await within(dialog).findByRole("button", { name: /^Recarregar$/i }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getByLabelText("Nome")).toHaveValue("Nome da outra pessoa");
    expect(save()).toBeDisabled();
  });

  it("CA4: Sobrescrever regrava com a versão atual e mostra Salvo", async () => {
    const user = userEvent.setup();
    const { sent } = conflicting([409, 200]);
    await ready("Unidade Nome da outra pessoa");
    await user.clear(screen.getByLabelText("Nome"));
    await user.type(screen.getByLabelText("Nome"), "Meu nome");
    await user.click(save());
    const dialog = await screen.findByRole("dialog", { name: DIALOG });
    await user.click(await within(dialog).findByRole("button", { name: /^Sobrescrever$/i }));
    expect(await screen.findByText("Salvo")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(sent.map((s) => s.version)).toEqual(["3", "3"]);
    expect(sent[1]?.body.name).toBe("Meu nome");
    expect(screen.getByLabelText("Nome")).toHaveValue("Meu nome");
  });

  it("CA4: novo 409 durante o Sobrescrever reabre o aviso", async () => {
    const user = userEvent.setup();
    const { sent, reads } = conflicting([409, 409]);
    await ready("Unidade Nome da outra pessoa");
    await user.type(screen.getByLabelText("Nome"), "!");
    await user.click(save());
    const dialog = await screen.findByRole("dialog", { name: DIALOG });
    await user.click(await within(dialog).findByRole("button", { name: /^Sobrescrever$/i }));
    await waitFor(() => expect(sent).toHaveLength(2));
    await waitFor(() => expect(reads.count).toBe(3));
    expect(await within(screen.getByRole("dialog")).findByRole("button", { name: /^Sobrescrever$/i })).toBeEnabled();
    expect(screen.queryByText("Salvo")).not.toBeInTheDocument();
  });

  it("CA4: erro de rede na consulta do estado atual mostra o erro com 'Tentar de novo'", async () => {
    const user = userEvent.setup();
    conflicting();
    await ready("Unidade Nome da outra pessoa");
    await user.type(screen.getByLabelText("Nome"), "!");
    server.use(http.get("/api/v1/units/:id", () => HttpResponse.error(), { once: true }));
    await user.click(save());
    const dialog = await screen.findByRole("dialog", { name: DIALOG });
    expect(await within(dialog).findByText("Não foi possível consultar o estado atual. Nada foi salvo.")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: /^Tentar de Novo$/i }));
    expect(await within(dialog).findByRole("button", { name: /^Sobrescrever$/i })).toBeInTheDocument();
  });

  it("CA4: o conflito lista Lembretes automáticos e Horário de envio", async () => {
    const user = userEvent.setup();
    conflicting();
    await ready("Unidade Nome da outra pessoa");
    stored[A] = { ...stored[A]!, settings: { ...stored[A]!.settings, remindersEnabled: false, remindersHour: 14, trialLimit: 3 } };
    await user.type(screen.getByLabelText("Nome"), "!");
    await user.click(save());
    const dialog = await screen.findByRole("dialog", { name: DIALOG });
    const on = (await within(dialog).findByText("Lembretes Automáticos")).closest("li")!;
    expect(on).toHaveTextContent("Seu Valor: Sim");
    expect(on).toHaveTextContent("Valor Atual: Não");
    expect(within(dialog).getByText("Horário de Envio").closest("li")).toHaveTextContent("Valor Atual: 14");
    const limit = within(dialog).getByText("Limite de Aulas Experimentais por Pessoa").closest("li");
    expect(limit).toHaveTextContent("Seu Valor: 2");
    expect(limit).toHaveTextContent("Valor Atual: 3");
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("CA4: a janela de conflito a 360 px não tem violações no axe no tema %s", async (_n, dark) => {
    const user = userEvent.setup();
    setDevicePrefersDark(dark);
    window.innerWidth = 360;
    conflicting();
    await ready("Unidade Nome da outra pessoa");
    await user.type(screen.getByLabelText("Nome"), "!");
    await user.click(save());
    const dialog = await screen.findByRole("dialog", { name: DIALOG });
    await within(dialog).findByRole("button", { name: /^Sobrescrever$/i });
    expect(await axeViolations(document.body)).toEqual([]);
  });
});

describe("UnitSettingsPage: fotos, horário, apresentação e Instagram (issue 627)", () => {
  const photo = (n: number) => ({ id: `unit-a-${n}`, url: "data:image/png;base64,AAAA" });
  let photoCalls: string[];
  function photoRoutes() {
    photoCalls = [];
    server.use(
      http.put("/api/v1/units/:id/photos/cover", ({ params }) => {
        photoCalls.push("PUT cover");
        stored[String(params.id)] = { ...stored[String(params.id)]!, coverPhoto: photo(0) };
        return HttpResponse.json(stored[String(params.id)]);
      }),
      http.post("/api/v1/units/:id/photos", ({ params }) => {
        photoCalls.push("POST");
        const current = stored[String(params.id)]!;
        stored[current.id] = { ...current, photos: [...current.photos, photo(current.photos.length + 1 + photoCalls.length)] };
        return HttpResponse.json(stored[current.id], { status: 201 });
      }),
      http.delete("/api/v1/units/:id/photos/:photoId", ({ params }) => {
        photoCalls.push(`DELETE ${String(params.photoId)}`);
        const current = stored[String(params.id)]!;
        stored[current.id] = { ...current, photos: current.photos.filter((p) => p.id !== params.photoId) };
        return HttpResponse.json(stored[current.id]);
      }),
    );
  }
  // jsdom não decodifica imagem nem desenha em canvas: Image, URL e canvas são simulados como no teste do corte.
  class FakeImage {
    width = 1600;
    height = 1200;
    onload: (() => void) | null = null;
    set src(_: string) {
      queueMicrotask(() => this.onload?.());
    }
  }
  beforeEach(() => {
    vi.stubGlobal("Image", FakeImage);
    URL.createObjectURL = vi.fn(() => "blob:foto");
    URL.revokeObjectURL = vi.fn();
    HTMLCanvasElement.prototype.getContext = vi.fn(() => ({ drawImage: vi.fn() })) as never;
    HTMLCanvasElement.prototype.toBlob = vi.fn(function (this: HTMLCanvasElement, cb: BlobCallback, type?: string) {
      cb(new Blob([`${this.width}x${this.height}`], { type }));
    }) as never;
  });
  afterEach(() => vi.unstubAllGlobals());

  it("CA15: escolhe a capa, corta em 4:3, confirma e vê a miniatura; tipo errado e acima de 5 MB avisam sem abrir o corte", async () => {
    const user = userEvent.setup({ applyAccept: false });
    setup("ADMINISTRATOR");
    photoRoutes();
    await ready();
    expect(screen.getByText("Sem foto de capa")).toBeInTheDocument();
    const [coverFile] = screen.getAllByLabelText("Arquivo da Foto");
    await user.upload(coverFile!, new File(["%PDF"], "doc.pdf", { type: "application/pdf" }));
    expect(await screen.findByText("Use uma imagem JPG, PNG ou WebP.")).toBeInTheDocument();
    await user.upload(coverFile!, new File([new Uint8Array(5 * 1024 * 1024 + 1)], "grande.jpg", { type: "image/jpeg" }));
    expect(await screen.findByText("A imagem precisa ter até 5 MB.")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).toBeNull();
    await user.upload(coverFile!, new File(["x"], "capa.jpg", { type: "image/jpeg" }));
    const dialog = await screen.findByRole("dialog", { name: /^Cortar a Foto$/i });
    expect((within(dialog).getByRole("img", { name: /^Prévia do corte da foto$/i }) as HTMLCanvasElement).height).toBe(192);
    const confirm = within(dialog).getByRole("button", { name: /^Usar Este Corte$/i });
    await waitFor(() => expect(confirm).toBeEnabled());
    await user.click(confirm);
    expect(await screen.findByRole("img", { name: /^Foto de capa da unidade$/i })).toBeInTheDocument();
    expect(photoCalls).toEqual(["PUT cover"]);
    expect(screen.getByRole("button", { name: /^Trocar capa$/i })).toBeInTheDocument();
  });

  it("CA15: adiciona fotos da estrutura até 6, quando o botão some; remove uma com confirmação e o botão volta", async () => {
    const user = userEvent.setup();
    setup("COORDINATOR", { units: [{ ...detail(A, "Unidade A"), photos: [1, 2, 3, 4, 5].map(photo) }] });
    photoRoutes();
    await ready();
    expect(screen.getByText("5 de 6 fotos")).toBeInTheDocument();
    const [, structureFile] = screen.getAllByLabelText("Arquivo da Foto");
    await user.upload(structureFile!, new File(["x"], "sala.png", { type: "image/png" }));
    const dialog = await screen.findByRole("dialog", { name: /^Cortar a Foto$/i });
    const confirm = within(dialog).getByRole("button", { name: /^Usar Este Corte$/i });
    await waitFor(() => expect(confirm).toBeEnabled());
    await user.click(confirm);
    expect(await screen.findByText("6 de 6 fotos")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Adicionar Foto$/i })).toBeNull();
    await user.click(screen.getByRole("button", { name: /^Remover foto 2$/i }));
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: /^Sim, remover a foto$/i }));
    expect(await screen.findByText("5 de 6 fotos")).toBeInTheDocument();
    expect(photoCalls).toEqual(["POST", "DELETE unit-a-2"]);
    expect(screen.getByRole("button", { name: /^Adicionar Foto$/i })).toBeInTheDocument();
  });

  it("CA16: dia sem período mostra Fechado; segundo período sobreposto mostra o erro, marca a aba e recusa o Salvar; corrigido, o PUT leva horário, apresentação e Instagram", async () => {
    const user = userEvent.setup();
    setup("COORDINATOR");
    await ready();
    expect(screen.getAllByText("Fechado")).toHaveLength(7);
    await user.click(screen.getByRole("button", { name: /^Adicionar período em Segunda$/i }));
    await user.click(screen.getByRole("button", { name: /^Adicionar período em Segunda$/i }));
    expect(screen.getAllByText("Fechado")).toHaveLength(6);
    const start2 = screen.getByLabelText("Início do período 2 de Segunda");
    await user.clear(start2);
    await user.type(start2, "11:00");
    expect(screen.getByText("Este período se sobrepõe a outro do mesmo dia.")).toBeInTheDocument();
    expect(start2).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByRole("tab", { name: /^Dados/ })).toContainElement(screen.getByRole("img", { name: /^Há erro nesta aba$/i }));
    expect(save()).toBeDisabled();
    await user.clear(start2);
    await user.type(start2, "12:00");
    expect(screen.queryByText("Este período se sobrepõe a outro do mesmo dia.")).toBeNull();
    const about = screen.getByLabelText("Apresentação");
    await user.click(about);
    await user.paste("x".repeat(310));
    expect(about).toHaveValue("x".repeat(300));
    expect(screen.getByText("300/300")).toBeInTheDocument();
    const instagram = screen.getByLabelText("Instagram da Unidade");
    expect(instagram).toHaveAccessibleDescription("Vazio, vale o da organização.");
    await user.type(instagram, "instagram.com/x");
    expect(save()).toBeDisabled();
    await user.clear(instagram);
    await user.type(instagram, "https://instagram.com/tijuca");
    await user.click(save());
    await waitFor(() => expect(puts).toHaveLength(1));
    expect(puts[0]!.body).toMatchObject({
      about: "x".repeat(300),
      instagram: "https://instagram.com/tijuca",
      openingHours: [
        { weekday: 1, start: "08:00", end: "12:00" },
        { weekday: 1, start: "12:00", end: "16:00" },
      ],
    });
  });

  it("CA16: o 400 do servidor em openingHours[0] e em about aparece no campo da aba Dados; sem violações no axe", async () => {
    const user = userEvent.setup();
    setup("COORDINATOR", { units: [{ ...detail(A, "Unidade A"), openingHours: [{ weekday: 7, start: "09:00", end: "12:00" }] }] });
    server.use(
      http.put("/api/v1/units/:id", () =>
        HttpResponse.json(
          { code: "VALIDATION_ERROR", fields: [{ field: "openingHours[0]", message: "período recusado" }, { field: "about", message: "texto recusado" }] },
          { status: 400 },
        ),
      ),
    );
    await ready();
    await openTab(user, "Cobrança");
    await openTab(user, "Dados");
    await user.type(screen.getByLabelText("Apresentação"), "Dojo");
    await openTab(user, "Lembretes");
    await user.click(save());
    expect(await screen.findByText("período recusado")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /^Dados/ })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("texto recusado")).toBeInTheDocument();
    expect(await axeViolations(document.body)).toEqual([]);
  });

  describe("issue 635: cartão Vale para todas as unidades", () => {
    const rulesCard = () => screen.findByRole("region", { name: /^Vale para Todas as Unidades$/i });
    const change = () => screen.queryByRole("link", { name: /^Alterar em Organização$/i });

    it("CA1, CA5: o Coordenador vê em Cobrança o prazo da organização e o link para Organização; em Dados e Lembretes, o link da aba certa", async () => {
      const user = userEvent.setup();
      setup("COORDINATOR");
      await ready();
      expect(within(await rulesCard()).getByText("As modalidades e a graduação são da organização.")).toBeInTheDocument();
      expect(change()).toHaveAttribute("href", "/configuracoes/organizacao?aba=modalidades");
      await openTab(user, "Cobrança");
      const card = await rulesCard();
      expect(within(card).getByText("Prazo para Bloquear por Atraso")).toBeInTheDocument();
      expect(await within(card).findByText("30 dias")).toBeInTheDocument();
      expect(change()).toHaveAttribute("href", "/configuracoes/organizacao?aba=regras");
      await openTab(user, "Lembretes");
      expect(screen.queryByRole("region", { name: "Vale para todas as unidades" })).not.toBeInTheDocument();
      await openTab(user, "Divulgação");
      expect(within(await rulesCard()).getByText("Depende do Plano")).toBeInTheDocument();
      expect(change()).toHaveAttribute("href", "/configuracoes/organizacao?aba=regras");
    });

    it("CA6: o Administrador vê os mesmos valores, sem Alterar em Organização, e a tabela de permissões em Permissões do Professor", async () => {
      const user = userEvent.setup();
      setup("ADMINISTRATOR", { path: `/configuracoes/unidades/${A}?aba=payments` });
      expect(await within(await rulesCard()).findByText("30 dias")).toBeInTheDocument();
      expect(change()).not.toBeInTheDocument();
      await openTab(user, "Permissões do Professor");
      expect(screen.getByRole("link", { name: "Ver Tabela de Permissões" })).toHaveAttribute("href", `/configuracoes/unidades/${A}/permissoes`);
      expect(change()).not.toBeInTheDocument();
    });

    it("CA4: a regra mudada na organização aparece ao abrir a unidade, sem gravar nada na unidade", async () => {
      const writes: string[] = [];
      const listen = ({ request }: { request: Request }) => {
        if (request.method !== "GET") writes.push(`${request.method} ${new URL(request.url).pathname}`);
      };
      server.events.on("request:start", listen);
      setup("COORDINATOR", {
        path: `/configuracoes/unidades/${A}?aba=payments`,
        organization: () => HttpResponse.json({ rules: { deactivationDays: 45, formerStudentRetentionMonths: 12, trialRetentionMonths: 6, crossUnitTraining: "plan" } }),
      });
      expect(await within(await rulesCard()).findByText("45 dias")).toBeInTheDocument();
      server.events.removeListener("request:start", listen);
      expect(writes.filter((w) => w.includes("/units"))).toEqual([]);
    });

    it("CA7: GET /organization com 500 mostra o erro no cartão, o formulário salva e Tentar de novo traz os valores", async () => {
      const user = userEvent.setup();
      let fail = true;
      setup("COORDINATOR", {
        path: `/configuracoes/unidades/${A}?aba=payments`,
        organization: () =>
          fail
            ? HttpResponse.json({ code: "INTERNAL_ERROR" }, { status: 500 })
            : HttpResponse.json({ rules: { deactivationDays: 30, formerStudentRetentionMonths: 12, trialRetentionMonths: 6, crossUnitTraining: "plan" } }),
      });
      const card = await rulesCard();
      expect(await within(card).findByText("Não foi possível carregar as regras da organização.")).toBeInTheDocument();
      await openTab(user, "Dados");
      await user.clear(screen.getByLabelText("Nome"));
      await user.type(screen.getByLabelText("Nome"), "Unidade Nova");
      await user.click(save());
      await waitFor(() => expect(puts).toHaveLength(1));
      expect(puts[0]!.body.name).toBe("Unidade Nova");
      await openTab(user, "Cobrança");
      fail = false;
      await user.click(within(await rulesCard()).getByRole("button", { name: /^Tentar de Novo$/i }));
      expect(await within(await rulesCard()).findByText("30 dias")).toBeInTheDocument();
    });

    it("CA8: GET /organization com 403 esconde o cartão e a aba continua funcionando", async () => {
      let answered = false;
      setup("COORDINATOR", {
        path: `/configuracoes/unidades/${A}?aba=payments`,
        organization: () => {
          answered = true;
          return HttpResponse.json({ code: "FORBIDDEN" }, { status: 403 });
        },
      });
      await screen.findByRole("heading", { name: /^Unidade A$/i, level: 1 });
      await waitFor(() => expect(answered).toBe(true));
      await waitFor(() => expect(screen.queryByRole("region", { name: /^Vale para Todas as Unidades$/i })).not.toBeInTheDocument());
      expect(screen.getByRole("button", { name: /^Salvar$/i })).toBeInTheDocument();
    });
  });
});
