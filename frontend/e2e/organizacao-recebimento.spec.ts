import { createRequire } from "node:module";
import { expect, test, type Page } from "@playwright/test";

const axePath = createRequire(import.meta.url).resolve("axe-core/axe.min.js");

const UNIT = "/configuracoes/unidades/00000000-0000-0000-0000-000000000021";
const TAB = "/configuracoes/organizacao?aba=recebimento";

// A sessão simulada vive na memória da página: a navegação é feita pelo roteador, sem recarregar de verdade.
async function open(page: Page, path: string) {
  await page.evaluate(`history.pushState({}, "", ${JSON.stringify(path)}); dispatchEvent(new PopStateEvent("popstate"))`);
}
const noSideScroll = async (page: Page) => expect(await page.evaluate("document.documentElement.scrollWidth")).toBeLessThanOrEqual(360);
const accessible = async (page: Page) => {
  await page.addScriptTag({ path: axePath });
  expect(await page.evaluate(async () => (await (globalThis as unknown as { axe: { run: () => Promise<{ violations: unknown[] }> } }).axe.run()).violations)).toEqual([]);
};

// RF-PAG-01 (issue 1006): conectar na organização, escolher na unidade, desconectar com a senha, faixa vermelha e reconectar; dentro da moldura e a 360 px.
for (const scheme of ["light", "dark"] as const) {
  test(`@critical contas de recebimento: conectar, escolher na unidade, desconectar e reconectar (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await page.goto("/entrar");
    await page.getByLabel("E-mail").fill("ana@exemplo.com");
    await page.getByLabel("Senha").fill("segredo123");
    await page.getByRole("button", { name: "Entrar" }).click();
    await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();

    await open(page, TAB);
    await expect(page.getByRole("navigation").first()).toBeVisible();
    await expect(page.getByRole("heading", { name: "Nenhuma Conta Conectada" })).toBeVisible();
    await page.getByRole("button", { name: "Conectar Conta" }).click();
    await page.getByLabel("Apelido da Conta").fill("Matriz");
    await page.getByRole("dialog").getByRole("button", { name: "Conectar", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Matriz" })).toBeVisible();
    await expect(page.getByText("Padrão", { exact: true })).toBeVisible();
    await page.setViewportSize({ width: 360, height: 740 });
    await noSideScroll(page);
    await accessible(page);

    await open(page, `${UNIT}?aba=payments`);
    await expect(page.getByText("Conectado", { exact: true })).toBeVisible();
    await page.getByLabel("Conta que Recebe").selectOption({ label: "Não usar pagamento online" });
    await page.getByRole("button", { name: "Salvar Conta" }).click();
    await expect(page.getByText("Sem pagamento online", { exact: true })).toBeVisible();
    await expect(page.getByRole("switch", { name: /online/ })).toHaveCount(0);
    await noSideScroll(page);
    await accessible(page);
    await page.getByLabel("Conta que Recebe").selectOption({ label: "Conta padrão da organização" });
    await page.getByRole("button", { name: "Salvar Conta" }).click();
    await expect(page.getByText("Conectado", { exact: true })).toBeVisible();

    await open(page, TAB);
    await page.getByRole("button", { name: "Desconectar: Matriz" }).click();
    await expect(page.getByRole("dialog")).toContainText("Unidade Centro");
    await page.getByRole("button", { name: "Sim, Desconectar" }).click();
    await page.getByLabel("Senha").fill("segredo123");
    await page.getByRole("button", { name: "Confirmar" }).click();
    await expect(page.getByRole("button", { name: "Reconectar: Matriz" })).toBeVisible();

    await open(page, "/");
    const banner = page.getByRole("region", { name: "Avisos de pagamentos" });
    await expect(banner.getByText(/Mercado Pago desconectado/).first()).toBeVisible();
    await banner.getByRole("link").first().click();
    await page.getByRole("button", { name: "Reconectar: Matriz" }).click();
    await expect(page.getByRole("button", { name: "Desconectar: Matriz" })).toBeVisible();
    await noSideScroll(page);
  });
}
