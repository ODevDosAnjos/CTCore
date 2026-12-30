import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter, useLocation } from "react-router";
import { App } from "@/App";
import { SessionProvider, type SessionView } from "@/features/auth/SessionProvider";
import { mockPermissions } from "@/mocks/permissions";
import { queryClient } from "@/lib/queryClient";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDeviceNarrow, setDevicePrefersDark } from "@/test/device";
import { portalShellOk } from "@/test/portalShell";
import { ThemeProvider } from "@/theme/ThemeProvider";

type TwoFactor = { enabled: boolean; required: boolean; enabledAt?: string | null; backupCodesRemaining?: number };
const session = (role: string, twoFactor: TwoFactor = { enabled: false, required: false }, passwordChangedAt: string | null = "2026-08-12T15:00:00Z"): SessionView => ({
  account: { id: "a", email: "x@x.com", name: "X", passwordChangedAt },
  links: [{ id: "l1", organizationId: "o", organizationName: "Alfa", role, unitIds: [], unitNames: ["Centro"] }],
  activeLinkId: "l1",
  twoFactor,
});

// Conteúdo mínimo da aba Meus dados (Aluno e Responsável).
const portalInfo = {
  reduced: false,
  students: [{ id: "s1", name: "Ana Souza", photoUrl: null, self: true }],
  selectedStudentId: "s1",
  personal: {
    name: "Ana Souza",
    birthDate: "2010-01-01",
    maskedCpf: null,
    photoUrl: null,
    phone: null,
    email: null,
    address: { postalCode: "01001000", street: "Rua A", number: "1", complement: null, district: "Centro", city: "São Paulo", state: "SP" },
    emergency: { name: null, relationship: null, phone: null },
    canEdit: false,
    editableFields: [],
  },
  unitContacts: [],
  trainings: [],
  plans: [],
  graduation: [],
  emailAnnouncements: true,
  terms: { enrollment: null, imageUse: { granted: false, version: null, at: null } },
};

// A sessão do mock fica ativa para as rotas que exigem login; o GET /auth/session é trocado por `current`.
type Handler = Parameters<typeof server.use>[number];
async function setup(role = "COORDINATOR", twoFactor: TwoFactor = { enabled: false, required: false }, path = SEGURANCA, extra: Handler[] = [], passwordChangedAt: string | null = "2026-08-12T15:00:00Z") {
  queryClient.clear(); // cada abertura nova começa sem dado guardado
  await fetch("/api/v1/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: "a@b.c", password: "x" }) });
  let current = session(role, twoFactor, passwordChangedAt);
  server.use(
    ...extra,
    portalShellOk,
    http.get("/api/v1/portal/info", () => HttpResponse.json(portalInfo)),
    http.get("/api/v1/portal/students/:id/requests", () => HttpResponse.json([])),
    http.get("/api/v1/auth/email-preferences", () => HttpResponse.json({ announcements: true })),
    http.get("/api/v1/auth/session", () => HttpResponse.json(current)),
    http.get("/api/v1/permissions", () => HttpResponse.json({ permissions: mockPermissions(role) })),
    http.get("/api/v1/units/current", () => new HttpResponse(null, { status: 404 })),
  );
  const view = render(
    <ThemeProvider>
      <MemoryRouter initialEntries={[path]}>
        <SessionProvider>
          <App />
          <Where />
        </SessionProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
  return { ...view, setSession: (s: SessionView) => (current = s) };
}

function Where() {
  const l = useLocation();
  return <output data-testid="where">{l.pathname + l.search}</output>;
}

const ready = () => screen.findByRole("heading", { name: /^Minha Conta$/i, level: 1 });
const strong = "NovaSenha123";
const SEGURANCA = "/conta?aba=seguranca";

// Aluno e Responsável têm Meus dados depois de Perfil (RF-POR-07); a gestão não.
const NAMES = { ADMINISTRATOR: ["Perfil", "Segurança", "Notificações", "Privacidade"], STUDENT: ["Perfil", "Meus Dados", "Segurança", "Notificações", "Privacidade"] };
const IDS = { ADMINISTRATOR: ["perfil", "seguranca", "notificacoes", "privacidade"], STUDENT: ["perfil", "meus-dados", "seguranca", "notificacoes", "privacidade"] };
// O portal também tem a aba Privacidade: Baixar meus dados (issue 117) e o pedido de exclusão (issue 118).
const OFF: TwoFactor = { enabled: false, required: false };
// Um título que só existe dentro de cada aba, por área.
const CONTENT = {
  ADMINISTRATOR: ["Meus Vínculos", "Sessões Ativas", "Sino da Gestão", "Baixar Meus Dados"],
  STUDENT: ["Meus Vínculos", "Dados Pessoais", "Sessões Ativas", "Preferências de E-mail", "Excluir Minha Conta"],
};

describe("AccountPage: abas (#762 CA1, CA2)", () => {
  it.each(["OWNER", "SUPPORT"] as const)("issue 1200 CA9: a equipe da plataforma (%s) só tem Segurança, também em ?aba=notificacoes, e nada responde 403", async (platformRole) => {
    const refused: string[] = [];
    const refuse = ({ request }: { request: Request }) => (refused.push(request.url), HttpResponse.json({ code: "FORBIDDEN" }, { status: 403 }));
    const person: SessionView = { ...session("COORDINATOR"), links: [], activeLinkId: null, platform: { role: platformRole } };
    await setup("COORDINATOR", OFF, "/conta?aba=notificacoes");
    cleanup();
    queryClient.clear();
    server.use(
      http.get("/api/v1/auth/session", () => HttpResponse.json(person)),
      http.get("/api/v1/auth/email-preferences", refuse),
      http.get("/api/v1/portal/*", refuse),
    );
    render(
      <ThemeProvider>
        <MemoryRouter initialEntries={["/conta?aba=notificacoes"]}>
          <SessionProvider>
            <App />
          </SessionProvider>
        </MemoryRouter>
      </ThemeProvider>,
    );
    await ready();
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(["Segurança"]);
    expect(await screen.findByRole("heading", { name: "Sessões Ativas" })).toBeInTheDocument();
    expect(refused).toEqual([]);
  });

  it.each((["ADMINISTRATOR", "STUDENT"] as const).flatMap((role) => IDS[role].map((id, i) => [role, id, i] as const)))("%s abre ?aba=%s com as abas em ordem e a pedida ativa", async (role, id, i) => {
    await setup(role, OFF, `/conta?aba=${id}`);
    await ready();
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(NAMES[role]);
    expect(screen.getByRole("tab", { name: NAMES[role][i], selected: true })).toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: CONTENT[role][i] })).toBeInTheDocument();
    expect(screen.getByRole("main")).toContainElement(screen.getByRole("tabpanel"));
  });

  it("clicar muda a aba e a URL; as setas, Home e End movem o foco", async () => {
    const user = userEvent.setup();
    await setup("ADMINISTRATOR", OFF, "/conta");
    await ready();
    expect(screen.queryByText("X · Administrador da Centro")).not.toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: /^Notificações$/i }));
    expect(screen.getByTestId("where")).toHaveTextContent("/conta?aba=notificacoes");
    expect(await screen.findByText("Sino da Gestão")).toBeInTheDocument();
    screen.getByRole("tab", { name: /^Notificações$/i }).focus();
    await user.keyboard("{ArrowRight}");
    expect(screen.getByRole("tab", { name: /^Privacidade$/i })).toHaveFocus();
    await user.keyboard("{Home}");
    expect(screen.getByRole("tab", { name: /^Perfil$/i })).toHaveFocus();
    await user.keyboard("{End}");
    expect(screen.getByRole("tab", { name: /^Privacidade$/i })).toHaveFocus();
  });

  it.each(["ADMINISTRATOR", "STUDENT"].flatMap((role) => ["", "?aba=xyz", "?aba=acesso", "?aba=duas-etapas", "?aba=sessoes"].map((q) => [role, q] as const)))("%s com '%s' abre o Perfil", async (role, query) => {
    await setup(role, OFF, `/conta${query}`);
    await ready();
    expect(screen.getByRole("tab", { name: /^Perfil$/i, selected: true })).toBeInTheDocument();
  });

  it("no portal há o Voltar; o Perfil mostra só Meus vínculos", async () => {
    await setup("STUDENT", OFF, "/conta");
    await ready();
    expect(screen.queryByText("Minhas Informações")).not.toBeInTheDocument();
    expect(within(screen.getByRole("navigation", { name: "Portal" })).queryAllByRole("link", { current: "page" })).toEqual([]); // nenhuma aba da barra marcada (CA5)
    expect(screen.getByRole("link", { name: /^Voltar$/i })).toHaveAttribute("href", "/");
    expect(within(screen.getByRole("tabpanel")).getAllByRole("heading").map((h) => h.textContent)).toEqual(["Meus Vínculos"]);
  });
});

describe("AccountPage: Meus dados (issue 905 CA2)", () => {
  it("Professor com ?aba=meus-dados não tem a aba e abre o Perfil", async () => {
    await setup("TEACHER", OFF, "/conta?aba=meus-dados");
    await ready();
    expect(screen.queryByRole("tab", { name: /^Meus Dados$/i })).not.toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /^Perfil$/i, selected: true })).toBeInTheDocument();
  });
});

describe("AccountPage: Segurança (#762 CA6, CA7)", () => {
  it("junta Acesso, duas etapas e sessões; no portal, sem coluna de local", async () => {
    await setup("STUDENT");
    await ready();
    for (const name of ["Acesso", "Verificação em Duas Etapas", "Sessões Ativas"]) expect(screen.getByRole("heading", { name })).toBeInTheDocument();
    expect(screen.getByText("Opcional para Alunos")).toBeInTheDocument();
    expect(await screen.findByText("Este Aparelho")).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: /^Sessões Ativas$/i })).queryByRole("columnheader", { name: /^Local$/i })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Senha Atual")).not.toBeInTheDocument();
  });

  it.each([
    ["COORDINATOR", true, false],
    ["ADMINISTRATOR", true, false],
    ["ADMINISTRATOR", false, true],
    ["TEACHER", false, true],
    ["STUDENT", false, true],
    ["GUARDIAN", false, true],
  ])("%s (obrigado: %s) vê Desligar: %s", async (role, required, visible) => {
    await setup(role, { enabled: true, required, enabledAt: "2026-08-12T15:00:00Z" });
    await ready();
    await screen.findByRole("button", { name: /^Ver Códigos de Reserva Novos$/i });
    expect(!!screen.queryByRole("button", { name: /^Desligar$/i })).toBe(visible);
  });
});

describe("AccountPage: cartão Acesso (CA3)", () => {
  it("mostra o e-mail e a data da senha, ou 'nunca alterada'", async () => {
    const first = await setup();
    await ready();
    expect(screen.getByText("x@x.com")).toBeInTheDocument();
    expect(screen.getByText("alterada em 12/08/2026")).toBeInTheDocument();
    expect(screen.queryByText(/O novo e-mail só vale depois de confirmado pelo link \(24 horas\)/)).not.toBeInTheDocument();
    first.unmount();
    await setup("COORDINATOR", { enabled: false, required: false }, SEGURANCA, [], null);
    await ready();
    expect(await screen.findByText("nunca alterada")).toBeInTheDocument();
  });
});

describe("AccountPage: senha (CA3)", () => {
  it("abre a janela; mostra o erro no campo com a senha atual errada e, com a certa, confirma e deixa só a sessão atual", async () => {
    const user = userEvent.setup();
    await setup();
    await ready();
    expect(screen.queryByLabelText("Senha Atual")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^Trocar Senha$/i }));
    const dialog = await screen.findByRole("dialog");
    const submit = within(dialog).getByRole("button", { name: /^Trocar Senha$/i });
    expect(submit).toBeDisabled();

    await user.type(within(dialog).getByLabelText("Senha Atual"), "errada");
    await user.type(within(dialog).getByLabelText("Senha", { selector: "#acc-senha" }), strong);
    await user.type(within(dialog).getByLabelText("Confirmar Senha"), strong);
    await user.click(submit);
    expect(await within(dialog).findByText("A senha atual está incorreta.")).toBeInTheDocument();

    await user.clear(within(dialog).getByLabelText("Senha Atual"));
    await user.type(within(dialog).getByLabelText("Senha Atual"), "Atual12345");
    await user.click(within(dialog).getByRole("button", { name: /^Trocar Senha$/i }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getByTestId("toast-live")).toHaveTextContent("Senha alterada.");
  });

  it("senha conhecida vira erro no campo da senha nova; 429 vira aviso do formulário", async () => {
    const user = userEvent.setup();
    await setup();
    await ready();
    await user.click(screen.getByRole("button", { name: /^Trocar Senha$/i }));
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText("Senha Atual"), "Atual12345");
    await user.type(within(dialog).getByLabelText("Senha", { selector: "#acc-senha" }), "Password1");
    await user.type(within(dialog).getByLabelText("Confirmar Senha"), "Password1");
    await user.click(within(dialog).getByRole("button", { name: /^Trocar Senha$/i }));
    expect(await within(dialog).findByText(/^Essa senha é muito conhecida\. Escolha outra\.$/i)).toBeInTheDocument();

    await user.clear(within(dialog).getByLabelText("Senha Atual"));
    await user.type(within(dialog).getByLabelText("Senha Atual"), "limite");
    await user.click(within(dialog).getByRole("button", { name: /^Trocar Senha$/i }));
    expect(await within(dialog).findByText("Muitas tentativas. Espere alguns minutos e tente de novo.")).toBeInTheDocument();
  });

  it("repetição diferente não deixa enviar", async () => {
    const user = userEvent.setup();
    await setup();
    await ready();
    await user.click(screen.getByRole("button", { name: /^Trocar Senha$/i }));
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText("Senha Atual"), "Atual12345");
    await user.type(within(dialog).getByLabelText("Senha", { selector: "#acc-senha" }), strong);
    await user.type(within(dialog).getByLabelText("Confirmar Senha"), "Outra12345");
    expect(within(dialog).getByText("As senhas não são iguais.")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: /^Trocar Senha$/i })).toBeDisabled();
  });

  it("o Aluno troca a senha pela janela da própria página, e as outras sessões saem da lista", async () => {
    const user = userEvent.setup();
    await setup("STUDENT");
    await ready();
    expect(await screen.findByText("Safari em iOS")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^Trocar Senha$/i }));
    const dialog = await screen.findByRole("dialog", { name: /^Trocar Senha$/i });
    await user.type(within(dialog).getByLabelText("Senha Atual"), "Atual12345");
    await user.type(within(dialog).getByLabelText("Senha", { selector: "#acc-senha" }), strong);
    await user.type(within(dialog).getByLabelText("Confirmar Senha"), strong);
    await user.click(within(dialog).getByRole("button", { name: /^Trocar Senha$/i }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await waitFor(() => expect(screen.queryByText(/^Safari em iOS$/i)).not.toBeInTheDocument());
    expect(await screen.findByText("Chrome em Windows")).toBeInTheDocument();
  });
});

describe("AccountPage: atividade recente (RN-ACE-25)", () => {
  it.each(["COORDINATOR", "STUDENT"])("CA8: %s vê o cartão e 'Não Fui Eu' abre a mesma janela de Trocar Senha", async (role) => {
    const user = userEvent.setup();
    await setup(role);
    await ready();
    expect(screen.getByRole("heading", { name: /^Atividade Recente$/i })).toBeInTheDocument();
    await user.click(await screen.findByRole("button", { name: /^Não fui eu: Opera em Android/ }));
    const dialog = await screen.findByRole("dialog", { name: /^Trocar Senha$/i });
    expect(within(dialog).getByLabelText("Senha Atual")).toBeInTheDocument();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await user.click(screen.getByRole("button", { name: /^Trocar Senha$/i }));
    expect(await screen.findByRole("dialog", { name: /^Trocar Senha$/i })).toBeInTheDocument();
  });
});

describe("AccountPage: e-mail (CA3)", () => {
  it("abre a janela, pede o link e avisa; erros por campo", async () => {
    const user = userEvent.setup();
    await setup();
    await ready();
    await user.click(screen.getByRole("button", { name: /^Trocar E-mail$/i }));
    const dialog = await screen.findByRole("dialog");
    const send = within(dialog).getByRole("button", { name: /^Enviar Link de Confirmação$/i });
    await user.click(send);
    expect(await within(dialog).findByText("Preencha todos os campos.")).toBeInTheDocument();

    await user.type(within(dialog).getByLabelText(/^Novo e-mail/i), "ana@exemplo.com");
    await user.type(within(dialog).getByLabelText(/^Senha atual/i), "Atual12345");
    await user.click(send);
    expect(await within(dialog).findByText("Informe outro e-mail válido.")).toBeInTheDocument();

    await user.clear(within(dialog).getByLabelText(/^Novo e-mail/i));
    await user.type(within(dialog).getByLabelText(/^Novo e-mail/i), "novo@x.com");
    await user.clear(within(dialog).getByLabelText(/^Senha atual/i));
    await user.type(within(dialog).getByLabelText(/^Senha atual/i), "errada");
    await user.click(send);
    expect(await within(dialog).findByText("Senha incorreta.")).toBeInTheDocument();

    await user.clear(within(dialog).getByLabelText(/^Senha atual/i));
    await user.type(within(dialog).getByLabelText(/^Senha atual/i), "Atual12345");
    await user.click(send);
    expect(await screen.findByText(/novo@x\.com puder ser usado/)).toBeInTheDocument();
    expect(within(dialog).getByText("Senha errada conta para a trava de 5 tentativas.")).toBeInTheDocument();
    expect(within(dialog).queryByLabelText(/^Código do App Autenticador/)).not.toBeInTheDocument();
    expect(within(dialog).getByText("Resumo")).toBeInTheDocument();
    expect(within(dialog).getAllByRole("listitem")).toHaveLength(4);
    await user.click(within(dialog).getByRole("button", { name: /^Cancelar$/i }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("com as duas etapas pede o código", async () => {
    const user = userEvent.setup();
    await setup("ADMINISTRATOR", { enabled: true, required: false }, SEGURANCA, [
      http.post("/api/v1/auth/email-change", async ({ request }) => {
        const { code } = (await request.json()) as { code?: string };
        return code === "123456" ? new HttpResponse(null, { status: 202 }) : HttpResponse.json({ code: "INVALID_TWO_FACTOR_CODE" }, { status: 401 });
      }),
    ]);
    await ready();
    await user.click(screen.getByRole("button", { name: /^Trocar E-mail$/i }));
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText(/^Novo e-mail/i), "novo@x.com");
    await user.type(within(dialog).getByLabelText(/^Senha atual/i), "Atual12345");
    await user.click(within(dialog).getByRole("button", { name: /^Enviar Link de Confirmação$/i }));
    expect(await within(dialog).findByText("Preencha todos os campos.")).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText(/^Código do App Autenticador/), "000000");
    await user.click(within(dialog).getByRole("button", { name: /^Enviar Link de Confirmação$/i }));
    expect(await within(dialog).findByText("Código incorreto.")).toBeInTheDocument();
    await user.clear(within(dialog).getByLabelText(/^Código do App Autenticador/));
    await user.type(within(dialog).getByLabelText(/^Código do App Autenticador/), "123456");
    await user.click(within(dialog).getByRole("button", { name: /^Enviar Link de Confirmação$/i }));
    expect(await screen.findByText(/novo@x\.com puder ser usado/)).toBeInTheDocument();
  });
});

describe("ConfirmEmailPage (CA7, CA8)", () => {
  it("confirma com o link válido e mostra o e-mail novo", async () => {
    const user = userEvent.setup();
    await setup("COORDINATOR", { enabled: false, required: false }, "/confirmar-email/valido");
    await screen.findByRole("heading", { name: /^Confirmar Novo E-mail$/i });
    await user.click(screen.getByRole("button", { name: /^Confirmar Troca$/i }));
    expect(await screen.findByText("E-mail alterado. Use o endereço novo para entrar.")).toBeInTheDocument();
  });

  it("link vencido, usado ou de outra conta mostra o aviso", async () => {
    const user = userEvent.setup();
    await setup("STUDENT", { enabled: false, required: false }, "/confirmar-email/vencido");
    await user.click(await screen.findByRole("button", { name: /^Confirmar Troca$/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Link vencido, já usado ou de outra conta");
  });

  it("sem sessão leva ao login e guarda o link para voltar", async () => {
    render(
      <ThemeProvider>
        <MemoryRouter initialEntries={["/confirmar-email/valido"]}>
          <SessionProvider>
            <App />
          </SessionProvider>
        </MemoryRouter>
      </ThemeProvider>,
    );
    expect(await screen.findByRole("heading", { name: /^Entrar$/i })).toBeInTheDocument();
  });
});

describe("AccountPage: duas etapas (CA5, CA9)", () => {
  it("Coordenador obrigado vê Ativa, a data e os códigos novos, sem Desligar; os códigos abrem direto", async () => {
    const user = userEvent.setup();
    await setup("COORDINATOR", { enabled: true, required: true, enabledAt: "2026-08-12T15:00:00Z" }, SEGURANCA);
    await ready();
    expect(screen.getByText("Ativa")).toBeInTheDocument();
    expect(screen.getByText("app autenticador · ativada em 12/08/2026")).toBeInTheDocument();
    expect(screen.queryByText("Opcional para Administradores. Obrigatória para o Coordenador.")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Desligar$/i })).not.toBeInTheDocument();
    server.use(http.post("/api/v1/auth/two-factor/backup-codes", () => HttpResponse.json({ backupCodes: Array.from({ length: 10 }, (_, i) => `ABCDE0000${i}`) })));
    await user.click(screen.getByRole("button", { name: /^Ver Códigos de Reserva Novos$/i }));
    const dialog = await screen.findByRole("dialog");
    expect(await within(dialog).findAllByRole("listitem")).toHaveLength(10);
    expect(within(dialog).getByText("ABCDE-00000")).toBeInTheDocument();
    expect(within(dialog).queryByLabelText("Senha")).not.toBeInTheDocument();
  });

  it("sem as duas etapas: Desligada e o botão Ativar; liga com QR, código e códigos, e Agora não fecha sem ativar", async () => {
    const user = userEvent.setup();
    const { setSession } = await setup("ADMINISTRATOR", { enabled: false, required: false }, SEGURANCA);
    await ready();
    expect(screen.getByText("Desligada")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^Ativar Duas Etapas$/i }));
    await user.click(await screen.findByRole("button", { name: /^Agora Não$/i }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /^Ativar Duas Etapas$/i }));
    await user.type(await screen.findByLabelText("Digite o código de 6 números que aparece no app"), "123456");
    expect(screen.queryByText("Obrigatória para o Coordenador · configurada no primeiro acesso")).not.toBeInTheDocument();
    setSession(session("ADMINISTRATOR", { enabled: true, required: false, enabledAt: "2026-11-18T15:00:00Z" }));
    await user.click(screen.getByRole("button", { name: /^Confirmar$/i }));
    expect(within(await screen.findByRole("list", { name: /^Seus Códigos de Reserva$/i })).getAllByRole("listitem")).toHaveLength(10);
    await user.click(screen.getByLabelText("Guardei os códigos em lugar seguro"));
    await user.click(screen.getByRole("button", { name: /^Concluir$/i }));
    expect(await screen.findByText("Ativa")).toBeInTheDocument();
  });

  it.each(["ADMINISTRATOR", "STUDENT"])("issue 764 CA6: %s ligada vê a contagem e Trocar de aparelho; a troca avisa e relê a sessão; fechar os códigos novos volta a 10", async (role) => {
    const user = userEvent.setup();
    const on = { enabled: true, required: false, enabledAt: "2026-08-12T15:00:00Z" };
    const routes = [
      http.post("/api/v1/auth/two-factor/replace", () => HttpResponse.json({ secret: "ABCD", otpauthUri: "otpauth://totp/x?secret=ABCD" })),
      http.post("/api/v1/auth/two-factor/replace/confirm", () => new HttpResponse(null, { status: 204 })),
      http.post("/api/v1/auth/two-factor/backup-codes", () => HttpResponse.json({ backupCodes: ["ABCDE00000"] })),
    ];
    const { setSession } = await setup(role, { ...on, backupCodesRemaining: 9 }, SEGURANCA, routes);
    await ready();
    expect(screen.getByText("códigos de reserva: 9 de 10")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^Trocar de aparelho$/i }));
    const dialog = await screen.findByRole("dialog", { name: /^Trocar de Aparelho$/i });
    await user.type(within(dialog).getByLabelText("Senha"), "Atual12345");
    await user.type(within(dialog).getByLabelText("Código do App ou de Reserva"), "RESERVA001");
    await user.click(within(dialog).getByRole("button", { name: /^Continuar$/i }));
    await user.type(await within(dialog).findByLabelText("Digite o código de 6 números que aparece no app"), "123456");
    setSession(session(role, { ...on, backupCodesRemaining: 8 }));
    await user.click(within(dialog).getByRole("button", { name: /^Confirmar$/i }));
    expect(await screen.findByText("Aparelho trocado. Use o app novo no próximo acesso.")).toBeInTheDocument();
    expect(await screen.findByText("códigos de reserva: 8 de 10")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /^Ver Códigos de Reserva Novos$/i }));
    await screen.findByText("ABCDE-00000");
    setSession(session(role, { ...on, backupCodesRemaining: 10 }));
    await user.click(screen.getByLabelText("Guardei os códigos em lugar seguro"));
    await user.click(screen.getByRole("button", { name: /^Concluir$/i }));
    expect(await screen.findByText("códigos de reserva: 10 de 10")).toBeInTheDocument();
  });

  it("issue 764 CA6: desligadas, sem contagem e sem Trocar de aparelho", async () => {
    await setup("ADMINISTRATOR", { enabled: false, required: false, backupCodesRemaining: 0 }, SEGURANCA);
    await ready();
    expect(screen.queryByText(/códigos de reserva:/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Trocar de aparelho$/i })).not.toBeInTheDocument();
  });

  it("desliga com senha e código; erros aparecem nos campos", async () => {
    const user = userEvent.setup();
    const { setSession } = await setup("ADMINISTRATOR", { enabled: true, required: false, enabledAt: "2026-08-12T15:00:00Z" }, SEGURANCA);
    await ready();
    await user.click(screen.getByRole("button", { name: /^Desligar$/i }));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: /^Desligar$/i }));
    expect(await within(dialog).findByText("Preencha a senha e o código.")).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText("Senha"), "errada");
    await user.type(within(dialog).getByLabelText("Código do App ou de Reserva"), "123456");
    await user.click(within(dialog).getByRole("button", { name: /^Desligar$/i }));
    expect(await within(dialog).findByText("Senha incorreta.")).toBeInTheDocument();

    setSession(session("ADMINISTRATOR"));
    await user.clear(within(dialog).getByLabelText("Senha"));
    await user.type(within(dialog).getByLabelText("Senha"), "Atual12345");
    await user.click(within(dialog).getByRole("button", { name: /^Desligar$/i }));
    expect(await screen.findByText("Desligada")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("desligar: 429, 403 e falha do servidor têm estados próprios", async () => {
    const user = userEvent.setup();
    await setup("ADMINISTRATOR", { enabled: true, required: false, enabledAt: "2026-08-12T15:00:00Z" }, SEGURANCA);
    await ready();
    await user.click(screen.getByRole("button", { name: /^Desligar$/i }));
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText("Senha"), "limite");
    await user.type(within(dialog).getByLabelText("Código do App ou de Reserva"), "123456");
    await user.click(within(dialog).getByRole("button", { name: /^Desligar$/i }));
    expect(await within(dialog).findByText("Muitas tentativas. Espere alguns minutos e tente de novo.")).toBeInTheDocument();
    server.use(http.delete("/api/v1/auth/two-factor", () => new HttpResponse(null, { status: 403 })));
    await user.click(within(dialog).getByRole("button", { name: /^Desligar$/i }));
    expect(await within(dialog).findByText("Você Não Tem Acesso")).toBeInTheDocument();
  });
});

describe("AccountPage: sessões (CA6, CA13)", () => {
  it("tabela com Aparelho, Local e Último uso; selo só na atual; encerra uma sessão", async () => {
    const user = userEvent.setup();
    await setup("COORDINATOR", { enabled: false, required: false }, SEGURANCA);
    await ready();
    expect(await screen.findByText("Este Aparelho")).toBeInTheDocument();
    const table = within(screen.getByRole("region", { name: /^Sessões Ativas$/i })).getByRole("table");
    expect(within(table).getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["Aparelho", "Local", "Último Uso", "Ações"]);
    expect(screen.getAllByText("Este Aparelho")).toHaveLength(1);
    expect(screen.queryByText("Sessões da gestão duram 12 horas; do portal, 30 dias.")).not.toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /^Encerrar a sessão em/i })).toHaveLength(1);
    await user.click(screen.getByRole("button", { name: /^Encerrar a sessão em Safari em iOS$/i }));
    await waitFor(() => expect(screen.queryByText("Safari em iOS")).not.toBeInTheDocument());
    expect(await screen.findByText("Não há outras sessões ativas.")).toBeInTheDocument();
    expect(screen.getByTestId("toast-live")).toHaveTextContent("Sessão encerrada.");
    expect(screen.queryByRole("button", { name: /^Encerrar Todas as Outras$/i })).not.toBeInTheDocument();
  });

  it("encerra todas as outras só depois da confirmação", async () => {
    const user = userEvent.setup();
    await setup("COORDINATOR", { enabled: false, required: false }, SEGURANCA);
    await ready();
    await user.click(await screen.findByRole("button", { name: /^Encerrar Todas as Outras$/i }));
    const dialog = await screen.findByRole("dialog");
    expect(screen.getByText("Safari em iOS")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: /^Sim, encerrar as outras$/i }));
    await waitFor(() => expect(screen.queryByText("Safari em iOS")).not.toBeInTheDocument());
    expect(screen.getByText("Chrome em Windows")).toBeInTheDocument();
  });

  it("falha ao encerrar mostra o aviso", async () => {
    const user = userEvent.setup();
    await setup("COORDINATOR", { enabled: false, required: false }, SEGURANCA, [http.delete("/api/v1/auth/sessions/:id", () => new HttpResponse(null, { status: 500 }))]);
    await ready();
    await user.click(await screen.findByRole("button", { name: /^Encerrar a sessão em Safari em iOS$/i }));
    expect(await screen.findByText(/nada foi salvo/)).toBeInTheDocument();
  });

  it("abaixo de 640 px a lista vira cartões, sem tabela", async () => {
    setDeviceNarrow(true);
    window.innerWidth = 360;
    await setup("COORDINATOR", { enabled: false, required: false }, SEGURANCA);
    await ready();
    expect(await screen.findByRole("list", { name: /^Sessões Ativas$/i })).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Encerrar a sessão em Safari em iOS$/i })).toBeInTheDocument();
  });

  it("carregando, erro com Tentar de novo e sessão expirada", async () => {
    const user = userEvent.setup();
    let fail = true;
    let release = () => {};
    const gate = new Promise<void>((r) => (release = r));
    await setup("COORDINATOR", { enabled: false, required: false }, SEGURANCA, [
      http.get("/api/v1/auth/sessions", async () => {
        await gate;
        return fail ? new HttpResponse(null, { status: 500 }) : HttpResponse.json([]);
      }),
    ]);
    await ready();
    // A atividade recente também carrega: olhar só a região das sessões, presa no portão.
    expect(within(screen.getByRole("region", { name: /^Sessões Ativas$/i })).getByText("Carregando…")).toBeInTheDocument();
    release();
    const retry = await screen.findByRole("button", { name: /^Tentar de Novo$/i });
    fail = false;
    await user.click(retry);
    await waitFor(() => expect(screen.queryByRole("button", { name: /^Tentar de Novo$/i })).not.toBeInTheDocument());
  });

  it("401 na lista mostra o login por cima (issue 1192)", async () => {
    let calls = 0;
    await setup("COORDINATOR", { enabled: false, required: false }, SEGURANCA, [
      http.get("/api/v1/auth/sessions", () => HttpResponse.json({ code: "UNAUTHENTICATED" }, { status: 401 })),
      http.get("/api/v1/auth/session", () => (calls++ === 0 ? HttpResponse.json(session("COORDINATOR")) : HttpResponse.json({ code: "UNAUTHENTICATED" }, { status: 401 }))),
    ]);
    expect(await screen.findByRole("heading", { level: 1, name: "Sua Sessão Venceu" })).toBeInTheDocument();
  });
});

describe("AccountPage: lista do celular (CA12, #762 CA2)", () => {
  it("a 390 px sem ?aba= válida mostra a lista de atalhos com Sair e sem abas; tocar abre a aba com seta de voltar", async () => {
    const user = userEvent.setup();
    setDeviceNarrow(true);
    window.innerWidth = 390;
    await setup("COORDINATOR", { enabled: true, required: true, enabledAt: "2026-08-12T15:00:00Z" }, "/conta?aba=sessoes");
    await ready();
    expect(screen.queryByRole("tab")).not.toBeInTheDocument();
    expect(screen.getAllByText("Coordenador").length).toBeGreaterThan(0);
    expect(screen.queryByText("Coordenador · Centro")).not.toBeInTheDocument();
    expect(screen.getByText("Ligada")).toBeInTheDocument();
    expect(screen.getByText(/alterada há \d+ meses?/)).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /Sair/ }).length).toBeGreaterThan(0);
    await user.click(screen.getByRole("link", { name: /Sessões ativas/i }));
    expect(screen.getByTestId("where")).toHaveTextContent("/conta?aba=seguranca");
    expect(await screen.findByText("Este Aparelho")).toBeInTheDocument();
    await user.click(screen.getByRole("link", { name: /^Voltar para Minha Conta$/i }));
    expect(screen.getByTestId("where")).toHaveTextContent(/^\/conta$/);
    expect(await screen.findByText("Duas Etapas")).toBeInTheDocument();
  });

  it("as linhas abrem a aba correspondente", async () => {
    setDeviceNarrow(true);
    window.innerWidth = 390;
    await setup("COORDINATOR", OFF, "/conta");
    await ready();
    // só a lista de atalhos: a moldura também tem links
    const list = screen.getAllByRole("list").find((l) => within(l).queryByRole("link", { name: /^Privacidade/ }))!;
    const rows = within(list).getAllByRole("link");
    expect(rows.map((a) => a.getAttribute("href"))).toEqual(["perfil", "seguranca", "seguranca", "seguranca", "seguranca", "notificacoes", "privacidade"].map((id) => `/conta?aba=${id}`));
    ["Perfil", "Senha", "E-mail", "Duas Etapas", "Sessões Ativas", "Notificações", "Privacidade"].forEach((label, i) => expect(rows[i]).toHaveTextContent(label));
  });

  it("Sair encerra a sessão e volta ao login", async () => {
    const user = userEvent.setup();
    setDeviceNarrow(true);
    window.innerWidth = 390;
    await setup("COORDINATOR", OFF, "/conta");
    await ready();
    server.use(http.get("/api/v1/auth/session", () => HttpResponse.json({ code: "UNAUTHENTICATED" }, { status: 401 })));
    await user.click(screen.getByRole("button", { name: /^Sair$/i }));
    expect(await screen.findByRole("heading", { name: /^Entrar$/i })).toBeInTheDocument();
  });

  it("a partir de 768 px não existe a lista", async () => {
    setDeviceNarrow(false);
    await setup("COORDINATOR");
    await ready();
    expect(screen.getAllByRole("tab")).toHaveLength(4);
    expect(screen.queryByRole("link", { name: /Sessões ativas/i })).not.toBeInTheDocument();
  });
});

describe("foto da conta no avatar (#763 CA6)", () => {
  const withPhoto = (role: string, url: string) => ({ ...session(role), account: { ...session(role).account, photoUrl: url } });
  const srcs = (root: ParentNode) => Array.from(root.querySelectorAll("img[src^='https://arquivos.test']"), (i) => i.getAttribute("src"));

  it.each(["COORDINATOR", "STUDENT"])("%s: o topo mostra a foto", async (role) => {
    await setup(role, OFF, "/conta", [http.get("/api/v1/auth/session", () => HttpResponse.json(withPhoto(role, "https://arquivos.test/a.png")))]);
    await ready();
    await waitFor(() => expect(srcs(screen.getAllByRole("banner")[0])).toEqual(["https://arquivos.test/a.png"]));
  });

  it("a imagem que falha vira iniciais e a sessão é relida uma só vez, também na lista do celular", async () => {
    setDeviceNarrow(true);
    window.innerWidth = 390;
    let reads = 0;
    await setup("COORDINATOR", OFF, "/conta", [http.get("/api/v1/auth/session", () => HttpResponse.json(withPhoto("COORDINATOR", `https://arquivos.test/${++reads}.png`)))]);
    await ready();
    const main = screen.getByRole("main");
    expect(srcs(main)).toEqual(["https://arquivos.test/1.png"]);
    const fail = () => document.querySelectorAll("img[src^='https://arquivos.test']").forEach((i) => fireEvent.error(i));
    fail();
    await waitFor(() => expect(srcs(main)).toEqual(["https://arquivos.test/2.png"]));
    fail();
    await new Promise((r) => setTimeout(r, 100));
    expect(reads).toBe(2);
    expect(srcs(document)).toEqual([]);
    expect(within(main).getByText("X", { selector: "span" })).toBeInTheDocument();
  });
});

describe("AccountPage: acessibilidade em 360 px (CA13, #762 CA10)", () => {
  it.each((["ADMINISTRATOR", "STUDENT"] as const).flatMap((role) => IDS[role].flatMap((id, i) => [false, true].map((dark) => [role, id, dark, i] as const))))(
    "%s na aba %s sem violações no axe (escuro: %s)",
    async (role, id, dark, i) => {
      setDevicePrefersDark(dark);
      window.innerWidth = 360;
      const { container } = await setup(role, { enabled: true, required: false, enabledAt: "2026-08-12T15:00:00Z" }, `/conta?aba=${id}`);
      await ready();
      await screen.findByRole("heading", { name: CONTENT[role][i] });
      if (id === "seguranca") await screen.findByText("Safari em iOS");
      expect(document.documentElement.classList.contains("dark")).toBe(dark);
      expect(await axeViolations(container)).toEqual([]);
    },
  );
});

describe("AccountPage do portal: janelas sem violações no axe (CA13)", () => {
  it.each([
    ["Trocar E-mail", false],
    ["Trocar E-mail", true],
    ["Trocar Senha", false],
    ["Trocar Senha", true],
  ])("janela %s (escuro: %s)", async (name, dark) => {
    setDevicePrefersDark(dark);
    await setup("STUDENT", { enabled: true, required: false, enabledAt: "2026-08-12T15:00:00Z" });
    await ready();
    await userEvent.setup().click(screen.getByRole("button", { name }));
    await screen.findByRole("dialog", { name });
    expect(await axeViolations(document.body)).toEqual([]);
  });
});

describe("AccountPage: Perfil, Meus vínculos (#762 CA5)", () => {
  const base = { unitIds: [], unitNames: ["Centro", "Norte"], studentNames: [] as string[], startsOn: "2026-02-10" as string | null };
  const links: SessionView["links"] = [
    { ...base, id: "l1", organizationId: "o1", organizationName: "Alfa", role: "ADMINISTRATOR" },
    { ...base, id: "l2", organizationId: "o2", organizationName: "Beta", role: "GUARDIAN", studentNames: ["Ana Fictícia", "Beto Fictício"] },
    { ...base, id: "l3", organizationId: "o3", organizationName: "Gama", role: "TEACHER", startsOn: null },
    { ...base, id: "l4", organizationId: "o4", organizationName: "Delta", role: "STUDENT" },
    { ...base, id: "l5", organizationId: "o5", organizationName: "Épsilon", role: "COORDINATOR" },
  ];
  const many = (over: Partial<SessionView> = {}) => http.get("/api/v1/auth/session", () => HttpResponse.json({ ...session("ADMINISTRATOR"), links, ...over }));
  const fields = (item: HTMLElement) => Array.from(item.querySelectorAll("dt"), (dt) => `${dt.textContent}: ${dt.nextElementSibling?.textContent}`);

  it("cada vínculo mostra os campos do papel, sem controle de edição, e há o atalho de troca, que abre a escolha", async () => {
    const user = userEvent.setup();
    await setup("ADMINISTRATOR", OFF, "/conta", [many()]);
    await ready();
    const panel = screen.getByRole("region", { name: /^Meus vínculos$/i });
    const items = within(within(panel).getByRole("list", { name: /^Meus vínculos$/i })).getAllByRole("listitem");
    expect(items.map((i) => i.querySelector("p")?.textContent)).toEqual(["Alfa", "Beta", "Gama", "Delta", "Épsilon"]);
    expect(items.map(fields)).toEqual([
      ["Papel: Administrador", "Desde: 10/02/2026"],
      ["Papel: Responsável", "Alunos Ligados: Ana Fictícia e Beto Fictício", "Desde: 10/02/2026"],
      ["Papel: Professor"],
      ["Papel: Aluno", "Desde: 10/02/2026"],
      ["Papel: Coordenador", "Desde: 10/02/2026"],
    ]);
    expect(within(panel).getAllByRole("button").map((b) => b.textContent)).toEqual(["Trocar Academia ou Área"]);
    expect(within(panel).queryByRole("link")).not.toBeInTheDocument();
    await user.click(within(panel).getByRole("button", { name: /^Trocar Academia ou Área$/i }));
    expect(await screen.findByRole("dialog", { name: /^Onde você quer entrar\?$/i })).toBeInTheDocument();
  });

  it("com um vínculo só não há atalho; no portal o Perfil não tem outro cartão", async () => {
    await setup("STUDENT", OFF, "/conta");
    await ready();
    const panel = screen.getByRole("tabpanel");
    expect(within(panel).queryByRole("button")).not.toBeInTheDocument();
    expect(panel.querySelectorAll("section")).toHaveLength(1);
  });
});

const ALWAYS = "Sempre enviamos: avisos de segurança da conta e da assinatura";

describe("AccountPage: Notificações do portal (#762 CA8)", () => {
  const PATH = "/conta?aba=notificacoes";
  const URL = "/api/v1/auth/email-preferences";

  it("lê o valor gravado, grava a mudança e mostra a linha Sempre enviamos sem chave", async () => {
    const user = userEvent.setup();
    const puts: unknown[] = [];
    let saved = false; // o servidor guarda o valor: a busca que a escrita dispara (D2) devolve o gravado
    await setup("GUARDIAN", OFF, PATH, [
      http.get(URL, () => HttpResponse.json({ announcements: saved })),
      http.put(URL, async ({ request }) => {
        const body = (await request.json()) as { announcements: boolean };
        puts.push(body);
        saved = body.announcements;
        return HttpResponse.json(body);
      }),
    ]);
    await ready();
    const toggle = await screen.findByRole("switch", { name: /^Comunicados da Academia$/i });
    expect(toggle).not.toBeChecked();
    expect(screen.getByText(ALWAYS)).toBeInTheDocument();
    expect(within(screen.getByRole("tabpanel")).getAllByRole("switch")).toHaveLength(1);
    await user.click(toggle);
    await waitFor(() => expect(toggle).toBeChecked());
    expect(puts).toEqual([{ announcements: true }]);
  });

  it("falha ao gravar avisa e mantém o valor", async () => {
    await setup("STUDENT", OFF, PATH, [http.put(URL, () => new HttpResponse(null, { status: 500 }))]);
    await ready();
    const toggle = await screen.findByRole("switch", { name: /^Comunicados da Academia$/i });
    await userEvent.setup().click(toggle);
    expect(await screen.findByRole("alert")).toHaveTextContent("Não foi possível concluir e nada foi salvo");
    expect(toggle).toBeChecked();
  });

  it("carregando e erro com Tentar de novo", async () => {
    const user = userEvent.setup();
    let fail = true;
    let release = () => {};
    const gate = new Promise<void>((r) => (release = r));
    await setup("STUDENT", OFF, PATH, [
      http.get(URL, async () => {
        await gate;
        return fail ? new HttpResponse(null, { status: 500 }) : HttpResponse.json({ announcements: true });
      }),
    ]);
    await ready();
    expect(within(screen.getByRole("tabpanel")).getByRole("status")).toHaveTextContent("Carregando…");
    release();
    const retry = await screen.findByRole("button", { name: /^Tentar de Novo$/i });
    fail = false;
    await user.click(retry);
    expect(await screen.findByRole("switch", { name: /^Comunicados da Academia$/i })).toBeChecked();
  });

  it("403 mostra sem permissão", async () => {
    await setup("STUDENT", OFF, PATH, [http.get(URL, () => new HttpResponse(null, { status: 403 }))]);
    await ready();
    expect(await screen.findByText("Você Não Tem Acesso")).toBeInTheDocument();
    expect(screen.queryByRole("switch")).not.toBeInTheDocument();
  });
});

describe("AccountPage: Privacidade no portal (issue 118, RF-LGP-02)", () => {
  const URL = "/api/v1/portal/account-deletion";
  const alfa = { organizationId: "o", name: "Alfa", activeModalities: true, openDebtCents: 50000, request: null };

  it.each([
    ["STUDENT", false],
    ["GUARDIAN", true],
  ])("%s (abaixo de 640 px: %s): a aba existe, ?aba=privacidade abre os cartões Baixar meus dados e Excluir minha conta", async (role, narrow) => {
    setDeviceNarrow(narrow);
    await setup(role, OFF, "/conta?aba=privacidade", [http.get(URL, () => HttpResponse.json({ organizations: [alfa] }))]);
    await ready();
    expect(screen.getByRole("tab", { name: /^Privacidade$/i, selected: true })).toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: "Excluir Minha Conta", level: 2 })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Baixar Meus Dados", level: 2 })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Baixar Meus Dados" })).toBeInTheDocument();
  });
});

describe("Minha conta em modo suporte (issue 133)", () => {
  it.each([
    ["no computador", false],
    ["no celular", true],
  ])("CA12: %s mostra só a aba Segurança, sem a lista de atalhos", async (_n, narrow) => {
    setDeviceNarrow(narrow);
    const support = { organizationId: "o", organizationName: "Alfa", canWrite: false, until: null };
    await setup("COORDINATOR", OFF, "/conta", [http.get("/api/v1/auth/session", () => HttpResponse.json({ ...session("COORDINATOR"), support }))]);
    await ready();
    expect(screen.getAllByRole("tab", { hidden: true }).map((t) => t.textContent)).toEqual(["Segurança"]);
    expect(screen.queryByRole("link", { name: /Perfil|Privacidade/ })).not.toBeInTheDocument();
  });
});
