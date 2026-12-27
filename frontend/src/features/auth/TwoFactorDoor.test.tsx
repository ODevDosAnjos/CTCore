import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter, useLocation, type InitialEntry } from "react-router";
import { vi } from "vitest";
import { App } from "@/App";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { ThemeProvider } from "@/theme/ThemeProvider";
import { SessionProvider } from "./SessionProvider";
import type { SecondStepState } from "./TwoFactorStep";

const STEP2 = "/api/v1/auth/login/two-factor";
const err = (status: number, code: string) => HttpResponse.json({ code, message: "m", changed: false, fields: [], traceId: "t" }, { status });

function Where() {
  const l = useLocation();
  return <p data-testid="where">{l.pathname + (l.state ? " com estado" : "")}</p>;
}

function open(entry: InitialEntry) {
  return render(
    <ThemeProvider>
      <MemoryRouter initialEntries={[entry]}>
        <SessionProvider>
          <App />
          <Where />
        </SessionProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
}

type User = ReturnType<typeof userEvent.setup>;
const flows = [
  {
    from: "nova senha",
    path: "/redefinir-senha/duas-etapas",
    text: "Senha nova criada. Para entrar, digite o código de 6 números do seu app autenticador.",
    send: async (user: User) => {
      await user.type(await screen.findByLabelText("Nova Senha"), "Senha123");
      await user.type(screen.getByLabelText("Repita a Nova Senha"), "Senha123");
      await user.click(screen.getByRole("button", { name: "Criar Senha e Entrar" }));
    },
  },
  {
    from: "convite",
    path: "/convite/duas-etapas",
    text: "Convite aceito. Para entrar, digite o código de 6 números do seu app autenticador.",
    send: async (user: User) => {
      await user.type(await screen.findByLabelText("Sua Senha Atual"), "segredo123");
      await user.click(screen.getByRole("button", { name: "Aceitar e Entrar" }));
    },
  },
];

describe.each(flows)("RN-ACE-17: segundo passo depois de $from", ({ path, text, send }) => {
  const toStep = async (user: User) => {
    await send(user);
    return screen.findByLabelText("Código");
  };

  it("CA15, CA16: mostra o passo do código com a frase do que já valeu; o código certo entra e tira o bilhete do histórico", async () => {
    const user = userEvent.setup();
    open(path);
    const code = await toStep(user);
    expect(screen.getByRole("heading", { level: 1, name: "Duas Etapas" })).toHaveFocus();
    expect(screen.getByText(text)).toBeInTheDocument();
    expect(screen.getByTestId("where")).toHaveTextContent("/entrar com estado");
    await user.type(code, "123456");
    expect(await screen.findByRole("heading", { name: /^Olá/ })).toBeInTheDocument();
    expect(screen.getByTestId("where")).toHaveTextContent(/^\/$/);
  });

  it("CA17: código vazio, errado, muitas tentativas e erro do servidor têm saída no próprio passo", async () => {
    const user = userEvent.setup();
    open(path);
    const code = await toStep(user);
    await user.click(screen.getByRole("button", { name: "Confirmar" }));
    expect(await screen.findByText("Informe o código.")).toBeInTheDocument();
    await user.type(code, "000000");
    expect(await screen.findByRole("alert")).toHaveTextContent("Código incorreto");
    server.use(http.post(STEP2, () => err(429, "TOO_MANY_REQUESTS")));
    await user.click(screen.getByRole("button", { name: "Confirmar" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Muitas tentativas"));
    server.use(http.post(STEP2, () => err(500, "INTERNAL_ERROR")));
    await user.click(screen.getByRole("button", { name: "Confirmar" }));
    expect(await screen.findByRole("button", { name: "Tentar de Novo" })).toBeInTheDocument();
  });

  it("CA17: bilhete vencido leva ao formulário de login com o aviso e sem o bilhete no histórico", async () => {
    const user = userEvent.setup();
    open(path);
    const code = await toStep(user);
    server.use(http.post(STEP2, () => err(401, "TWO_FACTOR_TICKET_INVALID")));
    await user.type(code, "123456");
    expect(await screen.findByRole("alert")).toHaveTextContent("A verificação venceu");
    expect(screen.getByLabelText("Senha")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent(/^\/entrar$/));
  });

  it("CA18: navegador que ainda se acha logado também pede o código", async () => {
    const user = userEvent.setup();
    await fetch("/api/v1/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: "ana@exemplo.com", password: "segredo123" }) });
    open(path);
    await toStep(user);
    expect(screen.getByText(text)).toBeInTheDocument();
  });

  it("CA21: senha, código e bilhete não vão para o armazenamento nem para o console", async () => {
    const spies = (["log", "info", "warn", "error", "debug"] as const).map((m) => vi.spyOn(console, m));
    const user = userEvent.setup();
    open(path);
    await user.type(await toStep(user), "000000");
    await screen.findByRole("alert");
    const kept = JSON.stringify([{ ...localStorage }, { ...sessionStorage }, spies.flatMap((s) => s.mock.calls)]);
    for (const secret of ["Senha123", "segredo123", "000000", "bilhete"]) expect(kept).not.toContain(secret);
    spies.forEach((s) => s.mockRestore());
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("CA20: axe a 360 px no tema %s", async (_n, dark) => {
    setDevicePrefersDark(dark);
    window.innerWidth = 360;
    const user = userEvent.setup();
    const { container } = open(path);
    await toStep(user);
    expect(await axeViolations(container)).toEqual([]);
  });
});

describe("RN-ACE-17: bilhete no estado do roteador", () => {
  const state: SecondStepState = { secondStep: { twoFactorRequired: true, ticket: "vencido", backupCodesRemaining: 8 }, after: "reset" };

  it("CA19: recarregar /entrar mantém o passo", async () => {
    open({ pathname: "/entrar", state });
    expect(await screen.findByText(flows[0].text)).toBeInTheDocument();
  });

  it("CA18: a senha nova encerrou a sessão deste navegador; vencido o bilhete, sobra o login e não a área antiga", async () => {
    const user = userEvent.setup();
    await fetch("/api/v1/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: "ana@exemplo.com", password: "segredo123" }) });
    open("/redefinir-senha/duas-etapas");
    await flows[0].send(user);
    server.use(http.post(STEP2, () => err(401, "TWO_FACTOR_TICKET_INVALID")));
    await user.type(await screen.findByLabelText("Código"), "123456");
    expect(await screen.findByText(/A verificação venceu/)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText("Senha")).toBeInTheDocument());
    await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent(/^\/entrar$/));
  });
});
