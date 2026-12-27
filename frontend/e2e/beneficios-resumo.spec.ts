import { expect, test, type Page } from "@playwright/test";

async function open(page: Page, path: string) {
  await page.evaluate(`history.pushState({}, "", ${JSON.stringify(path)}); dispatchEvent(new PopStateEvent("popstate"))`);
}

// Issue 918 (R6, R7, R12): conceder e editar benefício dentro da moldura, com o resumo estável e o rodapé sem estouro no celular.
test("@critical Conceder e Editar benefício mantêm o resumo ao trocar o tipo", async ({ page }) => {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  await open(page, "/beneficios");
  await expect(page.getByRole("navigation", { name: "Menu Principal" })).toBeVisible();

  await page.getByRole("button", { name: "Conceder benefício" }).click();
  const grant = page.getByRole("dialog", { name: "Conceder Benefício" });
  await expect(grant.getByText("Resumo")).toBeVisible();
  await grant.getByRole("radio", { name: /Desconto em Reais/ }).click();
  await expect(grant.getByText("Resumo")).toBeVisible();
  await grant.getByRole("button", { name: "Cancelar" }).click();

  await page.getByRole("button", { name: /^Ações do benefício de / }).first().click();
  await page.getByRole("menuitem", { name: "Editar" }).click();
  const edit = page.getByRole("dialog", { name: "Editar Benefício" });
  await expect(edit.getByText("Resumo")).toBeVisible();
  await edit.getByRole("radio", { name: /Desconto em Reais/ }).click();
  await edit.getByRole("radio", { name: /Bolsa/ }).click();
  await expect(edit.getByText("Resumo")).toBeVisible();

  await page.setViewportSize({ width: 360, height: 740 });
  for (const name of ["Encerrar benefício", "Cancelar", "Salvar"]) {
    const box = (await edit.getByRole("button", { name }).boundingBox())!;
    expect(box.x, name).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width, name).toBeLessThanOrEqual(360);
  }
  await edit.getByRole("button", { name: "Encerrar benefício" }).click();
  await expect(page.getByRole("dialog", { name: "Encerrar Benefício" })).toBeVisible();
});
