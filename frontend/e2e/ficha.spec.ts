import type { Page } from "@playwright/test";
import { expect, test } from "./support/msw";

const ADULTO = "00000000-0000-0000-0000-000000000701";
const MENOR = "00000000-0000-0000-0000-000000000702";

async function entrar(page: Page) {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
}

// O link recarregaria a página e a sessão simulada se perderia.
async function abrir(page: Page, path: string) {
  await page.evaluate(`history.pushState({}, "", ${JSON.stringify(path)}); dispatchEvent(new PopStateEvent("popstate"))`);
}

// Issue 893 (modelo de Ficha): aluno e professor abrem dentro da moldura, com trilha, uma ação visível, o "⋯", abas em `?aba=` e a última alteração no fim.
test("Ficha do aluno: uma ação visível, ⋯ com as outras, Responsáveis só para o menor e Última alteração no fim", async ({ page }) => {
  await entrar(page);
  await abrir(page, `/alunos/${MENOR}`);
  const main = page.getByRole("main");
  await expect(main.getByRole("heading", { name: "Aluno Menor Fictício", level: 1 })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Você Está em" }).getByText("Aluno Menor Fictício")).toHaveAttribute("aria-current", "page");
  await expect(main.getByRole("button", { name: "Editar Dados", exact: true })).toBeVisible();
  await expect(main.getByRole("button", { name: "Cobrar" })).toHaveCount(0);
  await main.getByRole("button", { name: "Ações de Aluno Menor Fictício" }).click();
  await expect(page.getByRole("menuitem", { name: "Nova Cobrança Avulsa" })).toBeVisible();
  await page.keyboard.press("Escape");
  await main.getByRole("tab", { name: "Responsáveis" }).click();
  await expect(page).toHaveURL(/aba=responsaveis$/);
  await expect(main.getByText(/^Última alteração em /)).toBeVisible();

  await abrir(page, `/alunos/${ADULTO}?aba=responsaveis`);
  await expect(main.getByRole("heading", { name: "Aluno Adulto Fictício", level: 1 })).toBeVisible();
  await expect(main.getByRole("tab", { name: "Resumo", selected: true })).toBeVisible();
  await expect(main.getByRole("tab", { name: "Responsáveis" })).toHaveCount(0);
});

test("Ficha do professor: Editar visível, ⋯ com Dar acesso e Inativar por último, abas em ?aba= e Última alteração no fim", async ({ page }) => {
  await entrar(page);
  await abrir(page, "/professores");
  await page.getByRole("link", { name: "João Pereira" }).click();
  const main = page.getByRole("main");
  await expect(main.getByRole("heading", { name: "João Pereira", level: 1 })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Você Está em" }).getByText("João Pereira")).toHaveAttribute("aria-current", "page");
  await expect(main.getByRole("button", { name: "Editar" })).toBeVisible();
  await main.getByRole("button", { name: "Ações de João Pereira" }).click();
  await expect(page.getByRole("menuitem").last()).toHaveText("Inativar");
  await page.keyboard.press("Escape");
  await main.getByRole("tab", { name: "Turmas e Aulas" }).click();
  await expect(page).toHaveURL(/aba=turmas$/);
  await expect(main.getByText(/^Última alteração em /)).toBeVisible();
});

// Issue 897 (R9): o Histórico da ficha fala português; sem código da ação e sem evento interno (rascunho).
test("Ficha do aluno: aba Histórico com textos em português, sem código nem rascunho", async ({ page }) => {
  await entrar(page);
  await abrir(page, `/alunos/${ADULTO}?aba=historico`);
  const main = page.getByRole("main");
  await expect(main.getByText("Matrícula Realizada")).toBeVisible();
  await expect(main.getByText("Modalidade Adicionada")).toBeVisible();
  await expect(main.getByText("student.", { exact: false })).toHaveCount(0);
  await expect(main.getByText("rascunho", { exact: false })).toHaveCount(0);
});
