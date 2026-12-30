import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { openFilters, pickQuick } from "@/test/filters";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { App } from "@/App";
import { SessionProvider, type SessionView } from "@/features/auth/SessionProvider";
import { queryClient } from "@/lib/queryClient";
import { mockPermissions } from "@/mocks/permissions";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDeviceNarrow, setDevicePrefersDark } from "@/test/device";
import { currentLocation, LocationProbe } from "@/test/location";
import { ThemeProvider } from "@/theme/ThemeProvider";
import type { StudentRow } from "./types";

const session = (role: string, accountId = "a"): SessionView => ({
  account: { id: accountId, email: "x@x.com", name: "X" },
  links: [{ id: "l1", organizationId: "o", organizationName: "Alfa", role, unitIds: [] }],
  activeLinkId: "l1",
  twoFactor: { enabled: false, required: false },
});
const student = (over: Partial<StudentRow>): StudentRow => ({
  id: "s1",
  name: "Ana Souza",
  photoUrl: null,
  birthDate: "2014-05-02",
  age: 12,
  minor: true,
  ageRange: { id: "r1", name: "Infantil" },
  registeredUnit: { id: "u1", name: "Centro" },
  createdAt: "2026-01-10T12:00:00Z",
  seals: [],
  status: "NONE",
  financialStatus: "CURRENT",
  modalities: [],
  ...over,
});
const bjj = { id: "mod1", unit: { id: "u1", name: "Centro" }, modality: { id: "m1", name: "Jiu-Jitsu" }, primaryClass: { id: "k1", name: "Turma Noite" }, blocked: false, level: null };
const judo = { id: "mod2", unit: { id: "u2", name: "Norte" }, modality: { id: "m3", name: "Judô" }, primaryClass: { id: "k2", name: "Turma Manhã" }, blocked: false, level: null };
const all = [student({ seals: ["INCOMPLETE_REGISTRATION", "BIRTHDAY_TODAY"], status: "ACTIVE", modalities: [bjj, judo] }), student({ id: "s2", name: "João Pereira", birthDate: "1990-03-10", age: 36, minor: false, ageRange: null, registeredUnit: { id: "u2", name: "Norte" } })];

let calls: URLSearchParams[];

function setup(role = "COORDINATOR", list?: () => Response | Promise<Response>, accountId = "a", url = "/alunos") {
  calls = [];
  queryClient.clear(); // cada abertura nova começa sem dado guardado
  server.use(
    http.get("/api/v1/auth/session", () => HttpResponse.json(session(role, accountId))),
    http.get("/api/v1/permissions", () => HttpResponse.json({ permissions: mockPermissions(role) })),
    http.get("/api/v1/units/reachable", () => HttpResponse.json({ allUnits: true, units: [{ id: "u1", name: "Centro", shortName: "c" }, { id: "u2", name: "Norte", shortName: "n" }] })),
    http.get("/api/v1/age-ranges", () => HttpResponse.json({ canManage: false, items: [{ id: "r1", name: "Infantil", minAge: 4, maxAge: 12 }, { id: "r2", name: "Adulto", minAge: 18, maxAge: null }] })),
    http.get("/api/v1/modalities", () => HttpResponse.json([{ id: "m1", name: "Jiu-Jitsu", active: true }, { id: "m2", name: "Boxe", active: false }, { id: "m3", name: "Judô", active: true }])),
    http.get("/api/v1/classes", () => HttpResponse.json({ items: [{ id: "k1", name: "Turma Noite" }, { id: "k2", name: "Turma Manhã" }], page: 1, size: 100, total: 2 })),
    http.get("/api/v1/modalities/:id/graduation", () => HttpResponse.json({ enabled: true, requireOriginProof: false, canManage: false, levels: [{ id: "l1", name: "Azul", color: "#0000CD", secondaryColor: null, maxDegree: 4, minAge: 16, maxAge: null, kids: false }] })),
    http.get("/api/v1/students", ({ request }) => {
      const p = new URL(request.url).searchParams;
      calls.push(p);
      if (list) return list();
      const q = (p.get("q") ?? "").toLowerCase();
      const items = all.filter((s) => s.name.toLowerCase().includes(q));
      return HttpResponse.json({ items, page: 1, size: 25, total: items.length, counts: { active: 3, former: 1, overdue: 2, blocked: 1 } });
    }),
  );
  return render(
    <ThemeProvider>
      <MemoryRouter initialEntries={[url]}>
        <LocationProbe />
        <SessionProvider>
          <App />
        </SessionProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
}

// Colunas opcionais ligadas (a escolha guardada da conta "a", issue 899).
const withColumns = (...cols: string[]) => localStorage.setItem("ctcore.studentColumns.a", JSON.stringify(cols));

const ready = () => screen.findByRole("heading", { name: /^Alunos$/i, level: 1 });

const check = (user: ReturnType<typeof userEvent.setup>, dialog: HTMLElement, group: string, option: string) =>
  user.click(within(within(dialog).getByRole("group", { name: group })).getByRole("checkbox", { name: option }));
const options = (dialog: HTMLElement, group: string) => within(within(dialog).getByRole("group", { name: group })).queryAllByRole("checkbox").map((c) => c.closest("label")!.textContent);

describe("StudentsPage", () => {
  beforeEach(() => localStorage.clear());

  it("RNF-58 CA2, CA3: com unidade escolhida no topo a consulta leva a dela, ignora ?unitId= do endereço e não há filtro Unidade; em Todas há filtro e coluna", async () => {
    localStorage.setItem("ctcore.unitScope.l1", "u2");
    setup("COORDINATOR", undefined, "a", "/alunos?unitId=u1&modalityId=m1");
    await screen.findByText("Ana Souza");
    expect(calls.at(-1)!.get("unitId")).toBe("u2");
    expect(calls.at(-1)!.get("modalityId")).toBe("m1");
    expect(within(await openFilters(userEvent.setup())).queryByRole("group", { name: /^Unidade$/i })).toBeNull();
    expect(screen.queryByRole("columnheader", { name: /^Unidade$/i })).toBeNull();
    await userEvent.setup().click(screen.getByRole("button", { name: /^Colunas$/i }));
    expect(screen.queryByRole("checkbox", { name: /^Unidade$/i })).toBeNull();
    expect(screen.getByRole("checkbox", { name: /^Turma$/i })).toBeInTheDocument();
  });

  it("RNF-58 CA8: em Todas as unidades a consulta não leva unitId e a coluna Unidade aparece", async () => {
    setup();
    await screen.findByText("Ana Souza");
    expect(calls.at(-1)!.has("unitId")).toBe(false);
    expect(await screen.findByRole("columnheader", { name: /^Unidade$/i })).toBeInTheDocument();
    expect(within(await openFilters(userEvent.setup())).getByRole("group", { name: /^Unidade$/i })).toBeInTheDocument();
  });

  it("CA1 (issue 788): a ficha abre como tela levando filtro e página; Alunos na trilha volta à lista na mesma página e filtro (D2: a lista busca de novo)", async () => {
    const user = userEvent.setup();
    setup("COORDINATOR", undefined, "a", "/alunos?status=ACTIVE&pagina=2");
    const link = await screen.findByRole("link", { name: /^Abrir a ficha de Ana Souza$/i });
    const listed = calls.length;
    expect(link).toHaveAttribute("href", "/alunos/s1?status=ACTIVE&pagina=2");
    await user.click(link);
    await waitFor(() => expect(currentLocation()).toMatchObject({ pathname: "/alunos/s1", search: "?status=ACTIVE&pagina=2" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    const trail = screen.getByRole("navigation", { name: /^Você Está em$/i });
    await user.click(within(trail).getByRole("link", { name: /^Alunos$/i }));
    expect(await screen.findByRole("link", { name: /^Abrir a ficha de Ana Souza$/i })).toBeInTheDocument();
    expect(currentLocation()).toMatchObject({ pathname: "/alunos", search: "?status=ACTIVE&pagina=2" });
    await waitFor(() => expect(calls.length).toBeGreaterThan(listed));
    expect(calls.at(-1)!.get("page")).toBe("2");
    expect(calls.at(-1)!.get("status")).toBe("ACTIVE");
  });

  it("CA9: lista nome, unidade, idade, faixa e data; iniciais sem foto; traço sem faixa; pede a página 25 por nome; sem a linha de idade e unidade abaixo do nome (issue 899)", async () => {
    withColumns("modalities", "class", "status", "financial", "age", "unit", "ageRange", "createdAt");
    setup();
    await ready();
    const row = (await screen.findByText("Ana Souza")).closest("tr")!;
    expect(within(row).getByText("AS")).toBeInTheDocument();
    expect(within(row).queryByText("12 anos · Centro")).toBeNull();
    expect(within(row).getByText("Centro")).toBeInTheDocument();
    expect(within(row).getByText("12 anos")).toBeInTheDocument();
    expect(within(row).getByText("Infantil")).toBeInTheDocument();
    expect(within(row).getByText("10/01/2026")).toBeInTheDocument();
    const other = screen.getByText("João Pereira").closest("tr")!;
    // Faixa etária, modalidades e turma vazias.
    expect(within(other).getAllByText("—")).toHaveLength(3);
    expect(calls.at(-1)!.get("page")).toBe("1");
    expect(calls.at(-1)!.get("size")).toBe("25");
    // RNF-51: sem ordem escolhida a rota usa a criação, a mais recente primeiro.
    expect(calls.at(-1)!.get("sort")).toBeNull();
  });

  it("CA9: foto aparece quando há URL", async () => {
    setup("COORDINATOR", () => HttpResponse.json({ items: [student({ photoUrl: "https://files.example/foto.png" })], page: 1, size: 25, total: 1 }));
    await screen.findByText("Ana Souza");
    expect(document.querySelector("img[src='https://files.example/foto.png']")).not.toBeNull();
    expect(screen.queryByText("AS")).toBeNull();
  });

  it("CA9: filtros de unidade e faixa (vários valores) e a busca refazem a consulta e combinam", async () => {
    const user = userEvent.setup();
    setup();
    await screen.findByText("Ana Souza");
    const dialog = await openFilters(user);
    await waitFor(() => expect(options(dialog, "Unidade")).toEqual(["Centro", "Norte"]));
    await check(user, dialog, "Unidade", "Norte");
    await waitFor(() => expect(calls.at(-1)!.get("unitId")).toBe("u2"));
    await waitFor(() => expect(options(dialog, "Faixa Etária")).toEqual(["Infantil", "Adulto"]));
    await check(user, dialog, "Faixa Etária", "Adulto");
    await check(user, dialog, "Faixa Etária", "Infantil");
    await waitFor(() => expect(calls.at(-1)!.get("ageRangeId")).toBe("r2,r1"));
    await user.keyboard("{Escape}");
    await user.type(screen.getByRole("searchbox", { name: /^Buscar$/i }), "joao");
    await waitFor(() => expect(calls.at(-1)!.get("q")).toBe("joao"));
    expect(calls.at(-1)!.get("unitId")).toBe("u2");
  });

  it("CA9: selos aparecem como texto junto ao nome e o filtro Selo refaz a consulta e some em Limpar filtros", async () => {
    const user = userEvent.setup();
    setup("COORDINATOR", () =>
      HttpResponse.json({ items: calls.at(-1)!.get("seal") ? [] : all, page: 1, size: 25, total: calls.at(-1)!.get("seal") ? 0 : all.length }),
    );
    await screen.findByText("Ana Souza");
    const badges = (text: string) => screen.queryAllByText(text);
    expect(badges("Cadastro Incompleto")).toHaveLength(1);
    expect(badges("Aniversário Hoje")).toHaveLength(1);
    expect(badges("E-mail com Problema")).toHaveLength(0);
    const dialog = await openFilters(user);
    expect(options(dialog, "Selos")).toEqual(["Cadastro Incompleto", "E-mail com Problema", "Aniversário Hoje", "Novo", "Bolsista", "Termo Pendente"]);
    await check(user, dialog, "Selos", "E-mail com Problema");
    await waitFor(() => expect(calls.at(-1)!.get("seal")).toBe("EMAIL_PROBLEM"));
    await user.click(within(dialog).getByRole("button", { name: /^Limpar Filtros$/i }));
    await waitFor(() => expect(calls.at(-1)!.get("seal")).toBeNull());
  });

  it("CA3 (#446): /alunos?classId=k1 consulta com classId e mostra a turma marcada em Filtros", async () => {
    const user = userEvent.setup();
    setup("COORDINATOR", undefined, "a", "/alunos?classId=k1");
    await screen.findByText("Ana Souza");
    await waitFor(() => expect(calls.at(-1)!.get("classId")).toBe("k1"));
    const dialog = await openFilters(user, "Filtros 1");
    await waitFor(() => expect(within(within(dialog).getByRole("group", { name: /^Turma$/i })).getByRole("checkbox", { name: /^Turma Noite$/i })).toBeChecked());
  });

  it("CA27: a linha mostra todas as modalidades ativas com a situação e, na coluna Turma, a turma principal de cada uma; sem matrícula, traço e Sem matrícula", async () => {
    withColumns("modalities", "class", "status");
    setup();
    const row = (await screen.findByText("Ana Souza")).closest("tr")!;
    expect(within(row).getByText("Jiu-Jitsu")).toBeInTheDocument();
    expect(within(row).getByText("Turma Noite")).toBeInTheDocument();
    expect(within(row).getByText("Judô")).toBeInTheDocument();
    expect(within(row).getByText("Turma Manhã")).toBeInTheDocument();
    expect(within(row).getAllByText("Sem graduação")).toHaveLength(2);
    expect(within(row).getByText("Ativo")).toBeInTheDocument();
    expect(within(screen.getByText("João Pereira").closest("tr")!).getByText("Sem Matrícula")).toBeInTheDocument();
  });

  it("CA27: selo Novo aparece como texto junto ao nome e filtra por selo", async () => {
    const user = userEvent.setup();
    setup("COORDINATOR", () => HttpResponse.json({ items: [student({ seals: ["NEW"] })], page: 1, size: 25, total: 1, counts: { active: 1, former: 0 } }));
    await screen.findByText("Ana Souza");
    expect(screen.getAllByText("Novo").length).toBeGreaterThan(0);
    await check(user, await openFilters(user), "Selos", "Novo");
    await waitFor(() => expect(calls.at(-1)!.get("seal")).toBe("NEW"));
  });

  it("CA28: filtros de modalidade, turma e nível refazem a consulta e combinam; o nível só abre com uma modalidade e vem da graduação dela", async () => {
    const user = userEvent.setup();
    setup();
    await screen.findByText("Ana Souza");
    const dialog = await openFilters(user);
    await waitFor(() => expect(options(dialog, "Modalidade")).toEqual(["Jiu-Jitsu", "Judô"]));
    expect(options(dialog, "Turma")).toEqual(["Turma Noite", "Turma Manhã"]);
    expect(within(dialog).getByRole("group", { name: /^Nível$/i })).toBeDisabled();
    await check(user, dialog, "Modalidade", "Jiu-Jitsu");
    await waitFor(() => expect(calls.at(-1)!.get("modalityId")).toBe("m1"));
    await waitFor(() => expect(within(dialog).getByRole("group", { name: /^Nível$/i })).toBeEnabled());
    // a seção desabilitada não abriu junto com as outras: abre agora que a modalidade foi escolhida.
    await user.click(within(dialog).getByRole("button", { name: /^Nível$/i, expanded: false }));
    await waitFor(() => expect(options(dialog, "Nível")).toEqual(["Azul"]));
    await check(user, dialog, "Nível", "Azul");
    await waitFor(() => expect(calls.at(-1)!.get("levelId")).toBe("l1"));
    await check(user, dialog, "Turma", "Turma Noite");
    await waitFor(() => expect(calls.at(-1)!.get("classId")).toBe("k1"));
    expect(calls.at(-1)!.get("modalityId")).toBe("m1");
    expect(calls.at(-1)!.get("levelId")).toBe("l1");
    // RNF-51: mais de uma modalidade vale como OU, e o nível (que depende de uma só) volta a "todos".
    await check(user, dialog, "Modalidade", "Judô");
    await waitFor(() => expect(calls.at(-1)!.get("modalityId")).toBe("m1,m3"));
    expect(calls.at(-1)!.get("levelId")).toBeNull();
    expect(within(dialog).getByRole("group", { name: /^Nível$/i })).toBeDisabled();
  });

  it("CA20: a coluna Situação financeira mostra Em atraso e Em dia e o atalho Em atraso (N) filtra e se desliga", async () => {
    const user = userEvent.setup();
    setup("COORDINATOR", () => HttpResponse.json({ items: [student({ financialStatus: "OVERDUE" }), student({ id: "s2", name: "João Pereira", financialStatus: "CURRENT" })], page: 1, size: 25, total: 2, counts: { active: 3, former: 1, overdue: 2 } }));
    const row = (await screen.findByText("Ana Souza")).closest("tr")!;
    expect(within(row).getByText("Em Atraso")).toBeInTheDocument();
    expect(within(screen.getByText("João Pereira").closest("tr")!).getByText("Em Dia")).toBeInTheDocument();
    const dialog = await pickQuick(user, /^Em Atraso/);
    await waitFor(() => expect(calls.at(-1)!.get("financial")).toBe("OVERDUE"));
    expect(within(dialog).getByRole("radio", { name: /^Em Atraso/ })).toBeChecked();
    await user.click(within(dialog).getByRole("radio", { name: /^Em Atraso/ }));
    await waitFor(() => expect(calls.at(-1)!.get("financial")).toBeNull());
  });

  it("CA29: filtros rápidos Ativos e Ex-alunos mostram a contagem do servidor, filtram e se desligam com o segundo clique", async () => {
    const user = userEvent.setup();
    setup();
    await screen.findByText("Ana Souza");
    const dialog = await openFilters(user);
    const active = await within(dialog).findByRole("radio", { name: /^Ativos\s*3$/ });
    expect(active).not.toBeChecked();
    await user.click(active);
    await waitFor(() => expect(calls.at(-1)!.get("status")).toBe("ACTIVE"));
    expect(within(dialog).getByRole("radio", { name: /^Ativos\s*3$/ })).toBeChecked();
    await user.click(within(dialog).getByRole("radio", { name: /^Ex-alunos\s*1$/ }));
    await waitFor(() => expect(calls.at(-1)!.get("status")).toBe("FORMER"));
    await user.click(within(dialog).getByRole("radio", { name: /^Ex-alunos\s*1$/ }));
    await waitFor(() => expect(calls.at(-1)!.get("status")).toBeNull());
  });

  it("CA6 (#787): sem Exportar CSV nem Bloqueados", async () => {
    setup();
    await screen.findByText("Ana Souza");
    for (const name of ["Exportar CSV", "Bloqueados"]) expect(screen.queryByRole("button", { name })).toBeNull();
  });

  it("CA9: vazio sem alunos; outro texto com Limpar filtros quando o filtro não acha ninguém", async () => {
    const user = userEvent.setup();
    setup("COORDINATOR", () => HttpResponse.json({ items: [], page: 1, size: 25, total: 0 }));
    expect(await screen.findByText("Nada por Aqui Ainda")).toBeInTheDocument();
    await user.type(screen.getByRole("searchbox", { name: /^Buscar$/i }), "zzz");
    expect(await screen.findByText("Nenhum Resultado")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^Limpar Filtros$/i }));
    expect(await screen.findByText("Nada por Aqui Ainda")).toBeInTheDocument();
  });

  it("CA9: erro com Tentar de novo refaz a consulta", async () => {
    const user = userEvent.setup();
    let fail = true;
    setup("COORDINATOR", () => (fail ? HttpResponse.json({ code: "INTERNAL_ERROR" }, { status: 500 }) : HttpResponse.json({ items: all, page: 1, size: 25, total: 2 })));
    const retry = await screen.findByRole("button", { name: /^Tentar de Novo$/i });
    fail = false;
    await user.click(retry);
    expect(await screen.findByText("Ana Souza")).toBeInTheDocument();
  });

  it("CA9: sem permissão quando o servidor responde 403", async () => {
    setup("COORDINATOR", () => HttpResponse.json({ code: "FORBIDDEN" }, { status: 403 }));
    expect(await screen.findByText("Você Não Tem Acesso")).toBeInTheDocument();
  });

  it("canvasStates (#464): erro, vazio, 403 e carregando usam o cartão do canvas, com a busca acima; o 403 tem o cadeado em quadro", async () => {
    // Erro: cartão (section com título em caixa alta) e busca visível.
    const err = setup("COORDINATOR", () => HttpResponse.json({ code: "INTERNAL_ERROR" }, { status: 500 }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveClass("rounded-card");
    expect(within(alert).getByRole("button", { name: /^Tentar de Novo$/i })).toBeInTheDocument();
    expect(screen.getByRole("searchbox", { name: /^Buscar$/i })).toBeInTheDocument();
    err.unmount();

    // Vazio.
    const empty = setup("COORDINATOR", () => HttpResponse.json({ items: [], page: 1, size: 25, total: 0 }));
    expect((await screen.findByText("Nada por Aqui Ainda")).closest("section")).toHaveClass("rounded-card");
    empty.unmount();

    // Carregando: esqueleto da tabela (cabeçalho das colunas e 8 linhas) com role status.
    const loading = setup("COORDINATOR", () => new Promise<Response>(() => {}));
    await waitFor(() => expect(document.querySelectorAll("tbody tr")).toHaveLength(8));
    expect(screen.getAllByRole("status")).not.toHaveLength(0);
    expect(document.querySelector("thead")).toHaveTextContent("Modalidades e Faixa");
    expect(screen.getByRole("searchbox", { name: /^Buscar$/i })).toBeInTheDocument();
    loading.unmount();

    // Sem permissão: cadeado em quadro arredondado acima do título (M4).
    setup("COORDINATOR", () => HttpResponse.json({ code: "FORBIDDEN" }, { status: 403 }));
    const title = await screen.findByText("Você Não Tem Acesso");
    const card = title.closest("section")!;
    expect(card).toHaveClass("rounded-card");
    const frame = within(card).getByTestId("state-icon-frame");
    expect(frame).toHaveClass("rounded-card");
    expect(frame.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("canvasStates (#464): a 360 px o estado de erro não tem violações no axe", async () => {
    window.innerWidth = 360;
    const { container } = setup("COORDINATOR", () => HttpResponse.json({ code: "INTERNAL_ERROR" }, { status: 500 }));
    await screen.findByRole("button", { name: /^Tentar de Novo$/i });
    expect(await axeViolations(container)).toEqual([]);
  });

  it("CA9: trocar de página refaz a consulta", async () => {
    const user = userEvent.setup();
    setup("COORDINATOR", () => HttpResponse.json({ items: all, page: 1, size: 25, total: 60 }));
    await screen.findByText("Ana Souza");
    await user.click(screen.getByRole("button", { name: /^Próxima Página$/i }));
    await waitFor(() => expect(calls.at(-1)!.get("page")).toBe("2"));
  });

  it("CA8: Aluno é fixo; desligar Idade tira a coluna, a escolha volta ao reabrir com a mesma conta e não vale para outra", async () => {
    const user = userEvent.setup();
    const first = setup();
    await screen.findByText("Ana Souza");
    expect(screen.getByRole("columnheader", { name: /^Idade$/i })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^Colunas$/i }));
    expect(screen.queryByRole("checkbox", { name: /^Aluno$/i })).toBeNull();
    await user.click(screen.getByRole("checkbox", { name: /^Idade$/i }));
    expect(screen.queryByRole("columnheader", { name: /^Idade$/i })).toBeNull();
    expect(screen.getByRole("columnheader", { name: /^Aluno$/i })).toBeInTheDocument();
    first.unmount();

    setup();
    await screen.findByText("Ana Souza");
    expect(screen.queryByRole("columnheader", { name: /^Idade$/i })).toBeNull();
    expect(screen.getByRole("columnheader", { name: /^Unidade$/i })).toBeInTheDocument();
  });


  it("CA5 (issue 899): outra conta abre com as colunas do padrão e Turma, Faixa Etária e Cadastrado em ficam só em Colunas", async () => {
    const user = userEvent.setup();
    localStorage.setItem("ctcore.studentColumns.a", JSON.stringify(["unit"]));
    setup("COORDINATOR", undefined, "b");
    await screen.findByText("Ana Souza");
    for (const name of ["Aluno", "Modalidades e Faixa", "Situação", "Financeiro", "Idade", "Unidade"]) expect(screen.getByRole("columnheader", { name })).toBeInTheDocument();
    for (const name of ["Turma", "Faixa Etária", "Cadastrado em", "Graduação", "Modalidades e Turmas"]) expect(screen.queryByRole("columnheader", { name })).toBeNull();
    await user.click(screen.getByRole("button", { name: /^Colunas$/i }));
    await user.click(screen.getByRole("checkbox", { name: /^Turma$/i }));
    expect(screen.getByRole("columnheader", { name: /^Turma$/i })).toBeInTheDocument();
    expect(screen.queryByRole("checkbox", { name: /^Graduação$/i })).toBeNull();
  });

  it("CA5, R7 (issue 899): escolha guardada com a coluna antiga 'graduation' abre sem erro e sem essa coluna", async () => {
    withColumns("graduation", "modalities", "age");
    setup();
    await screen.findByText("Ana Souza");
    expect(screen.getByRole("columnheader", { name: /^Modalidades e Faixa$/i })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: /^Idade$/i })).toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: /^Graduação$/i })).toBeNull();
    expect(screen.queryByRole("columnheader", { name: /^Situação$/i })).toBeNull();
  });

  it("CA8: sem armazenamento disponível a tela abre com todas as colunas e a escolha vale na página", async () => {
    const user = userEvent.setup();
    const get = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    const set = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    setup();
    await screen.findByText("Ana Souza");
    expect(screen.getByRole("columnheader", { name: /^Idade$/i })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^Colunas$/i }));
    await user.click(screen.getByRole("checkbox", { name: /^Idade$/i }));
    expect(screen.queryByRole("columnheader", { name: /^Idade$/i })).toBeNull();
    get.mockRestore();
    set.mockRestore();
  });

  it.each(["COORDINATOR", "ADMINISTRATOR"])("CA10: %s vê Alunos no menu e chega à tela", async (role) => {
    setup(role);
    await ready();
    const links = screen.getAllByRole("link", { name: /^Alunos$/i });
    expect(links.length).toBeGreaterThan(0);
    expect(links[0]).toHaveAttribute("href", "/alunos");
  });

  it("CA10: Professor não vê o item no menu", async () => {
    setup("TEACHER");
    await waitFor(() => expect(screen.queryByText("Carregando…")).toBeNull());
    expect(screen.queryByRole("link", { name: /^Alunos$/i })).toBeNull();
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("CA9: a 360 px não tem violações no axe no tema %s", async (_n, dark) => {
    setDevicePrefersDark(dark);
    window.innerWidth = 360;
    const { container } = setup();
    await screen.findByText("Ana Souza");
    expect(await axeViolations(container)).toEqual([]);
    await userEvent.click(screen.getByRole("button", { name: /^Colunas$/i }));
    expect(await axeViolations(container)).toEqual([]);
  });

  it("D2: as abas são exclusivas e seguem a ordem do canvas", async () => {
    const user = userEvent.setup();
    setup();
    await screen.findByText("Ana Souza");
    const dialog = await openFilters(user);
    expect(within(dialog).getAllByRole("radio").map((b) => b.closest("label")!.textContent)).toEqual(["Ativos 3", "Em Atraso 2", "Bloqueados 1", "Ex-alunos 1"]);
    await user.click(within(dialog).getByRole("radio", { name: /^Ativos/ }));
    await user.click(within(dialog).getByRole("radio", { name: /^Em Atraso/ }));
    await waitFor(() => expect(calls.at(-1)!.get("financial")).toBe("OVERDUE"));
    expect(calls.at(-1)!.get("status")).toBeNull();
  });

  it("RF-INA-01: o filtro Bloqueados vai em status=BLOCKED; a linha mostra Inativo e marca a modalidade bloqueada", async () => {
    const user = userEvent.setup();
    setup("COORDINATOR", () => HttpResponse.json({ items: [student({ status: "INACTIVE", modalities: [{ ...bjj, blocked: true }] })], page: 1, size: 25, total: 1, counts: { active: 0, former: 0, overdue: 0, blocked: 1 } }));
    const row = (await screen.findByText("Ana Souza")).closest("tr")!;
    expect(within(row).getByText("Inativo")).toBeInTheDocument();
    expect(within(row).getByText("Bloqueada")).toHaveAttribute("data-tone", "danger");
    const dialog = await openFilters(user);
    await user.click(within(dialog).getByRole("radio", { name: /^Bloqueados/ }));
    await waitFor(() => expect(calls.at(-1)!.get("status")).toBe("BLOCKED"));
  });

  it("#465 CA1: sem subtítulo nem contagem (antes e depois da resposta), sem Exportar CSV e Nova matrícula", async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => (release = r));
    setup("COORDINATOR", async () => {
      await gate;
      return HttpResponse.json({ items: all, page: 1, size: 25, total: 2, counts: { active: 3, former: 1, overdue: 2, blocked: 1 } });
    });
    await ready();
    expect(screen.queryByText(/ficha por pessoa|carregando…/)).toBeNull();
    release();
    expect(await screen.findByRole("link", { name: /^Nova Matrícula$/i })).toBeInTheDocument();
    expect(screen.queryByText(/ficha por pessoa|\d+ ativos/)).toBeNull();
    expect(screen.queryByRole("button", { name: /^Exportar CSV$/i })).toBeNull();
    expect(screen.getByRole("link", { name: /^Nova Matrícula$/i })).toHaveAttribute("href", "/alunos/nova-matricula");
    expect(screen.queryByText(/Alunos da organização, com a unidade/)).toBeNull();
  });

  it("#465 CA2: Colunas abre o popover, Esc fecha e devolve o foco ao botão", async () => {
    const user = userEvent.setup();
    setup();
    await screen.findByText("Ana Souza");
    const button = screen.getByRole("button", { name: /^Colunas$/i });
    await user.click(button);
    expect(screen.getByRole("dialog", { name: /^Colunas$/i })).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: /^Colunas$/i })).toBeNull();
    expect(button).toHaveFocus();
  });

  it("#465 CA3: Modalidades e Faixa mostra a modalidade com ponto, Situação e Financeiro têm selo com tom, modalidade tem ponto", async () => {
    setup("COORDINATOR", () => HttpResponse.json({ items: [student({ status: "ACTIVE", financialStatus: "OVERDUE", modalities: [bjj] })], page: 1, size: 25, total: 1, counts: { active: 1, former: 0, overdue: 1 } }));
    const row = (await screen.findByText("Ana Souza")).closest("tr")!;
    expect(screen.getByRole("columnheader", { name: /^Modalidades e Faixa$/i })).toBeInTheDocument();
    expect(within(row).getByText("Sem graduação")).toBeInTheDocument();
    expect(within(row).getByText("Em Atraso")).toHaveAttribute("data-tone", "danger");
    expect(within(row).getByText("Ativo")).toHaveAttribute("data-tone", "ok");
    expect(row.querySelector("[data-tone][class*=rounded-full][class*=size-2]")).not.toBeNull();
    expect(screen.queryByRole("button", { name: /^Bloqueados/ })).toBeNull();
  });

  it("CA3 (issue 899): no celular, com uma unidade escolhida, o cartão mostra a idade e não repete a unidade", async () => {
    localStorage.setItem("ctcore.unitScope.l1", "u1");
    setDeviceNarrow(true);
    try {
      setup();
      await screen.findByText("Ana Souza");
      expect(screen.getByText("12 anos")).toBeInTheDocument();
      expect(screen.queryByText(/12 anos ·/)).toBeNull();
    } finally {
      setDeviceNarrow(false);
    }
  });

  it("#465 CA5: abaixo de 640 px há um cartão por aluno com a seta para a ficha, Nova matrícula ao lado de Filtros e sem Colunas", async () => {
    setDeviceNarrow(true);
    try {
      setup();
      await screen.findByText("Ana Souza");
      expect(screen.queryByRole("table")).toBeNull();
      expect(screen.getAllByRole("listitem").length).toBeGreaterThanOrEqual(2);
      expect(screen.getByRole("link", { name: /^Abrir a ficha de Ana Souza$/i })).toHaveAttribute("href", "/alunos/s1");
      // D5: o cartão mostra a idade e, em Todas as unidades, a unidade.
      expect(screen.getByText("12 anos · Centro")).toBeInTheDocument();
      expect(screen.getAllByRole("link", { name: /^Nova Matrícula$/i })).toHaveLength(1);
      expect(screen.getByRole("button", { name: /^Filtros$/i })).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /^Colunas$/i })).toBeNull();
      expect(screen.queryByRole("button", { name: /^Exportar CSV$/i })).toBeNull();
    } finally {
      setDeviceNarrow(false);
    }
  });

  it("CA6/CA8: abaixo de 640 px os filtros abrem numa folha com os mesmos campos e Limpar filtros", async () => {
    setDeviceNarrow(true);
    try {
      const user = userEvent.setup();
      setup("COORDINATOR", undefined, "a", "/alunos?modalityId=m1&classId=k1");
      await screen.findByText("Ana Souza");
      const dialog = await openFilters(user, "Filtros 2");
      expect(within(dialog).getByRole("group", { name: /^Nível$/i })).toBeEnabled();
      await check(user, dialog, "Modalidade", "Judô");
      await waitFor(() => expect(calls.at(-1)!.get("modalityId")).toBe("m1,m3"));
      await user.click(within(dialog).getByRole("button", { name: /^Limpar Filtros$/i }));
      await waitFor(() => expect(calls.at(-1)!.get("modalityId")).toBeNull());
      expect(within(dialog).getByRole("group", { name: /^Nível$/i })).toBeDisabled();
    } finally {
      setDeviceNarrow(false);
    }
  });

  const marked = [student({ modalities: [bjj] }), student({ id: "s2", name: "João Pereira", modalities: [bjj] }), student({ id: "s3", name: "Rita Lima", modalities: [judo] })];
  const markedList = () => HttpResponse.json({ items: marked, page: 1, size: 25, total: 3, counts: { active: 3, former: 0, overdue: 0 } });

  it("issue 799 CA1, CA6, CA7: a barra só existe com linha marcada; sem turma, modalidade ou unidade comum as ações ficam desabilitadas com o motivo", async () => {
    const user = userEvent.setup();
    setup("COORDINATOR", markedList);
    await ready();
    expect(screen.queryByRole("button", { name: "Trocar de Turma" })).not.toBeInTheDocument();
    await user.click((await screen.findAllByRole("checkbox", { name: "Selecionar Linha" }))[0]);
    expect(screen.getByRole("status")).toHaveTextContent("1 selecionado");
    for (const name of ["Trocar de Turma", "Graduar", "Enviar Comunicado"]) expect(screen.getByRole("button", { name })).toBeEnabled();
    expect(currentLocation().pathname).toBe("/alunos");
    await user.click(screen.getAllByRole("checkbox", { name: "Selecionar Linha" })[2]);
    for (const name of ["Trocar de Turma", "Graduar", "Enviar Comunicado"]) expect(screen.getByRole("button", { name })).toBeDisabled();
    expect(screen.getByText("Marque alunos da mesma turma principal")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /limpar seleção/i }));
    expect(screen.queryByRole("button", { name: "Graduar" })).not.toBeInTheDocument();
  });

  it("issue 110 CA7, CA9: Inativar em lote pede o motivo, grava os marcados e conta os sem mudança; some para quem não gerencia", async () => {
    const user = userEvent.setup();
    const sent: unknown[] = [];
    setup("COORDINATOR", markedList);
    server.use(http.post("/api/v1/students/inactivation", async ({ request }) => (sent.push(await request.json()), HttpResponse.json({ changed: 1, unchanged: 1 }))));
    await ready();
    const boxes = await screen.findAllByRole("checkbox", { name: "Selecionar Linha" });
    await user.click(boxes[0]);
    await user.click(boxes[1]);
    await user.click(screen.getByRole("button", { name: "Inativar" }));
    const dialog = await screen.findByRole("dialog", { name: "Inativar Alunos" });
    expect(within(dialog).getByRole("button", { name: "Inativar" })).toBeDisabled();
    await user.selectOptions(within(dialog).getByRole("combobox", { name: /Motivo/ }), "FINANCIAL");
    await user.click(within(dialog).getByRole("button", { name: "Inativar" }));
    expect(await screen.findByText("1 aluno inativado. 1 sem mudança.")).toBeInTheDocument();
    expect(sent).toEqual([{ studentIds: [marked[0].id, "s2"], reason: "FINANCIAL" }]);
  });

  it("issue 799 CA7, CA8: trocar de turma grava os marcados, avisa quantos já estavam e limpa a seleção; o erro por aluno fica na janela", async () => {
    const user = userEvent.setup();
    const sent: unknown[] = [];
    let fail = true;
    setup("COORDINATOR", markedList);
    server.use(
      http.post("/api/v1/students/class-change", async ({ request }) => {
        sent.push(await request.json());
        if (fail) return HttpResponse.json({ code: "VALIDATION_ERROR", message: "m", traceId: "t", fields: [{ field: "studentIds[1]", message: "João Pereira: sem a modalidade ativa na unidade da turma" }] }, { status: 400 });
        return HttpResponse.json({ changed: 1, unchanged: 1 });
      }),
    );
    await ready();
    const boxes = await screen.findAllByRole("checkbox", { name: "Selecionar Linha" });
    await user.click(boxes[0]);
    await user.click(boxes[1]);
    await user.click(screen.getByRole("button", { name: "Trocar de Turma" }));
    const dialog = await screen.findByRole("dialog", { name: "Trocar de Turma" });
    await user.selectOptions(await within(dialog).findByRole("combobox", { name: /Turma/ }), "k2");
    await user.click(within(dialog).getByRole("button", { name: "Trocar de Turma" }));
    expect(await within(dialog).findByText("João Pereira: sem a modalidade ativa na unidade da turma")).toBeInTheDocument();
    fail = false;
    await user.click(within(dialog).getByRole("button", { name: "Trocar de Turma" }));
    expect(await screen.findByText("1 aluno trocou de turma. 1 já estava na turma.")).toBeInTheDocument();
    expect(sent.at(-1)).toMatchObject({ studentIds: ["s1", "s2"], classId: "k2" });
    await waitFor(() => expect(screen.queryByRole("button", { name: /limpar seleção/i })).not.toBeInTheDocument());
  });

  it("#1281: no lote, quem fica fora da faixa etária aparece no aviso e uma marca vale para todos", async () => {
    const user = userEvent.setup();
    const sent: unknown[] = [];
    setup("COORDINATOR", markedList);
    server.use(
      http.get("/api/v1/classes", () => HttpResponse.json({ items: [{ id: "k1", name: "Turma Noite" }, { id: "k2", name: "Turma Manhã", ageRange: { name: "Adulto", minAge: 18, maxAge: null } }], page: 0, size: 100, total: 2 })),
      http.post("/api/v1/students/class-change", async ({ request }) => {
        sent.push(await request.json());
        return HttpResponse.json({ changed: 2, unchanged: 0 });
      }),
    );
    await ready();
    const boxes = await screen.findAllByRole("checkbox", { name: "Selecionar Linha" });
    await user.click(boxes[0]);
    await user.click(boxes[1]);
    await user.click(screen.getByRole("button", { name: "Trocar de Turma" }));
    const dialog = await screen.findByRole("dialog", { name: "Trocar de Turma" });
    await user.selectOptions(await within(dialog).findByRole("combobox", { name: /Turma/ }), "k2");
    expect(within(dialog).getByText("Fora da faixa etária da turma, faixa 18 ou mais:")).toBeInTheDocument();
    expect(within(dialog).getByText("Ana Souza: 12 anos")).toBeInTheDocument();
    expect(within(dialog).getByText("João Pereira: 12 anos")).toBeInTheDocument();
    const submit = within(dialog).getByRole("button", { name: "Trocar de Turma" });
    expect(submit).toBeDisabled();
    await user.click(within(dialog).getByRole("checkbox", { name: "Confirmo a entrada destes alunos fora da faixa etária" }));
    await user.click(submit);
    await waitFor(() => expect(sent).toEqual([{ studentIds: ["s1", "s2"], classId: "k2", ageConfirmations: ["s1", "s2"].map((studentId) => ({ studentId, studentAge: 12, minAge: 18, maxAge: null })) }]));
  });

  it("issue 1279: Nova Cobrança cria uma por marcado na unidade comum e limpa a seleção; sem unidade comum fica desabilitada com o motivo", async () => {
    const user = userEvent.setup();
    const sent: Record<string, unknown>[] = [];
    setup("COORDINATOR", markedList);
    server.use(http.post("/api/v1/charges/one-off", async ({ request }) => (sent.push((await request.json()) as Record<string, unknown>), HttpResponse.json({ created: 2, totalCents: 24000 }, { status: 201 }))));
    await ready();
    const boxes = await screen.findAllByRole("checkbox", { name: "Selecionar Linha" });
    await user.click(boxes[0]);
    await user.click(boxes[2]);
    expect(screen.getByRole("button", { name: "Nova Cobrança" })).toBeDisabled();
    expect(screen.getByText("Para criar cobrança, marque alunos de uma mesma unidade")).toBeInTheDocument();
    await user.click(boxes[2]);
    await user.click(boxes[1]);
    await user.click(screen.getByRole("button", { name: "Nova Cobrança" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Nova Cobrança Avulsa" }));
    expect(dialog.queryByRole("radiogroup", { name: "Para quem" })).not.toBeInTheDocument();
    expect(dialog.getByText("Unidade: Centro")).toBeInTheDocument();
    for (const name of ["Ana Souza", "João Pereira"]) expect(dialog.getByRole("checkbox", { name })).toBeChecked();
    await user.type(dialog.getByLabelText(/Descrição/), "Exame de faixa");
    await user.type(dialog.getByLabelText(/Valor/), "12000");
    fireEvent.change(dialog.getByLabelText(/Vencimento/), { target: { value: "2099-01-10" } });
    expect(dialog.getByText("2 cobranças · R$ 240,00")).toBeInTheDocument();
    await user.click(dialog.getByRole("button", { name: "Criar cobranças" }));
    expect(await screen.findByText("2 cobranças criadas.")).toBeInTheDocument();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ unitId: "u1", studentIds: ["s1", "s2"], amountCents: 12000 });
    expect(sent[0]).not.toHaveProperty("classId");
    await waitFor(() => expect(screen.queryByRole("button", { name: /limpar seleção/i })).not.toBeInTheDocument());
  });
});
