import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { rowAction } from "@/test/filters";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { App } from "@/App";
import {
  SessionProvider,
  type SessionView,
} from "@/features/auth/SessionProvider";
import { mockPermissions } from "@/mocks/permissions";
import { server } from "@/mocks/server";
import { expectTeacherAtHome, portalShellOk } from "@/test/portalShell";
import { axeViolations } from "@/test/axe";
import { LocationProbe, currentLocation } from "@/test/location";
import { setDevicePrefersDark } from "@/test/device";
import { ThemeProvider } from "@/theme/ThemeProvider";
import type { Modality, ModalityRequest } from "./useModalities";

const session = (role: string): SessionView => ({
  account: { id: "a", email: "x@x.com", name: "X" },
  links: [
    {
      id: "l1",
      organizationId: "o",
      organizationName: "Alfa",
      role,
      unitIds: [],
    },
  ],
  activeLinkId: "l1",
  twoFactor: { enabled: false, required: false },
});
const modality = (
  id: string,
  name: string,
  active: boolean,
  canManage = true,
  extra: Partial<Modality> = {},
): Modality => ({ id, name, active, canManage, graduationEnabled: false, levelCount: 0, activeClasses: 0, activeStudents: 0, ...extra });

const THREE = ["Boxe Adulto · Noite", "Boxe Iniciante", "Boxe Avançado"];
let items: Modality[];
let posts: unknown[];
let blockers: string[];
let blockedStudents: number;

function setup(
  role: string,
  over: { list?: () => Response | Promise<Response>; at?: string } = {},
) {
  const manage = role === "COORDINATOR";
  items = [
    modality("m1", "Boxe", true, manage, { graduationEnabled: true, levelCount: 19, activeClasses: 6, activeStudents: 84 }),
    modality("m2", "Judô", false, manage),
    modality("m3", "Jiu-Jitsu", false, manage),
  ];
  posts = [];
  blockers = THREE;
  blockedStudents = 63;
  server.use(
    http.get("/api/v1/auth/session", () => HttpResponse.json(session(role))),
    portalShellOk, // o Professor usa a moldura do portal (issue 789)
    http.get("/api/v1/permissions", () =>
      HttpResponse.json({ permissions: mockPermissions(role) }),
    ),
    http.get("/api/v1/units/current", () => new HttpResponse(null, { status: 404 })),
    http.get(
      "/api/v1/modalities",
      over.list ?? (() => HttpResponse.json(items)),
    ),
    http.put(
      "/api/v1/modalities/:id/activation",
      async ({ request, params }) => {
        const { active } = (await request.json()) as { active: boolean };
        if (params.id === "m1" && !active) {
          return HttpResponse.json(
            {
              code: "MODALITY_IN_USE",
              fields: [
                { field: "activeClasses", message: String(blockers.length) },
                { field: "activeStudents", message: String(blockedStudents) },
                ...blockers.map((message) => ({ field: "class", message })),
              ],
            },
            { status: 409 },
          );
        }
        items = items.map((m) => (m.id === params.id ? { ...m, active } : m));
        return HttpResponse.json(items.find((m) => m.id === params.id));
      },
    ),
    http.post("/api/v1/modalities/requests", async ({ request }) => {
      const body = (await request.json()) as {
        name: string;
        note: string | null;
      };
      posts.push(body);
      if (body.name === "Judo")
        return HttpResponse.json(
          { code: "ALREADY_IN_CATALOG", fields: [] },
          { status: 409 },
        );
      const created: ModalityRequest = {
        id: "r1",
        name: body.name,
        note: body.note,
        status: "OPEN",
        createdAt: "2026-10-19T12:00:00Z",
      };
      return HttpResponse.json(created, { status: 201 });
    }),
  );
  return render(
    <ThemeProvider>
      <MemoryRouter initialEntries={[over.at ?? "/configuracoes/academia?aba=modalidades"]}>
        <LocationProbe />
        <SessionProvider>
          <App />
        </SessionProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
}

const ready = async () => {
  await screen.findByRole("heading", { name: /^Academia$/i, level: 1 });
  // O título é o mesmo em todas as abas: espera o conteúdo da aba.
  await waitFor(() => expect(screen.queryByText("Carregando…")).toBeNull());
};
const block = (name: string) =>
  screen.getByRole("heading", { name }).closest("section")!;
const names = (title: string) =>
  within(block(title)).queryAllByRole("listitem").map((li) => li.querySelector("p")!.textContent);

describe("ModalitiesTab", () => {
  it("CA1, CA2: o Coordenador vê subtítulo, os cartões com a linha de graduação, a nota e o pedido no topo; ativar move o cartão e avisa", async () => {
    const user = userEvent.setup();
    setup("COORDINATOR");
    await ready();
    expect(screen.queryByText(/O Coordenador ativa para a organização/)).toBeNull();
    expect(names("Suas Modalidades")).toEqual(["Boxe"]);
    expect(within(block("Suas Modalidades")).getByText("6 turmas · 84 alunos")).toBeInTheDocument();
    expect(within(block("Suas Modalidades")).getByRole("button", { name: /^Ações de Boxe$/i })).toBeInTheDocument();
    expect(names("Disponíveis para Ativar")).toEqual(["Judô", "Jiu-Jitsu"]);
    expect(within(block("Disponíveis para Ativar")).getAllByText("Catálogo ctcore")).toHaveLength(2);
    expect(screen.queryByText(/Variações como No-Gi, Kids ou Competição ficam no nome da turma\./)).toBeNull();
    // 920 CA6: o pedido fica abaixo de "Disponíveis"
    expect(block("Disponíveis para Ativar").compareDocumentPosition(screen.getByRole("button", { name: /^Não Achei Minha Modalidade$/i }))).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    await user.click(within(block("Disponíveis para Ativar")).getByRole("button", { name: /Ativar\s*Judô/ }));
    await waitFor(() => expect(names("Suas Modalidades")).toEqual(["Boxe", "Judô"]));
    expect(names("Disponíveis para Ativar")).toEqual(["Jiu-Jitsu"]);
    expect(screen.getByTestId("toast-live")).toHaveTextContent("Judô ativada.");
  });

  it("issue 633 CA2, CA3, CA4: contagens no plural certo, selo só com graduação ligada, 'Sem Turmas' só sem turma, botão Graduação e menu só com Desativar", async () => {
    const user = userEvent.setup();
    setup("COORDINATOR");
    items = [
      modality("m1", "Jiu-Jitsu", true, true, { graduationEnabled: true, levelCount: 19, activeClasses: 6, activeStudents: 84 }),
      modality("m2", "Judô", true, true, { levelCount: 3 }),
    ];
    server.use(
      http.get("/api/v1/modalities/:id/graduation", () => HttpResponse.json({ enabled: true, requireOriginProof: false, canManage: true, levels: [], catalogLevels: [] })),
      http.get("/api/v1/age-ranges", () => HttpResponse.json({ canManage: true, items: [], lastChange: null })),
    );
    await ready();
    const card = (name: string) => within(block("Suas Modalidades")).getByText(name, { selector: "p" }).closest("li")!;
    const bjj = card("Jiu-Jitsu");
    const judo = card("Judô");
    expect(bjj).toHaveTextContent("6 turmas · 84 alunos");
    expect(judo).toHaveTextContent("0 turmas · 0 alunos");
    expect(within(judo).getByText("Sem Turmas")).toBeInTheDocument();
    expect(within(bjj).queryByText("Sem Turmas")).toBeNull();
    expect(within(bjj).getByText("Graduação · 19 níveis")).toBeInTheDocument();
    expect(within(judo).queryAllByText(/Graduação/).map((e) => e.closest("button")?.textContent)).toEqual(["Graduação Judô"]);
    expect(within(bjj).getByRole("button", { name: /Graduação\s*Jiu-Jitsu/ })).toBeInTheDocument();
    await user.click(within(judo).getByRole("button", { name: /^Ações de Judô$/i }));
    expect(screen.getAllByRole("menuitem").map((i) => i.textContent)).toEqual(["Desativar"]);
  });

  it("issue 1318: sem níveis o cartão não tem botão e 'Criar Graduação' fica no menu; salvo o primeiro nível, o botão aparece", async () => {
    const user = userEvent.setup();
    setup("COORDINATOR");
    items = [modality("m1", "Boxe", true)];
    server.use(
      http.get("/api/v1/modalities/:id/graduation", () => HttpResponse.json({ enabled: false, requireOriginProof: false, canManage: true, levels: [], catalogLevels: [] })),
      http.get("/api/v1/age-ranges", () => HttpResponse.json({ canManage: true, items: [], lastChange: null })),
      http.put("/api/v1/modalities/:id/graduation", async ({ request }) => {
        const body = (await request.json()) as object;
        items = [modality("m1", "Boxe", true, true, { graduationEnabled: true, levelCount: 1 })];
        return HttpResponse.json({ ...body, canManage: true, catalogLevels: [] });
      }),
    );
    await ready();
    expect(within(block("Suas Modalidades")).queryByRole("button", { name: /^Graduação/ })).toBeNull();
    await user.click(screen.getByRole("button", { name: /^Ações de Boxe$/i }));
    expect(screen.getAllByRole("menuitem").map((i) => i.textContent)).toEqual(["Criar Graduação", "Desativar"]);
    await user.click(screen.getByRole("menuitem", { name: /^Criar Graduação$/i }));
    const dialog = await screen.findByRole("dialog", { name: /^Graduação · Boxe$/i });
    await user.click(await within(dialog).findByRole("button", { name: /^Adicionar Nível$/i }));
    await user.type(within(dialog).getByLabelText("Nome do nível 1"), "Branca");
    await user.click(within(dialog).getByRole("button", { name: /^Salvar$/i }));
    expect(await within(block("Suas Modalidades")).findByRole("button", { name: /Graduação\s*Boxe/ })).toBeInTheDocument();
    expect(within(block("Suas Modalidades")).getByText("Graduação · 1 nível")).toBeInTheDocument();
  });

  it("issue 633 CA4: o botão Graduação do cartão abre a janela da modalidade", async () => {
    const user = userEvent.setup();
    setup("COORDINATOR");
    server.use(
      http.get("/api/v1/modalities/:id/graduation", () => HttpResponse.json({ enabled: true, requireOriginProof: false, canManage: true, levels: [], catalogLevels: [] })),
      http.get("/api/v1/age-ranges", () => HttpResponse.json({ canManage: true, items: [], lastChange: null })),
    );
    await ready();
    await user.click(within(block("Suas Modalidades")).getByRole("button", { name: /Graduação\s*Boxe/ }));
    expect(await screen.findByRole("dialog", { name: /^Graduação · Boxe$/i })).toBeInTheDocument();
  });

  it("CA4: o Administrador vê a faixa e a tabela só de consulta, sem os botões do Coordenador", async () => {
    setup("ADMINISTRATOR");
    await ready();
    expect(screen.queryByText(/Catálogo da organização · só consulta/)).toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent("Só o Dono ativa modalidades e edita a graduação.");
    const table = screen.getByRole("table", { name: /^Modalidades da Academia$/i });
    const boxe = within(table).getByRole("row", { name: /Boxe/ });
    expect(boxe).toHaveTextContent("Ligada · 19 níveis");
    expect(boxe).toHaveTextContent("Ativa");
    expect(within(table).getByRole("row", { name: /Judô/ })).toHaveTextContent("Disponível");
    expect(screen.queryByRole("button", { name: /Ativar|Desativar|Não achei/ })).toBeNull();
    expect(screen.queryByRole("heading", { name: /^Suas Modalidades$/i })).toBeNull();
  });

  it("CA1: 'Suas modalidades' vazio orienta a ativar; carregando e erro com nova tentativa", async () => {
    const user = userEvent.setup();
    let calls = 0;
    setup("COORDINATOR", {
      list: () =>
        ++calls === 1
          ? HttpResponse.json({ code: "INTERNAL_ERROR" }, { status: 500 })
          : HttpResponse.json([modality("m2", "Judô", false)]),
    });
    expect(screen.getByRole("status")).toHaveTextContent("Carregando");
    const retry = await screen.findByRole("button", { name: /^Tentar de Novo$/i });
    expect(screen.getByRole("tablist", { name: /^Seções da Academia$/i })).toBeInTheDocument();
    await user.click(retry);
    await ready();
    expect(within(block("Suas Modalidades")).getByText(/Ative uma da lista/)).toBeInTheDocument();
  });

  it("CA12: catálogo sem itens mostra o estado vazio", async () => {
    setup("COORDINATOR", { list: () => HttpResponse.json([]) });
    expect(await screen.findByRole("heading", { name: /^Nenhuma Modalidade no Catálogo$/i })).toBeInTheDocument();
    expect(screen.getByRole("tablist", { name: /^Seções da Academia$/i })).toBeInTheDocument();
  });

  it("CA12: o 403 do servidor mostra o estado sem permissão", async () => {
    setup("COORDINATOR", { list: () => HttpResponse.json({ code: "FORBIDDEN" }, { status: 403 }) });
    expect(await screen.findByRole("heading", { name: /^Você Não Tem Acesso$/i })).toBeInTheDocument();
    expect(screen.getByRole("tablist", { name: /^Seções da Academia$/i })).toBeInTheDocument();
  });

  it("#747 CA5, CA6: o endereço antigo leva à aba Modalidades, com Academia marcada no menu; Professor não entra", async () => {
    for (const role of ["COORDINATOR", "ADMINISTRATOR"]) {
      const view = setup(role, { at: "/configuracoes/modalidades" });
      await ready();
      expect(currentLocation().pathname + currentLocation().search).toBe("/configuracoes/academia?aba=modalidades");
      expect(screen.getByRole("tab", { name: /^Modalidades$/i })).toHaveAttribute("aria-selected", "true");
      expect(screen.getAllByRole("link", { name: /^Academia$/i })[0]).toHaveAttribute("aria-current", "page");
      expect(screen.queryByRole("link", { name: /^Modalidades$/i })).toBeNull();
      view.unmount();
    }
    for (const at of ["/configuracoes/modalidades", "/configuracoes/academia?aba=modalidades"]) {
      const view = setup("TEACHER", { at });
      await expectTeacherAtHome();
      expect(screen.queryByRole("tablist")).toBeNull();
      view.unmount();
    }
  });

  it("CA5, CA2: MODALITY_IN_USE abre a janela com as turmas por unidade e os alunos; 'Entendi' fecha e a modalidade segue ativa", async () => {
    const user = userEvent.setup();
    setup("COORDINATOR");
    await ready();
    await rowAction(user, block("Suas Modalidades"), "Ações de Boxe", "Desativar");
    const dialog = await screen.findByRole("dialog", { name: /^Desativar Modalidade$/i });
    expect(within(dialog).getByRole("alert")).toHaveTextContent("Não dá para desativar o Boxe agora");
    expect(dialog).toHaveTextContent("3 turmas ativas: Boxe Adulto · Noite, Boxe Iniciante e Boxe Avançado");
    expect(dialog).toHaveTextContent("63 alunos com Boxe ativo");
    expect(dialog).toHaveTextContent("Desative as turmas e encerre ou transfira as matrículas de Boxe antes.");
    expect(dialog.textContent).not.toMatch(/\(s\)/);
    await user.click(within(dialog).getByRole("button", { name: /^Entendi$/i }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(names("Suas Modalidades")).toEqual(["Boxe"]);
  });

  it("CA5: com uma turma e um aluno o texto fica no singular", async () => {
    const user = userEvent.setup();
    setup("COORDINATOR");
    blockers = ["Boxe Adulto"];
    blockedStudents = 1;
    await ready();
    await rowAction(user, block("Suas Modalidades"), "Ações de Boxe", "Desativar");
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("1 turma ativa: Boxe Adulto");
    expect(dialog).toHaveTextContent("1 aluno com Boxe ativo");
  });

  it("CA5 (776): falha ao ativar mostra o erro no aviso e o cartão fica onde estava", async () => {
    const user = userEvent.setup();
    setup("COORDINATOR");
    server.use(http.put("/api/v1/modalities/:id/activation", () => HttpResponse.json({ code: "INTERNAL_ERROR" }, { status: 500 })));
    await ready();
    await user.click(within(block("Disponíveis para Ativar")).getByRole("button", { name: /Ativars*Judô/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/nada foi salvo/);
    expect(names("Suas Modalidades")).toEqual(["Boxe"]);
  });

  it("CA2: sem impedimento desativa direto, move o cartão e avisa", async () => {
    const user = userEvent.setup();
    setup("COORDINATOR");
    items = [modality("m1", "Boxe", true), modality("m2", "Judô", true)];
    await ready();
    await rowAction(user, block("Suas Modalidades"), "Ações de Judô", "Desativar");
    await waitFor(() => expect(names("Disponíveis para Ativar")).toEqual(["Judô"]));
    expect(screen.getByTestId("toast-live")).toHaveTextContent("Judô desativada.");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("CA3: não há bloco de pedidos; nome curto mostra o erro no campo sem enviar; dados válidos fecham e avisam; 409 aparece no campo", async () => {
    const user = userEvent.setup();
    setup("COORDINATOR");
    await ready();
    expect(screen.queryByRole("heading", { name: /^Pedidos enviados$/i })).toBeNull();
    await user.click(screen.getByRole("button", { name: /^Não Achei Minha Modalidade$/i }));
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText("Nome da Modalidade"), "a");
    await user.click(within(dialog).getByRole("button", { name: /^Enviar Pedido$/i }));
    expect(within(dialog).getByRole("alert")).toHaveTextContent("2 a 60 caracteres");
    expect(posts).toEqual([]);
    const name = within(dialog).getByLabelText("Nome da Modalidade");
    await user.clear(name);
    await user.type(name, "Judo");
    await user.click(within(dialog).getByRole("button", { name: /^Enviar Pedido$/i }));
    expect(await within(dialog).findByText(/já existe no catálogo/)).toBeInTheDocument();
    await user.clear(name);
    await user.type(name, "Sambo");
    await user.type(within(dialog).getByLabelText("Observação (Opcional)"), "Temos turma");
    await user.click(within(dialog).getByRole("button", { name: /^Enviar Pedido$/i }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(posts.at(-1)).toEqual({ name: "Sambo", note: "Temos turma" });
    expect(screen.getByText("Pedido Enviado")).toBeInTheDocument();
    expect(screen.queryByText("Sambo")).toBeNull();
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])(
    "CA12: a 360 px não tem violações no axe no tema %s, com a lista, a janela de pedido e a de desativar",
    async (_n, dark) => {
      const user = userEvent.setup();
      setDevicePrefersDark(dark);
      window.innerWidth = 360;
      const { container } = setup("COORDINATOR");
      await ready();
      expect(await axeViolations(container)).toEqual([]);
      await user.click(screen.getByRole("button", { name: /^Não Achei Minha Modalidade$/i }));
      await screen.findByRole("dialog");
      expect(await axeViolations(document.body)).toEqual([]);
      await user.click(screen.getByRole("button", { name: /^Cancelar$/i }));
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      await rowAction(user, block("Suas Modalidades"), "Ações de Boxe", "Desativar");
      await screen.findByRole("dialog", { name: /^Desativar Modalidade$/i });
      expect(await axeViolations(document.body)).toEqual([]);
    },
  );
});
