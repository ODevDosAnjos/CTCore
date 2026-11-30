import { expect, test, type Page } from "@playwright/test";

async function open(page: Page, path: string) {
  await page.evaluate(`history.pushState({}, "", ${JSON.stringify(path)}); dispatchEvent(new PopStateEvent("popstate"))`);
}

// RF-PRO-01: o Coordenador abre Pessoas › Professores, vê a lista e filtra pelo nome.
test("@critical Coordenador filtra a lista de professores", async ({ page }) => {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Bem-vindo ao ctcore" })).toBeVisible();
  const nav = page.getByRole("navigation", { name: "Menu principal" });
  await nav.getByText("Pessoas", { exact: true }).click();
  await expect(nav.getByRole("link", { name: "Professores" })).toBeVisible();
  await open(page, "/professores"); // o link recarrega a página e a sessão simulada se perderia
  await expect(page.getByRole("heading", { name: "Professores", level: 1 })).toBeVisible();
  await expect(page.getByText("Ana Souza")).toBeVisible();
  await expect(page.getByText("João Pereira")).toBeVisible();

  await page.getByRole("searchbox", { name: "Buscar" }).fill("joao");
  await expect(page.getByText("João Pereira")).toBeVisible();
  await expect(page.getByText("Ana Souza")).toHaveCount(0);
});

// RF-PRO-02 / RN-PRO-02: o Coordenador abre o painel de um professor com e-mail e sem acesso, dá acesso e vê o convite enviado.
test("@critical Coordenador dá acesso a um professor", async ({ page }) => {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Bem-vindo ao ctcore" })).toBeVisible();
  await open(page, "/professores");
  await page.getByRole("link", { name: "João Pereira" }).click(); // pelo roteador, sem recarregar
  await expect(page.getByRole("heading", { name: "João Pereira", level: 2 })).toBeVisible();
  await expect(page.getByRole("button", { name: "Dar acesso" })).toBeVisible();

  await page.getByRole("button", { name: "Dar acesso" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Enviar convite" }).click();
  await expect(page.getByRole("button", { name: "Reenviar convite" })).toBeVisible();
  await expect(page.getByTestId("toast-live").getByText("Convite enviado.")).toBeVisible(); // o aviso fica no canto, dentro da moldura
});

// RF-PRO-03: o Coordenador abre Pessoas › Professores, cadastra um professor com unidade e modalidade e vê o painel do professor novo.
test("@critical Coordenador cadastra um professor", async ({ page }) => {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Bem-vindo ao ctcore" })).toBeVisible();
  const nav = page.getByRole("navigation", { name: "Menu principal" });
  await nav.getByText("Pessoas", { exact: true }).click();
  await expect(nav.getByRole("link", { name: "Professores" })).toBeVisible();
  await open(page, "/professores");
  await expect(page.getByRole("heading", { name: "Professores", level: 1 })).toBeVisible();

  await page.getByRole("button", { name: "Novo professor" }).click();
  const dialog = page.getByRole("dialog", { name: "Novo professor" });
  await dialog.getByLabel("Nome completo *").fill("Paula Nogueira");
  await dialog.getByLabel("E-mail *").fill("paula@exemplo.test");
  await dialog.getByLabel("Celular *").fill("11999990000");
  await dialog.getByText("Unidade Centro", { exact: true }).click(); // chip: a caixa fica oculta
  await dialog.getByText("Judô", { exact: true }).click();
  await dialog.getByRole("button", { name: "Salvar e enviar convite" }).click();

  await expect(page.getByRole("heading", { name: "Paula Nogueira", level: 2 })).toBeVisible();
  await expect(page.getByRole("dialog").getByText("Judô", { exact: true })).toBeVisible();
});

// RF-PRO-04 / RN-PRO-05: o Coordenador abre o painel de um professor ativo, inativa e vê a situação "Inativo".
test("@critical Coordenador inativa um professor", async ({ page }) => {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Bem-vindo ao ctcore" })).toBeVisible();
  await open(page, "/professores");
  await page.getByRole("link", { name: "João Pereira" }).click();
  await expect(page.getByRole("heading", { name: "João Pereira", level: 2 })).toBeVisible();

  await page.getByRole("button", { name: "Inativar" }).click();
  const dialog = page.getByRole("dialog", { name: "Inativar João Pereira" });
  await dialog.getByLabel("Motivo *").fill("Saiu da academia");
  await dialog.getByRole("button", { name: "Inativar professor" }).click();
  await expect(page.getByRole("button", { name: "Inativar", exact: true })).toBeDisabled();
  await expect(page.getByRole("dialog", { name: "Inativar João Pereira" })).toHaveCount(0);
  await expect(page.getByTestId("toast-live").getByText("Professor inativado.")).toBeVisible();
});

// #458 CA6: a 360 px a lista vira cartões e não há rolagem lateral.
test("Professores em cartões a 360 px sem rolagem lateral", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Bem-vindo ao ctcore" })).toBeVisible();
  await open(page, "/professores");
  await expect(page.getByText("Ana Souza")).toBeVisible();
  await expect(page.getByRole("table")).toHaveCount(0);
  expect(await page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")).toBe(true);
});

// #451 CA7: a 360 px a janela de inativar cabe na tela, com a ação no rodapé e sem rolagem lateral.
test("Inativar professor a 360 px sem rolagem lateral", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Bem-vindo ao ctcore" })).toBeVisible();
  await open(page, "/professores");
  await page.getByRole("link", { name: "João Pereira" }).click();
  await page.getByRole("button", { name: "Inativar" }).click();
  const dialog = page.getByRole("dialog", { name: "Inativar João Pereira" });
  await expect(dialog.getByRole("button", { name: "Inativar professor" })).toBeVisible();
  expect((await dialog.boundingBox())!.width).toBeLessThanOrEqual(360);
  expect(await page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")).toBe(true);
});

// RN-PRO-02: o Coordenador abre o painel de um professor com acesso ativo, remove o acesso e o painel volta a oferecer "Dar acesso"; o cadastro segue ativo.
test("@critical Coordenador remove o acesso de um professor", async ({ page }) => {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Bem-vindo ao ctcore" })).toBeVisible();
  await open(page, "/professores");
  await page.getByRole("link", { name: "Ana Souza" }).click(); // pelo roteador, dentro da moldura
  await expect(page.getByRole("heading", { name: "Ana Souza", level: 2 })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Menu principal", includeHidden: true })).toBeAttached(); // a gaveta abre dentro da moldura

  await page.getByRole("button", { name: "Remover acesso" }).click();
  const dialog = page.getByRole("dialog", { name: "Remover o acesso de Ana Souza" });
  await expect(dialog.getByText(/Perde o acesso em:/)).toBeVisible();
  await dialog.getByRole("button", { name: "Remover acesso" }).click();
  await expect(page.getByTestId("toast-live").getByText("Acesso removido. O cadastro continua ativo.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Dar acesso" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Remover acesso" })).toHaveCount(0);
});
