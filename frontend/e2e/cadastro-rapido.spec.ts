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
