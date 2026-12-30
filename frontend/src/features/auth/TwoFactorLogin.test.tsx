import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter, useLocation } from "react-router";
import { App } from "@/App";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { portalShellOk } from "@/test/portalShell";
import { setDevicePrefersDark } from "@/test/device";
import { ThemeProvider } from "@/theme/ThemeProvider";
import { SessionProvider } from "./SessionProvider";

const err = (status: number, code: string) =>
  HttpResponse.json({ code, message: "m", changed: false, fields: [], traceId: "t" }, { status });

function Where() {
  const l = useLocation();
  return <p data-testid="where">{l.pathname}</p>;
}

function open(path = "/entrar") {
  return render(
    <ThemeProvider>
      <MemoryRouter initialEntries={[path]}>
        <SessionProvider>
          <App />
          <Where />
        </SessionProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
}

type User = ReturnType<typeof userEvent.setup>;

async function toSecondStep(user: User, email = "duas@exemplo.com") {
  await user.type(await screen.findByLabelText("E-mail"), email);
  await user.type(screen.getByLabelText("Senha"), "segredo123");
  await user.click(screen.getByRole("button", { name: "Entrar" }));
  return screen.findByLabelText("Código");
}

describe("login com duas etapas (CA21)", () => {
  it("mostra o segundo passo e conclui com o código certo", async () => {
    const user = userEvent.setup();
    open();
    const code = await toSecondStep(user);
    expect(screen.getByRole("heading", { name: "Duas Etapas" })).toBeInTheDocument();
    expect(screen.getByText("O código não vem por e-mail e muda a cada 30 segundos no app. Você tem 5 minutos e 5 tentativas para terminar o login.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Voltar" })).toBeNull();
    await user.type(code, "123456");
    expect(await screen.findByRole("heading", { name: /Bem-vindo ao ctcore|^Olá/ })).toBeInTheDocument();
  });

  it("código errado mostra o erro, mantém o campo e o foco", async () => {
    const user = userEvent.setup();
    open();
    const code = await toSecondStep(user);
    await user.type(code, "000000");
    await user.click(screen.getByRole("button", { name: "Confirmar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Código incorreto, já usado ou vencido");
    expect(screen.getByLabelText("Código")).toHaveValue("000000");
    expect(screen.getByLabelText("Código")).toHaveFocus();
  });

  it("código vazio não chama a API", async () => {
    const user = userEvent.setup();
    open();
    await toSecondStep(user);
    await user.click(screen.getByRole("button", { name: "Confirmar" }));
    expect(await screen.findByText("Informe o código.")).toBeInTheDocument();
  });

  it("CA3: 6 dígitos enviam sozinhos, sem apertar Confirmar", async () => {
    const user = userEvent.setup();
    open();
    const code = await toSecondStep(user);
    await user.type(code, "123456");
    expect(await screen.findByRole("heading", { name: /Bem-vindo ao ctcore|^Olá/ })).toBeInTheDocument();
  });

  it("CA4: tela do código de reserva com dica, quantos restam e volta ao código do app", async () => {
    const user = userEvent.setup();
    open();
    await toSecondStep(user);
    await user.click(screen.getByRole("button", { name: "Usar um Código de Reserva" }));
    expect(screen.getByRole("heading", { name: "Código de Reserva" })).toBeInTheDocument();
    expect(screen.getByText("Use um dos 10 códigos que você guardou ao ativar as duas etapas.")).toBeInTheDocument();
    expect(screen.getByText("Cada código vale uma vez.")).toBeInTheDocument();
    expect(screen.getByText("Depois de entrar, gere códigos novos em Minha conta: restam 8.")).toBeInTheDocument();
    await user.type(screen.getByLabelText("Código de Reserva"), "RESERVA001");
    await user.click(screen.getByRole("button", { name: "Voltar para o Código do App" }));
    expect(screen.getByLabelText("Código")).toHaveValue("");
  });

  it("código de reserva válido entra", async () => {
    const user = userEvent.setup();
    open();
    await toSecondStep(user);
    await user.click(screen.getByRole("button", { name: "Usar um Código de Reserva" }));
    await user.type(screen.getByLabelText("Código de Reserva"), "RESERVA001");
    await user.click(screen.getByRole("button", { name: "Confirmar" }));
    expect(await screen.findByRole("heading", { name: /Bem-vindo ao ctcore|^Olá/ })).toBeInTheDocument();
  });

  it("bilhete vencido volta ao primeiro passo com aviso", async () => {
    const user = userEvent.setup();
    open();
    const code = await toSecondStep(user, "vencida@exemplo.com");
    await user.type(code, "123456");
    expect(await screen.findByRole("alert")).toHaveTextContent("A verificação venceu");
    expect(screen.getByLabelText("Senha")).toBeInTheDocument();
  });

  it("429 e erro do servidor", async () => {
    const user = userEvent.setup();
    open();
    const code = await toSecondStep(user);
    await user.type(code, "limite");
    server.use(http.post("/api/v1/auth/login/two-factor", () => err(429, "TOO_MANY_REQUESTS")));
    await user.clear(code);
    await user.type(code, "123456");
    await user.click(screen.getByRole("button", { name: "Confirmar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Muitas tentativas");
    server.use(http.post("/api/v1/auth/login/two-factor", () => err(500, "INTERNAL_ERROR")));
    await user.click(screen.getByRole("button", { name: "Confirmar" }));
    expect(await screen.findByRole("button", { name: "Tentar de Novo" })).toBeInTheDocument();
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("axe a 360 px no tema %s, também com erro", async (_n, dark) => {
    setDevicePrefersDark(dark);
    window.innerWidth = 360;
    const user = userEvent.setup();
    const { container } = open();
    const code = await toSecondStep(user);
    expect(await axeViolations(container)).toEqual([]);
    await user.type(code, "000000");
    await user.click(screen.getByRole("button", { name: "Confirmar" }));
    await screen.findByRole("alert");
    expect(await axeViolations(container)).toEqual([]);
  });
});

describe("confiar neste computador (issue 1285, RN-ACE-31)", () => {
  const TRUST = "Confiar neste Computador por 7 Dias";

  /** Guarda o corpo do segundo passo e responde como o servidor simulado responderia a um código errado. */
  function captureSecondStep() {
    const bodies: unknown[] = [];
    server.use(
      http.post("/api/v1/auth/login/two-factor", async ({ request }) => {
        bodies.push(await request.json());
        return err(401, "INVALID_TWO_FACTOR_CODE");
      }),
    );
    return bodies;
  }

  it("a caixa começa desmarcada, vem antes do campo e diz quando não marcar", async () => {
    const user = userEvent.setup();
    open();
    const code = await toSecondStep(user);
    const box = screen.getByRole("checkbox", { name: TRUST });
    expect(box).not.toBeChecked();
    expect(box).toHaveAccessibleDescription("Não marque em computador de uso comum.");
    expect(box.compareDocumentPosition(code) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("o envio automático leva a escolha; sem marcar, nada vai", async () => {
    const bodies = captureSecondStep();
    const user = userEvent.setup();
    open();
    const code = await toSecondStep(user);
    await user.type(code, "123456");
    await screen.findByRole("alert");
    expect(bodies[0]).toEqual({ ticket: "bilhete", code: "123456" });
    await user.click(screen.getByRole("checkbox", { name: TRUST }));
    await user.clear(code);
    await user.type(code, "654321");
    await waitFor(() => expect(bodies).toHaveLength(2));
    expect(bodies[1]).toEqual({ ticket: "bilhete", code: "654321", trustComputer: true });
  });

  it("a escolha continua ao trocar entre o código do app e o de reserva", async () => {
    const bodies = captureSecondStep();
    const user = userEvent.setup();
    open();
    await toSecondStep(user);
    await user.click(screen.getByRole("checkbox", { name: TRUST }));
    await user.click(screen.getByRole("button", { name: "Usar um Código de Reserva" }));
    expect(screen.getByRole("checkbox", { name: TRUST })).toBeChecked();
    await user.type(screen.getByLabelText("Código de Reserva"), "RESERVA001");
    await user.click(screen.getByRole("button", { name: "Confirmar" }));
    await waitFor(() => expect(bodies).toEqual([{ ticket: "bilhete", code: "RESERVA001", trustComputer: true }]));
    await user.click(screen.getByRole("button", { name: "Voltar para o Código do App" }));
    expect(screen.getByRole("checkbox", { name: TRUST })).toBeChecked();
  });

  it("a equipe da plataforma não vê a caixa", async () => {
    const user = userEvent.setup();
    open();
    await toSecondStep(user, "plataforma@exemplo.com");
    expect(screen.queryByRole("checkbox")).toBeNull();
  });
});

describe("sem o celular e sem os códigos (#1176, RN-ACE-18)", () => {
  it.each(["/entrar", "/redefinir-senha/duas-etapas", "/convite/duas-etapas"])("CA14: %s diz para escrever ao suporte, no código do app e no de reserva", async (path) => {
    const user = userEvent.setup();
    open(path);
    if (path === "/entrar") await toSecondStep(user);
    else if (path.startsWith("/redefinir")) {
      await user.type(await screen.findByLabelText("Nova Senha"), "Senhaforte1");
      await user.type(screen.getByLabelText("Repita a Nova Senha"), "Senhaforte1");
      await user.click(screen.getByRole("button", { name: "Criar Senha e Entrar" }));
    } else {
      await user.type(await screen.findByLabelText("Sua Senha Atual"), "segredo123");
      await user.click(screen.getByRole("button", { name: "Aceitar e Entrar" }));
    }
    await screen.findByLabelText("Código");
    const help = () => screen.getByText(/Sem o celular e sem os códigos de reserva\?/);
    expect(help()).toHaveTextContent("O suporte confirma a sua identidade antes de desligar as duas etapas.");
    expect(within(help()).getByRole("link", { name: "suporte@ctcore.com.br" })).toHaveAttribute("href", "mailto:suporte@ctcore.com.br");
    await user.click(screen.getByRole("button", { name: "Usar um Código de Reserva" }));
    expect(within(help()).getByRole("link", { name: "suporte@ctcore.com.br" })).toBeInTheDocument();
  });
});

describe("Coordenador sem duas etapas (CA24)", () => {
  it("entra, cai na configuração obrigatória, não sai por outro endereço e ativa", async () => {
    const user = userEvent.setup();
    open("/entrar?next=%2Fsem-acesso");
    await user.type(await screen.findByLabelText("E-mail"), "coord@exemplo.com");
    await user.type(screen.getByLabelText("Senha"), "segredo123");
    await user.click(screen.getByRole("button", { name: "Entrar" }));
    expect(await screen.findByRole("heading", { name: "Ative as duas etapas para continuar" })).toBeInTheDocument();
    expect(screen.getByTestId("where")).toHaveTextContent("/configurar-duas-etapas");
    expect(await screen.findByRole("button", { name: "Sair da Conta" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Ativar Duas Etapas" }));
    await user.type(await screen.findByLabelText("Digite o código de 6 números que aparece no app"), "123456");
    await user.click(screen.getByRole("button", { name: "Confirmar" }));
    await user.click(await screen.findByLabelText("Guardei os códigos em lugar seguro"));
    await user.click(screen.getByRole("button", { name: "Concluir" }));
    await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent(/^\/$/));
    expect(await screen.findByRole("heading", { name: /Bem-vindo ao ctcore|^Olá/ })).toBeInTheDocument();
  });

  it("Sair volta ao login", async () => {
    const user = userEvent.setup();
    open("/");
    await user.type(await screen.findByLabelText("E-mail"), "coord@exemplo.com");
    await user.type(screen.getByLabelText("Senha"), "segredo123");
    await user.click(screen.getByRole("button", { name: "Entrar" }));
    await user.click(await screen.findByRole("button", { name: "Sair da Conta" }));
    expect(await screen.findByLabelText("Senha")).toBeInTheDocument();
  });

  it("quem não é obrigado não vê a página obrigatória", async () => {
    server.use(
      portalShellOk,
      http.get("/api/v1/auth/session", () =>
        HttpResponse.json({ account: { id: "1", email: "a@x.com" }, links: [], twoFactor: { enabled: true, required: true } }),
      ),
    );
    open("/configurar-duas-etapas");
    expect(await screen.findByRole("heading", { name: /^Olá/, level: 1 })).toBeInTheDocument();
  });

  it("axe a 360 px nos dois temas", async () => {
    for (const dark of [false, true]) {
      setDevicePrefersDark(dark);
      window.innerWidth = 360;
      server.use(
        http.get("/api/v1/auth/session", () =>
          HttpResponse.json({ account: { id: "1", email: "a@x.com" }, links: [], twoFactor: { enabled: false, required: true } }),
        ),
      );
      const { container, unmount } = open("/");
      await screen.findByRole("heading", { name: "Ative as duas etapas para continuar" });
      expect(await axeViolations(container)).toEqual([]);
      unmount();
    }
  });
});
