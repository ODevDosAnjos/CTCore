import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { App } from "@/App";
import { SessionProvider, type SessionView } from "@/features/auth/SessionProvider";
import { mockPermissions } from "@/mocks/permissions";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDeviceNarrow } from "@/test/device";
import { ThemeProvider } from "@/theme/ThemeProvider";
import type { PlanDetail, PlanOptions, PlanRow } from "./usePlans";

const session = (role: string): SessionView => ({
  account: { id: "a", email: "x@x.com", name: "X" },
  links: [{ id: "l1", organizationId: "o", organizationName: "Alfa", role, unitIds: [] }],
  activeLinkId: "l1",
  twoFactor: { enabled: false, required: false },
});
const options = (cross: PlanOptions["crossUnitTraining"] = "plan"): PlanOptions => ({
  crossUnitTraining: cross,
  units: [
    { id: "u1", name: "Centro", modalities: [{ id: "m1", name: "Jiu-Jitsu", classDays: 3 }, { id: "m2", name: "Judô", classDays: 3 }] },
    { id: "u2", name: "Norte", modalities: [{ id: "m2", name: "Judô", classDays: 0 }] },
  ],
  ageRanges: [
    { id: "a1", name: "Infantil" },
    { id: "a3", name: "Adulto" },
  ],
});
const plan = (over: Partial<PlanRow> = {}): PlanRow => ({
  id: "p1",
  unit: { id: "u1", name: "Centro" },
  modality: { id: "m1", name: "Jiu-Jitsu" },
  ageRange: null,
  name: "Jiu-Jitsu · 2x por semana",
  valueCents: 15000,
  weeklyFrequency: 2,
  validOtherUnits: false,
  studentsUsing: 58,
  status: "ACTIVE",
  ...over,
});

let sent: { method: string; url: string; body?: Record<string, unknown> }[];
let rows: PlanRow[];
let listCalls: number;
let impactCalls: string[];
let impact = { studentsAffected: 58, unpaidCharges: 6, paidFutureCharges: 2 };
let lastChange: PlanDetail["lastChange"] = { at: "2026-09-12T17:30:00Z", by: "Marcos Leão" };

function setup(opts: { cross?: PlanOptions["crossUnitTraining"]; optionsResponse?: () => Response | Promise<Response>; post?: () => Response } = {}) {
  sent = [];
  impactCalls = [];
  listCalls = 0;
  rows = [plan()];
  window.history.replaceState(null, "", "/planos");
  server.use(
    http.get("/api/v1/auth/session", () => HttpResponse.json(session("COORDINATOR"))),
    http.get("/api/v1/permissions", () => HttpResponse.json({ permissions: mockPermissions("COORDINATOR") })),
    http.get("/api/v1/units/reachable", () => HttpResponse.json({ allUnits: true, units: [{ id: "u1", name: "Centro", shortName: "c" }] })),
    http.get("/api/v1/modalities", () => HttpResponse.json([])),

    http.get("/api/v1/plans", () => {
      listCalls += 1;
      return HttpResponse.json({ items: rows, page: 1, size: 25, total: rows.length });
    }),
    http.get("/api/v1/plans/options", () => (opts.optionsResponse ? opts.optionsResponse() : HttpResponse.json(options(opts.cross)))),
    http.get("/api/v1/plans/p1", () => HttpResponse.json({ ...plan(), lastChange, deactivation: null, valueHistory: [] })),
    http.get("/api/v1/plans/p1/value-impact", ({ request }) => {
      impactCalls.push(new URL(request.url).searchParams.get("valueCents")!);
      return HttpResponse.json({ effectiveFrom: "NEXT_CHARGE", ...impact });
    }),
    http.post("/api/v1/plans", async ({ request }) => {
      sent.push({ method: "POST", url: "/plans", body: (await request.json()) as Record<string, unknown> });
      if (opts.post) return opts.post();
      return HttpResponse.json(plan({ id: "n1", name: "Judô · 3x por semana" }), { status: 201 });
    }),
    http.put("/api/v1/plans/p1", async ({ request }) => {
      sent.push({ method: "PUT", url: "/plans/p1", body: (await request.json()) as Record<string, unknown> });
      return HttpResponse.json(plan());
    }),
  );
  return render(
    <ThemeProvider>
      <MemoryRouter initialEntries={["/planos"]}>
        <SessionProvider>
          <App />
        </SessionProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
}

const dialog = () => screen.findByRole("dialog");
const openEdit = async (user: ReturnType<typeof userEvent.setup>) => {
  // Em tabela, o "⋯" da linha; a 360 px, o cartão inteiro abre a edição.
  const [open] = await screen.findAllByRole("button", { name: /^(Ações do|Editar o) plano Jiu-Jitsu · 2x por semana$/i });
  await user.click(open);
  if (/^Ações/.test(open.getAttribute("aria-label") ?? "")) await user.click(screen.getByRole("menuitem", { name: "Editar" }));
  return within(await dialog());
};

beforeEach(() => {
  impact = { studentsAffected: 58, unpaidCharges: 6, paidFutureCharges: 2 };
  lastChange = { at: "2026-09-12T17:30:00Z", by: "Marcos Leão" };
});

describe("PlanFormDialog · novo plano (R7)", () => {
  afterEach(() => setDeviceNarrow(false));

  it("CA12: Judô, Livre e Infantil mostram o nome gerado; sem campo Nome; valor vazio R$ 0,00; frequência com 1x; Sim e Não", async () => {
    const user = userEvent.setup();
    setup();
    await screen.findByText("Jiu-Jitsu · 2x por semana");
    await user.click(screen.getByRole("button", { name: /^Novo plano$/i }));
    const d = within(await dialog());
    await user.selectOptions(await d.findByLabelText(/^Unidade/), "u1");
    expect(d.getByRole("status", { name: /^Nome do plano$/i })).toHaveTextContent("Escolha a modalidade para ver o nome");
    await user.selectOptions(d.getByLabelText(/^Modalidade/), "m2");
    await user.selectOptions(d.getByLabelText("Frequência"), "");
    await user.selectOptions(d.getByLabelText("Faixa Etária"), "a1");
    expect(d.getByRole("status", { name: /^Nome do plano$/i })).toHaveTextContent("Judô · Livre · Infantil");
    expect(d.queryByRole("textbox", { name: /^Nome/ })).toBeNull();
    expect(d.getByLabelText(/^Valor mensal/i)).toHaveAttribute("placeholder", "R$ 0,00");
    expect(within(d.getByLabelText("Frequência")).getAllByRole("option").map((o) => o.textContent)).toContain("1x por Semana");
    const other = within(d.getByRole("radiogroup", { name: /^Vale em Outras Unidades$/i }));
    expect(other.getAllByRole("radio").map((r) => r.closest("label")?.textContent)).toEqual(["Sim", "Não"]);
  });

  it("CA6, CA9: abre com Unidade e Modalidade escolhíveis, sem Valor atual nem Última alteração; erros no campo sem chamar a API; salvar envia centavos, fecha e recarrega", async () => {
    const user = userEvent.setup();
    setup();
    await screen.findByText("Jiu-Jitsu · 2x por semana");
    await user.click(await screen.findByRole("button", { name: /^Novo plano$/i }));
    const d = within(await dialog());
    const modality = await d.findByLabelText(/^Modalidade/);
    expect(d.queryByLabelText("Valor Atual")).toBeNull();
    expect(d.queryByText(/Última alteração|Ainda sem alterações/)).toBeNull();
    expect(modality).toBeDisabled(); // CA10: a modalidade só abre depois da unidade
    await user.selectOptions(d.getByLabelText(/^Unidade/), "u2");
    expect(modality).toBeEnabled();
    expect(within(modality).getAllByRole("option").map((o) => o.textContent)).toEqual(["Escolha", "Judô"]);
    await user.selectOptions(d.getByLabelText(/^Unidade/), "u1");
    await user.click(d.getByRole("button", { name: /^Criar plano$/i }));
    expect(await d.findByText("Escolha a modalidade.")).toBeInTheDocument();
    expect(d.getByText("Informe um valor de R$ 0,01 a R$ 999.999,99.")).toBeInTheDocument();
    expect(sent).toEqual([]);

    await user.selectOptions(modality, "m2");
    expect(d.queryByText("Escolha a modalidade.")).toBeNull(); // CA14: o erro some ao corrigir, sem novo envio
    await user.type(d.getByLabelText(/^Valor mensal/i), "123450");
    await user.selectOptions(d.getByLabelText("Frequência"), "3");
    await user.click(d.getByRole("radio", { name: /^Sim$/i }));
    const before = listCalls;
    await user.click(d.getByRole("button", { name: /^Criar plano$/i }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(sent).toEqual([{ method: "POST", url: "/plans", body: { ageRangeId: null, valueCents: 123450, weeklyFrequency: 3, validOtherUnits: true, unitId: "u1", modalityId: "m2" } }]);
    await waitFor(() => expect(listCalls).toBeGreaterThan(before));
  });

  it("CA6: o valor mensal não passa de R$ 999.999,99", async () => {
    const user = userEvent.setup();
    setup();
    await screen.findByText("Jiu-Jitsu · 2x por semana");
    await user.click(await screen.findByRole("button", { name: /^Novo plano$/i }));
    const d = within(await dialog());
    const value = d.getByLabelText(/^Valor mensal/i);
    await user.type(value, "999999999");
    expect(value).toHaveValue("R$ 999.999,99");
  });

  it("CA9: 400 do servidor mostra o erro no campo e a janela continua aberta", async () => {
    const user = userEvent.setup();
    setup({ post: () => HttpResponse.json({ code: "VALIDATION_ERROR", fields: [{ field: "ageRangeId", message: "escolha uma faixa etária da organização" }] }, { status: 400 }) });
    await screen.findByText("Jiu-Jitsu · 2x por semana");
    await user.click(await screen.findByRole("button", { name: /^Novo plano$/i }));
    const d = within(await dialog());
    await user.selectOptions(await d.findByLabelText(/^Unidade/), "u1");
    await user.selectOptions(d.getByLabelText(/^Modalidade/), "m1");
    await user.type(d.getByLabelText(/^Valor mensal/i), "10000");
    await user.click(d.getByRole("button", { name: /^Criar plano$/i }));
    const field = await d.findByText("Escolha uma faixa etária da organização.");
    expect(d.getByLabelText("Faixa Etária")).toHaveAccessibleDescription(field.textContent!);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("CA13: 409 da mesma combinação ativa mostra a mensagem no alto da janela e ela não fecha", async () => {
    const user = userEvent.setup();
    setup({ post: () => HttpResponse.json({ code: "CONFLICT" }, { status: 409 }) });
    await screen.findByText("Jiu-Jitsu · 2x por semana");
    await user.click(await screen.findByRole("button", { name: /^Novo plano$/i }));
    const d = within(await dialog());
    await user.selectOptions(await d.findByLabelText(/^Unidade/), "u1");
    await user.selectOptions(d.getByLabelText(/^Modalidade/), "m1");
    await user.type(d.getByLabelText(/^Valor mensal/i), "10000");
    await user.click(d.getByRole("button", { name: /^Criar plano$/i }));
    expect(await d.findByRole("alert")).toHaveTextContent("Já existe um plano ativo com esta modalidade, frequência e faixa etária nesta unidade. Nada foi salvo.");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });
});

describe("PlanFormDialog · editar (R5, R6)", () => {
  it("CA6, CA7: campos preenchidos, Valor atual desabilitado, Última alteração e Salvar plano; sem mudança de valor não há aviso nem escolhas", async () => {
    const user = userEvent.setup();
    setup();
    const d = await openEdit(user);
    expect(await d.findByRole("status", { name: /^Nome do plano$/i })).toHaveTextContent("Jiu-Jitsu · 2x por semana");
    expect(d.getByLabelText("Valor Atual")).toBeDisabled();
    expect(d.getByLabelText("Valor Atual")).toHaveValue("R$ 150,00");
    expect(d.getByLabelText(/^Novo valor/i)).toHaveValue("R$ 150,00");
    expect(d.getByLabelText("Frequência")).toHaveValue("2");
    expect(d.queryByLabelText(/^Unidade/)).toBeNull();
    expect(d.getByLabelText("Modalidade")).toHaveValue("Jiu-Jitsu");
    expect(d.getByLabelText("Modalidade")).toBeDisabled();
    expect(d.getByText("Unidade: Centro")).toBeInTheDocument();
    expect(await d.findByText(/Última alteração em 12\/09\/2026 .* por Marcos Leão/)).toBeInTheDocument();
    expect(d.getByRole("radio", { name: /^Não$/i })).toBeChecked();
    // R12: o aviso de alunos afetados existe desde a abertura; as escolhas de cobrança só aparecem com valor novo.
    expect(await d.findByText(/afetados a partir/i)).toBeInTheDocument();
    expect(d.queryByText(/Cobranças Já Geradas/i)).toBeNull();
    await user.selectOptions(d.getByLabelText("Faixa Etária"), "a3");
    expect(d.getByRole("status", { name: /^Nome do plano$/i })).toHaveTextContent("Jiu-Jitsu · 2x por semana · Adulto");
    await user.click(d.getByRole("button", { name: /^Salvar plano$/i }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(sent).toEqual([{ method: "PUT", url: "/plans/p1", body: { ageRangeId: "a3", valueCents: 15000, weeklyFrequency: 2, validOtherUnits: false } }]);
    expect([...new Set(impactCalls)]).toEqual(["15000"]); // só o valor atual, para o aviso fixo
  });

  it("CA7: sem alteração anterior mostra Ainda sem alterações", async () => {
    const user = userEvent.setup();
    lastChange = null;
    setup();
    expect(await (await openEdit(user)).findByText("Ainda sem alterações")).toBeInTheDocument();
  });

  it("CA8: valor novo mostra o aviso com os alunos e os dois grupos de escolha com contadores e padrões; as escolhas vão no PUT", async () => {
    const user = userEvent.setup();
    setup();
    const d = await openEdit(user);
    const value = await d.findByLabelText(/^Novo valor/i);
    await user.clear(value);
    await user.type(value, "18000");
    expect(await d.findByText("58 alunos afetados a partir da próxima cobrança. Eles recebem um e-mail.")).toBeInTheDocument();
    expect(impactCalls.at(-1)).toBe("18000");
    const unpaid = within(d.getByRole("group", { name: /^Cobranças já geradas e não pagas \(6\)$/i }));
    expect(unpaid.getByRole("radio", { name: /Manter no valor antigo \(padrão\)/i })).toBeChecked();
    const paid = within(d.getByRole("group", { name: /^Cobranças de meses futuros já pagas \(2\)$/i }));
    expect(paid.getByRole("radio", { name: /Não cobrar a diferença \(padrão\)/i })).toBeChecked();
    expect(paid.getByText("O Aluno É Avisado")).toBeInTheDocument();
    expect(d.getByText("Cobrança paga nunca muda. A escolha vai para a auditoria.")).toBeInTheDocument();
    await user.click(unpaid.getByRole("radio", { name: /Ajustar para o valor novo/i }));
    await user.click(paid.getByRole("radio", { name: /Cobrar “Diferença de Reajuste”/i }));
    await user.click(d.getByRole("button", { name: /^Salvar plano$/i }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(sent[0].body).toMatchObject({ valueCents: 18000, unpaidCharges: "ADJUST", paidFutureDifference: true });
  });

  it("CA8: sem escolha envia KEEP e false; sem cobranças afetadas os grupos não aparecem; um aluno vai ao singular", async () => {
    const user = userEvent.setup();
    impact = { studentsAffected: 1, unpaidCharges: 0, paidFutureCharges: 0 };
    setup();
    const d = await openEdit(user);
    const value = await d.findByLabelText(/^Novo valor/i);
    await user.clear(value);
    await user.type(value, "18000");
    expect(await d.findByText(/^1 aluno afetado/i)).toBeInTheDocument();
    expect(d.queryByRole("group")).toBeNull();
    await user.click(d.getByRole("button", { name: /^Salvar plano$/i }));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0].body).toMatchObject({ valueCents: 18000, unpaidCharges: "KEEP", paidFutureDifference: false });
  });

  it("CA14: com allowed ou denied não há o controle Sim ou Não e a nota da política aparece", async () => {
    const user = userEvent.setup();
    const view = setup({ cross: "allowed" });
    const d = await openEdit(user);
    expect(await d.findByText("Definido nas regras da organização.")).toBeInTheDocument();
    expect(d.queryByRole("radiogroup", { name: /^Vale em Outras Unidades$/i })).toBeNull();
    view.unmount();
    setup({ cross: "denied" });
    expect(await (await openEdit(user)).findByText("Definido nas regras da organização.")).toBeInTheDocument();
  });

  it("CA5: a frequência vai de 1x até os dias com turma e Livre; sem turma só Livre; na edição a atual continua listada", async () => {
    const user = userEvent.setup();
    setup();
    await screen.findByText("Jiu-Jitsu · 2x por semana");
    await user.click(await screen.findByRole("button", { name: /^Novo plano$/i }));
    const d = within(await dialog());
    const freq = () => within(d.getByLabelText("Frequência")).getAllByRole("option").map((o) => o.textContent);
    await user.selectOptions(await d.findByLabelText(/^Unidade/), "u1");
    await user.selectOptions(d.getByLabelText(/^Modalidade/), "m1");
    expect(freq()).toEqual(["1x por Semana", "2x por Semana", "3x por Semana", "Livre"]);
    await user.selectOptions(d.getByLabelText("Frequência"), "3");
    await user.selectOptions(d.getByLabelText(/^Unidade/), "u2");
    await user.selectOptions(d.getByLabelText(/^Modalidade/), "m2");
    expect(freq()).toEqual(["Livre"]);
    expect(d.getByLabelText("Frequência")).toHaveValue("");
  });

  it("CA5: edição de plano 5x com 3 dias de turma mantém 5x listado e selecionado", async () => {
    const user = userEvent.setup();
    setup();
    rows = [plan({ weeklyFrequency: 5, name: "Jiu-Jitsu · 5x por semana" })];
    window.history.replaceState(null, "", "/planos");
    const [open] = await screen.findAllByRole("button", { name: /^(Ações do|Editar o) plano Jiu-Jitsu · 5x por semana$/i });
    await user.click(open);
    if (/^Ações/.test(open.getAttribute("aria-label") ?? "")) await user.click(screen.getByRole("menuitem", { name: "Editar" }));
    const d = within(await dialog());
    expect(within(await d.findByLabelText("Frequência")).getAllByRole("option").map((o) => o.textContent)).toEqual(["1x por Semana", "2x por Semana", "3x por Semana", "5x por Semana", "Livre"]);
    expect(d.getByLabelText("Frequência")).toHaveValue("5");
  });

  it("CA7: o aviso de alunos afetados existe ao abrir e não some nem vira Calculando ao digitar valores seguidos, inclusive vazio", async () => {
    const user = userEvent.setup();
    setup();
    const d = await openEdit(user);
    expect(await d.findByText(/58 alunos afetados/i)).toBeInTheDocument();
    const value = d.getByLabelText(/^Novo valor/i);
    const seen: boolean[] = [];
    const watch = new MutationObserver(() => seen.push(d.queryByText(/alunos afetados/i) !== null && d.queryByText(/Calculando/i) === null));
    watch.observe(document.body, { childList: true, subtree: true, characterData: true });
    await user.clear(value);
    await user.type(value, "20000");
    await user.clear(value);
    await user.type(value, "21000");
    watch.disconnect();
    expect(d.getByText(/58 alunos afetados/i)).toBeInTheDocument();
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every(Boolean)).toBe(true);
  });

  it("CA10: Desativar plano no rodapé abre a confirmação e a janela de edição fecha", async () => {
    const user = userEvent.setup();
    setup();
    const d = await openEdit(user);
    await user.click(await d.findByRole("button", { name: /^Desativar plano$/i }));
    const c = within(await screen.findByRole("dialog", { name: /^Desativar Plano$/i }));
    expect(c.getByText(/Jiu-Jitsu · 2x por semana · R\$ 150,00/)).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: /^Editar Plano$/i })).toBeNull();
  });

  it("CA15: carregando, erro com Tentar de novo e sem permissão nas opções", async () => {
    const user = userEvent.setup();
    let fail = true;
    let release: () => void = () => undefined;
    const gate = new Promise<void>((r) => (release = r));
    setup({ optionsResponse: async () => (fail ? (await gate, HttpResponse.json({ code: "INTERNAL_ERROR" }, { status: 500 })) : HttpResponse.json(options())) });
    await screen.findByText("Jiu-Jitsu · 2x por semana");
    await user.click(await screen.findByRole("button", { name: /^Novo plano$/i }));
    expect(within(await dialog()).getByText("Carregando…")).toBeInTheDocument();
    release();
    const retry = await within(screen.getByRole("dialog")).findByRole("button", { name: /^Tentar de Novo$/i });
    fail = false;
    await user.click(retry);
    expect(await within(screen.getByRole("dialog")).findByLabelText(/^Modalidade/)).toBeInTheDocument();
  });

  it("CA15: 403 nas opções mostra o estado de sem permissão", async () => {
    const user = userEvent.setup();
    setup({ optionsResponse: () => HttpResponse.json({ code: "FORBIDDEN" }, { status: 403 }) });
    await screen.findByText("Jiu-Jitsu · 2x por semana");
    await user.click(await screen.findByRole("button", { name: /^Novo plano$/i }));
    expect(await within(await dialog()).findByText("Você Não Tem Acesso")).toBeInTheDocument();
  });

  it.each([false, true])("CA15: a 360 px, com a edição e o aviso de reajuste abertos, não há violações no axe (escuro: %s)", async (dark) => {
    const user = userEvent.setup();
    setDeviceNarrow(true, dark);
    window.innerWidth = 360;
    if (dark) document.documentElement.classList.add("dark");
    const { baseElement } = setup();
    const d = await openEdit(user);
    const value = await d.findByLabelText(/^Novo valor/i);
    await user.clear(value);
    await user.type(value, "20000");
    await d.findByText(/afetados a partir/i);
    expect(await axeViolations(baseElement)).toEqual([]);
    setDeviceNarrow(false);
  });
});
