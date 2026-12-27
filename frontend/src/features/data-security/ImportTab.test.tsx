import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { App } from "@/App";
import { SessionProvider } from "@/features/auth/SessionProvider";
import { queryClient } from "@/lib/queryClient";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { ThemeProvider } from "@/theme/ThemeProvider";

const BATCHES = "/api/v1/imports/batches";
const login = (email: string) => fetch("/api/v1/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password: "x" }) });
const err = (status: number) => HttpResponse.json({ code: status === 403 ? "FORBIDDEN" : status === 409 ? "CONFLICT" : "INTERNAL_ERROR" }, { status });

const open = () => {
  queryClient.clear();
  return render(
    <ThemeProvider>
      <MemoryRouter initialEntries={["/configuracoes/dados-e-seguranca?aba=importar-exportar"]}>
        <SessionProvider>
          <App />
        </SessionProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
};
const card = (name: string) => screen.findByRole("region", { name });
const undoButton = () => screen.findByRole("button", { name: /^Desfazer importação de Alunos e Responsáveis/ });

// O Administrador do simulado alcança uma unidade só: a aba abre direto nela.
describe("Dados e segurança › Importar e exportar (#152)", () => {
  beforeEach(() => login("admin@exemplo.com"));
  afterEach(() => localStorage.clear());

  it("CA1, CA6, CA8: aba, um cartão por tipo com a última importação e a lista com o motivo do bloqueio", async () => {
    open();
    expect(await screen.findByRole("tab", { name: "Importar e Exportar" })).toHaveAttribute("aria-selected", "true");
    expect(await card("Alunos e Responsáveis")).toHaveTextContent(/Última importação em 02\/09\/2026 · 40 registros/);
    expect(await card("Turmas")).toHaveTextContent("Nenhuma importação");
    expect(screen.getAllByRole("button", { name: /^Baixar modelo de/ })).toHaveLength(6);
    expect(await undoButton()).toBeInTheDocument();
    expect(screen.getByText("Não dá para desfazer: os registros já são usados")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Desfazer importação de Planos/ })).not.toBeInTheDocument();
  });

  it("CA9: Não não chama a rota; Sim, Desfazer desfaz e atualiza cartões e lista", async () => {
    const user = userEvent.setup();
    let calls = 0;
    server.events.on("request:start", ({ request }) => {
      if (request.url.endsWith("/undo")) calls++;
    });
    open();
    await user.click(await undoButton());
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Não" }));
    expect(calls).toBe(0);
    await user.click(await undoButton());
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Sim, Desfazer" }));
    expect(await screen.findByText(/^Desfeita em .* por /)).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("region", { name: "Alunos e Responsáveis" })).toHaveTextContent("Nenhuma importação"));
    expect(calls).toBe(1);
  });

  it("CA9: o 409 aparece na janela", async () => {
    const user = userEvent.setup();
    server.use(http.post(`${BATCHES}/:id/undo`, () => err(409)));
    open();
    await user.click(await undoButton());
    await user.click(screen.getByRole("button", { name: "Sim, Desfazer" }));
    expect(await within(screen.getByRole("dialog")).findByText(/já foi desfeito ou teve movimentação/)).toBeInTheDocument();
  });

  it("CA9: o menu do modelo baixa o formato escolhido", async () => {
    const user = userEvent.setup();
    const names: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      names.push(this.download);
    });
    URL.createObjectURL = vi.fn(() => "blob:x");
    URL.revokeObjectURL = vi.fn();
    open();
    await user.click(await screen.findByRole("button", { name: "Baixar modelo de Planos" }));
    await user.click(screen.getByRole("button", { name: "Arquivo CSV" }));
    await waitFor(() => expect(names).toEqual(["modelo-planos.csv"]));
    vi.restoreAllMocks();
  });

  it("CA11: erro com Tentar de Novo, sem permissão e vazio", async () => {
    const user = userEvent.setup();
    server.use(http.get(BATCHES, () => err(500), { once: true }));
    const first = open();
    await user.click(await screen.findByRole("button", { name: "Tentar de Novo" }));
    expect(await undoButton()).toBeInTheDocument();
    first.unmount();

    server.use(http.get(BATCHES, () => err(403), { once: true }));
    const second = open();
    await waitFor(() => expect(screen.getByRole("tabpanel")).toHaveTextContent("Você Não Tem Acesso"));
    second.unmount();

    server.use(http.get(BATCHES, () => HttpResponse.json({ items: [], page: 1, size: 25, total: 0, latest: [] })));
    open();
    expect(await screen.findByText("Nenhuma Importação Feita")).toBeInTheDocument();
  });

  it("CA11: com Todas as Unidades, pede para escolher uma", async () => {
    server.use(http.get("/api/v1/units/reachable", () => HttpResponse.json({ allUnits: true, units: [{ id: "a", name: "A" }, { id: "b", name: "B" }] })));
    open();
    expect(await screen.findByText("Escolha uma Unidade")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Baixar modelo/ })).not.toBeInTheDocument();
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("CA11: a 360 px não tem violações no axe no tema %s", async (_n, dark) => {
    setDevicePrefersDark(dark);
    window.innerWidth = 360;
    const { container } = open();
    await undoButton();
    expect(await axeViolations(container)).toEqual([]);
  });
});
