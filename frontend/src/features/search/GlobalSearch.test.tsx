import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter, useLocation } from "react-router";
import { App } from "@/App";
import { SessionProvider, type SessionView } from "@/features/auth/SessionProvider";
import { mockSearch } from "@/mocks/busca";
import { mockPermissions } from "@/mocks/permissions";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { ThemeProvider } from "@/theme/ThemeProvider";

const link = (role: string) => ({ id: "l1", organizationId: "o", organizationName: "Alfa", role, unitIds: [] });
const session = (role: string): SessionView => ({ account: { id: "a", email: "x@x.com", name: "X" }, links: [link(role)], activeLinkId: "l1", twoFactor: { enabled: false, required: false } });
const ADULTO = "00000000-0000-0000-0000-000000000701";

function Where() {
  const l = useLocation();
  return <output data-testid="where">{l.pathname + l.search}</output>;
}

function setup(role = "COORDINATOR") {
  server.use(
    http.get("/api/v1/auth/session", () => HttpResponse.json(session(role))),
    http.get("/api/v1/permissions", () => HttpResponse.json({ permissions: mockPermissions(role) })),
    http.get("/api/v1/search", ({ request }) => {
      const p = new URL(request.url).searchParams;
      return HttpResponse.json(mockSearch(p.get("q"), p.get("unitId")));
    }),
  );
  window.innerWidth = 1440;
  render(
    <ThemeProvider>
      <MemoryRouter initialEntries={["/configuracoes/visao-geral"]}>
        <SessionProvider>
          <App />
          <Where />
        </SessionProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
}

const field = async () => (await screen.findAllByRole("button", { name: /Abrir busca|Buscar pessoa/ }))[0];
async function open(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await field());
  return screen.findByRole("combobox", { name: "Buscar" });
}

// RF-BUS-01
describe("GlobalSearch", () => {
  it("CA15: Coordenador e Administrador têm o campo na barra; o Professor não", async () => {
    setup("ADMINISTRATOR");
    expect(await field()).toBeInTheDocument();
  });

  it("CA15: o Professor, na moldura do portal, não tem busca", async () => {
    setup("TEACHER");
    await screen.findByRole("main");
    expect(screen.queryByRole("button", { name: /Abrir busca|Buscar pessoa/ })).not.toBeInTheDocument();
  });

  it("CA13/CA11: Ctrl+K abre; Enter escolhe o aluno, abre a ficha e fecha a janela", async () => {
    const user = userEvent.setup();
    setup();
    await field();
    await user.keyboard("{Control>}k{/Control}");
    const box = await screen.findByRole("combobox", { name: "Buscar" });
    await user.type(box, "adulto");
    const option = await screen.findByRole("option", { name: /Fictício Aluno · Unidade Centro · 35 anos/ });
    expect(option).toHaveTextContent("Aluno · Unidade Centro · 35 anos");
    await user.keyboard("{Enter}");
    await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent(`/alunos/${ADULTO}`));
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
  });

  it("CA13: setas movem a opção ativa e Esc fecha devolvendo o foco ao campo", async () => {
    const user = userEvent.setup();
    setup();
    const trigger = await field();
    const box = await open(user);
    await user.type(box, "silva");
    await screen.findAllByRole("option");
    expect(screen.getAllByRole("option")[0]).toHaveAttribute("aria-selected", "true");
    await user.keyboard("{ArrowDown}");
    expect(screen.getAllByRole("option")[1]).toHaveAttribute("aria-selected", "true");
    await user.keyboard("{ArrowUp}{ArrowUp}");
    expect(screen.getAllByRole("option").at(-1)).toHaveAttribute("aria-selected", "true");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("combobox")).not.toBeInTheDocument());
    expect(trigger).toHaveFocus();
  });

  it("CA9: homônimos se distinguem pela segunda linha", async () => {
    const user = userEvent.setup();
    setup();
    await user.type(await open(user), "joao silva");
    const options = await screen.findAllByRole("option", { name: /João Silva/ });
    expect(options.map((o) => o.textContent)).toEqual(expect.arrayContaining([expect.stringContaining("Unidade Centro · 30 anos"), expect.stringContaining("Unidade Norte · 41 anos")]));
  });

  it("CA12: 'Ver todos' abre a lista com ?q= só com termo por nome; com dígito ou @ não aparece", async () => {
    const user = userEvent.setup();
    setup();
    const box = await open(user);
    await user.type(box, "silva");
    await user.click(await screen.findByRole("option", { name: "Ver todos de Pessoas" }));
    await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent("/alunos?q=silva"));
    // O servidor diz que há mais de 5, mas o termo tem dígito: a lista não filtra por ele.
    server.use(http.get("/api/v1/search", () => HttpResponse.json(mockSearch("silva", null))));
    const again = await open(user);
    await user.type(again, "silva 1");
    await screen.findAllByRole("option");
    expect(screen.queryByRole("option", { name: /Ver todos/ })).not.toBeInTheDocument();
  });

  it("CA10: telas e ações aparecem pelo sinônimo, só as do perfil", async () => {
    const user = userEvent.setup();
    setup();
    await user.type(await open(user), "faixa");
    expect(await screen.findByRole("option", { name: "Graduações" })).toBeInTheDocument();
    expect(screen.getByText("Telas e ações")).toBeInTheDocument();
  });

  it("CA14: nada encontrado, erro com Tentar de novo e sem permissão", async () => {
    const user = userEvent.setup();
    setup();
    let status = 500;
    server.use(http.get("/api/v1/search", () => HttpResponse.json({ code: "X" }, { status })));
    const box = await open(user);
    await user.type(box, "zzzz");
    await user.click(await screen.findByRole("button", { name: "Tentar de Novo" }));
    status = 403;
    await user.click(await screen.findByRole("button", { name: "Tentar de Novo" }));
    expect(await screen.findByText("Você Não Tem Acesso")).toBeInTheDocument();
    server.use(http.get("/api/v1/search", () => HttpResponse.json({ people: [], peopleTotal: 0, classes: [], classesTotal: 0, charges: [], chargesTotal: 0 })));
    await user.clear(box);
    await user.type(box, "yyyy");
    expect(await screen.findByText("Nada Encontrado")).toBeInTheDocument();
  });

  it("CA14: mostra o carregando enquanto a busca não volta", async () => {
    const user = userEvent.setup();
    setup();
    server.use(http.get("/api/v1/search", () => new Promise<Response>(() => {})));
    await user.type(await open(user), "ana");
    expect(await screen.findByText("Buscando…")).toBeInTheDocument();
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("CA14: janela sem violações no axe no tema %s", async (_n, dark) => {
    setDevicePrefersDark(dark);
    const user = userEvent.setup();
    setup();
    await user.type(await open(user), "silva");
    const list = await screen.findByRole("listbox");
    expect(within(list).getAllByRole("option").length).toBeGreaterThan(1);
    expect(await axeViolations(document.body)).toEqual([]);
  });

  // RF-BUS-02
  it("CA1/CA3: campo vazio mostra os atalhos; seta e Enter abrem o primeiro e fecham a janela", async () => {
    const user = userEvent.setup();
    setup();
    const box = await open(user);
    await user.click(box); // jsdom não aplica o CSS que esconde o botão de voltar, que fica com o foco
    const labels = screen.getAllByRole("option").map((o) => o.textContent);
    expect(labels).toEqual(["Cobranças", "Alunos", "Agenda", "Graduações", "Nova Matrícula", "Novo Comunicado", "Nova Turma", "Novo Professor"]);
    expect(screen.getByText("Telas mais usadas")).toBeInTheDocument();
    expect(screen.getByText("Ações rápidas")).toBeInTheDocument();
    await user.keyboard("{ArrowDown}{Enter}");
    await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent("/alunos"));
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
  });

  it("CA7: clicar em Nova Matrícula abre a tela de matrícula", async () => {
    const user = userEvent.setup();
    setup();
    await open(user);
    await user.click(screen.getByRole("option", { name: "Nova Matrícula" }));
    await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent("/alunos/nova-matricula"));
  });

  it("CA4/CA5: digitar troca os atalhos pela busca, apagar os traz de volta; 1 letra mantém os atalhos sem pedir ao servidor", async () => {
    const user = userEvent.setup();
    setup();
    let calls = 0;
    server.use(http.get("/api/v1/search", ({ request }) => {
      calls++;
      return HttpResponse.json(mockSearch(new URL(request.url).searchParams.get("q"), null));
    }));
    const box = await open(user);
    await user.type(box, "a");
    expect(screen.getByRole("option", { name: "Cobranças" })).toBeInTheDocument();
    await new Promise((r) => setTimeout(r, 400));
    expect(calls).toBe(0);
    await user.clear(box);
    await user.type(box, "silva");
    await screen.findAllByRole("option", { name: /Silva/ });
    expect(screen.queryByRole("option", { name: "Cobranças" })).not.toBeInTheDocument();
    await user.clear(box);
    expect(await screen.findByRole("option", { name: "Cobranças" })).toBeInTheDocument();
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("CA6: janela vazia sem violações no axe no tema %s", async (_n, dark) => {
    setDevicePrefersDark(dark);
    const user = userEvent.setup();
    setup();
    await open(user);
    expect(within(await screen.findByRole("listbox")).getAllByRole("option")).toHaveLength(8);
    expect(await axeViolations(document.body)).toEqual([]);
  });
});
