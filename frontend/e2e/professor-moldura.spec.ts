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

test("@critical Professor: abas Início, Agenda e Avisos na moldura do portal, sem aba de envio de comunicado (issue 904)", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await login(page);
  const bar = page.getByRole("navigation", { name: "Portal" });
  await expect(bar.getByRole("link")).toHaveText(["Início", "Agenda", "Avisos"]);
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
});

// Issue 1188 (RN-COM-01): o Professor abre o comunicado da turma dele e lê o texto. A lista é fixa: o relógio deste arquivo deixa a do simulado fora dos 30 dias.
test("Professor: em Avisos, abre o comunicado e lê o texto", async ({ page, msw }) => {
  const item = {
    id: "00000000-0000-0000-0000-000000000a01", date: "2026-11-20T13:00:00Z", target: { kind: "CLASS", id: "00000000-0000-0000-0000-000000000601", name: "Jiu-Jitsu Adulto" }, title: "Aula de sexta cancelada", type: "CANCELED_CLASS",
    author: "Ana", status: "SENT", recipients: 12, reads: 5, pinnedUntil: null, estimatedRecipients: null, editable: false, body: "Não haverá aula na sexta.\n- O treino volta na segunda",
  };
  await msw.override({ method: "get", path: "/announcements", status: 200, body: { items: [item], page: 1, size: 25, total: 1 } });
  await login(page);
  await page.getByRole("navigation", { name: "Portal" }).getByRole("link", { name: "Avisos" }).click();
  const row = page.getByRole("button", { name: /Aula de sexta cancelada/ });
  await expect(page.getByText("O treino volta na segunda")).toHaveCount(0);
  await row.click();
  await expect(row).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByText("O treino volta na segunda")).toBeVisible();
});

test("@critical Professor: endereço de gestão leva ao Início e o que não existe mostra a página não encontrada na moldura", async ({ page }) => {
  await login(page);
  for (const path of ["/alunos", "/turmas", "/cobrancas", "/professores", "/configuracoes", "/operacao/comunicados", "/operacao/comunicados/novo", "/comunicados/novo"]) {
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
  await msw.override({ method: "get", path: "/permissions", status: 200, body: { permissions: { HOME: "FULL", AGENDA_VIEW: "FULL", AGENDA_EDIT: "FULL", STUDENT_VIEW: "FULL", STUDENT_RECORD: "FULL", ANNOUNCEMENTS: "NONE" } } });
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

for (const width of [360, 1440]) {
  test(`Professor: Início, Agenda e Avisos a ${width} px não rolam para o lado; no celular as abas ficam embaixo`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await login(page);
    const tabs = page.getByRole("navigation", { name: width < 768 ? "Portal, Abas" : "Portal" });
    await expect(tabs.getByRole("link")).toHaveCount(3);
    for (const name of ["Agenda", "Avisos"]) {
      await tabs.getByRole("link", { name: new RegExp(`^${name}`) }).click();
      await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
      expect(await page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")).toBe(true);
    }
  });
}
