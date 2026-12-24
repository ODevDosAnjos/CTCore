import { createRequire } from "node:module";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

const axePath = createRequire(import.meta.url).resolve("axe-core/axe.min.js");
const violations = async (page: Page) => {
  await page.addScriptTag({ path: axePath });
  return page.evaluate(async () => (await (globalThis as unknown as { axe: { run: () => Promise<{ violations: unknown[] }> } }).axe.run()).violations);
};
const noOverflow = (page: Page) => page.evaluate("document.documentElement.scrollWidth <= window.innerWidth");
const CENTRO = "00000000-0000-0000-0000-000000000021";

// recarregar perderia o estado simulado: navega pelo histórico
const go = (page: Page, path: string) => page.evaluate(`history.pushState({}, "", ${JSON.stringify(path)}); dispatchEvent(new PopStateEvent("popstate"))`);

// A Coordenação conecta a unidade Centro ao pagamento online e o aluno entra de novo.
const connectCentro = (page: Page) =>
  page.evaluate(async (unit) => {
    const post = (path: string, body?: unknown) => fetch(`/api/v1${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
    await post("/auth/login", { email: "ana@exemplo.com", password: "segredo123" });
    const r = await post(`/units/${unit}/payment-connection`);
    if (!r.ok) throw new Error(`conexão do caso: ${r.status}`);
    await post("/auth/login", { email: "aluno@exemplo.com", password: "segredo123" });
  }, CENTRO);

// Abre "Trocar de Turma" e devolve as modalidades ativas que o portal oferece.
async function activeModalities(page: Page) {
  await go(page, "/portal/pedidos");
  await page.getByRole("button", { name: "Pedir: Trocar de Turma" }).click();
  const dialog = page.getByRole("dialog");
  const options = dialog.getByLabel(/^Modalidade/).locator("option");
  await expect(options.filter({ hasText: "Judô" })).toHaveCount(1);
  const texts = (await options.allTextContents()).join("|");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await go(page, "/portal/inicio");
  return texts;
}

// Fluxo crítico (issue 111, RN-INA-01 e 05): atraso, bloqueio, pagamento no cartão e modalidade de volta. O prazo e o aviso são provados no servidor.
test.describe("bloqueio por atraso e reativação a 360 px", () => {
  test.use({ viewport: { width: 360, height: 740 } });

  for (const scheme of ["light", "dark"] as const) {
    test(`@critical aluno bloqueado paga a cobrança vencida no cartão e volta a Ativo (${scheme})`, async ({ page }) => {
      await page.clock.install({ time: new Date("2026-12-16T12:00:00-03:00") });
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto("/entrar");
      await page.waitForFunction("window.__mswBlockOverdue");
      await page.evaluate("window.__mswBlockOverdue()");
      await page.getByLabel("E-mail").fill("aluno@exemplo.com");
      await page.getByLabel("Senha").fill("segredo123");
      await page.getByRole("button", { name: "Entrar" }).click();
      await expect(page.getByRole("heading", { name: /^Olá/ })).toBeVisible();
      await connectCentro(page);

      expect(await activeModalities(page)).not.toContain("Jiu-Jitsu");

      await go(page, "/portal/financeiro");
      const open = page.getByRole("region", { name: "Em Aberto" });
      await open.getByRole("checkbox", { name: "Selecionar Cobrança" }).first().check(); // a vencida vem primeiro
      await open.getByRole("button", { name: /^Pagar R\$\s180,00$/ }).click();
      const choice = page.getByRole("dialog", { name: "Pagar" });
      await choice.getByRole("radio", { name: "Cartão de crédito" }).check();
      await choice.getByRole("button", { name: /^Pagar R\$\s180,00 no cartão$/ }).click();
      const card = page.getByRole("dialog", { name: "Pagar com Cartão" });
      await card.getByRole("textbox", { name: /^Número do cartão/ }).fill("4242424242424242");
      await card.getByRole("textbox", { name: /^Nome impresso no cartão/ }).fill("Fulano de Teste");
      await card.getByRole("textbox", { name: /^Validade/ }).fill("12/30");
      await card.getByRole("textbox", { name: /^Código de segurança/ }).fill("123");
      expect(await noOverflow(page)).toBe(true);
      expect(await violations(page)).toEqual([]);
      await card.getByRole("button", { name: /^Pagar R\$\s180,00$/ }).click();
      await expect(page.getByRole("dialog").getByText("Cartão de crédito")).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog")).toBeHidden();

      expect(await activeModalities(page)).toContain("Jiu-Jitsu");
    });
  }
});
