import { expect, test, type Page } from "@playwright/test";

// #896 (RNF-44, RNF-20): botão com estado de clique, e janela/gaveta sem animação com "reduzir movimento".
async function entrar(page: Page) {
  await page.clock.install({ time: new Date("2026-11-24T12:00:00") });
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
}

async function abrirGaveta(page: Page) {
  await page.evaluate(`history.pushState({}, "", "/agenda"); dispatchEvent(new PopStateEvent("popstate"))`);
  await page.getByRole("button", { name: "Próxima Semana" }).click();
  await page.getByRole("link", { name: /Jiu-Jitsu Adulto/ }).first().click();
  await expect(page.getByRole("dialog").getByRole("heading", { name: "Jiu-Jitsu Adulto" })).toBeVisible();
}

const correndo = (page: Page) => page.evaluate<number>(`document.getAnimations().filter((a) => a.playState === "running").length`);

test.describe("sem reduzir movimento", () => {
  test.use({ reducedMotion: "no-preference" });
  test("@critical a gaveta entra animada, dentro da moldura", async ({ page }) => {
    await entrar(page);
    await page.evaluate(`history.pushState({}, "", "/agenda"); dispatchEvent(new PopStateEvent("popstate"))`);
    await page.getByRole("button", { name: "Próxima Semana" }).click();
    await page.getByRole("link", { name: /Jiu-Jitsu Adulto/ }).first().click();
    await expect(page.getByRole("navigation", { name: "Menu Principal" })).toBeVisible();
    await expect.poll(() => page.evaluate<number>("document.getAnimations().length")).toBeGreaterThan(0);
  });
});

test.describe("com reduzir movimento", () => {
  test.use({ reducedMotion: "reduce" });
  test("@critical a gaveta abre e a tela troca sem animação em execução", async ({ page }) => {
    await entrar(page);
    await abrirGaveta(page);
    await expect.poll(() => correndo(page)).toBe(0);
    await page.keyboard.press("Escape");
    await page.evaluate(`history.pushState({}, "", "/alunos"); dispatchEvent(new PopStateEvent("popstate"))`);
    await expect.poll(() => correndo(page)).toBe(0);
  });
});

test("@critical o botão muda ao ser pressionado", async ({ page }) => {
  await page.goto("/entrar");
  const botao = page.getByRole("button", { name: "Entrar" });
  const cor = () => page.evaluate<string>(`getComputedStyle([...document.querySelectorAll("button")].find((b) => b.textContent.trim() === "Entrar")).backgroundColor`);
  await botao.hover();
  const antes = await cor();
  await page.mouse.down();
  await expect.poll(cor).not.toBe(antes);
  await page.mouse.up();
});
