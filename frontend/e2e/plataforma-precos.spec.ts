import { createRequire } from "node:module";
import { expect, test, type Page } from "@playwright/test";

const axePath = createRequire(import.meta.url).resolve("axe-core/axe.min.js");
const violations = async (page: Page) => {
  await page.addScriptTag({ path: axePath });
  return page.evaluate(async () => (await (globalThis as unknown as { axe: { run: () => Promise<{ violations: unknown[] }> } }).axe.run()).violations);
};
const open = (page: Page, path: string) => page.evaluate(`history.pushState({}, "", ${JSON.stringify(path)}); dispatchEvent(new PopStateEvent("popstate"))`);

async function login(page: Page) {
  await page.clock.install({ time: new Date("2026-06-15T15:00:00Z") });
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("plataforma@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.getByLabel("Código").fill("123456");
  await expect(page).toHaveURL(/\/plataforma$/);
}

// RF-PNL-06 (RNF-56): o Dono abre Preços pelo menu, dentro da moldura, programa e cancela.
test("@critical plataforma: Preços abre na moldura; o Dono programa e cancela", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await login(page);
  const menu = page.getByRole("navigation", { name: "Menu Principal" });
  await menu.getByRole("link", { name: "Preços" }).click();
  await expect(page).toHaveURL(/\/plataforma\/precos$/);
  await expect(page.getByRole("heading", { name: "Plataforma › Preços", level: 1 })).toBeVisible();
  await expect(menu.getByRole("link", { name: "Preços" })).toHaveAttribute("aria-current", "page");

  await page.getByRole("button", { name: "Programar novo preço" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel(/^Base/).fill("20000");
  await dialog.getByLabel(/^Vaga/).fill("6000");
  await dialog.getByLabel(/^Início/).fill("2026-07-20");
  await dialog.getByRole("button", { name: "Programar" }).click();
  await expect(page.getByText("Preço programado.", { exact: true })).toBeVisible();
  const next = page.getByRole("region", { name: "Programado" });
  await expect(next).toContainText("20/07/2026");
  await expect(page.getByRole("button", { name: "Programar novo preço" })).toBeHidden();

  await next.getByRole("button", { name: "Cancelar preço programado" }).click();
  await page.getByRole("button", { name: "Sim, Cancelar" }).click();
  await expect(page.getByText("Preço programado cancelado.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Programar novo preço" })).toBeVisible();
});

for (const scheme of ["light", "dark"] as const) {
  test(`@critical plataforma: Preços a 360 px sem rolagem lateral e sem violações no axe (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.setViewportSize({ width: 360, height: 740 });
    await login(page);
    await open(page, "/plataforma/precos");
    await expect(page.getByRole("heading", { name: "Plataforma › Preços", level: 1 })).toBeVisible();
    await expect(page.getByText("Preço de lançamento")).toBeVisible();
    expect(await violations(page)).toEqual([]);
    expect(await page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")).toBe(true);
    await page.getByRole("button", { name: "Programar novo preço" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    expect(await violations(page)).toEqual([]);
  });
}
