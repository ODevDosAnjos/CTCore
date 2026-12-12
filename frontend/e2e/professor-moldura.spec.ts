import type { Page } from "@playwright/test";
import { expect, test } from "./support/msw";

// Issue 789: o Professor usa a moldura do portal (barra escura, abas no alto e embaixo no celular), sem o menu lateral da gestão.
// Relógio fixo na segunda-feira 23/11/2026 (o simulado tem aula do Professor nesse dia).
async function login(page: Page) {
  await page.clock.install({ time: new Date("2026-11-23T12:00:00") });
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("prof@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: /^Olá/, level: 1 })).toBeVisible();
}
// O link do menu recarregaria a página e a sessão simulada se perderia; as abas são links do roteador e funcionam.
const open = (page: Page, path: string) => page.evaluate(`history.pushState({}, "", ${JSON.stringify(path)}); dispatchEvent(new PopStateEvent("popstate"))`);

test("@critical Professor: abas Início, Agenda, Avisos e Enviar comunicado na moldura do portal, e o envio de um comunicado", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await login(page);
  const bar = page.getByRole("navigation", { name: "Portal" });
  await expect(bar.getByRole("link")).toHaveText(["Início", "Agenda", "Avisos", "Enviar Comunicado"]);
  await expect(bar.getByRole("link", { name: "Início" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("navigation", { name: "Menu Principal" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Notificações/ })).toHaveCount(0);

  await bar.getByRole("link", { name: "Agenda" }).click();
  await expect(page).toHaveURL(/\/agenda$/);
  await expect(page.getByRole("heading", { name: "Agenda", level: 1 })).toBeVisible();
  await expect(bar.getByRole("link", { name: "Agenda" })).toHaveAttribute("aria-current", "page");

  await bar.getByRole("link", { name: "Avisos" }).click();
  await expect(page).toHaveURL(/\/avisos$/);
  await expect(page.getByRole("heading", { name: "Avisos", level: 1 })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Notificações", level: 2 })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Comunicados", level: 2 })).toBeVisible();

  await bar.getByRole("link", { name: "Enviar comunicado" }).click();
  await expect(page.getByRole("heading", { name: "Novo Comunicado", level: 1 })).toBeVisible();
  await page.getByRole("combobox", { name: "Turma" }).selectOption({ index: 1 });
  await page.getByLabel("Título").fill("Aula extra");
  await page.getByRole("textbox", { name: "Texto" }).fill("Teremos uma aula extra na sexta.");
  await page.getByRole("button", { name: "Enviar comunicado" }).click();
  await expect(page).toHaveURL(/\/avisos$/);
  await expect(page.getByText("Comunicado enviado.")).toBeVisible();
});

test("@critical Professor: endereço de gestão leva ao Início e o que não existe mostra a página não encontrada na moldura", async ({ page }) => {
  await login(page);
  for (const path of ["/alunos", "/turmas", "/cobrancas", "/professores", "/configuracoes", "/operacao/comunicados"]) {
    await open(page, path);
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole("navigation", { name: "Portal" })).toBeVisible();
    await expect(page.getByRole("heading", { name: /^Olá/, level: 1 })).toBeVisible();
  }
  await open(page, "/endereco-que-nao-existe");
  await expect(page.getByRole("heading", { name: "Página Não Encontrada" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Portal" })).toBeVisible();
});

// Issue 801 (RNF-59): a Visão do Professor é tela dentro da moldura do portal, sem trilha, com "Voltar para a Aula"; o servidor simulado nega a ficha (chave desligada), e a tela mostra o estado sem permissão.
test("@critical Professor: a ficha do aluno pela aula é tela na moldura do portal, com Voltar para a aula", async ({ page, msw }) => {
  await msw.override({ method: "get", path: "/permissions", status: 200, body: { permissions: { HOME: "FULL", AGENDA_VIEW: "FULL", AGENDA_EDIT: "FULL", STUDENT_VIEW: "FULL", STUDENT_RECORD: "FULL", ANNOUNCEMENTS: "FULL" } } });
  await login(page);
  await open(page, "/agenda/aulas/00000000-0000-0000-0000-000000000901/alunos/00000000-0000-0000-0000-000000000902?semana=2026-11-23");
  const bar = page.getByRole("navigation", { name: "Portal" });
  await expect(bar).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const back = page.getByRole("link", { name: "Voltar para a Aula" });
  await expect(back).toBeVisible();
  await expect(page.getByRole("heading", { name: "Agenda", level: 1 })).toHaveCount(0); // sem a agenda por baixo
  await back.click();
  await expect(page).toHaveURL(/\/agenda\/aulas\/00000000-0000-0000-0000-000000000901\?semana=2026-11-23$/);
});

test("@critical Professor sem a permissão de comunicados: a aba some e o endereço mostra o estado sem permissão", async ({ page, msw }) => {
  await msw.override({ method: "get", path: "/permissions", status: 200, body: { permissions: { HOME: "FULL", AGENDA_VIEW: "FULL", AGENDA_EDIT: "FULL", STUDENT_VIEW: "FULL", STUDENT_RECORD: "FULL", ANNOUNCEMENTS: "NONE" } } });
  await login(page);
  const bar = page.getByRole("navigation", { name: "Portal" });
  await expect(bar.getByRole("link")).toHaveText(["Início", "Agenda", "Avisos"]);
  await open(page, "/operacao/comunicados/novo");
  await expect(page.getByRole("heading", { name: "Esta área não está disponível para o seu perfil" })).toBeVisible();
  await expect(page).toHaveURL(/\/comunicados\/novo$/);
  await expect(bar).toBeVisible();
});

for (const width of [360, 1440]) {
  test(`Professor: Início, Agenda e Avisos a ${width} px não rolam para o lado; no celular as abas ficam embaixo`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await login(page);
    const tabs = page.getByRole("navigation", { name: width < 768 ? "Portal, Abas" : "Portal" });
    await expect(tabs.getByRole("link")).toHaveCount(4);
    for (const name of ["Agenda", "Avisos"]) {
      await tabs.getByRole("link", { name: new RegExp(`^${name}`) }).click();
      await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
      expect(await page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")).toBe(true);
    }
  });
}
