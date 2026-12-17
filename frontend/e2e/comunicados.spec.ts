import { expect, test, type Page } from "@playwright/test";
import { acaoDaGaveta } from "./support/gaveta";

async function open(page: Page, path: string) {
  await page.evaluate(`history.pushState({}, "", ${JSON.stringify(path)}); dispatchEvent(new PopStateEvent("popstate"))`);
}

// RF-COM-02: o Coordenador cancela uma aula, abre "Avisar Turma", envia agora e vê o comunicado Enviado na lista.
test("@critical Cancelamento de aula com aviso à turma", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-11-24T12:00:00") }); // #692: relógio fixo, o cenário não depende do dia real
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  await open(page, "/agenda"); // o link do menu recarrega a página e a sessão simulada se perderia
  await expect(page.getByRole("heading", { name: "Agenda", level: 1 })).toBeVisible();
  await page.getByRole("button", { name: "Próxima Semana" }).click();
  await page.getByRole("link", { name: /Jiu-Jitsu Adulto/ }).last().click();
  await acaoDaGaveta(page, page.getByRole("dialog"), "Cancelar aula");
  const cancel = page.getByRole("dialog", { name: "Cancelar Aula" });
  await cancel.getByLabel("Motivo *", { exact: true }).selectOption("HOLIDAY");
  await cancel.getByRole("button", { name: "Cancelar aula" }).click();
  await expect(page.getByText("Aviso Pronto")).toBeVisible();

  await page.getByRole("button", { name: "Avisar Turma" }).click();
  const notice = page.getByRole("dialog", { name: "Avisar Turma" });
  await expect(notice.getByRole("combobox", { name: "Turma" })).toContainText("Jiu-Jitsu Adulto");
  await expect(notice.getByLabel("Tipo")).toHaveValue("CANCELED_CLASS");
  await expect(notice.getByLabel("Título")).toHaveValue("Aula cancelada");
  await expect(notice.getByLabel("Texto")).toHaveValue(/Jiu-Jitsu Adulto do dia \d{2}\/\d{2}\/\d{4}, às \d{2}:\d{2}, foi cancelada/);
  await expect(notice.getByText(/^Vai para \d+ pessoas?/)).toBeVisible();
  await notice.getByRole("button", { name: "Enviar Agora" }).click();

  await expect(page.getByRole("heading", { name: "Comunicados", level: 1 })).toBeVisible();
  await expect(page.getByText("Comunicado enviado.")).toBeVisible();
  const row = page.getByRole("row").filter({ hasText: "Aula Cancelada" }).filter({ hasText: "Turma · Jiu-Jitsu Adulto" }).first();
  await expect(row).toContainText("Enviado");
});
