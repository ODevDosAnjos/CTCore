import { createRequire } from "node:module";
import { expect, test, type Page } from "@playwright/test";

// RF-CAD-05: fluxo crítico "organização nova do cadastro até cobrar o primeiro aluno". O simulado não cria conta: depois de ativar, entra o Coordenador dele.
const axePath = createRequire(import.meta.url).resolve("axe-core/axe.min.js");
const CENTRO = "00000000-0000-0000-0000-000000000021";
const JIU_JITSU = "00000000-0000-0000-0000-000000000103";
const CPF_ADULTO = "52998224725";

async function call(page: Page, path: string, body: unknown) {
  const status = await page.evaluate(
    async ([p, b]) => (await fetch(`/api/v1${p}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b) })).status,
    [path, body] as const,
  );
  expect(status, path).toBeLessThan(300);
}

async function noOverflow(page: Page) {
  expect(await page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")).toBe(true);
}

async function entrar(page: Page) {
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Olá, Ana", level: 1 })).toBeVisible();
}

test("@critical Organização nova do cadastro até cobrar o primeiro aluno", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-04T15:00:00-03:00") });
  await page.goto("/cadastro/confirmar-email/valido");
  await page.getByRole("button", { name: "Continuar o Cadastro" }).click();
  for (const name of [/Termos de uso/, /tratamento de dados/, /política de privacidade/]) await page.getByRole("checkbox", { name }).check();
  await page.getByRole("button", { name: /^Pagar R\$/ }).click();
  await page.getByRole("button", { name: "Aprovar" }).click();
  await page.getByRole("link", { name: "Voltar ao Sistema" }).click();
  await expect(page.getByRole("heading", { name: "Sua Academia Está Ativa" })).toBeVisible();
  await page.getByRole("link", { name: "Entrar" }).click();
  await entrar(page);

  await call(page, `/modalities/${JIU_JITSU}/activation`, { active: true });
  await call(page, `/units/${CENTRO}/modalities/${JIU_JITSU}`, { offered: true });
  await page.setViewportSize({ width: 360, height: 740 });
  const card = page.getByRole("region", { name: "Primeiros Passos" });
  await expect(card.getByText("5 de 10")).toBeVisible();
  await noOverflow(page);
  await card.getByRole("link", { name: "Cadastrar alunos" }).click();

  await expect(page.getByText(/Etapa 1 de 4/)).toBeVisible();
  await page.getByLabel("CPF do Aluno").fill(CPF_ADULTO);
  await page.getByRole("button", { name: "É Este Aluno, Continuar" }).click();
  await page.getByLabel("Modalidade", { exact: true }).selectOption({ label: "Jiu-Jitsu" });
  const turma = page.getByLabel("Turma Principal");
  await turma.selectOption((await turma.locator("option", { hasText: "Jiu-Jitsu Adulto" }).first().getAttribute("value"))!);
  await page.getByLabel("Plano", { exact: true }).selectOption({ label: "Jiu-Jitsu Livre" });
  await page.getByRole("button", { name: "Adicionar", exact: true }).click();
  await page.getByRole("button", { name: "Continuar" }).click();
  await page.getByRole("button", { name: "Concluir Matrícula" }).click();
  const charges = page.getByRole("region", { name: "Registrar Pagamento Agora" });
  await expect(charges.getByText("Mensalidade: R$ 200,00")).toBeVisible();
  await noOverflow(page);
});

for (const scheme of ["light", "dark"] as const) {
  test(`Primeiros Passos: na moldura, a 360 px e sem violações no axe (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto("/entrar");
    await entrar(page);
    await expect(page.getByRole("banner")).toBeVisible();
    await expect(page.getByRole("region", { name: "Primeiros Passos" })).toBeVisible();
    await noOverflow(page);
    await page.addScriptTag({ path: axePath });
    const violations = await page.evaluate<string[]>("window.axe.run('main').then((r) => r.violations.map((v) => v.id))");
    expect(violations).toEqual([]);
  });
}
