import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { mockPermissions } from "@/mocks/permissions";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { PermissionsFrame } from "@/test/PermissionsFrame";
import { FunctionsTab, type FunctionView, type PendingList } from "./FunctionsTab";

// RN-INA-01 (#1275): ligar e mudar o prazo mostram quem é alcançado antes; ligado, o cartão mostra o prazo e avisa quando está parado.
const PREVIEW = {
  warnOn: "2026-12-31",
  blockOn: "2027-01-05",
  count: 7,
  withoutContact: 1,
  items: [
    { id: "a1", label: "Caio Nunes", date: "2026-10-10", amountCents: 36000 },
    { id: "a2", label: "Lara Prado", date: "2026-11-10", amountCents: 18000 },
  ],
};
const PENDING: PendingList = {
  groups: [
    { kind: "BLOCKED_STUDENTS", count: 2, amountCents: null, items: [] },
    { kind: "WARNED_STUDENTS", count: 1, amountCents: null, items: [] },
    { kind: "UNPAID_STUDENTS", count: 3, amountCents: null, items: [] },
  ],
};

let block: FunctionView;
let writes: [string, unknown][];
let previews: string[];
const list = () => ({ functions: [block], lastChange: null });

function setup({ canEdit = true, preview = () => HttpResponse.json(PREVIEW) as Response }: { canEdit?: boolean; preview?: () => Response } = {}) {
  writes = [];
  previews = [];
  server.use(
    http.get("/api/v1/permissions", () => HttpResponse.json({ permissions: mockPermissions(canEdit ? "COORDINATOR" : "ADMINISTRATOR") })),
    http.get("/api/v1/organization/functions", () => HttpResponse.json(list())),
    http.get("/api/v1/organization/functions/overdue-block/pending", () => HttpResponse.json(PENDING)),
    http.get("/api/v1/organization/functions/overdue-block/preview", ({ request }) => {
      previews.push(new URL(request.url).search);
      return preview();
    }),
    http.put("/api/v1/organization/functions/overdue-block/days", async ({ request }) => {
      const body = (await request.json()) as { days: number };
      writes.push(["days", body]);
      block = { ...block, days: body.days };
      return HttpResponse.json(list());
    }),
    http.put("/api/v1/organization/functions/overdue-block", async ({ request }) => {
      const body = (await request.json()) as { enabled: boolean };
      writes.push(["enabled", body]);
      block = { ...block, enabled: body.enabled };
      return HttpResponse.json(list());
    }),
  );
  return render(
    <MemoryRouter>
      <PermissionsFrame>
        <FunctionsTab canEdit={canEdit} />
      </PermissionsFrame>
    </MemoryRouter>,
  );
}

const toggle = () => screen.findByRole("switch", { name: "Bloqueio por Atraso" });
const dialogOf = (name: string) => screen.findByRole("dialog", { name });

describe("Bloqueio por Atraso em Funções (#1275)", () => {
  beforeEach(() => {
    block = { key: "overdue-block", enabled: false, days: 30 };
  });

  it("ligar abre a janela com quem é alcançado e só grava com Sim, ligar", async () => {
    const user = userEvent.setup();
    setup();
    expect(await toggle()).not.toBeChecked();
    expect(screen.queryByText(/^Prazo:/)).not.toBeInTheDocument();
    await user.click(await toggle());
    const dialog = await dialogOf("Ligar Bloqueio por Atraso");
    expect(within(dialog).getByRole("radio", { name: "30 dias" })).toBeChecked();
    expect(
      await within(dialog).findByText("7 alunos já passaram do prazo, ou passam até 05/01/2027. Eles recebem o aviso em 31/12/2026 e, se não pagarem, são bloqueados em 05/01/2027."),
    ).toBeInTheDocument();
    expect(within(dialog).getByText("Caio Nunes · vencimento 10/10/2026 · R$ 360,00")).toBeInTheDocument();
    expect(within(dialog).getByText("E mais 5.")).toBeInTheDocument();
    expect(within(dialog).getByText("1 não tem e-mail nem acesso ao portal: avise pessoalmente.")).toBeInTheDocument();
    expect(within(dialog).getByText("Confira se o seu termo de matrícula fala do bloqueio por atraso.")).toBeInTheDocument();
    expect(writes).toEqual([]);
    await user.click(within(dialog).getByRole("button", { name: "Sim, ligar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(writes).toEqual([["enabled", { enabled: true }]]);
    expect(await screen.findByText("Bloqueio por Atraso: função ligada.")).toBeInTheDocument();
    expect(await screen.findByText("Prazo: 30 dias")).toBeInTheDocument();
  });

  it("outro prazo é gravado antes de ligar, e fora da faixa não confirma", async () => {
    const user = userEvent.setup();
    setup();
    await user.click(await toggle());
    const dialog = await dialogOf("Ligar Bloqueio por Atraso");
    await user.click(within(dialog).getByRole("radio", { name: "Outro" }));
    const input = within(dialog).getByLabelText("Quantidade de Dias");
    await user.clear(input);
    await user.type(input, "14");
    expect(within(dialog).getByText("Use um número inteiro de 15 a 90.")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Sim, ligar" })).toBeDisabled();
    await user.clear(input);
    await user.type(input, "20");
    await waitFor(() => expect(previews).toContain("?days=20"));
    await waitFor(() => expect(within(dialog).getByRole("button", { name: "Sim, ligar" })).toBeEnabled());
    await user.click(within(dialog).getByRole("button", { name: "Sim, ligar" }));
    await waitFor(() => expect(writes).toEqual([["days", { days: 20 }], ["enabled", { enabled: true }]]));
  });

  it("sem a prévia não deixa ligar", async () => {
    const user = userEvent.setup();
    setup({ preview: () => HttpResponse.json({ code: "INTERNAL_ERROR" }, { status: 500 }) });
    await user.click(await toggle());
    const dialog = await dialogOf("Ligar Bloqueio por Atraso");
    expect(await within(dialog).findByRole("button", { name: /^Tentar de Novo$/i }, { timeout: 5000 })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Sim, ligar" })).toBeDisabled();
  });

  it("ligado, muda o prazo pela mesma prévia", async () => {
    block = { ...block, enabled: true };
    const user = userEvent.setup();
    setup();
    await user.click(await screen.findByRole("button", { name: "Alterar Prazo" }));
    const dialog = await dialogOf("Mudar o Prazo do Bloqueio");
    expect(within(dialog).getByRole("button", { name: "Sim, mudar" })).toBeDisabled();
    await user.click(within(dialog).getByRole("radio", { name: "45 dias" }));
    await waitFor(() => expect(within(dialog).getByRole("button", { name: "Sim, mudar" })).toBeEnabled());
    await user.click(within(dialog).getByRole("button", { name: "Sim, mudar" }));
    await waitFor(() => expect(writes).toEqual([["days", { days: 45 }]]));
    expect(await screen.findByText("Prazo: 45 dias")).toBeInTheDocument();
  });

  it("desligar mostra quem fica como está e leva aos bloqueados", async () => {
    block = { ...block, enabled: true };
    const user = userEvent.setup();
    setup();
    await user.click(await toggle());
    const dialog = await dialogOf("Desligar Bloqueio por Atraso?");
    expect(await within(dialog).findByText("2 alunos bloqueados por atraso continuam bloqueados.")).toBeInTheDocument();
    expect(within(dialog).getByRole("link", { name: "Ver Alunos Bloqueados" })).toHaveAttribute("href", "/alunos?status=BLOCKED");
    expect(within(dialog).getByText("1 aluno já avisado não será mais bloqueado.")).toBeInTheDocument();
    expect(within(dialog).getByText("3 alunos com 2 mensalidades sem pagar passam a aparecer no Precisa de Atenção.")).toBeInTheDocument();
    expect(within(dialog).getByText("Nada é apagado. Ligando de novo, o aluno é avisado antes de qualquer bloqueio.")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Sim, desligar" }));
    await waitFor(() => expect(writes).toEqual([["enabled", { enabled: false }]]));
  });

  it("parado pela conta desconectada: o Dono é levado ao Recebimento; o Auxiliar só lê", async () => {
    block = { ...block, enabled: true, stopped: "ACCOUNT_DISCONNECTED" };
    const owner = setup();
    expect(await screen.findByText("Ligado, mas parado: a conta do Mercado Pago não está conectada.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Abrir Recebimento" })).toHaveAttribute("href", "/configuracoes/academia?aba=recebimento");
    expect(await axeViolations(owner.container)).toEqual([]);
    owner.unmount();
    setup({ canEdit: false });
    expect(await screen.findByText("Prazo: 30 dias")).toBeInTheDocument();
    expect(await toggle()).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Alterar Prazo" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Abrir Recebimento" })).not.toBeInTheDocument();
  });
});
