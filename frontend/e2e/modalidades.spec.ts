import { expect, test, type Page } from "@playwright/test";

async function open(page: Page, path: string) {
  await page.evaluate(`history.pushState({}, "", ${JSON.stringify(path)}); dispatchEvent(new PopStateEvent("popstate"))`);
}

// RF-MOD-01: o Coordenador ativa Jiu-Jitsu (vai para "Suas Modalidades") e envia um pedido (o aviso confirma; a tela não lista pedidos).
test("@critical Coordenador ativa uma modalidade e pede uma nova", async ({ page }) => {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  const nav = page.getByRole("navigation", { name: "Menu Principal" });
  await nav.getByText("Configurações", { exact: true }).click();
  await expect(nav.getByRole("link", { name: "Academia", exact: true })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Modalidades" })).toHaveCount(0);
  await open(page, "/configuracoes/academia?aba=modalidades"); // o link recarrega a página e a sessão simulada se perderia
  await expect(page.getByRole("tab", { name: "Modalidades", selected: true })).toBeVisible();

  const mine = page.locator("section", { has: page.getByRole("heading", { name: "Suas Modalidades" }) });
  const available = page.locator("section", { has: page.getByRole("heading", { name: "Disponíveis para Ativar" }) });
  await available.getByRole("button", { name: /Ativar\s*Jiu-Jitsu/ }).click();
  await expect(mine.getByRole("button", { name: "Ações de Jiu-Jitsu" })).toBeVisible();

  await page.getByRole("button", { name: "Não Achei Minha Modalidade" }).click();
  await page.getByLabel("Nome da Modalidade").fill("Sambo");
  await page.getByRole("dialog").getByRole("button", { name: "Enviar Pedido" }).click();
  await expect(page.getByText("Pedido Enviado")).toBeVisible();
});

// RF-MOD-02 (issue 633): o Coordenador abre a graduação pelo botão do cartão, liga, abre a linha do nível, renomeia, salva e reabre vendo a mudança.
test("@critical Coordenador liga a graduação do Jiu-Jitsu e edita um nível", async ({ page }) => {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  await open(page, "/configuracoes/academia?aba=modalidades");
  await expect(page.getByRole("tab", { name: "Modalidades", selected: true })).toBeVisible();

  const available = page.locator("section", { has: page.getByRole("heading", { name: "Disponíveis para Ativar" }) });
  await available.getByRole("button", { name: /Ativar\s*Jiu-Jitsu/ }).click();
  const mine = page.locator("section", { has: page.getByRole("heading", { name: "Suas Modalidades" }) });
  await expect(page.getByRole("navigation", { name: "Menu Principal" })).toBeVisible(); // a aba abre dentro da moldura
  await mine.getByRole("button", { name: /Graduação.*Jiu-Jitsu/ }).click();
  const dialog = page.getByRole("dialog", { name: "Graduação · Jiu-Jitsu" });
  await dialog.getByRole("switch", { name: "Graduação Ligada" }).check();
  await dialog.getByRole("button", { name: "Personalizar Níveis" }).click();
  await dialog.getByRole("button", { name: /^Azul/ }).click();
  await dialog.getByLabel("Nome do Nível 14").fill("Azul royal");
  await dialog.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByText("Sistema de Graduação Salvo")).toBeVisible();

  await expect(mine.getByText(/^Graduação · [0-9]+ níveis$/)).toBeVisible();
  await mine.getByRole("button", { name: /Graduação.*Jiu-Jitsu/ }).click();
  const reopened = page.getByRole("dialog", { name: "Graduação · Jiu-Jitsu" });
  await reopened.getByRole("button", { name: "Personalizar Níveis" }).click();
  await reopened.getByRole("button", { name: /^Azul royal/ }).click();
  await expect(reopened.getByLabel("Nome do Nível 14")).toHaveValue("Azul royal");
  await expect(reopened.getByRole("switch", { name: "Graduação Ligada" })).toBeChecked();
});

// RN-GRA-01 (issue 1318): o padrão já vem pronto ao ativar (ligar e salvar basta); sem padrão, a criação fica no menu do cartão.
test("@critical Coordenador liga o padrão do Judô sem mexer nos níveis e cria a graduação do Boxe", async ({ page }) => {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  await open(page, "/configuracoes/academia?aba=modalidades");

  const available = page.locator("section", { has: page.getByRole("heading", { name: "Disponíveis para Ativar" }) });
  const mine = page.locator("section", { has: page.getByRole("heading", { name: "Suas Modalidades" }) });
  await available.getByRole("button", { name: /Ativar\s*Judô/ }).click();
  await mine.getByRole("button", { name: /Graduação.*Judô/ }).click();
  await expect(page.getByRole("navigation", { name: "Menu Principal", includeHidden: true })).toBeAttached(); // dentro da moldura
  const judo = page.getByRole("dialog", { name: "Graduação · Judô" });
  await judo.getByRole("switch", { name: "Graduação Ligada" }).check();
  await expect(judo.getByText("Confira os níveis e ajuste ao padrão da sua academia.")).toBeVisible();
  await judo.getByRole("button", { name: "Salvar" }).click();
  await expect(mine.getByText("Graduação · 15 níveis")).toBeVisible();

  await available.getByRole("button", { name: /Ativar\s*Boxe/ }).click();
  await expect(mine.getByRole("button", { name: "Ações de Boxe" })).toBeVisible();
  await expect(mine.getByRole("button", { name: /Graduação.*Boxe/ })).toHaveCount(0);
  await mine.getByRole("button", { name: "Ações de Boxe" }).click();
  await page.getByRole("menuitem", { name: "Criar Graduação" }).click();
  const boxe = page.getByRole("dialog", { name: "Graduação · Boxe" });
  await expect(boxe.getByRole("switch", { name: "Graduação Ligada" })).toBeChecked();
  await boxe.getByRole("button", { name: "Adicionar Nível" }).click();
  await boxe.getByLabel("Nome do Nível 1").fill("Branca");
  await boxe.getByRole("button", { name: "Salvar" }).click();
  await expect(mine.getByRole("button", { name: /Graduação.*Boxe/ })).toBeVisible();
});
