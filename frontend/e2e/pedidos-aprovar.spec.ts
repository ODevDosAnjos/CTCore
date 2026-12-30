import { createRequire } from "node:module";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

const axePath = createRequire(import.meta.url).resolve("axe-core/axe.min.js");
const CENTRO = "00000000-0000-0000-0000-000000000021";
const JIU_JITSU = "00000000-0000-0000-0000-000000000103";
const NOVA = "00000000-0000-0000-0000-000000000104"; // Judô, a modalidade pedida
const ANA = "00000000-0000-0000-0000-000000000501";
const ALUNO_ADULTO = "00000000-0000-0000-0000-000000000701";
const TURMA_ADULTO = "00000000-0000-0000-0000-000000000601";
const PLANO_LIVRE = "00000000-0000-0000-0000-000000000602";

const violations = async (page: Page) => {
  await page.addScriptTag({ path: axePath });
  return page.evaluate(async () => (await (globalThis as unknown as { axe: { run: () => Promise<{ violations: unknown[] }> } }).axe.run()).violations);
};
const noOverflow = (page: Page) => page.evaluate("document.documentElement.scrollWidth <= window.innerWidth");
const open = (page: Page, path: string) => page.evaluate(`history.pushState({}, "", ${JSON.stringify(path)}); dispatchEvent(new PopStateEvent("popstate"))`);

// API de teste: as mesmas rotas do contrato, no navegador (o simulado responde), para montar o cenário.
async function call(page: Page, method: string, path: string, body?: unknown): Promise<any> { // eslint-disable-line @typescript-eslint/no-explicit-any -- corpo do simulado, só no cenário
  const result = await page.evaluate(
    async ([m, p, b]) => {
      const response = await fetch(`/api/v1${p}`, { method: m as string, headers: { "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined });
      return { status: response.status, body: await response.json().catch(() => null) };
    },
    [method, path, body] as const,
  );
  expect(result.status, `${method} ${path}`).toBeLessThan(300);
  return result.body;
}

async function chooseLink(page: Page, name: RegExp) {
  const modal = page.getByRole("heading", { name: "Onde você quer entrar?" });
  const avatar = page.getByRole("button", { name: /Menu da conta/i });
  const menu = page.getByRole("button", { name: "Menu", exact: true });
  await modal.or(avatar).or(menu).first().waitFor();
  if (!(await modal.isVisible())) {
    if (await avatar.isVisible()) {
      await avatar.click();
      await page.getByRole("menuitem", { name: "Trocar Academia ou Área" }).click();
    } else {
      await menu.click();
      await page.getByRole("dialog").getByRole("button", { name: "Trocar Academia ou Área" }).click();
    }
  }
  await page.getByRole("button", { name }).click();
  await expect(modal).toBeHidden();
}

// Aluno adulto matriculado em Jiu-Jitsu pede, pelo portal, troca de turma, troca de plano e nova modalidade (Boxe); a gestão volta à lista.
async function scenario(page: Page) {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("varios@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await chooseLink(page, /Academia Alfa Gestão · Auxiliar/);
  await expect(page.getByRole("heading", { name: /Bem-vindo ao ctcore|^Olá/ })).toBeVisible();
  // Ativar a modalidade e ofertá-la na unidade é do Coordenador; a conta do aluno volta a ser a do login da tela.
  await call(page, "POST", "/auth/login", { email: "ana@exemplo.com", password: "segredo123" });
  await call(page, "PUT", `/modalities/${NOVA}/activation`, { active: true });
  const klass = await call(page, "POST", "/classes", { unitId: CENTRO, modalityId: JIU_JITSU, ageRangeId: null, schedule: [{ weekday: 2, startsAt: "19:00", endsAt: "20:00" }], headTeacherId: ANA, assistantIds: [] });
  const plan = await call(page, "POST", "/plans", { unitId: CENTRO, modalityId: JIU_JITSU, valueCents: 22000, weeklyFrequency: 2 });
  await call(page, "PUT", `/units/${CENTRO}/modalities/${NOVA}`, { offered: true });
  const enrollment = await call(page, "POST", `/students/${ALUNO_ADULTO}/modalities`, { modalities: [{ unitId: CENTRO, modalityId: JIU_JITSU, primaryClassId: TURMA_ADULTO, otherClassIds: [], planId: PLANO_LIVRE, dueDay: 5 }] });
  const row = enrollment.modalities[0].id as string;
  await call(page, "POST", "/auth/login", { email: "varios@exemplo.com", password: "segredo123" });

  await chooseLink(page, /Academia Alfa Portal · Aluno/);
  await expect(page).toHaveURL(/\/portal\/termo$/);
  await page.getByLabel("Li e aceito o termo de matrícula").check();
  await page.getByRole("button", { name: "Aceitar e Continuar" }).click();
  await page.getByRole("dialog", { name: "Nova Modalidade" }).getByRole("button", { name: "Depois" }).press("Enter");
  await open(page, "/portal/pedidos");
  await expect(page.getByRole("heading", { name: "Pedidos", level: 1 })).toBeVisible();
  await call(page, "POST", `/portal/students/${ALUNO_ADULTO}/requests`, { kind: "CLASS_CHANGE", modalityRowId: row, targetClassId: klass.id });
  await call(page, "POST", `/portal/students/${ALUNO_ADULTO}/requests`, { kind: "PLAN_CHANGE", modalityRowId: row, targetPlanId: plan.id });
  await call(page, "POST", `/portal/students/${ALUNO_ADULTO}/requests`, { kind: "NEW_MODALITY", targetUnitId: CENTRO, targetModalityId: NOVA });

  await chooseLink(page, /Academia Alfa Gestão · Auxiliar/);
  await open(page, "/operacao/pedidos");
  await expect(page.getByRole("heading", { name: "Pedidos", level: 1 })).toBeVisible();
}

// Filtra pelo tipo e abre o menu do único pedido aberto dele.
async function approve(page: Page, kind: string) {
  await page.getByRole("button", { name: /^Filtros/ }).click(); // 892: o tipo é o filtro rápido dentro de Filtros
  await page.getByRole("dialog", { name: "Filtros" }).getByRole("radio", { name: new RegExp(`^${kind}`, "i") }).click();
  await page.keyboard.press("Escape");
  const actions = page.getByRole("button", { name: /^Ações do pedido de/ });
  await expect(actions).toHaveCount(1);
  await actions.click();
  await page.getByRole("menuitem", { name: "Aprovar" }).click();
}

// RF-MAT-04, RNF-52 (#661): Aprovar abre a confirmação (ou a matrícula) já preenchida numa janela sobre a lista; o pedido só fica Aprovado ao aplicar (#903, RN-MAT-16).
test.describe("aprovar pedido sem sair da tela a 360 px", () => {
  test.use({ viewport: { width: 360, height: 740 } });

  for (const scheme of ["light", "dark"] as const) {
    test(`@critical aprova os três tipos dentro de Pedidos (${scheme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await scenario(page);

      // Troca de turma: abre com a turma pedida e, ao confirmar, avisa e volta à lista.
      await approve(page, "Troca de Turma");
      const change = page.getByRole("dialog", { name: /^Trocar .+ de Turma\?$/ });
      await expect(change.getByLabel("Nova Turma Principal").locator("option:checked")).toHaveText(/^Jiu-Jitsu · Ter 19h/);
      await expect(page).toHaveURL(/\/pedidos/);
      await expect(page.getByRole("heading", { name: "Pedidos", level: 1, includeHidden: true })).toBeAttached();
      expect(await noOverflow(page)).toBe(true);
      await expect(page.getByRole("button", { name: /^Ações do pedido de/, includeHidden: true })).toHaveCount(1); // nada foi aprovado ainda
      expect(await violations(page)).toEqual([]);
      await change.getByRole("button", { name: "Sim, trocar de turma" }).click();
      await expect(page.getByText("Turma trocada.")).toBeVisible();
      await expect(change).toHaveCount(0);
      await expect(page).toHaveURL(/\/pedidos/);
      await expect(page.getByRole("button", { name: /^Ações do pedido de/ })).toHaveCount(0);

      // Troca de plano: abre com o plano pedido; "Não" só fecha e o pedido continua aberto.
      await approve(page, "Troca de Plano");
      const plan = page.getByRole("dialog", { name: /^Trocar .+ de Plano\?$/ });
      await expect(plan.getByRole("radio", { name: /2x por semana/ })).toBeChecked();
      expect(await noOverflow(page)).toBe(true);
      expect(await violations(page)).toEqual([]);
      await plan.getByRole("button", { name: "Não" }).click();
      await expect(plan).toHaveCount(0);
      await expect(page).toHaveURL(/\/pedidos/);
      await expect(page.getByRole("button", { name: /^Ações do pedido de/ })).toHaveCount( 1);

      // Nova modalidade: o assistente abre no aluno, na etapa Modalidades, com unidade e modalidade pedidas.
      await approve(page, "Nova Modalidade");
      const wizard = page.getByRole("dialog", { name: "Nova Matrícula" });
      await expect(wizard.getByText(/Etapa 2 de 4/)).toBeVisible();
      await expect(wizard.getByLabel("Academia")).toHaveCount(0); // RF-MAT-01: com uma unidade só o campo não aparece
      await expect(wizard.getByLabel("Modalidade", { exact: true })).toHaveValue(NOVA);
      await expect(wizard.getByRole("button", { name: "Voltar" }).filter({ hasText: "Voltar" })).toBeDisabled(); // a seta da janela também se chama Voltar
      expect(await noOverflow(page)).toBe(true);
      expect(await violations(page)).toEqual([]);
      await wizard.getByRole("button", { name: "Fechar" }).click();
      await expect(wizard).toHaveCount(0);
      await expect(page).toHaveURL(/\/pedidos/);
    });
  }
});

// issue 954 (CA12): o "⋯" abre por cima da página, sem mexer na rolagem da tabela, na primeira e na última linha; o da ficha também.
test.describe("menu da linha por cima da tabela", () => {
  test.use({ viewport: { width: 1280, height: 480 } });
  const frame = (page: Page) => page.evaluate("new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))");

  test("@critical o menu inteiro fica visível, a tabela não rola e o foco volta ao botão", async ({ page }) => {
    await scenario(page);
    const buttons = page.getByRole("button", { name: /^Ações do pedido de/ });
    await expect(buttons).toHaveCount(3);
    const box = page.locator("table").locator("xpath=ancestor::div[contains(@class,'overflow-auto')][1]");
    expect(await box.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
    await box.evaluate((el) => (el.scrollTop = el.scrollHeight));
    const menu = page.getByRole("menu");
    for (const button of [buttons.last(), buttons.first()]) {
      // No meio da tabela: na borda, o cabeçalho fixo cobre o botão, o clique rola a tabela e a rolagem fecha o menu.
      await button.evaluate((el) => el.scrollIntoView({ block: "center" }));
      await frame(page);
      const before = await box.evaluate((el) => el.scrollTop);
      const open = async () => {
        await button.click();
        await expect(menu).toBeVisible();
      };
      await open();
      for (const item of await menu.getByRole("menuitem").all()) await expect(item).toBeInViewport({ ratio: 1 });
      await expect(menu.getByRole("menuitem", { name: "Recusar" })).toBeInViewport({ ratio: 1 });
      expect(await box.evaluate((el) => el.scrollTop)).toBe(before);
      await page.keyboard.press("Escape");
      await expect(menu).toHaveCount(0);
      await expect(button).toBeFocused();
      await open();
      await page.getByRole("heading", { level: 1 }).click();
      await expect(menu).toHaveCount(0);
      await open();
      await menu.getByRole("menuitem", { name: "Recusar" }).click();
      await expect(menu).toHaveCount(0);
      await page.keyboard.press("Escape");
      await expect(button).toBeFocused();
    }

    await open(page, `/alunos/${ALUNO_ADULTO}`);
    const actions = page.getByRole("button", { name: /^Ações de/ });
    await actions.click();
    for (const item of await menu.getByRole("menuitem").all()) await expect(item).toBeInViewport({ ratio: 1 });
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
    await expect(actions).toBeFocused();
  });
});

// Issue 799 (CA9): recusar vários pedidos pela barra de seleção, dentro da moldura.
test("Pedidos: recusar em lote pela barra de seleção", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await scenario(page);
  await page.getByRole("checkbox", { name: "Selecionar Todas as Linhas" }).check();
  await expect(page.getByRole("navigation", { name: "Menu Principal" })).toBeVisible();
  await expect(page.getByText("3 selecionados")).toBeVisible();
  expect(await violations(page)).toEqual([]);
  await page.getByRole("button", { name: "Recusar", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("combobox", { name: /motivo/i }).selectOption("NO_VACANCY");
  await dialog.getByRole("button", { name: /^Recusar/ }).click();
  await expect(page.getByText("3 selecionados")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Ações do pedido de/ })).toHaveCount(0);
});
