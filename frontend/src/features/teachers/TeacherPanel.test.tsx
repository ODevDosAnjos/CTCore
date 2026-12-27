import { pickReason } from "@/test/reason";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter, useLocation } from "react-router";
import { App } from "@/App";
import { SessionProvider, type SessionView } from "@/features/auth/SessionProvider";
import { mockPermissions } from "@/mocks/permissions";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { ThemeProvider } from "@/theme/ThemeProvider";
import type { TeacherDetail } from "./useTeachers";

const session = (role: string): SessionView => ({
  account: { id: "a", email: "x@x.com", name: "X" },
  links: [{ id: "l1", organizationId: "o", organizationName: "Alfa", role, unitIds: [] }],
  activeLinkId: "l1",
  twoFactor: { enabled: false, required: false },
});
// Issue 893: "Editar" é a única ação visível; as outras ficam no "⋯" (menu "Ações de <nome>"), a destrutiva por último.
const menuButton = () => screen.findByRole("button", { name: /^Ações de / });
const menuItems = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(await menuButton());
  const names = (await screen.findAllByRole("menuitem")).map((m) => m.textContent ?? "");
  await user.keyboard("{Escape}");
  return names;
};
// Issue 954: dar acesso, reenviar convite e remover acesso ficam no cartão "Acessos"; no "⋯" só a destrutiva (Inativar).
const accessCard = async () => (await screen.findByRole("heading", { level: 2, name: "Acessos" })).closest("section") as HTMLElement;
const accessActions = async () => within(await accessCard()).queryAllByRole("button").map((b) => b.textContent ?? "");
const pick = async (user: ReturnType<typeof userEvent.setup>, name: string) => {
  if (name === "Inativar") {
    await user.click(await menuButton());
    await user.click(await screen.findByRole("menuitem", { name }));
  } else await user.click(within(await accessCard()).getByRole("button", { name }));
};
const detail = (over: Partial<TeacherDetail> = {}): TeacherDetail => ({
  id: "t1",
  name: "Ana Souza",
  photoUrl: null,
  bio: "Faixa preta.",
  email: "ana@alfa.test",
  phone: "(11) 91234-5678",
  directoryConsent: true,
  remuneration: null,
  consentDeclaredByManagement: true,
  canChangeIdentity: true,
  status: "ACTIVE",
  modalities: [{ id: "m1", name: "Jiu-Jitsu", levelId: "l1", level: "Roxa", degree: 2, levelColor: "#7E22CE", levelSecondaryColor: null }],
  units: [{ id: "u1", name: "Centro" }, { id: "u2", name: "Norte" }],
  classes: [],
  upcomingClasses: [],
  substitutions: [],
  lastAccessAt: null,
  access: "NONE",
  cpf: null,
  postalCode: null,
  street: null,
  number: null,
  complement: null,
  district: null,
  city: null,
  state: null,
  management: { canChange: true, units: [{ unitId: "u1", name: "Centro", enabled: false, invitePending: false }, { unitId: "u2", name: "Norte", enabled: false, invitePending: false }] },
  ...over,
});

let granted: unknown;
let resent: number;

// Endereço atual, para conferir para onde a tela navegou.
function Where() {
  const { pathname, search } = useLocation();
  return <aside aria-label="endereço" data-testid="where">{pathname + search}</aside>;
}

function setup(get: () => Response | Promise<Response> = () => HttpResponse.json(detail()), role = "COORDINATOR", path = "/professores/t1") {
  granted = undefined;
  resent = 0;
  server.use(
    http.get("/api/v1/auth/session", () => HttpResponse.json(session(role))),
    http.get("/api/v1/permissions", () => HttpResponse.json({ permissions: mockPermissions(role) })),
    http.get("/api/v1/units/reachable", () => HttpResponse.json({ allUnits: true, units: [{ id: "u1", name: "Centro", shortName: "c" }, { id: "u2", name: "Norte", shortName: "n" }] })),
    http.get("/api/v1/teachers/t1", () => get()),
    http.post("/api/v1/teachers/t1/access", async ({ request }) => {
      granted = await request.json();
      return HttpResponse.json(detail({ access: "PENDING" }));
    }),
    http.post("/api/v1/teachers/t1/access/resend", () => {
      resent += 1;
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

const ready = () => screen.findByRole("heading", { name: "Ana Souza", level: 1 });
const TURMAS = "/professores/t1?aba=turmas";

describe("TeacherPanel (RF-PRO-02)", () => {
  it("CA9: mostra cabeçalho, contato, graduação, unidades, vazios de turmas e aulas e a situação do acesso", async () => {
    setup();
    await ready();
    expect(screen.queryByText(/Diretório/)).toBeNull();
    expect(screen.getByText("Ativo")).toBeInTheDocument();
    expect(screen.queryByText("Faixa preta.")).toBeNull(); // #1200 CA15: a apresentação saiu da ficha
    expect(screen.getByText("ana@alfa.test")).toBeInTheDocument();
    expect(screen.getByText("(11) 91234-5678")).toBeInTheDocument();
    expect(screen.getByText("Faixa Roxa · 2 graus")).toBeInTheDocument();
    expect(screen.getByText(/Professor · Centro, Norte/)).toBeInTheDocument();
    expect(screen.queryByText(/sem acesso$/)).toBeNull();
    expect(screen.getByRole("tab", { name: "Resumo", selected: true })).toBeInTheDocument();
  });

  it("CA3 (issue 801): Turmas e aulas é a segunda aba; vazios de turmas e aulas; a aba fica no endereço; aba inválida vale Resumo", async () => {
    const user = userEvent.setup();
    setup();
    await ready();
    expect(screen.queryByText("Nenhuma turma ainda.")).toBeNull();
    await user.click(screen.getByRole("tab", { name: "Turmas e Aulas" }));
    expect(screen.getByTestId("where").textContent).toBe("/professores/t1?aba=turmas");
    expect(screen.getByText("Nenhuma turma ainda.")).toBeInTheDocument();
    expect(screen.getByText("Nenhuma aula agendada.")).toBeInTheDocument();
    expect(screen.queryByText("Contato")).toBeNull();
  });

  it("CA3 (issue 801): abrir com ?aba=turmas mostra Turmas e aulas; ?aba=xyz mostra o Resumo", async () => {
    const { unmount } = setup(undefined, "COORDINATOR", TURMAS);
    await ready();
    expect(screen.getByRole("tab", { name: "Turmas e Aulas", selected: true })).toBeInTheDocument();
    unmount();
    setup(undefined, "COORDINATOR", "/professores/t1?aba=xyz");
    await ready();
    expect(screen.getByRole("tab", { name: "Resumo", selected: true })).toBeInTheDocument();
  });

  it("CA1 (issue 801): é tela em /professores/:id, sem gaveta, com a trilha e o link da lista com a consulta", async () => {
    setup(undefined, "COORDINATOR", "/professores/t1?pagina=2&status=ACTIVE&aba=turmas");
    await ready();
    expect(screen.queryByRole("dialog")).toBeNull();
    const trail = screen.getByRole("navigation", { name: "Você Está em" });
    await waitFor(() => expect(within(trail).getByText("Ana Souza")).toHaveAttribute("aria-current", "page"));
    expect(within(trail).getByRole("link", { name: "Professores" })).toHaveAttribute("href", "/professores?pagina=2&status=ACTIVE");
  });

  it("CA4: Editar é a única ação visível do cabeçalho e o ⋯ traz só Inativar (Dar acesso mora no cartão Acessos); foto aparece quando há URL; sem WhatsApp no cartão Contato", async () => {
    const user = userEvent.setup();
    setup(() => HttpResponse.json(detail({ photoUrl: "https://files.example/f.png" })));
    await ready();
    expect(await screen.findByRole("button", { name: "Editar" })).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Inativar" })).toBeNull();
    expect(await menuItems(user)).toEqual(["Inativar"]);
    expect(await accessActions()).toEqual(["Dar Acesso"]);
    expect(document.querySelector("img[src='https://files.example/f.png']")).not.toBeNull();
    expect(screen.queryByText("AS")).toBeNull();
    const contact = screen.getByRole("heading", { level: 2, name: "Contato" }).closest("section") as HTMLElement;
    expect(within(contact).queryByRole("link", { name: /WhatsApp/ })).toBeNull();
  });

  it("CA7 (issue 660): Editar leva à tela de edição, com a consulta da lista e sem os parâmetros do painel", async () => {
    const user = userEvent.setup();
    setup(undefined, "COORDINATOR", "/professores/t1?pagina=2&status=ACTIVE&aba=turmas");
    await ready();
    await user.click(await screen.findByRole("button", { name: "Editar" }));
    expect(screen.getByTestId("where").textContent).toBe("/professores/t1/editar?pagina=2&status=ACTIVE");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("CA9: turmas e próximas aulas listam o que vier", async () => {
    setup(() => HttpResponse.json(detail({ phone: null, classes: [{ id: "c1", name: "Jiu-Jitsu Noite", role: "HEAD", modalityId: "m1", unitName: "Centro", schedule: [] }], upcomingClasses: [{ classId: "c1", name: "Jiu-Jitsu Noite", startsAt: "2026-10-20T22:00:00Z" }] })), "COORDINATOR", TURMAS);
    await ready();
    expect(screen.queryByRole("link", { name: /WhatsApp/ })).toBeNull();
    expect(screen.getByText("Jiu-Jitsu Noite")).toBeInTheDocument();
    expect(screen.getAllByText(/Jiu-Jitsu Noite/).length).toBeGreaterThanOrEqual(2);
  });

  it("CA4: turmas com papel e horários, substituição futura, próximas aulas e linha do diretório", async () => {
    setup(() =>
      HttpResponse.json(
        detail({
          directoryConsent: false,
          classes: [{ id: "c1", name: "Jiu-Jitsu Adulto · Noite", role: "HEAD", modalityId: "m1", unitName: "Centro", schedule: [{ weekday: 1, startsAt: "19:30", endsAt: "21:00" }, { weekday: 3, startsAt: "19:30", endsAt: "21:00" }, { weekday: 5, startsAt: "19:30", endsAt: "21:00" }] }],
          substitutions: [{ classId: "c2", name: "Jiu-Jitsu Adulto · Manhã", startsAt: "2026-10-09T10:00:00Z" }],
        }),
      ),
    );
    const user = userEvent.setup();
    await ready();
    await user.click(screen.getByRole("tab", { name: "Turmas e Aulas" }));
    expect(screen.getByText("Seg, Qua e Sex 19h30")).toBeInTheDocument();
    expect(screen.getByText("Substituto")).toBeInTheDocument();
    expect(screen.getByText("Substituição")).toBeInTheDocument();
  });

  it.each([
    ["NONE", "Dar Acesso", true],
    ["ENDED", "Dar Acesso", true],
    ["PENDING", "Reenviar Convite", true],
    ["ACTIVE", "", false],
  ] as const)("CA9: com acesso %s mostra a ação certa", async (access, label, shows) => {
    setup(() => HttpResponse.json(detail({ access })));
    await ready();
    const items = await accessActions();
    if (shows) expect(items).toContain(label);
    expect(items.includes("Dar Acesso")).toBe(access === "NONE" || access === "ENDED");
    expect(items.includes("Reenviar Convite")).toBe(access === "PENDING");
    expect(items.includes("Remover Acesso")).toBe(access === "ACTIVE" || access === "PENDING");
    expect(await menuItems(userEvent.setup())).toEqual(["Inativar"]);
  });

  it("CA11: Dar acesso abre a janela com as unidades marcadas, envia e passa a mostrar Convite enviado", async () => {
    const user = userEvent.setup();
    let current = detail();
    setup(() => HttpResponse.json(current));
    server.use(
      http.post("/api/v1/teachers/t1/access", async ({ request }) => {
        granted = await request.json();
        current = detail({ access: "PENDING" });
        return HttpResponse.json(current);
      }),
    );
    await ready();
    await pick(user, "Dar Acesso");
    const dialog = await screen.findByRole("dialog", { name: "Dar Acesso a Ana Souza" });
    expect(within(dialog).getByRole("checkbox", { name: "Centro" })).toBeChecked();
    await user.click(within(dialog).getByRole("checkbox", { name: "Norte" }));
    await user.click(within(dialog).getByRole("button", { name: "Enviar Convite" }));
    await waitFor(() => expect(granted).toEqual({ unitIds: ["u1"] }));
    expect(await screen.findByText(/Aguardando o professor aceitar o convite/)).toBeInTheDocument();
    expect(await accessActions()).toEqual(["Reenviar Convite", "Remover Acesso"]);
    expect(await menuItems(user)).toEqual(["Inativar"]);
  });

  it("CA11: sem unidade marcada a janela avisa e não envia; erro 409 do servidor aparece na janela", async () => {
    const user = userEvent.setup();
    setup();
    server.use(http.post("/api/v1/teachers/t1/access", () => HttpResponse.json({ code: "ALREADY_LINKED" }, { status: 409 })));
    await ready();
    await pick(user, "Dar Acesso");
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("checkbox", { name: "Centro" }));
    await user.click(within(dialog).getByRole("checkbox", { name: "Norte" }));
    await user.click(within(dialog).getByRole("button", { name: "Enviar Convite" }));
    expect(await within(dialog).findByText("Escolha ao menos uma unidade.")).toBeInTheDocument();
    expect(granted).toBeUndefined();
    await user.click(within(dialog).getByRole("checkbox", { name: "Centro" }));
    await user.click(within(dialog).getByRole("button", { name: "Enviar Convite" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("já está ligado a outro cadastro");
  });

  it("CA9: Reenviar convite chama a rota e avisa; falha também avisa", async () => {
    const user = userEvent.setup();
    setup(() => HttpResponse.json(detail({ access: "PENDING" })));
    await ready();
    await pick(user, "Reenviar Convite");
    expect(await screen.findByText("Convite reenviado.")).toBeInTheDocument();
    expect(resent).toBe(1);
    server.use(http.post("/api/v1/teachers/t1/access/resend", () => HttpResponse.json({ code: "TOO_MANY_REQUESTS" }, { status: 429 })));
    await pick(user, "Reenviar Convite");
    expect(await screen.findByRole("alert")).toHaveTextContent(/Muitas tentativas/);
  });

  it("CA9: carregando, erro com Tentar de novo, sem permissão e professor não encontrado", async () => {
    const user = userEvent.setup();
    let fail = true;
    setup(() => (fail ? HttpResponse.json({ code: "INTERNAL_ERROR" }, { status: 500 }) : HttpResponse.json(detail())));
    expect(screen.getByRole("status")).toHaveTextContent("Carregando");
    await waitFor(() => expect(document.querySelector('[data-skeleton="record"]')).not.toBeNull());
    const retry = await screen.findByRole("button", { name: "Tentar de Novo" });
    fail = false;
    await user.click(retry);
    await ready();
  });

  it("CA9: 403 vira sem permissão e 404 vira não encontrado", async () => {
    const { unmount } = setup(() => HttpResponse.json({ code: "FORBIDDEN" }, { status: 403 }));
    expect(await screen.findByText("Você Não Tem Acesso")).toBeInTheDocument();
    unmount();
    setup(() => HttpResponse.json({ code: "NOT_FOUND" }, { status: 404 }));
    expect(await screen.findByText("Professor Não Encontrado")).toBeInTheDocument();
    expect(within(screen.getByRole("navigation", { name: "Você Está em" })).getByRole("link", { name: "Professores" })).toHaveAttribute("href", "/professores");
    expect(within(screen.getByRole("navigation", { name: "Você Está em" })).getByText("Professor")).toHaveAttribute("aria-current", "page");
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("CA9: a 360 px não tem violações no axe no tema %s", async (_n, dark) => {
    setDevicePrefersDark(dark);
    window.innerWidth = 360;
    const { container } = setup();
    await ready();
    expect(await axeViolations(container)).toEqual([]);
  });

  it("CA5: professor inativo não tem Inativar nem ação de acesso, e sem nenhuma ação não há ⋯ (nada desabilitado)", async () => {
    setup(() => HttpResponse.json(detail({ status: "INACTIVE", access: "ACTIVE" })));
    await ready();
    expect(await screen.findByRole("button", { name: "Editar" })).toBeEnabled();
    expect(screen.queryByRole("button", { name: /^Ações de / })).toBeNull();
    expect(screen.queryByRole("button", { name: "Inativar" })).toBeNull();
  });
});

const FREE = { blockedBy: null, managementUnits: [], managementName: null, unitsWithoutAdministrator: [], coordinator: false };
describe("DeactivateTeacherDialog (RF-PRO-04)", () => {
  let preview: () => Response | Promise<Response>;
  let deactivated: number;
  let body: unknown;
  let current: TeacherDetail;
  const loaded = (d: HTMLElement) => waitFor(() => expect(within(d).queryByText("Carregando…")).toBeNull());
  const open = async (user: ReturnType<typeof userEvent.setup>, teacher = detail()) => {
    current = teacher;
    deactivated = 0;
    preview = () => HttpResponse.json({ headClasses: [], assistantClasses: [], canDeactivate: true, ...FREE });
    setup(() => HttpResponse.json(current));
    server.use(
      http.get("/api/v1/teachers/t1/deactivation", () => preview()),
      http.post("/api/v1/teachers/t1/deactivate", async ({ request }) => {
        body = await request.json();
        deactivated += 1;
        current = detail({ status: "INACTIVE", access: teacher.access === "NONE" ? "NONE" : "ENDED" });
        return HttpResponse.json(current);
      }),
    );
    await ready();
    await menuButton(); // as permissões chegam depois do painel
    await pick(user, "Inativar");
    return screen.findByRole("dialog", { name: "Inativar Ana Souza" });
  };

  it("CA9, CA11: sem turmas só mostra resumo e motivo; confirmar atualiza o painel para Inativo e fecha a janela", async () => {
    const user = userEvent.setup();
    const dialog = await open(user);
    await loaded(dialog);
    expect(within(dialog).queryByText(/ficam? sem titular/)).toBeNull();
    expect(within(dialog).getByText(/O acesso dele como professor é desligado agora/)).toBeInTheDocument();
    expect(within(dialog).getByText(/Se ele também é aluno ou responsável, esse acesso continua/)).toBeInTheDocument();
    await pickReason(user, within(dialog), "RESIGNED");
    await user.click(within(dialog).getByRole("button", { name: "Inativar professor" }));
    expect(await screen.findByText("Professor inativado.")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Inativar Ana Souza" })).toBeNull());
    expect(deactivated).toBe(1);
    expect(screen.getByText("Inativo")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("button", { name: /^Ações de / })).toBeNull());
  });

  it("CA9: lista as turmas sem titular e avisa que o acesso será encerrado quando há conta", async () => {
    const user = userEvent.setup();
    const dialog = await open(user, detail({ access: "ACTIVE" }));
    await loaded(dialog);
    await user.click(within(dialog).getByRole("button", { name: "Não" }));
    preview = () =>
      HttpResponse.json({
        headClasses: [
          { id: "c1", name: "Jiu-Jitsu Noite", role: "HEAD", unitName: "Centro", candidates: [{ id: "t2", name: "Rafael Duarte" }] },
          { id: "c2", name: "Jiu-Jitsu Kids", role: "HEAD", unitName: "Centro", candidates: [] },
        ],
        assistantClasses: [{ id: "c3", name: "Jiu-Jitsu Adulto", role: "ASSISTANT", unitName: "Norte" }],
        canDeactivate: true,
        ...FREE,
      });
    await pick(user, "Inativar");
    const again = await screen.findByRole("dialog");
    expect(await within(again).findByText("2 turmas ficam sem titular")).toBeInTheDocument();
    for (const h of ["Turma", "Papel", "Novo Titular"]) expect(within(again).getByRole("columnheader", { name: h })).toBeInTheDocument();
    expect(within(again).getByText("Jiu-Jitsu Noite (Centro)")).toBeInTheDocument();
    expect(within(again).getByText("sai da turma")).toBeInTheDocument();
    expect(within(again).getByText(/O acesso dele como professor é desligado agora/)).toBeInTheDocument();
    // sem motivo o botão não chama a API; com motivo e um novo titular a chamada leva reason e replacements só das turmas escolhidas
    await user.click(within(again).getByRole("button", { name: "Inativar professor" }));
    expect(deactivated).toBe(0);
    await user.selectOptions(within(again).getByLabelText("Novo titular de Jiu-Jitsu Noite"), "Rafael Duarte");
    await pickReason(user, within(again), "RESIGNED");
    await user.click(within(again).getByRole("button", { name: "Inativar professor" }));
    await waitFor(() => expect(deactivated).toBe(1));
    expect(body).toEqual({ reason: "RESIGNED", replacements: [{ classId: "c1", teacherId: "t2" }] });
  });

  it("CA9: Administrador fora do alcance vê o aviso e não confirma", async () => {
    const user = userEvent.setup();
    const dialog = await open(user);
    preview = () => HttpResponse.json({ headClasses: [], assistantClasses: [], canDeactivate: false, ...FREE, blockedBy: "OUT_OF_REACH" });
    await user.click(within(dialog).getByRole("button", { name: "Não" }));
    await pick(user, "Inativar");
    const again = await screen.findByRole("dialog");
    expect(await within(again).findByText(/Só o Coordenador inativa este professor/)).toBeInTheDocument();
    expect(within(again).getByRole("button", { name: "Inativar professor" })).toBeDisabled();
    expect(deactivated).toBe(0);
  });

  const CENTRO = { id: "u1", name: "Centro" }, NORTE = { id: "u2", name: "Norte" };
  it.each([
    ["CA1: a gestão que acaba, por unidade, sem devolução", { managementUnits: [CENTRO, NORTE] }, /Ele também deixa de administrar: Centro e Norte\. Não há devolução/, true],
    ["CA7: achado só pelo e-mail, de quem é o acesso", { managementUnits: [CENTRO], managementName: "Caio Lima" }, /de Caio Lima, que tem o mesmo e-mail deste professor, também acaba em: Centro\. Confira se é a mesma pessoa/, true],
    ["CA4: o Coordenador continua", { coordinator: true }, /Ele continua Coordenador da academia\./, true],
    ["CA3: o único Administrador", { blockedBy: "LAST_ADMINISTRATOR", managementUnits: [NORTE], unitsWithoutAdministrator: [NORTE] }, /Norte ficaria sem Administrador\. Indique outro em Pessoas › Administradores/, false],
    ["CA6: quem também faz gestão", { blockedBy: "MANAGEMENT" }, /também faz gestão\. Só o Coordenador/, false],
    ["quem dá aula fora do alcance", { blockedBy: "OUT_OF_REACH" }, /porque ele também dá aula em outra unidade/, false],
    ["já inativo", { blockedBy: "INACTIVE" }, /Este professor já está inativo\./, false],
  ])("issue 1184, %s", async (_n, extra, text, allowed) => {
    const user = userEvent.setup();
    const dialog = await open(user);
    await user.click(within(dialog).getByRole("button", { name: "Não" }));
    preview = () => HttpResponse.json({ headClasses: [], assistantClasses: [], canDeactivate: allowed, ...FREE, ...extra });
    await pick(user, "Inativar");
    const again = await screen.findByRole("dialog");
    expect(await within(again).findByText(text)).toBeInTheDocument();
    await pickReason(user, within(again), "RESIGNED");
    if (allowed) expect(within(again).getByRole("button", { name: "Inativar professor" })).toBeEnabled();
    else expect(within(again).getByRole("button", { name: "Inativar professor" })).toBeDisabled();
  });

  it("issue 1184: o 409 do único Administrador, que surgiu depois da prévia, aparece na janela", async () => {
    const user = userEvent.setup();
    const dialog = await open(user);
    await loaded(dialog);
    server.use(http.post("/api/v1/teachers/t1/deactivate", () => HttpResponse.json({ code: "LAST_UNIT_ADMINISTRATOR", message: "x", fields: [] }, { status: 409 })));
    await pickReason(user, within(dialog), "RESIGNED");
    await user.click(within(dialog).getByRole("button", { name: "Inativar professor" }));
    expect(await within(dialog).findByText(/ficaria sem Administrador\. Indique outro/)).toBeInTheDocument();
  });

  it("CA9: erro da pré-visualização mostra Tentar de novo; 409 e 403 do servidor aparecem na janela", async () => {
    const user = userEvent.setup();
    const dialog = await open(user);
    await loaded(dialog);
    await user.click(within(dialog).getByRole("button", { name: "Não" }));
    preview = () => HttpResponse.json({}, { status: 500 });
    await pick(user, "Inativar");
    const failed = await screen.findByRole("dialog");
    expect(await within(failed).findByRole("button", { name: "Tentar de Novo" })).toBeInTheDocument();
    preview = () => HttpResponse.json({ headClasses: [], assistantClasses: [], canDeactivate: true, ...FREE });
    await user.click(within(failed).getByRole("button", { name: "Tentar de Novo" }));
    await loaded(failed);
    server.use(http.post("/api/v1/teachers/t1/deactivate", () => HttpResponse.json({ code: "CONFLICT" }, { status: 409 })));
    await pickReason(user, within(failed), "RESIGNED");
    await user.click(within(failed).getByRole("button", { name: "Inativar professor" }));
    expect(await within(failed).findByText("Este professor já está inativo.")).toBeInTheDocument();
    server.use(http.post("/api/v1/teachers/t1/deactivate", () => HttpResponse.json({ code: "FORBIDDEN" }, { status: 403 })));
    await user.click(within(failed).getByRole("button", { name: "Inativar professor" }));
    expect(await within(failed).findByText(/Você não tem permissão para inativar/)).toBeInTheDocument();
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("CA9: a janela a 360 px não tem violações no axe no tema %s", async (_n, dark) => {
    setDevicePrefersDark(dark);
    window.innerWidth = 360;
    const user = userEvent.setup();
    const dialog = await open(user, detail({ access: "ACTIVE" }));
    await loaded(dialog);
    expect(await axeViolations(document.body)).toEqual([]);
    await user.click(within(dialog).getByRole("button", { name: "Não" }));
    preview = () => HttpResponse.json({ headClasses: [], assistantClasses: [], canDeactivate: false, ...FREE, blockedBy: "LAST_ADMINISTRATOR", managementUnits: [CENTRO], unitsWithoutAdministrator: [CENTRO] });
    await pick(user, "Inativar");
    await within(await screen.findByRole("dialog")).findByText(/ficaria sem Administrador/);
    expect(await axeViolations(document.body)).toEqual([]);
  });
});

describe("893: ficha do professor no modelo de Ficha", () => {
  it("CA9: a última linha é a Última alteração, depois da aba; sem registro, Ainda sem alterações", async () => {
    setup(() => HttpResponse.json(detail({ lastChange: { at: "2026-03-10T15:00:00Z", by: "Bia Lima" } })));
    await ready();
    const line = await screen.findByText(/^Última alteração em .* por Bia Lima$/);
    expect(screen.getByRole("tabpanel").compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    cleanup();
    setup(() => HttpResponse.json(detail()));
    await ready();
    expect(await screen.findByText("Ainda sem alterações")).toBeInTheDocument();
  });

  it("CA7: o Resumo é todo em cartões com título h2 (Graduação por Modalidade, Contato)", async () => {
    setup();
    await ready();
    for (const name of ["Graduação por Modalidade", "Contato"]) expect(await screen.findByRole("heading", { level: 2, name })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Apresentação" })).toBeNull();
  });
});

describe("RemoveTeacherAccessDialog (RN-PRO-02)", () => {
  let summary: () => Response | Promise<Response>;
  let removed: number;
  let current: TeacherDetail;
  const loaded = (d: HTMLElement) => waitFor(() => expect(within(d).queryByText("Carregando…")).toBeNull());
  const full = { removed: [{ id: "u1", name: "Centro" }, { id: "u2", name: "Norte" }], kept: [], endsAccess: true };
  const open = async (user: ReturnType<typeof userEvent.setup>, teacher = detail({ access: "ACTIVE" }), role = "COORDINATOR") => {
    current = teacher;
    removed = 0;
    summary = () => HttpResponse.json(full);
    setup(() => HttpResponse.json(current), role);
    server.use(
      http.get("/api/v1/teachers/t1/access-removal", () => summary()),
      http.delete("/api/v1/teachers/t1/access", () => {
        removed += 1;
        current = detail({ access: "ENDED" });
        return HttpResponse.json(current);
      }),
    );
    await ready();
    await accessCard();
    await pick(user, "Remover Acesso");
    return screen.findByRole("dialog", { name: "Remover o Acesso de Ana Souza" });
  };

  it("CA11: mostra o resumo, confirma, fecha a janela e o painel passa a oferecer Dar acesso", async () => {
    const user = userEvent.setup();
    const dialog = await open(user);
    await loaded(dialog);
    expect(within(dialog).getByText("Perde o acesso em: Centro, Norte.")).toBeInTheDocument();
    expect(within(dialog).getByText(/As sessões abertas dele saem agora/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Sim, remover o acesso" }));
    expect(await screen.findByText("Acesso removido. O cadastro continua ativo.")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Remover o Acesso de Ana Souza" })).toBeNull());
    expect(removed).toBe(1);
    expect(await accessActions()).toEqual(["Dar Acesso"]);
    expect(screen.getByText("Ativo")).toBeInTheDocument(); // o cadastro segue ativo
  });

  it("CA11: remoção parcial mostra as unidades que ficam e não fala em sessões", async () => {
    const user = userEvent.setup();
    const dialog = await open(user, detail({ access: "PENDING" }), "ADMINISTRATOR");
    summary = () => HttpResponse.json({ removed: [{ id: "u1", name: "Centro" }], kept: [{ id: "u2", name: "Norte" }], endsAccess: false });
    await user.click(within(dialog).getByRole("button", { name: "Não" }));
    await pick(user, "Remover Acesso");
    const again = await screen.findByRole("dialog");
    expect(await within(again).findByText("Continua com acesso em: Norte.")).toBeInTheDocument();
    expect(within(again).queryByText(/As sessões abertas/)).toBeNull();
  });

  it("CA11: erro do resumo tem Tentar de novo, 403 mostra sem permissão e 409 e 403 do servidor ficam na janela", async () => {
    const user = userEvent.setup();
    const dialog = await open(user);
    await loaded(dialog);
    await user.click(within(dialog).getByRole("button", { name: "Não" }));
    summary = () => HttpResponse.json({}, { status: 500 });
    await pick(user, "Remover Acesso");
    const failed = await screen.findByRole("dialog");
    expect(within(await within(failed).findByRole("button", { name: "Tentar de Novo" })).getByText("Tentar de Novo")).toBeInTheDocument();
    expect(within(failed).getByRole("button", { name: "Sim, remover o acesso" })).toBeDisabled();
    summary = () => HttpResponse.json(full);
    await user.click(within(failed).getByRole("button", { name: "Tentar de Novo" }));
    await loaded(failed);
    server.use(http.delete("/api/v1/teachers/t1/access", () => HttpResponse.json({ code: "CONFLICT" }, { status: 409 })));
    await user.click(within(failed).getByRole("button", { name: "Sim, remover o acesso" }));
    expect(await within(failed).findByText(/não tem acesso a remover/)).toBeInTheDocument();
    server.use(http.delete("/api/v1/teachers/t1/access", () => HttpResponse.json({ code: "FORBIDDEN" }, { status: 403 })));
    await user.click(within(failed).getByRole("button", { name: "Sim, remover o acesso" }));
    expect(await within(failed).findByText(/Você não tem permissão para remover/)).toBeInTheDocument();
    await user.click(within(failed).getByRole("button", { name: "Não" }));
    summary = () => HttpResponse.json({ code: "FORBIDDEN" }, { status: 403 });
    await pick(user, "Remover Acesso");
    const denied = await screen.findByRole("dialog");
    expect(await within(denied).findByText("Você Não Tem Acesso")).toBeInTheDocument();
  });

  it("CA12: sem acesso a ação Remover acesso não aparece (só Dar acesso)", async () => {
    setup(() => HttpResponse.json(detail({ access: "ENDED" })));
    await ready();
    const items = await accessActions();
    expect(items).not.toContain("Remover Acesso");
    expect(items).toContain("Dar Acesso");
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("CA13: a janela a 360 px não tem violações no axe no tema %s", async (_n, dark) => {
    setDevicePrefersDark(dark);
    window.innerWidth = 360;
    const user = userEvent.setup();
    const dialog = await open(user);
    await loaded(dialog);
    expect(await axeViolations(document.body)).toEqual([]);
  });
});

describe("ManagementSwitchDialog (RN-ACE-27)", () => {
  let current: TeacherDetail;
  let puts: { unit: string; enabled: boolean }[];
  const row = (enabled = false, invitePending = false) => [{ unitId: "u1", name: "Centro", enabled, invitePending }, { unitId: "u2", name: "Norte", enabled: false, invitePending: false }];
  const open = async (teacher: TeacherDetail, role = "COORDINATOR", price: () => Response = () => HttpResponse.json({ adminSeatCents: 5000 })) => {
    current = teacher;
    puts = [];
    setup(() => HttpResponse.json(current), role);
    server.use(
      http.get("/api/v1/organization/admin-seat-price", () => price()),
      http.put("/api/v1/teachers/t1/units/:unit/management", async ({ params, request }) => {
        const { enabled } = (await request.json()) as { enabled: boolean };
        puts.push({ unit: params.unit as string, enabled });
        if (params.unit === "u2") return HttpResponse.json({ code: "LAST_UNIT_ADMINISTRATOR", message: "x", fields: [] }, { status: 409 });
        current = { ...current, management: { ...current.management, units: row(enabled, enabled && current.access === "PENDING") } };
        return HttpResponse.json(current);
      }),
    );
    await ready();
  };
  const sw = (unit: string) => screen.getByRole("switch", { name: `${unit}: também faz gestão nesta unidade` });

  it("CA1, CA2: o Coordenador vê uma chave por unidade; ligar abre a janela com o valor do servidor, as duas etapas e a não devolução, e nada muda ao cancelar", async () => {
    const user = userEvent.setup();
    await open(detail({ access: "ACTIVE", management: { canChange: true, units: row() } }));
    expect(sw("Centro")).toBeEnabled();
    expect(sw("Norte")).toHaveAttribute("aria-checked", "false");
    await user.click(sw("Centro"));
    const dialog = await screen.findByRole("dialog", { name: "Também faz gestão em Centro" });
    expect(await within(dialog).findByText(/\+R\$\s50,00\/mês por unidade, a partir da próxima fatura\./)).toBeInTheDocument();
    expect(within(dialog).getByText("O professor terá de ativar a verificação em duas etapas.")).toBeInTheDocument();
    expect(within(dialog).getByText("Desligar no meio do ciclo não devolve valor.")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Não" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Também faz gestão em Centro" })).toBeNull());
    expect(puts).toEqual([]);
    expect(sw("Centro")).toHaveAttribute("aria-checked", "false");
  });

  it("CA2: confirmar liga a unidade, avisa e a chave aparece ligada; depois desligar mostra a janela da não devolução", async () => {
    const user = userEvent.setup();
    await open(detail({ access: "ACTIVE", management: { canChange: true, units: row() } }));
    await user.click(sw("Centro"));
    const dialog = await screen.findByRole("dialog", { name: "Também faz gestão em Centro" });
    await waitFor(() => expect(within(dialog).getByRole("button", { name: "Sim, ligar" })).toBeEnabled());
    await user.click(within(dialog).getByRole("button", { name: "Sim, ligar" }));
    expect(await screen.findByText("Gestão atualizada.")).toBeInTheDocument();
    expect(puts).toEqual([{ unit: "u1", enabled: true }]);
    await waitFor(() => expect(sw("Centro")).toHaveAttribute("aria-checked", "true"));
    await user.click(sw("Centro"));
    const off = await screen.findByRole("dialog", { name: "Tirar a gestão de Centro" });
    expect(within(off).getByText("Não há devolução do valor do ciclo em andamento.")).toBeInTheDocument();
    await user.click(within(off).getByRole("button", { name: "Sim, desligar" }));
    await waitFor(() => expect(sw("Centro")).toHaveAttribute("aria-checked", "false"));
    expect(puts).toHaveLength(2);
  });

  it("CA14: erro do servidor aparece na janela, que segue aberta, e a chave continua como estava", async () => {
    const user = userEvent.setup();
    await open(detail({ access: "ACTIVE", management: { canChange: true, units: [{ unitId: "u2", name: "Norte", enabled: true, invitePending: false }] } }));
    await user.click(sw("Norte"));
    const dialog = await screen.findByRole("dialog", { name: "Tirar a gestão de Norte" });
    await user.click(within(dialog).getByRole("button", { name: "Sim, desligar" }));
    expect(await within(dialog).findByText(/única que administra a unidade/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Não" }));
    expect(sw("Norte")).toHaveAttribute("aria-checked", "true");
  });

  it("CA2: sem o valor da vaga a janela mostra erro com Tentar de novo e não deixa ligar", async () => {
    const user = userEvent.setup();
    await open(detail({ access: "ACTIVE", management: { canChange: true, units: row() } }), "COORDINATOR", () => HttpResponse.json({}, { status: 500 }));
    await user.click(sw("Centro"));
    const dialog = await screen.findByRole("dialog", { name: "Também faz gestão em Centro" });
    expect(await within(dialog).findByRole("alert")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Sim, ligar" })).toBeDisabled();
    expect(within(dialog).getByRole("button", { name: "Tentar de Novo" })).toBeInTheDocument();
  });

  it("CA1: o Administrador vê as chaves desabilitadas, com o estado real", async () => {
    await open(detail({ access: "ACTIVE", management: { canChange: false, units: row(true) } }), "ADMINISTRATOR");
    expect(sw("Centro")).toBeDisabled();
    expect(sw("Centro")).toHaveAttribute("aria-checked", "true");
    expect(screen.getByText("Só o Coordenador liga ou desliga.")).toBeInTheDocument();
  });

  it("CA4: convite pendente mostra Convite enviado ao lado da unidade ligada", async () => {
    await open(detail({ access: "PENDING", management: { canChange: true, units: row(true, true) } }));
    expect(sw("Centro")).toHaveAttribute("aria-checked", "true");
    expect(screen.getAllByText("Convite Enviado").length).toBeGreaterThanOrEqual(1);
  });

  it("D5: professor sem acesso mostra a frase e as chaves desligadas ficam desabilitadas", async () => {
    await open(detail({ access: "NONE", management: { canChange: true, units: row() } }));
    expect(screen.getByText("Dê acesso ao professor para ligar.")).toBeInTheDocument();
    expect(sw("Centro")).toBeDisabled();
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("CA14: o painel e a janela a 360 px não têm violações no axe no tema %s", async (_n, dark) => {
    setDevicePrefersDark(dark);
    window.innerWidth = 360;
    const user = userEvent.setup();
    await open(detail({ access: "ACTIVE", management: { canChange: true, units: row() } }));
    expect(await axeViolations(document.body)).toEqual([]);
    await user.click(sw("Centro"));
    const dialog = await screen.findByRole("dialog", { name: "Também faz gestão em Centro" });
    await within(dialog).findByText(/mês por unidade/);
    expect(await axeViolations(document.body)).toEqual([]);
  });
});

describe("issue 954: cartão Acessos e graduações", () => {
  it("CA3: modalidade e faixa lado a lado na mesma tabela; sem graduação mostra 'Sem graduação', não '—'", async () => {
    setup(() =>
      HttpResponse.json(
        detail({
          modalities: [
            { id: "m1", name: "Jiu-Jitsu", levelId: "l1", level: "Roxa", degree: 2, levelColor: "#7E22CE", levelSecondaryColor: null },
            { id: "m2", name: "Muay Thai", levelId: null, level: null, degree: null, levelColor: null, levelSecondaryColor: null },
          ],
        }),
      ),
    );
    await ready();
    const card = (await screen.findByRole("heading", { level: 2, name: "Graduação por Modalidade" })).closest("section") as HTMLElement;
    const muay = within(card).getByText("Muay Thai").closest("tr") as HTMLElement;
    expect(within(muay).getByText("Sem graduação")).toBeInTheDocument();
    expect(within(muay).queryByText("—")).toBeNull();
    expect(within(within(card).getByText("Jiu-Jitsu").closest("tr") as HTMLElement).getByText("Faixa Roxa · 2 graus")).toBeInTheDocument();
  });

  it("CA4: o cartão Acessos tem Portal do professor e Gestão da unidade com a vaga e o custo; não há cartão Gestão nem situação no subtítulo", async () => {
    setup(() => HttpResponse.json(detail({ access: "ACTIVE" })));
    server.use(http.get("/api/v1/organization/admin-seat-price", () => HttpResponse.json({ adminSeatCents: 4900 })));
    await ready();
    const card = await accessCard();
    expect(within(card).getByRole("heading", { level: 3, name: "Portal do Professor" })).toBeInTheDocument();
    expect(within(card).getByText("Acesso ativo.")).toBeInTheDocument();
    expect(within(card).getByRole("heading", { level: 3, name: "Gestão da Unidade" })).toBeInTheDocument();
    expect(within(card).getByText(/ocupa uma vaga de Administrador/i)).toBeInTheDocument();
    await within(card).findByText(/por mês por unidade/);
    expect(screen.queryByRole("heading", { level: 2, name: "Gestão" })).toBeNull();
    expect(screen.queryByText(/acesso ativo$/)).toBeNull();
  });

  it("CA5: sem poder agir (professor inativo) não há ação de acesso, nada desabilitado (RNF-57)", async () => {
    // professor inativo: a ação de acesso não faz sentido (mesma regra de quem só lê)
    setup(() => HttpResponse.json(detail({ status: "INACTIVE", access: "NONE", management: { canChange: false, units: [] } })));
    await ready();
    const card = await accessCard();
    expect(within(card).queryAllByRole("button")).toEqual([]);
  });
});
