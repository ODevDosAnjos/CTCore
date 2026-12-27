import { expect, test } from "@playwright/test";

// RF-PNL-01 e RF-PNL-02 (RNF-56): a equipe da plataforma entra com as duas etapas, cai no painel dentro da moldura própria e quem tem vínculo não o vê.
test("@critical plataforma: a equipe entra, abre o Início na moldura própria e o Coordenador não vê o painel", async ({ page }) => {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("plataforma@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.getByLabel("Código").fill("123456");

  await expect(page).toHaveURL(/\/plataforma$/);
  await expect(page.getByRole("heading", { name: "Plataforma › Início", level: 1 })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Funil de Vendas · Últimos 30 Dias" })).toBeVisible();
  await expect(page.getByText("Team Rocha: 18 trocas de vaga de Administrador em 2 dias")).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Menu Principal" }).getByRole("link")).toHaveText(["Início", "Organizações", "Avisos e Novidades", "Cupons", "Preços", "Catálogo", "Modelos", "Sugestões", "Equipe"]);
  await expect(page.locator("header").first()).toBeVisible();

  // RF-PNL-02: Organizações abre dentro da mesma moldura, com o item ativo e a lista.
  await page.getByRole("navigation", { name: "Menu Principal" }).getByRole("link", { name: "Organizações" }).click();
  await expect(page).toHaveURL(/\/plataforma\/organizacoes$/);
  await expect(page.getByRole("heading", { name: "Plataforma › Organizações", level: 1 })).toBeVisible();
  await expect(page.getByText("Team Rocha")).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Menu Principal" }).getByRole("link", { name: "Organizações" })).toHaveAttribute("aria-current", "page");
  await expect(page.locator("header").first()).toBeVisible();

  // RF-PNL-03: o nome abre a ficha dentro da moldura, com Organizações ativo e a trilha; voltar pela trilha mostra a lista.
  await page.getByRole("link", { name: "Team Rocha" }).click();
  await expect(page).toHaveURL(/\/plataforma\/organizacoes\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { name: "Team Rocha", level: 1 })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Faturas" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Menu Principal" }).getByRole("link", { name: "Organizações" })).toHaveAttribute("aria-current", "page");
  await expect(page.locator("header").first()).toBeVisible();
  // RF-PNL-04: o Owner suspende e reativa pela ficha; a situação muda e o aviso aparece.
  await page.getByRole("button", { name: "Suspender" }).click();
  await page.getByLabel("Motivo").fill("Inadimplência confirmada");
  await page.getByRole("button", { name: "Sim, Suspender" }).click();
  await expect(page.getByText("Assinatura suspensa.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Reativar" })).toBeVisible();
  await page.getByRole("button", { name: "Reativar" }).click();
  await page.getByRole("button", { name: "Sim, Reativar" }).click();
  await expect(page.getByRole("button", { name: "Suspender" })).toBeVisible();
  await page.getByRole("navigation", { name: "Você Está em" }).getByRole("link", { name: "Organizações" }).click();
  await expect(page).toHaveURL(/\/plataforma\/organizacoes$/);
  await expect(page.getByRole("heading", { name: "Plataforma › Organizações", level: 1 })).toBeVisible();

  // RF-PNL-08: Avisos e Novidades abre dentro da moldura; o Dono publica um aviso e uma nota de versão.
  const menu = page.getByRole("navigation", { name: "Menu Principal" });
  await menu.getByRole("link", { name: "Avisos e Novidades" }).click();
  await expect(page).toHaveURL(/\/plataforma\/avisos$/);
  await expect(page.getByRole("heading", { name: "Plataforma › Avisos e Novidades", level: 1 })).toBeVisible();
  await expect(menu.getByRole("link", { name: "Avisos e Novidades" })).toHaveAttribute("aria-current", "page");
  await expect(page.locator("header").first()).toBeVisible();
  await page.getByRole("button", { name: "Novo aviso" }).click();
  await page.getByLabel(/Título/).fill("Aviso do teste");
  await page.getByLabel(/Texto/).fill("Texto do aviso do teste");
  await page.getByRole("button", { name: "Publicar" }).click();
  await expect(page.getByText("Aviso publicado.")).toBeVisible();
  await expect(page.getByText("Aviso do teste")).toBeVisible();
  await page.getByRole("tab", { name: "Notas de Versão" }).click();
  await expect(page).toHaveURL(/aba=notas/);
  await expect(page.getByText("Cobranças mais claras")).toBeVisible();

  // Sair e entrar como Coordenadora: /plataforma é "página não encontrada" na moldura dela.
  await page.getByRole("button", { name: /Menu da Conta/ }).first().click();
  await page.getByRole("menuitem", { name: /Sair da Conta/ }).click();
  await expect(page).toHaveURL(/\/entrar/);
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  await page.evaluate(`history.pushState({}, "", "/plataforma"); dispatchEvent(new PopStateEvent("popstate"))`);
  await expect(page.getByRole("heading", { name: "Página Não Encontrada" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Menu Principal" }).first()).toBeVisible();
});

// RF-PNL-14 (issue 1176, RNF-56): o Dono recupera o acesso de uma conta dentro da moldura, também a 360 px.
test("plataforma: o Dono desliga as duas etapas de quem perdeu o celular e os códigos", async ({ page }) => {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("plataforma@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.getByLabel("Código").fill("123456");
  await page.getByRole("navigation", { name: "Menu Principal" }).getByRole("link", { name: "Organizações" }).click();
  await expect(page.getByRole("heading", { name: "Plataforma › Organizações", level: 1 })).toBeVisible();
  await expect(page.locator("header").first()).toBeVisible();
  await page.setViewportSize({ width: 360, height: 800 });
  await page.getByRole("button", { name: "Recuperar Acesso de uma Conta" }).click();
  const dialog = page.getByRole("dialog", { name: "Recuperar Acesso de uma Conta" });
  await dialog.getByLabel("E-mail da Conta").fill("duas@exemplo.com");
  await dialog.getByRole("button", { name: "Buscar" }).click();
  await expect(dialog.getByText("Coordenador · Academia Alfa")).toBeVisible();
  await dialog.getByLabel("Motivo").selectOption("DEVICE_LOST");
  await dialog.getByLabel("Documento Conferido").selectOption("CNH");
  expect(await page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")).toBeLessThanOrEqual(0);
  await dialog.getByRole("button", { name: "Continuar" }).click();
  const confirm = page.getByRole("dialog", { name: "Confirme que É Você" });
  await confirm.getByLabel("Senha").fill("segredo123");
  await confirm.getByLabel("Código do App ou de Reserva").fill("123456");
  await confirm.getByRole("button", { name: "Confirmar" }).click();
  await expect(page.getByText("Duas etapas desligadas. Ana Lima recebeu um e-mail para criar a senha nova.")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});
