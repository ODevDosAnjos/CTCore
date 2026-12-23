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

function setup(opts: { role?: string; preview?: () => Response | Promise<Response>; level?: "FULL" | "READ"; units?: { id: string; name: string; shortName: string }[]; allUnits?: boolean } = {}) {
  calls = [];
  writes = [];
  const role = opts.role ?? "COORDINATOR";
  window.history.replaceState(null, "", "/cobrancas/previa");
  const perms = { ...mockPermissions(role), COLLECTIONS: opts.level ?? "FULL" };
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
      <MemoryRouter initialEntries={["/cobrancas/previa"]}>
        <SessionProvider>
          <App />
        </SessionProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
}

const ready = () => screen.findByRole("heading", { name: /^Prévia da Geração$/i, level: 1 });
// "Ver Alunos" abre as linhas do dia (D9); as ações vivem nelas.
const openAll = async (user: ReturnType<typeof userEvent.setup>) => {
  for (const b of await screen.findAllByRole("button", { name: /^Ver alunos do dia/i })) await user.click(b);
};

describe("ChargePreviewPage (RF-COB-03)", () => {
  afterEach(() => setDeviceNarrow(false));

  it("#651 CA8, CA10: sem período e sem Gerar próximas mensalidades; mostra o que nasce em 1º do mês seguinte e só pede a unidade; sem Voltar", async () => {
    setup();
    await ready();
    await screen.findByText("Total Previsto");
    expect(screen.getByText("Nascem em 1º de dezembro, com vencimento no dia da unidade.")).toBeInTheDocument();
    expect(screen.queryByText(/a geração é automática/)).toBeNull();
    expect(screen.queryByRole("button", { name: /^Gerar próximas mensalidades$/i })).toBeNull();
    expect(screen.queryByRole("combobox", { name: /^Período$/i })).toBeNull();
    expect(screen.queryByRole("link", { name: /^Voltar às cobranças$/i })).toBeNull();
    expect([...calls.at(-1)!.keys()]).toEqual(["unitId"]);
    expect(calls.at(-1)!.get("unitId")).toBe("u1");
  });

  it("CA9: dois cartões com total e diferença para o mês corrente e quantidade com pulados; sem já gerado", async () => {
    setup();
    await ready();
    await screen.findByText("Total Previsto");
    expect(screen.getByText("Total Previsto").nextElementSibling).toHaveTextContent(/480,00/);
    expect(screen.getByText(/em relação a novembro/)).toHaveTextContent(/^\+\s.*150,00 em relação a novembro$/);
    expect(screen.getByText("Mensalidades", { selector: "p" }).nextElementSibling).toHaveTextContent("5");
    expect(screen.getByText("1 aluno não será cobrado")).toBeInTheDocument();
    expect(screen.queryByText("Já gerado")).toBeNull();
  });

  it("CA9: total menor sai com o sinal de menos, igual sai igual e sem pulados todos serão cobrados", async () => {
    const { unmount } = setup({ preview: () => HttpResponse.json(data({ previousMonthTotalCents: 56000, skipped: [] })) });
    await ready();
    expect(await screen.findByText(/em relação a novembro/)).toHaveTextContent(/^−\s.*80,00 em relação a novembro$/);
    expect(screen.getByText("todos serão cobrados")).toBeInTheDocument();
    unmount();
    setup({ preview: () => HttpResponse.json(data({ previousMonthTotalCents: 48000 })) });
    expect(await screen.findByText("igual a novembro")).toBeInTheDocument();
  });

  it("#651 CA10: um dia de vencimento só, que gera no dia 1º, com total, diferença e Ver alunos", async () => {
    setup();
    await ready();
    const table = (await screen.findByRole("heading", { name: /^Por Dia de Vencimento$/i })).closest("section")!;
    const rows = within(table).getAllByRole("row").slice(1);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toHaveTextContent(/Dia 10 · gera em 01\/12.*5.*480,00.*\+ .*150,00/);
    expect(within(table).getAllByRole("button", { name: /^Ver alunos do dia/i })).toHaveLength(1);
    expect(within(table).getByRole("columnheader", { name: /^Diferença para novembro$/i })).toBeInTheDocument();
  });

  it("CA11: Ver alunos abre as linhas do dia com o desconto e clicar de novo recolhe", async () => {
    const user = userEvent.setup();
    setup();
    await screen.findByText("Total Previsto");
    expect(screen.queryByText("Aluno 1")).toBeNull();
    const button = screen.getByRole("button", { name: /^Ver alunos do dia 10$/i });
    await user.click(button);
    expect(button).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("Aluno 1")).toBeInTheDocument();
    expect(screen.getByText(/− R\$.*20,00/)).toBeInTheDocument();
    await user.click(button);
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText("Aluno 1")).toBeNull();
  });

  it("#652 CA13: a 1440 px, Ver alunos mostra colunas com o valor à direita, em reais e alinhado; a 360 px, cada aluno é um cartão", async () => {
    const user = userEvent.setup();
    setup();
    await screen.findByText("Total Previsto");
    await user.click(screen.getByRole("button", { name: /^Ver alunos do dia 10$/i }));
    const lines = document.getElementById("lines-2099-12-10")!;
    expect(lines.tagName).toBe("TABLE");
    expect(within(lines).getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["Aluno", "Modalidade · Plano", "Desconto", "Valor", "Ações"]);
    const amounts = within(lines)
      .getAllByRole("row")
      .slice(1)
      .map((r) => within(r).getAllByRole("cell")[3]);
    expect(amounts.map((c) => c.textContent!.replace(/\s/g, " "))).toEqual(["R$ 100,00", "R$ 80,00", "R$ 100,00", "R$ 100,00", "R$ 100,00"]);
    for (const c of amounts) expect(c).toHaveClass("text-right", "tabular-nums");
    expect(within(lines).getByText("Aluno 2").closest("tr")).toHaveTextContent(/− R\$.*20,00/);
  });

  it("CA12: os motivos do canvas, motivo sem texto vira Não será cobrado sem quebrar a tela (B14) e a nota de rodapé", async () => {
    const reasons = ["INVENTADO", "FULL_BENEFIT", "OVERDUE_BLOCK", "END_REQUESTED", "MODALITY_ENDED"];
    const texts = ["Não Será Cobrado", "Bolsa de 100%", "Modalidade Bloqueada por Atraso", "Encerramento Solicitado", "Modalidade Encerrada"];
    setup({
      preview: () =>
        HttpResponse.json(
          data({ skipped: reasons.map((reason, i) => ({ studentId: `k${i}`, student: `Fulano ${i}`, modality: "Judô", unit: "Centro", referenceMonth: "2099-12-01", reason })) }),
        ),
    });
    await ready();
    const table = (await screen.findByRole("heading", { name: /^Quem Não Será Cobrado e por Quê$/i })).closest("section")!;
    expect(within(table).getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["Aluno", "Modalidade", "Motivo"]);
    for (const [i, text] of texts.entries()) {
      const row = within(table).getByText(`Fulano ${i}`).closest("tr")!;
      expect(row).toHaveTextContent(text);
      expect(row).toHaveTextContent("Judô");
    }
    expect(screen.getByText(/abra “Ver alunos”/i)).toBeInTheDocument();
  });

  it("CA13: com todas as unidades pede a escolha e só chama a rota depois dela", async () => {
    const user = userEvent.setup();
    setup({ allUnits: true, units: [{ id: "u1", name: "Centro", shortName: "c" }, { id: "u2", name: "Norte", shortName: "n" }] });
    await ready();
    expect(await screen.findByText("Escolha uma Unidade", { selector: "p, h2, h3" })).toBeInTheDocument();
    expect(calls).toHaveLength(0);
    await user.selectOptions(screen.getByRole("combobox", { name: /^Unidade$/i }), "u2");
    await screen.findByText("Total Previsto");
    expect(calls.at(-1)!.get("unitId")).toBe("u2");
  });

  it("CA16: vazio com o mês do próximo dia 1º, erro com tentar de novo e carregando", async () => {
    const user = userEvent.setup();
    let mode: "empty" | "error" = "error";
    setup({ preview: () => (mode === "error" ? HttpResponse.json({}, { status: 500 }) : HttpResponse.json(data({ days: [], count: 0, totalCents: 0, skipped: [] }))) });
    await ready();
    expect(screen.getAllByRole("status").length).toBeGreaterThan(0);
    const retry = await screen.findByRole("button", { name: /^Tentar de Novo$/i });
    mode = "empty";
    await user.click(retry);
    expect(await screen.findByText("Nada a gerar em 1º de dezembro")).toBeInTheDocument();
  });

  it("CA15: 403 da rota vira sem permissão; quem só lê vê os dados sem os botões de ajuste", async () => {
    const { unmount } = setup({ preview: () => HttpResponse.json({}, { status: 403 }) });
    await ready();
    expect(await screen.findByText("Você Não Tem Acesso")).toBeInTheDocument();
    unmount();
    setup({ level: "READ" });
    await screen.findByText("Total Previsto");
    await openAll(userEvent.setup());
    expect(screen.getByText("Aluno 1")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Trocar vencimento/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Cancelar mensalidade/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Aplicar benefício/ })).toBeNull();
  });

  it("#651 CA9, CA11: só a linha ajustável tem as ações, e são duas: cancelar e aplicar benefício; não há Trocar vencimento", async () => {
    const user = userEvent.setup();
    setup();
    await screen.findByText("Total Previsto");
    await openAll(user);
    expect(screen.getAllByRole("button", { name: /^Cancelar mensalidade de /i })).toHaveLength(4);
    expect(screen.getAllByRole("button", { name: /^Aplicar benefício a /i })).toHaveLength(4);
    expect(screen.queryByRole("button", { name: /Trocar vencimento/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Cancelar Mensalidade de Aluno 5$/i })).toBeNull();
  });

  it("CA14: cancelar sem motivo não envia e mostra o erro; com motivo envia o mês da linha e recarrega", async () => {
    const user = userEvent.setup();
    setup();
    await screen.findByText("Total Previsto");
    await openAll(user);
    const before = calls.length;
    await user.click(screen.getByRole("button", { name: /^Cancelar mensalidade de Aluno 3$/i }));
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
  });

  it("falha do servidor na janela mostra a mensagem e mantém a janela aberta", async () => {
    const user = userEvent.setup();
    setup();
    server.use(http.post("/api/v1/students/:id/modalities/:row/next-charge/cancel", () => HttpResponse.json({ code: "CONFLICT", message: "x", fields: [] }, { status: 409 })));
    await screen.findByText("Total Previsto");
    await openAll(user);
    await user.click(screen.getByRole("button", { name: /^Cancelar mensalidade de Aluno 1$/i }));
    const dialog = await screen.findByRole("dialog", { name: /^Cancelar Mensalidade$/i });
    await pickReason(user, within(dialog), "OTHER", "xyz");
    await user.click(within(dialog).getByRole("button", { name: /^Cancelar mensalidade$/i }));
    expect(await within(dialog).findByRole("alert")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: /^Voltar$/i }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("CA14: Aplicar benefício abre a janela da concessão com aluno e modalidade", async () => {
    const user = userEvent.setup();
    server.use(
      http.post("/api/v1/benefits/preview", () =>
        HttpResponse.json({ plan: { id: "p1", name: "Mensal", valueCents: 10000 }, current: null, newMonthlyValueCents: 7000, effectiveFrom: "2099-12" }),
      ),
      http.get("/api/v1/teachers", () => HttpResponse.json({ items: [], page: 1, size: 100, total: 0 })),
    );
    setup();
    await screen.findByText("Total Previsto");
    await openAll(user);
    await user.click(screen.getByRole("button", { name: /^Aplicar benefício a Aluno 2$/i }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getAllByText(/Jiu-Jitsu/).length).toBeGreaterThan(0);
    expect(within(dialog).getAllByText(/Aluno 2/).length).toBeGreaterThan(0);
  });

  it("CA17: a 360 px com dados o axe não acusa violação nos dois temas", async () => {
    for (const dark of [false, true]) {
      setDeviceNarrow(true, dark);
      window.innerWidth = 360;
      const { container, unmount } = setup();
      await ready();
      await screen.findByText("Total Previsto");
      expect(screen.queryAllByRole("table")).toHaveLength(0);
      await openAll(userEvent.setup());
      expect(screen.getByText("Aluno 1")).toBeInTheDocument();
      // CA13 da issue 652: aberto, cada aluno segue como cartão a 360 px.
      expect(screen.queryAllByRole("table")).toHaveLength(0);
      expect(await axeViolations(container)).toEqual([]);
      unmount();
    }
  });

  it("cancelar ignora o segundo envio enquanto grava e Esc fecha a janela", async () => {
    const user = userEvent.setup();
    setup();
    await screen.findByText("Total Previsto");
    await openAll(user);
    const hold = gate();
    server.use(
      http.post("/api/v1/students/:id/modalities/:row/next-charge/cancel", async ({ request }) => {
        writes.push({ method: "POST", url: request.url, body: await request.json() });
        await hold.opened;
        return HttpResponse.json({ chargeId: "c1", referenceMonth: "2099-12-01" });
      }),
    );
    await user.click(screen.getByRole("button", { name: /^Cancelar mensalidade de Aluno 3$/i }));
    const dialog = await screen.findByRole("dialog", { name: /^Cancelar Mensalidade$/i });
    await pickReason(user, within(dialog), "OTHER", "Viagem");
    await user.click(within(dialog).getByRole("button", { name: /^Cancelar mensalidade$/i }));
    await waitFor(() => expect(writes).toHaveLength(1));
    fireEvent.submit(dialog.querySelector("form")!);
    hold.release();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(writes).toHaveLength(1);
    await user.click(screen.getByRole("button", { name: /^Cancelar mensalidade de Aluno 2$/i }));
    await screen.findByRole("dialog", { name: /^Cancelar Mensalidade$/i });
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
});
