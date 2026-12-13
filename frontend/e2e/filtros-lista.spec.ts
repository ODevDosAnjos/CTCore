import { expect, test, type Page } from "@playwright/test";

async function open(page: Page, path: string) {
  await page.evaluate(`history.pushState({}, "", ${JSON.stringify(path)}); dispatchEvent(new PopStateEvent("popstate"))`);
}

async function login(page: Page) {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
}

const CENTRO = "00000000-0000-0000-0000-000000000021";
const JIU_JITSU = "00000000-0000-0000-0000-000000000103";

// Matricula um aluno no Jiu-Jitsu do Centro: nasce a primeira cobrança e a lista de Cobranças deixa de ficar vazia.
async function enroll(page: Page) {
  const calls: [string, string, unknown][] = [
    ["PUT", `/modalities/${JIU_JITSU}/activation`, { active: true }],
    ["PUT", `/units/${CENTRO}/modalities/${JIU_JITSU}`, { offered: true }],
    ["POST", "/students/00000000-0000-0000-0000-000000000701/enrollment/conclude", { modalities: [{ unitId: CENTRO, modalityId: JIU_JITSU, primaryClassId: "00000000-0000-0000-0000-000000000601", planId: "00000000-0000-0000-0000-000000000602", dueDay: 5 }], units: [{ unitId: CENTRO }] }],
  ];
  for (const [method, path, body] of calls) {
    const status = await page.evaluate(
      async ([m, p, b]) => (await fetch(`/api/v1${p}`, { method: m as string, headers: { "Content-Type": "application/json" }, body: JSON.stringify(b) })).status,
      [method, path, body] as const,
    );
    expect(status, `${method} ${path}`).toBeLessThan(300);
  }
}

// Issue 892 (Modelo de Lista), CA1: o título fica sozinho em cima e a busca, o Filtros e a ação principal ficam na mesma linha, com 40 px.
test("Alunos: busca, Filtros e a ação principal numa linha só", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await login(page);
  await open(page, "/alunos");
  await expect(page.getByRole("heading", { name: "Alunos", level: 1 })).toBeVisible();
  const box = async (loc: ReturnType<Page["locator"]>) => (await loc.boundingBox())!;
  const search = await box(page.getByRole("searchbox", { name: "Buscar" }));
  const filters = await box(page.getByRole("button", { name: /^Filtros/ }));
  const action = await box(page.getByRole("link", { name: /Nova Matrícula/i }));
  for (const b of [search, filters, action]) expect(Math.round(b.height)).toBe(40);
  expect(filters.y).toBeCloseTo(search.y, 0);
  expect(action.y).toBeCloseTo(search.y, 0);
  expect(search.x).toBeLessThan(filters.x);
  expect(filters.x).toBeLessThan(action.x);
});

// CA5 e CA6: o painel abre abaixo do botão, com a borda direita na dele, inteiro na área central e com rolagem própria; Esc fecha e devolve o foco.
test("Cobranças: Filtros abre para baixo, à direita, dentro da área central e com rolagem própria", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 700 });
  await login(page);
  await open(page, "/cobrancas");
  const trigger = page.getByRole("button", { name: /^Filtros/ });
  await trigger.click();
  const panel = page.getByRole("dialog", { name: "Filtros" });
  await expect(panel).toBeVisible();
  const t = (await trigger.boundingBox())!;
  const p = (await panel.boundingBox())!;
  const menu = (await page.getByRole("navigation", { name: "Menu Principal" }).boundingBox())!;
  expect(p.y).toBeGreaterThanOrEqual(t.y + t.height);
  expect(Math.round(p.x + p.width)).toBe(Math.round(t.x + t.width));
  expect(p.x).toBeGreaterThanOrEqual(menu.x + menu.width);
  expect(p.y + p.height).toBeLessThanOrEqual(700);
  // Abrir as seções (todas) passa da altura: a rolagem é do painel, a página não cresce.
  for (const name of ["Situação", "Tipo", "Modalidade", "Turma"]) {
    const section = panel.getByRole("button", { name, expanded: false });
    if (await section.count()) await section.click();
  }
  expect(await panel.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
  expect(await page.evaluate("document.documentElement.scrollHeight <= window.innerHeight + 1")).toBe(true);
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  await expect(trigger).toBeFocused();
});

// CA7: os totais ficam acima da tabela e não mudam ao ir para a página 2.
test("Cobranças: totais acima da tabela, inteiros na página 2", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await login(page);
  await enroll(page);
  await open(page, "/cobrancas");
  const totals = page.getByRole("list", { name: "Totais da lista" }).or(page.locator("dl[aria-label='Totais da lista']"));
  await expect(totals).toBeVisible();
  for (const name of ["Total do Filtro", "Em aberto", "Pago"]) await expect(totals.getByText(name, { exact: false }).first()).toBeVisible();
  const table = (await page.getByRole("table").boundingBox())!;
  expect((await totals.boundingBox())!.y).toBeLessThan(table.y);
  await expect(page.getByRole("table").locator("tfoot")).toHaveCount(0);
  const before = await totals.innerText();
  const next = page.getByRole("button", { name: "Próxima Página" });
  if (await next.isEnabled()) {
    await next.click();
    await expect(totals).toHaveText(before);
  }
});

// CA11: em Em atraso a barra de seleção só existe com linha marcada.
test("Em atraso: a barra de seleção só aparece com linha marcada", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await login(page);
  await open(page, "/cobrancas/atrasados");
  await expect(page.getByRole("heading", { name: "Em Atraso", level: 1 })).toBeVisible();
  await expect(page.getByText(/\d+ selecionadas?/)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Enviar Lembrete" })).toHaveCount(0);
  const rows = page.getByRole("checkbox", { name: "Selecionar linha" });
  if ((await rows.count()) > 0) {
    await rows.first().check();
    await expect(page.getByText("1 selecionada")).toBeVisible();
    await expect(page.getByRole("button", { name: "Enviar Lembrete" })).toBeVisible();
    await rows.first().uncheck();
    await expect(page.getByText(/\d+ selecionadas?/)).toHaveCount(0);
  }
});
