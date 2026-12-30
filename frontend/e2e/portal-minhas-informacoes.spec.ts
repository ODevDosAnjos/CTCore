import { createRequire } from "node:module";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

const axePath = createRequire(import.meta.url).resolve("axe-core/axe.min.js");

const violations = async (page: Page) => {
  await page.addScriptTag({ path: axePath });
  return page.evaluate(async () => (await (globalThis as unknown as { axe: { run: () => Promise<{ violations: unknown[] }> } }).axe.run()).violations);
};
const noOverflow = (page: Page) => page.evaluate("document.documentElement.scrollWidth <= window.innerWidth");
const CHILD_TWO = "00000000-0000-0000-0000-000000000703";

async function login(page: Page, email: string) {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  // #736: navegar antes de o login terminar cancela o pedido; o limite é o do teste.
  await page.waitForURL((url) => url.pathname !== "/entrar");
}
// #736: a tela só mostra o que veio de GET /portal/info; espera essa resposta, não um prazo curto.
async function waitInfo(page: Page, action: () => Promise<unknown>) {
  const info = page.waitForResponse((response) => response.request().method() === "GET" && new URL(response.url()).pathname === "/api/v1/portal/info");
  await action();
  await info;
}
// Meus dados é a aba de Minha conta (RF-POR-07), aberta pelo endereço; a moldura do portal continua em volta.
async function openTab(page: Page) {
  await waitInfo(page, () => page.goto("/conta?aba=meus-dados"));
  await expect(page.getByRole("tab", { name: "Meus Dados", selected: true })).toBeVisible();
  await expect(page.locator("header nav a, nav[aria-label=\"Portal, abas\"] a").first()).toBeAttached();
}

// RF-POR-07 (#94, issue 905): Meus dados a 360 px e a 1024 px, nos dois temas.
for (const [width, height] of [
  [360, 740],
  [1024, 768],
] as const) {
  test.describe(`meus dados do portal a ${width} px`, () => {
    test.use({ viewport: { width, height } });

    for (const scheme of ["light", "dark"] as const) {
      test(`@critical responsável edita o contato, troca de aluno, revoga o uso de imagem e vê pedidos, conta e ações de dados (${scheme})`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: scheme });
        await login(page, "familia@exemplo.com");
        await openTab(page);
        await expect(page.getByRole("heading", { name: "Dados Pessoais" })).toBeVisible();
        await expect(page.getByRole("heading", { name: "Treinos" })).toBeVisible();
        await expect(page.getByRole("heading", { name: "Graduação" })).toBeVisible();
        await expect(page.getByText(/Mensal · R\$\s200,00/).first()).toBeVisible();
        expect(await noOverflow(page)).toBe(true);
        expect(await violations(page)).toEqual([]);

        await page.getByRole("button", { name: width < 640 ? "Editar" : "Editar Contato", exact: true }).click();
        const dialog = page.getByRole("dialog", { name: "Editar Contato" });
        await dialog.getByLabel("Logradouro").fill("Rua das Flores");
        await waitInfo(page, () => dialog.getByRole("button", { name: "Salvar" }).click());
        await expect(dialog).toBeHidden();
        await expect(page.getByText(/Rua das Flores, 2/)).toBeVisible();

        await waitInfo(page, () => page.getByRole("group", { name: "Aluno" }).getByRole("button", { name: "Filho Fictício Dois" }).click());
        await expect(page).toHaveURL(new RegExp(`aluno=${CHILD_TWO}`));
        await expect(page).toHaveURL(/aba=meus-dados/);
        await expect(page.locator(width < 640 ? "span.font-medium" : "dd", { hasText: "Filho Fictício Dois" })).toBeVisible();

        // Celular: Termos fica atrás da linha do menu.
        if (width < 640) await page.getByRole("button", { name: "Termos e Uso de Imagem" }).click();
        await expect(page.getByText("Não Autorizado")).toBeVisible();
        await waitInfo(page, () => page.getByRole("button", { name: "Conceder", exact: true }).click());
        await expect(page.getByText(/^Autorizado em/)).toBeVisible();
        await page.getByRole("button", { name: "Revogar", exact: true }).click();
        const revoke = page.getByRole("dialog", { name: "Revogar Uso de Imagem" });
        await waitInfo(page, () => revoke.getByRole("button", { name: "Sim, revogar", exact: true }).click());
        await expect(revoke).toBeHidden();
        await expect(page.getByText("Não Autorizado")).toBeVisible();

        await expect(page.getByRole("link", { name: "Fazer um Pedido" })).toHaveAttribute("href", "/portal/pedidos");
        await expect(page.getByRole("heading", { name: "Conta e Privacidade" })).toHaveCount(0); // Minha conta é a própria página
        await expect(page.getByText(/Baixar meus dados|Excluir minha conta/)).toHaveCount(0);
        expect(await noOverflow(page)).toBe(true);
        expect(await violations(page)).toEqual([]);
      });
    }

    // Issue 1292: apagar o endereço é deixar tudo em branco (ou "Limpar Endereço") e salvar.
    for (const scheme of ["light", "dark"] as const) {
      test(`@critical responsável apaga o endereço e salva, e depois troca só o celular (${scheme})`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: scheme });
        await login(page, "familia@exemplo.com");
        await openTab(page);
        const edit = page.getByRole("button", { name: width < 640 ? "Editar" : "Editar Contato", exact: true });
        const dialog = page.getByRole("dialog", { name: "Editar Contato" });
        await edit.click();
        await dialog.getByRole("button", { name: "Limpar Endereço" }).click();
        await expect(dialog.getByLabel("Logradouro")).toHaveValue("");
        expect(await noOverflow(page)).toBe(true);
        expect(await violations(page)).toEqual([]);
        await waitInfo(page, () => dialog.getByRole("button", { name: "Salvar" }).click());
        await expect(dialog).toBeHidden();
        await expect(page.getByText(/Rua Fictícia, \d/)).toHaveCount(0);

        await edit.click();
        await expect(dialog.getByRole("button", { name: "Limpar Endereço" })).toHaveCount(0);
        await dialog.getByLabel("Celular").fill("21977776666");
        await waitInfo(page, () => dialog.getByRole("button", { name: "Salvar" }).click());
        await expect(dialog).toBeHidden();
        await expect(page.getByText("(21) 97777-6666")).toBeVisible();
      });
    }

    test("@critical o endereço antigo leva a Meus dados e mantém o aluno", async ({ page }) => {
      await login(page, "familia@exemplo.com");
      await waitInfo(page, () => page.goto(`/portal/minhas-informacoes?aluno=${CHILD_TWO}`));
      await expect(page).toHaveURL(new RegExp(`/conta\\?aba=meus-dados&aluno=${CHILD_TWO}$`));
      await expect(page.getByRole("heading", { name: "Dados Pessoais" })).toBeVisible();
      await expect(page.getByRole("navigation", { name: "Portal" }).getByRole("link", { name: /^Minhas informações$/i })).toHaveCount(0);
    });

    test("@critical portal reduzido abre a aba só com dados, contato da unidade, preferências e termos", async ({ page }) => {
      await login(page, "reduzido@exemplo.com");
      await openTab(page);
      await expect(page.getByRole("heading", { name: "Dados Pessoais" })).toBeVisible();
      await expect(page.getByRole("heading", { name: "Contato da Academia" })).toBeVisible();
      await expect(page.getByRole("heading", { name: "Termos" })).toBeVisible();
      for (const name of ["Treinos", "Plano e mensalidade", "Graduação", "Últimos Pedidos"]) await expect(page.getByRole("heading", { name })).toHaveCount(0);
      expect(await noOverflow(page)).toBe(true);
    });
  });
}
