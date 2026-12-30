import { createRequire } from "node:module";
import { expect, test, type Page } from "@playwright/test";
import { openAllSections } from "./support/filtros";

const axePath = createRequire(import.meta.url).resolve("axe-core/axe.min.js");

async function open(page: Page, path: string) {
  await page.evaluate(`history.pushState({}, "", ${JSON.stringify(path)}); dispatchEvent(new PopStateEvent("popstate"))`);
}

// RF-TUR-01: o Coordenador abre Operação › Turmas, vê a lista e filtra pelo dia e pela modalidade.
test("@critical Coordenador filtra a lista de turmas", async ({ page }) => {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  // A modalidade só aparece no filtro depois de ativa na organização.
  await open(page, "/configuracoes/modalidades");
  await page.locator("section", { has: page.getByRole("heading", { name: "Disponíveis para Ativar" }) }).getByRole("button", { name: /Ativar\s*Judô/ }).click();
  await expect(page.getByRole("button", { name: "Ações de Judô" })).toBeVisible();
  const nav = page.getByRole("navigation", { name: "Menu Principal" });
  await nav.getByText("Operação", { exact: true }).click();
  await expect(nav.getByRole("link", { name: "Turmas" })).toBeVisible();
  await open(page, "/turmas"); // o link recarrega a página e a sessão simulada se perderia
  await expect(page.getByRole("heading", { name: "Turmas", level: 1 })).toBeVisible();
  await expect(page.getByText("Jiu-Jitsu Adulto")).toBeVisible();
  await expect(page.getByText("Judô Infantil")).toBeVisible();

  // RNF-51: os filtros ficam no botão "Filtros", com escolha múltipla, e vão para o endereço.
  await page.getByRole("button", { name: /^Filtros/ }).click();
  const filtros = page.getByRole("dialog", { name: "Filtros" });
  await openAllSections(filtros);
  await filtros.getByRole("group", { name: "Dia" }).getByRole("checkbox", { name: "Terça-feira" }).click();
  await expect(page.getByText("Judô Infantil")).toBeVisible();
  await expect(page.getByText("Jiu-Jitsu Adulto")).toHaveCount(0);

  await filtros.getByRole("group", { name: "Modalidade" }).getByRole("checkbox", { name: "Judô" }).click();
  await expect(page.getByText("Judô Infantil")).toBeVisible();
  await expect(page).toHaveURL(/weekday=2/);
});

// RF-TUR-02: o Coordenador entra no painel de uma turma da lista, desativa e vê o selo "Desativada".
test("@critical Coordenador abre e desativa uma turma", async ({ page }) => {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  await open(page, "/turmas");
  await page.getByRole("link", { name: "Jiu-Jitsu Adulto" }).click();
  await expect(page.getByRole("heading", { name: "Jiu-Jitsu Adulto", level: 1 })).toBeVisible(); // RNF-59: ficha em tela
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("tab", { name: "Resumo", selected: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Desativar" })).toBeEnabled();
  await page.getByRole("button", { name: "Desativar" }).click();
  await page.getByRole("dialog", { name: "Desativar Turma" }).getByRole("button", { name: "Desativar turma" }).click();
  await expect(page.getByText("Turma desativada.")).toBeVisible();
  await expect(page.getByText("Desativada", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Desativar" })).toBeDisabled();
});

// RF-TUR-03: o Coordenador abre Operação › Turmas, cria uma turma com nome, unidade, modalidade, titular e um horário e vê o painel dela.
test("@critical Coordenador cria uma turma", async ({ page }) => {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  await open(page, "/turmas");
  await expect(page.getByRole("heading", { name: "Turmas", level: 1 })).toBeVisible();

  await page.getByRole("link", { name: "Nova turma" }).click(); // RNF-59: tela na moldura, não janela
  await expect(page.getByRole("heading", { name: "Nova Turma", level: 1 })).toBeVisible();
  await expect(page).toHaveURL(/\/turmas\/nova$/);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const dialog = page;
  await dialog.getByLabel("Modalidade").selectOption({ label: "Judô" });
  await dialog.getByLabel("Professor Titular").selectOption({ label: "João Pereira" });
  await dialog.getByRole("checkbox", { name: "Sexta-feira" }).check();
  await dialog.getByRole("checkbox", { name: "Sábado" }).check();
  // Issue 1282: o dia novo copia o horário do anterior, e cada dia tem o seu.
  await expect(dialog.getByLabel("Início de Sábado")).toHaveValue("19:00");
  await dialog.getByLabel("Início de Sábado").fill("10:00");
  await dialog.getByLabel("Término de Sábado").fill("11:00");
  // Issue 656: sem campo de nome; a janela mostra o nome gerado.
  await expect(dialog.getByRole("textbox", { name: "Nome da Turma" })).toHaveCount(0);
  await expect(dialog.getByRole("status", { name: "Nome da Turma" })).toHaveText("Judô · Sex 19h, Sáb 10h");
  await dialog.getByRole("button", { name: "Salvar turma" }).click();

  await expect(page.getByRole("heading", { name: "Judô · Sex 19h, Sáb 10h" })).toBeVisible();
  await expect(page.getByText("Sex · 19h–20h · Sáb · 10h–11h").first()).toBeVisible();

  // Muda só um dia: o outro fica como estava.
  await page.getByRole("button", { name: "Editar" }).click();
  await page.getByLabel("Início de Sábado").fill("09:00");
  await expect(page.getByLabel("Início de Sexta-feira")).toHaveValue("19:00");
  await page.getByRole("button", { name: "Salvar turma" }).click();
  await expect(page.getByRole("heading", { name: "Judô · Sex 19h, Sáb 9h" })).toBeVisible();
  await expect(page.getByText("Sex · 19h–20h · Sáb · 9h–11h").first()).toBeVisible();
});

// RNF-59, RNF-27 (issue 801): a ficha da turma tem as abas Resumo e Alunos em ?aba=, a trilha volta à lista com a consulta e Editar abre a tela de edição, que volta à ficha.
test("@critical Ficha da turma com abas, trilha e edição em tela", async ({ page }) => {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  await open(page, "/turmas?status=ACTIVE");
  await page.getByRole("link", { name: "Jiu-Jitsu Adulto" }).click();
  await expect(page.getByRole("heading", { name: "Jiu-Jitsu Adulto", level: 1 })).toBeVisible();
  await expect(page).toHaveURL(/\/turmas\/[^/?]+\?status=ACTIVE$/);
  await page.getByRole("tab", { name: "Alunos" }).click();
  await expect(page).toHaveURL(/aba=alunos/);
  await expect(page.getByRole("link", { name: "Ver Todos os Alunos" })).toBeVisible();
  await page.getByRole("button", { name: "Editar" }).click();
  await expect(page).toHaveURL(/\/turmas\/[^/]+\/editar\?status=ACTIVE$/);
  await expect(page.getByRole("heading", { name: "Editar Turma", level: 1 })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("button", { name: "Cancelar" }).click();
  await expect(page.getByRole("heading", { name: "Jiu-Jitsu Adulto", level: 1 })).toBeVisible();
  await page.getByRole("navigation", { name: "Você Está em" }).getByRole("link", { name: "Turmas" }).click();
  await expect(page.getByRole("heading", { name: "Turmas", level: 1 })).toBeVisible();
  await expect(page).toHaveURL(/\/turmas\?status=ACTIVE$/);
});

// RN-TUR-01, RN-MOD-05 (#1317): turma com estilo e nível, na moldura e a 360 px.
test("Coordenador cria uma turma com estilo e nível a 360 px", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  await open(page, "/turmas/nova");
  await expect(page.getByRole("heading", { name: "Nova Turma", level: 1 })).toBeVisible();
  await expect(page.getByRole("banner")).toBeVisible(); // RNF-56: a moldura é da rota-pai
  await expect(page.getByLabel("Estilo")).toHaveCount(0); // sem modalidade não há lista
  await page.getByLabel("Modalidade").selectOption({ label: "Jiu-Jitsu" });
  await page.getByLabel("Estilo").selectOption({ label: "No-Gi" });
  await page.getByLabel("Nível ou Público").selectOption({ label: "Iniciante" });
  await page.getByLabel("Professor Titular").selectOption({ label: "João Pereira" });
  await page.getByRole("checkbox", { name: "Sexta-feira" }).check();
  await expect(page.getByRole("status", { name: "Nome da Turma" })).toHaveText("Jiu-Jitsu · No-Gi · Iniciante · Sex 19h");
  expect(await page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")).toBe(true);
  await page.getByRole("button", { name: "Salvar turma" }).click();
  await expect(page.getByRole("heading", { name: "Jiu-Jitsu · No-Gi · Iniciante · Sex 19h", level: 1 })).toBeVisible();
});

// #458 CA6: a 360 px a lista vira cartões e não há rolagem lateral.
test("Turmas em cartões a 360 px sem rolagem lateral", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  await open(page, "/turmas");
  await expect(page.getByText("Jiu-Jitsu Adulto")).toBeVisible();
  await expect(page.getByRole("table")).toHaveCount(0);
  expect(await page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")).toBe(true);
});

// #462 CA6: a janela Desativar turma, com o bloqueio, não rola para o lado a 360 px.
test("Desativar turma com bloqueio a 360 px sem rolagem lateral", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  await open(page, "/turmas/00000000-0000-0000-0000-000000000602");
  await page.getByRole("button", { name: "Desativar turma", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Desativar Turma" });
  await expect(dialog.getByText("Ainda há alunos com esta turma como principal")).toBeVisible();
  await expect(dialog.getByText("Davi Nogueira · Judô")).toBeVisible();
  expect(await page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")).toBe(true);
});

// #463 CA6: a gaveta da turma e o popover do sino não rolam para o lado a 360 px.
test("Gaveta da turma e popover do sino a 360 px sem rolagem lateral", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  await open(page, "/turmas/00000000-0000-0000-0000-000000000602");
  await expect(page.getByRole("heading", { name: "Judô Infantil", level: 1 })).toBeVisible();
  expect(await page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")).toBe(true);
  await open(page, "/");
  await page.getByRole("button", { name: /^Notificações/ }).click();
  const popover = page.getByRole("dialog", { name: "Notificações" });
  await expect(popover).toBeVisible();
  const box = await popover.boundingBox();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(360);
  expect(await page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")).toBe(true);
});

// Issue 801 CA13: a 360 px Nova turma e a ficha da turma, agora telas, não rolam para o lado e o rodapé do cadastro fica à vista.
test("Nova turma e ficha da turma a 360 px sem rolagem lateral", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  await open(page, "/turmas/nova");
  await expect(page.getByRole("heading", { name: "Nova Turma", level: 1 })).toBeVisible();
  await expect(page.getByRole("button", { name: "Salvar turma" })).toBeVisible();
  expect(await page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")).toBe(true);
  await open(page, "/turmas/00000000-0000-0000-0000-000000000602?aba=alunos");
  await expect(page.getByRole("heading", { name: "Judô Infantil", level: 1 })).toBeVisible();
  expect(await page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")).toBe(true);
});

// Issue 1185 (RN-PRO-05): inativar o titular sem escolher outro põe a turma no Início; dali se chega à lista, à ficha e ao novo titular, e ela some do Início.
test("@critical Coordenador resolve uma turma sem professor ativo a partir do Início", async ({ page }) => {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  const pendencia = page.getByRole("button", { name: "Turmas sem professor ativo: 1" });
  await expect(page.getByRole("button", { name: /^Cobranças em atraso: / })).toBeVisible();
  await expect(pendencia).toHaveCount(0);

  await open(page, "/professores/00000000-0000-0000-0000-000000000501");
  await expect(page.getByRole("heading", { name: "Ana Souza", level: 1 })).toBeVisible();
  await page.getByRole("button", { name: "Ações de Ana Souza" }).click();
  await page.getByRole("menuitem", { name: "Inativar" }).click();
  const dialog = page.getByRole("dialog", { name: "Inativar Ana Souza" });
  await dialog.getByLabel("Motivo *").selectOption("RESIGNED");
  await dialog.getByRole("button", { name: "Inativar professor" }).click();
  await expect(page.getByTestId("toast-live").getByText("Professor inativado.")).toBeVisible();

  await open(page, "/");
  await pendencia.click();
  await expect(page).toHaveURL(/\/turmas\?withoutActiveHead=true$/);
  await expect(page.getByText("Sem Professor Ativo").first()).toBeVisible();
  await expect(page.getByText("Judô Infantil")).toHaveCount(0);
  await page.getByRole("link", { name: "Jiu-Jitsu Adulto" }).click();
  await expect(page.getByText("Ana Souza está inativo. As próximas aulas desta turma estão sem professor.")).toBeVisible();
  await page.getByRole("button", { name: "Escolher Titular" }).click();
  await page.getByLabel("Professor Titular").selectOption({ label: "João Pereira" });
  await page.getByRole("button", { name: "Salvar turma" }).click();
  await expect(page.getByText("João Pereira (titular)")).toBeVisible();
  await expect(page.getByRole("button", { name: "Escolher Titular" })).toHaveCount(0);

  await open(page, "/");
  await expect(page.getByRole("button", { name: /^Cobranças em atraso: / })).toBeVisible();
  await expect(pendencia).toHaveCount(0);
});

// Issue 1200 (CA14, TEL-14): a turma desativada e o cartão de plano passam no axe a 390 px, nos dois temas.
for (const scheme of ["light", "dark"] as const) {
  test(`Turmas e Planos sem falha no axe a 390 px (${scheme})`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await page.goto("/entrar");
    await page.getByLabel("E-mail").fill("ana@exemplo.com");
    await page.getByLabel("Senha").fill("segredo123");
    await page.getByRole("button", { name: "Entrar" }).click();
    await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
    // desativa uma turma criada pelo teste, para a lista de Turmas ter uma desativada conhecida
    const closed = await page.evaluate(async () => {
      const send = async (path: string, body?: object) => (await fetch(`/api/v1${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })).json() as Promise<{ id: string; name: string }>;
      const made = await send("/classes", {
        unitId: "00000000-0000-0000-0000-000000000021", modalityId: "00000000-0000-0000-0000-000000000103", schedule: [{ weekday: 5, startsAt: "20:00", endsAt: "21:30" }],
        headTeacherId: "00000000-0000-0000-0000-000000000501", assistantIds: [],
      });
      return (await send(`/classes/${made.id}/deactivate`)).name;
    });
    for (const [path, title, inactive] of [["/turmas", "Turmas", closed], ["/planos", "Planos", "Judô Antigo"]]) {
      await open(page, path);
      await expect(page.getByRole("heading", { name: title, level: 1 })).toBeVisible();
      await expect(page.getByText(inactive, { exact: true }).first()).toBeVisible();
      await page.addScriptTag({ path: axePath });
      expect(await page.evaluate(async () => (await (globalThis as unknown as { axe: { run: () => Promise<{ violations: unknown[] }> } }).axe.run()).violations), path).toEqual([]);
    }
  });
}
