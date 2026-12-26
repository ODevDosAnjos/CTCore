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

// Issue 911 (CA1, CA2): as duas telas dentro da moldura, Data e Horário em colunas, sem campo de imagem, e a 360 px sem rolagem lateral.
test("Comunicados: colunas Data e Horário e Novo comunicado sem imagem, dentro da moldura e a 360 px", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-11-24T12:00:00") });
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();

  await open(page, "/operacao/comunicados");
  await expect(page.getByRole("navigation", { name: "Menu Principal" })).toBeVisible();
  await expect(page.getByRole("columnheader", { name: "Data" })).toBeVisible();
  await expect(page.getByRole("columnheader", { name: "Horário" })).toBeVisible();

  await open(page, "/operacao/comunicados/novo");
  await expect(page.getByRole("heading", { name: "Novo Comunicado", level: 1 })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Menu Principal" })).toBeVisible();
  await expect(page.getByLabel("Título")).toBeVisible();
  await expect(page.getByText(/Imagem/)).toHaveCount(0);

  await page.setViewportSize({ width: 360, height: 740 });
  await expect(page.getByLabel("Título")).toBeVisible();
  await expect(page.getByText(/Imagem/)).toHaveCount(0);
  expect(await page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")).toBe(true);
});

// Issue 925 (CA10): a aba Envios dentro da moldura, em ?aba=envios.
test("Comunicados: aba Envios dentro da moldura mostra a situação e a leitura dos e-mails", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-11-24T12:00:00") });
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();

  await open(page, "/operacao/comunicados");
  await page.getByRole("tab", { name: "Envios" }).click();
  await expect(page).toHaveURL(/aba=envios/);
  await expect(page.getByRole("navigation", { name: "Menu Principal" })).toBeVisible();
  await expect(page.getByRole("columnheader", { name: "Destinatário" })).toBeVisible();
  await expect(page.getByRole("row").filter({ hasText: "carla.dias@ctcore.test" })).toContainText("Não entregue");
  await expect(page.getByRole("row").filter({ hasText: "Lido no portal" })).toContainText("ana.souza@ctcore.test");
});

// Issue 1112: lista › "⋯" › Editar › Salvar, dentro da moldura; a tela também a 360 px, sem rolagem lateral.
test("Comunicados: editar o agendado pela lista, dentro da moldura e a 360 px", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-11-24T12:00:00") });
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();

  await open(page, "/operacao/comunicados");
  await page.getByRole("button", { name: "Ações do comunicado Novo horário a partir de novembro" }).click();
  await page.getByRole("menuitem", { name: "Editar" }).click();
  await expect(page).toHaveURL(/\/operacao\/comunicados\/[^/]+\/editar$/);
  await expect(page.getByRole("heading", { name: "Editar Comunicado", level: 1 })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Menu Principal" })).toBeVisible();
  await expect(page.getByLabel("Título")).toHaveValue("Novo horário a partir de novembro");

  await page.setViewportSize({ width: 360, height: 740 });
  await expect(page.getByLabel("Data e Hora do Envio")).toHaveValue(/^2099-01-01T/);
  expect(await page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")).toBe(true);
  await page.getByLabel("Título").fill("Novo horário da noite");
  await page.getByRole("button", { name: "Salvar" }).click();

  await expect(page.getByRole("heading", { name: "Comunicados", level: 1 })).toBeVisible();
  await expect(page.getByText("Comunicado alterado.")).toBeVisible();
  await expect(page.getByText("Novo horário da noite").first()).toBeVisible();
});
