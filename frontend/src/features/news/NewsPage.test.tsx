import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { App } from "@/App";
import { ToastProvider } from "@/components/ui/toast";
import { SessionProvider } from "@/features/auth/SessionProvider";
import { axeViolations } from "@/test/axe";
import { ThemeProvider } from "@/theme/ThemeProvider";
import { NewsPage } from "./NewsPage";
import { newsContent } from "./content";

const login = (email: string) =>
  fetch("/api/v1/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password: "x" }) });
const seen = async () => (await (await fetch("/api/v1/auth/session")).json()).account.newsSeenUntil;

const note = (id: string, date: string, title = id) => ({ id, date, area: "finance", title, text: `Texto de ${title}` });
const soon = (id: string, title = id) => ({ id, area: "reports", title, text: `Texto de ${title}` });

async function page(source: unknown, entry = "/novidades", email = "novidades@exemplo.com") {
  await login(email);
  const view = render(
    <ThemeProvider>
      <MemoryRouter initialEntries={[entry]}>
        <SessionProvider>
          <ToastProvider>
            <NewsPage source={source} />
          </ToastProvider>
        </SessionProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
  return view;
}

describe("NewsPage (RF-AJU-04)", () => {
  it("CA4: Novidades lista da mais recente para a mais antiga, com data em pt-BR e área, sem versão", async () => {
    await page({ novidades: [note("a", "2026-01-05", "Antiga"), note("c", "2026-03-20", "Nova"), note("b", "2026-02-10", "Meio")], emBreve: [] });
    await screen.findByRole("heading", { name: "Nova" });
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual(["Nova", "Meio", "Antiga"]);
    expect(screen.getByText("20/03/2026 · Financeiro")).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/vers[ãa]o/i);
    expect(screen.getByRole("tab", { name: "Novidades" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(["Novidades", "Em Breve", "Sugestões"]);
  });

  it("CA10: Coordenador e Administrador abrem Sugestões por ?aba=sugestoes; o Professor não a vê e cai em Novidades", async () => {
    const source = { novidades: [note("a", "2026-01-05", "Nota")], emBreve: [] };
    for (const email of ["novidades@exemplo.com", "admin@exemplo.com"]) {
      const { unmount } = await page(source, "/novidades?aba=sugestoes", email);
      await screen.findByRole("tab", { name: "Sugestões", selected: true });
      await screen.findByRole("heading", { name: "Enviar Sugestão", level: 2 });
      unmount();
    }
    await page(source, "/novidades?aba=sugestoes", "prof@exemplo.com");
    await screen.findByRole("heading", { name: "Nota" });
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(["Novidades", "Em Breve"]);
  });

  it("CA2, CA5: ?aba=em-breve abre Em Breve, com Previsto e sem data; aba inválida cai em Novidades", async () => {
    const source = { novidades: [note("a", "2026-01-05", "Nota")], emBreve: [soon("x", "Futuro")] };
    const { unmount } = await page(source, "/novidades?aba=em-breve");
    await screen.findByRole("heading", { name: "Futuro" });
    expect(screen.getByText("Previsto")).toBeInTheDocument();
    expect(screen.getByText("Relatórios")).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/\d{2}\/\d{2}\/\d{4}/);
    expect(screen.queryByRole("heading", { name: "Nota" })).toBeNull();
    unmount();
    await page(source, "/novidades?aba=nada");
    await screen.findByRole("heading", { name: "Nota" });
    expect(screen.getByRole("tab", { name: "Novidades" })).toHaveAttribute("aria-selected", "true");
  });

  it("CA7: o item movido de Em Breve para Novidades aparece só em Novidades", async () => {
    const before = { novidades: [], emBreve: [soon("x", "Mudou")] };
    const { unmount } = await page(before, "/novidades?aba=em-breve");
    await screen.findByRole("heading", { name: "Mudou" });
    unmount();
    const after = { novidades: [note("x", "2026-04-01", "Mudou")], emBreve: [] };
    const second = await page(after, "/novidades?aba=em-breve");
    await screen.findByText("Nada por Aqui Ainda");
    expect(screen.queryByRole("heading", { name: "Mudou" })).toBeNull();
    second.unmount();
    await page(after);
    await screen.findByRole("heading", { name: "Mudou" });
  });

  it("CA12: vazio, erro com Tentar de novo e carregando enquanto a sessão carrega", async () => {
    const { unmount } = await page({ novidades: [], emBreve: [] });
    await screen.findByText("Nada por Aqui Ainda");
    unmount();
    const user = userEvent.setup();
    const bad = await page({ novidades: "quebrado" });
    await screen.findByRole("alert");
    await user.click(screen.getByRole("button", { name: "Tentar de Novo" }));
    expect(screen.getByRole("alert")).toBeInTheDocument();
    bad.unmount();
    await page(undefined);
    expect(screen.getByRole("status")).toBeInTheDocument();
    await screen.findByRole("tab", { name: "Em Breve" });
  });

  it("CA13: sem violações no axe", async () => {
    const { container } = await page({ novidades: [note("a", "2026-01-05")], emBreve: [soon("x")] });
    await screen.findByRole("heading", { name: "a" });
    expect(await axeViolations(container)).toEqual([]);
  });
});

describe("Novidades dentro da gestão (CA1, CA8, CA9)", () => {
  const app = (entry: string) =>
    render(
      <ThemeProvider>
        <MemoryRouter initialEntries={[entry]}>
          <SessionProvider>
            <App />
          </SessionProvider>
        </MemoryRouter>
      </ThemeProvider>,
    );

  it("CA8: conta que não viu tem ponto no avatar; Novidades pelo menu grava a marca e o ponto some", async () => {
    const user = userEvent.setup();
    await login("novidades@exemplo.com");
    expect(await seen()).toBeNull();
    app("/");
    const menu = await screen.findByRole("button", { name: /Há novidades/ });
    expect(screen.getByTestId("news-dot")).toBeInTheDocument();
    await user.click(menu);
    await user.click(screen.getByRole("menuitem", { name: "Novidades" }));
    await screen.findByRole("heading", { level: 1, name: "Novidades" });
    await waitFor(() => expect(screen.queryByTestId("news-dot")).toBeNull());
    expect(await seen()).toBe(newsContent.novidades[0].date);
    expect(screen.queryByRole("button", { name: /Há novidades/ })).toBeNull();
  });

  it("CA9: conta que já viu não tem ponto, mas o item Novidades continua no menu", async () => {
    const user = userEvent.setup();
    await login("a@b.c");
    app("/");
    await user.click(await screen.findByRole("button", { name: /Menu da Conta/ }));
    expect(screen.getByRole("menuitem", { name: "Novidades" })).toHaveAttribute("href", "/novidades");
    expect(screen.queryByTestId("news-dot")).toBeNull();
  });

  it("CA1: o Professor não tem o item e /novidades leva ao Início", async () => {
    const user = userEvent.setup();
    await login("prof@exemplo.com");
    app("/novidades");
    await user.click(await screen.findByRole("button", { name: /Menu da Conta/ }));
    expect(screen.queryByRole("menuitem", { name: "Novidades" })).toBeNull();
    expect(screen.queryByRole("heading", { level: 1, name: "Novidades" })).toBeNull();
  });
});
