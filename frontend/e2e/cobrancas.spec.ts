import { createRequire } from "node:module";
import { expect, test, type Page } from "@playwright/test";

const axePath = createRequire(import.meta.url).resolve("axe-core/axe.min.js");
const violations = async (page: Page) => {
  await page.addScriptTag({ path: axePath });
  return page.evaluate(async () => (await (globalThis as unknown as { axe: { run: () => Promise<{ violations: unknown[] }> } }).axe.run()).violations);
};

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

// Com "todas as unidades" na barra, Recebimentos pede a unidade na própria tela.
async function pickUnit(page: Page) {
  const unit = page.getByRole("main").getByRole("combobox", { name: "Unidade" });
  if (await unit.isVisible()) await unit.selectOption({ label: "Unidade Centro" });
}

const CENTRO = "00000000-0000-0000-0000-000000000021";
const JIU_JITSU = "00000000-0000-0000-0000-000000000103";

// Aluno matriculado no Jiu-Jitsu do Centro: nasce a primeira cobrança (devolve o id) e a prévia do próximo mês passa a ter linha.
async function enroll(page: Page): Promise<string> {
  let charge = "";
  const calls: [string, string, unknown][] = [
    ["PUT", `/modalities/${JIU_JITSU}/activation`, { active: true }],
    ["PUT", `/units/${CENTRO}/modalities/${JIU_JITSU}`, { offered: true }],
    [
      "POST",
      "/students/00000000-0000-0000-0000-000000000701/enrollment/conclude",
      {
        modalities: [{ unitId: CENTRO, modalityId: JIU_JITSU, primaryClassId: "00000000-0000-0000-0000-000000000601", planId: "00000000-0000-0000-0000-000000000602", dueDay: 5 }],
        units: [{ unitId: CENTRO }],
      },
    ],
  ];
  for (const [method, path, body] of calls) {
    const { status, json } = await page.evaluate(
      async ([m, p, b]) => {
        const r = await fetch(`/api/v1${p}`, { method: m as string, headers: { "Content-Type": "application/json" }, body: JSON.stringify(b) });
        return { status: r.status, json: (await r.json().catch(() => null)) as { charges?: { id: string }[] } | null };
      },
      [method, path, body] as const,
    );
    expect(status, `${method} ${path}`).toBeLessThan(300);
    charge = json?.charges?.[0]?.id ?? charge;
  }
  return charge;
}

const noSideScroll = (page: Page) => page.evaluate("document.documentElement.scrollWidth <= window.innerWidth");

// RF-COB-01, RF-COB-06 (issue 912): Em atraso e Recebimentos saem do cabeçalho e ficam no menu lateral; os dois abrem dentro da moldura.
test("Cobranças: sem botões de navegação no cabeçalho; Atrasos e Recebimentos pelo menu, dentro da moldura", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await login(page);
  await open(page, "/cobrancas");
  const header = page.locator("header").filter({ has: page.getByRole("heading", { name: "Cobranças", level: 1 }) });
  for (const name of ["Recebimentos", "Prévia da Geração", "Ver Atrasados"]) await expect(header.getByRole("link", { name })).toHaveCount(0);
  const menu = page.getByRole("navigation", { name: "Menu Principal" });
  await menu.getByRole("link", { name: "Atrasos" }).click();
  await expect(page).toHaveURL(/\/cobrancas\/atrasados$/);
  await expect(page.getByRole("heading", { name: "Atrasos", level: 1 })).toBeVisible();
  await expect(menu).toBeVisible();
  await menu.getByRole("link", { name: "Recebimentos" }).click();
  await expect(page).toHaveURL(/\/cobrancas\/recebimentos$/);
  await expect(page.getByRole("heading", { name: "Recebimentos", level: 1 })).toBeVisible();
});

// RF-COB-08 (issue 912): período no filtro, no endereço; fora do que o servidor aceita mostra o aviso e não pede.
test("Recebimentos: período no endereço e período fora do limite é recusado", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-10-20T12:00:00") });
  await page.setViewportSize({ width: 1440, height: 900 });
  await login(page);
  await open(page, "/cobrancas/recebimentos");
  await pickUnit(page);
  await expect(page.getByRole("button", { name: "Hoje", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("Terça, 20 de outubro de 2026")).toBeVisible();
  await page.getByRole("button", { name: "Escolher Datas" }).click();
  await page.getByLabel("Início", { exact: true }).fill("2026-10-18");
  await expect(page).toHaveURL(/from=2026-10-18/);
  await page.getByLabel("Fim", { exact: true }).fill("2026-10-20");
  await expect(page.getByText("De 18/10/2026 a 20/10/2026")).toBeVisible();
  await expect(page).toHaveURL(/to=2026-10-20/);
  await page.getByLabel("Fim", { exact: true }).fill("2026-10-21");
  await expect(page.getByRole("alert").filter({ hasText: "Escolha um período entre" })).toContainText("até 366 dias");
});

// RF-COB-08 (issue 1265): o estorno não muda o que entrou no dia; aparece como "Devolvido" e o recebido do período desconta, na moldura e a 360 px.
test("Recebimentos: estorno parcial aparece como Devolvido e sai do recebido", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-10-20T12:00:00") });
  await page.setViewportSize({ width: 1440, height: 900 });
  await login(page);
  const charge = await enroll(page);
  const statuses = await page.evaluate(async (id) => {
    const post = (path: string, body: unknown) => fetch(`/api/v1${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then((r) => r.status);
    return [
      await post(`/charges/${id}/payments`, { method: "CASH" }),
      await post(`/charges/${id}/refund`, { key: crypto.randomUUID(), kind: "PARTIAL", amountCents: 5000, reason: "STUDENT_REQUEST" }),
    ];
  }, charge);
  expect(statuses).toEqual([201, 200]);
  await open(page, "/cobrancas/recebimentos");
  await expect(page.getByRole("heading", { name: "Recebimentos", level: 1 })).toBeVisible();
  await pickUnit(page);
  const total = page.getByText("Recebido no período").locator("..");
  await expect(total).toContainText(/R\$\s150,00/);
  await expect(total).toContainText("Devolvido");
  await expect(page.getByRole("row").filter({ hasText: "Devolvido" }).first()).toContainText(/-R\$\s50,00/);
  await expect(page.getByRole("navigation", { name: "Menu Principal" })).toBeVisible();

  await page.setViewportSize({ width: 360, height: 740 });
  await expect(page.getByRole("table")).toHaveCount(0);
  await expect(total).toContainText(/-R\$\s50,00/);
  expect(await noSideScroll(page)).toBe(true);
  expect(await violations(page)).toEqual([]);
});

// RF-COB-03 (issue 915): no menu; o endereço antigo leva ao novo; a linha do dia lista os alunos, com os valores à direita, e o nome abre a ficha.
test("Próximas mensalidades: menu, endereço antigo, linha do dia até a ficha", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await login(page);
  await enroll(page);
  await open(page, "/cobrancas/previa");
  await expect(page).toHaveURL(/\/cobrancas\/proximas-mensalidades$/);
  await expect(page.getByRole("heading", { name: "Próximas Mensalidades", level: 1 })).toBeVisible();
  const menu = page.getByRole("navigation", { name: "Menu Principal" });
  await expect(menu.getByRole("link", { name: "Próximas Mensalidades" })).toHaveAttribute("aria-current", "page");
  await page.getByRole("row").nth(1).getByRole("cell").nth(1).click();
  await expect(page).toHaveURL(/\?dia=\d+$/);
  const amount = page.getByRole("row").nth(1).getByRole("cell").filter({ hasText: /^R\$/ }).last();
  await expect(amount).toHaveText(/^R\$\s[\d.]+,\d{2}$/);
  await expect(amount).toHaveCSS("text-align", "right");
  await page.getByRole("row").nth(1).getByRole("link").click();
  await expect(page).toHaveURL(/\/alunos\/[0-9a-f-]+$/);
  await expect(menu).toBeVisible();
});

// RNF-56 (issue 652, CA14): as telas mexidas abrem dentro da moldura e não rolam para o lado a 360 px.
test("Cobranças, Atrasos, Recebimentos, Próximas mensalidades e painel dentro da moldura, sem rolagem lateral e sem violação no axe a 360 px", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await login(page);
  const charge = await enroll(page);
  for (const [path, title] of [
    ["/cobrancas", "Cobranças"],
    ["/cobrancas/atrasados", "Atrasos"],
    ["/cobrancas/recebimentos", "Recebimentos"],
    ["/cobrancas/proximas-mensalidades", "Próximas Mensalidades"],
  ]) {
    await open(page, path);
    await expect(page.getByRole("heading", { name: title, level: 1 })).toBeVisible();
    await expect(page.getByRole("button", { name: "Menu", exact: true })).toBeVisible();
    expect(await noSideScroll(page), path).toBe(true);
    expect(await violations(page), path).toEqual([]);
  }
  await open(page, `/cobrancas/${charge}`);
  const panel = page.getByRole("dialog").first();
  await expect(panel.getByRole("heading", { name: "Origem e Histórico", level: 3 })).toBeVisible();
  expect(await noSideScroll(page)).toBe(true);
});

// RNF-59, R7, R13 (issue 895): a gaveta da cobrança a 360 px, dentro da moldura, tem uma ação numa linha só e o "⋯" com as outras (a destrutiva por último) e a janela do cancelamento abre sobre ela. Axe nos dois temas.
for (const scheme of ["light", "dark"] as const) {
  test(`@critical Gaveta da cobrança a 360 px: ação visível numa linha e as outras no ⋯ (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await login(page);
    const id = await enroll(page);
    await page.setViewportSize({ width: 360, height: 740 });
    await open(page, `/cobrancas/${id}`);
    await expect(page.getByRole("navigation").first()).toBeAttached(); // dentro da moldura
    const gaveta = page.getByRole("dialog").first();
    const pagar = gaveta.getByRole("button", { name: "Registrar Pagamento", exact: true });
    await expect(pagar).toBeVisible();
    expect((await pagar.boundingBox())!.height).toBeLessThanOrEqual(48); // uma linha: sem quebra de texto
    expect(await violations(page)).toEqual([]);
    await gaveta.getByRole("button", { name: /^Ações de / }).click();
    const itens = await page.getByRole("menuitem").allInnerTexts();
    expect(itens).toEqual(["Renegociar", "Cancelar cobrança"]); // issue 913: sem Enviar Lembrete nem Ver Aluno
    expect(await noSideScroll(page)).toBe(true);
    await page.getByRole("menuitem", { name: "Cancelar cobrança" }).click();
    await expect(page.getByRole("dialog", { name: /Cancelar/ })).toBeVisible(); // a janela do cancelamento (tem campos: D4, sem o par Não/Sim)
    expect(await violations(page)).toEqual([]);
    // issue 913: o nome do aluno leva à ficha, dentro da moldura.
    await page.keyboard.press("Escape");
    await gaveta.getByRole("link").first().click();
    await expect(page).toHaveURL(/\/alunos\/[0-9a-f-]+$/);
    await expect(page.getByRole("button", { name: "Menu", exact: true })).toBeVisible();
  });
}

// RN-COB-09, RNF-59 (issue 914): Renegociar é tela. Abre pela gaveta, dentro da moldura, a 360 px; 1 parcela com valor novo (claro) e 3 parcelas (escuro); axe nos dois temas.
for (const [scheme, parcels] of [["light", "1"], ["dark", "3"]] as const) {
  test(`@critical Renegociar a 360 px pela gaveta, com ${parcels} parcela(s) (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await login(page);
    const id = await enroll(page);
    await page.setViewportSize({ width: 360, height: 740 });
    await open(page, `/cobrancas/${id}`);
    await page.getByRole("dialog").first().getByRole("button", { name: /^Ações de / }).click();
    await page.getByRole("menuitem", { name: "Renegociar" }).click();
    await expect(page).toHaveURL(new RegExp(`/cobrancas/${id}/renegociar$`));
    await expect(page.getByRole("heading", { name: "Renegociar", level: 1 })).toBeVisible();
    await expect(page.getByRole("button", { name: "Menu", exact: true })).toBeVisible(); // dentro da moldura
    await expect(page.getByRole("dialog")).toHaveCount(0);
    if (parcels === "1") await page.getByLabel(/Novo Valor/).fill("5000");
    else await page.getByRole("combobox", { name: "Parcelas" }).selectOption(parcels);
    await page.getByLabel(/Primeiro Vencimento/).fill("2099-01-31");
    await page.getByRole("combobox", { name: /Motivo/ }).selectOption("OTHER");
    await page.getByRole("textbox", { name: /Descreva o Motivo/ }).fill("Acordo");
    if (parcels === "3") await expect(page.getByRole("table", { name: "Prévia das Parcelas" }).getByRole("row")).toHaveCount(4);
    expect(await noSideScroll(page)).toBe(true);
    expect(await violations(page)).toEqual([]);
    await page.getByRole("button", { name: "Renegociar", exact: true }).click();
    await expect(page.getByText("Cobrança renegociada.").first()).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`/cobrancas/${id}$`));
  });
}

// Issue 799 (CA10): marcar a cobrança mostra a barra dentro da moldura; cancelar em lote pede um motivo e avisa a contagem.
test("Cobranças: cancelar em lote pela barra de seleção", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 }); // cartões
  await login(page);
  await enroll(page);
  await open(page, "/cobrancas");
  await expect(page.getByRole("button", { name: "Menu", exact: true })).toBeVisible(); // a moldura
  await page.getByRole("checkbox", { name: /^Selecionar cobrança de/ }).first().check();
  await expect(page.getByText("1 selecionado")).toBeVisible();
  expect(await violations(page)).toEqual([]);
  await page.setViewportSize({ width: 1440, height: 900 }); // tabela (issue 1065)
  await expect(page.getByRole("table")).toBeVisible();
  expect(await violations(page)).toEqual([]);
  await page.setViewportSize({ width: 360, height: 800 });
  await page.getByRole("button", { name: "Cancelar", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Cancelar Cobranças" });
  await dialog.getByLabel("Motivo *", { exact: true }).selectOption("NOT_OWED");
  await dialog.getByRole("button", { name: "Cancelar", exact: true }).click();
  await expect(page.getByText("1 cobrança cancelada.")).toBeVisible();
  await expect(page.getByText("1 selecionado")).toHaveCount(0);
});

// Issue 1279 (RN-COB-11, RF-COB-04): cobrança avulsa para uma turma e para os marcados em Alunos, e pagamento de várias, a 360 px e dentro da moldura; axe nos dois temas.
for (const scheme of ["light", "dark"] as const) {
  test(`Cobrança em grupo e pagamento em grupo a 360 px (${scheme})`, async ({ page }) => {
    const ADULT = "00000000-0000-0000-0000-000000000701";
    const MINOR = "00000000-0000-0000-0000-000000000702";
    const CLASS = "00000000-0000-0000-0000-000000000601";
    await page.emulateMedia({ colorScheme: scheme });
    await login(page);
    await enroll(page);
    await page.setViewportSize({ width: 360, height: 800 });
    // O MSW sem cenários não tem alunos na turma: a resposta dela leva o matriculado e mais um, que a pessoa tira da lista.
    await page.waitForFunction("window.__mswOverride");
    const roster = { id: CLASS, unit: { id: CENTRO, name: "Unidade Centro" }, students: [{ id: ADULT, name: "Aluno Adulto Fictício" }, { id: MINOR, name: "Aluno Menor Fictício" }] };
    await page.evaluate(`window.__mswOverride({ method: "get", path: "/classes/${CLASS}", status: 200, body: ${JSON.stringify(roster)} })`);
    const fill = async (description: string) => {
      const dialog = page.getByRole("dialog", { name: "Nova Cobrança Avulsa" });
      await dialog.getByLabel(/Descrição/).fill(description);
      await dialog.getByLabel(/Valor/).fill("12000");
      await dialog.getByLabel(/Vencimento/).fill("2099-01-31");
      return dialog;
    };

    await open(page, "/cobrancas");
    await expect(page.getByRole("button", { name: "Menu", exact: true })).toBeVisible(); // dentro da moldura
    await page.getByRole("button", { name: "Nova cobrança", exact: true }).click();
    const byClass = page.getByRole("dialog", { name: "Nova Cobrança Avulsa" });
    await byClass.getByText("Uma turma", { exact: true }).click();
    const unit = byClass.getByRole("combobox", { name: /Unidade/ });
    if (await unit.isVisible()) await unit.selectOption(CENTRO);
    await byClass.getByRole("combobox", { name: /^Turma/ }).selectOption(CLASS);
    await byClass.getByRole("checkbox", { name: "Aluno Menor Fictício" }).uncheck();
    await fill("Exame de faixa");
    await expect(byClass.getByText("1 cobrança · R$ 120,00")).toBeVisible();
    expect(await noSideScroll(page)).toBe(true);
    expect(await violations(page)).toEqual([]);
    await byClass.getByRole("button", { name: "Criar cobranças" }).click();
    await expect(page.getByText("1 cobrança criada.").first()).toBeVisible();

    await open(page, "/alunos");
    await page.getByRole("checkbox", { name: "Selecionar Aluno Adulto Fictício" }).check();
    await page.getByRole("button", { name: "Nova Cobrança", exact: true }).click();
    const marked = await fill("Camiseta");
    await expect(marked.getByRole("checkbox", { name: "Aluno Adulto Fictício" })).toBeChecked();
    expect(await violations(page)).toEqual([]);
    await marked.getByRole("button", { name: "Criar cobranças" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    // A mensalidade da matrícula e as duas avulsas.
    await open(page, "/cobrancas");
    const boxes = page.getByRole("checkbox", { name: /^Selecionar cobrança de/ });
    await expect(boxes.nth(2)).toBeVisible();
    const marcadas = await boxes.all();
    for (const box of marcadas) await box.check();
    await page.getByRole("button", { name: "Registrar Pagamento", exact: true }).click();
    const pay = page.getByRole("dialog", { name: "Registrar Pagamentos" });
    await expect(pay.getByRole("region", { name: "Cobranças marcadas" })).toBeVisible();
    expect(await noSideScroll(page)).toBe(true);
    expect(await violations(page)).toEqual([]);
    await pay.getByRole("button", { name: "Registrar pagamentos" }).click();
    await expect(page.getByText(new RegExp(`^${marcadas.length} pagamentos registrados\\.`)).first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Registrar Pagamento", exact: true })).toHaveCount(0); // a seleção foi limpa
  });
}

// Issue 1287 (RN-ACE-32): o Administrador sem as liberações não vê cancelar nem o faturamento. A sessão simulada vive na página:
// a Ana matricula o aluno pela API e, sem recarregar, quem entra pela tela é o Administrador sem nada liberado.
for (const scheme of ["light", "dark"] as const) {
  test(`Cobranças sem liberação: sem Cancelar, sem Total nem Pago e Recebimentos só de hoje, a 360 px (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/entrar");
    await expect(page.getByLabel("E-mail")).toBeVisible();
    const signedIn = await page.evaluate(async () => (await fetch("/api/v1/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: "ana@exemplo.com", password: "segredo123" }) })).status);
    expect(signedIn).toBeLessThan(300);
    const charge = await enroll(page);
    await page.getByLabel("E-mail").fill("restrito@exemplo.com");
    await page.getByLabel("Senha").fill("segredo123");
    await page.getByRole("button", { name: "Entrar" }).click();
    await expect(page.getByRole("heading", { name: /^(Olá|Bem-vindo)/ })).toBeVisible();

    await open(page, "/cobrancas");
    const totals = page.getByRole("group", { name: "Totais da lista" });
    await expect(totals.getByRole("button", { name: /^Em aberto/ })).toBeVisible();
    await expect(totals.getByRole("button")).toHaveCount(1);
    await expect(totals).not.toContainText(/Total|Pago/);
    await expect(page.getByRole("main").getByRole("checkbox")).toHaveCount(0);
    await page.setViewportSize({ width: 360, height: 740 });
    expect(await noSideScroll(page)).toBe(true);
    expect(await violations(page)).toEqual([]);

    await open(page, `/cobrancas/${charge}`);
    const drawer = page.getByRole("dialog").first();
    await expect(drawer.getByRole("button", { name: "Registrar Pagamento", exact: true })).toBeVisible();
    await drawer.getByRole("button", { name: /^Ações de / }).click();
    await expect(page.getByRole("menuitem")).toHaveText(["Renegociar"]);
    expect(await violations(page)).toEqual([]);
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");

    await open(page, "/cobrancas/recebimentos");
    await expect(page.getByRole("heading", { name: "Recebimentos", level: 1 })).toBeVisible();
    await pickUnit(page);
    for (const name of ["Ontem", "Escolher Datas"]) await expect(page.getByRole("button", { name })).toHaveCount(0);
    expect(await noSideScroll(page)).toBe(true);
    expect(await violations(page)).toEqual([]);
  });
}
