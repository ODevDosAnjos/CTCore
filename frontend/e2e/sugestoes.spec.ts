import { createRequire } from "node:module";
import { expect, test, type Page } from "@playwright/test";

const axePath = createRequire(import.meta.url).resolve("axe-core/axe.min.js");
const violations = async (page: Page) => {
  await page.addScriptTag({ path: axePath });
  return page.evaluate(async () => (await (globalThis as unknown as { axe: { run: () => Promise<{ violations: unknown[] }> } }).axe.run()).violations);
};

async function login(page: Page, email: string) {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: /Bem-vindo ao ctcore|^Olá/ })).toBeVisible();
}

async function send(page: Page, text: string) {
  await page.getByLabel(/Área do sistema/).selectOption("finance");
  await page.getByLabel(/Sua sugestão/).fill(text);
  await page.getByRole("button", { name: "Enviar Sugestão" }).click();
}

// RF-AJU-06 (issue 797): a aba Sugestões dentro de Novidades, na moldura; envio, limite do dia, 360 px e axe nos dois temas.
for (const scheme of ["light", "dark"] as const) {
  test(`@critical Sugestões (${scheme}): o Coordenador envia, vê a nova no topo, a 11ª do dia é recusada; 360 px e axe`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await login(page, "novidades@exemplo.com");
    await page.goto("/novidades?aba=sugestoes");
    await expect(page.getByRole("navigation", { name: "Menu Principal" })).toBeVisible();
    await expect(page.getByRole("tab", { name: "Sugestões", selected: true })).toBeVisible();
    await expect(page.getByText("Nenhuma Sugestão Ainda")).toBeVisible();
    expect(await violations(page)).toEqual([]);

    await send(page, "Primeira sugestão do dia, com texto suficiente.");
    await expect(page.getByText("Sugestão enviada.")).toBeVisible();
    const first = page.getByRole("listitem").first();
    await expect(first).toContainText("Primeira sugestão do dia");
    await expect(first).toContainText("Recebida");
    for (let i = 2; i <= 10; i++) {
      await send(page, `Sugestão número ${i} do dia, com texto suficiente.`);
      await expect(page.getByRole("listitem").first()).toContainText(`número ${i} do dia`);
    }
    await send(page, "A décima primeira não pode entrar hoje.");
    await expect(page.getByRole("alert")).toContainText("10 sugestões hoje");
    await expect(page.getByLabel(/Sua sugestão/)).toHaveValue("A décima primeira não pode entrar hoje.");
    expect(await violations(page)).toEqual([]);

    await page.setViewportSize({ width: 360, height: 800 });
    expect(await page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")).toBeLessThanOrEqual(0);
    expect(await violations(page)).toEqual([]);
  });
}

test("Sugestões: o Professor não vê a aba", async ({ page }) => {
  await login(page, "prof@exemplo.com");
  await page.goto("/novidades?aba=sugestoes");
  await expect(page.getByRole("tab", { name: "Sugestões" })).toHaveCount(0);
});
