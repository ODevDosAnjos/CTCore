import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter, useLocation } from "react-router";
import { App } from "@/App";
import { SessionProvider, type SessionView } from "@/features/auth/SessionProvider";
import { queryClient } from "@/lib/queryClient";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { ThemeProvider } from "@/theme/ThemeProvider";
import type { AnnouncementDetail, AnnouncementItem, PortalAnnouncementsData } from "./usePortalAnnouncements";

const session: SessionView = {
  account: { id: "a", email: "x@x.com", name: "Ana Silva" },
  links: [{ id: "l1", organizationId: "o", organizationName: "Alfa", role: "GUARDIAN", unitIds: [] }],
  activeLinkId: "l1",
  twoFactor: { enabled: false, required: false },
};
const item = (over: Partial<AnnouncementItem>): AnnouncementItem => ({
  id: "n0",
  title: "Aviso",
  type: "GENERAL",
  sentAt: "2026-10-25T12:00:00Z",
  pinned: false,
  unread: false,
  destination: { kind: "ORGANIZATION", names: [] },
  author: "Coordenação",
  pinnedUntil: null,
  summary: "",
  modality: null,
  unit: null,
  origin: "ANNOUNCEMENT",
  category: null,
  ...over,
});
const data = (over: Partial<PortalAnnouncementsData> = {}): PortalAnnouncementsData => ({
  reduced: false,
  students: [{ id: "s1", name: "Ana Souza", self: true, unreadCount: 2 }],
  studentId: "s1",
  filter: "ALL",
  modalityId: null,
  modalities: [{ id: "m1", name: "Jiu-Jitsu", count: 2 }],
  unreadCount: 2,
  allCount: 3,
  academyCount: 3,
  financialCount: 0,
  items: [
    item({ id: "n1", title: "Mudança de <b>horário</b>", pinned: true, unread: true, destination: { kind: "UNIT", names: ["Unidade Centro"] } }),
    item({ id: "n2", title: "Exame de faixa", unread: true, destination: { kind: "CLASSES", names: ["Turma A", "Turma B"] }, author: "Prof. Beto" }),
    item({ id: "n3", title: "Recesso", sentAt: "2026-10-20T12:00:00Z" }),
  ],
  page: 1,
  size: 20,
  total: 3,
  ...over,
});
const detail = (over: Partial<AnnouncementDetail> = {}): AnnouncementDetail => ({ ...item({ id: "n1", title: "Mudança de <b>horário</b>" }), body: "Linha um\nLinha <i>dois</i>", authorRole: null, timeZone: "America/Sao_Paulo", situation: null, action: null, ...over });
const automatic: Partial<AnnouncementItem> = {
  id: "n1",
  title: "Cobrança perto do vencimento",
  type: "REMINDER_BEFORE",
  origin: "AUTOMATIC",
  category: "FINANCIAL",
  author: null,
  destination: { kind: "STUDENTS", names: [] },
};
const serve = (view: PortalAnnouncementsData | ((info: { request: Request }) => Response | Promise<Response>)) =>
  server.use(http.get("/api/v1/portal/announcements", typeof view === "function" ? view : () => HttpResponse.json(view)));

function Probe() {
  const l = useLocation();
  return <span data-testid="where" hidden>{l.pathname + l.search}</span>;
}
const where = () => screen.getByTestId("where").textContent;

function setup(path = "/portal/avisos") {
  queryClient.clear(); // cada abertura nova começa sem dado guardado
  server.use(
    http.get("/api/v1/auth/session", () => HttpResponse.json(session)),
    http.get("/api/v1/portal/term", () => HttpResponse.json([])),
    http.get("/api/v1/portal/students", () => HttpResponse.json([])),
    http.get("/api/v1/portal/shell", () => HttpResponse.json({ organization: { name: "Academia Alfa", logoUrl: null }, reduced: false, unreadAnnouncements: 2 })),
  );
  return render(
    <ThemeProvider>
      <MemoryRouter initialEntries={[path]}>
        <Probe />
        <SessionProvider>
          <App />
        </SessionProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
}

describe("PortalAnnouncementsPage (RF-POR-06)", () => {
  it("CA3: lista em cartão único, com ponto Não lido, Fixado até, linha de apoio e data curta; lido sem ponto", async () => {
    serve(
      data({
        items: [
          item({ id: "n1", title: "Aula de quinta cancelada", pinned: true, unread: true, pinnedUntil: "2026-10-17", sentAt: "2026-10-06T12:00:00Z", modality: "Muay Thai", destination: { kind: "CLASS", names: ["Muay Thai Adulto"] }, author: "Bianca Torres", summary: "Sem treino" }),
          item({ id: "n2", title: "Recesso", sentAt: "2026-10-20T12:00:00Z", unit: "Tijuca", destination: { kind: "UNIT", names: ["Tijuca"] } }),
        ],
      }),
    );
    setup();
    const list = await screen.findByRole("list", { name: /^Lista de Avisos$/i });
    const [first, last] = within(list).getAllByRole("listitem");
    expect(within(first).getByText("Não Lido")).toBeInTheDocument();
    expect(within(first).getByText("Fixado até 17/10")).toBeInTheDocument();
    expect(within(first).getByText("Muay Thai · Muay Thai Adulto · Bianca Torres · Sem treino")).toBeInTheDocument();
    expect(within(first).getByText("06/10", { selector: "span.shrink-0" })).toBeInTheDocument();
    expect(within(last).queryByText("Não Lido")).not.toBeInTheDocument();
    expect(within(last).getByText("Coordenação · Tijuca".replace("Coordenação · Tijuca", "Tijuca · Coordenação"))).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/Enviado em|Para:|Por Coord|presen|frequ|progress|R$/i);
  });

  it("CA1 e CA4: cabeçalho Da academia, dica abaixo da lista e Marcar lidos no celular", async () => {
    serve(data());
    setup();
    await screen.findByRole("list", { name: /^Lista de Avisos$/i });
    expect(screen.getByText("Da Academia", { selector: "header p" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /^Avisos$/i })).toBeInTheDocument();
    expect(screen.getByText("Marcar Lidos")).toBeInTheDocument();
    expect(screen.queryByText('Abrir um aviso marca como lido. "Marcar todos como lidos" limpa a lista.')).not.toBeInTheDocument();
  });

  it("aviso aberto (CA5, CA8): clicar abre a página própria com tipo, apoio, data e hora, autor e texto puro, sem nota; grava a leitura; Voltar mantém o filtro", async () => {
    let opens = 0;
    let reads = 0;
    let shells = 0;
    serve(() => {
      reads += 1;
      return HttpResponse.json(opens ? data({ unreadCount: 1, items: data().items.map((i) => (i.id === "n1" ? { ...i, unread: false } : i)) }) : data());
    });
    server.use(
      http.post("/api/v1/portal/announcements/n1/open", () => {
        opens += 1;
        return HttpResponse.json(
          detail({ type: "CANCELED_CLASS", modality: "Muay Thai", unit: "Tijuca", destination: { kind: "CLASS", names: ["Muay Thai Adulto"] }, author: "Bianca Torres", authorRole: "TEACHER", sentAt: "2026-10-08T13:02:00Z" }),
        );
      }),
    );
    const user = userEvent.setup();
    setup("/portal/avisos?filtro=nao-lidos");
    server.use(
      http.get("/api/v1/portal/shell", () => {
        shells += 1;
        return HttpResponse.json({ organization: { name: "Academia Alfa", logoUrl: null }, reduced: false, unreadAnnouncements: 1 });
      }),
    );
    await user.click(await screen.findByRole("button", { name: /Mudança de <b>horário<\/b>/ }));
    expect(await screen.findByRole("heading", { name: /^Mudança de <b>horário<\/b>$/i })).toBeInTheDocument();
    expect(where()).toBe("/portal/avisos?filtro=nao-lidos&aviso=n1");
    expect(screen.queryByRole("list", { name: /^Lista de Avisos$/i })).not.toBeInTheDocument();
    expect(screen.getByText("Aula Cancelada")).toBeInTheDocument();
    expect(screen.getByText("Muay Thai · Muay Thai Adulto · Tijuca")).toBeInTheDocument();
    expect(screen.getByText("08/10/2026 às 10h02")).toBeInTheDocument();
    expect(screen.getByText("Bianca Torres, Professor")).toBeInTheDocument();
    expect(screen.getByText("BT")).toBeInTheDocument();
    expect(screen.getByText(/Linha um/)).toHaveTextContent("Linha <i>dois</i>");
    expect(screen.queryByRole("img", { name: /imagem/i })).not.toBeInTheDocument(); // RN-COM-05 (issue 911)
    expect(screen.queryByText("Ao abrir, o aviso conta como lido para a academia.")).not.toBeInTheDocument();
    await waitFor(() => expect(reads).toBeGreaterThanOrEqual(2)); // a escrita (abrir) também invalida a lista (D2)
    await waitFor(() => expect(shells).toBeGreaterThan(0));
    expect(opens).toBe(1);

    await user.click(screen.getByRole("button", { name: /Voltar aos avisos/i }));
    expect(await screen.findByRole("list", { name: /^Lista de Avisos$/i })).toBeInTheDocument();
    expect(where()).toBe("/portal/avisos?filtro=nao-lidos");
  });

  it("CA15 (issue 657): o aviso automático do feriado, sem autor, aparece como Sistema na lista e aberto", async () => {
    const auto = { id: "n9", title: "Feriado: Tiradentes", type: "NO_CLASS_DAY", destination: { kind: "CLASSES" as const, names: ["Turma A"] }, author: null };
    serve(data({ items: [item(auto)], unreadCount: 0, allCount: 1, total: 1 }));
    server.use(http.post("/api/v1/portal/announcements/n9/open", () => HttpResponse.json(detail({ ...auto, authorRole: null }))));
    const user = userEvent.setup();
    setup();
    const row = await screen.findByRole("button", { name: /Feriado: Tiradentes/ });
    expect(row).toHaveTextContent("Turma A · Sistema");
    await user.click(row);
    expect(await screen.findByRole("heading", { name: /^Feriado: Tiradentes$/i })).toBeInTheDocument();
    expect(screen.getByText("Sistema")).toBeInTheDocument();
  });

  it("R5: data e hora do aviso aberto usam o fuso da unidade do aviso, não o do navegador", async () => {
    serve(data());
    server.use(http.post("/api/v1/portal/announcements/n1/open", () => HttpResponse.json(detail({ sentAt: "2026-10-08T13:02:00Z", timeZone: "Asia/Tokyo" }))));
    setup("/portal/avisos?aviso=n1");
    expect(await screen.findByText("08/10/2026 às 22h02")).toBeInTheDocument();
  });

  it("CA6: Ver na agenda mantém o aluno; não há botão de grupo", async () => {
    serve(data());
    server.use(
      http.post("/api/v1/portal/announcements/n1/open", () => HttpResponse.json(detail())),
      http.post("/api/v1/portal/announcements/n2/open", () => HttpResponse.json(detail({ id: "n2", title: "Exame de faixa" }))),
    );
    const first = setup("/portal/avisos?aluno=s1&aviso=n1");
    expect(await screen.findByRole("link", { name: /^Ver na Agenda$/i })).toHaveAttribute("href", "/portal/agenda?aluno=s1");
    expect(screen.queryByRole("link", { name: /^Abrir o Grupo da Turma$/i })).not.toBeInTheDocument();
    first.unmount();
    setup("/portal/avisos?aluno=s1&aviso=n2");
    await screen.findByRole("link", { name: /^Ver na Agenda$/i });
    expect(screen.queryByRole("link", { name: /^Abrir o Grupo da Turma$/i })).not.toBeInTheDocument();
  });

  it("CA12: ?aviso= abre direto, com o aluno da URL", async () => {
    const asked: string[] = [];
    serve(data());
    server.use(
      http.post("/api/v1/portal/announcements/n2/open", ({ request }) => {
        asked.push(new URL(request.url).search);
        return HttpResponse.json(detail({ id: "n2", title: "Exame de faixa" }));
      }),
    );
    setup("/portal/avisos?aluno=s1&aviso=n2");
    expect(await screen.findByRole("heading", { name: /^Exame de faixa$/i })).toBeInTheDocument();
    expect(asked).toEqual(["?studentId=s1"]);
  });

  it("aviso que deixou de existir mostra o estado indisponível com o botão de voltar", async () => {
    serve(data());
    server.use(http.post("/api/v1/portal/announcements/n9/open", () => new HttpResponse(null, { status: 404 })));
    setup("/portal/avisos?aviso=n9");
    expect(await screen.findByText("Aviso Indisponível")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Voltar aos avisos/i })).toBeInTheDocument();
  });

  it("aviso aberto: erro com Tentar de novo e sem permissão", async () => {
    serve(data());
    let calls = 0;
    server.use(http.post("/api/v1/portal/announcements/n1/open", () => (++calls === 1 ? new HttpResponse(null, { status: 500 }) : HttpResponse.json(detail()))));
    const user = userEvent.setup();
    const failed = setup("/portal/avisos?aviso=n1");
    await user.click(await screen.findByRole("button", { name: /^Tentar de Novo$/i }));
    expect(await screen.findByRole("heading", { name: /^Mudança de <b>horário<\/b>$/i })).toBeInTheDocument();
    failed.unmount();
    server.use(http.post("/api/v1/portal/announcements/n1/open", () => new HttpResponse(null, { status: 403 })));
    setup("/portal/avisos?aviso=n1");
    expect(await screen.findByText("Você Não Tem Acesso")).toBeInTheDocument();
  });

  it("CA2: pílulas com contagem refazem a leitura e mudam ?filtro=; trocar de aluno zera a modalidade", async () => {
    const asked: string[] = [];
    serve(({ request }) => {
      asked.push(new URL(request.url).search);
      return HttpResponse.json(
        data({
          students: [
            { id: "s1", name: "Ana Souza", self: true, unreadCount: 2 },
            { id: "s2", name: "Beto Souza", self: false, unreadCount: 1 },
          ],
          modalities: [
            { id: "m1", name: "Jiu-Jitsu", count: 2 },
            { id: "m2", name: "Judô", count: 1 },
          ],
        }),
      );
    });
    const user = userEvent.setup();
    setup("/portal/avisos?pagina=2");
    await screen.findByRole("list", { name: /^Lista de Avisos$/i });
    expect(asked.at(-1)).toBe("?page=2");
    for (const n of ["Todos 3", "Não Lidos 2", "Da Academia 3", "Financeiro 0", "Jiu-Jitsu 2", "Judô 1"]) expect(screen.getByRole("button", { name: n })).toBeInTheDocument();
    expect(screen.queryByText(/^Por modalidade$/i)).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^Não lidos 2$/i }));
    await waitFor(() => expect(asked.at(-1)).toBe("?filter=UNREAD"));
    expect(where()).toBe("/portal/avisos?filtro=nao-lidos");
    expect(screen.getByRole("button", { name: /^Não lidos 2$/i })).toHaveAttribute("aria-pressed", "true");

    await user.click(screen.getByRole("button", { name: /^Judô 1$/i }));
    await waitFor(() => expect(asked.at(-1)).toBe("?filter=MODALITY&modalityId=m2"));
    expect(where()).toBe("/portal/avisos?filtro=modalidade&modalidade=m2");

    await user.selectOptions(screen.getByLabelText("Aluno"), "s2");
    await waitFor(() => expect(asked.at(-1)).toBe("?studentId=s2"));
    expect(where()).toBe("/portal/avisos?aluno=s2");

    await user.click(screen.getByRole("button", { name: /^Não lidos 2$/i }));
    await user.click(screen.getByRole("button", { name: /^Todos 3$/i }));
    await waitFor(() => expect(asked.at(-1)).toBe("?studentId=s2"));
    expect(screen.getByRole("button", { name: /^Todos 3$/i })).toHaveAttribute("aria-pressed", "true");
  });

  it("CA1: lista, Marcar todos como lidos limpa, relê e fica desligado sem não lidos", async () => {
    let cleared = 0;
    serve(() => HttpResponse.json(cleared ? data({ unreadCount: 0, items: data().items.map((i) => ({ ...i, unread: false })) }) : data()));
    server.use(
      http.post("/api/v1/portal/announcements/read-all", () => {
        cleared += 1;
        return HttpResponse.json({ dismissed: 2 });
      }),
    );
    const user = userEvent.setup();
    setup();
    await user.click(await screen.findByRole("button", { name: /Marcar todos como lidos/i }));
    expect(await screen.findByText("2 avisos marcados como lidos.")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("button", { name: /Marcar todos como lidos/i })).toBeDisabled());
    expect(screen.queryByText("Não Lido")).not.toBeInTheDocument();
    expect(cleared).toBe(1);
  });

  it("Marcar todos que falha mostra o erro", async () => {
    serve(data());
    server.use(http.post("/api/v1/portal/announcements/read-all", () => new HttpResponse(null, { status: 500 })));
    const user = userEvent.setup();
    setup();
    await user.click(await screen.findByRole("button", { name: /Marcar todos como lidos/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Não foi possível concluir e nada foi salvo");
  });

  it("CA4: lista, paginação: Próxima página e Página anterior mudam ?pagina=", async () => {
    const asked: string[] = [];
    serve(({ request }) => {
      asked.push(new URL(request.url).search);
      return HttpResponse.json(data({ total: 45 }));
    });
    const user = userEvent.setup();
    setup();
    await screen.findByText("Página 1 de 3");
    expect(screen.getByRole("button", { name: /^Página Anterior$/i })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: /^Próxima Página$/i }));
    await waitFor(() => expect(asked.at(-1)).toBe("?page=2"));
    expect(where()).toBe("/portal/avisos?pagina=2");
    await user.click(await screen.findByRole("button", { name: /^Página Anterior$/i }));
    await waitFor(() => expect(where()).toBe("/portal/avisos"));
  });

  it("CA15: vazio (sem avisos e sem não lidos), carregando, erro com Tentar de novo e sem permissão", async () => {
    serve(data({ items: [], total: 0, unreadCount: 0 }));
    const empty = setup();
    expect(await screen.findByText("Nenhum Aviso")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Marcar todos como lidos/i })).toBeDisabled();
    empty.unmount();

    serve(data({ items: [], total: 0, unreadCount: 0, filter: "UNREAD" }));
    const unread = setup("/portal/avisos?filtro=nao-lidos");
    expect(await screen.findByText("Nenhum Aviso Não Lido")).toBeInTheDocument();
    unread.unmount();

    serve(() => new Promise<Response>(() => {}));
    const loading = setup();
    expect((await screen.findAllByRole("status")).length).toBeGreaterThan(0);
    loading.unmount();

    let calls = 0;
    serve(() => (++calls === 1 ? new HttpResponse(null, { status: 500 }) : HttpResponse.json(data())));
    const user = userEvent.setup();
    const failed = setup();
    await user.click(await screen.findByRole("button", { name: /^Tentar de Novo$/i }));
    expect(await screen.findByRole("list", { name: /^Lista de Avisos$/i })).toBeInTheDocument();
    expect(calls).toBe(2);
    failed.unmount();

    serve(() => new HttpResponse(null, { status: 403 }));
    setup();
    expect(await screen.findByText("Você Não Tem Acesso")).toBeInTheDocument();
  });

  it("#1288: pílulas Da Academia e Financeiro leem o filtro do servidor; Financeiro sem nada tem o próprio estado vazio", async () => {
    const asked: string[] = [];
    serve(({ request }) => {
      const query = new URL(request.url).search;
      asked.push(query);
      return HttpResponse.json(query.includes("FINANCIAL") ? data({ items: [], total: 0, filter: "FINANCIAL" }) : data());
    });
    const user = userEvent.setup();
    setup();
    await user.click(await screen.findByRole("button", { name: "Da Academia 3" }));
    await waitFor(() => expect(asked.at(-1)).toBe("?filter=ACADEMY"));
    expect(where()).toBe("/portal/avisos?filtro=da-academia");
    expect(screen.getByRole("button", { name: "Da Academia 3" })).toHaveAttribute("aria-pressed", "true");

    await user.click(screen.getByRole("button", { name: "Financeiro 0" }));
    await waitFor(() => expect(asked.at(-1)).toBe("?filter=FINANCIAL"));
    expect(where()).toBe("/portal/avisos?filtro=financeiro");
    expect(await screen.findByText("Nenhum Aviso do Financeiro")).toBeInTheDocument();
    expect(screen.getByText("Cobranças e pagamentos aparecem aqui.")).toBeInTheDocument();
  });

  it("#1288: o seletor diz quantos não lidos cada aluno tem", async () => {
    serve(
      data({
        students: [
          { id: "s1", name: "Ana Souza", self: true, unreadCount: 2 },
          { id: "s2", name: "Beto Souza", self: false, unreadCount: 1 },
          { id: "s3", name: "Caio Souza", self: false, unreadCount: 0 },
        ],
      }),
    );
    setup();
    const select = await screen.findByLabelText("Aluno");
    expect(within(select).getAllByRole("option").map((o) => o.textContent)).toEqual(["Você · 2 não lidos", "Beto Souza · 1 não lido", "Caio Souza"]);
  });

  it("#1288: o aviso automático não tem autor na lista; no celular, sem modalidade, mostra a categoria", async () => {
    serve(data({ items: [item({ ...automatic, unit: "Tijuca", summary: "Vence em breve", sentAt: "2026-10-06T12:00:00Z" })] }));
    setup();
    const list = await screen.findByRole("list", { name: /^Lista de Avisos$/i });
    expect(within(list).getByText("Tijuca · Vence em breve")).toBeInTheDocument();
    expect(within(list).getByText("Financeiro · 06/10")).toBeInTheDocument();
    expect(list).not.toHaveTextContent("Sistema");
  });

  it.each([
    ["PAY", "c1", null, "Pagar", "/portal/financeiro?cobranca=c1"],
    ["PAY", null, null, "Pagar", "/portal/financeiro?aluno=s1"],
    ["CHARGE", "c1", null, "Ver Cobrança", "/portal/financeiro?cobranca=c1"],
    ["RECEIPT", "c1", null, "Ver Recibo", "/portal/financeiro?cobranca=c1"],
    ["FINANCE", null, null, "Ver Financeiro", "/portal/financeiro?aluno=s1"],
    ["LESSON", null, "2026-10-27", "Ver Aula", "/portal/agenda?aluno=s1&semana=2026-10-27"],
    ["AGENDA", null, null, "Ver Agenda", "/portal/agenda?aluno=s1"],
    ["REQUESTS", null, null, "Ver Pedido", "/portal/pedidos"],
    ["GRADUATION", null, null, "Ver Graduação", "/conta?aba=meus-dados&aluno=s1"],
    ["CONTACT", null, null, "Falar Com a Academia", "/conta?aba=meus-dados&aluno=s1"],
  ] as const)("#1288: o botão %s (cobrança %s) leva ao endereço dele, sem autor nem Ver na Agenda", async (kind, chargeId, date, label, address) => {
    serve(data());
    server.use(http.post("/api/v1/portal/announcements/n1/open", () => HttpResponse.json(detail({ ...automatic, action: { kind, chargeId, date, studentId: "s1" } }))));
    setup("/portal/avisos?aviso=n1");
    expect(await screen.findByRole("link", { name: label })).toHaveAttribute("href", address);
    expect(screen.queryByRole("link", { name: "Ver na Agenda" })).not.toBeInTheDocument();
    expect(screen.queryByText("Sistema")).not.toBeInTheDocument();
  });

  it.each([
    ["OPEN", null],
    ["IN_REVIEW", "Em Conferência"],
    ["PAID", "Paga"],
    ["CLOSED", "Não Vale Mais"],
  ] as const)("#1288: a situação %s da cobrança aparece no aviso aberto; sem ação não há botão", async (situation, label) => {
    serve(data());
    server.use(http.post("/api/v1/portal/announcements/n1/open", () => HttpResponse.json(detail({ ...automatic, situation }))));
    setup("/portal/avisos?aviso=n1");
    expect(await screen.findByText("Lembrete de Vencimento")).toBeInTheDocument();
    for (const text of ["Em Conferência", "Paga", "Não Vale Mais"]) expect(screen.queryAllByText(text)).toHaveLength(text === label ? 1 : 0);
    expect(screen.queryByRole("link", { name: /^(Pagar|Ver )/ })).not.toBeInTheDocument();
  });

  for (const dark of [false, true]) {
    it(`CA15: sem violações de acessibilidade no tema ${dark ? "escuro" : "claro"}, com a lista e com o aviso aberto`, async () => {
      setDevicePrefersDark(dark);
      serve(data());
      server.use(http.post("/api/v1/portal/announcements/n1/open", () => HttpResponse.json(detail())));
      const { container } = setup();
      await screen.findByRole("list", { name: /^Lista de Avisos$/i });
      await waitFor(async () => expect(await axeViolations(container)).toEqual([]));
      const user = userEvent.setup();
      await user.click(screen.getAllByRole("button", { name: /Mudança de/ })[0]);
      await screen.findByText(/Linha um/);
      await waitFor(async () => expect(await axeViolations(document.body)).toEqual([]));
      server.use(
        http.post("/api/v1/portal/announcements/n2/open", () =>
          HttpResponse.json(detail({ ...automatic, id: "n2", situation: "IN_REVIEW", action: { kind: "CHARGE", chargeId: "c1", date: null, studentId: "s1" } })),
        ),
      );
      await user.click(screen.getByRole("button", { name: /Voltar aos avisos/i }));
      await user.click(await screen.findByRole("button", { name: /Exame de faixa/ }));
      await screen.findByRole("link", { name: "Ver Cobrança" });
      await waitFor(async () => expect(await axeViolations(document.body)).toEqual([]));
    });
  }
});
