import { render, screen } from "@testing-library/react";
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
