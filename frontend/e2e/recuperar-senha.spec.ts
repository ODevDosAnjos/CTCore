import { expect, test } from "@playwright/test";

// RF-ACE-03: pede o link (mesma mensagem), cria a senha pelo link, entra; link vencido explica.
test("@critical Recuperação de senha", async ({ page }) => {
  await page.goto("/entrar");
  await page.getByRole("link", { name: "Esqueci Minha Senha" }).click();
  // issue 805: o login também tem "E-mail"; sem esperar a tela nova, o fill cai no campo antigo e o POST não sai.
  await expect(page.getByRole("heading", { name: "Esqueci Minha Senha" })).toBeVisible();
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  // #683: sob carga o POST do MSW passa de 5 s; espera a resposta (limite do teste) antes de afirmar a mensagem.
  const resposta = page.waitForResponse((r) => r.url().includes("/auth/password-reset") && r.request().method() === "POST");
  await page.getByRole("button", { name: "Enviar Link" }).click();
  await resposta;
  await expect(page.getByText("Confira o spam.", { exact: false })).toBeVisible();

  await page.goto("/redefinir-senha/valido");
  const botao = page.getByRole("button", { name: "Criar Senha e Entrar" });
  await page.getByLabel("Nova Senha", { exact: true }).fill("fraca");
  await page.getByLabel("Repita a Nova Senha").fill("fraca");
  await expect(botao).toBeDisabled();
  await page.getByLabel("Nova Senha", { exact: true }).fill("Senha123");
  await page.getByLabel("Repita a Nova Senha").fill("Senha123");
  await expect(botao).toBeEnabled();
  await botao.click();
  await expect(page.getByRole("heading", { name: /Bem-vindo ao ctcore|^Olá/ })).toBeVisible();
  await expect(page).toHaveURL(/\/$/);

  await page.goto("/redefinir-senha/vencido");
  await page.getByLabel("Nova Senha", { exact: true }).fill("Senha123");
  await page.getByLabel("Repita a Nova Senha").fill("Senha123");
  await page.getByRole("button", { name: "Criar Senha e Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Este Link Venceu" })).toBeVisible();
});

// RN-ACE-17 (#1171): com as duas etapas ligadas, a senha nova vale, mas a entrada espera o código; recarregar não perde o passo.
test("@critical Recuperação de senha com duas etapas", async ({ page }) => {
  const criarSenha = async () => {
    await page.goto("/redefinir-senha/duas-etapas");
    await page.getByLabel("Nova Senha", { exact: true }).fill("Senha123");
    await page.getByLabel("Repita a Nova Senha").fill("Senha123");
    await page.getByRole("button", { name: "Criar Senha e Entrar" }).click();
    await expect(page.getByText("Senha nova criada.", { exact: false })).toBeVisible();
    await expect(page).toHaveURL(/\/entrar$/);
  };
  await criarSenha();
  await page.getByLabel("Código").fill("123456");
  await expect(page.getByRole("heading", { name: /Bem-vindo ao ctcore|^Olá/ })).toBeVisible();
  await expect(page).toHaveURL(/\/$/);

  await criarSenha();
  await page.reload();
  await expect(page.getByText("Senha nova criada.", { exact: false })).toBeVisible();
  // O MSW esquece o bilhete ao recarregar: serve de bilhete vencido, que leva ao login com o aviso.
  await page.getByLabel("Código").fill("123456");
  await expect(page.getByText("A verificação venceu", { exact: false })).toBeVisible();
  await expect(page.getByLabel("Senha", { exact: true })).toBeVisible();
});
