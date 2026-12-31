import { createRequire } from "node:module";
import type { Page } from "@playwright/test";
import { expect, test } from "./support/msw";
import { confirmed } from "./support/concluding";

const ADULTO = "00000000-0000-0000-0000-000000000701";
const MENOR = "00000000-0000-0000-0000-000000000702";

async function entrar(page: Page) {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
}

// O link recarregaria a página e a sessão simulada se perderia.
async function abrir(page: Page, path: string) {
  await page.evaluate(`history.pushState({}, "", ${JSON.stringify(path)}); dispatchEvent(new PopStateEvent("popstate"))`);
}

// Issue 893 (modelo de Ficha): aluno e professor abrem dentro da moldura, com trilha, uma ação visível, o "⋯", abas em `?aba=` e a última alteração no fim.
test("Ficha do aluno: uma ação visível, ⋯ com as outras, Responsáveis só para o menor e Última alteração no fim", async ({ page }) => {
  await entrar(page);
  await abrir(page, `/alunos/${MENOR}`);
  const main = page.getByRole("main");
  await expect(main.getByRole("heading", { name: "Aluno Menor Fictício", level: 1 })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Você Está em" }).getByText("Aluno Menor Fictício")).toHaveAttribute("aria-current", "page");
  await expect(main.getByRole("button", { name: "Editar", exact: true })).toBeVisible();
  await expect(main.getByRole("button", { name: "Cobrar" })).toHaveCount(0);
  await main.getByRole("button", { name: "Ações de Aluno Menor Fictício" }).click();
  await expect(page.getByRole("menuitem", { name: "Nova Cobrança Avulsa" })).toBeVisible();
  await page.keyboard.press("Escape");
  await main.getByRole("tab", { name: "Responsáveis" }).click();
  await expect(page).toHaveURL(/aba=responsaveis$/);
  await expect(main.getByText(/^Última alteração em /)).toBeVisible();

  await abrir(page, `/alunos/${ADULTO}?aba=responsaveis`);
  await expect(main.getByRole("heading", { name: "Aluno Adulto Fictício", level: 1 })).toBeVisible();
  await expect(main.getByRole("tab", { name: "Resumo", selected: true })).toBeVisible();
  await expect(main.getByRole("tab", { name: "Responsáveis" })).toHaveCount(0);
});

test("Ficha do professor: Editar visível, cartão Acessos e Inativar por último, abas em ?aba= e Última alteração no fim", async ({ page }) => {
  await entrar(page);
  await abrir(page, "/professores");
  await page.getByRole("link", { name: "João Pereira" }).click();
  const main = page.getByRole("main");
  await expect(main.getByRole("heading", { name: "João Pereira", level: 1 })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Você Está em" }).getByText("João Pereira")).toHaveAttribute("aria-current", "page");
  await expect(main.getByRole("button", { name: "Editar" })).toBeVisible();
  await main.getByRole("button", { name: "Ações de João Pereira" }).click();
  await expect(page.getByRole("menuitem").last()).toHaveText("Inativar");
  await page.keyboard.press("Escape");
  await main.getByRole("tab", { name: "Turmas e Aulas" }).click();
  await expect(page).toHaveURL(/aba=turmas$/);
  await expect(main.getByText(/^Última alteração em /)).toBeVisible();
});

// Issue 897 (R9): o Histórico da ficha fala português; sem código da ação e sem evento interno (rascunho).
test("Ficha do aluno: aba Histórico com textos em português, sem código nem rascunho", async ({ page }) => {
  // as ações do simulado têm data fixa e a aba mostra só os últimos 12 meses
  await page.clock.install({ time: new Date("2026-10-29T12:00:00-03:00") });
  await entrar(page);
  await abrir(page, `/alunos/${ADULTO}?aba=historico`);
  const main = page.getByRole("main");
  await expect(main.getByText("Matrícula Realizada")).toBeVisible();
  await expect(main.getByText("Modalidade Adicionada")).toBeVisible();
  await expect(main.getByText("student.", { exact: false })).toHaveCount(0);
  await expect(main.getByText("rascunho", { exact: false })).toHaveCount(0);
});

const axePath = createRequire(import.meta.url).resolve("axe-core/axe.min.js");
async function violations(page: Page) {
  await page.addScriptTag({ path: axePath });
  return page.evaluate(async () => (await (globalThis as unknown as { axe: { run: () => Promise<{ violations: unknown[] }> } }).axe.run()).violations);
}

// Issue 901: benefícios ativos no Resumo e no Financeiro; na aba Matrícula, tabela (cartões no celular) com as ações no "⋯".
test("Ficha do aluno: benefícios ativos e aba Matrícula com ações no ⋯, a 1440 e a 360 px", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await entrar(page);
  const bolsista = await confirmed(page, ADULTO, {
    modalities: [{ unitId: "00000000-0000-0000-0000-000000000021", modalityId: "00000000-0000-0000-0000-000000000103", primaryClassId: "00000000-0000-0000-0000-000000000601", planId: "00000000-0000-0000-0000-000000000602", benefit: { type: "PERCENT", value: 30, reason: "ATHLETE_SCHOLARSHIP" } }],
    units: [],
  });
  await page.evaluate(async ([id, body]) => {
    const r = await fetch(`/api/v1/students/${id as string}/enrollment/conclude`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    if (!r.ok) throw new Error(String(r.status));
  }, [ADULTO, bolsista] as const);
  await abrir(page, `/alunos/${ADULTO}`);
  const main = page.getByRole("main");
  await expect(main.getByRole("heading", { name: "Benefícios Ativos" })).toBeVisible();
  await expect(main.getByText("Bolsa 30%")).toBeVisible();
  await main.getByRole("tab", { name: "Financeiro" }).click();
  await expect(main.getByText("Bolsa 30%")).toBeVisible();

  await main.getByRole("tab", { name: "Matrícula" }).click();
  await expect(main.getByRole("table")).toBeVisible();
  await expect(main.getByText(/até 10 modalidades/)).toHaveCount(0);
  await main.getByRole("button", { name: "Ações de Jiu-Jitsu", exact: true }).click();
  await expect(page.getByRole("menuitem")).toHaveText(["Trocar Turma", "Trocar Plano", "Conceder Benefício", "Encerrar"]);
  await page.keyboard.press("Escape");

  await page.setViewportSize({ width: 360, height: 800 });
  await expect(main.getByRole("table")).toHaveCount(0);
  await expect(main.getByRole("button", { name: "Ações de Jiu-Jitsu", exact: true })).toBeVisible();
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    expect(await page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")).toBe(true);
    expect(await violations(page)).toEqual([]);
  }
});

// Issue 1178 (RN-ACE-29, RN-RSP-08): a gestão convida o adulto pela ficha e corrige o e-mail do responsável, a 360 px nos dois temas.
test("Ficha do aluno: convidar o adulto, cancelar o convite e corrigir o responsável", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await entrar(page);
  await page.evaluate(async (id) => {
    const atual = (await (await fetch(`/api/v1/students/${id}`)).json()) as Record<string, unknown>;
    const r = await fetch(`/api/v1/students/${id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...atual, email: "adulto@alfa.test" }) });
    if (!r.ok) throw new Error(String(r.status));
  }, ADULTO);
  await abrir(page, `/alunos/${ADULTO}`);
  const main = page.getByRole("main");
  await main.getByRole("button", { name: "Enviar Convite" }).click();
  await expect(main.getByText("Acesso Pendente")).toBeVisible();
  await expect(main.getByRole("button", { name: "Copiar link do convite" })).toBeVisible();
  await main.getByRole("button", { name: "Cancelar Convite" }).click();
  await page.getByRole("button", { name: "Sim, cancelar" }).click();
  await expect(main.getByText("Sem Acesso")).toBeVisible();

  await abrir(page, `/alunos/${MENOR}?aba=responsaveis`);
  await main.getByRole("button", { name: "Corrigir Dados" }).click();
  const janela = page.getByRole("dialog", { name: "Corrigir Dados do Responsável" });
  await janela.getByLabel("E-mail").fill("corrigido@alfa.test");
  await expect(janela.getByText("O convite anterior deixa de valer", { exact: false })).toBeVisible();
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    expect(await page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")).toBe(true);
    expect(await violations(page)).toEqual([]);
  }
  await janela.getByRole("button", { name: "Salvar" }).click();
  await expect(janela).toHaveCount(0);
  await expect(main.getByText("corrigido@alfa.test", { exact: false })).toBeVisible();
});

// Issue 109 (RF-INA-01): a situação de cada modalidade e o "Bloqueia em" no cabeçalho, no Resumo e na Matrícula.
test("Ficha do aluno: modalidade bloqueada e Bloqueia em, a 360 px nos dois temas", async ({ page, msw }) => {
  const row = (id: string, name: string, over: object) => ({
    id, unit: { id: "u1", name: "Centro" }, modality: { id: `md-${id}`, name }, primaryClass: { id: "k1", name: "Turma Noite" }, otherClasses: [], plan: { id: "p1", name: "Plano Mensal" },
    nextPlan: null, dueDay: 5, status: "ACTIVE", blocksOn: null, startedAt: "2026-01-10T12:00:00Z", endedAt: null, canEdit: true, closureRequestedAt: null, ...over,
  });
  await entrar(page);
  await msw.override({
    method: "get",
    path: `/students/${ADULTO}/enrollment`,
    status: 200,
    body: { id: "e1", status: "ACTIVE", enrolledAt: "2026-01-10T12:00:00Z", reopenedAt: null, modalities: [row("m1", "Jiu-Jitsu", { blocksOn: "2027-01-10" }), row("m2", "Judô", { status: "BLOCKED_OVERDUE" })] },
  });
  await page.setViewportSize({ width: 360, height: 800 });
  await abrir(page, `/alunos/${ADULTO}`);
  const main = page.getByRole("main");
  await expect(main.getByText("Jiu-Jitsu: Bloqueia em 10/01/2027")).toBeVisible();
  await expect(main.getByText("Judô: Bloqueada")).toBeVisible();
  await expect(main.getByText("Bloqueia em 10/01/2027", { exact: true })).toBeVisible();
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    expect(await page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")).toBe(true);
    expect(await violations(page)).toEqual([]);
  }
  await main.getByRole("tab", { name: "Matrícula" }).click();
  await main.getByRole("button", { name: "Ações de Judô", exact: true }).click();
  await expect(page.getByRole("menuitem")).toHaveText(["Encerrar"]);
});

// Issue 110 (RF-INA-02): inativar, a carência na janela de reativar e a reativação com débito, dentro da moldura, a 360 px e nos dois temas.
test("Ficha do aluno: inativar com motivo, carência e reativar, a 360 px", async ({ page, msw }) => {
  await entrar(page);
  const matricula = await confirmed(page, ADULTO, { modalities: [{ unitId: "00000000-0000-0000-0000-000000000021", modalityId: "00000000-0000-0000-0000-000000000103", primaryClassId: "00000000-0000-0000-0000-000000000601", planId: "00000000-0000-0000-0000-000000000602" }], units: [] });
  await page.evaluate(async ([id, body]) => {
    const r = await fetch(`/api/v1/students/${id as string}/enrollment/conclude`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    if (!r.ok) throw new Error(String(r.status));
  }, [ADULTO, matricula] as const);
  await page.setViewportSize({ width: 360, height: 800 });
  await abrir(page, `/alunos/${ADULTO}?aba=matricula`);
  const main = page.getByRole("main");
  const dialog = page.getByRole("dialog");
  const semViolacoes = async () => {
    for (const colorScheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme });
      expect(await violations(page)).toEqual([]);
    }
  };
  await main.getByRole("button", { name: "Inativar", exact: true }).click();
  await dialog.getByRole("combobox", { name: /Motivo/ }).selectOption("TRAVEL");
  await semViolacoes();
  await dialog.getByRole("button", { name: "Inativar" }).click();
  await expect(page.getByText("Modalidade inativada.")).toBeVisible();
  await expect(main.getByRole("button", { name: "Inativar", exact: true })).toHaveCount(0);
  await main.getByRole("button", { name: "Reativar" }).click();
  await expect(dialog.getByRole("checkbox", { name: /a partir de/ })).toBeDisabled();
  await dialog.getByRole("button", { name: "Cancelar" }).click();
  expect(await page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")).toBe(true);

  // Bloqueada por atraso não tem carência.
  const row = { id: "m1", unit: { id: "u1", name: "Centro" }, modality: { id: "md1", name: "Judô" }, primaryClass: { id: "k1", name: "Turma Noite" }, otherClasses: [], plan: { id: "p1", name: "Plano Mensal" }, nextPlan: null, dueDay: 5, status: "BLOCKED_OVERDUE", startedAt: "2026-01-10T12:00:00Z", endedAt: null, canEdit: true, closureRequestedAt: null, blocksOn: null, blockedAt: null, reactivableOn: null };
  const body = { id: "e1", status: "INACTIVE", enrolledAt: "2026-01-10T12:00:00Z", reopenedAt: null, modalities: [row] };
  await msw.override({ method: "get", path: `/students/${ADULTO}/enrollment`, status: 200, body });
  await msw.override({ method: "post", path: `/students/${ADULTO}/reactivation`, status: 200, body });
  await abrir(page, "/alunos");
  await abrir(page, `/alunos/${ADULTO}?aba=matricula`);
  await expect(main.getByText("Judô", { exact: true })).toBeVisible();
  await main.getByRole("button", { name: "Reativar" }).click();
  await dialog.getByRole("combobox", { name: /Motivo/ }).selectOption("AGREEMENT");
  await semViolacoes();
  await dialog.getByRole("button", { name: "Reativar" }).click();
  await expect(page.getByText("Modalidade reativada.")).toBeVisible();
});

// Issue 925 (CA6, CA10): a aba Envios da ficha, dentro da moldura, só com os endereços do aluno.
test("Ficha do aluno: aba Envios mostra os e-mails do responsável do menor e fica vazia para o adulto sem e-mail", async ({ page }) => {
  await entrar(page);
  await abrir(page, `/alunos/${MENOR}?aba=envios`);
  const main = page.getByRole("main");
  await expect(page.getByRole("navigation", { name: "Menu Principal" })).toBeVisible();
  await expect(main.getByRole("tab", { name: "Envios", selected: true })).toBeVisible();
  await expect(main.getByRole("cell", { name: "responsavel1@alfa.test" }).first()).toBeVisible();

  await abrir(page, `/alunos/${ADULTO}?aba=envios`);
  await expect(main.getByText("Nenhum E-mail Enviado")).toBeVisible();
});
