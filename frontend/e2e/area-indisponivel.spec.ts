import { expect, test } from "@playwright/test";

// RF-ACE-08: Professor (conta do mock, vínculo Beta) abre /sem-acesso, vê a tela e volta ao Início.
test("@critical área indisponível para o perfil", async ({ page }) => {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("varios@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.getByRole("button", { name: /Academia Beta Gestão · Professor/ }).click();
  await expect(page.getByRole("heading", { name: /Bem-vindo ao ctcore|^Olá/ })).toBeVisible();

  // Navegação sem recarregar: a sessão do mock vive na página.
  await page.evaluate('history.pushState({}, "", "/sem-acesso"); dispatchEvent(new PopStateEvent("popstate"))');
  const title = page.getByRole("heading", { name: "Esta área não está disponível para o seu perfil" });
  await expect(title).toBeFocused();
  // Dentro da moldura do portal (a do Professor, issue 789) e sem rolagem lateral a 360 px.
  await page.setViewportSize({ width: 360, height: 740 });
  expect(await page.evaluate("document.documentElement.scrollWidth <= document.documentElement.clientWidth")).toBe(true);
  await expect(page.getByRole("link", { name: "Ir para o Início" })).toBeVisible();
  await page.setViewportSize({ width: 1280, height: 720 });
  await expect(page.getByRole("navigation", { name: "Portal" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Menu Principal" })).toHaveCount(0);
  await page.getByRole("link", { name: "Ir para o Início" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { name: /Bem-vindo ao ctcore|^Olá/ })).toBeVisible();
});

// Issue 1200 (CA5): a gestão que abre a Agenda ou os Avisos do portal vê a mesma tela, e não um erro.
test("Gestão em endereço do portal vê a área indisponível", async ({ page }) => {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  for (const path of ["/portal/agenda", "/portal/avisos"]) {
    await page.evaluate(`history.pushState({}, "", "${path}"); dispatchEvent(new PopStateEvent("popstate"))`);
    await expect(page.getByRole("heading", { name: "Esta área não está disponível para o seu perfil" })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Menu Principal" })).toBeVisible();
  }
});
