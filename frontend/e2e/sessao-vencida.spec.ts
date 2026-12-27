import { expect, test, type Page } from "@playwright/test";

// Issue 1192 (RN-ACE-19): a sessão vence com a tela aberta; o login aparece por cima e a pessoa volta à mesma tela, em cada moldura.
async function login(page: Page, email: string) {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
}
const open = (page: Page, path: string) => page.evaluate(`history.pushState({}, "", ${JSON.stringify(path)}); dispatchEvent(new PopStateEvent("popstate"))`);
// O servidor simulado vive na página: encerrar a sessão por fora da tela é o mesmo que ela vencer.
async function expire(page: Page) {
  await page.waitForLoadState("networkidle"); // um pedido da tela ainda em andamento descobriria a sessão vencida antes do clique
  await page.evaluate('fetch("/api/v1/auth/logout", { method: "POST" })');
}
const overlay = (page: Page) => page.getByRole("dialog", { name: "Sua Sessão Venceu" });

async function comeBack(page: Page, email: string) {
  const box = overlay(page);
  await expect(box.getByRole("heading", { level: 1, name: "Sua Sessão Venceu" })).toBeVisible();
  await expect(box.getByLabel("E-mail")).toHaveValue(email);
  await expect(box.getByLabel("Senha")).toBeFocused();
  await box.getByLabel("Senha").fill("segredo123");
  await box.getByRole("button", { name: "Entrar", exact: true }).click();
}

test("@critical gestão: a lista volta com os filtros do endereço", async ({ page }) => {
  await login(page, "ana@exemplo.com");
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  await expire(page);
  await open(page, "/alunos?q=Adulto");
  await comeBack(page, "ana@exemplo.com");
  await expect(overlay(page)).toHaveCount(0);
  await expect(page).toHaveURL(/\/alunos\?q=Adulto$/);
  await expect(page.getByText("Aluno Adulto Fictício").first()).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Menu Principal" })).toBeVisible();
});

test("@critical portal: a aba pedida abre na moldura depois do login", async ({ page }) => {
  await login(page, "aluno@exemplo.com");
  const tabs = page.getByRole("navigation", { name: "Portal" });
  await expect(tabs.getByRole("link", { name: "Agenda" })).toBeVisible();
  await expire(page);
  await tabs.getByRole("link", { name: "Agenda" }).click();
  await comeBack(page, "aluno@exemplo.com");
  await expect(overlay(page)).toHaveCount(0);
  await expect(page).toHaveURL(/\/portal\/agenda$/);
  await expect(tabs.getByRole("link", { name: "Agenda" })).toHaveAttribute("aria-current", "page");
});

test("@critical painel: a janela preenchida continua depois das duas etapas, e só grava quando a pessoa salva", async ({ page }) => {
  await login(page, "plataforma@exemplo.com");
  await page.getByLabel("Código").fill("123456");
  await expect(page).toHaveURL(/\/plataforma$/);
  await page.getByRole("navigation", { name: "Menu Principal" }).getByRole("link", { name: "Cupons" }).click();
  await page.getByRole("button", { name: "Novo cupom" }).click();
  await page.getByLabel(/^Código/).fill("VOLTEI15");
  await page.getByLabel(/^Valor/).fill("15");
  await page.getByLabel(/^Número de ciclos/).fill("3");
  await expire(page);
  await page.getByRole("button", { name: "Criar" }).click();
  await comeBack(page, "plataforma@exemplo.com");
  await overlay(page).getByLabel("Código").fill("123456");
  await expect(overlay(page)).toHaveCount(0);
  await expect(page.getByLabel(/^Código/)).toHaveValue("VOLTEI15");
  await expect(page.getByText("Cupom criado.")).toHaveCount(0);
  await page.getByRole("button", { name: "Criar" }).click();
  await expect(page.getByText("Cupom criado.")).toBeVisible();
});

test("conta com vários vínculos volta ao vínculo de antes, sem escolher de novo", async ({ page }) => {
  await login(page, "varios@exemplo.com");
  await page.getByRole("button", { name: /Academia Alfa Gestão · Administrador/ }).click();
  const nav = page.getByRole("navigation", { name: "Menu Principal" });
  await expect(nav).toBeVisible();
  await expire(page);
  await open(page, "/alunos");
  await comeBack(page, "varios@exemplo.com");
  await expect(overlay(page)).toHaveCount(0);
  await expect(page).toHaveURL(/\/alunos$/);
  await expect(nav).toBeVisible();
  await expect(page.getByRole("heading", { name: "Alunos", level: 1 })).toBeVisible();
});

test("a 360 px o login por cima cabe na tela, e outra conta começa do zero", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await login(page, "ana@exemplo.com");
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  await expire(page);
  await open(page, "/alunos");
  await expect(overlay(page)).toBeVisible();
  expect(await overlay(page).evaluate((el) => (el as unknown as { scrollWidth: number }).scrollWidth)).toBeLessThanOrEqual(360);
  await overlay(page).getByRole("button", { name: "Entrar com Outra Conta" }).click();
  await expect(page).toHaveURL(/\/entrar$/);
  await expect(overlay(page)).toHaveCount(0);
  await expect(page.getByLabel("E-mail")).toHaveValue("");
});
