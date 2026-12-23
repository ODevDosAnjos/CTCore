import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { SessionProvider } from "@/features/auth/SessionProvider";
import { ToastProvider } from "@/components/ui/toast";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { ThemeProvider } from "@/theme/ThemeProvider";
import { NewsPage } from "./NewsPage";

const login = (email: string) =>
  fetch("/api/v1/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password: "x" }) });

async function open(email = "ana@exemplo.com") {
  await login(email);
  const view = render(
    <ThemeProvider>
      <MemoryRouter initialEntries={["/novidades?aba=sugestoes"]}>
        <SessionProvider>
          <ToastProvider>
            <NewsPage source={{ novidades: [], emBreve: [] }} />
          </ToastProvider>
        </SessionProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
  await screen.findByRole("heading", { name: "Enviar Sugestão", level: 2 });
  return view;
}

const TEXT = "Gostaria de ver o saldo do mês no Início.";

describe("SuggestionsTab (RF-AJU-06)", () => {
  it("CA12: lista as sugestões da conta, da mais nova para a mais antiga, com a situação em pt-BR", async () => {
    await open();
    await screen.findByText(/Relatório de inadimplência/);
    const cards = screen.getAllByRole("listitem");
    expect(cards).toHaveLength(5);
    expect(within(cards[0]).getByText("Financeiro")).toBeInTheDocument();
    expect(within(cards[0]).getByText("27/10/2026")).toBeInTheDocument();
    expect(cards.map((c) => within(c).getByText(/^(Recebida|Em análise|Planejada|Feita|Não vai entrar)$/).textContent)).toEqual(["Recebida", "Em análise", "Planejada", "Feita", "Não vai entrar"]);
  });

  it("CA12: sem sugestões, o estado vazio manda enviar a primeira", async () => {
    await open("admin@exemplo.com");
    await screen.findByText("Nenhuma Sugestão Ainda");
    expect(screen.getByText(/enviar a primeira/)).toBeInTheDocument();
  });

  it("CA11: texto curto ou sem área mostra o erro no campo e não chama a API", async () => {
    const user = userEvent.setup();
    let posts = 0;
    server.use(http.post("/api/v1/suggestions", () => (posts++, HttpResponse.json({}, { status: 201 }))));
    await open();
    await user.type(screen.getByLabelText(/Sua sugestão/), "curto");
    await user.click(screen.getByRole("button", { name: "Enviar Sugestão" }));
    expect(screen.getByText("Escolha a área do sistema.")).toBeInTheDocument();
    expect(screen.getByText("Escreva de 10 a 1.000 caracteres.")).toBeInTheDocument();
    expect(screen.getByLabelText(/Sua sugestão/)).toHaveAttribute("aria-invalid", "true");
    expect(posts).toBe(0);
  });

  it("CA11: texto válido envia, limpa o formulário, avisa e a nova entra no topo como Recebida", async () => {
    const user = userEvent.setup();
    await open();
    await screen.findByText(/Relatório de inadimplência/);
    await user.selectOptions(screen.getByLabelText(/Área do sistema/), "reports");
    await user.type(screen.getByLabelText(/Sua sugestão/), `  ${TEXT}  `);
    await user.click(screen.getByRole("button", { name: "Enviar Sugestão" }));
    await screen.findByText("Sugestão enviada.");
    expect(screen.getByLabelText(/Sua sugestão/)).toHaveValue("");
    expect(screen.getByLabelText(/Área do sistema/)).toHaveValue("");
    const first = (await screen.findAllByRole("listitem"))[0];
    expect(within(first).getByText(TEXT)).toBeInTheDocument();
    expect(within(first).getByText("Recebida")).toBeInTheDocument();
    expect(within(first).getByText("Relatórios")).toBeInTheDocument();
  });

  it("CA11: o limite do dia (409) mostra a mensagem e mantém o texto; outro erro mostra a falha e mantém o texto", async () => {
    const user = userEvent.setup();
    await open();
    await user.selectOptions(screen.getByLabelText(/Área do sistema/), "finance");
    await user.type(screen.getByLabelText(/Sua sugestão/), TEXT);
    server.use(http.post("/api/v1/suggestions", () => HttpResponse.json({ code: "SUGGESTION_LIMIT_REACHED", message: "m", changed: false, fields: [], traceId: "t" }, { status: 409 })));
    await user.click(screen.getByRole("button", { name: "Enviar Sugestão" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/10 sugestões hoje/);
    expect(screen.getByLabelText(/Sua sugestão/)).toHaveValue(TEXT);
    server.use(http.post("/api/v1/suggestions", () => HttpResponse.json({ code: "INTERNAL_ERROR", message: "m", changed: false, fields: [], traceId: "t" }, { status: 500 })));
    await user.click(screen.getByRole("button", { name: "Enviar Sugestão" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(/Não foi possível enviar/));
    expect(screen.getByLabelText(/Sua sugestão/)).toHaveValue(TEXT);
  });

  it("CA13: carrega, mostra o erro com Tentar de Novo (o formulário segue usável) e o estado sem permissão", async () => {
    const user = userEvent.setup();
    server.use(http.get("/api/v1/suggestions", () => HttpResponse.json({ code: "INTERNAL_ERROR", message: "m", changed: false, fields: [], traceId: "t" }, { status: 500 })));
    const { unmount } = await open();
    await screen.findByRole("button", { name: "Tentar de Novo" });
    expect(screen.getByLabelText(/Sua sugestão/)).toBeEnabled();
    server.resetHandlers();
    await user.click(screen.getByRole("button", { name: "Tentar de Novo" }));
    await screen.findByText(/Relatório de inadimplência/);
    unmount();
    server.use(http.get("/api/v1/suggestions", () => HttpResponse.json({ code: "FORBIDDEN", message: "m", changed: false, fields: [], traceId: "t" }, { status: 403 })));
    await open();
    await screen.findByText("Você Não Tem Acesso");
  });

  it("CA13: o carregando aparece enquanto a lista chega", async () => {
    server.use(http.get("/api/v1/suggestions", async () => { await new Promise((r) => setTimeout(r, 200)); return HttpResponse.json({ items: [], page: 1, size: 25, total: 0 }); }));
    await open();
    expect(screen.getByRole("status")).toBeInTheDocument();
    await screen.findByText("Nenhuma Sugestão Ainda");
  });

  it.each([false, true])("CA14: sem violações no axe (tema escuro: %s)", async (dark) => {
    setDevicePrefersDark(dark);
    const { container } = await open();
    await screen.findByText(/Relatório de inadimplência/);
    expect(await axeViolations(container)).toEqual([]);
  });
});
