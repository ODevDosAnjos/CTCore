import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { App } from "@/App";
import { SessionProvider } from "@/features/auth/SessionProvider";
import { ThemeProvider } from "@/theme/ThemeProvider";
import { queryClient } from "@/lib/queryClient";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";

const login = (email = "novo@exemplo.com") => fetch("/api/v1/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password: "segredo123" }) });
const show = (path = "/") => {
  queryClient.clear();
  return render(
    <MemoryRouter initialEntries={[path]}>
      <ThemeProvider>
      <SessionProvider>
        <App />
      </SessionProvider>
      </ThemeProvider>
    </MemoryRouter>,
  );
};
const stepHeading = (name: string) => screen.findByRole("heading", { level: 2, name });
const click = (user: ReturnType<typeof userEvent.setup>, name: string) => user.click(screen.getByRole("button", { name }));

describe("Assistente de boas-vindas (RF-CAD-04)", () => {
  it("CA2, CA3, CA5: o Início leva ao assistente; pular e voltar; Continuar Depois vale até o próximo login", async () => {
    await login();
    const user = userEvent.setup();
    const first = show();
    expect(await stepHeading("Academia")).toBeInTheDocument();
    await click(user, "Pular");
    expect(await stepHeading("Modalidades")).toBeInTheDocument();
    await click(user, "Voltar");
    expect(await stepHeading("Academia")).toBeInTheDocument();
    await click(user, "Pular");
    await stepHeading("Modalidades");
    await click(user, "Continuar Depois");
    expect(await screen.findByRole("heading", { name: "Olá, Ana" })).toBeInTheDocument();
    first.unmount();

    await login();
    show();
    expect(await stepHeading("Modalidades")).toBeInTheDocument();
  });

  it("RN-CAD-10: a etapa 2 mostra em Suas Modalidades as que já estão ativas, como as do cadastro", async () => {
    await login();
    const catalog = (await (await fetch("/api/v1/modalities")).json()) as { id: string; name: string }[];
    for (const name of ["Judô", "Karatê"]) {
      const { id } = catalog.find((m) => m.name === name)!;
      await fetch(`/api/v1/modalities/${id}/activation`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ active: true }) });
    }
    const user = userEvent.setup();
    show();
    await stepHeading("Academia");
    await click(user, "Pular");
    await stepHeading("Modalidades");
    const mine = await screen.findByRole("region", { name: "Suas Modalidades" });
    expect(within(mine).getByRole("button", { name: "Graduação Judô" })).toBeInTheDocument();
    expect(within(mine).getByRole("button", { name: "Graduação Karatê" })).toBeInTheDocument();
    expect(within(mine).getAllByRole("listitem")).toHaveLength(2);
  });

  it("CA6, CA8: atalhos das etapas 4 e 6, turmas antes de planos (#1199 CA8), aviso das puladas, concluir e não voltar", async () => {
    await login();
    const user = userEvent.setup();
    const first = show();
    await stepHeading("Academia");
    for (const name of ["Modalidades", "Faixas Etárias", "Professores e Turmas"]) {
      await click(user, "Pular");
      await stepHeading(name);
    }
    expect(screen.getByRole("link", { name: "Novo Professor" })).toHaveAttribute("href", "/professores/novo");
    expect(screen.getByRole("link", { name: "Nova Turma" })).toBeInTheDocument();
    await click(user, "Pular");
    await stepHeading("Planos");
    expect(await screen.findByRole("button", { name: "Novo Plano" })).toBeInTheDocument();
    await click(user, "Pular");
    await stepHeading("Alunos");
    expect(screen.getByRole("link", { name: "Cadastro Rápido" })).toBeInTheDocument();
    expect(screen.queryByText(/importa/i)).not.toBeInTheDocument();
    await click(user, "Pular");
    await stepHeading("Pagamento");
    expect(screen.getByText(/Etapas puladas:.*Professores e Turmas, Planos, Alunos/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Pular" })).not.toBeInTheDocument();
    const pix = await screen.findByLabelText("Chave Pix da Academia");
    await user.clear(pix);
    await user.type(pix, "pix@exemplo.test");
    await click(user, "Voltar");
    await stepHeading("Alunos");
    await click(user, "Salvar e Continuar");
    await stepHeading("Pagamento");
    expect(await screen.findByLabelText("Chave Pix da Academia")).toHaveValue("pix@exemplo.test");
    await click(user, "Concluir e Ir para o Início");
    expect(await screen.findByRole("heading", { name: "Olá, Ana" })).toBeInTheDocument();
    first.unmount();

    await login();
    show();
    expect(await screen.findByRole("heading", { name: "Olá, Ana" })).toBeInTheDocument();
  });

  it("CA7: a etapa 1 recusa nome vazio e CEP inválido e grava organização e unidade", async () => {
    await login();
    const user = userEvent.setup();
    show();
    const name = await screen.findByLabelText(/Nome/);
    const cep = await screen.findByLabelText("CEP");
    await user.clear(name);
    await user.clear(cep);
    await user.type(cep, "123");
    await click(user, "Salvar e Continuar");
    expect(screen.getByText("Informe o CEP com 8 dígitos.")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Academia" })).toBeInTheDocument();

    await user.type(name, "Academia Nova");
    await user.clear(cep);
    await user.type(cep, "20040020");
    await user.type(screen.getByLabelText("Cidade"), " RJ");
    await click(user, "Salvar e Continuar");
    expect(await stepHeading("Modalidades")).toBeInTheDocument();
    const saved = (await (await fetch("/api/v1/organization")).json()) as { name: string };
    expect(saved.name).toBe("Academia Nova");
  });

  it("CA2: Coordenador sem assistente e falha na consulta veem o Início; outro perfil não entra", async () => {
    await login("ana@exemplo.com");
    const first = show("/assistente");
    expect(await screen.findByRole("heading", { name: "Olá, Ana" })).toBeInTheDocument();
    first.unmount();

    await login();
    server.use(http.get("/api/v1/organization/onboarding", () => HttpResponse.json({ code: "X", message: "m", changed: false, fields: [], traceId: "t" }, { status: 500 })));
    const second = show();
    expect(await screen.findByRole("heading", { name: "Olá, Ana" })).toBeInTheDocument();
    second.unmount();

    await login("admin@exemplo.com");
    show("/assistente");
    await waitFor(() => expect(screen.queryByRole("button", { name: "Continuar Depois" })).not.toBeInTheDocument());
    expect(await screen.findByRole("main")).toBeInTheDocument();
  });

  it.each([false, true])("CA11: erro com tentar de novo e sem violações do axe (escuro: %s)", async (dark) => {
    setDevicePrefersDark(dark);
    await login();
    const { container, unmount } = show("/assistente");
    await screen.findByLabelText("CEP");
    expect(await axeViolations(container)).toEqual([]);
    unmount();
    server.use(http.get("/api/v1/organization/onboarding", () => HttpResponse.json({ code: "X", message: "m", changed: false, fields: [], traceId: "t" }, { status: 500 })));
    show("/assistente");
    expect(await screen.findByRole("button", { name: /Tentar/ })).toBeInTheDocument();
  });
});
