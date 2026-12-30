import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter, useLocation } from "react-router";
import { App } from "@/App";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { ThemeProvider } from "@/theme/ThemeProvider";
import { SessionProvider } from "./SessionProvider";

// Issue 1286 (RN-ACE-30): entrar com um código por e-mail. O código válido do servidor simulado é 123456.
const URL_REQUEST = "/api/v1/auth/login/code/request";
const URL_CODE = "/api/v1/auth/login/code";
const SENT = "Se este e-mail for de aluno ou responsável, o código chega em instantes. Ele vale 10 minutos.";
const err = (status: number, code: string) => HttpResponse.json({ code, message: "m", changed: false, fields: [], traceId: "t" }, { status });

function Where() {
  const l = useLocation();
  return <p data-testid="where">{l.pathname + l.search}</p>;
}

function open(path = "/entrar/codigo") {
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

const where = () => screen.getByTestId("where");
const codeField = () => screen.getByLabelText("Código do E-mail");
const send = (user: User) => user.click(screen.getByRole("button", { name: "Enviar Código" }));
async function ask(user: User, email = "ana@exemplo.com") {
  await user.type(await screen.findByLabelText("E-mail"), email);
  await send(user);
  return screen.findByLabelText("Código do E-mail");
}

describe("entrar com um código", () => {
  it("o login leva à tela do código, com o e-mail digitado e o endereço de volta", async () => {
    const user = userEvent.setup();
    open("/entrar?next=%2Fsem-acesso");
    await user.type(await screen.findByLabelText("E-mail"), "ana@exemplo.com");
    await user.click(screen.getByRole("link", { name: "Entrar com um Código" }));
    expect(await screen.findByRole("heading", { name: "Entrar com um Código" })).toBeInTheDocument();
    expect(screen.getByLabelText("E-mail")).toHaveValue("ana@exemplo.com");
    expect(where()).toHaveTextContent("/entrar/codigo?next=%2Fsem-acesso");
    expect(screen.queryByLabelText("Senha")).toBeNull();
  });

  it("pede o código, leva o foco às caixas e o sexto número entra no endereço pedido", async () => {
    const user = userEvent.setup();
    const bodies: unknown[] = [];
    // sem resposta: o handler só anota o corpo e deixa o servidor simulado responder
    const note = async ({ request }: { request: Request }) => void bodies.push(await request.clone().json());
    server.use(http.post(URL_REQUEST, note), http.post(URL_CODE, note));
    open("/entrar/codigo?next=%2Fsem-acesso");
    const code = await ask(user);
    expect(screen.getByText(SENT)).toBeInTheDocument();
    await waitFor(() => expect(code).toHaveFocus());
    expect(code).toHaveAttribute("autocomplete", "one-time-code");
    await user.type(code, "123456");
    await waitFor(() => expect(where()).toHaveTextContent(/^\/sem-acesso$/));
    expect(bodies).toEqual([{ email: "ana@exemplo.com" }, { email: "ana@exemplo.com", code: "123456" }]);
  });

  it("sem e-mail não pede; com o código incompleto não envia", async () => {
    const user = userEvent.setup();
    let calls = 0;
    server.use(http.post(URL_CODE, () => (calls++, err(401, "INVALID_LOGIN_CODE"))));
    open();
    await screen.findByLabelText("E-mail");
    await send(user);
    expect(screen.getByText("Informe o seu e-mail.")).toBeInTheDocument();
    expect(screen.getByLabelText("E-mail")).toHaveFocus();
    expect(screen.queryByLabelText("Código do E-mail")).toBeNull();
    const code = await ask(user);
    await user.type(code, "123");
    await user.click(screen.getByRole("button", { name: "Entrar" }));
    expect(screen.getByText("Informe os 6 números do código.")).toBeInTheDocument();
    expect(calls).toBe(0);
  });

  it("código errado mostra uma só mensagem, limpa as caixas e devolve o foco", async () => {
    const user = userEvent.setup();
    open();
    const code = await ask(user);
    await user.type(code, "000000");
    expect(await screen.findByText("Código inválido ou vencido. Confira o e-mail mais recente ou peça outro código.")).toBeInTheDocument();
    await waitFor(() => expect(codeField()).toHaveValue(""));
    await waitFor(() => expect(codeField()).toHaveFocus());
  });

  it("outro código limpa o que foi digitado; outro e-mail volta ao primeiro passo", async () => {
    const user = userEvent.setup();
    let requests = 0;
    server.use(http.post(URL_REQUEST, () => (requests++, HttpResponse.json({ message: SENT }))));
    open();
    const code = await ask(user);
    await user.type(code, "12");
    await user.click(screen.getByRole("button", { name: "Enviar Outro Código" }));
    await waitFor(() => expect(codeField()).toHaveValue(""));
    await waitFor(() => expect(codeField()).toHaveFocus());
    expect(requests).toBe(2);
    await user.type(screen.getByLabelText("E-mail"), ".br");
    expect(screen.queryByLabelText("Código do E-mail")).toBeNull();
    expect(screen.getByRole("button", { name: "Enviar Código" })).toBeInTheDocument();
  });

  it("trava mostra a hora e desliga o botão", async () => {
    const user = userEvent.setup();
    open();
    await user.type(await screen.findByLabelText("E-mail"), "limite@exemplo.com");
    await send(user);
    expect(await screen.findByRole("alert")).toHaveTextContent(/Muitas tentativas\. Tente de novo às \d{2}h\d{2}/);
    expect(screen.getByRole("button", { name: "Enviar Código" })).toBeDisabled();
    expect(screen.getByRole("link", { name: "Criar Nova Senha" })).toHaveAttribute("href", "/esqueci-senha");
  });

  it.each([
    ["o limite de pedidos", 429, "TOO_MANY_REQUESTS", "Muitas tentativas. Espere alguns minutos e tente de novo."],
    ["o desafio recusado", 400, "CHALLENGE_FAILED", "Não conseguimos confirmar que é você. Tente de novo."],
  ])("%s aparece na própria tela", async (_n, status, code, text) => {
    const user = userEvent.setup();
    server.use(http.post(URL_REQUEST, () => err(status, code)));
    open();
    await user.type(await screen.findByLabelText("E-mail"), "ana@exemplo.com");
    await send(user);
    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(screen.queryByLabelText("Código do E-mail")).toBeNull();
  });

  it("falha do servidor oferece tentar de novo", async () => {
    const user = userEvent.setup();
    server.use(http.post(URL_REQUEST, () => err(500, "INTERNAL_ERROR"), { once: true }));
    open();
    await user.type(await screen.findByLabelText("E-mail"), "ana@exemplo.com");
    await send(user);
    await user.click(await screen.findByRole("button", { name: "Tentar de Novo" }));
    expect(await screen.findByLabelText("Código do E-mail")).toBeInTheDocument();
  });

  it("Entrar com a Senha volta ao login com o e-mail", async () => {
    const user = userEvent.setup();
    open("/entrar/codigo?next=%2Fsem-acesso");
    await ask(user);
    await user.click(screen.getByRole("button", { name: "Entrar com a Senha" }));
    expect(await screen.findByLabelText("Senha")).toBeInTheDocument();
    expect(screen.getByLabelText("E-mail")).toHaveValue("ana@exemplo.com");
    expect(where()).toHaveTextContent("/entrar?next=%2Fsem-acesso");
  });

  it("com as duas etapas, o código do e-mail leva ao autenticador e depois ao endereço pedido", async () => {
    const user = userEvent.setup();
    open("/entrar/codigo?next=%2Fsem-acesso");
    await user.type(await ask(user, "duas@exemplo.com"), "123456");
    expect(await screen.findByText("Código do e-mail confirmado. Para entrar, digite o código de 6 números do seu app autenticador.")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("heading", { name: "Duas Etapas" })).toHaveFocus());
    expect(where()).toHaveTextContent("/entrar?next=%2Fsem-acesso");
    await user.type(screen.getByLabelText("Código"), "123456");
    await waitFor(() => expect(where()).toHaveTextContent(/^\/sem-acesso$/));
  });

  it("autenticador vencido volta ao login com o e-mail e o endereço pedido", async () => {
    const user = userEvent.setup();
    open("/entrar/codigo?next=%2Fsem-acesso");
    await user.type(await ask(user, "vencida@exemplo.com"), "123456");
    await user.type(await screen.findByLabelText("Código"), "123456");
    expect(await screen.findByText("A verificação venceu. Entre de novo.")).toBeInTheDocument();
    expect(screen.getByLabelText("E-mail")).toHaveValue("vencida@exemplo.com");
    expect(where()).toHaveTextContent("/entrar?next=%2Fsem-acesso");
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("sem violações no axe a 360 px no tema %s, nos dois passos e com erro", async (_n, dark) => {
    setDevicePrefersDark(dark);
    window.innerWidth = 360;
    const user = userEvent.setup();
    const { container } = open();
    await screen.findByLabelText("E-mail");
    await send(user);
    expect(await axeViolations(container)).toEqual([]);
    await user.type(await ask(user), "000000");
    await screen.findByText(/^Código inválido ou vencido/);
    expect(await axeViolations(container)).toEqual([]);
  });
});
