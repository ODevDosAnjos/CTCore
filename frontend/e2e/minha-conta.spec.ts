import { createRequire } from "node:module";
import { expect, test, type Page } from "@playwright/test";

const axePath = createRequire(import.meta.url).resolve("axe-core/axe.min.js");
const violations = async (page: Page) => {
  await page.addScriptTag({ path: axePath });
  return page.evaluate(async () => (await (globalThis as unknown as { axe: { run: () => Promise<{ violations: unknown[] }> } }).axe.run()).violations);
};

async function login(page: Page, email: string) {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: /Bem-vindo ao ctcore|^Olá/ })).toBeVisible();
}

// RF-ACE-04 / RN-ACE-20: trocar a senha em Minha conta encerra as outras sessões e mantém a atual.
// O MSW vive em cada aba, então a "outra sessão" é a do aparelho listado pelo mock; o 401 dela é provado no back-end (SessionListIT).
test("@critical troca de senha encerrando as outras sessões", async ({ page }) => {
  await login(page, "ana@exemplo.com");

  await page.getByRole("button", { name: /Menu da conta/i }).click();
  await page.getByRole("menuitem", { name: "Minha Conta" }).click();
  await expect(page.getByRole("heading", { name: "Minha Conta", level: 1 })).toBeVisible();
  await page.getByRole("tab", { name: "Segurança" }).click();
  await expect(page.getByText("Safari em iOS")).toBeVisible();
  await page.getByRole("button", { name: "Trocar Senha" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Senha Atual").fill("Atual12345");
  await dialog.locator("#acc-senha").fill("NovaSenha123");
  await dialog.getByLabel("Confirmar Senha").fill("NovaSenha123");
  await dialog.getByRole("button", { name: "Trocar Senha" }).click();

  await expect(dialog).toBeHidden();
  await expect(page.getByTestId("toast-live").getByText(/Senha alterada/)).toBeVisible();
  await expect(page.getByText("Safari em iOS")).toHaveCount(0);
  await expect(page.getByText("Chrome em Windows")).toBeVisible();
  await expect(page.getByText("Este Aparelho")).toBeVisible();
});

// #762, RNF-56, RNF-57: as abas dentro da moldura, com F5 e sem rolagem horizontal a 360 px.
const ABAS = [
  ["perfil", "Perfil"],
  ["seguranca", "Segurança"],
  ["notificacoes", "Notificações"],
  ["privacidade", "Privacidade"],
] as const;
// #905, RF-POR-07: o Aluno e o Responsável têm também a aba Meus Dados, depois de Perfil.
const ABAS_PORTAL = [ABAS[0], ["meus-dados", "Meus Dados"], ...ABAS.slice(1)] as const;

for (const [area, email, abas, conteudo] of [
  ["gestão", "ana@exemplo.com", ABAS, ["Meus Vínculos", "Sessões Ativas", "Sino da Gestão", "Baixar Meus Dados"]],
  ["portal", "aluno@exemplo.com", ABAS_PORTAL, ["Meus Vínculos", "Dados Pessoais", "Sessões Ativas", "Preferências de E-mail", "Baixar Meus Dados"]],
] as const) {
  test(`Minha conta (${area}): as abas dentro da moldura, F5 e 360 px`, async ({ page }) => {
    await login(page, email);
    await page.getByRole("button", { name: /Menu da conta/i }).click();
    await page.getByRole("menuitem", { name: "Minha Conta" }).click();
    const main = page.getByRole("main");
    await expect(main.getByRole("tab")).toHaveText(abas.map(([, nome]) => nome));
    for (const [i, [id, nome]] of abas.entries()) {
      await main.getByRole("tab", { name: nome }).click();
      await expect(page).toHaveURL(new RegExp(`aba=${id}$`));
      await page.reload();
      await expect(main.getByRole("tab", { name: nome })).toHaveAttribute("aria-selected", "true");
      await expect(main.getByRole("heading", { name: conteudo[i] })).toBeVisible();
      await expect(page.getByRole("banner").first()).toBeVisible();
    }

    await page.setViewportSize({ width: 360, height: 800 });
    for (const [i, [id]] of abas.entries()) {
      await page.goto(`/conta?aba=${id}`);
      const alvo = main.getByRole("heading", { name: conteudo[i] });
      await expect(alvo).toBeVisible();
      expect(await page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")).toBeLessThanOrEqual(0);
    }
  });
}

// #763: Perfil dentro da moldura da gestão. PNG fictício de 1 pixel, gerado aqui.
test("Perfil: salva nome e telefone, envia a foto, vê no topo e remove, também a 360 px", async ({ page }) => {
  await login(page, "ana@exemplo.com");
  await page.getByRole("button", { name: /Menu da conta/i }).click();
  await page.getByRole("menuitem", { name: "Minha Conta" }).click();
  const main = page.getByRole("main");
  const top = page.getByRole("banner").first();
  await main.getByRole("tab", { name: "Perfil" }).click();

  await main.getByRole("textbox", { name: /^Nome/ }).fill("Ana Fictícia");
  await main.getByRole("textbox", { name: "Telefone" }).fill("21999990000");
  await main.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByText("Dados salvos.")).toBeVisible();
  await expect(top.getByText("Ana Fictícia")).toBeVisible();

  await main.getByLabel("Arquivo da Foto").setInputFiles({
    name: "foto.png",
    mimeType: "image/png",
    buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAHnOcQAAAAABJRU5ErkJggg==", "base64"),
  });
  await page.getByRole("dialog", { name: "Cortar a Foto" }).getByRole("button", { name: "Usar Este Corte" }).click();
  await expect(page.getByText("Foto salva.")).toBeVisible();
  await expect(top.locator("img[src^='data:image/png']")).toBeVisible();

  await page.setViewportSize({ width: 360, height: 800 });
  expect(await page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")).toBeLessThanOrEqual(0);

  await main.getByRole("button", { name: "Remover Foto" }).click();
  await expect(page.getByText("Foto removida.")).toBeVisible();
  await expect(top.locator("img[src^='data:image/png']")).toHaveCount(0);
});

// issue 764: baixar os próprios dados na gestão, dentro da moldura e também a 360 px.
test("Privacidade: baixa o arquivo dos meus dados, também a 360 px", async ({ page }) => {
  await login(page, "ana@exemplo.com");
  await page.getByRole("button", { name: /Menu da conta/i }).click();
  await page.getByRole("menuitem", { name: "Minha Conta" }).click();
  const main = page.getByRole("main");
  await main.getByRole("tab", { name: "Privacidade" }).click();
  await expect(page.getByRole("banner").first()).toBeVisible();
  await page.setViewportSize({ width: 360, height: 800 });
  expect(await page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")).toBeLessThanOrEqual(0);
  const download = page.waitForEvent("download");
  await main.getByRole("button", { name: "Baixar Meus Dados" }).click();
  expect((await download).suggestedFilename()).toBe("meus-dados-ctcore.json");
});

// RN-ACE-25 (issue 631): Atividade recente dentro da moldura; "Não Fui Eu" abre a troca de senha; 360 px e axe nos dois temas.
for (const [area, email] of [
  ["gestão", "ana@exemplo.com"],
  ["portal", "aluno@exemplo.com"],
] as const) {
  for (const scheme of ["light", "dark"] as const) {
    test(`Atividade recente (${area}, ${scheme}): na moldura, Não fui eu abre Trocar senha, 360 px e axe`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await login(page, email);
      await page.goto("/conta?aba=seguranca");
      const main = page.getByRole("main");
      const card = main.getByRole("region", { name: "Atividade Recente" });
      await expect(card).toBeVisible();
      await expect(page.getByRole("banner").first()).toBeVisible();
      await expect(card.getByText("Sessão Encerrada por Outro Aparelho")).toBeVisible();
      expect(await violations(page)).toEqual([]);

      await card.getByRole("button", { name: /^Não fui eu: Opera em Android/ }).click();
      await expect(page.getByRole("dialog", { name: "Trocar Senha" }).getByLabel("Senha Atual")).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog")).toBeHidden();

      await page.setViewportSize({ width: 360, height: 800 });
      await expect(card.getByRole("list", { name: "Atividade Recente" })).toBeVisible();
      expect(await page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")).toBeLessThanOrEqual(0);
      expect(await violations(page)).toEqual([]);
    });
  }
}
