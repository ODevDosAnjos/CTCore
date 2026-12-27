import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { ToastProvider } from "@/components/ui/toast";
import { server } from "@/mocks/server";
import type { ChargeList } from "@/features/charges/types";
import { modalityRow } from "./enrollmentFixtures";
import { overdueSince, RecordSummary } from "./RecordSummary";
import type { StudentRecord } from "./types";

const charge = (id: string, dueOn: string, amountCents: number, status: string) => ({ id, dueOn, amountCents, status });
const list = (...items: ReturnType<typeof charge>[]) => ({ items }) as unknown as ChargeList;
const record = { name: "Ana", registeredUnit: { id: "u1", name: "Centro" }, ageRange: { id: "a", name: "Adulto" }, guardians: [], minor: false } as unknown as StudentRecord;

it("issue 954 CA6: atraso vira 'Em atraso desde <data mais antiga> · <soma>'; sem atraso vale o próximo vencimento", () => {
  const late = list(charge("1", "2026-11-05", 15000, "OVERDUE"), charge("2", "2026-12-05", 5000, "OVERDUE"), charge("3", "2026-12-20", 9000, "PENDING"));
  expect(overdueSince(late)).toEqual({ dueOn: "2026-11-05", cents: 20000 });
  expect(overdueSince(list(charge("3", "2026-12-20", 9000, "PENDING")))).toBeNull();
  const { unmount } = render(<RecordSummary record={record} charges={late} canCollect />);
  expect(screen.getByText(/Em atraso desde 05\/11\/2026 · R\$\s?200,00/)).toBeInTheDocument();
  expect(screen.queryByText("Próximo Vencimento")).toBeNull();
  expect(screen.queryByText("Unidade de Cadastro")).toBeNull();
  expect(screen.queryByText("Faixa Etária")).toBeNull();
  unmount();
  render(<RecordSummary record={record} charges={list(charge("3", "2026-12-20", 9000, "PENDING"))} canCollect />);
  expect(screen.getByText("Próximo Vencimento")).toBeInTheDocument();
  expect(screen.queryByText(/Em atraso desde/)).toBeNull();
});

it("RF-INA-01: o cartão Modalidades lista as não encerradas, com a situação e o Bloqueia em", () => {
  const rows = [
    modalityRow({ status: "BLOCKED_MANAGEMENT" }),
    modalityRow({ id: "m2", modality: { id: "mod2", name: "Judô" }, blocksOn: "2027-01-10" }),
    modalityRow({ id: "m3", modality: { id: "mod3", name: "Boxe" }, status: "ENDED" }),
  ];
  render(<RecordSummary record={record} modalities={rows} />);
  expect(screen.getByText("Bloqueada")).toBeInTheDocument();
  expect(screen.getByText("Ativa")).toBeInTheDocument();
  expect(screen.getByText("Bloqueia em 10/01/2027")).toBeInTheDocument();
  expect(screen.queryByText("Boxe")).toBeNull();
});

it("issue 796: aluno sem endereço (cadastro rápido) mostra travessão, nunca \"null\"", () => {
  const address = { postalCode: null, street: null, number: null, complement: null, district: null, city: null, state: null };
  const { container } = render(<RecordSummary record={{ ...record, address }} />);
  expect(screen.getByText("Endereço")).toBeInTheDocument();
  expect(container.textContent).not.toContain("null");
});

it("901 CA1, CA2, CA3: o cartão Financeiro mostra os benefícios ativos, o vazio, o carregando e o erro", async () => {
  const items = [
    { id: "b1", type: "PERCENT", value: 30, modality: { id: "m1", name: "Jiu-Jitsu" }, reason: null, reasonText: "Atleta", validUntil: null, grantedBy: "Gestora" },
    { id: "b2", type: "AMOUNT", value: 3000, modality: { id: "m2", name: "Judô" }, reason: null, reasonText: "Irmãos", validUntil: "2026-12-31", grantedBy: "" },
  ];
  let retried = 0;
  const show = (status: string, rows = items) =>
    render(<RecordSummary record={record} canCollect benefits={{ status, data: status === "ready" ? { items: rows } : undefined, reload: () => retried++ } as never} />);
  let view = show("ready");
  expect(screen.getByRole("heading", { name: "Benefícios Ativos", level: 3 })).toBeInTheDocument();
  expect(screen.getByText("Bolsa 30%")).toBeInTheDocument();
  expect(screen.getByText("Atleta · sem validade · concedido por Gestora")).toBeInTheDocument();
  expect(screen.getByText(/^Desconto R\$\s?30,00$/)).toBeInTheDocument();
  expect(screen.getByText("Irmãos · até 12/2026")).toBeInTheDocument();
  view.unmount();
  view = show("ready", []);
  expect(screen.getByText("Nenhum benefício ativo")).toBeInTheDocument();
  view.unmount();
  view = show("loading");
  expect(screen.getByRole("status")).toBeInTheDocument();
  view.unmount();
  show("error");
  await userEvent.click(screen.getByRole("button", { name: "Tentar de Novo" }));
  expect(retried).toBe(1);
  expect(screen.getByText("Situação")).toBeInTheDocument();
});

describe("issue 730: Copiar link do convite no cartão Contato", () => {
  const adult = (portalAccess?: "PENDING" | "ACTIVE") =>
    ({ ...record, id: "s9", contact: { phone: null, email: "ana@alfa.test", emailProblem: false }, portalAccess }) as unknown as StudentRecord;
  const show = (r: StudentRecord, canManage: boolean) =>
    render(
      <ToastProvider>
        <RecordSummary record={r} canManage={canManage} onChanged={() => {}} />
      </ToastProvider>,
    );

  it("só aparece com acesso pendente e permissão de gerir", () => {
    for (const [r, can] of [[adult("ACTIVE"), true], [adult(), true], [adult("PENDING"), false]] as const) {
      const { unmount } = show(r, can);
      expect(screen.queryByRole("button", { name: "Copiar link do convite" })).toBeNull();
      unmount();
    }
    show(adult("PENDING"), true);
    expect(screen.getByRole("button", { name: "Copiar link do convite" })).toBeInTheDocument();
  });

  it("copia pela rota do aluno e avisa", async () => {
    let path = "";
    server.use(
      http.post("/api/v1/students/:id/portal-invite/link", ({ request }) => {
        path = new URL(request.url).pathname;
        return HttpResponse.json({ link: "https://app.exemplo.test/convite/q", expiresAt: "2026-12-24T12:00:00Z" });
      }),
    );
    const user = userEvent.setup();
    show(adult("PENDING"), true);
    await user.click(screen.getByRole("button", { name: "Copiar link do convite" }));
    expect(await screen.findByText("Link copiado. Ele vale 7 dias.")).toBeInTheDocument();
    expect(path).toBe("/api/v1/students/s9/portal-invite/link");
  });
});

describe("issue 1178: Acesso ao Portal no cartão Contato (RN-ACE-29)", () => {
  const INVITE = "/api/v1/students/:id/portal-invite", REMOVE = "/api/v1/students/:id/portal-access/remove";
  const adult = (over: Partial<StudentRecord> = {}) =>
    ({ ...record, id: "s9", name: "Ana Souza", contact: { phone: null, email: "ana@alfa.test", emailProblem: false }, ...over }) as unknown as StudentRecord;
  let reloads = 0;
  const show = (r: StudentRecord, canManage = true) => {
    reloads = 0;
    return render(
      <ToastProvider>
        <RecordSummary record={r} canManage={canManage} onChanged={() => reloads++} />
      </ToastProvider>,
    );
  };
  const buttons = () => screen.queryAllByRole("button").map((b) => b.textContent);

  it("CA18: cada situação tem o seu texto e as suas ações", () => {
    const noEmail = { phone: null, email: null, emailProblem: false };
    for (const [over, text, actions] of [
      [{}, "Sem Acesso", ["Enviar Convite"]],
      [{ contact: noEmail }, "Preencha o e-mail do aluno para convidar.", []],
      [{ portalAccess: "PENDING" }, "Acesso Pendente", ["Copiar link do convite", "Cancelar Convite"]],
      [{ portalAccess: "ACTIVE" }, "Com Acesso", ["Tirar Acesso"]],
      [{ portalAccess: "EXPIRED" }, "Encerrado pelo prazo de ex-aluno. Uma nova matrícula devolve o acesso.", []],
    ] as [Partial<StudentRecord>, string, string[]][]) {
      const { unmount } = show(adult(over));
      expect(screen.getByText("Acesso ao Portal")).toBeInTheDocument();
      expect(screen.getByText(text)).toBeInTheDocument();
      expect(buttons()).toEqual(actions);
      unmount();
    }
  });

  it("CA18: menor, anonimizado e quem não é da gestão não veem o acesso", () => {
    for (const [r, can] of [[adult({ minor: true }), true], [adult({ anonymizedAt: "2026-12-16T12:00:00Z" }), true], [adult({ portalAccess: "ACTIVE" }), false]] as const) {
      const { unmount } = show(r, can);
      expect(screen.queryByText("Acesso ao Portal")).toBeNull();
      expect(buttons()).toEqual([]);
      unmount();
    }
  });

  it("CA1, CA6: Enviar Convite diz o resultado e recarrega a ficha; a recusa do limite aparece", async () => {
    const user = userEvent.setup();
    for (const [inviteStatus, text] of [
      ["SENT", "Convite do portal enviado ao aluno (vale 7 dias)."],
      ["FAILED", "O convite foi criado, mas o e-mail não saiu. Copie o link do convite."],
      ["EMAIL_IN_USE", "Sem convite: este e-mail já é de outra pessoa da academia no portal. Troque o e-mail na ficha do aluno."],
    ]) {
      let path = "";
      server.use(http.post(INVITE, ({ request }) => ((path = new URL(request.url).pathname), HttpResponse.json({ inviteStatus }))));
      const { unmount } = show(adult());
      await user.click(screen.getByRole("button", { name: "Enviar Convite" }));
      expect(await screen.findByText(text)).toBeInTheDocument();
      expect(path).toBe("/api/v1/students/s9/portal-invite");
      expect(reloads).toBe(1);
      unmount();
    }
    server.use(http.post(INVITE, () => HttpResponse.json({ code: "TOO_MANY_REQUESTS" }, { status: 429 })));
    show(adult());
    await user.click(screen.getByRole("button", { name: "Enviar Convite" }));
    expect(await screen.findByText("Muitos convites hoje. Tente de novo amanhã.")).toBeInTheDocument();
  });

  it("CA4: Tirar Acesso e Cancelar Convite pedem confirmação, dizem o que continua e recarregam; o conflito também recarrega", async () => {
    const user = userEvent.setup();
    let calls = 0, status = 200;
    server.use(http.post(REMOVE, () => (calls++, HttpResponse.json(status === 200 ? {} : { code: "CONFLICT" }, { status }))));
    const { unmount } = show(adult({ portalAccess: "ACTIVE" }));
    await user.click(screen.getByRole("button", { name: "Tirar Acesso" }));
    let dialog = await screen.findByRole("dialog", { name: "Tirar Acesso ao Portal" });
    expect(within(dialog).getByText("Ana Souza deixa de ver os dados no portal agora. O cadastro, as cobranças e o login da pessoa continuam.")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Não" }));
    expect(calls).toBe(0);
    await user.click(screen.getByRole("button", { name: "Tirar Acesso" }));
    await user.click(await screen.findByRole("button", { name: "Sim, tirar" }));
    expect(await screen.findByText("Ana Souza não tem mais acesso ao portal.")).toBeInTheDocument();
    expect([calls, reloads]).toEqual([1, 1]);
    unmount();

    show(adult({ portalAccess: "PENDING" }));
    status = 409;
    await user.click(screen.getByRole("button", { name: "Cancelar Convite" }));
    dialog = await screen.findByRole("dialog", { name: "Cancelar Convite" });
    expect(within(dialog).getByText("O link enviado a Ana Souza deixa de valer agora. O cadastro e as cobranças continuam.")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Sim, cancelar" }));
    expect(await screen.findByText("Essa ação já foi feita ou não cabe agora.")).toBeInTheDocument();
    expect(reloads).toBe(1);
  });
});
