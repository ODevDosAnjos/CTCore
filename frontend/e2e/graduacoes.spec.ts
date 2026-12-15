import { expect, test, type Page } from "@playwright/test";

// A sessão simulada se perde num recarregamento: a troca de endereço é pelo roteador.
async function open(page: Page, path: string) {
  await page.evaluate(`history.pushState({}, "", ${JSON.stringify(path)}); dispatchEvent(new PopStateEvent("popstate"))`);
}

async function login(page: Page, email: string) {
  await page.clock.install({ time: new Date("2026-10-26T12:00:00") });
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
}

// RF-GRA-01 (issue 105)
test("@critical Coordenador abre Graduações pelo menu, vê o resumo e abre a ficha; cabe em 360 px", async ({ page }) => {
  await login(page, "ana@exemplo.com");
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  const nav = page.getByRole("navigation", { name: "Menu Principal" });
  await nav.getByText("Operação", { exact: true }).click();
  await nav.getByRole("link", { name: "Graduações" }).click();
  await expect(page).toHaveURL(/\/graduacao$/);
  await expect(page.getByRole("heading", { name: "Graduações", level: 1 })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Graduações" })).toHaveAttribute("aria-current", "page"); // dentro da moldura
  await expect(page.getByLabel("Totais da lista")).toContainText("Trocas de faixa");
  await expect(page.getByRole("row").filter({ hasText: "João Exemplo" })).toContainText("20/06/2026");

  await page.setViewportSize({ width: 360, height: 760 });
  await expect(page.getByRole("link", { name: "Aluno Adulto Fictício" })).toBeVisible();
  await expect(page.getByRole("table")).toHaveCount(0);
  expect(await page.evaluate("document.documentElement.scrollWidth")).toBeLessThanOrEqual(360);

  await page.getByRole("link", { name: "Aluno Adulto Fictício" }).click();
  await expect(page).toHaveURL(/\/alunos\/[0-9a-f-]+$/);
});

test("@critical Professor que abre /graduacao vai ao Início", async ({ page }) => {
  await login(page, "prof@exemplo.com");
  await expect(page.getByRole("heading", { name: /^Olá/ })).toBeVisible();
  await open(page, "/graduacao");
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { name: "Graduações" })).toHaveCount(0);
});
