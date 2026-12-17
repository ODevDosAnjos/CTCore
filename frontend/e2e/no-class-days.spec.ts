import { expect, test, type Page } from "@playwright/test";
import { acaoDaGaveta } from "./support/gaveta";

async function open(page: Page, path: string) {
  await page.evaluate(`history.pushState({}, "", ${JSON.stringify(path)}); dispatchEvent(new PopStateEvent("popstate"))`);
}

// RN-AGE-09, RF-AGE-05 (issue 657): o feriado é automático. O Coordenador abre Feriados e Recessos, vê Finados (segunda, 02/11) na seção
// "Feriados", abre "Ver Aulas", abre a aula cancelada do feriado e dá a aula mesmo assim; a aula volta a Agendada.
test("@critical Coordenador vê o feriado automático e dá a aula mesmo assim", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-10-26T12:00:00") }); // relógio fixo: segunda 26/10; Finados (02/11) cai na semana seguinte, com aula de turma
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  const nav = page.getByRole("navigation", { name: "Menu Principal" });
  await nav.getByText("Operação", { exact: true }).click();
  await expect(nav.getByRole("link", { name: "Feriados e Recessos" })).toBeVisible();
  await open(page, "/dias-sem-aula"); // o endereço antigo leva ao novo; o link recarregaria a página e a sessão simulada se perderia
  await expect(page).toHaveURL(/\/feriados-e-recessos$/);
  await expect(page.getByRole("heading", { name: "Feriados e Recessos", level: 1 })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Feriados e Recessos" })).toHaveAttribute("aria-current", "page"); // dentro da moldura
  await expect(page.getByText("Nenhum Feriado ou Recesso")).toHaveCount(0);

  const holidays = page.locator("section", { has: page.getByRole("heading", { name: "Feriados", exact: true }) });
  const finados = holidays.getByRole("row").filter({ hasText: "Finados" });
  await expect(finados).toContainText("02/11/2026 · segunda");
  await expect(finados).toContainText("1 aula");
  await finados.getByRole("link", { name: /^Ver as aulas de Finados/ }).click();

  await expect(page).toHaveURL(/\/agenda\?semana=2026-11-02$/);
  await expect(page.getByText("Sem Aula").first()).toBeVisible();
  await page.getByRole("link", { name: /Jiu-Jitsu Adulto/ }).filter({ hasText: "Cancelada" }).first().click();
  const panel = page.getByRole("dialog");
  await expect(panel.getByRole("heading", { name: "Jiu-Jitsu Adulto" })).toBeVisible();
  await expect(panel.getByText("Cancelada", { exact: true })).toBeVisible();
  await acaoDaGaveta(page, panel, "Dar Aula Mesmo Assim");
  await expect(page.getByText("A aula voltou para Agendada.")).toBeVisible();
  await expect(panel.getByText("Agendada", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Dar Aula Mesmo Assim" })).toHaveCount(0);
});
