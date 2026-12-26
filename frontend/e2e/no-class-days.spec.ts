import { expect, test, type Page } from "@playwright/test";
import { acaoDaGaveta } from "./support/gaveta";

async function open(page: Page, path: string) {
  await page.evaluate(`history.pushState({}, "", ${JSON.stringify(path)}); dispatchEvent(new PopStateEvent("popstate"))`);
}

// RN-AGE-09, RF-AGE-05 (issues 657 e 909): o feriado é automático e aparece só na Agenda. O endereço antigo de Feriados e Recessos leva à Agenda, o
// menu não tem mais o item, a aula cancelada do feriado (Finados, segunda 02/11) abre dentro da moldura e dá para dar a aula mesmo assim.
test("@critical Coordenador vê o feriado na Agenda e dá a aula mesmo assim", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-10-26T12:00:00") }); // relógio fixo: segunda 26/10; Finados (02/11) cai na semana seguinte, com aula de turma
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  const nav = page.getByRole("navigation", { name: "Menu Principal" });
  await nav.getByText("Operação", { exact: true }).click();
  await expect(nav.getByRole("link", { name: "Feriados e Recessos" })).toHaveCount(0);
  await open(page, "/feriados-e-recessos"); // o endereço antigo leva à Agenda; o link recarregaria a página e a sessão simulada se perderia
  await expect(page).toHaveURL(/\/agenda$/);
  await expect(page.getByRole("heading", { name: "Agenda", level: 1 })).toBeVisible();
  await open(page, "/agenda?semana=2026-11-02");
  await expect(page.getByText("Sem Aula", { exact: true }).first()).toBeVisible();
  await page.getByRole("link", { name: /Jiu-Jitsu Adulto/ }).filter({ hasText: "Cancelada" }).first().click();
  const panel = page.getByRole("dialog");
  await expect(panel.getByRole("heading", { name: "Jiu-Jitsu Adulto" })).toBeVisible();
  await expect(panel.getByText("Cancelada", { exact: true })).toBeVisible();
  await acaoDaGaveta(page, panel, "Dar Aula Mesmo Assim");
  await expect(page.getByText("A aula voltou para Agendada.")).toBeVisible();
  await expect(panel.getByText("Agendada", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Dar Aula Mesmo Assim" })).toHaveCount(0);
});

// RF-AGE-04, RF-AGE-05 (issue 909): Novo evento tem os cinco tipos; o Recesso avisa na hora e na véspera, sem a escolha de quando avisar.
test("@critical Novo evento: cinco tipos; Recesso criado cancela as aulas, avisa e abre o painel dentro da Agenda", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-10-26T12:00:00") }); // relógio fixo: segunda 26/10
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  await open(page, "/agenda");
  await page.getByRole("button", { name: "Novo evento" }).click();
  const dialog = page.getByRole("dialog", { name: "Novo Evento" });
  for (const kind of ["Aula", "Seminário", "Reunião", "Recesso", "Outro"]) await expect(dialog.getByRole("radio", { name: kind })).toBeVisible();
  await dialog.getByRole("radio", { name: "Recesso" }).click();
  await expect(page.getByRole("dialog").getByText(/avisados na hora e de novo na véspera/)).toBeVisible();
  await expect(page.getByText("Quando avisar")).toHaveCount(0);
  await page.getByRole("dialog").getByLabel("De *").fill("2026-10-28");
  await page.getByRole("dialog").getByLabel("Motivo *").selectOption({ index: 1 });
  await expect(page.getByRole("dialog").getByText(/cancelad/)).toBeVisible();
  await page.getByRole("dialog").getByRole("button", { name: "Lançar" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("link", { name: /^Abrir o recesso/ }).first().click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Agenda", level: 1, includeHidden: true })).toBeAttached();
});
