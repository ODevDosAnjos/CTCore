import { expect, test, type Page } from "@playwright/test";

// RN-ACE-27 (issue 790): a chave "Também faz gestão nesta unidade" no painel do professor, e a troca entre Professor e Administrador pelo avatar.
async function login(page: Page, email: string) {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
}
// O link do menu recarregaria a página e a sessão simulada se perderia; o roteador responde ao popstate.
const open = (page: Page, path: string) => page.evaluate(`history.pushState({}, "", ${JSON.stringify(path)}); dispatchEvent(new PopStateEvent("popstate"))`);

for (const width of [360, 1440]) {
  test(`@critical Coordenador liga a gestão de um professor vendo o custo, dentro da moldura (${width} px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await login(page, "ana@exemplo.com");
    await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
    await open(page, "/professores");
    await page.getByRole("link", { name: "Ana Souza" }).click(); // pelo roteador, sem recarregar
    await expect(page.getByRole("heading", { name: "Ana Souza", level: 1 })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Acessos", level: 2 })).toBeVisible();

    const chave = page.getByRole("switch", { name: "Unidade Centro: também faz gestão nesta unidade" });
    await expect(chave).toHaveAttribute("aria-checked", "false");
    await chave.click();
    const dialog = page.getByRole("dialog", { name: "Também faz gestão em Unidade Centro" });
    await expect(dialog.getByText(/\+R\$\s50,00\/mês por unidade, a partir da próxima fatura\./)).toBeVisible();
    await expect(dialog.getByText("O professor terá de ativar a verificação em duas etapas.")).toBeVisible();
    await expect(dialog.getByText("Desligar no meio do ciclo não devolve valor.")).toBeVisible();
    await dialog.getByRole("button", { name: "Ligar" }).click();
    await expect(page.getByTestId("toast-live").getByText("Gestão atualizada.")).toBeVisible();
    await expect(chave).toHaveAttribute("aria-checked", "true");
    // a página não rola para o lado
    expect(await page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")).toBe(true);
  });
}

test("@critical a pessoa com os dois vínculos troca entre Administrador e Professor pelo menu do avatar", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await login(page, "doisvinculos@exemplo.com");
  const gestao = page.getByRole("navigation", { name: "Menu Principal" });
  const portal = page.getByRole("navigation", { name: "Portal" });
  await expect(gestao).toBeVisible();
  await expect(portal).toHaveCount(0);

  await page.getByRole("button", { name: /Menu da conta/i }).click();
  await page.getByRole("menuitem", { name: "Trocar Academia ou Área" }).click();
  await page.getByRole("button", { name: /Academia Alfa Gestão · Professor/ }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(portal).toBeVisible();
  await expect(gestao).toHaveCount(0);

  await page.getByRole("button", { name: /Menu da conta/i }).click();
  await page.getByRole("menuitem", { name: "Trocar Academia ou Área" }).click();
  await page.getByRole("button", { name: /Academia Alfa Gestão · Administrador/ }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(gestao).toBeVisible();
  await expect(portal).toHaveCount(0);
});
