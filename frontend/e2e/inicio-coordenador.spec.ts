import type { Page } from "@playwright/test";
import { expect, test, type MswOverride } from "./support/msw";

// RF-INI-01: Início do Coordenador dentro da moldura, com atalhos que escolhem a unidade no topo e abrem a tela que resolve.
const CENTRO = "00000000-0000-0000-0000-000000000021";
const NORTE = "00000000-0000-0000-0000-000000000022";
const reachable: MswOverride = {
  method: "get",
  path: "/units/reachable",
  status: 200,
  body: { allUnits: true, units: [{ id: CENTRO, name: "Unidade Centro", shortName: "alfa-centro" }, { id: NORTE, name: "Unidade Norte", shortName: "alfa-norte" }] },
};
const home: MswOverride = {
  method: "get",
  path: "/home/coordinator",
  status: 200,
  body: {
    activeStudents: 190, receivedCents: 2757000, receivableCents: 1372000, overdueCents: 385500, overdueCount: 23,
    units: [
      { id: CENTRO, name: "Unidade Centro", activeStudents: 128, receivedCents: 1845000, pendingProofs: 3, openRequests: 0 },
      { id: NORTE, name: "Unidade Norte", activeStudents: 64, receivedCents: 912000, pendingProofs: 1, openRequests: 2 },
    ],
    deletionRequests: [{ id: "00000000-0000-0000-0000-0000000000d1", requestedAt: "2026-10-01T12:00:00Z", dueAt: "2026-10-16T12:00:00Z", students: [{ id: "00000000-0000-0000-0000-000000000702", name: "Aluno Teste" }] }],
  },
};

async function login(page: Page) {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Olá, Ana", level: 1 })).toBeVisible();
}

test("@critical Início do Coordenador: resumo na moldura, atalho de Comprovantes escolhe a unidade e Em atraso abre os atrasados", async ({ page, msw }) => {
  await msw.override(reachable);
  await msw.override(home);
  await login(page);
  // RNF-56: dentro da moldura da gestão.
  const nav = page.getByRole("navigation", { name: "Menu Principal" });
  await expect(nav).toBeVisible();
  const pendings = page.getByRole("region", { name: "Pendências por Unidade" });
  await expect(pendings.getByRole("row", { name: /Todas as Unidades/ })).toBeVisible();
  await expect(page.getByText("Bem-vindo ao ctcore")).toHaveCount(0);

  await pendings.getByRole("button", { name: "Comprovantes da Unidade Norte: 1" }).click();
  await expect(page).toHaveURL(/\/cobrancas\/conferencia$/);
  await expect(page.getByRole("button", { name: "Unidade ativa: Unidade Norte" }).first()).toBeVisible();
  await expect(nav).toBeVisible();

  await page.evaluate(`history.pushState({}, "", "/"); dispatchEvent(new PopStateEvent("popstate"))`);
  await page.getByRole("link", { name: "23 cobranças" }).click();
  await expect(page).toHaveURL(/\/cobrancas\/atrasados$/);
});

test("Início do Coordenador: pedido de exclusão abre a ficha do aluno dentro da moldura", async ({ page, msw }) => {
  await msw.override(reachable);
  await msw.override(home);
  await login(page);
  const section = page.getByRole("region", { name: "Pedidos de Exclusão de Dados" });
  await expect(section).toBeVisible();
  await section.getByRole("link", { name: "Aluno Teste" }).click();
  await expect(page).toHaveURL(/\/alunos\/00000000-0000-0000-0000-000000000702$/);
  await expect(page.getByRole("navigation", { name: "Menu Principal" })).toBeVisible();
});

for (const width of [360, 1440]) {
  test(`Início do Coordenador a ${width} px não rola para o lado`, async ({ page, msw }) => {
    await page.setViewportSize({ width, height: 900 });
    await msw.override(reachable);
    await msw.override(home);
    await login(page);
    await expect(page.getByRole("region", { name: "Pendências por Unidade" })).toBeVisible();
    expect(await page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")).toBe(true);
  });
}
