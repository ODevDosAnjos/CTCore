import type { Page } from "@playwright/test";
import { expect, test } from "@playwright/test";

// RF-INI-02: Início do Administrador dentro da moldura. Relógio fixo na segunda-feira 23/11/2026, dia em que o simulado tem a aula de Jiu-Jitsu Adulto.
async function login(page: Page) {
  await page.clock.install({ time: new Date("2026-11-23T12:00:00") });
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("admin@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: /^Olá/, level: 1 })).toBeVisible();
}

test("@critical Início do Administrador: resumo na moldura, Em atraso abre os atrasados e Avisar turma abre o comunicado", async ({ page }) => {
  await login(page);
  // RNF-56: dentro da moldura da gestão.
  await expect(page.getByRole("navigation", { name: "Menu Principal" })).toBeVisible();
  await expect(page.getByText("Bem-vindo ao ctcore")).toHaveCount(0);
  for (const label of ["Alunos Ativos", "Recebido no Mês", "Em Atraso"]) await expect(page.getByText(label, { exact: true })).toBeVisible();
  const lessons = page.getByRole("region", { name: "Aulas de Hoje" });
  await expect(lessons.getByText("Jiu-Jitsu Adulto")).toBeVisible();

  await lessons.getByRole("button", { name: "Avisar Turma" }).first().click();
  await expect(page.getByRole("dialog", { name: "Avisar Turma" })).toBeVisible();
  await page.keyboard.press("Escape");

  await page.getByRole("link", { name: /cobranças$/ }).click();
  await expect(page).toHaveURL(/\/cobrancas\/atrasados$/);
  await expect(page.getByRole("navigation", { name: "Menu Principal" })).toBeVisible();
});

for (const width of [360, 1440]) {
  test(`Início do Administrador a ${width} px não rola para o lado`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await login(page);
    await expect(page.getByRole("region", { name: "Aulas de Hoje" })).toBeVisible();
    expect(await page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")).toBe(true);
  });
}
