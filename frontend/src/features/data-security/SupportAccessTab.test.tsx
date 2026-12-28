import { render, screen, within } from "@testing-library/react";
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

const PATH = "/api/v1/support-access";
const login = (email: string) => fetch("/api/v1/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password: "x" }) });
const err = (status: number) => HttpResponse.json({ code: status === 403 ? "FORBIDDEN" : "INTERNAL_ERROR" }, { status });
const open = () => {
  queryClient.clear();
  return render(
    <ThemeProvider>
      <MemoryRouter initialEntries={["/configuracoes/dados-e-seguranca?aba=acesso-suporte"]}>
        <SessionProvider>
          <App />
        </SessionProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
};

describe("Dados e segurança › Acesso do suporte (issue 133)", () => {
  beforeEach(() => login("ana@exemplo.com"));

  it("CA7 e CA8: libera, vê a validade e encerra; a lista mostra os acessos com situação e alterações", async () => {
    const user = userEvent.setup();
    open();
    await user.click(await screen.findByRole("button", { name: "Liberar por 24 Horas" }));
    await user.click(screen.getByRole("button", { name: "Sim, Liberar" }));
    expect(await screen.findByText(/Alterações do suporte liberadas até/)).toBeInTheDocument();
    const table = screen.getByRole("table");
    const rows = within(table).getAllByRole("row").slice(1);
    expect(rows.map((r) => within(r).getByText(/^(Ativa|Encerrada|Vencida)$/).textContent)).toEqual(["Ativa", "Encerrada", "Vencida"]);
    expect(rows[1]).toHaveTextContent("Ana");
    expect(rows[1]).toHaveTextContent("2");

    await user.click(screen.getByRole("button", { name: "Encerrar Agora" }));
    await user.click(screen.getByRole("button", { name: "Sim, Encerrar" }));
    expect(await screen.findByRole("button", { name: "Liberar por 24 Horas" })).toBeInTheDocument();
    expect(within(screen.getByRole("table")).queryByText("Ativa")).not.toBeInTheDocument();
  });

  it("CA8: vazio, carregando, erro com Tentar de novo e sem permissão", async () => {
    const user = userEvent.setup();
    server.use(http.get(PATH, () => HttpResponse.json({ items: [] })));
    const empty = open();
    expect(await screen.findByText("Nenhuma Liberação Até Agora")).toBeInTheDocument();
    empty.unmount();

    server.use(http.get(PATH, () => new Promise<never>(() => {})));
    const loading = open();
    await screen.findByRole("tablist", { name: "Seções de Dados e segurança" });
    expect(within(screen.getByRole("tabpanel")).getByRole("status")).toBeInTheDocument();
    loading.unmount();

    server.resetHandlers();
    await login("ana@exemplo.com");
    server.use(http.get(PATH, () => err(500), { once: true }));
    const failed = open();
    await user.click(await screen.findByRole("button", { name: "Tentar de Novo" }));
    expect(await screen.findByRole("button", { name: "Liberar por 24 Horas" })).toBeInTheDocument();
    failed.unmount();

    server.use(http.get(PATH, () => err(403)));
    open();
    expect(await screen.findByText("Você Não Tem Acesso")).toBeInTheDocument();
  });

  it("CA7: o Administrador não vê a aba", async () => {
    await login("admin@exemplo.com");
    open();
    await screen.findByRole("tablist", { name: "Seções de Dados e segurança" });
    expect(screen.queryByRole("tab", { name: "Acesso do Suporte" })).not.toBeInTheDocument();
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("CA8: a 360 px não tem violações no axe no tema %s", async (_n, dark) => {
    setDevicePrefersDark(dark);
    window.innerWidth = 360;
    const { container } = open();
    await screen.findByRole("button", { name: "Liberar por 24 Horas" });
    expect(await axeViolations(container)).toEqual([]);
  });
});
