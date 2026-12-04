import { expect, test, type Page } from "@playwright/test";

const UNIT = "/configuracoes/unidades/00000000-0000-0000-0000-000000000021";

async function open(page: Page, path: string) {
  await page.evaluate(`history.pushState({}, "", ${JSON.stringify(path)}); dispatchEvent(new PopStateEvent("popstate"))`);
}

// RF-MOD-01: o Coordenador ativa Jiu-Jitsu (vai para "Suas modalidades") e envia um pedido (o aviso confirma; a tela não lista pedidos).
test("@critical Coordenador ativa uma modalidade e pede uma nova", async ({ page }) => {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Bem-vindo ao ctcore" })).toBeVisible();
  const nav = page.getByRole("navigation", { name: "Menu principal" });
  await nav.getByText("Configurações", { exact: true }).click();
  await expect(nav.getByRole("link", { name: "Organização" })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Modalidades" })).toHaveCount(0);
  await open(page, "/configuracoes/organizacao?aba=modalidades"); // o link recarrega a página e a sessão simulada se perderia
  await expect(page.getByRole("tab", { name: "Modalidades", selected: true })).toBeVisible();

  const mine = page.locator("section", { has: page.getByRole("heading", { name: "Suas modalidades" }) });
  const available = page.locator("section", { has: page.getByRole("heading", { name: "Disponíveis para ativar" }) });
  await available.getByRole("button", { name: /Ativar\s*Jiu-Jitsu/ }).click();
  await expect(mine.getByRole("button", { name: "Ações de Jiu-Jitsu" })).toBeVisible();

  await page.getByRole("button", { name: "Não achei minha modalidade" }).click();
  await page.getByLabel("Nome da modalidade").fill("Sambo");
  await page.getByRole("dialog").getByRole("button", { name: "Enviar pedido" }).click();
  await expect(page.getByText("Pedido enviado")).toBeVisible();
});

// RF-MOD-02 (issue 633): o Coordenador abre a graduação pelo botão do cartão, liga, abre a linha do nível, renomeia, salva e reabre vendo a mudança.
test("@critical Coordenador liga a graduação do Jiu-Jitsu e edita um nível", async ({ page }) => {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Bem-vindo ao ctcore" })).toBeVisible();
  await open(page, "/configuracoes/organizacao?aba=modalidades");
  await expect(page.getByRole("tab", { name: "Modalidades", selected: true })).toBeVisible();

  const available = page.locator("section", { has: page.getByRole("heading", { name: "Disponíveis para ativar" }) });
  await available.getByRole("button", { name: /Ativar\s*Jiu-Jitsu/ }).click();
  const mine = page.locator("section", { has: page.getByRole("heading", { name: "Suas modalidades" }) });
  await expect(page.getByRole("navigation", { name: "Menu principal" })).toBeVisible(); // a aba abre dentro da moldura
  await mine.getByRole("button", { name: /Graduação.*Jiu-Jitsu/ }).click();
  const dialog = page.getByRole("dialog", { name: "Graduação · Jiu-Jitsu" });
  await dialog.getByRole("switch", { name: "Graduação ligada" }).check();
  await dialog.getByRole("button", { name: /^Azul/ }).click();
  await dialog.getByLabel("Nome do nível 2").fill("Azul royal");
  await dialog.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByText("Sistema de graduação salvo")).toBeVisible();

  await expect(mine.getByText(/^Graduação · [0-9]+ níveis$/)).toBeVisible();
  await mine.getByRole("button", { name: /Graduação.*Jiu-Jitsu/ }).click();
  const reopened = page.getByRole("dialog", { name: "Graduação · Jiu-Jitsu" });
  await reopened.getByRole("button", { name: /^Azul royal/ }).click();
  await expect(reopened.getByLabel("Nome do nível 2")).toHaveValue("Azul royal");
  await expect(reopened.getByRole("switch", { name: "Graduação ligada" })).toBeChecked();
});

// RF-MOD-03: o Coordenador ativa o Jiu-Jitsu na organização, marca-o na unidade e o vê marcado ao voltar à tela.
test("@critical Coordenador marca uma modalidade na unidade", async ({ page }) => {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Bem-vindo ao ctcore" })).toBeVisible();
  await open(page, "/configuracoes/organizacao?aba=modalidades");
  const available = page.locator("section", { has: page.getByRole("heading", { name: "Disponíveis para ativar" }) });
  await available.getByRole("button", { name: /Ativar\s*Jiu-Jitsu/ }).click();

  await open(page, UNIT);
  await expect(page.getByRole("heading", { name: /^Unidade /, level: 1 })).toBeVisible();
  const offered = page.getByRole("checkbox", { name: "Jiu-Jitsu" });
  await expect(offered).not.toBeChecked();
  await offered.check();
  await expect(offered).toBeChecked();

  await open(page, "/");
  await expect(page.getByRole("heading", { name: "Bem-vindo ao ctcore" })).toBeVisible();
  await open(page, UNIT);
  await expect(page.getByRole("checkbox", { name: "Jiu-Jitsu" })).toBeChecked();
});
