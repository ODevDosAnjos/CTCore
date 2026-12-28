import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { App } from "@/App";
import { SessionProvider } from "@/features/auth/SessionProvider";
import { queryClient } from "@/lib/queryClient";
import { server } from "@/mocks/server";
import { supportTickets } from "@/mocks/supportTickets";
import { axeViolations } from "@/test/axe";
import { ThemeProvider } from "@/theme/ThemeProvider";

// Issue 134: "Falar com o suporte" (RF-AJU-05, RN-SUP-01 a RN-SUP-04) com o servidor simulado.
const post = (path: string, body?: unknown) => fetch(`/api/v1${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
const login = (email: string) => post("/auth/login", { email, password: "segredo123" });
const open = (url: string) => {
  queryClient.clear();
  return render(
    <ThemeProvider>
      <MemoryRouter initialEntries={[url]}>
        <SessionProvider>
          <App />
        </SessionProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
};
const menu = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(await screen.findByRole("button", { name: /Menu da Conta/ }));
};

describe("Falar com o suporte (issue 134)", () => {
  it("CA1 e CA3: o Coordenador abre pelo menu da conta, vê o prazo e o que vai junto, envia a tela sem a consulta e recebe Chamado Aberto", async () => {
    await login("ana@exemplo.com");
    const user = userEvent.setup();
    open("/alunos?q=Maria");
    await menu(user);
    await user.click(screen.getByRole("menuitem", { name: "Falar com o Suporte" }));
    const dialog = await screen.findByRole("dialog", { name: "Falar com o Suporte" });
    expect(dialog).toHaveTextContent("até 1 dia útil, de segunda a sexta, das 9h às 18h");
    expect(dialog).toHaveTextContent("a qualquer hora");
    expect(dialog).toHaveTextContent("Vai junto: Academia Alfa, Ana e esta tela.");
    expect(dialog).not.toHaveTextContent(/whatsapp/i);
    expect(await axeViolations(dialog)).toEqual([]);
    await user.type(screen.getByRole("textbox", { name: "O que aconteceu? (opcional)" }), "Não achei um aluno.");
    await user.click(screen.getByRole("button", { name: "Abrir Chamado" }));
    expect(await screen.findByText("Chamado Aberto")).toBeInTheDocument();
    expect(supportTickets()).toMatchObject([{ screen: "/alunos", errorCode: null, message: "Não achei um aluno." }]);
    await user.click(screen.getAllByRole("button", { name: "Fechar" }).at(-1)!);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getByRole("button", { name: /Menu da Conta/ })).toHaveFocus();
  });

  it("CA7 e CA11: o 11º mostra a mensagem com o e-mail como saída e o texto fica", async () => {
    await login("ana@exemplo.com");
    for (let i = 0; i < 10; i++) await post("/support-tickets", { screen: "/" });
    const user = userEvent.setup();
    open("/");
    await menu(user);
    await user.click(screen.getByRole("menuitem", { name: "Falar com o Suporte" }));
    await user.type(await screen.findByRole("textbox", { name: "O que aconteceu? (opcional)" }), "Preciso de ajuda");
    await user.click(screen.getByRole("button", { name: "Abrir Chamado" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Você já abriu 10 chamados hoje");
    expect(screen.getByRole("link", { name: "suporte@ctcore.com.br" })).toHaveAttribute("href", "mailto:suporte@ctcore.com.br");
    expect(screen.getByRole("textbox")).toHaveValue("Preciso de ajuda");
  });

  it("CA11: falha no envio mantém o texto", async () => {
    await login("ana@exemplo.com");
    server.use(http.post("/api/v1/support-tickets", () => HttpResponse.json({ code: "INTERNAL_ERROR", traceId: "abcd1234-x" }, { status: 500 })));
    const user = userEvent.setup();
    open("/");
    await menu(user);
    await user.click(screen.getByRole("menuitem", { name: "Falar com o Suporte" }));
    await user.type(await screen.findByRole("textbox", { name: "O que aconteceu? (opcional)" }), "Meu texto");
    await user.click(screen.getByRole("button", { name: "Abrir Chamado" }));
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.getByRole("textbox")).toHaveValue("Meu texto");
  });

  it("CA9: no erro de Atrasadas, Falar com o Suporte abre a mesma janela", async () => {
    await login("ana@exemplo.com");
    server.use(http.get("/api/v1/charges/overdue", () => HttpResponse.json({ code: "INTERNAL_ERROR" }, { status: 500 })));
    const user = userEvent.setup();
    open("/cobrancas/atrasados");
    await user.click(await screen.findByRole("button", { name: "Falar com o Suporte" }, { timeout: 10000 }));
    expect(screen.getByRole("dialog", { name: "Falar com o Suporte" })).toBeInTheDocument();
  });

  it("RN-SUP-03, CA6: o Aluno não tem a entrada", async () => {
    await login("aluno@exemplo.com");
    const user = userEvent.setup();
    open("/");
    await menu(user);
    expect(screen.getByRole("menuitem", { name: "Sair da Conta" })).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: "Falar com o Suporte" })).not.toBeInTheDocument();
  });

  it("RN-SUP-03, CA6: o Professor tem a entrada no portal", async () => {
    await login("prof@exemplo.com");
    const user = userEvent.setup();
    open("/");
    await menu(user);
    expect(screen.getByRole("menuitem", { name: "Falar com o Suporte" })).toBeInTheDocument();
  });

  it("RN-SUP-03, CA6: em modo suporte a entrada não aparece", async () => {
    await login("plataforma@exemplo.com");
    await post("/auth/login/two-factor", { ticket: "bilhete", code: "123456" });
    await post("/platform/support", { organizationId: "00000000-0000-0000-0000-0000000e0001" });
    const user = userEvent.setup();
    open("/");
    await screen.findByRole("region", { name: "Modo suporte" });
    await menu(user);
    expect(screen.queryByRole("menuitem", { name: "Falar com o Suporte" })).not.toBeInTheDocument();
  });
});
