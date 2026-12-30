import { expect, test } from "@playwright/test";

// A sessão simulada vive na memória da página: a navegação é feita pelo roteador, sem recarregar (ver unidades.spec.ts).
// RF-ACE-06 / RN-ORG-07: convidar, tentar desativar o último Administrador da unidade, nomear a si mesmo e desativar.
test("@critical Coordenador convida um Administrador e desativa outro", async ({ page }) => {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  await page.evaluate(`history.pushState({}, "", "/administradores"); dispatchEvent(new PopStateEvent("popstate"))`);
  await expect(page.getByRole("heading", { name: "Administradores", level: 1, exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Convidar" }).click();
  const invite = page.getByRole("dialog");
  await invite.getByLabel(/^Nome/).fill("Fabio");
  await invite.getByLabel(/^E-mail/).fill("fabio@exemplo.com");
  await invite.getByRole("checkbox", { name: "Unidade Centro" }).check();
  await invite.getByRole("button", { name: "Enviar Convite" }).click();
  const fabio = page.getByRole("row").filter({ hasText: "fabio@exemplo.com" });
  await expect(fabio.getByText("Convite Enviado")).toBeVisible();

  await page.getByRole("row").filter({ hasText: "Bruno" }).getByRole("button", { name: /^Ações de/ }).click();
  await page.getByRole("menuitem", { name: "Desativar" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Desativar" }).click();
  await expect(dialog.getByText("Estas unidades ficariam sem Administrador ativo:")).toBeVisible();
  await dialog.getByRole("button", { name: "Nomear a Mim Mesmo" }).click();
  await expect(page.getByTestId("toast-live").getByText("Administrador desativado.")).toBeVisible();
  await expect(page.getByRole("row").filter({ hasText: "Bruno" })).toHaveCount(0);
});

// Issue 902 (RNF-59): a lista e o convite não mostram custo (issue 1266); a ficha e a edição abrem dentro da moldura.
test("@critical Coordenador abre a ficha do Administrador e edita as unidades", async ({ page }) => {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  await page.evaluate(`history.pushState({}, "", "/administradores"); dispatchEvent(new PopStateEvent("popstate"))`);
  await expect(page.getByRole("heading", { name: "Administradores", level: 1, exact: true })).toBeVisible();
  await expect(page.getByRole("columnheader", { name: "Custo" })).toHaveCount(0);
  await expect(page.getByRole("main").getByText(/R\$/)).toHaveCount(0);

  await page.getByRole("button", { name: "Convidar" }).click();
  await expect(page.getByRole("dialog").getByText(/O convite vale 7 dias/)).toBeVisible();
  await expect(page.getByRole("dialog").getByText(/R\$/)).toHaveCount(0);
  await page.keyboard.press("Escape");

  await page.getByRole("row").filter({ hasText: "Bruno" }).getByText("bruno@alfa.test").click();
  await expect(page.getByRole("heading", { name: "Bruno", level: 1 })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Você Está em" }).getByRole("link", { name: "Administradores" })).toBeVisible();
  await page.getByRole("button", { name: "Editar" }).click();
  await expect(page.getByRole("heading", { name: "Editar Administrador", level: 1 })).toBeVisible();
  // Tirar a unidade não fala em valor: o preço da assinatura é um só.
  await page.getByRole("checkbox", { name: "Unidade Centro" }).uncheck();
  await expect(page.getByRole("main").getByText(/R\$|devolução/)).toHaveCount(0);
  await page.getByRole("button", { name: "Cancelar" }).click();
  await expect(page.getByRole("heading", { name: "Bruno", level: 1 })).toBeVisible();
  await expect(page.getByRole("tabpanel", { name: "Resumo" }).getByText("Unidade Centro")).toBeVisible();
});
