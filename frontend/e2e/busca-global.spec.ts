import type { Page } from "@playwright/test";
import { expect, test } from "./support/msw";

const ADULTO = "00000000-0000-0000-0000-000000000701";

async function entrar(page: Page, email = "ana@exemplo.com") {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: /Bem-vindo ao ctcore|^Olá/ })).toBeVisible();
}

// RF-BUS-01 (issue 125): o Ctrl+K abre a janela de qualquer tela da gestão; Enter abre a ficha dentro da moldura (menu e barra no lugar); Esc devolve o foco ao campo.
test("@critical Coordenador busca pelo Ctrl+K e abre a ficha dentro da moldura", async ({ page }) => {
  await entrar(page);
  await page.keyboard.press("Control+k");
  const campo = page.getByRole("combobox", { name: "Buscar" });
  await expect(campo).toBeFocused();
  await campo.fill("adulto");
  await expect(page.getByRole("option", { name: /Fictício Aluno · Unidade Centro · 35 anos/ })).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(new RegExp(`/alunos/${ADULTO}$`));
  await expect(page.getByRole("combobox")).toHaveCount(0);
  await expect(page.getByRole("main").getByRole("heading", { name: "Aluno Adulto Fictício", level: 1 })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Menu Principal" })).toBeVisible();
  await expect(page.getByRole("banner").getByRole("button", { name: /Abrir busca|Buscar pessoa/ })).toBeVisible();
});

test("@critical Esc fecha a busca e o foco volta ao campo da barra; 'Ver todos' leva à lista filtrada", async ({ page }) => {
  await entrar(page);
  const barra = page.getByRole("banner").getByRole("button", { name: /Abrir busca|Buscar pessoa/ });
  await barra.click();
  await page.getByRole("combobox", { name: "Buscar" }).fill("silva");
  await page.getByRole("option", { name: "Ver todos de Pessoas" }).click();
  await expect(page).toHaveURL(/\/alunos\?q=silva$/);
  await barra.click();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("combobox")).toHaveCount(0);
  await expect(barra).toBeFocused();
});

// RF-BUS-02 (issue 126): campo vazio mostra os atalhos; "Nova matrícula" abre dentro da moldura.
test("@critical busca vazia mostra os atalhos e Nova Matrícula abre dentro da moldura", async ({ page }) => {
  await entrar(page);
  await page.keyboard.press("Control+k");
  await expect(page.getByRole("combobox", { name: "Buscar" })).toBeFocused();
  await expect(page.getByRole("option")).toHaveText(["Cobranças", "Alunos", "Agenda", "Graduações", "Nova Matrícula", "Novo Comunicado", "Nova Turma", "Novo Professor"]);
  await page.getByRole("option", { name: "Nova Matrícula" }).click();
  await expect(page).toHaveURL(/\/alunos\/nova-matricula$/);
  await expect(page.getByRole("combobox")).toHaveCount(0);
  await expect(page.getByRole("navigation", { name: "Menu Principal" })).toBeVisible();
});

test("@critical Professor não tem busca na barra", async ({ page }) => {
  await entrar(page, "prof@exemplo.com");
  await expect(page.getByRole("button", { name: /Abrir busca|Buscar pessoa/ })).toHaveCount(0);
});

// Celular: o ícone abre a janela em tela cheia.
test.describe("busca a 360 px", () => {
  test.use({ viewport: { width: 360, height: 740 } });

  test("@critical o ícone abre a janela em tela cheia, sem rolagem lateral", async ({ page }) => {
    await entrar(page);
    await page.getByRole("banner").getByRole("button", { name: /Abrir busca|Buscar pessoa/ }).click();
    const janela = page.getByRole("dialog");
    await expect(janela).toBeVisible();
    await expect(page.getByRole("option").first()).toBeVisible(); // atalhos com o campo vazio
    const caixa = await janela.boundingBox();
    expect(caixa).toMatchObject({ x: 0, y: 0, width: 360, height: 740 });
    await page.getByRole("combobox", { name: "Buscar" }).fill("silva");
    await expect(page.getByRole("option").first()).toBeVisible();
    expect(await page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")).toBe(true);
  });
});
