import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { App } from "@/App";
import {
  SessionProvider,
  type SessionView,
} from "@/features/auth/SessionProvider";
import {
  choiceRoutes,
  enrollmentOf,
  modalityRow,
} from "@/features/students/enrollmentFixtures";
import { mockPermissions } from "@/mocks/permissions";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDeviceNarrow } from "@/test/device";
import { ThemeProvider } from "@/theme/ThemeProvider";
import type { OverdueCharge } from "./types";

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
const line = (over: Partial<OverdueCharge> = {}): OverdueCharge => ({
  id: "c1",
  student: { id: "s1", name: "Ana Souza", photoUrl: null },
  unit: { id: "u1", name: "Centro" },
  modality: { id: "m1", name: "Muay Thai" },
  type: "MONTHLY",
  referenceMonth: "2026-03-01",
  description: null,
  amountCents: 12000,
  dueOn: "2026-03-05",
  daysLate: 12,
  daysToBlock: 18,
  blocked: false,
  modalityRowId: "r1",
  lastReminder: null,
  payer: { name: "Carla Souza", phone: "21900000011" },
  ...over,
});
const two = [
  line(),
  line({
    id: "c2",
    student: { id: "s2", name: "João Pereira", photoUrl: null },
    type: "ONE_OFF",
    referenceMonth: null,
    description: "Kimono",
    amountCents: 9000,
    daysLate: 5,
    daysToBlock: null,
    modality: null,
    lastReminder: {
      at: "2026-03-10T15:00:00Z",
      channel: "EMAIL",
      status: "SENT",
      reason: null,
    },
    payer: { name: "João Pereira", phone: null },
  }),
];

// 3 atrasadas de um aluno (10 dias, R$ 100,00) e 1 de outro (40 dias, R$ 50,00): CA7.
const TOTALS = {
  count: 4,
  amountCents: 35000,
  students: 2,
  upTo30: { count: 3, amountCents: 30000 },
  over30: { count: 1, amountCents: 5000 },
};

// RN-INA-01 (#1275): os casos daqui são de academia que bloqueia, fora os do bloco "sem bloqueio".
let blockOn = true;
let pauseOn = true;
let calls: URLSearchParams[];
let posts: unknown[];

function setup(
  list?: (p: URLSearchParams) => Response | Promise<Response>,
  path = "/cobrancas/atrasados",
) {
  calls = [];
  posts = [];
  window.history.replaceState(null, "", path);
  server.use(
    http.get("/api/v1/auth/session", () =>
      HttpResponse.json(session("COORDINATOR")),
    ),
    http.get("/api/v1/permissions", () =>
      HttpResponse.json({
        permissions: mockPermissions("COORDINATOR"),
        functions: { "overdue-block": blockOn, pause: pauseOn },
      }),
    ),
    http.get("/api/v1/units/current", () =>
      HttpResponse.json({
        id: "u1",
        name: "Centro",
        coverUrl: null,
        paymentAccount: null,
      }),
    ),
    http.get("/api/v1/age-ranges", () =>
      HttpResponse.json({ canManage: false, items: [] }),
    ),
    http.get("/api/v1/modalities", () => HttpResponse.json([])),
    http.get("/api/v1/classes", () =>
      HttpResponse.json({ items: [], page: 1, size: 100, total: 0 }),
    ),
    http.get("/api/v1/charges/overdue", ({ request }) => {
      const p = new URL(request.url).searchParams;
      calls.push(p);
      return list
        ? list(p)
        : HttpResponse.json({
            items: two,
            page: 1,
            size: 25,
            total: 2,
            totalCents: 21000,
            totals: TOTALS,
          });
    }),
    http.post("/api/v1/charges/reminders", async ({ request }) => {
      const body = (await request.json()) as { chargeIds: string[] };
      posts.push(body);
      const results = [
        "SENT",
        "NO_ADDRESS",
        "EMAIL_PROBLEM",
        "RECENT",
        "NOT_OPEN",
      ];
      return HttpResponse.json({
        results: body.chargeIds.map((chargeId, i) => ({
          chargeId,
          result: results[i],
        })),
      });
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

const ready = () => screen.findByRole("heading", { name: "Atrasos", level: 1 });
const tableRow = (name: string) =>
  screen
    .getAllByText(name)
    .map((e) => e.closest("tr"))
    .find(Boolean)!;

describe("OverduePage (RF-COB-06)", () => {
  it("CA1, CA3: sem subtítulo; cada linha traz aluno, atraso, valor, último lembrete e bloqueio; pede dias de atraso decrescente", async () => {
    setup();
    await ready();
    await screen.findAllByText("Ana Souza");
    expect(screen.queryByText(/2 cobranças · R$/)).toBeNull();
    const a = tableRow("Ana Souza");
    expect(within(a).getByText("Muay Thai")).toBeInTheDocument();
    expect(within(a).getByText(/120,00/)).toBeInTheDocument();
    expect(within(a).getByText("12 dias")).toBeInTheDocument();
    expect(within(a).getByText("—")).toBeInTheDocument();
    expect(within(a).getByText("em 18 dias")).toBeInTheDocument();
    const b = tableRow("João Pereira");
    expect(within(b).getByText("Kimono")).toBeInTheDocument();
    expect(within(b).getByText("10/03 · e-mail")).toBeInTheDocument();
    expect(within(b).getByText("—")).toBeInTheDocument();
    expect(calls.at(-1)!.get("sort")).toBe("daysLate,desc");
  });

  it("CA3: bloqueio em 0 dia, em até 5 dias e depois; último lembrete de hoje e com e-mail com problema", async () => {
    const now = new Date().toISOString();
    setup(() =>
      HttpResponse.json({
        items: [
          line({
            id: "b0",
            student: { id: "x0", name: "Gabriel Rocha", photoUrl: null },
            daysToBlock: 0,
            lastReminder: {
              at: now,
              channel: "EMAIL",
              status: "SENT",
              reason: null,
            },
          }),
          line({
            id: "b2",
            student: { id: "x2", name: "Bruno Carvalho", photoUrl: null },
            daysToBlock: 2,
            lastReminder: {
              at: "2026-09-28T15:00:00Z",
              channel: "EMAIL",
              status: "SKIPPED",
              reason: "EMAIL_PROBLEM",
            },
          }),
        ],
        page: 1,
        size: 25,
        total: 2,
        totalCents: 24000,
        totals: TOTALS,
      }),
    );
    await ready();
    await screen.findAllByText("Gabriel Rocha");
    const g = tableRow("Gabriel Rocha");
    expect(within(g).getByText("Bloqueada")).toBeInTheDocument();
    expect(within(g).getByText("hoje · e-mail")).toBeInTheDocument();
    const c = tableRow("Bruno Carvalho");
    expect(within(c).getByText("Bloqueia em 2 dias")).toBeInTheDocument();
    expect(
      within(c).getByText("28/09 · e-mail com problema"),
    ).toBeInTheDocument();
  });

  it("CA2: o aviso tem o link Configurar e a tela não traz mensagem pronta nem Editar texto", async () => {
    setup();
    await ready();
    await screen.findAllByText("Ana Souza");
    expect(screen.getByRole("link", { name: "Configurar" })).toHaveAttribute(
      "href",
      "/configuracoes/academia?aba=regras",
    );
    expect(
      screen.queryByRole("region", { name: "Mensagem Pronta do Lembrete" }),
    ).toBeNull();
    expect(screen.queryByRole("button", { name: /Editar texto/ })).toBeNull();
  });

  it("#748 CA6: sem unidade ao alcance, Configurar continua levando às Regras da academia", async () => {
    setup();
    server.use(
      http.get(
        "/api/v1/units/current",
        () => new HttpResponse(null, { status: 404 }),
      ),
    );
    await ready();
    await screen.findAllByText("Ana Souza");
    await waitFor(() =>
      expect(screen.getByRole("link", { name: "Configurar" })).toHaveAttribute(
        "href",
        "/configuracoes/academia?aba=regras",
      ),
    );
  });

  it("CA4: Registrar abre o registro de pagamento; na cobrança bloqueada a linha traz Renegociar no lugar", async () => {
    const user = userEvent.setup();
    setup(() =>
      HttpResponse.json({
        items: [
          line(),
          line({
            id: "c3",
            student: { id: "s3", name: "Gabriel Rocha", photoUrl: null },
            daysToBlock: 0,
          }),
        ],
        page: 1,
        size: 25,
        total: 2,
        totalCents: 24000,
        totals: TOTALS,
      }),
    );
    await ready();
    await screen.findAllByText("Ana Souza");
    expect(
      within(tableRow("Gabriel Rocha")).queryByRole("button", {
        name: /^Registrar/,
      }),
    ).toBeNull();
    expect(
      within(tableRow("Ana Souza")).queryByRole("button", {
        name: /^Renegociar/,
      }),
    ).toBeNull();
    await user.click(
      within(tableRow("Ana Souza")).getByRole("button", { name: /^Registrar/ }),
    );
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await user.click(
      within(tableRow("Gabriel Rocha")).getByRole("button", {
        name: /^Renegociar/,
      }),
    );
    expect(
      await screen.findByRole("heading", { name: "Renegociar", level: 1 }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("CA26: sem seleção o botão fica desabilitado; seleciona 2, envia, mostra o resultado de cada uma e recarrega a lista", async () => {
    const user = userEvent.setup();
    setup();
    await ready();
    await screen.findAllByText("Ana Souza");
    expect(
      screen.queryByRole("button", { name: "Enviar Lembrete por E-mail" }),
    ).toBeNull();
    await user.click(within(tableRow("Ana Souza")).getByRole("checkbox"));
    await user.click(within(tableRow("João Pereira")).getByRole("checkbox"));
    expect(screen.getByText("2 selecionadas")).toBeInTheDocument();
    const send = screen.getByRole("button", {
      name: "Enviar Lembrete por E-mail",
    });
    const before = calls.length;
    await user.click(send);
    const dialog = await screen.findByRole("dialog", {
      name: "Enviar Lembrete por E-mail",
    });
    expect(
      within(dialog).getByText(/das 2 cobranças selecionadas/),
    ).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Enviar" }));
    expect(
      await within(dialog).findByText("Ana Souza · Mensalidade · 03/2026"),
    ).toBeInTheDocument();
    expect(within(dialog).getByText("Enviado")).toBeInTheDocument();
    expect(within(dialog).getByText("Sem E-mail")).toBeInTheDocument();
    expect(posts).toEqual([{ chargeIds: ["c1", "c2"] }]);
    await user.click(
      within(dialog).getAllByRole("button", { name: "Fechar" })[0],
    );
    await waitFor(() => expect(calls.length).toBeGreaterThan(before));
    await waitFor(() =>
      expect(screen.queryByText(/selecionadas?$/)).toBeNull(),
    );
  });

  it("CA26: selecionar todas da página marca só as linhas da página e desmarca no segundo clique", async () => {
    const user = userEvent.setup();
    setup((p) =>
      HttpResponse.json({
        items:
          p.get("page") === "2"
            ? [
                line({
                  id: "c9",
                  student: { id: "s9", name: "Zeca Lima", photoUrl: null },
                }),
              ]
            : two,
        page: Number(p.get("page")),
        size: 25,
        total: 30,
        totalCents: 0,
        totals: TOTALS,
      }),
    );
    await ready();
    await screen.findAllByText("Ana Souza");
    await user.click(
      screen.getByRole("checkbox", { name: "Selecionar Todas as Linhas" }),
    );
    expect(screen.getByText("2 selecionadas")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Próxima Página" }));
    await screen.findAllByText("Zeca Lima");
    expect(
      screen.getByRole("checkbox", { name: "Selecionar Todas as Linhas" }),
    ).not.toBeChecked();
    expect(screen.getByText("2 selecionadas")).toBeInTheDocument();
    await user.click(
      screen.getByRole("checkbox", { name: "Selecionar Todas as Linhas" }),
    );
    expect(screen.getByText("3 selecionadas")).toBeInTheDocument();
    await user.click(
      screen.getByRole("checkbox", { name: "Selecionar Todas as Linhas" }),
    );
    expect(screen.getByText("2 selecionadas")).toBeInTheDocument();
  });

  it("CA26: mais de 100 selecionadas desabilita o envio e avisa", async () => {
    const user = userEvent.setup();
    const many = Array.from({ length: 100 }, (_, i) =>
      line({
        id: `m${i}`,
        student: { id: `x${i}`, name: `Aluno ${i}`, photoUrl: null },
      }),
    );
    setup(
      (p) =>
        HttpResponse.json({
          items:
            p.get("page") === "2"
              ? [
                  line({
                    id: "c9",
                    student: { id: "s9", name: "Zeca Lima", photoUrl: null },
                  }),
                ]
              : many,
          page: Number(p.get("page")),
          size: 100,
          total: 101,
          totalCents: 0,
          totals: TOTALS,
        }),
      "/cobrancas/atrasados?tamanho=100",
    );
    await ready();
    await screen.findAllByText("Aluno 0");
    await user.click(
      screen.getByRole("checkbox", { name: "Selecionar Todas as Linhas" }),
    );
    expect(
      screen.getByRole("button", { name: "Enviar Lembrete por E-mail" }),
    ).toBeEnabled();
    await user.click(screen.getByRole("button", { name: "Próxima Página" }));
    await screen.findAllByText("Zeca Lima");
    await user.click(within(tableRow("Zeca Lima")).getByRole("checkbox"));
    expect(screen.getByRole("alert")).toHaveTextContent("no máximo 100");
    expect(
      screen.getByRole("button", { name: "Enviar Lembrete por E-mail" }),
    ).toBeDisabled();
  });

  it("CA27 (#898): a linha não tem lembrete por WhatsApp nem abre wa.me; só Registrar ou Renegociar", async () => {
    setup();
    await ready();
    await screen.findAllByText("Ana Souza");
    const open = vi.spyOn(window, "open").mockImplementation(() => null);
    expect(screen.queryByRole("button", { name: /Lembrete/ })).toBeNull();
    expect(screen.queryByRole("menuitem", { name: /Lembrete/ })).toBeNull();
    expect(
      within(tableRow("Ana Souza")).getByRole("button", { name: /^Registrar/ }),
    ).toBeInTheDocument();
    expect(open).not.toHaveBeenCalled();
    // O invólucro das janelas segura o clique para a linha não reagir a ele.
    const wrapper = tableRow("Ana Souza").querySelector("div[hidden]");
    expect(wrapper).not.toBeNull();
    fireEvent.click(wrapper as Element);
    open.mockRestore();
  });

  it("CA29: erro com tentar de novo e depois lista vazia", async () => {
    const user = userEvent.setup();
    let mode: "error" | "ok" = "error";
    setup(() =>
      mode === "error"
        ? HttpResponse.json(
            { code: "X", message: "m", fields: [], traceId: "t" },
            { status: 500 },
          )
        : HttpResponse.json({
            items: [],
            page: 1,
            size: 25,
            total: 0,
            totalCents: 0,
            totals: TOTALS,
          }),
    );
    expect(screen.getByText("Carregando…")).toBeInTheDocument();
    const retry = await screen.findByRole("button", { name: "Tentar de Novo" });
    mode = "ok";
    await user.click(retry);
    expect(
      await screen.findByText("Nenhuma Cobrança em Atraso"),
    ).toBeInTheDocument();
  });

  it("CA29: 403 do servidor mostra sem permissão", async () => {
    setup(() =>
      HttpResponse.json(
        { code: "FORBIDDEN", message: "m", fields: [], traceId: "t" },
        { status: 403 },
      ),
    );
    expect(await screen.findByText("Você Não Tem Acesso")).toBeInTheDocument();
  });

  it("R9: no cartão do celular a caixa marca e desmarca a linha e a barra acompanha", async () => {
    const user = userEvent.setup();
    setDeviceNarrow(true);
    window.innerWidth = 360;
    setup();
    await ready();
    await screen.findAllByText("Ana Souza");
    await user.click(
      screen.getByRole("checkbox", { name: "Selecionar Ana Souza" }),
    );
    expect(screen.getByText("1 selecionada")).toBeInTheDocument();
    await user.click(
      screen.getByRole("checkbox", { name: "Selecionar Ana Souza" }),
    );
    expect(screen.queryByText(/selecionadas?$/)).toBeNull();
    setDeviceNarrow(false);
  });

  it("CA29: a 360 px as linhas viram cartões e o axe não acusa violação nos dois temas", async () => {
    for (const dark of [false, true]) {
      setDeviceNarrow(true, dark);
      window.innerWidth = 360;
      const { container, unmount } = setup();
      await ready();
      await screen.findAllByText("Ana Souza");
      const cards = screen
        .getAllByRole("listitem")
        .filter((li) => li.className.includes("rounded-md border p-3"));
      expect(cards).toHaveLength(2);
      expect(container.querySelector("table")).toBeNull();
      expect(within(cards[0]).getByText("12 dias")).toBeInTheDocument();
      expect(
        within(cards[0]).getByRole("button", { name: /^Registrar/ }),
      ).toBeInTheDocument();
      expect(await axeViolations(container)).toEqual([]);
      unmount();
    }
  });

  it("#912 CA7: cartões Total em atraso, Alunos, Até 30 dias e Mais de 30 dias; Mais de 30 dias filtra por faixa no endereço e de novo limpa", async () => {
    const user = userEvent.setup();
    setup((p) =>
      HttpResponse.json({
        items: two,
        page: 1,
        size: 25,
        total: 2,
        totalCents: 35000,
        totals:
          p.get("faixa") === "OVER_30"
            ? {
                ...TOTALS,
                count: 1,
                amountCents: 5000,
                students: 1,
                upTo30: { count: 0, amountCents: 0 },
              }
            : TOTALS,
      }),
    );
    await screen.findByRole("heading", { name: "Atrasos", level: 1 });
    const cards = await screen.findByRole("group", { name: "Totais da lista" });
    expect(within(cards).getByText("Total em atraso")).toBeInTheDocument();
    expect(within(cards).getByText(/350,00/)).toBeInTheDocument();
    expect(within(cards).getByText("Alunos").parentElement).toHaveTextContent(
      "2",
    );
    expect(
      within(cards).getByRole("button", { name: /Até 30 dias/ }),
    ).toHaveTextContent("R$ 300,00");
    const over = within(cards).getByRole("button", { name: /Mais de 30 dias/ });
    expect(over).toHaveAttribute("aria-pressed", "false");
    await user.click(over);
    await waitFor(() => expect(calls.at(-1)!.get("faixa")).toBe("OVER_30"));
    expect(
      within(
        await screen.findByRole("group", { name: "Totais da lista" }),
      ).getByRole("button", { name: /Mais de 30 dias/ }),
    ).toHaveAttribute("aria-pressed", "true");
    await user.click(screen.getByRole("button", { name: /Mais de 30 dias/ }));
    await waitFor(() => expect(calls.at(-1)!.has("faixa")).toBe(false));
  });

  it("#912 R6: atalho sem resultado mantém os cartões com o marcado, e clicar de novo tira só a faixa", async () => {
    const user = userEvent.setup();
    const none = { count: 0, amountCents: 0 };
    setup(
      (p) =>
        HttpResponse.json(
          p.has("faixa")
            ? {
                items: [],
                page: 1,
                size: 25,
                total: 0,
                totalCents: 0,
                totals: { ...none, students: 0, upTo30: none, over30: none },
              }
            : {
                items: two,
                page: 1,
                size: 25,
                total: 2,
                totalCents: 21000,
                totals: TOTALS,
              },
        ),
      "/cobrancas/atrasados?faixa=OVER_30",
    );
    await screen.findByText("Limpar Filtros");
    const over = within(
      screen.getByRole("group", { name: "Totais da lista" }),
    ).getByRole("button", { name: /Mais de 30 dias/ });
    expect(over).toHaveAttribute("aria-pressed", "true");
    await user.click(over);
    await waitFor(() => expect(calls.at(-1)!.has("faixa")).toBe(false));
  });

  it("issue 923: faixa=BLOCKING_SOON no endereço mostra a etiqueta, filtra a lista e a etiqueta remove o filtro", async () => {
    const user = userEvent.setup();
    setup(undefined, "/cobrancas/atrasados?faixa=BLOCKING_SOON");
    const chip = await screen.findByRole("button", {
      name: "Remover filtro Bloqueiam nos próximos 5 dias",
    });
    await waitFor(() =>
      expect(calls.at(-1)!.get("faixa")).toBe("BLOCKING_SOON"),
    );
    await user.click(chip);
    await waitFor(() => expect(calls.at(-1)!.has("faixa")).toBe(false));
  });
});

describe("OverduePage sem bloqueio por atraso (RN-INA-12, #1275)", () => {
  beforeEach(() => {
    blockOn = false;
  });
  afterEach(() => {
    blockOn = true;
  });

  it("não há coluna Bloqueio nem data; quem já está bloqueado leva o selo", async () => {
    setup(() =>
      HttpResponse.json({
        items: [line({ daysToBlock: null, blocked: true }), two[1]],
        page: 1,
        size: 25,
        total: 2,
        totalCents: 21000,
        totals: TOTALS,
      }),
    );
    await ready();
    await screen.findAllByText("Ana Souza");
    expect(
      screen.queryByRole("columnheader", { name: "Bloqueio" }),
    ).not.toBeInTheDocument();
    expect(
      within(tableRow("Ana Souza")).getByText("Bloqueada"),
    ).toBeInTheDocument();
    expect(
      within(tableRow("João Pereira")).queryByText("Bloqueada"),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/Bloqueia em/)).not.toBeInTheDocument();
  });

  it("faixa=TWO_UNPAID mostra a etiqueta e a linha oferece lembrete, bloquear e encerrar", async () => {
    const user = userEvent.setup();
    setup(
      () =>
        HttpResponse.json({
          items: [line({ daysToBlock: null })],
          page: 1,
          size: 25,
          total: 1,
          totalCents: 12000,
          totals: TOTALS,
        }),
      "/cobrancas/atrasados?faixa=TWO_UNPAID",
    );
    await screen.findByRole("button", {
      name: "Remover filtro 2 mensalidades sem pagar",
    });
    await waitFor(() => expect(calls.at(-1)!.get("faixa")).toBe("TWO_UNPAID"));
    await screen.findAllByText("Ana Souza");
    await user.click(within(tableRow("Ana Souza")).getByRole("button", { name: "Ações de Ana Souza" }));
    for (const name of ["Registrar", "Enviar Lembrete", "Pausar", "Bloquear", "Encerrar Modalidade"]) expect(screen.getByRole("menuitem", { name })).toBeInTheDocument();
    server.use(http.get("/api/v1/students/s1/enrollment", () => HttpResponse.json(enrollmentOf([modalityRow({ id: "r1" })]))));
    await user.click(screen.getByRole("menuitem", { name: "Pausar" }));
    const dialog = await screen.findByRole("dialog", { name: "Pausar Ana" });
    await user.click(within(dialog).getByRole("button", { name: "Cancelar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("RN-INA-13: com a função Pausa desligada, o alerta não oferece Pausar", async () => {
    const user = userEvent.setup();
    pauseOn = false;
    setup(() => HttpResponse.json({ items: [line({ daysToBlock: null })], page: 1, size: 25, total: 1, totalCents: 12000, totals: TOTALS }), "/cobrancas/atrasados?faixa=TWO_UNPAID");
    await screen.findAllByText("Ana Souza");
    await user.click(within(tableRow("Ana Souza")).getByRole("button", { name: "Ações de Ana Souza" }));
    expect(screen.getByRole("menuitem", { name: "Bloquear" })).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: "Pausar" })).not.toBeInTheDocument();
    pauseOn = true;
  });

  // Abre a ação do menu da linha do alerta, com a matrícula que o servidor devolve agora.
  async function openAction(name: string, enrollment: () => Response) {
    const user = userEvent.setup();
    server.use(
      http.get("/api/v1/students/s1/enrollment", enrollment),
      ...choiceRoutes(),
    );
    setup(
      () =>
        HttpResponse.json({
          items: [line({ daysToBlock: null })],
          page: 1,
          size: 25,
          total: 1,
          totalCents: 12000,
          totals: TOTALS,
        }),
      "/cobrancas/atrasados?faixa=TWO_UNPAID",
    );
    await screen.findAllByText("Ana Souza");
    await user.click(
      within(tableRow("Ana Souza")).getByRole("button", {
        name: "Ações de Ana Souza",
      }),
    );
    await user.click(screen.getByRole("menuitem", { name }));
    return user;
  }
  const closes = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.keyboard("{Escape}");
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
  };
  const current = () =>
    HttpResponse.json(
      enrollmentOf([
        modalityRow({ id: "r1" }),
        modalityRow({ id: "r2", modality: { id: "mod2", name: "Judô" } }),
        modalityRow({ id: "r3", status: "ENDED" }),
      ]),
    );

  it.each([
    ["Bloquear", "Bloquear Ana"],
    ["Encerrar Modalidade", "Encerrar Jiu-Jitsu"],
    ["Enviar Lembrete", "Enviar Lembrete por E-mail"],
  ])(
    "%s abre a janela da própria modalidade e fecha sem mudar nada",
    async (action, title) => {
      const user = await openAction(action, current);
      expect(
        await screen.findByRole("dialog", { name: title }),
      ).toBeInTheDocument();
      await closes(user);
    },
  );

  it("a modalidade que outra pessoa já bloqueou não abre a janela de bloquear", async () => {
    const user = await openAction("Bloquear", () =>
      HttpResponse.json(
        enrollmentOf([modalityRow({ id: "r1", status: "BLOCKED_MANAGEMENT" })]),
      ),
    );
    expect(
      await screen.findByText("Você Não Tem Acesso"),
    ).toBeInTheDocument();
    await closes(user);
  });

  it("sem permissão para ler a matrícula, a janela diz isso", async () => {
    const user = await openAction(
      "Bloquear",
      () => new HttpResponse(null, { status: 403 }),
    );
    expect(
      await screen.findByText("Você Não Tem Acesso"),
    ).toBeInTheDocument();
    await closes(user);
  });

  it("com erro ao ler a matrícula, tentar de novo abre a janela", async () => {
    let fail = true;
    const user = await openAction("Bloquear", () =>
      fail ? new HttpResponse(null, { status: 500 }) : current(),
    );
    const retry = await screen.findByRole("button", { name: /Tentar/ });
    fail = false;
    await user.click(retry);
    expect(
      await screen.findByRole("dialog", { name: "Bloquear Ana" }),
    ).toBeInTheDocument();
  });

  it("a faixa de próximos bloqueios, guardada de quando a academia bloqueava, sai do endereço", async () => {
    setup(
      () =>
        HttpResponse.json({
          items: [line({ daysToBlock: null })],
          page: 1,
          size: 25,
          total: 1,
          totalCents: 12000,
          totals: TOTALS,
        }),
      "/cobrancas/atrasados?faixa=BLOCKING_SOON",
    );
    await ready();
    await waitFor(() => expect(calls.at(-1)!.get("faixa")).toBeNull());
    expect(
      screen.queryByRole("button", { name: /Remover filtro/ }),
    ).not.toBeInTheDocument();
  });
});
