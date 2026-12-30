import { expect, test } from "@playwright/test";

// Issue 1286 (RN-ACE-30): entrar com um código por e-mail. O código válido do servidor simulado é 123456.
test("@critical o aluno entra com o código e cai na moldura do portal", async ({ page }) => {
  await page.goto("/entrar");
  await page.getByRole("link", { name: "Entrar com um Código" }).click();
  await expect(page).toHaveURL(/\/entrar\/codigo$/);
  await page.getByLabel("E-mail").fill("aluno@exemplo.com");
  await page.getByRole("button", { name: "Enviar Código" }).click();
  await expect(page.getByLabel("Código do E-mail")).toBeFocused();
  await page.getByLabel("Código do E-mail").fill("123456");
  await expect(page.getByRole("navigation", { name: "Portal" }).getByRole("link", { name: "Agenda" })).toBeVisible();
  await expect(page).not.toHaveURL(/\/entrar/);
});

test("@critical sessão vencida: o código por cima da tela devolve à mesma tela", async ({ page }) => {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("aluno@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  const tabs = page.getByRole("navigation", { name: "Portal" });
  await expect(tabs.getByRole("link", { name: "Agenda" })).toBeVisible();
  await page.waitForLoadState("networkidle"); // um pedido da tela ainda em andamento descobriria a sessão vencida antes da troca
  // o servidor simulado vive na página: encerrar a sessão por fora da tela é o mesmo que ela vencer
  await page.evaluate('fetch("/api/v1/auth/logout", { method: "POST" })');
  await tabs.getByRole("link", { name: "Agenda" }).click();
  const box = page.getByRole("dialog", { name: "Sua Sessão Venceu" });
  await box.getByRole("button", { name: "Entrar com um Código" }).click();
  await expect(box.getByLabel("E-mail")).toHaveValue("aluno@exemplo.com");
  await box.getByRole("button", { name: "Enviar Código" }).click();
  await box.getByLabel("Código do E-mail").fill("123456");
  await expect(box).toHaveCount(0);
  await expect(page).toHaveURL(/\/portal\/agenda$/);
});
