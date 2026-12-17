import { createRequire } from "node:module";
import type { Page } from "@playwright/test";
import { expect, test } from "./support/msw";

const axePath = createRequire(import.meta.url).resolve("axe-core/axe.min.js");
const ADULTO = "00000000-0000-0000-0000-000000000701";

const violations = async (page: Page) => {
  await page.addScriptTag({ path: axePath });
  return page.evaluate(async () => (await (globalThis as unknown as { axe: { run: () => Promise<{ violations: unknown[] }> } }).axe.run()).violations);
};
const noOverflow = (page: Page) => page.evaluate("document.documentElement.scrollWidth <= window.innerWidth");

async function login(page: Page, email: string) {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
}

// RF-LGP-01 (issue 117): Baixar meus dados no portal e Baixar dados do aluno na ficha, dentro da moldura, a 360 px e nos dois temas.
test.use({ viewport: { width: 360, height: 740 } });

for (const scheme of ["light", "dark"] as const) {
  test(`@critical o aluno baixa os dados em Minha conta, na aba Privacidade (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await login(page, "aluno@exemplo.com");
    await expect(page.getByRole("navigation", { name: "Portal" })).toBeVisible();
    await page.goto("/conta?aba=privacidade");

    await expect(page.getByRole("navigation", { name: "Portal" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Baixar Meus Dados", level: 2 })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Excluir Minha Conta", level: 2 })).toBeVisible();
    expect(await noOverflow(page)).toBe(true);
    expect(await violations(page)).toEqual([]);

    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Baixar Meus Dados" }).click();
    expect((await download).suggestedFilename()).toBe("meus-dados-ctcore.json");
    await expect(page.getByText("Arquivo com os seus dados baixado.").first()).toBeVisible();
  });

  test(`@critical a gestão baixa os dados do aluno pelo menu da ficha (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await login(page, "ana@exemplo.com");
    await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
    // O link recarregaria a página e a sessão simulada se perderia.
    await page.evaluate(`history.pushState({}, "", "/alunos/${ADULTO}"); dispatchEvent(new PopStateEvent("popstate"))`);
    const main = page.getByRole("main");
    await expect(main.getByRole("heading", { name: "Aluno Adulto Fictício", level: 1 })).toBeVisible();
    await main.getByRole("button", { name: "Ações de Aluno Adulto Fictício" }).click();
    const item = page.getByRole("menuitem", { name: "Baixar Dados do Aluno" });
    await expect(item).toBeVisible();
    expect(await noOverflow(page)).toBe(true);
    expect(await violations(page)).toEqual([]);

    const download = page.waitForEvent("download");
    await item.click();
    expect((await download).suggestedFilename()).toBe("dados-do-aluno-ctcore.json");
    await expect(page.getByText("Arquivo com os dados do aluno baixado.").first()).toBeVisible();
  });
}
