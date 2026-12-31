import { expect, test } from "@playwright/test";

// RF-MAT-06 (issue 796): três alunos pela grade e a lista filtrada pelo selo "Cadastro incompleto".
test("@critical Coordenador cadastra três alunos pela grade e os vê na lista com o selo", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-04T15:00:00-03:00") });
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  // O link recarregaria a página e a sessão simulada se perderia: navega pelo histórico.
  await page.evaluate(`history.pushState({}, "", "/alunos"); dispatchEvent(new PopStateEvent("popstate"))`);
  await page.getByRole("link", { name: "Cadastro rápido" }).click();
  await expect(page.getByRole("heading", { name: "Cadastro Rápido", level: 1 })).toBeVisible();

  const names = ["Grade Um", "Grade Dois", "Grade Três"];
  for (const [i, name] of names.entries()) {
    const row = i + 1;
    await page.getByLabel(`Nome da linha ${row}`).fill(name);
    await page.getByLabel(`Nascimento da linha ${row}`).fill("05/03/1990");
    await page.getByLabel(`Telefone da linha ${row}`).fill("92991234567");
    if (i < names.length - 1) await page.getByLabel(`Modalidade da linha ${row}`).press("Enter");
  }
  await page.getByLabel("Nome da linha 1").click(); // sai da última linha: a conferência roda
  await expect(page.getByRole("button", { name: "Salvar 3 alunos" })).toBeEnabled();
  await page.getByRole("button", { name: "Salvar 3 alunos" }).click();

  await expect(page).toHaveURL(/\/alunos\?seal=INCOMPLETE_REGISTRATION/);
  await expect(page.getByText("3 alunos cadastrados")).toBeVisible();
  for (const name of names) await expect(page.getByText(name)).toBeVisible();
  await expect(page.getByText("Cadastro incompleto").first()).toBeVisible();
});

// RN-MAT-26 (issue 1270): um aluno que já treina e um novo, com o resumo antes de salvar.
test("Coordenador cadastra um aluno que já treina e um novo, e confere o que vai nascer antes de salvar", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-04T15:00:00-03:00") });
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  await page.evaluate(async () => {
    const unit = "00000000-0000-0000-0000-000000000021";
    const modality = "00000000-0000-0000-0000-000000000103";
    for (const [path, body] of [[`/modalities/${modality}/activation`, { active: true }], [`/units/${unit}/modalities/${modality}`, { offered: true }]] as const) {
      const r = await fetch(`/api/v1${path}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      if (!r.ok) throw new Error(`${path}: ${r.status}`);
    }
  });
  await page.evaluate(`history.pushState({}, "", "/alunos/cadastro-rapido"); dispatchEvent(new PopStateEvent("popstate"))`);
  await expect(page.getByRole("navigation", { name: "Menu Principal" })).toBeVisible(); // dentro da moldura

  for (const [i, name] of ["Aluno Antigo", "Aluno Novo"].entries()) {
    const row = i + 1;
    if (i > 0) await page.getByRole("button", { name: "Adicionar Linha" }).click();
    await page.getByLabel(`Nome da linha ${row}`).fill(name);
    await page.getByLabel(`Nascimento da linha ${row}`).fill("05/03/1990");
    await page.getByLabel(`Modalidade da linha ${row}`).selectOption({ label: "Jiu-Jitsu" });
    await page.getByLabel(`Turma da linha ${row}`).selectOption({ index: 1 });
    await page.getByLabel(`Plano da linha ${row}`).selectOption({ label: "Jiu-Jitsu Livre" });
  }
  await expect(page.getByLabel("Já Treina Aqui da linha 1")).toHaveValue("");
  await page.getByLabel("Próximo Vencimento da linha 1").fill("15/12/2026");
  await page.getByLabel("Já Treina Aqui da linha 2").selectOption("no");
  await page.getByRole("button", { name: "Salvar 2 alunos" }).click();

  const dialog = page.getByRole("dialog", { name: "Confirmar Cadastro" });
  await expect(dialog).toContainText("Vão nascer 2 cobranças");
  await expect(dialog).toContainText("Aluno Antigo");
  await expect(dialog).toContainText("com vencimento em 15/12/2026");
  await dialog.getByRole("button", { name: "Sim, salvar 2 alunos" }).click();
  await expect(page).toHaveURL(/\/alunos\?seal=INCOMPLETE_REGISTRATION/);
  await expect(page.getByText("2 alunos cadastrados")).toBeVisible();
});
