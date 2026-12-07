import type { Page } from "@playwright/test";
import { expect, test } from "@playwright/test";

// RF-INI-03: Início do Professor dentro da moldura. Relógio fixo na segunda-feira 23/11/2026, dia em que o simulado tem a aula de Jiu-Jitsu Adulto.
async function login(page: Page) {
  await page.clock.install({ time: new Date("2026-11-23T12:00:00") });
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("prof@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: /^Olá/, level: 1 })).toBeVisible();
}

test("@critical Início do Professor: Hoje e Amanhã na moldura, com alunos, substituição e atalho para a aula", async ({ page }) => {
  await login(page);
  // RNF-56: dentro da moldura da gestão.
  await expect(page.getByRole("navigation", { name: "Menu principal" })).toBeVisible();
  await expect(page.getByText("Bem-vindo ao ctcore")).toHaveCount(0);
  const today = page.getByRole("region", { name: "Hoje" });
  await expect(today.getByText("Jiu-Jitsu Adulto")).toBeVisible();
  await expect(today.getByText("Ana Souza")).toBeVisible();
  const tomorrow = page.getByRole("region", { name: "Amanhã" });
  await expect(tomorrow.getByText("Substituição")).toBeVisible();
  await expect(tomorrow.getByRole("link", { name: "Abrir a aula" })).toHaveCount(0);

  await today.getByRole("link", { name: "Abrir a aula" }).first().click();
  await expect(page).toHaveURL(/\/agenda\/aulas\/.+/);
  await expect(page.getByRole("navigation", { name: "Menu principal" })).toBeVisible();
});

for (const width of [360, 1440]) {
  test(`Início do Professor a ${width} px não rola para o lado`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await login(page);
    await expect(page.getByRole("region", { name: "Hoje" })).toBeVisible();
    expect(await page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")).toBe(true);
  });
}
