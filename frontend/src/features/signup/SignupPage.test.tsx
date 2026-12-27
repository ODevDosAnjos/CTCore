import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter, useLocation } from "react-router";
import { SIGNUP_ID } from "@/mocks/signup";
import { App } from "@/App";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { ThemeProvider } from "@/theme/ThemeProvider";
import { SessionProvider } from "@/features/auth/SessionProvider";

const Where = () => <p data-testid="where">{useLocation().pathname}</p>;

function open() {
  return render(
    <ThemeProvider>
      <MemoryRouter initialEntries={["/cadastro"]}>
        <SessionProvider>
          <App />
          <Where />
        </SessionProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
}

type User = ReturnType<typeof userEvent.setup>;
const VALID = { academy: "Academia Fictícia", document: "52998224725", name: "Maria Teste", email: "maria@exemplo.test", phone: "11912345678", password: "Zq7wertyuiop" };

async function fill(user: User, over: Partial<typeof VALID> = {}) {
  const d = { ...VALID, ...over };
  await user.type(await screen.findByLabelText(/^Nome da academia/), d.academy);
  await user.type(screen.getByLabelText(/^CNPJ ou CPF/), d.document);
  await user.type(screen.getByLabelText(/^Nome do responsável/), d.name);
  await user.type(screen.getByLabelText(/^E-mail/), d.email);
  await user.type(screen.getByLabelText(/^Celular/), d.phone);
  await user.type(screen.getByLabelText(/^Senha/), d.password);
  await user.click(screen.getByRole("checkbox", { name: "Boxe" }));
  await user.type(screen.getByLabelText(/^Cidade/), "São Paulo");
  await user.selectOptions(screen.getByLabelText(/^UF/), "SP");
  await user.selectOptions(screen.getByLabelText(/^Como conheceu/), "Google");
}

const send = (user: User) => user.click(screen.getByRole("button", { name: "Enviar Cadastro" }));

describe("SignupPage (RF-CAD-01)", () => {
  it("CA1: mostra o formulário completo sem a moldura da gestão e com o cupom opcional", async () => {
    open();
    expect(await screen.findByLabelText(/^Nome da academia/)).toBeInTheDocument();
    for (const label of [/^CNPJ ou CPF/, /^Nome do responsável/, /^E-mail/, /^Celular/, /^Senha/, /^Quantidade aproximada/, /^Cidade/, /^UF/, /^Como conheceu/, /^Cupom/]) {
      expect(screen.getByLabelText(label)).toBeInTheDocument();
    }
    expect(screen.getByRole("group", { name: /Modalidades oferecidas/ })).toBeInTheDocument();
    expect(screen.getByLabelText(/^Cupom/).getAttribute("aria-required")).toBeNull();
    expect(screen.queryByRole("navigation")).toBeNull();
  });

  it("CA2 e CA3: documento, celular fixo e senha fraca mostram o erro e nada é enviado", async () => {
    const user = userEvent.setup();
    let posts = 0;
    server.events.on("request:start", ({ request }) => {
      if (request.method === "POST" && request.url.endsWith("/public/signup")) posts++;
    });
    open();
    await fill(user, { document: "11111111111111", phone: "1112345678", password: "abc" });
    await send(user);
    expect(await screen.findByText("CPF ou CNPJ inválido")).toBeInTheDocument();
    expect(screen.getByText("Informe um celular com DDD.")).toBeInTheDocument();
    expect(screen.getByText("A senha não atende às exigências abaixo.")).toBeInTheDocument();
    expect(posts).toBe(0);
    server.events.removeAllListeners();
  });

  it("CA3: senha vazada vinda do servidor é recusada com a mensagem própria", async () => {
    const user = userEvent.setup();
    open();
    await fill(user, { password: "Senha1234" });
    await send(user);
    expect(await screen.findByText("Essa senha é muito conhecida. Escolha outra.", { selector: "p" })).toBeInTheDocument();
  });

  it("CA15 (e RF-CAD-02): envio válido chega a Confirme Seu E-mail, com endereço próprio (#1199 CA5)", async () => {
    const user = userEvent.setup();
    open();
    await fill(user);
    await send(user);
    expect(await screen.findByRole("heading", { name: "Confirme Seu E-mail" })).toBeInTheDocument();
    expect(screen.getByTestId("where")).toHaveTextContent(`/cadastro/email/${SIGNUP_ID}`);
  });

  it("CA6: documento já cadastrado abre o aviso e só envia com a confirmação", async () => {
    const user = userEvent.setup();
    open();
    await fill(user, { document: "11222333000181" });
    await send(user);
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Este CPF ou CNPJ Já Tem Cadastro")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Quero Cadastrar Mesmo Assim" }));
    expect(await screen.findByRole("heading", { name: "Confirme Seu E-mail" })).toBeInTheDocument();
  });

  it("CA4: limite de tentativas mostra a mensagem sem perder o que foi digitado", async () => {
    const user = userEvent.setup();
    open();
    await fill(user, { email: "limite@exemplo.test" });
    await send(user);
    expect(await screen.findByText(/Muitas tentativas deste endereço/)).toBeInTheDocument();
    expect(screen.getByLabelText(/^Nome da academia/)).toHaveValue("Academia Fictícia");
    expect(screen.getByLabelText(/^E-mail/)).toHaveValue("limite@exemplo.test");
  });

  it("CA14: falha 500 mostra o erro com Tentar de novo e o formulário volta com os dados", async () => {
    const user = userEvent.setup();
    open();
    await fill(user, { email: "erro@exemplo.test" });
    await send(user);
    await user.click(await screen.findByRole("button", { name: /Tentar de novo/i }));
    await waitFor(() => expect(screen.getAllByRole("button", { name: /Tentar de novo/i }).length).toBeGreaterThan(0));
    expect(screen.getByLabelText(/^Nome da academia/, { selector: "input" })).toHaveValue("Academia Fictícia");
  });

  it("CA11: cupom inválido no envio mostra o motivo no campo e o cadastro segue possível sem ele", async () => {
    const user = userEvent.setup();
    server.use(http.post("/api/v1/public/signup/coupon-check", () => HttpResponse.json({ valid: true, kind: "PERCENT", value: 10, cyclesTotal: 3 })));
    open();
    await fill(user);
    await user.type(screen.getByLabelText(/^Cupom/), "VENCIDO");
    server.resetHandlers();
    await send(user);
    expect(await screen.findByText("Este cupom venceu.")).toBeInTheDocument();
    await user.clear(screen.getByLabelText(/^Cupom/));
    await send(user);
    expect(await screen.findByRole("heading", { name: "Confirme Seu E-mail" })).toBeInTheDocument();
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("CA14: sem violações no axe a 360 px no tema %s", async (_n, dark) => {
    setDevicePrefersDark(dark);
    window.innerWidth = 360;
    const { container } = open();
    await screen.findByLabelText(/^Nome da academia/);
    expect(await axeViolations(container)).toEqual([]);
  });
});
