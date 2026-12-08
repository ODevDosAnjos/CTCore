import type { Page } from "@playwright/test";
import { expect, test } from "./support/msw";

// RF-ORG-10: Configurações › Visão geral abre pelo menu dentro da moldura, a célula leva à aba da unidade e o quadro rola dentro do cartão.
async function loginAs(page: Page, email: string) {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: /Bem-vindo ao ctcore|^Olá/ })).toBeVisible();
}

const CENTRO = "00000000-0000-0000-0000-000000000021";

test("@critical Visão geral: abre pelo menu dentro da moldura e a célula leva à aba da unidade", async ({ page }) => {
  await loginAs(page, "ana@exemplo.com");
  const nav = page.getByRole("navigation", { name: "Menu Principal" });
  await nav.getByText("Configurações", { exact: true }).click();
  await nav.getByRole("link", { name: "Visão Geral" }).click();
  await expect(page).toHaveURL(/\/configuracoes\/visao-geral$/);
  await expect(page.getByRole("heading", { name: "Visão Geral", level: 1 })).toBeVisible();
  // RNF-56: dentro da moldura, com o item ativo no menu.
  await expect(nav.getByRole("link", { name: "Visão Geral" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("region", { name: "Por Pessoa" })).toBeVisible();

  const reminders = page.getByRole("row").filter({ has: page.getByRole("rowheader", { name: "Lembretes Ligados" }) });
  await reminders.getByRole("link", { name: "4 de 4" }).click();
  await expect(page).toHaveURL(new RegExp(`/configuracoes/unidades/${CENTRO}\\?aba=reminders$`));
  await expect(page.getByRole("heading", { name: "Unidade Centro", level: 1 })).toBeVisible();
});

// CA14: oito unidades; a página não rola para o lado, o cartão rola e a primeira coluna continua à vista.
for (const width of [360, 1440]) {
  test(`Visão geral com oito unidades a ${width} px: rola dentro do cartão com a primeira coluna fixa`, async ({ page, msw }) => {
    await page.setViewportSize({ width, height: 900 });
    const units = Array.from({ length: 8 }, (_, i) => ({
      id: `00000000-0000-0000-0000-0000000006${String(i).padStart(2, "0")}`, name: `Unidade Sintética ${i + 1}`, shortName: `sintetica-${i + 1}`,
      administratorCount: 1, enrollmentFeeEnabled: true, enrollmentFeeCents: 8000, dueDay: 10, remindersOn: 4, directoryEnabled: false, linksOn: 2,
      portalRequestsOn: 3, trialLimit: 2, teacherPermissionsOn: 4, modalities: [{ id: "m", name: "Jiu-Jitsu" }],
    }));
    await msw.override({ method: "get", path: "/organization/overview", status: 200, body: { units, people: null } });
    await loginAs(page, "ana@exemplo.com");
    await page.evaluate(`history.pushState({}, "", "/configuracoes/visao-geral"); dispatchEvent(new PopStateEvent("popstate"))`);
    const label = page.getByRole("rowheader", { name: "Taxa de Matrícula" });
    await expect(label).toBeVisible();

    expect(await page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")).toBe(true);
    const scroller = page.getByRole("region", { name: "Por Unidade" }).locator("div.overflow-x-auto");
    const sizes = await scroller.evaluate((el) => ({ scroll: el.scrollWidth, client: el.clientWidth }));
    expect(sizes.scroll).toBeGreaterThan(sizes.client);
    const before = await label.boundingBox();
    await scroller.evaluate((el) => el.scrollTo({ left: el.scrollWidth }));
    await expect(page.getByRole("columnheader", { name: "Unidade Sintética 8" })).toBeInViewport();
    const after = await label.boundingBox();
    expect(after?.x).toBe(before?.x);
    await expect(label).toBeInViewport();
  });
}
