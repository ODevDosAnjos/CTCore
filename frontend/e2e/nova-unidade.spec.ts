import { expect, test, type Page } from "@playwright/test";

async function loginAs(page: Page, email: string) {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
}

// A sessão simulada vive na memória da página: a navegação é feita pelo roteador, sem recarregar (ver unidades.spec.ts).
async function open(page: Page, path: string) {
  await page.evaluate(`history.pushState({}, "", ${JSON.stringify(path)}); dispatchEvent(new PopStateEvent("popstate"))`);
}

// RF-ORG-03: o Coordenador cria a unidade com convite; o Administrador não tem acesso ao assistente.
test("@critical nova unidade: Coordenador cria com convite, Administrador sem acesso", async ({ page }) => {
  await loginAs(page, "ana@exemplo.com");
  await expect(page.getByRole("heading", { name: "Bem-vindo ao ctcore" })).toBeVisible();
  await open(page, "/configuracoes/unidades");
  await page.getByRole("link", { name: "Nova unidade" }).click();
  // Issue 788 (CA7): trilha Configurações › Unidades › Nova unidade e botões do assistente fixos embaixo.
  const trail = page.getByRole("navigation", { name: "Você está em" });
  await expect(trail).toContainText("Configurações");
  await expect(trail.getByRole("link", { name: "Unidades" })).toHaveAttribute("href", "/configuracoes/unidades");
  await expect(trail.getByText("Nova unidade")).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("button", { name: "Continuar" })).toBeInViewport();
  await page.getByLabel(/Nome da unidade/).fill("Academia Tijuca");
  await expect(page.getByLabel("Nome curto")).toHaveValue("academia-tijuca");
  await page.getByLabel("CEP").fill("01001000");
  await page.getByRole("button", { name: "Continuar" }).click();
  await page.getByRole("button", { name: "Continuar" }).click();
  await page.getByRole("button", { name: "Continuar" }).click();
  await page.getByLabel("Nome do Administrador").fill("Ana Nova");
  await page.getByLabel("E-mail do Administrador").fill("nova@exemplo.com");
  await page.getByRole("button", { name: "Criar unidade" }).click();
  await expect(page.getByRole("heading", { name: "Unidades", level: 1 })).toBeVisible();
  await expect(page.getByRole("cell", { name: "Academia Tijuca", exact: true })).toBeVisible();

  await page.evaluate('fetch("/api/v1/auth/logout", { method: "POST" })');
  await page.goto("/entrar");
  await loginAs(page, "varios@exemplo.com");
  await page.getByRole("button", { name: /Academia Alfa Gestão · Administrador/ }).click();
  await expect(page.getByRole("heading", { name: "Bem-vindo ao ctcore" })).toBeVisible();
  await open(page, "/configuracoes/unidades/nova");
  await expect(page.getByRole("heading", { name: "Esta área não está disponível para o seu perfil" })).toBeVisible();
});
