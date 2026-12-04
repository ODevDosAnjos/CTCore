import { expect, test, type Page } from "@playwright/test";

async function open(page: Page, path: string) {
  await page.evaluate(`history.pushState({}, "", ${JSON.stringify(path)}); dispatchEvent(new PopStateEvent("popstate"))`);
}

async function login(page: Page) {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Bem-vindo ao ctcore" })).toBeVisible();
}

// Com "todas as unidades" na barra, Recebimentos e Prévia pedem a unidade na própria tela.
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

// RF-COB-01 (issue 652, CA1): "Ver atrasados" fica no cabeçalho, ao lado de Recebimentos e Prévia, e leva à tela dentro da moldura.
test("Cobranças: Ver atrasados no cabeçalho leva aos atrasados dentro da moldura", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await login(page);
  await open(page, "/cobrancas");
  const header = page.locator("header").filter({ has: page.getByRole("heading", { name: "Cobranças", level: 1 }) });
  for (const name of ["Recebimentos do dia", "Prévia da geração", "Ver atrasados"]) await expect(header.getByRole("link", { name })).toBeVisible();
  await header.getByRole("link", { name: "Ver atrasados" }).click();
  await expect(page).toHaveURL(/\/cobrancas\/atrasados$/);
  await expect(page.getByRole("heading", { name: "Em atraso", level: 1 })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Menu principal" })).toBeVisible();
});

// RF-COB-08 (issue 652, CA10): o calendário vai até hoje da unidade; data futura digitada mostra o aviso e não troca o dia.
test("Recebimentos do dia: data futura é recusada", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-10-20T12:00:00") });
  await page.setViewportSize({ width: 1440, height: 900 });
  await login(page);
  await open(page, "/cobrancas/recebimentos");
  await pickUnit(page);
  const field = page.getByLabel("Data", { exact: true });
  await expect(field).toHaveValue("2026-10-20");
  await expect(field).toHaveAttribute("max", "2026-10-20");
  await expect(page.getByRole("button", { name: "Próximo dia" })).toHaveCount(0);
  await field.fill("2026-10-21");
  await expect(page.getByRole("alert").filter({ hasText: "Escolha uma data entre" })).toContainText("e hoje.");
  await expect(page.getByText("Terça, 20 de outubro de 2026")).toBeVisible();
  await field.fill("2026-10-18");
  await expect(page.getByText("Domingo, 18 de outubro de 2026")).toBeVisible();
});

// RF-COB-03 (issue 652, CA13): "Ver alunos" mostra os valores em reais numa coluna à direita.
test("Prévia da geração: Ver alunos com os valores em reais", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await login(page);
  await enroll(page);
  await open(page, "/cobrancas/previa");
  await pickUnit(page);
  const view = page.getByRole("button", { name: /^Ver alunos do dia/ }).first();
  await view.click();
  const lines = page.locator(`#${await view.getAttribute("aria-controls")}`);
  await expect(lines.getByRole("columnheader", { name: "Valor" })).toBeVisible();
  const amount = lines.getByRole("row").nth(1).getByRole("cell").nth(3);
  await expect(amount).toHaveText(/^R\$\s[\d.]+,\d{2}$/);
  await expect(amount).toHaveCSS("text-align", "right");
});

// RNF-56 (issue 652, CA14): as telas mexidas abrem dentro da moldura e não rolam para o lado a 360 px.
test("Cobranças, Recebimentos, Prévia e painel dentro da moldura e sem rolagem lateral a 360 px", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await login(page);
  const charge = await enroll(page);
  for (const [path, title] of [
    ["/cobrancas", "Cobranças"],
    ["/cobrancas/recebimentos", "Recebimentos do dia"],
    ["/cobrancas/previa", "Prévia da geração"],
  ]) {
    await open(page, path);
    await expect(page.getByRole("heading", { name: title, level: 1 })).toBeVisible();
    await expect(page.getByRole("button", { name: "Menu", exact: true })).toBeVisible();
    expect(await noSideScroll(page), path).toBe(true);
  }
  await open(page, `/cobrancas/${charge}`);
  const panel = page.getByRole("dialog").first();
  await expect(panel.getByRole("heading", { name: "Origem e histórico", level: 3 })).toBeVisible();
  expect(await noSideScroll(page)).toBe(true);
});
