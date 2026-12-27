import { createRequire } from "node:module";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

const axePath = createRequire(import.meta.url).resolve("axe-core/axe.min.js");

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
  await expect(page.getByRole("navigation", { name: "Portal" })).toBeVisible();
}

// RF-LGP-02 (issue 118): Excluir minha conta, na aba Privacidade de Minha conta do portal, dentro da moldura, a 360 px e a 1024 px, nos dois temas.
for (const [width, height] of [
  [360, 740],
  [1024, 768],
] as const) {
  test.describe(`excluir minha conta no portal a ${width} px`, () => {
    test.use({ viewport: { width, height } });

    for (const scheme of ["light", "dark"] as const) {
      test(`@critical o aluno pede a exclusão: erros da janela, pedido enviado e prazo no cartão (${scheme})`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: scheme });
        await login(page, "aluno@exemplo.com");
        await page.goto("/conta?aba=privacidade");

        // Dentro da moldura do portal, com a aba Privacidade marcada.
        await expect(page.getByRole("navigation", { name: "Portal" })).toBeVisible();
        await expect(page.getByRole("tab", { name: "Privacidade", selected: true })).toBeVisible();
        await expect(page.getByRole("heading", { name: "Excluir Minha Conta", level: 2 })).toBeVisible();
        expect(await noOverflow(page)).toBe(true);
        expect(await violations(page)).toEqual([]);

        await page.getByRole("button", { name: "Excluir Minha Conta", exact: true }).click();
        const dialog = page.getByRole("dialog", { name: "Excluir Minha Conta" });
        await expect(dialog.getByText("Academia Alfa")).toBeVisible();
        await expect(dialog.getByText(/Você ainda tem modalidades ativas/)).toBeVisible();
        expect(await violations(page)).toEqual([]);

        // Sem a palavra e sem a senha, a janela aponta os dois campos.
        await dialog.getByRole("button", { name: "Pedir Exclusão" }).click();
        await expect(dialog.getByText("Digite EXCLUIR para confirmar.")).toBeVisible();
        await expect(dialog.getByText("Informe a sua senha.")).toBeVisible();

        // Senha errada: erro no campo e a janela continua.
        await dialog.getByLabel("Digite EXCLUIR").fill("EXCLUIR");
        await dialog.getByLabel("Sua senha").fill("errada");
        await dialog.getByRole("button", { name: "Pedir Exclusão" }).click();
        await expect(dialog.getByText("Senha incorreta.")).toBeVisible();

        await dialog.getByLabel("Sua senha").fill("segredo123");
        await dialog.getByRole("button", { name: "Pedir Exclusão" }).click();
        await expect(dialog).toBeHidden();
        await expect(page.getByText(/Pedido enviado em \d{2}\/\d{2}\/\d{4}\. Prazo da academia: \d{2}\/\d{2}\/\d{4}\./)).toBeVisible();
        await expect(page.getByRole("button", { name: "Excluir Minha Conta", exact: true })).toHaveCount(0);
        expect(await violations(page)).toEqual([]);
      });
    }
  });
}
