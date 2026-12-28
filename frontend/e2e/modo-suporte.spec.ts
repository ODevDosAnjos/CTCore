import { createRequire } from "node:module";
import { expect, test, type Page } from "@playwright/test";

const axePath = createRequire(import.meta.url).resolve("axe-core/axe.min.js");

// Issue 133 (RN-PNL-02, RN-PNL-03): o Coordenador libera, o suporte entra, altera com motivo e sai, tudo dentro da moldura (RNF-56).
const login = async (page: Page, email: string) => {
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
};
const logout = async (page: Page) => {
  await page.getByRole("button", { name: /Menu da Conta/ }).first().click();
  await page.getByRole("menuitem", { name: /Sair da Conta/ }).click();
  await expect(page).toHaveURL(/\/entrar/);
};
async function axe(page: Page, colorScheme: "light" | "dark") {
  await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
  await page.addScriptTag({ path: axePath });
  expect(await page.evaluate(async () => (await (globalThis as unknown as { axe: { run: () => Promise<{ violations: unknown[] }> } }).axe.run()).violations)).toEqual([]);
}
const go = (page: Page, path: string) => page.evaluate(`history.pushState({}, "", "${path}"); dispatchEvent(new PopStateEvent("popstate"))`);

test("modo suporte: liberar, entrar, alterar com motivo e sair", async ({ page }) => {
  await page.goto("/entrar");
  await login(page, "ana@exemplo.com");
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  await go(page, "/configuracoes/dados-e-seguranca?aba=acesso-suporte");
  await page.getByRole("button", { name: "Liberar por 24 Horas" }).click();
  await page.getByRole("button", { name: "Sim, Liberar" }).click();
  await expect(page.getByText(/Alterações do suporte liberadas até/)).toBeVisible();
  await logout(page);

  await login(page, "plataforma@exemplo.com");
  await page.getByLabel("Código").fill("123456");
  await page.getByRole("navigation", { name: "Menu Principal" }).getByRole("link", { name: "Organizações" }).click();
  await page.getByRole("link", { name: "Team Rocha" }).click();
  await page.getByRole("button", { name: "Entrar em Modo Suporte" }).click();

  const banner = page.getByRole("region", { name: "Modo suporte" });
  await expect(banner).toContainText("Modo suporte · Team Rocha");
  await expect(banner).toContainText("Alterações liberadas até");
  await expect(page.getByRole("navigation", { name: "Menu Principal" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Notificações/ })).toHaveCount(0);

  await go(page, "/configuracoes/dados-e-seguranca?aba=duas-etapas");
  const toggle = page.getByRole("switch", { name: "Exigir Duas Etapas dos Administradores" });
  await toggle.click();
  await page.getByRole("button", { name: "Sim, exigir duas etapas" }).click();
  const reason = page.getByRole("dialog", { name: "Motivo da Alteração" });
  await reason.getByRole("textbox", { name: "Motivo" }).fill("Pedido da academia por telefone");
  await reason.getByRole("button", { name: "Sim, Continuar" }).click();
  await expect(page.getByText("Exigência ligada.")).toBeVisible();
  await expect(toggle).toBeChecked();

  await page.setViewportSize({ width: 360, height: 800 });
  await expect(banner).toBeVisible();
  await axe(page, "light");
  await axe(page, "dark");
  await go(page, "/configuracoes/dados-e-seguranca?aba=acesso-suporte");
  await expect(page.getByText("1 alteração")).toBeVisible();
  await axe(page, "dark");

  await banner.getByRole("button", { name: "Sair do Modo Suporte" }).click();
  await expect(page).toHaveURL(/\/plataforma\/organizacoes\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { name: "Team Rocha", level: 1 })).toBeVisible();
});
