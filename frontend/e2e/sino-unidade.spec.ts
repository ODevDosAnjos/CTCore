import { expect, test } from "@playwright/test";

// RN-NOT-08 (#783): o sino abre dentro da moldura da gestão e segue a unidade do topo: só a dela e as da organização, sem o nome da unidade (a de 18 anos é da Unidade Norte).
test("@critical Sino na moldura da gestão segue a unidade escolhida no topo", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-11-24T12:00:00") });
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Bem-vindo ao ctcore" })).toBeVisible();
  await expect(page.getByRole("group", { name: "Unidade ativa: Unidade Centro" })).toBeVisible();
  await page.getByRole("button", { name: /^Notificações/ }).click();
  const panel = page.getByRole("dialog", { name: "Notificações" });
  await expect(panel.getByRole("link", { name: /Pagamento recebido/ })).toBeVisible();
  await expect(panel.getByRole("link", { name: /Convite sem aceite/ })).toBeVisible();
  await expect(panel.getByRole("link", { name: /Aluno fez 18 anos/ })).toHaveCount(0);
  await expect(panel.getByText("Unidade Centro")).toHaveCount(0);
});
