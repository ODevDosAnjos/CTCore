import { createRequire } from "node:module";
import { expect, test } from "@playwright/test";

const axePath = createRequire(import.meta.url).resolve("axe-core/axe.min.js");

// RN-ACE-17 / RF-ACE-01 (LoginDuasEtapas): senha certa leva ao segundo passo; o código conclui o login.
test("@critical login com duas etapas: senha, segundo passo, código e área", async ({ page }) => {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("duas@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();

  await expect(page.getByRole("heading", { name: "Duas Etapas" })).toBeVisible();
  await page.getByLabel("Código").fill("000000");
  await expect(page.getByRole("alert")).toContainText("Código incorreto");

  await page.getByLabel("Código").fill("123456");
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
});

// issue 1285 (RN-ACE-31), RNF-56: confiar no computador, entrar só com a senha, ver na lista e deixar de confiar. Sem recarregar: o MSW vive em memória.
test("@critical confiar neste computador: entra só com a senha até deixar de confiar, dentro da moldura e a 360 px", async ({ page }) => {
  const enter = async () => {
    await page.getByLabel("E-mail").fill("duas@exemplo.com");
    await page.getByLabel("Senha").fill("segredo123");
    await page.getByRole("button", { name: "Entrar" }).click();
  };
  const leave = async () => {
    await page.getByRole("banner").getByRole("button", { name: /Menu da conta/i }).click();
    await page.getByRole("menuitem", { name: "Sair da Conta" }).click();
    await expect(page).toHaveURL(/\/entrar$/);
  };
  await page.goto("/entrar");
  await enter();
  await page.getByRole("checkbox", { name: "Confiar neste Computador por 7 Dias" }).check();
  await page.getByLabel("Código").fill("123456");
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  await leave();

  await enter();
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  await page.getByRole("banner").getByRole("button", { name: /Menu da conta/i }).click();
  await page.getByRole("menuitem", { name: "Minha Conta" }).click();
  const main = page.getByRole("main");
  await main.getByRole("tab", { name: "Segurança" }).click();
  await expect(page.getByRole("banner").first()).toBeVisible();
  const card = main.getByRole("region", { name: "Computadores Confiáveis" });
  await expect(card.getByText("Este Computador")).toBeVisible();
  await expect(card.getByText(/^Confiável até \d{2}\/\d{2}\/\d{4}$/)).toBeVisible();

  await page.setViewportSize({ width: 360, height: 800 });
  // issue 1054: a troca de tabela por lista é feita pelo React; medir antes dela ainda pega as tabelas do desktop.
  await expect(main.getByRole("list", { name: "Sessões Ativas" })).toBeVisible();
  await expect(main.getByRole("list", { name: "Atividade Recente" })).toBeVisible();
  const noScroll = () => page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth");
  expect(await noScroll()).toBeLessThanOrEqual(0);
  await page.addScriptTag({ path: axePath });
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    expect(await page.evaluate(async () => (await (globalThis as unknown as { axe: { run: () => Promise<{ violations: unknown[] }> } }).axe.run()).violations)).toEqual([]);
  }
  await page.emulateMedia({ colorScheme: "light" });
  await page.setViewportSize({ width: 1280, height: 800 });

  await card.getByRole("button", { name: "Deixar de confiar em Chrome em Windows" }).click();
  await expect(page.getByText("Este computador vai pedir o código no próximo login.")).toBeVisible();
  await expect(card.getByText(/Nenhum computador confiável/)).toBeVisible();
  await leave();
  await enter();
  await expect(page.getByLabel("Código")).toBeVisible();
});

// RN-ACE-24 (#628): o Coordenador exige as duas etapas dos Administradores; o Administrador sem elas configura antes de entrar.
// Sem recarregar a página: a exigência do MSW vive em memória.
test("@critical exigir duas etapas dos Administradores: o Coordenador liga e o Administrador configura antes de entrar", async ({ page }) => {
  const login = async (email: string) => {
    await page.getByLabel("E-mail").fill(email);
    await page.getByLabel("Senha").fill("segredo123");
    await page.getByRole("button", { name: "Entrar" }).click();
  };
  await page.goto("/entrar");
  await login("ana@exemplo.com");
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();

  const nav = page.getByRole("navigation", { name: "Menu Principal" });
  await nav.getByText("Configurações", { exact: true }).click();
  await nav.getByRole("link", { name: "Dados e Segurança" }).click();
  await expect(page).toHaveURL(/\/configuracoes\/dados-e-seguranca$/);
  await expect(nav).toBeVisible();
  await expect(page.getByRole("main").getByRole("heading", { level: 1, name: "Dados e Segurança" })).toBeVisible();
  await expect(page.getByRole("tab", { name: "Auditoria", selected: true })).toBeVisible();
  await page.getByRole("tab", { name: "Duas Etapas" }).click();

  const required = page.getByRole("switch", { name: "Exigir Duas Etapas dos Administradores" });
  await required.click();
  await page.getByRole("dialog").getByRole("button", { name: "Exigir Duas Etapas" }).click();
  await expect(required).toBeChecked();

  await page.getByRole("banner").getByRole("button", { name: /Menu da conta/i }).click();
  await page.getByRole("menuitem", { name: "Sair da Conta" }).click();
  await expect(page).toHaveURL(/\/entrar$/);
  await login("admin@exemplo.com");

  await expect(page.getByRole("heading", { name: "Ative as duas etapas para continuar" })).toBeVisible();
  await expect(page.getByText("A sua organização exige a verificação em duas etapas dos Administradores.")).toBeVisible();
  await expect(nav).toHaveCount(0);
  await page.getByRole("button", { name: "Ativar Duas Etapas" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("button", { name: "Agora Não" })).toHaveCount(0);
  await dialog.getByLabel("Digite o código de 6 números que aparece no app").fill("123456");
  await dialog.getByRole("button", { name: "Confirmar" }).click();
  await dialog.getByLabel("Guardei os códigos em lugar seguro").check();
  await dialog.getByRole("button", { name: "Concluir" }).click();
  await expect(page.getByRole("heading", { name: /Bem-vindo ao ctcore|^Olá/ })).toBeVisible();
  await expect(nav).toBeVisible();
});

// issue 764, RNF-56: trocar de aparelho a partir de Minha conta › Segurança, dentro da moldura e também a 360 px.
test("Segurança: contagem de códigos de reserva e troca de aparelho, também a 360 px", async ({ page }) => {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("duas@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.getByLabel("Código").fill("123456");
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  await page.getByRole("button", { name: /Menu da conta/i }).click();
  await page.getByRole("menuitem", { name: "Minha Conta" }).click();
  const main = page.getByRole("main");
  await main.getByRole("tab", { name: "Segurança" }).click();
  await expect(page.getByRole("banner").first()).toBeVisible();
  await expect(main.getByText("códigos de reserva: 8 de 10")).toBeVisible();

  await page.setViewportSize({ width: 360, height: 800 });
  // issue 1054: a troca de tabela por lista é feita pelo React; medir antes dela ainda pega as tabelas do desktop.
  await expect(main.getByRole("list", { name: "Sessões Ativas" })).toBeVisible();
  await expect(main.getByRole("list", { name: "Atividade Recente" })).toBeVisible();
  const noScroll = () => page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth");
  expect(await noScroll()).toBeLessThanOrEqual(0);
  await main.getByRole("button", { name: "Trocar de Aparelho" }).click();
  const dialog = page.getByRole("dialog", { name: "Trocar de Aparelho" });
  await dialog.getByLabel("Senha").fill("segredo123");
  await dialog.getByLabel("Código do App ou de Reserva").fill("RESERVA001");
  await dialog.getByRole("button", { name: "Continuar" }).click();
  await expect(dialog.getByAltText("QR code para o aparelho novo")).toBeVisible();
  expect(await noScroll()).toBeLessThanOrEqual(0);
  await dialog.getByLabel("Digite o código de 6 números que aparece no app").fill("123456");
  await dialog.getByRole("button", { name: "Confirmar" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("Aparelho trocado. Use o app novo no próximo acesso.")).toBeVisible();
  await expect(main.getByText("códigos de reserva: 7 de 10")).toBeVisible();
});

// issue 1176 (RN-ACE-18): sem o celular e sem os códigos, a tela do código diz a quem escrever.
test("Tela do código: sem celular nem códigos, o caminho é o suporte", async ({ page }) => {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("duas@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByLabel("Código")).toBeVisible();
  await expect(page.getByText(/Sem o celular e sem os códigos de reserva\?/)).toBeVisible();
  await expect(page.getByRole("link", { name: "suporte@ctcore.com.br" }).last()).toHaveAttribute("href", "mailto:suporte@ctcore.com.br");
});
