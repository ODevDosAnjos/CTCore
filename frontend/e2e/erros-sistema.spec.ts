import { createRequire } from "node:module";
import { expect, test, type Page } from "@playwright/test";

const axePath = createRequire(import.meta.url).resolve("axe-core/axe.min.js");
const violations = async (page: Page, context = "html") => {
  await page.addScriptTag({ path: axePath });
  return page.evaluate(async (c) => (await (globalThis as unknown as { axe: { run: (c: string) => Promise<{ violations: unknown[] }> } }).axe.run(c)).violations, context);
};
const semRolagem = async (page: Page) => expect(await page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")).toBe(true);

async function login(page: Page) {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  await page.waitForFunction("window.__mswOverride");
}
// Sem recarregar: a sessão simulada e a resposta trocada se perderiam.
const open = (page: Page, path: string) => page.evaluate(`history.pushState({}, "", ${JSON.stringify(path)}); dispatchEvent(new PopStateEvent("popstate"))`);
const override = (page: Page, status: number, body: unknown) =>
  page.evaluate(`window.__mswOverride({ method: "get", path: "/agenda", status: ${status}, body: ${JSON.stringify(body)} })`);
const reset = (page: Page) => page.evaluate("window.__mswReset()");

// RNF-61, nível 5 (issue 1010): tela que quebra e servidor fora, com volta.
for (const scheme of ["light", "dark"] as const) {
  test(`@critical tela que quebra mostra o código e volta (${scheme}, 360 px)`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.setViewportSize({ width: 360, height: 800 });
    await login(page);
    await override(page, 200, {}); // resposta sem o formato esperado: a tela quebra ao desenhar
    await open(page, "/agenda");
    await expect(page.getByRole("heading", { name: "Esta Tela Parou de Funcionar" })).toBeVisible();
    await expect(page.getByText("5f0c2a9e")).toBeVisible();
    await expect(page.getByRole("button", { name: "Copiar Código" })).toBeVisible();
    expect((await page.getByRole("button", { name: "Ir ao Início" }).boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await semRolagem(page);
    expect(await violations(page)).toEqual([]);

    await reset(page);
    await page.getByRole("button", { name: "Tentar de Novo" }).click();
    await expect(page.getByRole("heading", { name: "Agenda", level: 1 })).toBeVisible();

    await override(page, 200, {});
    await open(page, "/"); // sai e volta, para a tela quebrar outra vez
    await open(page, "/agenda?semana=2026-01-05");
    await page.getByRole("button", { name: "Ir ao Início" }).click();
    await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  });

  test(`@critical servidor fora mostra a tela cheia com o e-mail e volta (${scheme}, 360 px)`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.setViewportSize({ width: 360, height: 800 });
    await login(page);
    await override(page, 503, {});
    await open(page, "/agenda");
    await expect(page.getByRole("heading", { name: "Não Conseguimos Falar com o Servidor" })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole("link", { name: "suporte@ctcore.com.br" })).toBeVisible();
    await expect(page.getByText("Código de rastreio:")).toHaveCount(0);
    await semRolagem(page);
    expect(await violations(page)).toEqual([]);

    await reset(page);
    await page.getByRole("button", { name: "Tentar de Novo" }).click();
    await expect(page.getByRole("heading", { name: "Agenda", level: 1 })).toBeVisible();
  });
}

// CA13 e CA14: as peças de erro na vitrine, nos dois temas dela, em 360 px.
test("@critical peças de erro na vitrine passam no axe e abrem o Como resolver (360 px)", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/dev/vitrine");
  await expect(page.getByRole("heading", { name: "Erros (Tema escuro)" })).toBeVisible();
  await semRolagem(page);
  expect(await violations(page, "[data-erros]")).toEqual([]); // o resto da vitrine tem o teste dela

  const trigger = page.getByRole("button", { name: "Como Resolver" }).first();
  await trigger.click();
  const panel = page.getByRole("dialog", { name: "Como Resolver" });
  await expect(panel.getByRole("listitem")).not.toHaveCount(0);
  expect(await violations(page, "[role=dialog]")).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);
  await expect(trigger).toBeFocused();
});
