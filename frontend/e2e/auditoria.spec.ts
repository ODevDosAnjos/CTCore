import { expect, test, type Page } from "@playwright/test";

// Issue 114 (RF-AUD-01): a aba Auditoria dentro da moldura, filtro no endereço, 360 px e o recorte do Administrador.
const login = async (page: Page, email: string) => {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: /^Olá|Bem-vindo/ })).toBeVisible();
};
const openFromMenu = async (page: Page) => {
  const nav = page.getByRole("navigation", { name: "Menu Principal" });
  await nav.getByText("Configurações", { exact: true }).click();
  await nav.getByRole("link", { name: "Dados e Segurança" }).click();
  await expect(nav).toBeVisible();
  await expect(page.getByRole("tab", { name: "Auditoria", selected: true })).toBeVisible();
};

test("Auditoria: abre na moldura, filtra por área no endereço e vira cartões a 360 px", async ({ page }) => {
  await login(page, "ana@exemplo.com");
  await openFromMenu(page);
  const main = page.getByRole("main");
  await expect(main.getByRole("cell", { name: "Aulas Geradas" })).toBeVisible();

  await main.getByRole("button", { name: /^Filtros/ }).click();
  await page.getByRole("checkbox", { name: "Financeiro" }).click();
  await expect(page).toHaveURL(/area=FINANCIAL/);
  await page.keyboard.press("Escape");
  await expect(main.getByRole("cell", { name: "Cobrança Cancelada · Aluna Fictícia" })).toBeVisible();
  await expect(main.getByRole("cell", { name: "Aulas Geradas" })).toHaveCount(0);

  await page.setViewportSize({ width: 360, height: 800 });
  await expect(main.getByRole("table")).toHaveCount(0);
  await expect(main.getByText("Cobrança Cancelada · Aluna Fictícia")).toBeVisible();
  expect(await page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")).toBeLessThanOrEqual(0);
});

test("Auditoria: o Administrador não vê Duas etapas e não tem os registros da organização", async ({ page }) => {
  await login(page, "admin@exemplo.com");
  await openFromMenu(page);
  await expect(page.getByRole("tab")).toHaveText(["Auditoria", "Importar e Exportar"]);
  await expect(page.getByRole("main").getByRole("cell", { name: "Cobrança Cancelada · Aluna Fictícia" })).toBeVisible();
  await expect(page.getByRole("main").getByRole("cell", { name: "Aulas Geradas" })).toBeVisible();
  await expect(page.getByRole("main").getByText("Dados da Academia Alterados")).toHaveCount(0);
  await expect(page.getByRole("main").getByText("Cortesia Concedida")).toHaveCount(0);
});

// RF-AUD-02: o registro em gaveta sobre a lista, dentro da moldura.
test("Auditoria: o registro abre sobre a lista, fecha mantendo o filtro e abre pelo endereço direto a 360 px", async ({ page }) => {
  await login(page, "ana@exemplo.com");
  await openFromMenu(page);
  const main = page.getByRole("main");
  await main.getByRole("button", { name: /^Filtros/ }).click();
  await page.getByRole("checkbox", { name: "Financeiro" }).click();
  await expect(page).toHaveURL(/area=FINANCIAL/);
  await page.keyboard.press("Escape");
  await expect(main.getByRole("cell", { name: "Aulas Geradas" })).toHaveCount(0);

  await main.getByRole("link", { name: "Cobrança Cancelada · Aluna Fictícia" }).click();
  const drawer = page.getByRole("dialog");
  await expect(drawer.getByRole("row", { name: /Situação Em Aberto Cancelado/ })).toBeVisible();
  await expect(drawer).toContainText("Cobrança lançada em dobro");
  await expect(drawer.getByRole("button", { name: "Abrir o Item" })).toBeVisible();
  await expect(page).toHaveURL(/registros\/[\w-]+\?.*area=FINANCIAL/);
  await drawer.getByRole("button", { name: "Fechar" }).click();
  await expect(drawer).toHaveCount(0);
  await expect(page).toHaveURL(/dados-e-seguranca\?area=FINANCIAL/);

  // Endereço direto: a moldura está atrás da gaveta (o mock guarda a sessão na página, por isso sem recarregar).
  await page.setViewportSize({ width: 360, height: 800 });
  await main.getByRole("link", { name: "Cobrança Cancelada · Aluna Fictícia" }).click();
  await expect(drawer.getByRole("table")).toBeVisible();
  expect(await page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")).toBeLessThanOrEqual(0);
  // A tabela quebra o texto: nem ela nem as células passam da própria largura.
  expect(await drawer.locator("table, th:visible, td").evaluateAll((els) => els.filter((e) => e.scrollWidth > e.clientWidth + 1).length)).toBe(0);
});

test("Auditoria: exporta o CSV com confirmação, na moldura e a 360 px (issue 116)", async ({ page }) => {
  await login(page, "ana@exemplo.com");
  await openFromMenu(page);
  await page.setViewportSize({ width: 360, height: 800 });
  await page.getByRole("button", { name: "Exportar CSV" }).click();
  const dialog = page.getByRole("dialog", { name: "Exportar a Auditoria em CSV?" });
  await expect(dialog).toContainText("leva dados pessoais");
  const download = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Sim, Exportar" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^auditoria-\d{4}-\d{2}-\d{2}\.csv$/);
  const chunks: Buffer[] = [];
  for await (const chunk of await file.createReadStream()) chunks.push(chunk as Buffer);
  expect(Buffer.concat(chunks).toString("utf8")).toMatch(/^\uFEFFData;Hora;Quem;O que Aconteceu;Onde;Área\r\n/);
  await expect(dialog).toHaveCount(0);
  expect(await page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")).toBeLessThanOrEqual(0);
});
