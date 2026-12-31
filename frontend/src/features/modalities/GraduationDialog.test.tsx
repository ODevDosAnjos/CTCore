import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { App } from "@/App";
import {
  SessionProvider,
  type SessionView,
} from "@/features/auth/SessionProvider";
import { defaultLevels } from "@/mocks/graduationDefaults";
import { mockPermissions } from "@/mocks/permissions";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { rowAction } from "@/test/filters";
import { ThemeProvider } from "@/theme/ThemeProvider";
import type { Graduation } from "./useGraduation";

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
const level = (id: string, name: string, color = "#112233") => ({
  id,
  name,
  color,
  secondaryColor: null,
  maxDegree: 4,
  minAge: 16,
  maxAge: null,
  kids: false,
});
const CATALOG = [
  { name: "Cinza", color: "#808080", secondaryColor: null, maxDegree: 4, minAge: 4, maxAge: 15, kids: true },
  { name: "Preta", color: "#000000", secondaryColor: null, maxDegree: 6, minAge: 19, maxAge: null, kids: false },
];
const RANGES = [
  { id: "r1", name: "Infantil", minAge: 4, maxAge: 12, usedIn: { count: 0, names: [] } },
  { id: "r2", name: "Juvenil", minAge: 13, maxAge: 17, usedIn: { count: 0, names: [] } },
  { id: "r3", name: "Adulto", minAge: 18, maxAge: null, usedIn: { count: 0, names: [] } },
];

let puts: { enabled: boolean; requireOriginProof: boolean; levels: { id?: string; name: string }[] }[];

function setup(
  role: string,
  over: {
    graduation?: Partial<Graduation>;
    get?: () => Response | Promise<Response>;
    put?: () => Response | Promise<Response>;
    ranges?: () => Response | Promise<Response>;
    name?: string;
  } = {},
) {
  const manage = role === "COORDINATOR";
  const graduation: Graduation = {
    enabled: true,
    requireOriginProof: false,
    canManage: manage,
    levels: [level("n1", "Branca", "#ffffff"), level("n2", "Azul", "#0000cd"), level("n3", "Roxa", "#800080")],
    catalogLevels: CATALOG,
    ...over.graduation,
  };
  puts = [];
  server.use(
    http.get("/api/v1/auth/session", () => HttpResponse.json(session(role))),
    http.get("/api/v1/permissions", () =>
      HttpResponse.json({ permissions: mockPermissions(role) }),
    ),
    http.get("/api/v1/units/current", () => new HttpResponse(null, { status: 404 })),
    http.get("/api/v1/modalities", () =>
      HttpResponse.json([
        {
          id: "m1",
          name: over.name ?? "Jiu-Jitsu",
          active: true,
          canManage: manage,
          graduationEnabled: graduation.enabled,
          levelCount: graduation.levels.length,
          activeClasses: 1,
          activeStudents: 1,
        },
      ]),
    ),
    http.get("/api/v1/age-ranges", over.ranges ?? (() => HttpResponse.json({ canManage: true, items: RANGES, lastChange: null }))),
    http.get(
      "/api/v1/modalities/:id/graduation",
      over.get ?? (() => HttpResponse.json(graduation)),
    ),
    http.put(
      "/api/v1/modalities/:id/graduation",
      over.put ??
        (async ({ request }) => {
          const body = (await request.json()) as (typeof puts)[number];
          puts.push(body);
          return HttpResponse.json({ ...body, canManage: true, catalogLevels: CATALOG });
        }),
    ),
  );
  return render(
    <ThemeProvider>
      <MemoryRouter initialEntries={["/configuracoes/academia?aba=modalidades"]}>
        <SessionProvider>
          <App />
        </SessionProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
}

// O Coordenador abre pelo botão "Graduação" do cartão; o Administrador (só consulta) pelo nome na tabela.
async function open(name = "Jiu-Jitsu") {
  const user = userEvent.setup();
  await screen.findByRole("heading", { name: /^Academia$/i, level: 1 });
  const [entry] = await screen.findAllByRole("button", { name: new RegExp(`^(Graduação\\s*)?${name}$`) });
  await user.click(entry);
  return { user, dialog: await screen.findByRole("dialog") };
}
const rowsOf = (dialog: HTMLElement) => within(dialog).queryAllByTestId("graduation-row");
const levelNames = (dialog: HTMLElement) => rowsOf(dialog).map((r) => r.querySelector(".font-medium")!.textContent);
const rowButton = (dialog: HTMLElement, name: string) =>
  within(dialog).getByRole("button", { name: new RegExp(`^${name}`) });
// Issue 1318: com o padrão pronto, os níveis ficam atrás de "Personalizar Níveis".
const ready = async (user: ReturnType<typeof userEvent.setup>, dialog: HTMLElement) => {
  await user.click(await within(dialog).findByRole("button", { name: /^Personalizar Níveis$/i }));
  return within(dialog).findAllByTestId("graduation-row");
};
// Sem níveis o cartão não tem botão: a janela abre por "Criar Graduação", no menu "⋯".
async function create(name = "Jiu-Jitsu") {
  const user = userEvent.setup();
  await screen.findByRole("heading", { name: /^Academia$/i, level: 1 });
  await screen.findByRole("button", { name: new RegExp(`^Ações de ${name}$`, "i") });
  await rowAction(user, document.body, `Ações de ${name}`, "Criar Graduação");
  return { user, dialog: await screen.findByRole("dialog") };
}
const withIds = (name: string) => defaultLevels(name).map((l, i) => ({ ...l, id: `d${i}` }));

describe("GraduationDialog", () => {
  it("issue 633 CA5: desligada, o Coordenador vê só a chave e a frase; os níveis gravados ficam fora da tela", async () => {
    setup("COORDINATOR", { graduation: { enabled: false } });
    const { dialog } = await open();
    expect(await within(dialog).findByRole("switch", { name: /^Graduação Ligada$/i })).not.toBeChecked();
    expect(within(dialog).getByText("Ligue para cadastrar faixas, cordas ou graduações desta modalidade")).toBeInTheDocument();
    expect(rowsOf(dialog)).toHaveLength(0);
    expect(within(dialog).queryByRole("button", { name: /^Adicionar Nível$/i })).toBeNull();
    expect(within(dialog).queryByRole("button", { name: /Voltar ao padrão/ })).toBeNull();
    expect(within(dialog).queryByText(/Exigir comprovante/)).toBeNull();
  });

  it("issue 633 CA5, D6: o Administrador, desligada, vê só a situação e a frase; ligada, a lista sem controles", async () => {
    setup("ADMINISTRATOR", { graduation: { enabled: false } });
    const { dialog } = await open();
    expect(await within(dialog).findByText("A graduação está desligada.")).toBeInTheDocument();
    expect(within(dialog).getByText("Ligue para cadastrar faixas, cordas ou graduações desta modalidade")).toBeInTheDocument();
    expect(within(dialog).queryByText("Azul")).toBeNull();
    expect(within(dialog).queryByText(/comprovante/)).toBeNull();
  });

  it("D6: o Administrador, ligada, vê a lista sem controles", async () => {
    setup("ADMINISTRATOR");
    const { dialog } = await open();
    expect(await within(dialog).findByText("A graduação está ligada.")).toBeInTheDocument();
    expect(within(dialog).getByText("Azul")).toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: /Salvar|Voltar ao padrão/ })).toBeNull();
    expect(within(dialog).queryByRole("textbox")).toBeNull();
  });

  it("CA12 (antigo): carregando, vazio, erro com nova tentativa (graduação ou faixas) e sem permissão", async () => {
    let calls = 0;
    setup("COORDINATOR", {
      ranges: () =>
        ++calls === 1
          ? HttpResponse.json({ code: "INTERNAL_ERROR" }, { status: 500 })
          : HttpResponse.json({ canManage: true, items: RANGES, lastChange: null }),
      graduation: { levels: [] },
    });
    const { user, dialog } = await create();
    await user.click(await within(dialog).findByRole("button", { name: /^Tentar de Novo$/i }));
    expect(await within(dialog).findByText("Nenhum Nível Ainda")).toBeInTheDocument();
  });

  it("o 403 do servidor mostra o estado sem permissão", async () => {
    setup("COORDINATOR", { get: () => HttpResponse.json({ code: "FORBIDDEN" }, { status: 403 }) });
    const { dialog } = await open();
    expect(await within(dialog).findByRole("heading", { name: /^Você Não Tem Acesso$/i })).toBeInTheDocument();
  });

  it("issue 633 CA6: desligar e salvar leva os mesmos níveis com enabled false; ligar sem nível mostra o erro e não envia", async () => {
    setup("COORDINATOR");
    const { user, dialog } = await open();
    await ready(user, dialog);
    await user.click(within(dialog).getByRole("switch", { name: /^Graduação Ligada$/i }));
    expect(rowsOf(dialog)).toHaveLength(0);
    await user.click(within(dialog).getByRole("button", { name: /^Salvar$/i }));
    await waitFor(() => expect(puts).toHaveLength(1));
    expect(puts[0].enabled).toBe(false);
    expect(puts[0].levels.map((l) => [l.id, l.name])).toEqual([["n1", "Branca"], ["n2", "Azul"], ["n3", "Roxa"]]);
  });

  it("issue 633 CA6: ligar com zero níveis mostra o erro sem enviar", async () => {
    setup("COORDINATOR", { graduation: { enabled: false, levels: [] } });
    const { user, dialog } = await create();
    expect(await within(dialog).findByRole("switch", { name: /^Graduação Ligada$/i })).toBeChecked();
    await user.click(within(dialog).getByRole("button", { name: /^Salvar$/i }));
    expect(within(dialog).getByRole("alert")).toHaveTextContent("Inclua ao menos um nível para ligar a graduação.");
    expect(puts).toEqual([]);
  });

  it("issue 633 CA8: 'Voltar ao padrão do catálogo' troca os níveis da janela sem gravar; Cancelar mantém os anteriores", async () => {
    setup("COORDINATOR");
    let { user, dialog } = await open();
    await ready(user, dialog);
    await user.click(within(dialog).getByRole("button", { name: /^Voltar ao Padrão do Catálogo$/i }));
    expect(levelNames(dialog)).toEqual(["Cinza", "Preta"]);
    expect(puts).toEqual([]);
    await user.click(within(dialog).getByRole("button", { name: /^Cancelar$/i }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    ({ user, dialog } = await open());
    await ready(user, dialog);
    expect(levelNames(dialog)).toEqual(["Branca", "Azul", "Roxa"]);
    await user.click(within(dialog).getByRole("button", { name: /^Voltar ao Padrão do Catálogo$/i }));
    await user.click(within(dialog).getByRole("button", { name: /^Salvar$/i }));
    await waitFor(() => expect(puts).toHaveLength(1));
    expect(puts[0].levels.map((l) => [l.id, l.name])).toEqual([[undefined, "Cinza"], [undefined, "Preta"]]);
  });

  it("issue 633 CA8: sem padrão no catálogo o botão não aparece", async () => {
    setup("COORDINATOR", { name: "Judô", graduation: { catalogLevels: [] } });
    const { user, dialog } = await open("Judô");
    await ready(user, dialog);
    expect(within(dialog).queryByRole("button", { name: /Voltar ao padrão/ })).toBeNull();
  });

  it("issue 633 CA9, CA10: sequência das cores em ordem com nomes; grupo por faixa etária com título e recolher", async () => {
    setup("COORDINATOR");
    const { user, dialog } = await open();
    await ready(user, dialog);
    const sequence = within(dialog).getByRole("list", { name: /^Sequência das cores dos níveis$/i });
    expect(within(sequence).getAllByRole("img").map((i) => i.getAttribute("aria-label"))).toEqual(["Branca", "Azul", "Roxa"]);
    const group = within(dialog).getByRole("button", { name: /^Adulto · 18 anos ou mais · 3 níveis$/i });
    expect(group).toHaveAttribute("aria-expanded", "true");
    await user.click(group);
    expect(group).toHaveAttribute("aria-expanded", "false");
    expect(rowsOf(dialog)).toHaveLength(0);
    await user.click(group);
    expect(rowsOf(dialog)).toHaveLength(3);
  });

  it("issue 633 CA11: clicar na linha abre só ela com os campos; erro num nível fechado abre a linha dele", async () => {
    setup("COORDINATOR");
    const { user, dialog } = await open();
    await ready(user, dialog);
    expect(within(dialog).queryByLabelText(/Nome do nível/)).toBeNull();
    await user.click(rowButton(dialog, "Azul"));
    expect(rowButton(dialog, "Azul")).toHaveAttribute("aria-expanded", "true");
    for (const label of ["Cor do nível 2", "Nome do nível 2", "Grau máximo do nível 2", "Idade mínima do nível 2", "Idade máxima do nível 2", "Nível 2 é infantil"])
      expect(within(dialog).getByLabelText(label)).toBeInTheDocument();
    expect(within(dialog).queryByLabelText(/^Nome do Nível 1$/i)).toBeNull();
    await user.click(rowButton(dialog, "Branca"));
    expect(within(dialog).queryByLabelText("Nome do nível 2")).toBeNull();
    await user.clear(within(dialog).getByLabelText("Nome do nível 1"));
    await user.click(rowButton(dialog, "Novo Nível"));
    expect(within(dialog).queryByLabelText("Nome do nível 1")).toBeNull();
    await user.click(within(dialog).getByRole("button", { name: /^Salvar$/i }));
    expect(within(dialog).getByLabelText("Nome do nível 1")).toHaveAccessibleDescription("Informe o nome com 2 a 40 caracteres.");
    await user.type(within(dialog).getByLabelText("Nome do nível 1"), "B");
    await user.click(within(dialog).getByRole("button", { name: /^Salvar$/i }));
    expect(within(dialog).getByLabelText("Nome do nível 1")).toHaveAccessibleDescription("Informe o nome com 2 a 40 caracteres.");
    expect(puts).toEqual([]);
  });

  it("issue 633 CA11: 400 do servidor abre a linha apontada com a mensagem no campo", async () => {
    setup("COORDINATOR", {
      put: () => HttpResponse.json({ code: "VALIDATION_ERROR", fields: [{ field: "levels[2].name", message: "nome repetido" }] }, { status: 400 }),
    });
    const { user, dialog } = await open();
    await within(dialog).findByRole("button", { name: /^Personalizar Níveis$/i });
    await user.click(within(dialog).getByRole("button", { name: /^Salvar$/i }));
    expect(await within(dialog).findByLabelText("Nome do nível 3")).toHaveAccessibleDescription("Nome repetido.");
  });

  it("issue 633 CA12: arrastar Roxa sobre Azul muda a ordem, a sequência e o PUT; pelo teclado, 'Descer nível 2' leva Azul para depois de Roxa", async () => {
    setup("COORDINATOR");
    const { user, dialog } = await open();
    await ready(user, dialog);
    let rows = rowsOf(dialog);
    fireEvent.dragStart(rows[2]);
    fireEvent.dragOver(rows[1]);
    fireEvent.drop(rows[1]);
    expect(levelNames(dialog)).toEqual(["Branca", "Roxa", "Azul"]);
    const sequence = within(dialog).getByRole("list", { name: /^Sequência das cores dos níveis$/i });
    expect(within(sequence).getAllByRole("img").map((i) => i.getAttribute("aria-label"))).toEqual(["Branca", "Roxa", "Azul"]);
    rows = rowsOf(dialog);
    // As setas ficam escondidas fora do foco da linha (classes de visibilidade) e aparecem com o foco.
    const arrows = within(rows[2]).getByRole("button", { name: /^Subir nível 3$/i }).parentElement!;
    expect(arrows).toHaveClass("hidden", "group-focus-within:flex");
    await user.click(within(rows[2]).getByRole("button", { name: /^Subir nível 3$/i }));
    expect(levelNames(dialog)).toEqual(["Branca", "Azul", "Roxa"]);
    await user.click(within(dialog).getByRole("button", { name: /^Descer Nível 2$/i }));
    expect(levelNames(dialog)).toEqual(["Branca", "Roxa", "Azul"]);
    await user.click(within(dialog).getByRole("button", { name: /^Salvar$/i }));
    await waitFor(() => expect(puts).toHaveLength(1));
    expect(puts[0].levels.map((l) => l.id)).toEqual(["n1", "n3", "n2"]);
  });

  it("issue 633 CA13: Excluir fica no '⋯' da linha; sem lixeira visível; a ordem gravada é a mostrada", async () => {
    setup("COORDINATOR", {
      graduation: { levels: [{ ...level("n2", "Cinza"), minAge: 4, maxAge: 15, kids: true }, level("n1", "Branca"), level("n3", "Roxa")] },
    });
    const { user, dialog } = await open();
    await ready(user, dialog);
    expect(within(dialog).queryByRole("button", { name: /Remover|Excluir/ })).toBeNull();
    expect(levelNames(dialog)).toEqual(["Cinza", "Branca", "Roxa"]);
    await rowAction(user, dialog, "Ações do nível 2", "Excluir");
    expect(levelNames(dialog)).toEqual(["Cinza", "Roxa"]);
    await user.click(within(dialog).getByRole("button", { name: /^Adicionar Nível$/i }));
    await user.type(within(dialog).getByLabelText("Nome do nível 3"), "Marrom");
    await user.click(within(dialog).getByRole("switch", { name: /^Exigir Comprovante da Graduação de Origem$/i }));
    await user.click(within(dialog).getByRole("button", { name: /^Salvar$/i }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(puts[0].requireOriginProof).toBe(true);
    expect(puts[0].levels.map((l) => [l.id, l.name])).toEqual([["n2", "Cinza"], ["n3", "Roxa"], [undefined, "Marrom"]]);
    expect(screen.getByText("Sistema de Graduação Salvo")).toBeInTheDocument();
  });

  it("CA6 (antigo): grau máximo vai de 0 a 10 e idade de 0 a 120; o dígito a mais não entra", async () => {
    setup("COORDINATOR");
    const { user, dialog } = await open();
    await ready(user, dialog);
    await user.click(rowButton(dialog, "Branca"));
    const grau = within(dialog).getByLabelText("Grau máximo do nível 1");
    await user.clear(grau);
    await user.type(grau, "11");
    expect(grau).toHaveValue("1");
    const idade = within(dialog).getByLabelText("Idade máxima do nível 1");
    await user.clear(idade);
    await user.type(idade, "121");
    expect(idade).toHaveValue("12");
  });

  it("issue 1318: com níveis, mostra as cores, o aviso e o comprovante; 'Personalizar Níveis' abre e fecha a edição", async () => {
    setup("COORDINATOR");
    const { user, dialog } = await open();
    const customize = await within(dialog).findByRole("button", { name: /^Personalizar Níveis$/i });
    expect(customize).toHaveAttribute("aria-expanded", "false");
    expect(within(dialog).getByRole("list", { name: /^Sequência das cores dos níveis$/i })).toBeInTheDocument();
    expect(within(dialog).getByText("Confira os níveis e ajuste ao padrão da sua academia.")).toBeInTheDocument();
    expect(within(dialog).getByRole("switch", { name: /^Exigir Comprovante da Graduação de Origem$/i })).toBeInTheDocument();
    expect(rowsOf(dialog)).toHaveLength(0);
    expect(within(dialog).queryByRole("button", { name: /Voltar ao padrão|Adicionar Nível/i })).toBeNull();
    expect(await axeViolations(document.body)).toEqual([]);
    await user.click(customize);
    expect(customize).toHaveAttribute("aria-expanded", "true");
    expect(rowsOf(dialog)).toHaveLength(3);
    await user.click(customize);
    expect(rowsOf(dialog)).toHaveLength(0);
  });

  it("issue 1318: erro geral dos níveis aparece com a edição fechada", async () => {
    setup("COORDINATOR", {
      put: () => HttpResponse.json({ code: "VALIDATION_ERROR", fields: [{ field: "levels", message: "o nível Azul tem 2 alunos" }] }, { status: 400 }),
    });
    const { user, dialog } = await open();
    await within(dialog).findByRole("button", { name: /^Personalizar Níveis$/i });
    await user.click(within(dialog).getByRole("button", { name: /^Salvar$/i }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(/Azul tem 2 alunos/i);
    expect(rowsOf(dialog)).toHaveLength(0);
  });

  it("issue 1318: erro num grupo recolhido abre o grupo, que continua aberto ao corrigir", async () => {
    setup("COORDINATOR", {
      put: () => HttpResponse.json({ code: "VALIDATION_ERROR", fields: [{ field: "levels[2].name", message: "nome repetido" }] }, { status: 400 }),
    });
    const { user, dialog } = await open();
    await ready(user, dialog);
    await user.click(within(dialog).getByRole("button", { name: /^Adulto · / }));
    expect(rowsOf(dialog)).toHaveLength(0);
    await user.click(within(dialog).getByRole("button", { name: /^Salvar$/i }));
    await user.type(await within(dialog).findByLabelText("Nome do nível 3"), "x");
    expect(within(dialog).getByLabelText("Nome do nível 3")).toBeInTheDocument();
  });

  it("issue 1318 D6: sem níveis, abre ligada e já na edição, sem aviso nem 'Personalizar Níveis'", async () => {
    setup("COORDINATOR", { name: "Boxe", graduation: { enabled: false, levels: [], catalogLevels: [] } });
    const { user, dialog } = await create("Boxe");
    expect(await within(dialog).findByRole("switch", { name: /^Graduação Ligada$/i })).toBeChecked();
    expect(within(dialog).queryByRole("button", { name: /Personalizar/i })).toBeNull();
    expect(within(dialog).queryByText(/Confira os níveis/)).toBeNull();
    await user.click(within(dialog).getByRole("button", { name: /^Adicionar Nível$/i }));
    await user.type(within(dialog).getByLabelText("Nome do nível 1"), "Branca");
    expect(within(dialog).queryByRole("button", { name: /Personalizar/i })).toBeNull();
    await user.click(within(dialog).getByRole("button", { name: /^Salvar$/i }));
    await waitFor(() => expect(puts).toHaveLength(1));
    expect(puts[0].enabled).toBe(true);
  });

  it.each(["Judô", "Karatê"])("issue 1318 D2: ligar e salvar o padrão do %s não muda a ordem, e a edição é uma lista só", async (name) => {
    const names = defaultLevels(name).map((l) => l.name);
    setup("COORDINATOR", { name, graduation: { enabled: false, levels: withIds(name), catalogLevels: defaultLevels(name) } });
    const { user, dialog } = await open(name);
    await user.click(await within(dialog).findByRole("switch", { name: /^Graduação Ligada$/i }));
    await user.click(within(dialog).getByRole("button", { name: /^Salvar$/i }));
    await waitFor(() => expect(puts).toHaveLength(1));
    expect(puts[0].levels.map((l) => l.name)).toEqual(names);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("issue 1318 D2: quando o agrupamento mudaria a ordem, não há faixas etárias na edição", async () => {
    setup("COORDINATOR", { name: "Judô", graduation: { levels: withIds("Judô") } });
    const { user, dialog } = await open("Judô");
    await ready(user, dialog);
    expect(levelNames(dialog)).toEqual(defaultLevels("Judô").map((l) => l.name));
    expect(within(dialog).queryByRole("button", { name: /Sem Faixa Etária|18 anos/i })).toBeNull();
  });

  it("issue 1318: nível de duas cores mostra a segunda como ponta na sequência e na linha", async () => {
    setup("COORDINATOR", { graduation: { levels: [{ ...level("n1", "Branca e cinza", "#ffffff"), secondaryColor: "#808080" }, level("n2", "Azul")] } });
    const { user, dialog } = await open();
    await within(dialog).findByRole("button", { name: /^Personalizar Níveis$/i });
    expect(within(dialog).getAllByTestId("level-tip")).toHaveLength(1);
    await ready(user, dialog);
    expect(within(dialog).getAllByTestId("level-tip")).toHaveLength(2);
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])(
    "issue 633 CA14: a 360 px, no tema %s, sem 'Em breve' e sem violações no axe, com uma linha aberta",
    async (_n, dark) => {
      setDevicePrefersDark(dark);
      window.innerWidth = 360;
      setup("COORDINATOR");
      const { user, dialog } = await open();
      await ready(user, dialog);
      await user.click(rowButton(dialog, "Azul"));
      expect(document.body.textContent).not.toMatch(/Em breve|Disponível em uma próxima versão/);
      expect(await axeViolations(document.body)).toEqual([]);
    },
  );
});
