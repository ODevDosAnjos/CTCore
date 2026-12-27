import { expect, test, type Page } from "@playwright/test";

async function login(page: Page, email: string) {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
}

// RF-ACE-05, RN-ACE-03: vários vínculos abrem a página de escolha; escolher leva a "/"; o botão reabre; um vínculo só não abre.
test("@critical escolha de organização e área", async ({ page }) => {
  await login(page, "varios@exemplo.com");
  const title = page.getByRole("heading", { name: "Onde você quer entrar?" });
  await expect(title).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(title).toBeVisible();
  await expect(page.getByRole("button", { name: "Sair" })).toBeVisible();

  await page.getByRole("button", { name: /Academia Beta Gestão · Professor/ }).click();
  await expect(title).toBeHidden();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { name: /Bem-vindo ao ctcore|^Olá/ })).toBeVisible();

  await page.getByRole("button", { name: /Menu da conta/i }).click();
  await page.getByRole("menuitem", { name: "Trocar Academia ou Área" }).click();
  await expect(title).toBeVisible();
  await expect(page.getByRole("button", { name: /Academia Beta Gestão/ })).toHaveAttribute("aria-current", "true");
  await page.keyboard.press("Escape");
  await expect(title).toBeHidden();
});

test("@critical um vínculo só não abre a página de escolha", async ({ page }) => {
  await login(page, "ana@exemplo.com");
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Onde você quer entrar?" })).toHaveCount(0);
  await page.getByRole("button", { name: /Menu da conta/i }).click();
  await expect(page.getByRole("menuitem", { name: "Minha Conta" })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Trocar Academia ou Área" })).toHaveCount(0);
});
