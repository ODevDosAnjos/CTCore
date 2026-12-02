import { expect, test, type Page } from "@playwright/test";

async function open(page: Page, path: string) {
  await page.evaluate(`history.pushState({}, "", ${JSON.stringify(path)}); dispatchEvent(new PopStateEvent("popstate"))`);
}

// RNF-51 e RNF-56 (issue 650): cada lista migrada para o modelo abre dentro da moldura, com título, menu lateral e sem rolagem lateral;
// as que têm dados mostram o rodapé único de paginação.
const TELAS: { path: string; titulo: string; rodape?: boolean }[] = [
  { path: "/cobrancas", titulo: "Cobranças" },
  { path: "/cobrancas/atrasados", titulo: "Atrasados" },
  { path: "/planos", titulo: "Planos e benefícios" },
  { path: "/beneficios", titulo: "Benefícios" },
  { path: "/pedidos", titulo: "Pedidos" },
  { path: "/professores", titulo: "Professores", rodape: true },
  { path: "/turmas", titulo: "Turmas", rodape: true },
  { path: "/comunicados", titulo: "Comunicados" },
  { path: "/alunos", titulo: "Alunos", rodape: true },
];

test("Listas migradas abrem dentro da moldura, no modelo único", async ({ page }) => {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Bem-vindo ao ctcore" })).toBeVisible();
  for (const tela of TELAS) {
    await open(page, tela.path);
    await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Menu principal" })).toBeVisible();
    if (tela.rodape) await expect(page.getByText("Por página").first()).toBeVisible();
    expect(await page.evaluate("document.documentElement.scrollWidth <= window.innerWidth"), tela.path).toBe(true);
  }
});

test("Listas migradas a 360 px sem rolagem lateral e com o botão Filtros", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Bem-vindo ao ctcore" })).toBeVisible();
  for (const path of ["/professores", "/turmas", "/cobrancas"]) {
    await open(page, path);
    await expect(page.getByRole("button", { name: /^Filtros/ })).toBeVisible();
    expect(await page.evaluate("document.documentElement.scrollWidth <= window.innerWidth"), path).toBe(true);
  }
});
