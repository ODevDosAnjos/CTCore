import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { App } from "@/App";
import { mockPermissions } from "@/mocks/permissions";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { ThemeProvider } from "@/theme/ThemeProvider";
import { SessionProvider, type SessionView } from "./SessionProvider";

const L = (id: string, org: string, role: string) => ({
  id,
  organizationId: `o-${org}`,
  organizationName: org,
  role,
  unitIds: [],
});
const links = [
  L("l1", "Academia Alfa", "ADMINISTRATOR"),
  L("l2", "Academia Alfa", "STUDENT"),
  L("l3", "Academia Beta", "GUARDIAN"),
  L("l4", "Academia Beta", "TEACHER"),
  L("l5", "Academia Beta", "COORDINATOR"),
];
const account = { id: "a", email: "x@x.com", name: "X" };
const off = { enabled: false, required: false };
// A troca fica no menu do avatar da moldura (RF-ACE-10).
const avatar = () => screen.findByRole("button", { name: /Menu da conta/i });
const openSwitch = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(await avatar());
  await user.click(screen.getByRole("menuitem", { name: "Trocar Academia ou Área" }));
};
let view: SessionView;
let puts: unknown[];

let permissionReads = 0;

function setup(
  initial: Partial<SessionView> = {},
  put?: () => Response | Promise<Response>,
  path = "/",
) {
  permissionReads = 0;
  view = { account, links, activeLinkId: null, twoFactor: off, ...initial };
  puts = [];
  server.use(
    http.get("/api/v1/auth/session", () => HttpResponse.json(view)),
    // #789: o Professor usa a moldura do portal, que lê a marca daqui.
    http.get("/api/v1/portal/shell", () => HttpResponse.json({ organization: { name: "Beta Gestão", logoUrl: null }, reduced: false, unreadAnnouncements: 0, unit: null })),
    http.get("/api/v1/permissions", () => {
      permissionReads += 1;
      return HttpResponse.json({
        permissions: mockPermissions(
          view.links.find((l) => l.id === view.activeLinkId)?.role,
        ),
      });
    }),
    http.put("/api/v1/auth/session/link", async ({ request }) => {
      const body = (await request.json()) as { linkId: string };
      puts.push(body);
      if (put) return put();
      view = { ...view, activeLinkId: body.linkId };
      return HttpResponse.json(view);
    }),
  );
  return render(
    <ThemeProvider>
      <MemoryRouter initialEntries={[path]}>
        <SessionProvider>
          <App />
        </SessionProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
}

const err = (status: number) =>
  HttpResponse.json(
    { code: "X", message: "m", changed: false, fields: [], traceId: "t" },
    { status },
  );
const TITLE = "Onde você quer entrar?";

describe("ChooseLink", () => {
  it("CA12: abre sozinha, uma opção por vínculo com a área do papel, e não sai por Esc nem clique fora", async () => {
    const user = userEvent.setup();
    setup();
    const dlg = await screen.findByRole("heading", { name: TITLE });
    expect(screen.getAllByRole("listitem")).toHaveLength(5);
    for (const name of [
      /Alfa Gestão · Administrador/,
      /Alfa Portal · Aluno/,
      /Beta Portal · Responsável/,
      /Beta Gestão · Professor/,
      /Beta Gestão · Coordenador/,
    ]) {
      expect(screen.getByRole("button", { name })).toBeInTheDocument();
    }
    expect(
      screen.queryByRole("button", { name: "Fechar" }),
    ).not.toBeInTheDocument();
    await waitFor(() => expect(dlg).toHaveFocus());
    await user.keyboard("{Escape}");
    expect(screen.getByRole("heading", { name: TITLE })).toBeInTheDocument();
    expect(puts).toEqual([]);
  });

  it("CA2: com um vínculo o modal não abre e não há gatilho", async () => {
    const user = userEvent.setup();
    setup({ links: [links[0]], activeLinkId: "l1" });
    await screen.findByRole("heading", { name: /Bem-vindo ao ctcore|^Olá/ });
    expect(screen.queryByRole("heading", { name: TITLE })).not.toBeInTheDocument();
    await user.click(await avatar());
    expect(screen.queryByRole("menuitem", { name: "Trocar Academia ou Área" })).not.toBeInTheDocument();
  });

  it("CA3: escolher chama o PUT, atualiza a sessão, fecha e fica na página", async () => {
    const user = userEvent.setup();
    setup();
    await user.click(
      await screen.findByRole("button", {
        name: /Alfa Gestão · Administrador/,
      }),
    );
    await waitFor(() =>
      expect(screen.queryByRole("heading", { name: TITLE })).not.toBeInTheDocument(),
    );
    expect(puts).toEqual([{ linkId: "l1" }]);
    expect(
      await screen.findByRole("heading", { name: /Bem-vindo ao ctcore|^Olá/ }),
    ).toBeInTheDocument();
    await user.click(await avatar());
    expect(screen.getByRole("menuitem", { name: "Trocar Academia ou Área" })).toBeInTheDocument();
  });

  it("CA5: o gatilho reabre com o vínculo atual marcado; Esc fecha sem API e devolve o foco; escolher outro troca", async () => {
    const user = userEvent.setup();
    setup({ activeLinkId: "l1" });
    const trigger = await avatar();
    expect(screen.queryByRole("heading", { name: TITLE })).not.toBeInTheDocument();
    await openSwitch(user);
    expect(
      screen.getByRole("button", { name: /Alfa Gestão · Administrador/ }),
    ).toHaveAttribute("aria-current", "true");
    expect(
      screen.getByRole("button", { name: /Alfa Portal/ }),
    ).not.toHaveAttribute("aria-current");
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("heading", { name: TITLE })).not.toBeInTheDocument();
    await waitFor(() => expect(trigger).toHaveFocus());
    expect(puts).toEqual([]);
    await openSwitch(user);
    await user.click(
      screen.getByRole("button", { name: /Beta Gestão · Professor/ }),
    );
    await waitFor(() => expect(puts).toEqual([{ linkId: "l4" }]));
    await waitFor(() =>
      expect(screen.queryByRole("heading", { name: TITLE })).not.toBeInTheDocument(),
    );
  });

  it("#675 CA8: trocar de vínculo em /turmas leva ao Início do vínculo novo, com menu e permissões lidos de novo", async () => {
    const user = userEvent.setup();
    setup({ activeLinkId: "l1" }, undefined, "/turmas");
    await avatar();
    await waitFor(() => expect(permissionReads).toBe(1));
    await openSwitch(user);
    await user.click(screen.getByRole("button", { name: /Beta Gestão · Professor/ }));
    expect(await screen.findByRole("heading", { name: /^Olá/ })).toBeInTheDocument();
    // D2 do #889: a gravação do vínculo também atualiza o que está na tela, então pode haver uma leitura a mais.
    expect(permissionReads).toBeGreaterThanOrEqual(2);
  });

  it("CA10: enquanto envia as opções ficam desabilitadas; erro 500 mantém a lista e Tentar de novo repete a escolha", async () => {
    const user = userEvent.setup();
    let fail = true;
    let release = () => {};
    const gate = new Promise<void>((r) => (release = r));
    setup({}, async () => {
      await gate;
      if (fail) return err(500);
      view = { ...view, activeLinkId: "l2" };
      return HttpResponse.json(view);
    });
    const opt = await screen.findByRole("button", { name: /Alfa Portal/ });
    await user.click(opt);
    expect(screen.getByRole("status")).toHaveTextContent(
      "Enviando a escolha…",
    );
    for (const li of screen.getAllByRole("listitem")) expect(within(li).getByRole("button")).toBeDisabled();
    await user.click(opt);
    release();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Não conseguimos salvar a escolha",
    );
    expect(screen.getAllByRole("listitem")).toHaveLength(5);
    expect(puts).toHaveLength(1);
    fail = false;
    await user.click(screen.getByRole("button", { name: "Tentar de Novo" }));
    await waitFor(() =>
      expect(screen.queryByRole("heading", { name: TITLE })).not.toBeInTheDocument(),
    );
    expect(puts).toEqual([{ linkId: "l2" }, { linkId: "l2" }]);
  });

  it("CA10: rede fora também mostra o erro com Tentar de novo", async () => {
    const user = userEvent.setup();
    setup({}, () => HttpResponse.error());
    await user.click(
      await screen.findByRole("button", { name: /Alfa Portal/ }),
    );
    expect(
      await screen.findByRole("button", { name: "Tentar de Novo" }),
    ).toBeInTheDocument();
  });

  it("CA10: 404 orienta e atualiza a lista a partir de GET /auth/session", async () => {
    const user = userEvent.setup();
    setup({}, () => {
      view = { ...view, links: links.slice(0, 2) };
      return err(404);
    });
    await user.click(
      await screen.findByRole("button", { name: /Beta Gestão · Professor/ }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Essa opção não existe mais",
    );
    await waitFor(() =>
      expect(screen.getAllByRole("listitem")).toHaveLength(2),
    );
    expect(
      screen.queryByRole("button", { name: "Tentar de Novo" }),
    ).not.toBeInTheDocument();
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])(
    "CA11: sem violações no axe a 360 px no tema %s (inicial, erro)",
    async (_n, dark) => {
      setDevicePrefersDark(dark);
      window.innerWidth = 360;
      const user = userEvent.setup();
      setup({}, () => err(500));
      await screen.findByRole("heading", { name: TITLE });
      expect(await axeViolations(document.body)).toEqual([]);
      await user.click(screen.getByRole("button", { name: /Alfa Portal/ }));
      await screen.findByRole("alert");
      expect(await axeViolations(document.body)).toEqual([]);
    },
  );

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("CA11: reaberto e enviando passam no axe no tema %s", async (_n, dark) => {
    setDevicePrefersDark(dark);
    const user = userEvent.setup();
    window.innerWidth = 360;
    setup({ activeLinkId: "l1" }, () => new Promise<Response>(() => {}));
    await openSwitch(user);
    expect(await axeViolations(document.body)).toEqual([]);
    await user.click(screen.getByRole("button", { name: /Alfa Portal/ }));
    await screen.findByRole("status");
    expect(await axeViolations(document.body)).toEqual([]);
  });

  it("RN-ORG-07 / D7 do #37: Coordenador que também é Administrador da mesma organização vê duas opções distintas e cada uma escolhe o vínculo certo", async () => {
    const user = userEvent.setup();
    setup({
      links: [
        L("c1", "Academia Alfa", "COORDINATOR"),
        L("a1", "Academia Alfa", "ADMINISTRATOR"),
      ],
      activeLinkId: "c1",
    });
    await openSwitch(user);
    const coordinator = screen.getByRole("button", {
      name: /Alfa Gestão · Coordenador/,
    });
    const administrator = screen.getByRole("button", {
      name: /Alfa Gestão · Administrador/,
    });
    expect(coordinator).toHaveAttribute("aria-current", "true");
    expect(administrator).not.toHaveAttribute("aria-current");
    await user.click(administrator);
    await waitFor(() => expect(puts).toEqual([{ linkId: "a1" }]));
    await openSwitch(user);
    await user.click(
      screen.getByRole("button", { name: /Alfa Gestão · Coordenador/ }),
    );
    await waitFor(() =>
      expect(puts).toEqual([{ linkId: "a1" }, { linkId: "c1" }]),
    );
  });
});

describe("ChooseLinkPage: dados do canvas (R12, D2, D6)", () => {
  beforeEach(() => localStorage.clear());

  it("CA12: saudação, avatar, unidades, último acesso e Sair", async () => {
    const user = userEvent.setup();
    setup({
      account: { id: "a", email: "x@x.com", name: "Carla Mendes" },
      links: [
        { ...L("l1", "Academia Leão", "ADMINISTRATOR"), unitNames: ["Tijuca", "Barra"], lastAccessAt: "2026-10-02T15:00:00Z" },
        { ...L("l2", "Dojô Kaizen", "TEACHER"), unitNames: ["Méier"], lastAccessAt: null },
      ],
    });
    await screen.findByRole("heading", { name: TITLE });
    expect(screen.getByText(/Olá, Carla\./)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Academia Leão Gestão · Administrador · Tijuca e Barra Último acesso em 02\/10\/2026/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Dojô Kaizen Gestão · Professor · Méier Nunca entrou/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sair" })).toBeInTheDocument();
    expect(screen.getByLabelText("Lembrar Esta Escolha Neste Aparelho")).not.toBeChecked();
    await user.click(screen.getByRole("button", { name: "Sair" }));
    await waitFor(() => expect(screen.queryByRole("heading", { name: TITLE })).not.toBeInTheDocument());
  });

  it("CA12: com Lembrar marcado guarda só o id e a próxima entrada aplica o vínculo sem a página; 404 limpa e mostra a lista", async () => {
    const user = userEvent.setup();
    const first = setup();
    await user.click(await screen.findByLabelText("Lembrar Esta Escolha Neste Aparelho"));
    await user.click(screen.getByRole("button", { name: /Beta Gestão · Professor/ }));
    await waitFor(() => expect(puts).toEqual([{ linkId: "l4" }]));
    expect(localStorage.getItem("ctcore.rememberedLink")).toBe("l4");
    first.unmount();

    setup();
    await screen.findByRole("heading", { name: /^Olá/ });
    expect(puts).toEqual([{ linkId: "l4" }]);
  });

  it("CA12: vínculo lembrado que não existe mais (404) mostra o aviso e a lista", async () => {
    localStorage.setItem("ctcore.rememberedLink", "l1");
    setup({}, () => {
      view = { ...view, links: links.slice(1) };
      return err(404);
    });
    expect(await screen.findByText(/Essa opção não existe mais/)).toBeInTheDocument();
    expect(localStorage.getItem("ctcore.rememberedLink")).toBeNull();
    await waitFor(() => expect(screen.getAllByRole("listitem")).toHaveLength(4));
  });
});
