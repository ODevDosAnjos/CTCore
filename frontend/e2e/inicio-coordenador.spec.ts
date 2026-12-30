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
const zero = { overdueCents: 0, overdueCount: 0, dueTodayCount: 0, pendingProofs: 0, blockingSoonCount: 0, openRequests: 0, termPendingCount: 0, incompleteCount: 0, emailProblemCount: 0, classesWithoutHeadCount: 0 };
const home: MswOverride = {
  method: "get",
  path: "/home/coordinator",
  status: 200,
  body: {
    activeStudents: 190, receivedCents: 2757000, receivedPreviousCents: 2500000, refundedCents: 0, monthDueCents: 3000000, studentsIn: 9, studentsOut: 3, overdueCents: 385500, overdueCount: 23, termPendingCount: 4, incompleteCount: 0, emailProblemCount: 0,
    units: [
      { ...zero, id: CENTRO, name: "Unidade Centro", activeStudents: 128, receivedCents: 1845000, receivedPreviousCents: 1600000, overdueCents: 287500, overdueCount: 17, pendingProofs: 3, blockingSoonCount: 2 },
      { ...zero, id: NORTE, name: "Unidade Norte", activeStudents: 64, receivedCents: 912000, receivedPreviousCents: 900000, overdueCents: 98000, overdueCount: 6, pendingProofs: 1, openRequests: 2, termPendingCount: 4 },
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

test("@critical Início do Coordenador: cada número abre a lista filtrada na unidade certa, e o Previsto abre as próximas mensalidades", async ({ page, msw }) => {
  await msw.override(reachable);
  await msw.override(home);
  await login(page);
  // RNF-56: dentro da moldura da gestão.
  const nav = page.getByRole("navigation", { name: "Menu Principal" });
  await expect(nav).toBeVisible();
  const attention = page.getByRole("region", { name: "Precisa de Atenção" });
  const back = () => page.evaluate(`history.pushState({}, "", "/"); dispatchEvent(new PopStateEvent("popstate"))`);
  const unit = (name: string) => page.getByRole("button", { name: `Unidade ativa: ${name}` }).first();

  await attention.getByRole("button", { name: "Cobranças em atraso: 23" }).click();
  await expect(page).toHaveURL(/\/cobrancas\/atrasados$/);
  await expect(unit("Todas as Unidades")).toBeVisible();

  await back();
  await attention.getByRole("button", { name: "Comprovantes em conferência, Unidade Norte: 1" }).click();
  await expect(page).toHaveURL(/\/cobrancas\/conferencia$/);
  await expect(unit("Unidade Norte")).toBeVisible();
  await expect(nav).toBeVisible();

});

test("Início do Coordenador: bloqueios de uma unidade abrem os Atrasos filtrados e a etiqueta remove o filtro", async ({ page, msw }) => {
  await msw.override(reachable);
  await msw.override(home);
  await login(page);
  const attention = page.getByRole("region", { name: "Precisa de Atenção" });
  const unit = (name: string) => page.getByRole("button", { name: `Unidade ativa: ${name}` }).first();
  await attention.getByRole("button", { name: "Bloqueios nos próximos 5 dias, Unidade Centro: 2" }).click();
  await expect(page).toHaveURL(/\/cobrancas\/atrasados\?faixa=BLOCKING_SOON$/);
  await expect(unit("Unidade Centro")).toBeVisible();
  await page.getByRole("button", { name: "Remover filtro Bloqueiam nos próximos 5 dias" }).click();
  await expect(page).toHaveURL(/\/cobrancas\/atrasados$/);
});

test("Início do Coordenador: o Previsto para o dia 1º abre Próximas mensalidades", async ({ page, msw }) => {
  await msw.override(reachable);
  await msw.override(home);
  await login(page);
  await page.getByRole("link", { name: /mensalidades?$/ }).filter({ hasText: /^\d/ }).click();
  await expect(page).toHaveURL(/\/cobrancas\/proximas-mensalidades$/);
  await expect(page.getByRole("navigation", { name: "Menu Principal" })).toBeVisible();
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
    await expect(page.getByRole("region", { name: "Por Unidade" })).toBeVisible();
    expect(await page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")).toBe(true);
  });
}
