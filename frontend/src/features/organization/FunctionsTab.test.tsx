import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { mockPermissions } from "@/mocks/permissions";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { PermissionsFrame } from "@/test/PermissionsFrame";
import { FunctionsTab, type PendingList } from "./FunctionsTab";

// RF-ORG-11 (RN-ORG-18, #1274): um cartão por função; ligar é direto, desligar mostra o que fica pendente.
const PENDING: PendingList = {
  groups: [
    { kind: "OPEN_PAYABLES", count: 7, amountCents: 6500, items: [{ id: "p1", label: "Aluguel do tatame", date: "2026-12-10", amountCents: 500 }, { id: "p2", label: "Conta de energia", date: "2026-12-11", amountCents: null }] },
    { kind: "RECURRING_PAYABLES", count: 1, amountCents: null, items: [] },
    { kind: "TEACHER_PAY", count: 2, amountCents: null, items: [] },
  ],
};

let enabled: boolean;
let writes: unknown[];
const list = () => ({ functions: [{ key: "payables", enabled }], lastChange: null });

function setup({ canEdit = true, pending = () => HttpResponse.json(PENDING) as Response, read }: { canEdit?: boolean; pending?: () => Response; read?: () => Response } = {}) {
  writes = [];
  server.use(
    http.get("/api/v1/permissions", () => HttpResponse.json({ permissions: mockPermissions(canEdit ? "COORDINATOR" : "ADMINISTRATOR") })),
    http.get("/api/v1/organization/functions", () => read?.() ?? HttpResponse.json(list())),
    http.get("/api/v1/organization/functions/payables/pending", () => pending()),
    http.put("/api/v1/organization/functions/payables", async ({ request }) => {
      const body = (await request.json()) as { enabled: boolean };
      writes.push(body);
      enabled = body.enabled;
      return HttpResponse.json(list());
    }),
  );
  return render(
    <PermissionsFrame>
      <FunctionsTab canEdit={canEdit} />
    </PermissionsFrame>,
  );
}

const toggle = () => screen.findByRole("switch", { name: "Contas a Pagar" });

describe("aba Funções (RF-ORG-11)", () => {
  beforeEach(() => {
    enabled = true;
  });

  it("desligar mostra o que some e o que fica pendente; Sim, desligar envia e a chave acompanha", async () => {
    const user = userEvent.setup();
    setup();
    expect(await toggle()).toBeChecked();
    expect(screen.getByText("Ainda sem alterações")).toBeInTheDocument();
    await user.click(await toggle());
    const dialog = await screen.findByRole("dialog", { name: "Desligar Contas a Pagar?" });
    expect(await within(dialog).findByText("7 contas em aberto ficam guardadas. Total: R$ 65,00.")).toBeInTheDocument();
    expect(within(dialog).getByText("Aluguel do tatame · 10/12/2026 · R$ 5,00")).toBeInTheDocument();
    expect(within(dialog).getByText("Conta de energia · 11/12/2026 · sem valor")).toBeInTheDocument();
    expect(within(dialog).getByText("E mais 5.")).toBeInTheDocument();
    expect(within(dialog).getByText("1 conta mensal para de ser criada.")).toBeInTheDocument();
    expect(within(dialog).getByText("2 professores com remuneração deixam de gerar conta.")).toBeInTheDocument();
    expect(within(dialog).getByText(/Nada é apagado/)).toBeInTheDocument();
    expect(writes).toEqual([]);
    await user.click(within(dialog).getByRole("button", { name: "Sim, desligar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(writes).toEqual([{ enabled: false }]);
    expect(await screen.findByText("Contas a Pagar: função desligada.")).toBeInTheDocument();
    await waitFor(async () => expect(await toggle()).not.toBeChecked());
  });

  it("Não fecha sem enviar", async () => {
    const user = userEvent.setup();
    setup();
    await user.click(await toggle());
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Não" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(writes).toEqual([]);
  });

  it("ligar é direto, sem janela", async () => {
    enabled = false;
    const user = userEvent.setup();
    setup();
    expect(await toggle()).not.toBeChecked();
    await user.click(await toggle());
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await waitFor(() => expect(writes).toEqual([{ enabled: true }]));
    expect(await screen.findByText("Contas a Pagar: função ligada.")).toBeInTheDocument();
    await waitFor(async () => expect(await toggle()).toBeChecked());
  });

  it("sem nada pendente a janela diz isso", async () => {
    const user = userEvent.setup();
    setup({ pending: () => HttpResponse.json({ groups: [] }) });
    await user.click(await toggle());
    expect(await within(await screen.findByRole("dialog")).findByText("Nada fica pendente.")).toBeInTheDocument();
  });

  it("sem a lista de pendências não deixa confirmar", async () => {
    const user = userEvent.setup();
    setup({ pending: () => HttpResponse.json({ code: "INTERNAL_ERROR" }, { status: 500 }) });
    await user.click(await toggle());
    const dialog = await screen.findByRole("dialog");
    expect(await within(dialog).findByRole("button", { name: /^Tentar de Novo$/i }, { timeout: 5000 })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Sim, desligar" })).toBeDisabled();
  });

  it("o Auxiliar só consulta", async () => {
    setup({ canEdit: false });
    expect(await toggle()).toBeDisabled();
    expect(screen.getByText("Só o Dono liga e desliga.")).toBeInTheDocument();
  });

  it("sem permissão mostra o estado", async () => {
    setup({ read: () => HttpResponse.json({ code: "FORBIDDEN" }, { status: 403 }) });
    expect(await screen.findByRole("heading", { name: /^Você Não Tem Acesso$/i })).toBeInTheDocument();
  });

  it("com erro deixa tentar de novo", async () => {
    setup({ read: () => HttpResponse.json({ code: "INTERNAL_ERROR" }, { status: 500 }) });
    expect(await screen.findByRole("button", { name: /^Tentar de Novo$/i }, { timeout: 5000 })).toBeInTheDocument();
  });

  it("não tem violação de acessibilidade", async () => {
    const view = setup();
    await toggle();
    expect(await axeViolations(view.container)).toEqual([]);
  });
});
