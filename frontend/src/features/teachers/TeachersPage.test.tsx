import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { check, openFilters, options } from "@/test/filters";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { App } from "@/App";
import { SessionProvider, type SessionView } from "@/features/auth/SessionProvider";
import { mockPermissions } from "@/mocks/permissions";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDeviceNarrow, setDevicePrefersDark } from "@/test/device";
import { currentLocation, history, LocationProbe } from "@/test/location";
import { ThemeProvider } from "@/theme/ThemeProvider";
import type { Teacher } from "./useTeachers";

const session = (role: string): SessionView => ({
  account: { id: "a", email: "x@x.com", name: "X" },
  links: [{ id: "l1", organizationId: "o", organizationName: "Alfa", role, unitIds: [] }],
  activeLinkId: "l1",
  twoFactor: { enabled: false, required: false },
});
const teacher = (over: Partial<Teacher>): Teacher => ({
  id: "t1",
  name: "Ana Souza",
  photoUrl: null,
  modalities: [{ id: "m1", name: "Jiu-Jitsu", levelId: "l1", level: "Roxa", degree: 2, levelColor: "#7E22CE", levelSecondaryColor: null }],
  units: [{ id: "u1", name: "Centro" }],
  classCount: 0,
  status: "ACTIVE",
  directoryConsent: false,
  access: "NONE",
  ...over,
});
const all = [
  teacher({}),
  teacher({ id: "t2", name: "João Pereira", modalities: [{ id: "m2", name: "Judô", levelId: null, level: null, degree: null, levelColor: null, levelSecondaryColor: null }], units: [{ id: "u1", name: "Centro" }, { id: "u2", name: "Norte" }], status: "INACTIVE" }),
];

let calls: URLSearchParams[];

function setup(role = "COORDINATOR", list?: () => Response | Promise<Response>, entry = "/professores") {
  calls = [];
  server.use(
    http.get("/api/v1/auth/session", () => HttpResponse.json(session(role))),
    http.get("/api/v1/permissions", () => HttpResponse.json({ permissions: mockPermissions(role) })),
    http.get("/api/v1/units/reachable", () => HttpResponse.json({ allUnits: true, units: [{ id: "u1", name: "Centro", shortName: "c" }, { id: "u2", name: "Norte", shortName: "n" }] })),
    http.get("/api/v1/modalities", () =>
      HttpResponse.json([
        { id: "m1", name: "Jiu-Jitsu", active: true, canManage: false, graduationEnabled: true },
        { id: "m2", name: "Judô", active: true, canManage: false, graduationEnabled: false },
        { id: "m3", name: "Boxe", active: false, canManage: false, graduationEnabled: false },
      ]),
    ),
    http.get("/api/v1/teachers", ({ request }) => {
      const p = new URL(request.url).searchParams;
      calls.push(p);
      if (list) return list();
      const q = (p.get("q") ?? "").toLowerCase();
      const items = all.filter((t) => t.name.toLowerCase().includes(q) && (!p.get("status") || t.status === p.get("status")));
      return HttpResponse.json({ items, page: 1, size: 25, total: items.length, counts: { active: 5, withAccess: 4 } });
    }),
  );
  return render(
    <ThemeProvider>
      <MemoryRouter initialEntries={[entry]}>
        <LocationProbe />
        <SessionProvider>
          <App />
        </SessionProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
}

const ready = () => screen.findByRole("heading", { name: "Professores", level: 1 });

describe("TeachersPage", () => {
  it("RNF-58 CA2, CA3: com unidade escolhida no topo a consulta leva a dela, ignora ?unitId= do endereço e não há filtro Unidade", async () => {
    localStorage.setItem("ctcore.unitScope.l1", "u2");
    setup("COORDINATOR", undefined, "/professores?unitId=u1");
    await screen.findByText("Ana Souza");
    expect(calls.at(-1)!.get("unitId")).toBe("u2");
    expect(screen.queryByRole("button", { name: /^Unidade(?! ativa)/ })).toBeNull();
  });

  it("#801 CA1: a ficha abre como tela (sem gaveta), mantém o filtro no endereço; \"Professores\" na trilha e voltar levam à lista com o filtro", async () => {
    const user = userEvent.setup();
    setup("COORDINATOR", undefined, "/professores?status=INACTIVE");
    server.use(http.get("/api/v1/teachers/t2", () => HttpResponse.json({ ...all[1], bio: null, email: null, phone: null, classes: [], upcomingClasses: [], substitutions: [], lastAccessAt: null, management: { canChange: true, units: [] } })));
    const link = await screen.findByRole("link", { name: "João Pereira" });
    await user.click(link);
    expect(await screen.findByRole("heading", { name: "João Pereira", level: 1 })).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("link", { name: "João Pereira" })).toBeNull();
    expect(currentLocation()).toMatchObject({ pathname: "/professores/t2", search: "?status=INACTIVE" });
    await user.click(within(screen.getByRole("navigation", { name: "Você está em" })).getByRole("link", { name: "Professores" }));
    expect(await screen.findByRole("link", { name: "João Pereira" })).toBeInTheDocument();
    expect(currentLocation()).toMatchObject({ pathname: "/professores", search: "?status=INACTIVE" });
    await user.click(screen.getByRole("link", { name: "João Pereira" }));
    await screen.findByRole("heading", { name: "João Pereira", level: 1 });
    act(() => history(-1));
    expect(await screen.findByRole("link", { name: "João Pereira" })).toBeInTheDocument();
  });

  it("CA8: lista nome, modalidades, faixa, unidades, turmas e situação; iniciais sem foto", async () => {
    const user = userEvent.setup();
    setup();
    await ready();
    await user.click(screen.getByRole("button", { name: /^Todos/ }));
    const row = (await screen.findByText("Ana Souza")).closest("tr")!;
    expect(within(row).getByText("AS")).toBeInTheDocument();
    expect(within(row).getByText("Jiu-Jitsu")).toBeInTheDocument();
    expect(within(row).getByText("Faixa Roxa · 2 graus")).toBeInTheDocument();
    expect(within(row).getByRole("img", { name: "Faixa Roxa, 2 grau(s)" })).toHaveStyle({ backgroundColor: "#7E22CE" });
    expect(within(row).getByText("Centro")).toBeInTheDocument();
    expect(within(row).getByText("0")).toBeInTheDocument();
    expect(within(row).getByText("Ativo")).toBeInTheDocument();
    const other = screen.getByText("João Pereira").closest("tr")!;
    expect(within(other).getByText("Judô")).toBeInTheDocument();
    expect(within(other).getByText("—")).toBeInTheDocument();
    expect(within(other).getByText("Centro, Norte")).toBeInTheDocument();
    expect(within(other).getByText("Inativo")).toBeInTheDocument();
    expect(screen.getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["Professor", "Modalidades", "Unidades", "Graduação", "Turmas", "Situação"]);
    expect(calls.at(-1)!.get("page")).toBe("1");
    expect(calls.at(-1)!.get("size")).toBe("25");
  });

  it("CA1: sem subtítulo nem contagem, abre em Ativos, Todos traz os inativos, busca com ícone e sem introdução", async () => {
    const user = userEvent.setup();
    setup();
    expect(await screen.findByText("Ana Souza")).toBeInTheDocument();
    expect(screen.queryByText(/carregando…|professores · \d+ com acesso/)).toBeNull();
    expect(screen.getByRole("button", { name: /^Ativos/ })).toHaveAttribute("aria-pressed", "true");
    expect(calls[0].get("status")).toBe("ACTIVE");
    expect(screen.queryByText("João Pereira")).toBeNull();
    expect(screen.getByRole("searchbox", { name: "Buscar" })).toHaveAttribute("placeholder", "Nome");
    expect(screen.queryByText(/Professores da organização/)).toBeNull();
    await user.click(screen.getByRole("button", { name: /^Todos/ }));
    expect(await screen.findByText("João Pereira")).toBeInTheDocument();
    expect(calls.at(-1)!.has("status")).toBe(false);
    expect(currentLocation().search).toContain("status=ALL");
  });

  it("CA2: nome em negrito sem sublinhado; selo Convite enviado quando o acesso está pendente; a linha inteira abre o painel", async () => {
    const user = userEvent.setup();
    setup("COORDINATOR", () => HttpResponse.json({ items: [teacher({ access: "PENDING" })], page: 1, size: 25, total: 1, counts: { active: 1, withAccess: 0 } }));
    server.use(http.get("/api/v1/teachers/t1", () => HttpResponse.json({ ...all[0], bio: null, email: null, phone: null, classes: [], upcomingClasses: [], substitutions: [], lastAccessAt: null, management: { canChange: true, units: [] } })));
    const link = await screen.findByRole("link", { name: "Ana Souza" });
    expect(link).toHaveClass("font-bold");
    expect(link).not.toHaveClass("underline");
    const row = link.closest("tr")!;
    expect(within(row).getByText("Convite enviado")).toBeInTheDocument();
    await user.click(within(row).getByText("Centro"));
    expect(await screen.findByRole("heading", { name: "Ana Souza", level: 1 })).toBeInTheDocument();
  });

  it("CA6: avatar de 32 px e ponto da modalidade na linha", async () => {
    setup();
    const row = (await screen.findByText("Ana Souza")).closest("tr")!;
    expect(within(row).getByText("AS")).toHaveClass("size-8");
    expect(row.querySelector("[data-tone].size-2")).not.toBeNull();
  });

  it("RF-PRO-02 CA9: o nome na linha leva ao painel do professor", async () => {
    const user = userEvent.setup();
    setup();
    server.use(http.get("/api/v1/teachers/t1", () => HttpResponse.json({ ...all[0], bio: null, email: null, phone: null, classes: [], upcomingClasses: [], substitutions: [], lastAccessAt: null, management: { canChange: true, units: [] } })));
    await user.click(await screen.findByRole("link", { name: "Ana Souza" }));
    expect(await screen.findByRole("heading", { name: "Ana Souza", level: 1 })).toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: "Turmas e aulas" }));
    expect(screen.getByText("Nenhuma turma ainda.")).toBeInTheDocument();
  });

  it("CA8: foto aparece quando há URL", async () => {
    setup("COORDINATOR", () => HttpResponse.json({ items: [teacher({ photoUrl: "https://files.example/foto.png" })], page: 1, size: 25, total: 1 }));
    await screen.findByText("Ana Souza");
    expect(document.querySelector("img[src='https://files.example/foto.png']")).not.toBeNull();
    expect(screen.queryByText("AS")).toBeNull();
  });

  it("CA8: filtros de modalidade e unidade só com opções ativas; trocar filtro e buscar refaz a consulta", async () => {
    const user = userEvent.setup();
    setup();
    await screen.findByText("Ana Souza");
    const dialog = await openFilters(user);
    await waitFor(() => expect(options(dialog, "Modalidade")).toEqual(["Jiu-Jitsu", "Judô"]));
    await check(user, dialog, "Modalidade", "Jiu-Jitsu");
    await waitFor(() => expect(calls.at(-1)!.get("modalityId")).toBe("m1"));
    await check(user, dialog, "Unidade", "Norte");
    await waitFor(() => expect(calls.at(-1)!.get("unitId")).toBe("u2"));
    await user.click(screen.getByRole("button", { name: /^Inativos/ }));
    await waitFor(() => expect(calls.at(-1)!.get("status")).toBe("INACTIVE"));
    await user.type(screen.getByRole("searchbox", { name: "Buscar" }), "joao");
    await waitFor(() => expect(calls.at(-1)!.get("q")).toBe("joao"));
    expect(calls.at(-1)!.get("modalityId")).toBe("m1");
  });

  it("CA8: ordenar pelo nome pede sort=name; filtro sem resultado mostra Limpar filtros", async () => {
    const user = userEvent.setup();
    setup();
    await screen.findByText("Ana Souza");
    await user.click(screen.getByRole("button", { name: "Ordenar por Professor" }));
    await waitFor(() => expect(calls.at(-1)!.get("sort")).toBe("name,asc"));
    await user.click(screen.getByRole("button", { name: "Ordenar por Professor" }));
    await waitFor(() => expect(calls.at(-1)!.get("sort")).toBe("name,desc"));
    await user.type(screen.getByRole("searchbox", { name: "Buscar" }), "zzz");
    expect(await screen.findByText("Nenhum resultado")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Limpar filtros" }));
    expect(await screen.findByText("Ana Souza")).toBeInTheDocument();
  });

  it("CA8: vazio sem professores", async () => {
    setup("COORDINATOR", () => HttpResponse.json({ items: [], page: 1, size: 25, total: 0 }));
    expect(await screen.findByText("Nada por aqui ainda")).toBeInTheDocument();
  });

  it("CA8: erro com Tentar de novo refaz a consulta", async () => {
    const user = userEvent.setup();
    let fail = true;
    setup("COORDINATOR", () => (fail ? HttpResponse.json({ code: "INTERNAL_ERROR" }, { status: 500 }) : HttpResponse.json({ items: all, page: 1, size: 25, total: 2 })));
    const retry = await screen.findByRole("button", { name: "Tentar de novo" });
    fail = false;
    await user.click(retry);
    expect(await screen.findByText("Ana Souza")).toBeInTheDocument();
  });

  it("CA8: sem permissão quando o servidor responde 403", async () => {
    setup("COORDINATOR", () => HttpResponse.json({ code: "FORBIDDEN" }, { status: 403 }));
    expect(await screen.findByText("Você não tem acesso")).toBeInTheDocument();
  });

  it.each(["COORDINATOR", "ADMINISTRATOR"])("CA9: %s vê Professores no menu e chega à tela", async (role) => {
    setup(role);
    await ready();
    const links = screen.getAllByRole("link", { name: "Professores" });
    expect(links.length).toBeGreaterThan(0);
    expect(links[0]).toHaveAttribute("href", "/professores");
  });

  it("CA9: Professor não vê o item no menu", async () => {
    setup("TEACHER");
    await waitFor(() => expect(screen.queryByText("Carregando...")).toBeNull());
    expect(screen.queryByRole("link", { name: "Professores" })).toBeNull();
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("CA8: a 360 px não tem violações no axe no tema %s", async (_n, dark) => {
    setDevicePrefersDark(dark);
    window.innerWidth = 360;
    const { container } = setup();
    await screen.findByText("Ana Souza");
    expect(await axeViolations(container)).toEqual([]);
  });
});

describe("TeachersPage · celular", () => {
  afterEach(() => setDeviceNarrow(false));

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("CA6: os cartões a 360 px não têm violações no axe no tema %s", async (_n, dark) => {
    setDeviceNarrow(true, dark);
    window.innerWidth = 360;
    const { container } = setup();
    await screen.findByText("Ana Souza");
    expect(container.querySelector("table")).toBeNull();
    expect(await axeViolations(container)).toEqual([]);
  });

  it("CA3: a 390 px cada professor é um cartão com todos os dados e \"Ver\" leva ao painel", async () => {
    setDeviceNarrow(true);
    const user = userEvent.setup();
    setup();
    server.use(http.get("/api/v1/teachers/t1", () => HttpResponse.json({ ...all[0], bio: null, email: null, phone: null, classes: [], upcomingClasses: [], substitutions: [], lastAccessAt: null, management: { canChange: true, units: [] } })));
    await ready();
    const card = (await screen.findByText("Ana Souza")).closest("li")!;
    expect(screen.queryByRole("table")).toBeNull();
    expect(within(card).getByText("AS")).toBeInTheDocument();
    expect(within(card).getByText("Jiu-Jitsu")).toBeInTheDocument();
    expect(within(card).getByText("Faixa Roxa · 2 graus")).toBeInTheDocument();
    expect(within(card).getByText("Centro")).toBeInTheDocument();
    expect(within(card).getByText("Turmas: 0")).toBeInTheDocument();
    expect(within(card).getByText("Ativo")).toBeInTheDocument();
    expect(within(card).queryByRole("link", { name: "Ana Souza" })).toBeNull();
    await user.click(within(card).getByRole("link", { name: "Ver Ana Souza" }));
    expect(await screen.findByRole("heading", { name: "Ana Souza", level: 1 })).toBeInTheDocument();
  });
});
