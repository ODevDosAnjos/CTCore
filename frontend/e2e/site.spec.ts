import { expect, test } from "@playwright/test";

// Item 168: o site pré-renderizado (servido em /site/<página> no desenvolvimento), dentro do próprio HTML, sem o app.
test("@critical Preços do site mostra os valores e Criar minha academia leva a /cadastro", async ({ page }) => {
  await page.goto("/site/precos");
  await expect(page).toHaveTitle("Preços · ctcore");
  await expect(page.getByRole("heading", { name: "Preços", level: 1 })).toBeVisible();
  await expect(page.getByText("R$ 150,00")).toBeVisible();
  await expect(page.getByText("R$ 50,00")).toBeVisible();
  await page.getByRole("link", { name: "Criar minha academia" }).first().click();
  await expect(page).toHaveURL(/\/cadastro$/);
});
