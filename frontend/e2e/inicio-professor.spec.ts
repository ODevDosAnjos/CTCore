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

test("@critical Início do Professor: próxima aula e semana na moldura, com alunos, substituição e atalho para a aula", async ({ page }) => {
  await login(page);
  // RNF-56, issue 789: dentro da moldura do portal, sem o menu lateral da gestão.
  await expect(page.getByRole("navigation", { name: "Portal" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Menu Principal" })).toHaveCount(0);
  await expect(page.getByText("Bem-vindo ao ctcore")).toHaveCount(0);
  const next = page.getByRole("region", { name: "Sua Próxima Aula" });
  await expect(next.getByText("Jiu-Jitsu Adulto")).toBeVisible();
  await expect(next.getByText("Ana Souza")).toBeVisible();
  const week = page.getByRole("region", { name: "Sua Semana" });
  const substitution = week.getByRole("listitem").filter({ hasText: "Substituição" });
  await expect(substitution).toContainText("Amanhã");
  await expect(substitution.getByRole("link")).toHaveCount(0);

  await next.getByRole("link", { name: "Abrir a Aula" }).click();
  // O painel da aula abre num diálogo modal; com ele aberto o fundo sai da árvore de acessibilidade, então só URL e diálogo.
  await expect(page).toHaveURL(/\/agenda\/aulas\/.+/);
  await expect(page.getByRole("dialog", { name: /Jiu-Jitsu Adulto/ })).toBeVisible();
});

for (const width of [360, 1440]) {
  test(`Início do Professor a ${width} px não rola para o lado`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await login(page);
    await expect(page.getByRole("region", { name: "Sua Próxima Aula", exact: true })).toBeVisible();
    expect(await page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")).toBe(true);
  });
}
