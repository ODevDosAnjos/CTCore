import { pickReason } from "@/test/reason";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { App } from "@/App";
import { SessionProvider, type SessionView } from "@/features/auth/SessionProvider";
import { mockPermissions } from "@/mocks/permissions";
import { gate } from "@/test/gate";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDeviceNarrow } from "@/test/device";
import { ThemeProvider } from "@/theme/ThemeProvider";
import type { GenerationPreview, PreviewLine } from "./types";

const session: SessionView = {
  account: { id: "a", email: "x@x.com", name: "X" },
  links: [{ id: "l1", organizationId: "o", organizationName: "Alfa", role: "COORDINATOR", unitIds: [] }],
  activeLinkId: "l1",
  twoFactor: { enabled: false, required: false },
};
const line = (n: number, over: Partial<PreviewLine> = {}): PreviewLine => ({
  studentId: `s${n}`,
  student: `Aluno ${n}`,
  modalityRowId: `r${n}`,
  modality: "Jiu-Jitsu",
  unit: "Centro",
  plan: "Mensal",
  discountCents: 0,
  amountCents: 10000,
  referenceMonth: "2099-12-01",
  adjustable: true,
  ...over,
});
// RN-COB-01, RN-COB-02 (issue 651): um dia só, o da unidade, e tudo nasce no dia 1º do mês mostrado.
const day = (dueOn: string, lines: PreviewLine[], previousTotalCents = 0) => ({ dueOn, generatesOn: `${dueOn.slice(0, 8)}01`, count: lines.length, totalCents: lines.reduce((t, l) => t + l.amountCents, 0), previousTotalCents, lines });
const data = (over: Partial<GenerationPreview> = {}): GenerationPreview => ({
  referenceMonth: "2099-12-01",
  days: [day("2099-12-10", [line(1), line(2, { discountCents: 2000, amountCents: 8000 }), line(3), line(4), line(5, { adjustable: false })], 33000)],
  count: 5,
  totalCents: 48000,
  previousMonthTotalCents: 33000,
  skipped: [{ studentId: "s9", student: "Bia Bolsista", modality: "Judô", unit: "Centro", referenceMonth: "2099-12-01", reason: "FULL_BENEFIT" }],
  ...over,
});

let calls: URLSearchParams[];
let writes: { method: string; url: string; body: unknown }[];

function setup(opts: { role?: string; preview?: () => Response | Promise<Response>; level?: "FULL" | "READ"; permissions?: Record<string, string>; units?: { id: string; name: string; shortName: string }[]; allUnits?: boolean; path?: string } = {}) {
  calls = [];
  writes = [];
  const role = opts.role ?? "COORDINATOR";
  const perms = { ...mockPermissions(role), COLLECTIONS: opts.level ?? "FULL", ...opts.permissions };
  server.use(
    http.get("/api/v1/auth/session", () => HttpResponse.json(session)),
    http.get("/api/v1/permissions", () => HttpResponse.json({ permissions: perms })),
    http.get("/api/v1/units/reachable", () =>
      HttpResponse.json({ allUnits: opts.allUnits ?? false, units: opts.units ?? [{ id: "u1", name: "Centro", shortName: "c" }] }),
    ),
    http.get("/api/v1/billing/generation-preview", ({ request }) => {
      calls.push(new URL(request.url).searchParams);
      return opts.preview ? opts.preview() : HttpResponse.json(data());
    }),
    http.post("/api/v1/students/:id/modalities/:row/next-charge/cancel", async ({ request }) => {
      writes.push({ method: "POST", url: request.url, body: await request.json() });
      return HttpResponse.json({ chargeId: "c1", referenceMonth: "2099-12-01" });
    }),
  );
  return render(
    <ThemeProvider>
      <MemoryRouter initialEntries={[opts.path ?? "/cobrancas/proximas-mensalidades"]}>
        <SessionProvider>
          <App />
        </SessionProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
}

const ready = () => screen.findByRole("heading", { name: /^Próximas Mensalidades$/i, level: 1 });
const loaded = () => screen.findByText("Total Previsto");
const table = () => screen.getByRole("table");
const headers = () => within(table()).getAllByRole("columnheader").map((h) => h.textContent);
const openDay = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(await screen.findByRole("link", { name: "Dia 10" }));
  await screen.findByRole("link", { name: "Aluno 1" });
};
const act = async (user: ReturnType<typeof userEvent.setup>, student: string, item: RegExp) => {
  await user.click(screen.getByRole("button", { name: `Ações de ${student}` }));
  await user.click(await screen.findByRole("menuitem", { name: item }));
};

describe("ChargePreviewPage: Próximas mensalidades (RF-COB-03, issue 915)", () => {
  afterEach(() => setDeviceNarrow(false));

  it("CA2: o endereço antigo leva ao novo, dentro da moldura, e a rota é pedida sem unidade com 'todas'", async () => {
    setup({ path: "/cobrancas/previa", allUnits: true, units: [{ id: "u1", name: "Centro", shortName: "c" }, { id: "u2", name: "Norte", shortName: "n" }] });
    await ready();
    await loaded();
    expect(screen.getByRole("link", { name: "Próximas Mensalidades", current: "page" })).toHaveAttribute("href", "/cobrancas/proximas-mensalidades");
    expect([...calls.at(-1)!.keys()]).toEqual([]);
    expect(screen.queryByRole("combobox", { name: /^Unidade$/i })).toBeNull();
  });

  it("CA6: três cartões e a tabela por dia; diferença menor e igual", async () => {
    const { unmount } = setup();
    await loaded();
    expect(calls.at(-1)!.get("unitId")).toBe("u1");
    expect(screen.getByText("Total Previsto").nextElementSibling).toHaveTextContent(/480,00/);
    expect(screen.getByText(/em relação a novembro/)).toHaveTextContent(/^\+\s.*150,00 em relação a novembro$/);
    expect(screen.getByRole("button", { name: /Não Serão Cobrados/ })).toHaveTextContent("1");
    expect(headers()).toEqual(["Vencimento", "Mensalidades", "Total", "Diferença"]);
    expect(within(table()).getAllByRole("row")[1]).toHaveTextContent(/Dia 10.*5.*480,00.*\+ .*150,00/);
    expect(screen.queryByRole("searchbox")).toBeNull();
    unmount();
    setup({ preview: () => HttpResponse.json(data({ previousMonthTotalCents: 48000 })) });
    expect(await screen.findByText("igual a novembro")).toBeInTheDocument();
  });

  it("CA7: a linha do dia lista os alunos, o nome leva à ficha, a etiqueta volta e a busca filtra por nome", async () => {
    const user = userEvent.setup();
    setup();
    await loaded();
    expect(screen.queryByText("Aluno 1")).toBeNull();
    await openDay(user);
    expect(headers()).toEqual(["Aluno", "Modalidade", "Plano", "Desconto", "Valor", "Ações"]);
    expect(screen.getByRole("link", { name: "Aluno 1" })).toHaveAttribute("href", "/alunos/s1");
    expect(within(table()).getByText(/− R\$.*20,00/)).toBeInTheDocument();
    await user.type(screen.getByRole("searchbox"), "aluno 2");
    await waitFor(() => expect(screen.queryByRole("link", { name: "Aluno 1" })).toBeNull());
    await user.click(screen.getByRole("button", { name: /Dia 10/ }));
    expect(await screen.findByRole("link", { name: "Dia 10" })).toBeInTheDocument();
    // O clique na linha, fora do link, também filtra pelo dia; "Limpar" desfaz.
    await user.click(within(table()).getAllByRole("row")[1]);
    expect(await screen.findByRole("link", { name: "Aluno 1" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^Limpar$/i }));
    expect(await screen.findByRole("link", { name: "Dia 10" })).toBeInTheDocument();
  });

  it("CA5, CA8: o cartão filtra os não cobrados com o motivo e clicar de novo volta", async () => {
    const user = userEvent.setup();
    const reasons = ["INVENTADO", "FULL_BENEFIT", "END_REQUESTED", "MODALITY_ENDED"];
    const texts = ["Não Será Cobrado", "Benefício Integral", "Encerramento Solicitado", "Modalidade Encerrada"];
    setup({
      preview: () => HttpResponse.json(data({ skipped: reasons.map((reason, i) => ({ studentId: `k${i}`, student: `Fulano ${i}`, modality: "Judô", unit: "Centro", referenceMonth: "2099-12-01", reason })) })),
    });
    await loaded();
    const card = () => screen.getByRole("button", { name: /Não Serão Cobrados/ });
    expect(card()).toHaveAttribute("aria-pressed", "false");
    await user.click(card());
    await screen.findByRole("link", { name: "Fulano 0" });
    expect(card()).toHaveAttribute("aria-pressed", "true");
    expect(headers()).toEqual(["Aluno", "Modalidade", "Motivo"]);
    for (const [i, text] of texts.entries()) expect(screen.getByRole("link", { name: `Fulano ${i}` }).closest("tr")).toHaveTextContent(text);
    expect(screen.getByRole("link", { name: "Fulano 1" })).toHaveAttribute("href", "/alunos/k1");
    await user.click(card());
    expect(await screen.findByRole("link", { name: "Dia 10" })).toBeInTheDocument();
  });

  it("CA8: com 'todas as unidades' a lista mostra a coluna Unidade", async () => {
    setup({ path: "/cobrancas/proximas-mensalidades?lista=nao-cobrados", allUnits: true, units: [{ id: "u1", name: "Centro", shortName: "c" }, { id: "u2", name: "Norte", shortName: "n" }] });
    await screen.findByRole("link", { name: "Bia Bolsista" });
    expect(headers()).toEqual(["Aluno", "Unidade", "Modalidade", "Motivo"]);
  });

  it("CA10: carregando, erro com tentar de novo, vazio e zero mensalidades com alguém não cobrado", async () => {
    const user = userEvent.setup();
    let mode: "empty" | "error" = "error";
    const { unmount } = setup({ preview: () => (mode === "error" ? HttpResponse.json({}, { status: 500 }) : HttpResponse.json(data({ days: [], count: 0, totalCents: 0, skipped: [] }))) });
    await ready();
    expect(screen.getAllByRole("status").length).toBeGreaterThan(0);
    const retry = await screen.findByRole("button", { name: /^Tentar de Novo$/i });
    mode = "empty";
    await user.click(retry);
    expect(await screen.findByText("Nada a gerar no próximo dia 1º")).toBeInTheDocument();
    unmount();
    setup({ preview: () => HttpResponse.json(data({ days: [], count: 0, totalCents: 0 })) });
    expect(await screen.findByRole("link", { name: "Bia Bolsista" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Não Serão Cobrados/ })).toHaveAttribute("aria-pressed", "true");
  });

  it("RN-ACE-32: sem a liberação de cancelar, o menu da linha só aplica benefício", async () => {
    const user = userEvent.setup();
    setup({ permissions: { CHARGE_CANCEL: "NONE" } });
    await loaded();
    await openDay(user);
    await user.click(screen.getByRole("button", { name: "Ações de Aluno 1" }));
    expect((await screen.findAllByRole("menuitem")).map((i) => i.textContent)).toEqual(["Aplicar Benefício"]);
  });

  it("CA9, CA10: 403 vira sem permissão; quem só lê e linha não ajustável não têm o ⋯", async () => {
    const user = userEvent.setup();
    const forbidden = setup({ preview: () => HttpResponse.json({}, { status: 403 }) });
    await ready();
    expect(await screen.findByText("Você Não Tem Acesso")).toBeInTheDocument();
    forbidden.unmount();
    const read = setup({ level: "READ" });
    await loaded();
    await openDay(user);
    expect(screen.queryByRole("button", { name: /^Ações de Aluno/ })).toBeNull();
    read.unmount();
    setup();
    await loaded();
    await openDay(user);
    expect(screen.getAllByRole("button", { name: /^Ações de Aluno/ })).toHaveLength(4);
    expect(screen.queryByRole("button", { name: "Ações de Aluno 5" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Ações de Aluno 1" }));
    expect((await screen.findAllByRole("menuitem")).map((i) => i.textContent)).toEqual(["Aplicar Benefício", "Cancelar Mensalidade"]);
  });

  it("CA9: cancelar sem motivo não envia; com motivo envia o mês da linha e recarrega", async () => {
    const user = userEvent.setup();
    setup();
    await loaded();
    await openDay(user);
    const before = calls.length;
    await act(user, "Aluno 3", /^Cancelar Mensalidade$/);
    const dialog = await screen.findByRole("dialog", { name: /^Cancelar Mensalidade$/i });
    await user.click(within(dialog).getByRole("button", { name: /^Cancelar mensalidade$/i }));
    expect(await within(dialog).findByText("Escolha o motivo.")).toBeInTheDocument();
    expect(writes).toHaveLength(0);
    await pickReason(user, within(dialog), "OTHER", "  Aluno viajando ");
    await user.click(within(dialog).getByRole("button", { name: /^Cancelar mensalidade$/i }));
    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0]).toMatchObject({ method: "POST", body: { reason: "OTHER", reasonText: "Aluno viajando", referenceMonth: "2099-12-01" } });
    await waitFor(() => expect(calls.length).toBeGreaterThan(before));
    expect(screen.getByTestId("toast-live")).toHaveTextContent("Mensalidade cancelada.");
    // Esc fecha a janela sem gravar de novo.
    await act(user, "Aluno 3", /^Cancelar Mensalidade$/);
    await screen.findByRole("dialog");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(writes).toHaveLength(1);
  });

  it("falha do servidor mantém a janela; o segundo envio é ignorado enquanto grava", async () => {
    const user = userEvent.setup();
    setup();
    server.use(http.post("/api/v1/students/:id/modalities/:row/next-charge/cancel", () => HttpResponse.json({ code: "CONFLICT", message: "x", fields: [] }, { status: 409 })));
    await loaded();
    await openDay(user);
    await act(user, "Aluno 1", /^Cancelar Mensalidade$/);
    const dialog = await screen.findByRole("dialog", { name: /^Cancelar Mensalidade$/i });
    await pickReason(user, within(dialog), "OTHER", "xyz");
    await user.click(within(dialog).getByRole("button", { name: /^Cancelar mensalidade$/i }));
    expect(await within(dialog).findByRole("alert")).toBeInTheDocument();
    const hold = gate();
    server.use(
      http.post("/api/v1/students/:id/modalities/:row/next-charge/cancel", async ({ request }) => {
        writes.push({ method: "POST", url: request.url, body: await request.json() });
        await hold.opened;
        return HttpResponse.json({ chargeId: "c1", referenceMonth: "2099-12-01" });
      }),
    );
    await user.click(within(dialog).getByRole("button", { name: /^Cancelar mensalidade$/i }));
    await waitFor(() => expect(writes).toHaveLength(1));
    fireEvent.submit(dialog.querySelector("form")!);
    hold.release();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(writes).toHaveLength(1);
  });

  it("CA9: Aplicar benefício abre a janela da concessão com aluno e modalidade", async () => {
    const user = userEvent.setup();
    server.use(
      http.post("/api/v1/benefits/preview", () => HttpResponse.json({ plan: { id: "p1", name: "Mensal", valueCents: 10000 }, current: null, newMonthlyValueCents: 7000, effectiveFrom: "2099-12" })),
      http.get("/api/v1/teachers", () => HttpResponse.json({ items: [], page: 1, size: 100, total: 0 })),
    );
    setup();
    await loaded();
    await openDay(user);
    await act(user, "Aluno 2", /^Aplicar Benefício$/);
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getAllByText(/Jiu-Jitsu/).length).toBeGreaterThan(0);
    expect(within(dialog).getAllByText(/Aluno 2/).length).toBeGreaterThan(0);
  });

  it("CA10: a 360 px a lista vira cartões e o axe não acusa violação nos dois temas", async () => {
    for (const dark of [false, true]) {
      setDeviceNarrow(true, dark);
      window.innerWidth = 360;
      const { container, unmount } = setup();
      await loaded();
      expect(screen.queryAllByRole("table")).toHaveLength(0);
      await openDay(userEvent.setup());
      expect(screen.queryAllByRole("table")).toHaveLength(0);
      expect(await axeViolations(container)).toEqual([]);
      unmount();
    }
  });
});
