import { createRequire } from "node:module";
import { expect, test, type Page } from "@playwright/test";

const axePath = createRequire(import.meta.url).resolve("axe-core/axe.min.js");
const violations = async (page: Page) => {
  await page.addScriptTag({ path: axePath });
  return page.evaluate(async () => (await (globalThis as unknown as { axe: { run: () => Promise<{ violations: unknown[] }> } }).axe.run()).violations);
};
const open = (page: Page, path: string) => page.evaluate(`history.pushState({}, "", ${JSON.stringify(path)}); dispatchEvent(new PopStateEvent("popstate"))`);

async function login(page: Page) {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
}

// RF-CPG-02 (issue 793, CA1): a Ana lança a conta fixa, paga hoje por Pix e a vê em "Pagas no mês" como Paga, com a tela dentro da moldura.
test("@critical Contas a pagar: lançar uma conta fixa, pagar por Pix e ver em Pagas no mês", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-21T12:00:00") });
  await page.setViewportSize({ width: 1440, height: 900 });
  await login(page);
  await open(page, "/contas-a-pagar");
  await expect(page.getByRole("heading", { name: "Contas a Pagar", level: 1 })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Menu Principal" })).toBeVisible(); // dentro da moldura

  await page.getByRole("button", { name: "Nova conta" }).click();
  const novo = page.getByRole("dialog", { name: "Nova Conta a Pagar" });
  await novo.getByLabel(/Descrição/).fill("Aluguel de dezembro");
  await novo.getByLabel(/^Categoria/).selectOption("RENT");
  await novo.getByLabel(/^Tipo/).selectOption("FIXED");
  await novo.getByLabel(/^Valor/).fill("150000");
  await novo.getByLabel(/Vencimento/).fill("2026-12-30");
  await novo.getByRole("button", { name: "Lançar conta" }).click();
  await expect(novo).toBeHidden();
  const linha = page.getByRole("row").filter({ hasText: "Aluguel de dezembro" });
  await expect(linha).toContainText("R$ 1.500,00");

  await linha.getByRole("button", { name: "Ações de Aluguel de dezembro" }).click();
  await page.getByRole("menuitem", { name: "Pagar" }).click();
  const pagar = page.getByRole("dialog", { name: "Pagar Conta" });
  await expect(pagar.getByLabel(/Data do Pagamento/)).toHaveValue("2026-12-21");
  await pagar.getByLabel(/Meio de Pagamento/).selectOption("PIX");
  await pagar.getByRole("button", { name: "Pagar conta" }).click();
  await expect(pagar).toBeHidden();
  await expect(page.getByRole("row").filter({ hasText: "Aluguel de dezembro" })).toHaveCount(0); // saiu de "A pagar"

  await page.getByRole("button", { name: /^Filtros/ }).click();
  await page.getByRole("dialog").getByRole("radio", { name: /^Pagas no mês/ }).click();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("row").filter({ hasText: "Aluguel de dezembro" })).toContainText("Paga");
});

// RN-CPG-07 (issue 1278): a Ana desfaz um pagamento registrado errado, a conta volta a "A pagar" e o pagamento fica riscado no histórico, dentro da moldura.
test("@critical Contas a pagar: desfazer um pagamento e ver o histórico", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-21T12:00:00") });
  await page.setViewportSize({ width: 1440, height: 900 });
  await login(page);
  await open(page, "/contas-a-pagar");
  await page.getByRole("button", { name: "Nova conta" }).click();
  const novo = page.getByRole("dialog", { name: "Nova Conta a Pagar" });
  await novo.getByLabel(/Descrição/).fill("Internet de dezembro");
  await novo.getByLabel(/^Categoria/).selectOption("INTERNET_PHONE");
  await novo.getByLabel(/^Tipo/).selectOption("ONE_TIME");
  await novo.getByLabel(/^Valor/).fill("12000");
  await novo.getByLabel(/Vencimento/).fill("2026-12-30");
  await novo.getByRole("button", { name: "Lançar conta" }).click();
  await expect(novo).toBeHidden();
  const linha = page.getByRole("row").filter({ hasText: "Internet de dezembro" });
  await linha.getByRole("button", { name: "Ações de Internet de dezembro" }).click();
  await page.getByRole("menuitem", { name: "Pagar" }).click();
  const pagar = page.getByRole("dialog", { name: "Pagar Conta" });
  await pagar.getByLabel(/Meio de Pagamento/).selectOption("PIX");
  await pagar.getByRole("button", { name: "Pagar conta" }).click();
  await expect(pagar).toBeHidden();
  await expect(linha).toHaveCount(0);

  await open(page, "/contas-a-pagar?view=PAID");
  await linha.getByRole("button", { name: "Ações de Internet de dezembro" }).click();
  await page.getByRole("menuitem", { name: "Desfazer Pagamento" }).click();
  const desfazer = page.getByRole("dialog", { name: "Desfazer Pagamento" });
  await desfazer.getByRole("combobox", { name: /Motivo/ }).selectOption("PAID_WRONG_ACCOUNT");
  await desfazer.getByRole("button", { name: "Desfazer pagamento" }).click();
  await expect(desfazer).toBeHidden();
  await expect(linha).toHaveCount(0); // saiu de "Pagas no mês"

  await open(page, "/contas-a-pagar");
  await expect(linha).toContainText("A pagar");
  await expect(page.getByRole("navigation", { name: "Menu Principal" })).toBeVisible(); // dentro da moldura
  await linha.getByRole("button", { name: "Ações de Internet de dezembro" }).click();
  await page.getByRole("menuitem", { name: "Ver Histórico" }).click();
  const historico = page.getByRole("dialog", { name: "Internet de dezembro" });
  await expect(historico).toContainText("Desfeito por Ana");
  await expect(historico).toContainText("Motivo: Paguei a Conta Errada");
  await expect(historico.getByText("Pago em 21/12/2026 · Pix · R$ 120,00").locator("..")).toHaveCSS("text-decoration-line", "line-through");
  await historico.getByRole("button", { name: "Fechar" }).click();
  await expect(historico).toBeHidden();
  await expect(page).toHaveURL(/\/contas-a-pagar$/);
});

// RN-CPG-07: a gaveta do histórico a 360 px, sem rolagem lateral e sem violações no axe, nos dois temas.
for (const scheme of ["light", "dark"] as const) {
  test(`@critical Histórico da conta a pagar a 360 px: sem rolagem lateral e sem violações no axe (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await page.setViewportSize({ width: 360, height: 740 });
    await login(page);
    await open(page, "/contas-a-pagar/00000000-0000-0000-0000-0000000c0004");
    const historico = page.getByRole("dialog", { name: "Tatames novos" });
    await expect(historico.getByText("Desfeito", { exact: true })).toBeVisible();
    await historico.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
    expect(await violations(page)).toEqual([]);
    expect(await page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")).toBe(true);
    expect(await historico.locator("div.overflow-y-auto").evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  });
}

// RNF-59, RNF-12 (issue 793, CA14 e CA15): a 360 px sem rolagem lateral e sem violações no axe, nos dois temas.
for (const scheme of ["light", "dark"] as const) {
  test(`@critical Contas a pagar a 360 px: sem rolagem lateral e sem violações no axe (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.setViewportSize({ width: 360, height: 740 });
    await login(page);
    await open(page, "/contas-a-pagar");
    await expect(page.getByRole("heading", { name: "Contas a Pagar", level: 1 })).toBeVisible();
    await expect(page.getByText("Aluguel do tatame")).toBeVisible();
    expect(await violations(page)).toEqual([]);
    expect(await page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")).toBe(true);
  });
}

// issue 795 (CA6): a entrada do menu abre a tela na moldura, com o item marcado e sem violações no axe, nos dois temas.
for (const scheme of ["light", "dark"] as const) {
  test(`@critical Menu: Financeiro › Contas a Pagar abre a tela com o item marcado (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.setViewportSize({ width: 1440, height: 900 });
    await login(page);
    const nav = page.getByRole("navigation", { name: "Menu Principal" });
    await nav.getByRole("button", { name: "Financeiro" }).click();
    await nav.getByRole("link", { name: "Contas a Pagar" }).click();
    await expect(page.getByRole("heading", { name: "Contas a Pagar", level: 1 })).toBeVisible();
    await expect(nav.getByRole("link", { name: "Contas a Pagar" })).toHaveAttribute("aria-current", "page");
    await expect(page.getByText("Aluguel do tatame")).toBeVisible();
    expect(await violations(page)).toEqual([]);
  });
}

// RF-CPG-03 (issue 794, CA15 e CA16): a Ana abre o resumo pelo botão da lista, dentro da moldura, e troca o mês.
test("@critical Resumo do mês: abrir pelo botão da lista, ver os números e trocar o mês", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-21T12:00:00") });
  await page.setViewportSize({ width: 1440, height: 900 });
  await login(page);
  await open(page, "/contas-a-pagar");
  await page.getByRole("link", { name: "Resumo do Mês" }).click();
  await expect(page.getByRole("heading", { name: "Resumo do Mês", level: 1 })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Menu Principal" })).toBeVisible(); // dentro da moldura
  await expect(page.getByText("R$ 4.800,00")).toBeVisible();
  await page.getByLabel("Mês").selectOption({ index: 1 });
  await expect(page).toHaveURL(/mes=2026-11/);
  await expect(page.getByText("R$ 4.500,00").first()).toBeVisible();
});

for (const scheme of ["light", "dark"] as const) {
  test(`@critical Resumo do mês a 360 px: sem rolagem lateral e sem violações no axe (${scheme})`, async ({ page }) => {
    await page.clock.install({ time: new Date("2026-12-21T12:00:00") });
    await page.emulateMedia({ colorScheme: scheme });
    await page.setViewportSize({ width: 360, height: 740 });
    await login(page);
    await open(page, "/contas-a-pagar/resumo");
    await expect(page.getByRole("heading", { name: "Resumo do Mês", level: 1 })).toBeVisible();
    await expect(page.getByText("R$ 4.800,00")).toBeVisible();
    expect(await violations(page)).toEqual([]);
    expect(await page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")).toBe(true);
  });
}

// Issue 1287 (RN-ACE-32): sem o faturamento não há Resumo do mês, nem pelo botão nem pelo endereço. A 360 px e nos dois temas.
for (const scheme of ["light", "dark"] as const) {
  test(`Contas a pagar sem o faturamento liberado: sem Resumo do Mês, a 360 px (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/entrar");
    await page.getByLabel("E-mail").fill("restrito@exemplo.com");
    await page.getByLabel("Senha").fill("segredo123");
    await page.getByRole("button", { name: "Entrar" }).click();
    await expect(page.getByRole("heading", { name: /^(Olá|Bem-vindo)/ })).toBeVisible();
    await open(page, "/contas-a-pagar");
    await expect(page.getByRole("heading", { name: "Contas a Pagar", level: 1 })).toBeVisible();
    await expect(page.getByRole("link", { name: "Resumo do Mês" })).toHaveCount(0);
    await page.setViewportSize({ width: 360, height: 740 });
    expect(await page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")).toBe(true);
    expect(await violations(page)).toEqual([]);
    await open(page, "/contas-a-pagar/resumo");
    await expect(page.getByText("Esta área não está disponível para o seu perfil")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Resumo do Mês" })).toHaveCount(0);
    expect(await violations(page)).toEqual([]);
  });
}
