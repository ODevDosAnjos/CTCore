import { pickReason } from "@/test/reason";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { server } from "@/mocks/server";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { SessionProvider } from "@/features/auth/SessionProvider";
import { ToastProvider } from "@/components/ui/toast";
import { ThemeProvider } from "@/theme/ThemeProvider";
import { choiceRoutes, enrollmentOf, modalityRow } from "./enrollmentFixtures";
import { RecordEnrollment } from "./RecordEnrollment";
import type { ChargeRow } from "@/features/charges/types";
import type { Enrollment } from "./types";

type Result = Parameters<typeof RecordEnrollment>[0]["enrollment"];
const reload = vi.fn();
const result = (status: Result["status"], data?: Enrollment): Result => ({ status, data, reload });
const show = (enrollment: Result, canGrant = false, path = "/", overdue: ChargeRow[] = []) =>
  render(
    <ThemeProvider>
      <SessionProvider>
        <MemoryRouter initialEntries={[path]}>
          <ToastProvider><RecordEnrollment studentId="s1" studentName="Aluno Teste" canGrant={canGrant} overdue={overdue} canCancel enrollment={enrollment} onChanged={() => {}} /></ToastProvider>
        </MemoryRouter>
      </SessionProvider>
    </ThemeProvider>,
  );

const menuName = /^Ações de Jiu-Jitsu$/;
const openMenu = (user: ReturnType<typeof userEvent.setup>) => user.click(screen.getByRole("button", { name: menuName }));

describe("aba Matrícula e modalidades (R23, R27, CA33)", () => {
  beforeEach(() => reload.mockClear());

  it("carregando, sem permissão e erro com nova tentativa", async () => {
    const user = userEvent.setup();
    const first = show(result("loading"));
    expect(screen.getByRole("status")).toHaveTextContent("Carregando");
    first.unmount();
    const second = show(result("forbidden"));
    expect(screen.getByText("Você Não Tem Acesso")).toBeInTheDocument();
    second.unmount();
    show(result("error"));
    await user.click(screen.getByRole("button", { name: /^Tentar de Novo$/i }));
    expect(reload).toHaveBeenCalled();
  });

  it("RF-BEN-02: Conceder benefício só aparece com permissão de benefícios e abre a janela da modalidade", async () => {
    const user = userEvent.setup();
    const data = enrollmentOf([modalityRow(), modalityRow({ id: "m2", canEdit: false })]);
    const without = show(result("ready", data));
    await openMenu(user);
    expect(screen.queryByRole("menuitem", { name: /^Conceder Benefício$/i })).toBeNull();
    without.unmount();
    show(result("ready", data), true);
    await openMenu(user);
    await user.click(screen.getByRole("menuitem", { name: /^Conceder Benefício$/i }));
    expect(await screen.findByRole("dialog", { name: /^Conceder benefício em Jiu-Jitsu$/i })).toBeInTheDocument();
  });

  it("RN-INA-04: a modalidade bloqueada mostra Bloqueada, segue em aberto e só oferece Encerrar; a ativa em atraso mostra Bloqueia em", async () => {
    const user = userEvent.setup();
    show(result("ready", enrollmentOf([modalityRow({ status: "BLOCKED_OVERDUE" }), modalityRow({ id: "m2", modality: { id: "mod2", name: "Judô" }, blocksOn: "2027-01-10" })])), true);
    expect(screen.getByText("Bloqueada")).toBeInTheDocument();
    expect(screen.getByText("Ativa")).toBeInTheDocument();
    expect(screen.getByText("Bloqueia em 10/01/2027")).toBeInTheDocument();
    await openMenu(user);
    expect(screen.getAllByRole("menuitem").map((i) => i.textContent)).toEqual(["Encerrar"]);
  });

  it("CA1: encerrar a modalidade mostra o aviso de sucesso", async () => {
    const user = userEvent.setup();
    server.use(
      http.get("/api/v1/students/s1/modalities/m1/end-preview", () => HttpResponse.json({ openCharges: [] })),
      http.post("/api/v1/students/s1/modalities/m1/end", () => HttpResponse.json(enrollmentOf([modalityRow({ status: "ENDED", endedAt: "2026-02-01T12:00:00Z" })]))),
    );
    show(result("ready", enrollmentOf([modalityRow()])));
    await openMenu(user);
    await user.click(screen.getByRole("menuitem", { name: /^Encerrar$/i }));
    await screen.findByRole("dialog", { name: /^Encerrar Jiu-Jitsu$/i });
    await pickReason(user, screen, "FINANCIAL", undefined, /^Motivo$/);
    await user.click(screen.getByRole("button", { name: /^Encerrar Modalidade$/i }));
    expect(await screen.findByText("Modalidade encerrada.")).toBeInTheDocument();
    expect(reload).toHaveBeenCalled();
  });

  it("issue 110 CA8: o cartão Situação do aluno mostra só as ações possíveis", () => {
    const card = () => screen.queryByRole("heading", { name: "Situação do Aluno" });
    const names = () => ["Bloquear", "Reativar", "Cancelar Cobranças Acumuladas"].filter((n) => screen.queryByRole("button", { name: n }));
    const active = show(result("ready", enrollmentOf([modalityRow()])));
    expect(names()).toEqual(["Bloquear"]);
    active.unmount();
    const blocked = show(result("ready", enrollmentOf([modalityRow({ status: "BLOCKED_MANAGEMENT" })])));
    expect(names()).toEqual(["Reativar"]);
    blocked.unmount();
    // R7: com as três, só Reativar fica visível; as destrutivas vão para o "⋯", em vermelho.
    const all = show(result("ready", enrollmentOf([modalityRow(), modalityRow({ id: "m2", status: "BLOCKED_OVERDUE" })])), false, "/", [{ id: "c1", status: "OVERDUE" } as ChargeRow]);
    expect(names()).toEqual(["Reativar"]);
    fireEvent.click(screen.getByRole("button", { name: "Mais ações da situação" }));
    const items = screen.getAllByRole("menuitem");
    expect(items.map((b) => b.textContent)).toEqual(["Pausar", "Bloquear", "Cancelar Cobranças Acumuladas"]);
    for (const item of items) expect(item.className.includes("danger")).toBe(item.textContent !== "Pausar");
    all.unmount();
    show(result("ready", enrollmentOf([modalityRow({ canEdit: false })])));
    expect(card()).toBeNull();
  });

  it("issue 110 CA6, CA8 e 1277: bloquear, reativar na hora e cancelar as acumuladas, com motivo", async () => {
    const user = userEvent.setup();
    const sent: unknown[] = [];
    const done = enrollmentOf([modalityRow()]);
    server.use(
      http.post("/api/v1/students/s1/block", async ({ request }) => (sent.push(await request.json()), HttpResponse.json(done))),
      http.post("/api/v1/students/s1/reactivation", async ({ request }) => (sent.push(await request.json()), HttpResponse.json(done))),
      http.get("/api/v1/students/s1/reactivation", () => {
        const line = { modalityRowId: "m3", studentName: "Aluno Teste", modality: "Jiu-Jitsu", outcome: "CHARGED", fullMonth: false, days: 22, until: "2027-05-12", amountCents: 11733, dueOn: "2027-04-20", nextDueOn: "2027-05-12" };
        return HttpResponse.json({ lines: [line, { ...line, modalityRowId: "m2", modality: "Judô", amountCents: 5000 }], totalCents: 16733 });
      }),
      http.post("/api/v1/charges/cancel", async ({ request }) => (sent.push(await request.json()), HttpResponse.json({ canceled: 1, alreadyCanceled: 0 }))),
    );
    const overdue = [{ id: "c1", amountCents: 15000, status: "OVERDUE" }] as ChargeRow[];
    const byManagement = modalityRow({ id: "m2", modality: { id: "mod2", name: "Judô" }, status: "BLOCKED_MANAGEMENT", blockedAt: new Date().toISOString() });
    const view = render(
      <ThemeProvider>
        <SessionProvider>
          <MemoryRouter>
            <ToastProvider>
              <RecordEnrollment studentId="s1" studentName="Aluno Teste" overdue={overdue} canCancel enrollment={result("ready", enrollmentOf([modalityRow(), modalityRow({ id: "m3", status: "BLOCKED_OVERDUE" }), byManagement]))} onChanged={() => {}} />
            </ToastProvider>
          </MemoryRouter>
        </SessionProvider>
      </ThemeProvider>,
    );

    const pick = async (name: string) => {
      await user.click(screen.getByRole("button", { name: "Mais ações da situação" }));
      await user.click(screen.getByRole("menuitem", { name }));
    };
    await pick("Bloquear");
    let dialog = await screen.findByRole("dialog", { name: "Bloquear Aluno" });
    await pickReason(user, within(dialog), "FINANCIAL", undefined, /^Motivo/);
    expect(within(dialog).getByText("Aluno fica como aluno Inativo.")).toBeInTheDocument();
    expect(await axeViolations(dialog)).toEqual([]);
    await user.click(within(dialog).getByRole("button", { name: "Bloquear" }));
    expect(await screen.findByText("Modalidade bloqueada.")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Reativar" }));
    dialog = await screen.findByRole("dialog", { name: "Reativar Aluno" });
    // #1277: a bloqueada agora há pouco pela gestão já pode voltar.
    await user.click(within(dialog).getByRole("checkbox", { name: "Judô" }));
    await user.click(within(dialog).getByRole("checkbox", { name: "Jiu-Jitsu" }));
    expect(within(dialog).getByText(/Há 1 cobrança vencida/)).toBeInTheDocument();
    await pickReason(user, within(dialog), "AGREEMENT", undefined, /^Motivo/);
    expect(await axeViolations(dialog)).toEqual([]);
    await user.click(within(dialog).getByRole("button", { name: "Reativar" }));
    expect(await screen.findByText("Modalidade reativada.")).toBeInTheDocument();

    await pick("Cancelar Cobranças Acumuladas");
    dialog = await screen.findByRole("dialog");
    await pickReason(user, within(dialog), "AGREEMENT", undefined, /^Motivo/);
    await user.click(within(dialog).getByRole("button", { name: /^Cancelar/ }));
    await vi.waitFor(() => expect(sent).toHaveLength(3));
    expect(sent).toEqual([
      { modalityRowIds: ["m1"], reason: "FINANCIAL" },
      { modalityRowIds: ["m2", "m3"], totalCents: 16733, reason: "AGREEMENT" },
      { chargeIds: ["c1"], reason: "AGREEMENT" },
    ]);
    view.unmount();
  });

  it("sem matrícula mostra o estado vazio explicativo", () => {
    show(result("ready", { id: null, status: "NONE", enrolledAt: null, reopenedAt: null, modalities: [] }));
    expect(screen.getByText("Sem Matrícula")).toBeInTheDocument();
    expect(screen.getByText(/nova matrícula/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^Nova Matrícula$/i })).toHaveAttribute("href", "/alunos/nova-matricula?aluno=s1");
  });

  it("modalidade encerrada aparece sem ações", () => {
    show(result("ready", enrollmentOf([modalityRow({ status: "ENDED", endedAt: "2026-03-01T12:00:00Z" })])));
    expect(screen.getByText("Encerrada")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: menuName })).toBeNull();
    // R11: ex-aluno recomeça pelo assistente, já no aluno
    expect(screen.getByRole("link", { name: /^Adicionar Modalidade$/i })).toHaveAttribute("href", "/alunos/nova-matricula?aluno=s1");
  });

  it("901 CA6: só a modalidade que a pessoa altera tem o ⋯; Encerrar é o último, em vermelho, e abre a janela", async () => {
    const user = userEvent.setup();
    show(result("ready", enrollmentOf([modalityRow(), modalityRow({ id: "m2", canEdit: false })])), true);
    expect(screen.getAllByRole("button", { name: menuName })).toHaveLength(1);
    expect(screen.getByText("Só leitura.")).toBeInTheDocument();
    await openMenu(user);
    const items = screen.getAllByRole("menuitem");
    expect(items.map((b) => b.textContent)).toEqual(["Trocar Turma", "Trocar Plano", "Conceder Benefício", "Encerrar"]);
    expect(items[3].className).toMatch(/danger/);
    await user.click(items[3]);
    expect(await screen.findByRole("dialog", { name: /^Encerrar Jiu-Jitsu$/i })).toBeInTheDocument();
  });

  it("901 CA7: tabela com as colunas, sem texto de limite; no celular vira cartões com o mesmo ⋯", () => {
    const data = enrollmentOf([modalityRow({ nextPlan: { id: "p2", name: "Plano Trimestral" } })]);
    const wide = show(result("ready", data));
    expect(screen.getAllByRole("columnheader").map((c) => c.textContent)).toEqual(["Modalidade", "Turma", "Plano", "Situação", expect.any(String)]);
    expect(screen.queryByText(/até 10 modalidades/)).toBeNull();
    expect(screen.getByRole("link", { name: /^Adicionar Modalidade$/i })).toHaveAttribute("href", "/alunos/nova-matricula?aluno=s1");
    wide.unmount();
    const original = window.matchMedia;
    window.matchMedia = ((q: string) => ({ matches: true, media: q, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
    try {
      show(result("ready", data));
      expect(screen.queryByRole("table")).toBeNull();
      const card = within(screen.getByRole("listitem"));
      expect(card.getByRole("button", { name: menuName })).toBeInTheDocument();
      expect(card.getByText("A partir da próxima cobrança: Plano Trimestral")).toBeInTheDocument();
    } finally {
      window.matchMedia = original;
    }
  });

  it("#1269: o dia de vencimento aparece uma vez, no alto; quem só lê não pode mudar", () => {
    const first = show(result("ready", enrollmentOf([modalityRow(), modalityRow({ id: "m2", modality: { id: "mod2", name: "Judô" } })])));
    expect(screen.getAllByText("Vence todo dia 5")).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Mudar Dia de vencimento" })).toBeInTheDocument();
    first.unmount();
    show(result("ready", enrollmentOf([modalityRow({ canEdit: false })])));
    expect(screen.getByText("Vence todo dia 5")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Mudar Dia de vencimento" })).toBeNull();
  });

  it("#1269: mudar o dia mostra o que muda antes de confirmar e grava o total visto", async () => {
    const user = userEvent.setup();
    const puts: unknown[] = [];
    let conflict = true;
    server.use(
      http.get("/api/v1/students/:id/enrollment/due-day", ({ request }) =>
        HttpResponse.json({
          currentDueDay: 5,
          dueDay: Number(new URL(request.url).searchParams.get("day")),
          lines: [{ modalityRowId: "m1", modality: "Jiu-Jitsu", plan: "Plano Mensal", currentDueOn: "2027-04-05", newDueOn: "2027-04-12", proratedDays: 7, proratedCents: 3733, amountCents: 19733 }],
          totalCents: 19733,
        }),
      ),
      http.put("/api/v1/students/:id/enrollment/due-day", async ({ request }) => {
        puts.push(await request.json());
        if (conflict) return HttpResponse.json({ code: "CONFLICT", message: "x", fields: [] }, { status: 409 });
        return HttpResponse.json(enrollmentOf([modalityRow({ dueDay: 12 })]));
      }),
    );
    show(result("ready", enrollmentOf([modalityRow()])));
    await user.click(screen.getByRole("button", { name: "Mudar Dia de vencimento" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Mudar Dia de Vencimento" }));
    const confirm = () => dialog.getByRole("button", { name: "Confirmar" });
    expect(confirm()).toBeDisabled();
    const day = dialog.getByLabelText(/Novo Dia/);
    await user.type(day, "5");
    expect(dialog.getByText("O aluno já vence neste dia.")).toBeInTheDocument();
    await user.clear(day);
    await user.type(day, "31");
    expect(dialog.getByText("Use um dia de 1 a 28.")).toBeInTheDocument();
    expect(confirm()).toBeDisabled();
    await user.clear(day);
    await user.type(day, "12");
    expect(await dialog.findByText("Próximo vencimento: de 05/04 para 12/04")).toBeInTheDocument();
    expect(dialog.getByText(/^7 dias a mais/)).toBeInTheDocument();
    await user.click(confirm());
    expect(await dialog.findByText("O valor mudou enquanto a janela estava aberta. Confira de novo antes de confirmar.")).toBeInTheDocument();
    conflict = false;
    await user.click(confirm());
    await vi.waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(puts).toEqual([{ dueDay: 12, totalCents: 19733 }, { dueDay: 12, totalCents: 19733 }]);
    expect(reload).toHaveBeenCalled();
  });

  it("CA1: com 10 modalidades ativas o botão fica desabilitado", () => {
    show(result("ready", enrollmentOf(Array.from({ length: 10 }, (_, i) => modalityRow({ id: "m" + i })))));
    expect(screen.queryByRole("link", { name: /^Adicionar Modalidade$/i })).toBeNull();
    expect(screen.getByRole("button", { name: /^Adicionar Modalidade$/i })).toBeDisabled();
  });

  it("CA2: quem só lê não vê Adicionar modalidade nem botões de troca", () => {
    show(result("ready", enrollmentOf([modalityRow({ canEdit: false })])));
    expect(screen.queryByText("Adicionar Modalidade")).toBeNull();
    expect(screen.queryByRole("button", { name: menuName })).toBeNull();
  });

  it("RN-MAT-18: a modalidade com pedido de encerramento aberto traz o selo Encerramento solicitado e segue ativa", () => {
    show(result("ready", enrollmentOf([modalityRow({ closureRequestedAt: "2026-10-20T15:00:00Z" }), modalityRow({ id: "m2" })])));
    expect(screen.getAllByText("Encerramento Solicitado")).toHaveLength(1);
    expect(screen.getAllByText("Ativa")).toHaveLength(2);
  });

  it("CA10 (#661): a ficha com ?pedido= abre normal, sem janela de troca nem chamada ao pedido", async () => {
    let asked = false;
    server.use(...choiceRoutes(), http.get("/api/v1/portal-requests/r1", () => ((asked = true), HttpResponse.json({}))));
    show(result("ready", enrollmentOf([modalityRow()])), false, "/alunos/s1?pedido=r1");
    await screen.findByText("Jiu-Jitsu");
    await Promise.resolve();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(asked).toBe(false);
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("a 360 px não tem violações no axe no tema %s", async (_n, dark) => {
    setDevicePrefersDark(dark);
    window.innerWidth = 360;
    const { container } = show(result("ready", enrollmentOf([modalityRow({ nextPlan: { id: "p2", name: "Plano Trimestral" } }), modalityRow({ id: "m2", canEdit: false })])));
    expect(await axeViolations(container)).toEqual([]);
  });
});
