import { expect, test, type Page } from "@playwright/test";

// A sessão simulada se perde num recarregamento: a troca de endereço é pelo roteador.
async function open(page: Page, path: string) {
  await page.evaluate(`history.pushState({}, "", ${JSON.stringify(path)}); dispatchEvent(new PopStateEvent("popstate"))`);
}

async function login(page: Page, email: string) {
  await page.clock.install({ time: new Date("2026-10-26T12:00:00") });
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
}

// RF-GRA-01 (issue 105)
test("@critical Coordenador abre Graduações pelo menu, vê o resumo e abre a ficha; cabe em 360 px", async ({ page }) => {
  await login(page, "ana@exemplo.com");
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  const nav = page.getByRole("navigation", { name: "Menu Principal" });
  await nav.getByText("Operação", { exact: true }).click();
  await nav.getByRole("link", { name: "Graduações" }).click();
  await expect(page).toHaveURL(/\/graduacao$/);
  await expect(page.getByRole("heading", { name: "Graduações", level: 1 })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Graduações" })).toHaveAttribute("aria-current", "page"); // dentro da moldura
  await expect(page.getByLabel("Totais da lista")).toContainText("Trocas de faixa");
  await expect(page.getByRole("row").filter({ hasText: "João Exemplo" })).toContainText("20/06/2026");

  await page.setViewportSize({ width: 360, height: 760 });
  await expect(page.getByRole("link", { name: "Aluno Adulto Fictício" })).toBeVisible();
  await expect(page.getByRole("table")).toHaveCount(0);
  expect(await page.evaluate("document.documentElement.scrollWidth")).toBeLessThanOrEqual(360);

  await page.getByRole("link", { name: "Aluno Adulto Fictício" }).click();
  await expect(page).toHaveURL(/\/alunos\/[0-9a-f-]+$/);
});

test("@critical Professor que abre /graduacao vai ao Início", async ({ page }) => {
  await login(page, "prof@exemplo.com");
  await expect(page.getByRole("heading", { name: /^Olá/ })).toBeVisible();
  await open(page, "/graduacao");
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { name: "Graduações" })).toHaveCount(0);
});

// RF-GRA-02 (issue 106)
test("@critical Graduação com aviso ao aluno: a gestão registra pela tela e o aluno vê Nova no Início do portal", async ({ page }) => {
  await login(page, "ana@exemplo.com");
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  await open(page, "/graduacao");
  await page.getByRole("button", { name: "Registrar Graduação" }).click();
  const dialog = page.getByRole("dialog", { name: "Registrar Graduação" });
  await dialog.getByRole("searchbox").fill("Aluno Adulto");
  await dialog.getByRole("button", { name: /Aluno Adulto Fictício/ }).click();
  await dialog.getByLabel(/^Nível/).selectOption({ label: "Azul" });
  for (let i = 0; i < 3; i++) await dialog.getByRole("button", { name: /aumentar grau/i }).click();
  await dialog.getByLabel(/Professor que Graduou/).selectOption({ index: 1 });
  await expect(dialog.getByRole("checkbox", { name: "Avisar o Aluno" })).toBeChecked();

  await page.setViewportSize({ width: 360, height: 740 });
  expect(await page.evaluate("document.documentElement.scrollWidth")).toBeLessThanOrEqual(360);
  await dialog.getByRole("button", { name: "Registrar", exact: true }).click();
  await expect(page.getByText("Graduação registrada.")).toBeVisible();
  await expect(dialog).toHaveCount(0);
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(page.getByRole("row").filter({ hasText: "Aluno Adulto Fictício" }).first()).toContainText("26/10/2026");

  // Sair e entrar sem recarregar: o simulado guarda o registro em memória.
  await page.getByRole("banner").getByRole("button", { name: /Menu da conta/i }).click();
  await page.getByRole("menuitem", { name: "Sair da Conta" }).click();
  await page.getByLabel("E-mail").fill("aluno@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("region", { name: "Graduação" })).toContainText("Faixa azul · 3 graus");
  await expect(page.getByText("Nova", { exact: true })).toBeVisible();
});

// RF-GRA-03 (issue 107)
test("@critical Graduar vários alunos: a gestão marca e registra dentro da moldura e o aluno vê Nova no Início do portal", async ({ page }) => {
  await login(page, "ana@exemplo.com");
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  const nav = page.getByRole("navigation", { name: "Menu Principal" });
  await open(page, "/graduacao");
  await page.getByRole("button", { name: "Graduar Vários Alunos" }).click();
  await expect(page).toHaveURL(/\/graduacao\/lote$/);
  await expect(page.getByRole("heading", { name: "Graduar Vários Alunos", level: 1 })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Graduações" })).toHaveAttribute("aria-current", "page"); // dentro da moldura

  await page.getByRole("combobox", { name: /^Turma/ }).selectOption({ label: "Jiu-Jitsu Adulto" });
  await expect(page.getByText("0 de 3 marcados")).toBeVisible();
  await page.getByRole("combobox", { name: "Graduação de Aluno Adulto Fictício" }).selectOption({ label: "Mais um Grau" });
  await page.getByLabel(/Professor que Graduou/).selectOption({ index: 1 });
  await expect(page.getByText("1 de 3 marcados")).toBeVisible();

  await page.setViewportSize({ width: 360, height: 760 });
  expect(await page.evaluate("document.documentElement.scrollWidth")).toBeLessThanOrEqual(360);
  await page.getByRole("button", { name: "Registrar 1 Graduação" }).click();
  await expect(page.getByText("1 graduação registrada.")).toBeVisible();
  await expect(page).toHaveURL(/\/graduacao$/);

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.getByRole("banner").getByRole("button", { name: /Menu da conta/i }).click();
  await page.getByRole("menuitem", { name: "Sair da Conta" }).click();
  await page.getByLabel("E-mail").fill("aluno@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("region", { name: "Graduação" })).toContainText("Faixa azul · 3 graus");
  await expect(page.getByText("Nova", { exact: true })).toBeVisible();
});
