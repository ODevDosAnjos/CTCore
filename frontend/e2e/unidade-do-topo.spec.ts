import { expect, test } from "./support/msw";

const CENTRO = "00000000-0000-0000-0000-000000000021";
const NORTE = "00000000-0000-0000-0000-000000000022";

// RNF-58 (#784): trocar a unidade no menu lateral refaz a lista de Alunos sem recarregar a página; só os alunos da unidade escolhida ficam.
test("@critical Coordenador troca a unidade no menu lateral e a lista de Alunos muda sem recarregar", async ({ page, msw }) => {
  await page.clock.install({ time: new Date("2026-11-24T12:00:00") });
  await msw.override({
    method: "get",
    path: "/units/reachable",
    status: 200,
    body: { allUnits: true, units: [{ id: CENTRO, name: "Unidade Centro", shortName: "alfa-centro" }, { id: NORTE, name: "Unidade Norte", shortName: "alfa-norte" }] },
  });
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  // O link recarregaria a página e a sessão simulada se perderia: navega pelo histórico.
  await page.evaluate(`history.pushState({}, "", "/alunos"); dispatchEvent(new PopStateEvent("popstate"))`);
  await expect(page.getByText("Aluno Adulto Fictício")).toBeVisible();
  await page.getByRole("button", { name: /^Filtros/ }).click();
  await expect(page.getByRole("dialog", { name: "Filtros" }).getByRole("group", { name: "Unidade" })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.evaluate("window.__marca = 1");

  await expect(page.getByRole("banner").getByRole("button", { name: /^Unidade ativa/i })).toHaveCount(0); // 891: a barra de cima não tem seletor
  await page.getByRole("complementary").getByRole("button", { name: "Unidade ativa: Todas as unidades" }).click();
  await page.getByRole("list", { name: "Unidade Ativa" }).getByRole("button", { name: "Unidade Norte" }).click();
  await expect(page.getByText("Aluno Adulto Fictício")).toHaveCount(0);
  await page.getByRole("button", { name: /^Filtros/ }).click();
  await expect(page.getByRole("dialog", { name: "Filtros" }).getByRole("group", { name: "Unidade" })).toHaveCount(0);
  await page.keyboard.press("Escape");

  await page.getByRole("complementary").getByRole("button", { name: "Unidade ativa: Unidade Norte" }).click();
  await page.getByRole("list", { name: "Unidade Ativa" }).getByRole("button", { name: "Unidade Centro" }).click();
  await expect(page.getByText("Aluno Adulto Fictício")).toBeVisible();
  expect(await page.evaluate("window.__marca")).toBe(1);
});
