import { pickReason } from "@/test/reason";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { App } from "@/App";
import { SessionProvider, type SessionView } from "@/features/auth/SessionProvider";
import { mockPermissions } from "@/mocks/permissions";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { currentLocation, LocationProbe } from "@/test/location";
import { ThemeProvider } from "@/theme/ThemeProvider";
import { previewInstallments } from "./RenegotiatePage";
import type { ChargeDetail, ChargeRow } from "./types";

const session: SessionView = {
  account: { id: "a", email: "x@x.com", name: "X" },
  links: [{ id: "l1", organizationId: "o", organizationName: "Alfa", role: "COORDINATOR", unitIds: [] }],
  activeLinkId: "l1",
  twoFactor: { enabled: false, required: false },
};
const row: ChargeRow = {
  id: "c1", student: { id: "s1", name: "Gabriel Rocha", photoUrl: null }, unit: { id: "u1", name: "Tijuca" }, type: "MONTHLY", modality: { id: "m1", name: "Muay Thai" },
  referenceMonth: "2026-08-01", description: null, amountCents: 16000, dueOn: "2026-08-10", status: "OVERDUE", payment: null, daysLate: 20,
};

function setup({ entry = "/cobrancas/c1/renegociar" as string | { pathname: string; state: unknown }, renegotiate = true, status = 201, body = [] as object, get = 200 } = {}) {
  const sent: unknown[] = [];
  const detail: ChargeDetail = {
    charge: row, composition: { plan: null, planCents: 0, benefitType: null, benefitCents: 0, amountCents: 16000, periodStart: null, periodEnd: null, proratedDays: 0, proratedCents: 0 }, createdOn: "2026-07-20", toleranceDays: 5, payer: { id: "s1", name: "Gabriel Rocha", kind: "STUDENT", email: null },
    origin: null, replacedBy: [], reason: null, reasonText: null, canceledAt: null, canceledBy: null, renegotiatedAt: null, renegotiatedBy: null, payments: [], refunds: [], reminders: [],
    actions: { cancel: true, renegotiate, registerPayment: true, refund: false },
  };
  server.use(
    http.get("/api/v1/auth/session", () => HttpResponse.json(session)),
    http.get("/api/v1/permissions", () => HttpResponse.json({ permissions: mockPermissions("COORDINATOR"), functions: { "overdue-block": true } })),
    http.get("/api/v1/units/current", () => new HttpResponse(null, { status: 404 })),
    http.get("/api/v1/charges/c1", () => HttpResponse.json(detail, { status: get })),
    http.post("/api/v1/charges/renegotiate", async ({ request }) => {
      sent.push(await request.json());
      return HttpResponse.json(body, { status });
    }),
  );
  const view = render(
    <ThemeProvider>
      <MemoryRouter initialEntries={[entry]}>
        <LocationProbe />
        <SessionProvider>
          <App />
        </SessionProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
  return { sent, ...view };
}

const ready = () => screen.findByRole("table", { name: "Cobrança Escolhida" });
const due = (value: string) => fireEvent.change(screen.getByLabelText(/Primeiro Vencimento/i), { target: { value } });
const submit = () => screen.getByRole("button", { name: "Renegociar" });
const parcels = () => screen.getByRole("combobox", { name: "Parcelas" });
const reason = () => screen.queryByRole("combobox", { name: /Motivo/ });

describe("RenegotiatePage (RN-COB-09)", () => {
  it("CA2: com 1 parcela só o valor mudado vai como amountCents; envia, avisa e volta à gaveta", async () => {
    const { sent } = setup();
    await ready();
    const user = userEvent.setup();
    expect(screen.getByRole("cell", { name: "Gabriel Rocha · Muay Thai · 08/2026" })).toBeInTheDocument();
    const value = screen.getByLabelText(/Novo Valor/i);
    expect(value).toHaveValue("R$ 160,00");
    await user.clear(value);
    await user.type(value, "8000");
    due("2099-01-10");
    await pickReason(user, screen, "OTHER", "Acordo");
    await user.click(submit());
    await waitFor(() => expect(currentLocation().pathname).toBe("/cobrancas/c1"));
    expect(screen.getByTestId("toast-live")).toHaveTextContent("Cobrança renegociada.");
    expect(sent).toEqual([{ chargeIds: ["c1"], amountCents: 8000, firstDueOn: "2099-01-10", installments: 1, reason: "OTHER", reasonText: "Acordo" }]);
  });

  it("CA3: 3 parcelas de R$ 160,00 trazem a prévia (sem data, com traço) e o envio vai sem amountCents", async () => {
    const { sent } = setup();
    await ready();
    const user = userEvent.setup();
    expect(screen.queryByRole("table", { name: "Prévia das Parcelas" })).toBeNull();
    await user.selectOptions(parcels(), "3");
    expect(screen.queryByLabelText(/Novo Valor/i)).toBeNull();
    const rows = () => within(screen.getByRole("table", { name: "Prévia das Parcelas" })).getAllByRole("row").slice(1).map((r) => within(r).getAllByRole("cell").map((c) => c.textContent));
    expect(rows()[0]).toEqual(["1 de 3", "—", "R$ 53,34"]);
    due("2099-01-31");
    expect(rows()).toEqual([
      ["1 de 3", "31/01/2099", "R$ 53,34"],
      ["2 de 3", "28/02/2099", "R$ 53,33"],
      ["3 de 3", "31/03/2099", "R$ 53,33"],
    ]);
    await pickReason(user, screen, "OTHER", "Acordo");
    await user.click(submit());
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toEqual({ chargeIds: ["c1"], firstDueOn: "2099-01-31", installments: 3, reason: "OTHER", reasonText: "Acordo" });
  });

  it("CA4: sem vencimento, com vencimento passado ou valor zero não há Motivo nem envio", async () => {
    setup();
    await ready();
    const user = userEvent.setup();
    expect(submit()).toBeDisabled();
    expect(reason()).toBeNull();
    due("2020-01-01");
    expect(screen.getByText("O vencimento não pode ser anterior a hoje.")).toBeInTheDocument();
    expect(reason()).toBeNull();
    await user.clear(screen.getByLabelText(/Novo Valor/i));
    due("2099-01-10");
    expect(reason()).toBeNull();
    await user.type(screen.getByLabelText(/Novo Valor/i), "100");
    expect(reason()).toBeInTheDocument();
    expect(submit()).toBeDisabled();
  });

  it("CA4: o 400 de campo do servidor aparece no campo e a tela continua", async () => {
    setup({ status: 400, body: { code: "VALIDATION_ERROR", fields: [{ field: "firstDueOn", message: "não pode ser anterior a hoje" }] } });
    await ready();
    const user = userEvent.setup();
    due("2099-01-10");
    await pickReason(user, screen, "OTHER", "Acordo");
    await user.click(submit());
    expect(await screen.findByText("Não pode ser anterior a hoje.")).toBeInTheDocument();
    expect(currentLocation().pathname).toBe("/cobrancas/c1/renegociar");
  });

  it("CA5: as opções são 1 a 6 parcelas; CA6: o resumo aparece desde o início", async () => {
    setup();
    await ready();
    expect(within(parcels()).getAllByRole("option").map((o) => o.textContent)).toEqual(["1 parcela", "2 parcelas", "3 parcelas", "4 parcelas", "5 parcelas", "6 parcelas"]);
    expect(screen.getByText("As parcelas contam para o bloqueio por atraso de Muay Thai.")).toBeInTheDocument();
    expect(screen.getByText("Gabriel recebe as parcelas no portal e por e-mail.")).toBeInTheDocument();
    expect(reason()).toBeNull();
    // Regra R2 de tela: o título do cartão não repete o rótulo logo abaixo.
    expect(screen.getByRole("columnheader", { name: "Aluno e Referência" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Novas Condições" })).toBeInTheDocument();
    due("2099-01-10");
    expect(screen.getByRole("heading", { name: "Justificativa" })).toBeInTheDocument();
  });

  it("CA7: Cancelar volta ao endereço de origem, com os filtros", async () => {
    setup({ entry: { pathname: "/cobrancas/c1/renegociar", state: { from: "/cobrancas/atrasados?faixa=30" } } });
    await ready();
    await userEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(currentLocation()).toMatchObject({ pathname: "/cobrancas/atrasados", search: "?faixa=30" });
  });

  it.each([
    [200, false, "Esta Cobrança Não Pode Ser Renegociada"],
    [404, true, "Cobrança não encontrada"],
  ])("CA8: resposta %s (libera: %s) mostra o estado, sem formulário", async (get, renegotiate, title) => {
    setup({ get, renegotiate });
    expect(await screen.findByText(new RegExp(title, "i"))).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Renegociar" })).toBeNull();
  });

  it("CA8: 403 mostra sem permissão", async () => {
    setup({ get: 403 });
    expect(await screen.findByText("Você Não Tem Acesso")).toBeInTheDocument();
  });

  it("CA8: erro do servidor pede nova tentativa", async () => {
    setup({ get: 500 });
    expect(await screen.findByRole("button", { name: "Tentar de Novo" }, { timeout: 8000 })).toBeInTheDocument();
  });

  it("a prévia leva o resto dos centavos para a primeira parcela e limita o dia ao fim do mês", () => {
    expect(previewInstallments(10000, 3, "2099-01-31")).toEqual([
      { amountCents: 3334, dueOn: "2099-01-31" },
      { amountCents: 3333, dueOn: "2099-02-28" },
      { amountCents: 3333, dueOn: "2099-03-31" },
    ]);
  });

  it.each([false, true])("não tem violações no axe (escuro: %s)", async (dark) => {
    setDevicePrefersDark(dark);
    setup();
    await ready();
    expect(await axeViolations(document.body)).toEqual([]);
  });
});
