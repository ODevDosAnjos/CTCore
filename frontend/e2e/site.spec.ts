import { expect, test } from "@playwright/test";

// Item 168: o site pré-renderizado (servido em /site/<página> no desenvolvimento), dentro do próprio HTML, sem o app.
// Issue 1146 (RN-SIT-03): o preço vem do servidor; aqui sem back-end, a rota é simulada com valores diferentes do preço de lançamento.
const rota = "**/api/v1/public/prices";
const preco = { baseCents: 20000, seatCents: 6000 };

test("@critical Preços do site mostra o preço do servidor e Criar minha academia leva a /cadastro", async ({ page }) => {
  await page.route(rota, (r) => r.fulfill({ json: preco }));
  await page.goto("/site/precos");
  await expect(page).toHaveTitle("Preços · ctcore");
  await expect(page.getByRole("heading", { name: "Preços", level: 1 })).toBeVisible();
  await expect(page.getByText(/R\$\s200,00/)).toBeVisible();
  await expect(page.getByText(/R\$\s60,00/)).toBeVisible();
  await page.getByRole("link", { name: "Criar minha academia" }).first().click();
  await expect(page).toHaveURL(/\/cadastro$/);
});

test("Preços do site sem resposta não mostra valor e se recupera com Tentar de novo", async ({ page }) => {
  let fora = true;
  await page.route(rota, (r) => r.fulfill(fora ? { status: 503 } : { json: preco }));
  await page.goto("/site/precos");
  await expect(page.getByRole("alert")).toContainText("Não foi possível carregar os preços agora.");
  await expect(page.getByText("Preço indisponível no momento")).toHaveCount(2);
  await expect(page.getByText(/R\$\s*\d/)).toHaveCount(0);
  fora = false;
  await page.getByRole("button", { name: "Tentar de novo" }).click();
  await expect(page.getByText(/R\$\s200,00/)).toBeVisible();
  await expect(page.getByRole("alert")).toBeHidden();
});
