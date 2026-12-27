import { queryClient } from "@/lib/queryClient";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { App } from "@/App";
import { SessionProvider, type SessionView } from "@/features/auth/SessionProvider";
import { mockPermissions } from "@/mocks/permissions";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { ThemeProvider } from "@/theme/ThemeProvider";
import type { PortalShellData } from "./usePortalShell";

// O Início do portal (#89) lê /portal/home; estes testes só olham a moldura e o termo.
const emptyHome = { reduced: false, students: [], familyOpenCents: 0, selectedStudentId: null, charges: { items: [], nextDueOn: null, payer: true }, lessons: [], announcements: { unreadCount: 0, items: [] }, belts: [] };

const emptyFinance = { reduced: false, students: [], selectedStudentId: null, scope: "STUDENT", year: 2026, years: [], familyOpenCents: 0, open: [], history: [] };

const session = (role: string): SessionView => ({
  account: { id: "a", email: "x@x.com", name: "Ana Silva" },
  links: [{ id: "l1", organizationId: "o", organizationName: "Alfa", role, unitIds: [] }],
  activeLinkId: "l1",
  twoFactor: { enabled: false, required: false },
});
const shell = (over: Partial<PortalShellData> = {}): PortalShellData => ({ organization: { name: "Academia Alfa", logoUrl: null }, reduced: false, unreadAnnouncements: 2, units: [{ id: "u1", name: "Unidade Centro", coverUrl: null }], ...over });

function setup(path = "/", over: { role?: string; shell?: (info: { request: Request }) => Response | Promise<Response>; data?: PortalShellData } = {}) {
  server.use(
    http.get("/api/v1/auth/session", () => HttpResponse.json(session(over.role ?? "STUDENT"))),
    http.get("/api/v1/portal/term", () => HttpResponse.json([])),
    http.get("/api/v1/portal/students", () => HttpResponse.json([])),
    http.get("/api/v1/portal/modality-confirmations", () => HttpResponse.json([])),
    http.get("/api/v1/portal/home", () => HttpResponse.json({ ...emptyHome, reduced: over.data?.reduced ?? false })),
    http.get("/api/v1/portal/finance", () => HttpResponse.json({ ...emptyFinance, reduced: over.data?.reduced ?? false })),
    http.get("/api/v1/auth/sessions", () => HttpResponse.json([])), // sem isto /conta recebia 401 e relia a sessão sem parar
    http.get("/api/v1/portal/shell", over.shell ?? (() => HttpResponse.json(over.data ?? shell()))),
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
const ready = () => screen.findByRole("link", { name: /^Unidade Centro$/i });
// #754 CA3: nenhuma cor de organização chega à página; aba, contadores e marca usam o token brand.
const expectNoOrgColor = (container: HTMLElement) => {
  expect(container.innerHTML).not.toMatch(/--org/i);
  expect(container.querySelector("header nav a[aria-current=page]")).toHaveClass("aria-[current=page]:border-brand");
  for (const badge of container.querySelectorAll("[class*='min-w-5']")) expect(badge).toHaveClass("bg-brand");
};
const tabs = () => within(screen.getByRole("navigation", { name: /^Portal$/i })).getAllByRole("link");
const label = (a: HTMLElement) => a.getAttribute("aria-label") ?? a.textContent;
const current = () => tabs().filter((a) => a.getAttribute("aria-current") === "page").map(label);
const account = () => screen.getByRole("button", { name: /Menu da conta/i });

describe("PortalShell: barra e navegação do portal (RF-POR-01)", () => {
  it("CA1 (issue 954): mostra a unidade (foto ou iniciais), nunca a organização, e o papel (Aluno e Responsável); sem logo não há imagem", async () => {
    const { container, unmount } = setup("/", { data: shell({ units: [{ id: "u1", name: "Unidade Centro", coverUrl: "data:image/png;base64,AAAA" }] }) });
    await ready();
    expect(container.querySelector("header img")).toHaveAttribute("src", "data:image/png;base64,AAAA");
    expect(account()).toHaveTextContent("ASAna SilvaAluno");
    expectNoOrgColor(container);
    unmount(); queryClient.clear();
    const guardian = setup("/", { role: "GUARDIAN", data: shell({ organization: { name: "Academia Alfa", logoUrl: null } }) });
    await ready();
    expect(guardian.container.querySelector("header [data-initials]")).toHaveClass("bg-brand");
    expectNoOrgColor(guardian.container);
    expect(account()).toHaveTextContent("ASAna SilvaResponsável");
    expect(guardian.container.querySelector("header img")).toBeNull();
  });

  it("issue 954 D8: a unidade escolhida na barra é guardada por vínculo e volta depois de recarregar", async () => {
    const user = userEvent.setup();
    const two = shell({ units: [{ id: "u1", name: "Unidade Centro", coverUrl: null }, { id: "u2", name: "Unidade Norte", coverUrl: null }] });
    const first = setup("/", { data: two });
    await user.click(await screen.findByRole("button", { name: /^Unidade ativa: Unidade Centro$/i }));
    await user.click(screen.getByRole("button", { name: "Unidade Norte" }));
    first.unmount(); queryClient.clear();
    const asked: (string | null)[] = [];
    setup("/", { shell: ({ request }) => { asked.push(new URL(request.url).searchParams.get("unitId")); return HttpResponse.json(two); } });
    expect(await screen.findByRole("button", { name: /^Unidade ativa: Unidade Norte$/i })).toBeInTheDocument();
    expect(asked[0]).toBe("u2");
    localStorage.removeItem("ctcore.portalUnit.l1");
  });

  it("CA2: as quatro abas na ordem, como links, com a atual marcada", async () => {
    setup("/");
    await ready();
    expect(tabs().map((a) => [label(a), a.getAttribute("href")])).toEqual([
      ["Início", "/"],
      ["Agenda", "/portal/agenda"],
      ["Financeiro", "/portal/financeiro"],
      ["Avisos 22 não lidos", "/portal/avisos"],
    ]);
    expect(current()).toEqual(["Início"]);
  });

  it("CA2, CA13: em /portal/financeiro a atual é Financeiro, com a tela do Financeiro e um só cabeçalho", async () => {
    setup("/portal/financeiro");
    await screen.findByRole("heading", { name: /^Financeiro$/i, level: 1 });
    expect(current()).toEqual(["Financeiro"]);
    expect(await screen.findByText("Nenhuma Cobrança em Aberto")).toBeInTheDocument();
    expect(screen.getAllByRole("banner").filter((h) => !h.closest("main"))).toHaveLength(1); // o header do PageHeader fica dentro do main
  });

  it("CA1, CA4: barra escura a partir de md; abas fixas embaixo (4, com ícone) abaixo de 768 px, e a coluna central deixa folga para elas", async () => {
    const { container } = setup("/");
    await ready();
    expect(container.querySelector("header")).toHaveClass("bg-sidebar");
    expect(screen.getByRole("navigation", { name: /^Portal$/i })).toHaveClass("hidden", "md:flex");
    const bottom = screen.getByRole("navigation", { name: /^Portal, abas$/i });
    expect(bottom).toHaveClass("fixed", "inset-x-0", "bottom-0", "md:hidden");
    const links = within(bottom).getAllByRole("link");
    expect(links.map((a) => a.textContent)).toEqual(["Início", "Agenda", "Financeiro", "Avisos 22 não lidos"]);
    links.forEach((a) => expect(a.querySelector("svg")).not.toBeNull());
    expect(screen.getByRole("main")).toHaveClass("pb-20", "md:pb-6");
  });

  it("issue 786 CA7: sem rodapé nem \"feito com ctcore\" na moldura, completa ou reduzida", async () => {
    for (const reduced of [false, true]) {
      const { unmount } = setup("/portal/financeiro", { data: shell({ reduced, unit: { name: "Unidade Centro", address: "Rua Fictícia, 10", phone: "(21) 90000-0000", email: null } }) });
      await ready();
      expect(screen.queryByRole("contentinfo")).toBeNull();
      expect(screen.queryByText("feito com ctcore")).toBeNull();
      unmount(); queryClient.clear();
    }
  });

  it("CA1: no reduzido as abas de baixo é só Financeiro, o logo e `/` levam ao Financeiro", async () => {
    setup("/", { data: shell({ reduced: true, unreadAnnouncements: 0 }) });
    await screen.findByRole("heading", { name: /^Olá/, level: 1 });
    expect(within(screen.getByRole("navigation", { name: /^Portal, abas$/i })).getAllByRole("link").map((a) => a.textContent)).toEqual(["Financeiro"]);
    expect(screen.getByRole("link", { name: /^Unidade Centro$/i })).toHaveAttribute("href", "/portal/financeiro");
  });

  it("CA11: \"Ir para o conteúdo\" leva o foco ao main", async () => {
    const user = userEvent.setup();
    setup("/");
    await ready();
    await user.click(screen.getByRole("link", { name: /^Ir para o Conteúdo$/i }));
    expect(screen.getByRole("main")).toHaveFocus();
  });

  it("issue 786 CA5: sem sino na barra; o contador fica só na aba Avisos, com 99+ acima de 99", async () => {
    setup("/", { data: shell({ unreadAnnouncements: 120 }) });
    await ready();
    const avisos = screen.getAllByRole("link", { name: /^Avisos/ });
    expect(avisos).toHaveLength(2); // aba da barra e aba de baixo
    avisos.forEach((a) => {
      expect(a.closest("nav")).not.toBeNull();
      expect(a).toHaveTextContent("99+");
    });
    expect(screen.queryByRole("link", { name: /Avisos, .* não lidos/ })).toBeNull();
  });

  it("issue 786 CA6: Tema, Minha conta e Sair só no menu do avatar; sem Trocar com um vínculo só", async () => {
    const user = userEvent.setup();
    const { container } = setup("/");
    await ready();
    const header = container.querySelector("header")!;
    expect(within(header).queryByRole("button", { name: /tema|Sair|Trocar/i })).toBeNull();
    await user.click(account());
    expect(screen.getByRole("menuitem", { name: /^Minha Conta$/i })).toHaveAttribute("href", "/conta");
    expect(screen.getByRole("menuitem", { name: /^Usar Tema Escuro$/i })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: /^Sair da Conta$/i })).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: /^Trocar Academia ou Área$/i })).toBeNull();
  });

  it("CA1, CA2: portal reduzido esconde Início, Agenda e Avisos, mostra o aviso e leva /portal/agenda ao Financeiro", async () => {
    setup("/portal/agenda", { data: shell({ reduced: true, unreadAnnouncements: 0 }) });
    await screen.findByRole("heading", { name: /^Olá/, level: 1 });
    expect(tabs().map(label)).toEqual(["Financeiro"]);
    expect(current()).toEqual(["Financeiro"]);
    expect(account()).toHaveTextContent("Aluno · Inativo");
    expect(screen.getByText(/Seu acesso está reduzido/)).toBeInTheDocument();
  });

  it("CA1: no reduzido /portal/avisos também volta ao Financeiro", async () => {
    setup("/portal/avisos", { data: shell({ reduced: true, unreadAnnouncements: 0 }) });
    await screen.findByRole("heading", { name: /^Olá/, level: 1 });
    expect(current()).toEqual(["Financeiro"]);
  });

  it.each(["/portal/agenda", "/portal/avisos"])("issue 1200 CA5: a gestão em %s vê que a área não é do perfil dela, sem erro do servidor", async (path) => {
    let calls = 0;
    server.use(http.get("/api/v1/permissions", () => HttpResponse.json({ permissions: mockPermissions("COORDINATOR") })));
    setup(path, { role: "COORDINATOR", shell: () => (calls += 1, HttpResponse.json({ code: "FORBIDDEN" }, { status: 403 })) });
    expect(await screen.findByRole("heading", { name: "Esta área não está disponível para o seu perfil" })).toBeInTheDocument();
    expect(calls).toBe(0);
  });

  it("CA8: portal completo abre Agenda e Avisos", async () => {
    setup("/portal/agenda");
    await screen.findByRole("heading", { name: /^Agenda$/i, level: 1 });
  });

  it("#675 CA2, CA3: navegar entre telas do portal mantém a barra e lê /portal/shell uma vez; o carregando fica na área central", async () => {
    let calls = 0;
    let release = () => {};
    const gate = new Promise<void>((r) => (release = r));
    const { container } = setup("/", { shell: () => (calls += 1, HttpResponse.json(shell())) });
    server.use(http.get("/api/v1/portal/finance", async () => {
      await gate;
      return new HttpResponse(null, { status: 500 });
    }));
    await ready();
    const bar = container.querySelector("header")!;
    await userEvent.setup().click(screen.getAllByRole("link", { name: /^Financeiro$/i })[0]);
    expect(await within(screen.getByRole("main")).findByRole("status")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^Unidade Centro$/i })).toBeInTheDocument();
    expect(bar.isConnected).toBe(true);
    release();
    await screen.findByRole("alert");
    expect(bar.isConnected).toBe(true);
    expect(calls).toBe(1);
  });

  it("#675 CA11: no reduzido /portal/agenda vai ao Financeiro sem segunda leitura da moldura", async () => {
    let calls = 0;
    setup("/portal/agenda", { data: shell({ reduced: true, unreadAnnouncements: 0 }), shell: () => (calls += 1, HttpResponse.json(shell({ reduced: true, unreadAnnouncements: 0 }))) });
    await screen.findByRole("heading", { name: /^Olá/, level: 1 });
    expect(calls).toBe(1);
  });

  it("CA12: erro de leitura aparece no lugar do conteúdo, com a barra de abas, e Tentar de novo refaz a chamada", async () => {
    let calls = 0;
    setup("/", {
      shell: () => {
        calls += 1;
        return calls === 1 ? HttpResponse.json({ code: "INTERNAL_ERROR" }, { status: 500 }) : HttpResponse.json(shell());
      },
    });
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(tabs()).toHaveLength(4);
    await userEvent.setup().click(screen.getByRole("button", { name: /^Tentar de Novo$/i }));
    await screen.findByRole("heading", { name: /^Olá/, level: 1 });
    expect(calls).toBe(2);
  });

  it("CA12: carregando e, com 403, o estado sem permissão, sempre com a barra de abas", async () => {
    setup("/", { shell: () => HttpResponse.json({ code: "FORBIDDEN" }, { status: 403 }) });
    expect(await screen.findByRole("status")).toHaveTextContent("Carregando");
    expect(await screen.findByRole("heading", { name: /^Você Não Tem Acesso$/i })).toBeInTheDocument();
    expect(tabs()).toHaveLength(4);
  });

  it("CA12: Tab percorre logo, abas e o menu da conta", async () => {
    const user = userEvent.setup();
    setup("/");
    await ready();
    const seen: string[] = [];
    for (let i = 0; i < 7; i += 1) {
      await user.tab();
      seen.push(document.activeElement?.getAttribute("aria-label") ?? document.activeElement?.textContent ?? "");
    }
    expect(seen.slice(0, 6)).toEqual(["Ir para o Conteúdo", "Unidade Centro", "Início", "Agenda", "Financeiro", "Avisos 22 não lidos"]);
    expect(seen[6]).toMatch(/^Menu da conta/i);
  });

  it("CA12: passa no axe nos dois temas", async () => {
    for (const dark of [false, true]) {
      setDevicePrefersDark(dark);
      const { container, unmount } = setup("/portal/financeiro");
      await screen.findByRole("heading", { name: /^Financeiro$/i, level: 1 });
      await waitFor(async () => expect(await axeViolations(container)).toEqual([]));
      unmount(); queryClient.clear();
    }
  });

  it("CA1, CA3, CA6, CA10: barra de 64/56 px na coluna de 1120 px, aba ativa com sublinhado e abas de baixo sem traço", async () => {
    const { container } = setup("/");
    await ready();
    const header = container.querySelector("header")!;
    expect(header.firstElementChild).toHaveClass("h-14", "md:h-16", "max-w-280");
    expect(header.firstElementChild).not.toHaveClass("flex-wrap");
    expect(screen.getByRole("main")).toHaveClass("max-w-280");
    const active = tabs().find((a) => a.getAttribute("aria-current") === "page")!;
    expect(active).toHaveClass("aria-[current=page]:border-brand");
    expect(active.className).not.toContain("aria-[current=page]:bg-");
    const bottomActive = within(screen.getByRole("navigation", { name: /^Portal, abas$/i })).getAllByRole("link")[0];
    expect(bottomActive.className).not.toContain("shadow-[inset");
  });

  it.each(["/", "/conta", "/portal/pedidos"])("CA13: %s usa a moldura nova, com um só cabeçalho", async (path) => {
    setup(path);
    await ready();
    if (path === "/") await screen.findByRole("heading", { level: 1 }); // deixa a leitura do Início terminar antes de o teste acabar
    expect(screen.getAllByRole("banner").filter((h) => !h.closest("main"))).toHaveLength(1); // o header do PageHeader fica dentro do main
    expect(tabs()).toHaveLength(4);
  });

});

describe("PortalShell: sair da conta (#434)", () => {
  it.each([
    ["completo", false],
    ["reduzido", true],
  ])("CA3: 'Sair da conta' no menu do avatar do portal %s e chama POST /auth/logout", async (_n, reduced) => {
    let n = 0;
    server.use(http.post("/api/v1/auth/logout", () => ((n += 1), new HttpResponse(null, { status: 204 }))));
    setup("/portal/avisos", { data: shell({ reduced }) });
    await ready();
    const user = userEvent.setup();
    await user.click(account());
    await user.click(screen.getByRole("menuitem", { name: /^Sair da Conta$/i }));
    await waitFor(() => expect(n).toBe(1));
  });
});

describe("PortalShell: aviso", () => {
  it("CA2: a moldura do portal monta o aviso", async () => {
    setup("/");
    expect(await screen.findByTestId("toast-live")).toBeInTheDocument();
  });
});

describe("PortalShell: Professor na moldura do portal (#789)", () => {
  const teacherPerms = (over: Record<string, string> = {}) =>
    server.use(http.get("/api/v1/permissions", () => HttpResponse.json({ permissions: { ...mockPermissions("TEACHER"), ...over } })));
  const names = (nav: HTMLElement) => within(nav).getAllByRole("link").map((a) => [label(a), a.getAttribute("href")]);

  it("CA1, CA2: barra do portal com a marca, as três abas na ordem (no alto e embaixo), sem aba de envio, sem menu lateral, sino nem seletor de unidade", async () => {
    teacherPerms();
    setup("/", { role: "TEACHER", data: shell({ unreadAnnouncements: 3 }) });
    await ready();
    expect(names(screen.getByRole("navigation", { name: /^Portal$/i }))).toEqual([
      ["Início", "/"],
      ["Agenda", "/agenda"],
      ["Avisos 3", "/avisos"],
    ].map(([n, h]) => [expect.stringContaining(n), h]));
    expect(within(screen.getByRole("navigation", { name: /^Portal, abas$/i, hidden: true })).getAllByRole("link", { hidden: true })).toHaveLength(3);
    expect(screen.queryByRole("link", { name: /Enviar comunicado|^Enviar$/, hidden: true })).toBeNull();
    expect(current()).toEqual(["Início"]);
    expect(account()).toHaveTextContent("Professor");
    expect(screen.queryByRole("navigation", { name: /^Menu Principal$/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /Notificações/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Unidade ativa/i })).toBeNull();
  });

  it("CA2: o Professor não tem a aba de envio, no alto nem embaixo, nem com a permissão antiga ligada", async () => {
    teacherPerms({ ANNOUNCEMENTS: "FULL" });
    setup("/", { role: "TEACHER" });
    await ready();
    expect(tabs().map(label)).toEqual([expect.stringContaining("Início"), "Agenda", expect.stringContaining("Avisos")]);
    expect(screen.queryByRole("link", { name: /Enviar comunicado|^Enviar$/, hidden: true })).toBeNull();
  });

  it("CA9 (#789): endereço de gestão aberto pelo Professor leva ao Início; o que não existe mostra a página não encontrada na moldura", async () => {
    teacherPerms();
    const first = setup("/cobrancas", { role: "TEACHER" });
    await ready();
    await waitFor(() => expect(current()).toEqual(["Início"]));
    expect(screen.queryByRole("heading", { name: /^Página Não Encontrada$/i })).toBeNull();
    first.unmount(); queryClient.clear();
    setup("/endereco-que-nao-existe", { role: "TEACHER" });
    await ready();
    expect(await screen.findByRole("heading", { name: /^Página Não Encontrada$/i })).toBeInTheDocument();
  });
});
