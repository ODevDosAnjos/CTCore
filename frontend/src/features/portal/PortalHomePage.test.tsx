import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter, useLocation } from "react-router";
import { SessionProvider } from "@/features/auth/SessionProvider";
import { queryClient } from "@/lib/queryClient";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { ToastProvider } from "@/components/ui/toast";
import { ThemeProvider } from "@/theme/ThemeProvider";
import { PortalHomePage } from "./PortalHomePage";
import type { HomeBelt, HomeCharge, HomeLesson, PortalHomeData } from "./usePortalHome";

const jiu = { id: "m1", name: "Jiu-Jitsu" };
const judo = { id: "m2", name: "Judô" };
const centro = { id: "u1", name: "Centro" };
const norte = { id: "u2", name: "Norte" };
const charge = (over: Partial<HomeCharge> = {}): HomeCharge => ({
  id: "c1", studentId: "s1", description: "Kimono", referenceMonth: null, dueOn: "2026-10-20", amountCents: 15000, situation: "OVERDUE", canPay: true, modality: jiu, unit: centro, ...over,
});
const lesson = (over: Partial<HomeLesson> = {}): HomeLesson => ({
  id: "l1", date: "2026-10-28", startsAt: "19:00", endsAt: "20:00", title: "Jiu-Jitsu Adulto", status: "SCHEDULED", cancelReason: null, changed: false, adhoc: false, modality: jiu, unit: centro, teacherName: "Professora Lia", ...over,
});
const belt = (over: Partial<HomeBelt> = {}): HomeBelt => ({ modality: jiu, levelName: "Azul", color: "#1E40AF", secondaryColor: null, degree: 2, achievedOn: "2026-10-01", isNew: false, ...over });
const home = (over: Partial<PortalHomeData> = {}): PortalHomeData => ({
  reduced: false,
  students: [{ id: "s1", name: "Ana Silva", photoUrl: null, self: true, openCents: 15000 }],
  familyOpenCents: 15000,
  selectedStudentId: "s1",
  charges: { items: [charge()], nextDueOn: null, payer: true },
  lessons: [lesson()],
  announcements: { unreadCount: 1, items: [{ id: "a1", title: "Aula de sábado", sentAt: "2026-10-25T12:00:00Z", pinned: true, unread: true, authorName: null }] },
  belts: [belt({ isNew: true })],
  ...over,
});
const serve = (data: PortalHomeData | (() => Response)) => server.use(http.get("/api/v1/portal/home", typeof data === "function" ? data : () => HttpResponse.json(data)));
const session = { account: { id: "a1", email: "bruno@alfa.test", name: "Bruno Lima" }, links: [], activeLinkId: null, twoFactor: { enabled: false, required: false } };
function Where() {
  return <span data-testid="where">{useLocation().pathname}</span>;
}
const view = () => {
  queryClient.clear(); // cada abertura nova começa sem dado guardado
  server.use(http.get("/api/v1/auth/session", () => HttpResponse.json(session)));
  return render(
    <ThemeProvider>
      <MemoryRouter>
        <SessionProvider>
          <ToastProvider>
            <PortalHomePage />
          </ToastProvider>
          <Where />
        </SessionProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
};

const h2 = () => screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
const next = () => screen.getByRole("region", { name: "Sua Próxima Aula" });
const two = {
  students: [
    { id: "s1", name: "Ana Silva", photoUrl: null, self: false, openCents: 10000 },
    { id: "s2", name: "Bia Silva", photoUrl: null, self: false, openCents: 5000 },
  ],
  familyOpenCents: 15000,
};

describe("PortalHomePage (RF-POR-02)", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-10-28T15:00:00Z"));
  });
  afterEach(() => vi.useRealTimers());

  it("CA17 (#1182): próxima aula sem professor mostra Professor a Definir", async () => {
    serve(home({ lessons: [lesson({ teacherName: null })] }));
    view();
    await screen.findByRole("region", { name: "Sua Próxima Aula" });
    expect(within(next()).getByText(/^Professor a Definir · /)).toBeInTheDocument();
  });

  it("CA1: cabeçalho com o nome e a data; primeiro o que pede ação", async () => {
    serve(home({ lessons: [lesson(), lesson({ id: "l2", title: "Jiu-Jitsu Livre", date: "2026-10-30" })] }));
    view();
    expect(await screen.findByRole("heading", { name: "Olá, Bruno", level: 1 })).toBeInTheDocument();
    expect(screen.getByText("quarta-feira, 28 de outubro")).toBeInTheDocument();
    await screen.findByText("Vencida");
    expect(h2()).toEqual(["Sua Próxima Aula", "Jiu-Jitsu", "Próximas Aulas", "Avisos", "Graduação"]);
    expect(screen.getByText("Fixado")).toBeInTheDocument();
    expect(screen.getByText("Não Lido")).toBeInTheDocument();
    expect(screen.getByText("25/10")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Ver todos/i })).toHaveAttribute("href", "/portal/avisos");
    expect(screen.getByRole("link", { name: /Ver agenda/i })).toHaveAttribute("href", "/portal/agenda");
    expect(screen.getByRole("link", { name: "Ver Carteirinha" })).toHaveAttribute("href", "/portal/carteirinha?aluno=s1");
  });

  for (const [date, when] of [["2026-10-28", "Hoje 19h"], ["2026-10-29", "Amanhã 19h"], ["2026-11-07", "Sáb 07/11 19h"]]) {
    it(`CA2: destaque em ${date} mostra ${when}, turma, professor e unidade`, async () => {
      serve(home({ lessons: [lesson({ date })] }));
      view();
      await screen.findByText("Vencida");
      const card = within(next());
      expect(card.getByText(when)).toBeInTheDocument();
      expect(card.getByText("Jiu-Jitsu Adulto")).toBeInTheDocument();
      expect(card.getByText("Professora Lia · Centro")).toBeInTheDocument();
      expect(screen.queryByRole("region", { name: "Próximas Aulas" })).not.toBeInTheDocument();
      expect(card.getByRole("link", { name: /Ver agenda/i })).toBeInTheDocument();
    });
  }

  it("CA3, CA6: cancelada não é destaque e fica na lista com o motivo; o destaque não se repete; modalidade uma vez só", async () => {
    serve(
      home({
        lessons: [
          lesson({ id: "l1", status: "CANCELLED", cancelReason: "Feriado", date: "2026-10-28" }),
          lesson({ id: "l2", title: "Jiu-Jitsu Livre", date: "2026-10-29", changed: true }),
          lesson({ id: "l3", title: "Seminário", date: "2026-10-30", startsAt: "07:30", adhoc: true }),
        ],
      }),
    );
    view();
    await screen.findByText("Vencida");
    expect(within(next()).getByText("Jiu-Jitsu Livre")).toBeInTheDocument();
    expect(within(next()).getByText("Alterada")).toBeInTheDocument();
    const list = within(screen.getByRole("region", { name: "Próximas Aulas" }));
    expect(list.queryByText("Jiu-Jitsu Livre")).not.toBeInTheDocument();
    expect(list.getByText("Sem Aula")).toBeInTheDocument();
    expect(list.getByText("Motivo: Feriado")).toBeInTheDocument();
    expect(list.getByText("Sex 7h30")).toBeInTheDocument();
    expect(list.getByText("Avulsa")).toBeInTheDocument();
    expect(list.getByText("Centro")).toBeInTheDocument();
    expect(list.getByText("Centro · Jiu-Jitsu")).toBeInTheDocument();
  });

  it("CA3: só canceladas não há destaque; sem aula nenhuma há só a linha", async () => {
    serve(home({ lessons: [lesson({ status: "CANCELLED", cancelReason: "Feriado" })] }));
    const { unmount } = view();
    await screen.findByText("Vencida");
    expect(screen.queryByRole("region", { name: "Sua Próxima Aula" })).not.toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Próximas Aulas" })).toBeInTheDocument();
    unmount();

    serve(home({ lessons: [] }));
    view();
    expect(await screen.findByText("Nenhuma aula por enquanto")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: /Aula/ })).not.toBeInTheDocument();
  });

  it("CA4: sem cobrança pendente há só a linha Mensalidade em dia; com vencida, valor, vencimento e Pagar", async () => {
    serve(home({ charges: { items: [], nextDueOn: "2026-11-10", payer: true } }));
    const { unmount } = view();
    expect(await screen.findByRole("link", { name: "Mensalidade em dia" })).toHaveAttribute("href", "/portal/financeiro");
    expect(screen.queryByRole("button", { name: /Pagar/ })).not.toBeInTheDocument();
    unmount();

    serve(home());
    view();
    expect(await screen.findByText("Venceu em 20/10/2026")).toBeInTheDocument();
    expect(screen.getByText("R$ 150,00")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Pagar Kimono" })).toBeInTheDocument();
    expect(screen.queryByText("Mensalidade em dia")).not.toBeInTheDocument();
  });

  it("CA5: quem não paga as cobranças do aluno não vê pagamento nem em dia", async () => {
    serve(home({ charges: { items: [], nextDueOn: null, payer: false } }));
    view();
    await screen.findByRole("region", { name: "Sua Próxima Aula" });
    expect(screen.queryByText("Mensalidade em dia")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Pagar/ })).not.toBeInTheDocument();
  });

  it("CA7: cartão vazio não aparece, a carteirinha continua e Nova é um Badge", async () => {
    serve(home());
    const { unmount } = view();
    expect(await screen.findByText("Nova")).toHaveAttribute("data-tone", "info");
    unmount();

    serve(home({ announcements: { unreadCount: 0, items: [] }, belts: [] }));
    view();
    await screen.findByText("Vencida");
    expect(screen.queryByRole("region", { name: "Avisos" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Graduação" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ver Carteirinha" })).toBeInTheDocument();
  });

  it("CA3: em conferência não tem Pagar; Pagar numa aberta com o online fora abre o diálogo do Pix (issue 98, CA12)", async () => {
    serve(home({ charges: { items: [charge({ id: "c1" }), charge({ id: "c2", description: "Mensalidade", situation: "IN_REVIEW", canPay: false })], nextDueOn: null, payer: true } }));
    server.use(http.get("/api/v1/portal/payments/options", () => HttpResponse.json({ online: false, unit: { id: "u1", name: "Centro" }, totalCents: 15000, methods: [], charges: [] })));
    server.use(http.get("/api/v1/portal/charges/c1/pix-instructions", () => HttpResponse.json({ chargeId: "c1", pixKey: "pix@alfa.test", amountCents: 15000, dueOn: "2026-10-20", unit: "Centro" })));
    const user = userEvent.setup();
    view();
    expect(await screen.findByText("Também em aberto: R$ 150,00")).toBeInTheDocument();
    expect(screen.getByText("Venceu em 20/10/2026")).toBeInTheDocument();
    expect(screen.queryByText("Pix · Cartão · Boleto")).not.toBeInTheDocument(); // RNF-57
    expect(screen.getAllByRole("button", { name: /^Pagar/ })).toHaveLength(1);
    await user.click(screen.getByRole("button", { name: "Pagar Kimono" }));
    expect(await screen.findByText("pix@alfa.test")).toBeInTheDocument();
  });

  it("RN-POR-04: com duas combinações de modalidade e unidade há filtro; com uma só, não", async () => {
    serve(
      home({
        charges: { items: [charge(), charge({ id: "c2", description: "Faixa nova", modality: judo, unit: norte })], nextDueOn: null, payer: true },
        lessons: [lesson(), lesson({ id: "l2", title: "Judô Adulto", modality: judo, unit: norte })],
        belts: [belt(), belt({ modality: judo, levelName: "Amarela", degree: 0 })],
      }),
    );
    const user = userEvent.setup();
    const { unmount } = view();
    await user.click(await screen.findByRole("button", { name: /Modalidade e unidade/i }));
    expect(screen.getByText("Também em aberto: R$ 150,00")).toBeInTheDocument();
    await user.click(screen.getByRole("option", { name: "Jiu-Jitsu · Centro" }));
    expect(screen.queryByText(/Também em aberto/)).not.toBeInTheDocument();
    expect(screen.queryByText("Judô Adulto")).not.toBeInTheDocument();
    expect(screen.queryByText("Faixa amarela · 0 grau")).not.toBeInTheDocument();
    expect(screen.getByText("Faixa azul · 2 graus")).toBeInTheDocument();
    unmount();

    serve(home());
    view();
    await screen.findByText("Vencida");
    expect(screen.queryByRole("button", { name: /Modalidade e unidade/i })).not.toBeInTheDocument();
  });

  it("RN-POR-09: nada de presença, frequência nem progresso na tela", async () => {
    serve(home());
    const { container } = view();
    await screen.findByText("Vencida");
    expect(container.textContent).not.toMatch(/presen|frequ|progress/i);
  });

  it("CA8, CA9: um bloco por filho, com a sua aula, pagamento e carteirinha, e o total da família", async () => {
    const seen: (string | null)[] = [];
    server.use(
      http.get("/api/v1/portal/home", ({ request }) => {
        const id = new URL(request.url).searchParams.get("studentId");
        seen.push(id);
        return HttpResponse.json(
          id === "s2"
            ? home({ ...two, selectedStudentId: "s2", lessons: [lesson({ title: "Judô Infantil", modality: judo })], charges: { items: [charge({ id: "c9", description: "Mensalidade da Bia", modality: null, amountCents: 5000 })], nextDueOn: null, payer: true } })
            : home(two),
        );
      }),
    );
    const { container } = view();
    const ana = within(await screen.findByRole("region", { name: "Ana Silva" }));
    const bia = within(screen.getByRole("region", { name: "Bia Silva" }));
    expect(await bia.findByText("Judô Infantil")).toBeInTheDocument();
    expect(bia.getByText("Mensalidade da Bia")).toBeInTheDocument();
    expect(ana.getByText("Jiu-Jitsu Adulto")).toBeInTheDocument();
    expect(ana.getByRole("button", { name: "Pagar Kimono" })).toBeInTheDocument();
    expect(ana.getByRole("link", { name: "Ver Carteirinha" })).toHaveAttribute("href", "/portal/carteirinha?aluno=s1");
    expect(bia.getByRole("link", { name: "Ver Carteirinha" })).toHaveAttribute("href", "/portal/carteirinha?aluno=s2");
    expect(screen.queryByRole("button", { name: /Bia Silva/ })).not.toBeInTheDocument();
    expect(seen).toEqual([null, "s2"]);
    const total = within(screen.getByRole("region", { name: "Em Aberto na Família" }));
    expect(total.getByText("R$ 150,00")).toBeInTheDocument();
    expect(total.getByRole("link", { name: "Ver Financeiro da Família" })).toHaveAttribute("href", "/portal/financeiro?visao=familia");
    await waitFor(async () => expect(await axeViolations(container)).toEqual([]));
  });

  it("CA9, CA10: com um só devendo não há total; o erro de um bloco não derruba o outro", async () => {
    server.use(
      http.get("/api/v1/portal/home", ({ request }) =>
        new URL(request.url).searchParams.get("studentId") === "s2"
          ? new HttpResponse(null, { status: 500 })
          : HttpResponse.json(home({ students: [two.students[0], { ...two.students[1], openCents: 0 }], familyOpenCents: 10000 })),
      ),
    );
    view();
    const bia = within(await screen.findByRole("region", { name: "Bia Silva" }));
    expect(await bia.findByRole("button", { name: "Tentar de Novo" })).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Ana Silva" })).getByRole("button", { name: "Pagar Kimono" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Em Aberto na Família" })).not.toBeInTheDocument();
  });

  it("CA12: portal reduzido não tem Início e vai ao Financeiro", async () => {
    serve(home({ reduced: true, lessons: [], belts: [], announcements: { unreadCount: 0, items: [] } }));
    view();
    await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent("/portal/financeiro"));
    expect(screen.queryByText("Vencida")).not.toBeInTheDocument();
  });

  it("CA10: carregando, erro com Tentar de novo e sem permissão", async () => {
    let calls = 0;
    serve(() => (++calls === 1 ? new HttpResponse(null, { status: 500 }) : HttpResponse.json(home())));
    const user = userEvent.setup();
    const { unmount } = view();
    expect(screen.getByRole("status")).toHaveTextContent("Carregando");
    await user.click(await screen.findByRole("button", { name: "Tentar de Novo" }));
    expect(await screen.findByText("Vencida")).toBeInTheDocument();
    expect(calls).toBe(2);
    unmount();

    serve(() => new HttpResponse(null, { status: 403 }));
    view();
    expect(await screen.findByText("Você Não Tem Acesso")).toBeInTheDocument();
  });

  for (const dark of [false, true]) {
    it(`CA15: sem violações de acessibilidade no tema ${dark ? "escuro" : "claro"}`, async () => {
      setDevicePrefersDark(dark);
      serve(home({ charges: { items: [charge(), charge({ id: "c2", situation: "IN_REVIEW", canPay: false, modality: judo, unit: norte })], nextDueOn: null, payer: true }, lessons: [lesson({ status: "CANCELLED", cancelReason: "Feriado" }), lesson({ id: "l2", changed: true, modality: judo, unit: norte })] }));
      const { container } = view();
      await screen.findByText("Vencida");
      await waitFor(async () => expect(await axeViolations(container)).toEqual([]));
    });
  }
});
