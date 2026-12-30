import type { Page } from "@playwright/test";
import { expect, test, type MswOverride } from "./support/msw";

// RF-INI-01: Início do Coordenador dentro da moldura, com atalhos que abrem a tela que resolve.
const CENTRO = "00000000-0000-0000-0000-000000000021";
const reachable: MswOverride = {
  method: "get",
  path: "/units/reachable",
  status: 200,
  body: { units: [{ id: CENTRO, name: "Unidade Centro", coverUrl: null }] },
};
const zero = { overdueCents: 0, overdueCount: 0, dueTodayCount: 0, pendingProofs: 0, blockingSoonCount: 0, openRequests: 0, termPendingCount: 0, incompleteCount: 0, emailProblemCount: 0, classesWithoutHeadCount: 0 };
const home: MswOverride = {
  method: "get",
  path: "/home/coordinator",
  status: 200,
  body: {
    activeStudents: 190, receivedCents: 2757000, receivedPreviousCents: 2500000, refundedCents: 0, monthDueCents: 3000000, studentsIn: 9, studentsOut: 3, overdueCents: 385500, overdueCount: 23, termPendingCount: 4, incompleteCount: 0, emailProblemCount: 0,
    units: [
      { ...zero, id: CENTRO, name: "Unidade Centro", activeStudents: 190, receivedCents: 2757000, receivedPreviousCents: 2500000, overdueCents: 385500, overdueCount: 23, pendingProofs: 4, blockingSoonCount: 2, openRequests: 2, termPendingCount: 4 },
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

test("@critical Início do Coordenador: cada número abre a lista filtrada, sem seletor de unidade", async ({ page, msw }) => {
  await msw.override(reachable);
  await msw.override(home);
  await login(page);
  // RNF-56: dentro da moldura da gestão.
  const nav = page.getByRole("navigation", { name: "Menu Principal" });
  await expect(nav).toBeVisible();
  const attention = page.getByRole("region", { name: "Precisa de Atenção" });
  const back = () => page.evaluate(`history.pushState({}, "", "/"); dispatchEvent(new PopStateEvent("popstate"))`);

  await expect(page.getByRole("button", { name: /^Unidade ativa/ })).toHaveCount(0);
  await attention.getByRole("button", { name: "Cobranças em atraso: 23" }).click();
  await expect(page).toHaveURL(/\/cobrancas\/atrasados$/);

  await back();
  await attention.getByRole("button", { name: "Comprovantes em conferência: 4" }).click();
  await expect(page).toHaveURL(/\/cobrancas\/conferencia$/);
  await expect(nav).toBeVisible();
});

test("Início do Coordenador: os bloqueios abrem os Atrasos filtrados e a etiqueta remove o filtro", async ({ page, msw }) => {
  await msw.override(reachable);
  await msw.override(home);
  await login(page);
  const attention = page.getByRole("region", { name: "Precisa de Atenção" });
  await attention.getByRole("button", { name: "Bloqueios nos próximos 5 dias: 2" }).click();
  await expect(page).toHaveURL(/\/cobrancas\/atrasados\?faixa=BLOCKING_SOON$/);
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
