import { expect, test, type Page } from "@playwright/test";

const MENOR = "00000000-0000-0000-0000-000000000702";

async function open(page: Page, path: string) {
  await page.evaluate(`history.pushState({}, "", ${JSON.stringify(path)}); dispatchEvent(new PopStateEvent("popstate"))`);
}

async function loginAna(page: Page) {
  await page.clock.install({ time: new Date("2026-12-14T12:00:00") }); // relógio fixo: a data "futura" é relativa a ele
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
}

// Issue 894 (CA2): data de nascimento no futuro reprova na hora, sem sair do campo, dentro da moldura.
test("@critical Data de nascimento futura reprova na hora na edição dos dados do aluno", async ({ page }) => {
  await loginAna(page);
  await open(page, `/alunos/${MENOR}/editar`);
  await expect(page.getByRole("heading", { name: "Editar Dados Pessoais", level: 1 })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Menu Principal", includeHidden: true })).toBeAttached();
  await page.getByLabel(/^Data de nascimento/i).fill("2030-01-01");
  await expect(page.getByText("A data não pode ser futura.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Salvar" })).toBeInViewport();
});

// Issue 894 (CA3, CA4, CA9): endereço recolhido, CEP que preenche e foca o número, CEP não achado deixa digitar, rodapé fixo.
test("@critical Novo professor: endereço recolhido, CEP preenche o endereço e o rodapé fica fixo", async ({ page }) => {
  await loginAna(page);
  await open(page, "/professores/novo");
  await expect(page.getByRole("heading", { name: "Novo Professor", level: 1 })).toBeVisible();
  await expect(page.getByRole("button", { name: "Salvar e Enviar Convite" })).toBeInViewport();
  await expect(page.getByLabel("CEP")).toHaveCount(0);
  await page.getByRole("button", { name: "Adicionar Endereço" }).click();
  await expect(page.getByRole("button", { name: "Adicionar Endereço" })).toHaveCount(0);
  await page.getByLabel("CEP").fill("01001000");
  await expect(page.getByLabel("Rua")).toHaveValue("Praça da Sé");
  await expect(page.getByLabel("Cidade")).toHaveValue("São Paulo");
  await expect(page.getByLabel("Número")).toBeFocused();

  await page.getByLabel("CEP").fill("00000000");
  await expect(page.getByText("Não achamos o CEP; preencha o endereço.")).toBeVisible();
  await page.getByLabel("Rua").fill("Rua Fictícia");
  await expect(page.getByLabel("Rua")).toHaveValue("Rua Fictícia");
});
