import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { App } from "@/App";
import { SessionProvider, type SessionView } from "@/features/auth/SessionProvider";
import { queryClient } from "@/lib/queryClient";
import { mockPermissions } from "@/mocks/permissions";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { currentLocation, LocationProbe } from "@/test/location";
import { ThemeProvider } from "@/theme/ThemeProvider";

const session = (role: string): SessionView => ({
  account: { id: "a", email: "x@x.com", name: "X" },
  links: [{ id: "l1", organizationId: "o", organizationName: "Alfa", role, unitIds: [] }],
  activeLinkId: "l1",
  twoFactor: { enabled: false, required: false },
});

let sent: { dryRun: boolean; rows: unknown[]; confirmedCharges?: { count: number; totalCents: number } }[];

/** Como o servidor: a linha com matrícula traz o que criaria; quem já treina paga depois, o novo paga agora. */
const checksOf = (rows: unknown[]) =>
  (rows as { modalityId?: string; alreadyTraining?: boolean }[]).map((r, index) => {
    const charge = r.alreadyTraining
      ? { type: "MONTHLY", unitId: "u1", modalityId: "m1", dueOn: "2026-11-12", bornOn: "2026-11-02", proratedDays: 22, amountCents: 27733 }
      : { type: "MONTHLY", unitId: "u1", modalityId: "m1", dueOn: "2026-10-21", bornOn: null, proratedDays: 0, amountCents: 16000 };
    return { index, errors: [], ...(r.modalityId ? { forecast: { count: 1, totalCents: charge.amountCents, charges: [charge] } } : {}) };
  });
/** Os textos com dinheiro têm espaço inseparável. */
const clean = (s: string | null) => (s ?? "").replace(/\s/g, " ");

function setup(role = "COORDINATOR", unit: { id: string; name: string } | null = { id: "u1", name: "Centro" }) {
  sent = [];
  queryClient.clear();
  localStorage.clear();
  server.use(
    http.get("/api/v1/auth/session", () => HttpResponse.json(session(role))),
    http.get("/api/v1/permissions", () => HttpResponse.json({ permissions: mockPermissions(role) })),
    http.get("/api/v1/units/current", () => (unit ? HttpResponse.json({ ...unit, coverUrl: null, paymentAccount: null }) : new HttpResponse(null, { status: 404 }))),
    http.get("/api/v1/units/u1/modalities", () => HttpResponse.json({ items: [{ id: "m1", name: "Jiu-Jitsu", offered: true }] })),
    http.get("/api/v1/classes", () => HttpResponse.json({ items: [{ id: "k1", name: "Adulto", ageRange: null }], page: 1, size: 100, total: 1 })),
    http.get("/api/v1/plans", () => HttpResponse.json({ items: [{ id: "p1", name: "Livre" }], page: 1, size: 100, total: 1 })),
    http.get("/api/v1/students", () => HttpResponse.json({ items: [], page: 1, size: 25, total: 0, counts: { active: 0, former: 0, overdue: 0 } })),
    http.post("/api/v1/students/quick-registration", async ({ request }) => {
      const body = (await request.json()) as (typeof sent)[number];
      sent.push(body);
      return body.dryRun
        ? HttpResponse.json({ rows: checksOf(body.rows) })
        : HttpResponse.json({ created: body.rows.length, students: body.rows.map((_, i) => ({ id: `n${i}`, name: `Aluno ${i}` })) }, { status: 201 });
    }),
  );
  return render(
    <ThemeProvider>
      <MemoryRouter initialEntries={["/alunos/cadastro-rapido"]}>
        <LocationProbe />
        <SessionProvider>
          <App />
        </SessionProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
}

const cell = (column: string, row: number) => screen.findByRole("textbox", { name: `${column} da linha ${row}` });

describe("cadastro rápido em grade (RF-MAT-06)", () => {
  it("CA12 e CA14: cola 50 linhas, corrige o erro, salva uma vez e vai para a lista filtrada pelo selo", async () => {
    const user = userEvent.setup();
    setup();
    const lines = Array.from({ length: 50 }, (_, i) => `Aluno ${String.fromCharCode(65 + (i % 26))}${i}\t05/03/1990\t${i === 2 ? "123" : "92991234567"}`);
    lines[49] += "\t\t\t\tJiu-Jitsu\tAdulto\tLivre\t\t20/10/2026";
    await user.click(await cell("Nome", 1));
    await user.paste(lines.join("\n"));
    await waitFor(() => expect(screen.getAllByRole("row", { name: /^Linha / })).toHaveLength(50));
    expect(await screen.findByText("Telefone com DDD inválido")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Salvar 50 alunos" })).toBeDisabled();

    const phone = await cell("Telefone", 3);
    await user.clear(phone);
    await user.type(phone, "92991234567");
    await user.tab();
    const save = screen.getByRole("button", { name: "Salvar 50 alunos" });
    await waitFor(() => expect(save).toBeEnabled());
    await user.click(save);
    await user.click(await screen.findByRole("button", { name: "Sim, salvar 50 alunos" }));

    await waitFor(() => expect(currentLocation().pathname).toBe("/alunos"));
    expect(currentLocation().search).toBe("?seal=INCOMPLETE_REGISTRATION");
    expect(await screen.findByText("50 alunos cadastrados")).toBeInTheDocument();
    const saves = sent.filter((s) => !s.dryRun);
    expect(saves).toHaveLength(1);
    expect(saves[0].rows).toHaveLength(50);
    expect(saves[0].rows[49]).toMatchObject({ modalityId: "m1", classId: "k1", planId: "p1", alreadyTraining: true, nextDueOn: "2026-10-20" });
    expect(saves[0].confirmedCharges).toEqual({ count: 1, totalCents: 27733 });
  });

  it("CA12: Enter na última célula cria a linha seguinte com o foco no nome", async () => {
    const user = userEvent.setup();
    setup();
    const modality = await screen.findByRole("combobox", { name: "Modalidade da linha 1" });
    modality.focus();
    await user.keyboard("{Enter}");
    expect(await cell("Nome", 2)).toHaveFocus();
  });

  it("CA13: o erro só aparece ao sair do campo; responsável fica desabilitado para adulto", async () => {
    const user = userEvent.setup();
    setup();
    const name = await cell("Nome", 1);
    await user.type(name, "A");
    expect(screen.queryByText("De 2 a 80 caracteres")).not.toBeInTheDocument();
    await user.tab();
    expect(await screen.findByText("De 2 a 80 caracteres")).toBeInTheDocument();
    await user.type(name, "na");
    await waitFor(() => expect(screen.queryByText("De 2 a 80 caracteres")).not.toBeInTheDocument());
    await user.type(await cell("Nascimento", 1), "05031990");
    expect(await cell("Responsável", 1)).toBeDisabled();
    await user.clear(await cell("Nascimento", 1));
    await user.type(await cell("Nascimento", 1), "05032015");
    expect(await cell("Responsável", 1)).toBeEnabled();
  });

  it("CA8: duplicidade só segue com 'É outra pessoa'", async () => {
    const user = userEvent.setup();
    setup();
    server.use(
      http.post("/api/v1/students/quick-registration", async ({ request }) => {
        const body = (await request.json()) as { dryRun: boolean; rows: { confirmDuplicate?: boolean }[] };
        sent.push(body);
        return HttpResponse.json({ rows: body.rows.map((_, index) => ({ index, errors: [], duplicate: { id: "x", name: "Ana Souza", photoUrl: null } })) });
      }),
    );
    await user.type(await cell("Nome", 1), "Ana Souza");
    await user.type(await cell("Nascimento", 1), "05031990");
    await user.click(document.body);
    expect(await screen.findByText(/Já existe um aluno com este nome e nascimento/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Salvar 1 aluno" })).toBeDisabled();
    await user.click(screen.getByRole("checkbox", { name: "É outra pessoa" }));
    expect(screen.getByRole("button", { name: "Salvar 1 aluno" })).toBeEnabled();
  });

  it("#1200 CA20: salvar direto da linha espera a conferência dela terminar antes de gravar", async () => {
    const user = userEvent.setup();
    setup();
    let release = () => {};
    const held = new Promise<void>((done) => (release = done));
    const calls: string[] = [];
    server.use(
      http.post("/api/v1/students/quick-registration", async ({ request }) => {
        const body = (await request.json()) as { dryRun: boolean; rows: unknown[] };
        calls.push(body.dryRun ? "conferência" : "gravação");
        if (!body.dryRun) return HttpResponse.json({ created: 1, students: [{ id: "n0", name: "Ana Souza" }] }, { status: 201 });
        await held;
        return HttpResponse.json({ rows: [{ index: 0, errors: [] }] });
      }),
    );
    await user.type(await cell("Nome", 1), "Ana Souza");
    await user.type(await cell("Nascimento", 1), "05031990");
    await user.click(await screen.findByRole("button", { name: "Salvar 1 aluno" }));
    await waitFor(() => expect(calls).toEqual(["conferência"]));
    await waitFor(() => expect(screen.getByRole("button", { name: "Salvar 1 aluno" })).toBeDisabled());
    expect(calls).toEqual(["conferência"]);
    release();
    await waitFor(() => expect(currentLocation().pathname).toBe("/alunos"));
    expect(calls).toEqual(["conferência", "gravação"]);
  });

  it("CA14: erro do servidor mantém as linhas e marca a que falhou", async () => {
    const user = userEvent.setup();
    setup();
    server.use(
      http.post("/api/v1/students/quick-registration", async ({ request }) => {
        const body = (await request.json()) as { dryRun: boolean; rows: unknown[] };
        if (body.dryRun) return HttpResponse.json({ rows: body.rows.map((_, index) => ({ index, errors: [] })) });
        return HttpResponse.json({ code: "UNPROCESSABLE", message: "Regra de negócio recusa o pedido.", fields: [{ field: "rows[0].email", message: "e-mail já usado" }] }, { status: 422 });
      }),
    );
    await user.type(await cell("Nome", 1), "Ana Souza");
    await user.type(await cell("Nascimento", 1), "05031990");
    await user.click(document.body);
    await user.click(await screen.findByRole("button", { name: "Salvar 1 aluno" }));
    expect(await screen.findByText("E-mail já usado.")).toBeInTheDocument();
    expect(await cell("Nome", 1)).toHaveValue("Ana Souza");
    expect(currentLocation().pathname).toBe("/alunos/cadastro-rapido");
  });

  const adultsOnly = () => server.use(http.get("/api/v1/classes", () => HttpResponse.json({ items: [{ id: "k1", name: "Adulto", ageRange: { name: "Adulto", minAge: 18, maxAge: null } }], page: 1, size: 100, total: 1 })));
  const ACCEPT = "Confirmo a entrada fora da faixa etária";

  it("#1281: criança em turma de adulto avisa na célula da turma, a opção segue escolhível e só salva com a marca", async () => {
    const user = userEvent.setup();
    setup();
    adultsOnly();
    await user.click(await cell("Nome", 1));
    await user.paste("Bia Lima\t05/03/2016\t\t\tPaula Lima\t92991234567\tJiu-Jitsu\tAdulto\tLivre\tNão");
    expect(await screen.findByText(/^Fora da faixa etária da turma: \d+ anos, faixa 18 ou mais$/)).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Adulto" })).toBeEnabled();
    const save = screen.getByRole("button", { name: "Salvar 1 aluno" });
    expect(save).toBeDisabled();
    await user.click(screen.getByRole("checkbox", { name: ACCEPT }));
    await waitFor(() => expect(save).toBeEnabled());
    await user.click(save);
    await user.click(await screen.findByRole("button", { name: "Sim, salvar 1 aluno" }));
    await waitFor(() => expect(sent.filter((s) => !s.dryRun)).toHaveLength(1));
    expect(sent.find((s) => !s.dryRun)!.rows[0]).toMatchObject({ classId: "k1", ageConfirmation: { classId: "k1", minAge: 18, maxAge: null } });
  });

  it("#1281: recusa por faixa etária na gravação não vira erro da célula; a conferência traz o aviso do servidor", async () => {
    const user = userEvent.setup();
    setup();
    let refused = false;
    server.use(
      http.post("/api/v1/students/quick-registration", async ({ request }) => {
        const body = (await request.json()) as { dryRun: boolean };
        if (!body.dryRun) {
          refused = true;
          return HttpResponse.json({ code: "AGE_RANGE_NOT_CONFIRMED", message: "x", fields: [{ field: "rows[0].classId", message: "Fora da faixa etária da turma: 17 anos, faixa 18 ou mais" }] }, { status: 409 });
        }
        const warning = { classId: "k1", studentAge: 17, minAge: 18, maxAge: null };
        return HttpResponse.json({ rows: [{ index: 0, errors: [], ...(refused ? { ageWarning: warning } : {}) }] });
      }),
    );
    await user.click(await cell("Nome", 1));
    await user.paste("Ana Souza\t05/03/1990\t\t\t\t\tJiu-Jitsu\tAdulto\tLivre\tNão");
    const save = screen.getByRole("button", { name: "Salvar 1 aluno" });
    await waitFor(() => expect(save).toBeEnabled());
    await user.click(save);
    await user.click(await screen.findByRole("button", { name: "Sim, salvar 1 aluno" }));
    expect(await screen.findByText("Fora da faixa etária da turma: 17 anos, faixa 18 ou mais")).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Turma da linha 1" })).not.toHaveAttribute("aria-invalid");
    expect(screen.getByRole("checkbox", { name: ACCEPT })).not.toBeChecked();
    expect(save).toBeDisabled();
    expect(currentLocation().pathname).toBe("/alunos/cadastro-rapido");
  });

  const TWO = "Ana Souza\t05/03/1990\t\t\t\t\tJiu-Jitsu\tAdulto\tLivre\t\t20/10/2026\nBia Lima\t05/03/1991\t\t\t\t\tJiu-Jitsu\tAdulto\tLivre\tNão\nCaio Reis\t05/03/1992";

  it.each([false, true])("RN-MAT-26: antes de salvar, a janela diz quantas cobranças, para quem e o total; Não volta sem gravar (tema escuro: %s)", async (dark) => {
    setDevicePrefersDark(dark);
    const user = userEvent.setup();
    setup();
    await user.click(await cell("Nome", 1));
    await user.paste(TWO);
    expect(screen.getByRole("combobox", { name: "Já Treina Aqui da linha 1" })).toHaveDisplayValue("Sim");
    expect(screen.getByRole("combobox", { name: "Já Treina Aqui da linha 2" })).toHaveDisplayValue("Não");
    expect(await cell("Próximo Vencimento", 2)).toBeDisabled();
    expect(screen.getByRole("combobox", { name: "Já Treina Aqui da linha 3" })).toBeDisabled();
    const save = screen.getByRole("button", { name: "Salvar 3 alunos" });
    await waitFor(() => expect(save).toBeEnabled());
    await user.click(save);

    const dialog = await screen.findByRole("dialog", { name: "Confirmar Cadastro" });
    const texts = Array.from(dialog.querySelectorAll("p, li"), (e) => clean(e.textContent));
    expect(texts).toEqual(
      expect.arrayContaining([
        "Vão nascer 2 cobranças, total R$ 437,33.",
        "Agora: 1 cobrança, R$ 160,00.",
        "Depois, na data de cada uma: 1 cobrança, R$ 277,33.",
        "Linha 1 · Ana Souza: R$ 277,33 com vencimento em 12/11/2026",
        "Linha 2 · Bia Lima: R$ 160,00 agora",
      ]),
    );
    expect(await axeViolations(document.body)).toEqual([]);
    await user.click(within(dialog).getByRole("button", { name: "Não" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(sent.filter((s) => !s.dryRun)).toHaveLength(0);
    expect(await cell("Nome", 1)).toHaveValue("Ana Souza");
  });

  it("RN-MAT-26: sem o vencimento a linha que já treina não salva; Enter no vencimento cria a próxima linha", async () => {
    const user = userEvent.setup();
    setup();
    await user.click(await cell("Nome", 1));
    await user.paste("Ana Souza\t05/03/1990\t\t\t\t\tJiu-Jitsu\tAdulto\tLivre");
    expect(await screen.findByText("Informe o próximo vencimento")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Salvar 1 aluno" })).toBeDisabled();
    const due = await cell("Próximo Vencimento", 1);
    await user.type(due, "20102026");
    expect(due).toHaveValue("20/10/2026");
    await user.tab();
    await waitFor(() => expect(screen.getByRole("button", { name: "Salvar 1 aluno" })).toBeEnabled());
    due.focus();
    await user.keyboard("{Enter}");
    expect(await cell("Nome", 2)).toHaveFocus();
  });

  it("RN-MAT-26: se os números mudam, a janela segue aberta com os novos, avisa e só grava com eles", async () => {
    const user = userEvent.setup();
    setup();
    let changed = false;
    server.use(
      http.post("/api/v1/students/quick-registration", async ({ request }) => {
        const body = (await request.json()) as (typeof sent)[number];
        sent.push(body);
        if (body.dryRun) {
          const rows = checksOf(body.rows);
          if (changed) rows[0].forecast = { count: 0, totalCents: 0, charges: [] };
          return HttpResponse.json({ rows });
        }
        if (changed) return HttpResponse.json({ created: 1, students: [{ id: "n0", name: "Ana Souza" }] }, { status: 201 });
        changed = true;
        return HttpResponse.json({ code: "CHARGES_NOT_CONFIRMED", message: "x", fields: [{ field: "confirmedCharges", message: "confira de novo" }] }, { status: 409 });
      }),
    );
    await user.click(await cell("Nome", 1));
    await user.paste("Ana Souza\t05/03/1990\t\t\t\t\tJiu-Jitsu\tAdulto\tLivre\tSim\t20/10/2026");
    const save = screen.getByRole("button", { name: "Salvar 1 aluno" });
    await waitFor(() => expect(save).toBeEnabled());
    await user.click(save);
    await user.click(await screen.findByRole("button", { name: "Sim, salvar 1 aluno" }));
    expect(await screen.findByText("As cobranças que vão nascer mudaram. Confira de novo.")).toBeInTheDocument();
    expect(screen.getByText("Nenhuma cobrança vai nascer.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Sim, salvar 1 aluno" }));
    await waitFor(() => expect(currentLocation().pathname).toBe("/alunos"));
    expect(sent.filter((s) => !s.dryRun).map((s) => s.confirmedCharges)).toEqual([{ count: 1, totalCents: 27733 }, { count: 0, totalCents: 0 }]);
  });

  it("CA15: sem unidade ao alcance fica sem acesso; a grade não aparece", async () => {
    setup("COORDINATOR", null);
    expect(await screen.findByText("Você Não Tem Acesso")).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it.each([false, true])("CA15: a grade passa no axe (tema escuro: %s)", async (dark) => {
    setDevicePrefersDark(dark);
    setup();
    await cell("Nome", 1);
    expect(await axeViolations(document.body)).toEqual([]);
  });

  it("CA15: Professor não vê a grade", async () => {
    setup("TEACHER");
    await waitFor(() => expect(screen.queryByRole("table")).not.toBeInTheDocument());
    expect(screen.queryByRole("textbox", { name: "Nome da linha 1" })).not.toBeInTheDocument();
  });
});
