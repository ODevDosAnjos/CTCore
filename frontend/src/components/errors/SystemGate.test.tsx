import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { useState, type ReactNode } from "react";
import { MemoryRouter, useLocation } from "react-router";
import { SessionProvider } from "@/features/auth/SessionProvider";
import { api, setConnection } from "@/lib/api";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { SystemGate } from "./SystemGate";

// RNF-61, nível 5: CA6, CA7 e CA8.
const session = { account: { id: "a", email: "a@exemplo.com" }, links: [], activeLinkId: null, twoFactor: { enabled: false, required: false } };
const logged = () => server.use(http.get("/api/v1/auth/session", () => HttpResponse.json(session)));

let broken = true;
function Breaks() {
  if (broken) throw new TypeError("quebrou");
  return <p>tela de volta</p>;
}
function Path() {
  return <p>endereço {useLocation().pathname}</p>;
}
function show(children: ReactNode, path = "/alunos") {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <SessionProvider>
        <SystemGate>{children}</SystemGate>
      </SessionProvider>
    </MemoryRouter>,
  );
}

// A sessão é lida ao montar: espera antes de quebrar a tela, para o registro ter sessão.
function AfterSession({ children }: { children: ReactNode }) {
  const [on, setOn] = useState(false);
  return on ? children : <button onClick={() => setOn(true)}>abrir</button>;
}

describe("tela que quebra", () => {
  beforeEach(() => {
    broken = true;
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => vi.restoreAllMocks());

  it("com sessão: registra, mostra o código curto, copia, e Tentar de Novo devolve a tela", async () => {
    const user = userEvent.setup();
    let body: unknown;
    let answered = false;
    server.use(
      http.get("/api/v1/auth/session", () => ((answered = true), HttpResponse.json(session))),
      http.post("/api/v1/client-errors", async ({ request }) => {
        body = await request.json();
        return new HttpResponse(null, { status: 204, headers: { "X-Trace-Id": "abcd1234-0000-4000-8000-000000000000" } });
      }),
    );
    const { container } = show(<AfterSession><Breaks /></AfterSession>);
    await vi.waitFor(() => expect(answered).toBe(true));
    await act(() => new Promise((done) => setTimeout(done, 20)));
    await user.click(screen.getByRole("button", { name: "abrir" }));
    expect(screen.getByRole("heading", { name: "Esta Tela Parou de Funcionar" })).toHaveFocus();
    expect(await screen.findByText("abcd1234")).toBeInTheDocument();
    expect(body).toEqual({ screen: "/alunos", error: "TypeError" });
    expect(screen.queryByRole("link")).not.toBeInTheDocument(); // e-mail do suporte é só do servidor fora
    await user.click(screen.getByRole("button", { name: "Copiar Código" }));
    expect(await navigator.clipboard.readText()).toBe("abcd1234");
    expect(await axeViolations(container)).toEqual([]);
    broken = false;
    await user.click(screen.getByRole("button", { name: "Tentar de Novo" }));
    expect(screen.getByRole("button", { name: "abrir" })).toBeInTheDocument();
  });

  it("issue 134, CA9: a equipe vê Avisar o Suporte, que abre a janela e envia o código e o caminho; o Aluno não vê", async () => {
    const user = userEvent.setup();
    let body: unknown;
    const team = (role: string) => ({ ...session, links: [{ id: "l", organizationId: "o", organizationName: "Academia Alfa", role }], activeLinkId: "l" });
    let answered = false;
    server.use(
      http.get("/api/v1/auth/session", () => ((answered = true), HttpResponse.json(team("TEACHER")))),
      http.post("/api/v1/client-errors", () => new HttpResponse(null, { status: 204, headers: { "X-Trace-Id": "abcd1234-0000-4000-8000-000000000000" } })),
      http.post("/api/v1/support-tickets", async ({ request }) => ((body = await request.json()), HttpResponse.json({ id: "1", createdAt: "2026-12-28T00:00:00Z" }, { status: 201 }))),
    );
    const view = show(<AfterSession><Breaks /></AfterSession>);
    await vi.waitFor(() => expect(answered).toBe(true));
    await act(() => new Promise((done) => setTimeout(done, 20)));
    await user.click(screen.getByRole("button", { name: "abrir" }));
    expect(await screen.findByText("abcd1234")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Avisar o Suporte" }));
    expect(screen.getByRole("dialog")).toHaveTextContent("o código do erro abcd1234");
    await user.click(screen.getByRole("button", { name: "Abrir Chamado" }));
    expect(await screen.findByText("Chamado Aberto")).toBeInTheDocument();
    expect(body).toEqual({ screen: "/alunos", errorCode: "abcd1234-0000-4000-8000-000000000000" });
    view.unmount();

    answered = false;
    server.use(http.get("/api/v1/auth/session", () => ((answered = true), HttpResponse.json(team("STUDENT")))));
    show(<AfterSession><Breaks /></AfterSession>);
    await vi.waitFor(() => expect(answered).toBe(true));
    await act(() => new Promise((done) => setTimeout(done, 20)));
    await user.click(screen.getByRole("button", { name: "abrir" }));
    expect(screen.queryByRole("button", { name: "Avisar o Suporte" })).not.toBeInTheDocument();
  });

  it("sem sessão: sem código; Ir ao Início leva ao Início", async () => {
    function OnlyOnStudents() {
      return useLocation().pathname === "/alunos" ? <Breaks /> : <Path />;
    }
    const post = vi.fn();
    server.use(
      http.get("/api/v1/auth/session", () => HttpResponse.json({ code: "UNAUTHENTICATED" }, { status: 401 })),
      http.post("/api/v1/client-errors", () => (post(), new HttpResponse(null, { status: 401 }))),
    );
    show(<OnlyOnStudents />);
    await userEvent.click(await screen.findByRole("button", { name: "Ir ao Início" }));
    expect(screen.getByText("endereço /")).toBeInTheDocument();
    expect(screen.queryByText("Código de rastreio:")).not.toBeInTheDocument();
    expect(post).not.toHaveBeenCalled();
  });
});

describe("conexão", () => {
  afterEach(() => vi.restoreAllMocks());

  function Form() {
    return (
      <>
        <label>
          nome <input />
        </label>
        <button onClick={() => void api("/x").catch(() => {})}>ler</button>
      </>
    );
  }

  it("servidor fora: tela cheia com o e-mail, sem código; o digitado fica e Tentar de Novo devolve a tela", async () => {
    logged();
    server.use(http.get("/api/v1/x", () => new HttpResponse(null, { status: 503 })));
    const { container } = show(<Form />);
    await userEvent.type(screen.getByLabelText("nome"), "Ana");
    await userEvent.click(screen.getByRole("button", { name: "ler" }));
    expect(await screen.findByRole("heading", { name: "Não Conseguimos Falar com o Servidor" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "suporte@ctcore.com.br" })).toHaveAttribute("href", "mailto:suporte@ctcore.com.br");
    expect(screen.queryByText("Código de rastreio:")).not.toBeInTheDocument();
    expect(await axeViolations(container)).toEqual([]);
    await userEvent.click(screen.getByRole("button", { name: "Tentar de Novo" }));
    expect(screen.queryByRole("heading", { name: "Não Conseguimos Falar com o Servidor" })).not.toBeInTheDocument();
    expect(screen.getByLabelText("nome")).toHaveValue("Ana");
  });

  it("sem internet: diz que não há internet, sem e-mail", async () => {
    logged();
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    server.use(http.get("/api/v1/x", () => HttpResponse.error()));
    show(<Form />);
    await userEvent.click(screen.getByRole("button", { name: "ler" }));
    expect(await screen.findByRole("heading", { name: "Sem Internet" })).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("a carteirinha do portal não vira tela cheia", () => {
    logged();
    show(<p>cartão</p>, "/portal/carteirinha");
    act(() => setConnection("offline"));
    expect(screen.queryByRole("heading", { name: "Sem Internet" })).not.toBeInTheDocument();
    expect(screen.getByText("cartão")).toBeVisible();
  });
});
