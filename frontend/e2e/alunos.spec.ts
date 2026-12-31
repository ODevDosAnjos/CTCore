import { createRequire } from "node:module";
import type { Page } from "@playwright/test";
import { openAllSections } from "./support/filtros";
import { acaoDaGaveta } from "./support/gaveta";
import { expect, test } from "./support/msw";
import { confirmed } from "./support/concluding";

const axePath = createRequire(import.meta.url).resolve("axe-core/axe.min.js");

const MENOR = "00000000-0000-0000-0000-000000000702";
const MENOR_ROW = {
  id: MENOR, name: "Aluno Menor Fictício", photoUrl: null, birthDate: "2014-05-02", age: 12, minor: true, ageRange: null,
  registeredUnit: { id: "00000000-0000-0000-0000-000000000021", name: "Unidade Centro" }, createdAt: "2026-01-10T12:00:00Z",
  seals: [], status: "ACTIVE", financialStatus: "CURRENT", modalities: [],
};

async function open(page: Page, path: string) {
  await page.evaluate(`history.pushState({}, "", ${JSON.stringify(path)}); dispatchEvent(new PopStateEvent("popstate"))`);
}

// RF-ALU-01: o Coordenador abre Pessoas › Alunos, vê a lista e filtra pelo nome.
test("@critical Coordenador filtra a lista de alunos", async ({ page }) => {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  const nav = page.getByRole("navigation", { name: "Menu Principal" });
  await nav.getByText("Pessoas", { exact: true }).click();
  await expect(nav.getByRole("link", { name: "Alunos" })).toBeVisible();
  await open(page, "/alunos"); // o link recarrega a página e a sessão simulada se perderia
  await expect(page.getByRole("heading", { name: "Alunos", level: 1 })).toBeVisible();
  await expect(page.getByText("Aluno Adulto Fictício")).toBeVisible();
  await expect(page.getByText("Aluno Menor Fictício")).toBeVisible();

  await page.getByRole("searchbox", { name: "Buscar" }).fill("menor");
  await expect(page.getByText("Aluno Menor Fictício")).toBeVisible();
  await expect(page.getByText("Aluno Adulto Fictício")).toHaveCount(0);
});

// RF-ALU-02: o Coordenador filtra a lista pelo selo "Cadastro Incompleto" e vê só o aluno esperado, com a etiqueta.
test("@critical Coordenador filtra alunos por selo", async ({ page }) => {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  await open(page, "/alunos");
  await expect(page.getByText("Aluno Menor Fictício")).toBeVisible();

  await page.getByRole("button", { name: /^Filtros/ }).click();
  await openAllSections(page.getByRole("dialog", { name: "Filtros" }));
  await page.getByRole("group", { name: "Selos" }).getByRole("checkbox", { name: "Cadastro Incompleto" }).click();
  await page.keyboard.press("Escape");
  await expect(page.getByText("Aluno Menor Fictício")).toHaveCount(0);
  await expect(page.getByText("Aluno Adulto Fictício")).toBeVisible();
  await expect(page.getByRole("table").getByText("Cadastro Incompleto", { exact: true })).toBeVisible();
});

// RF-ALU-03 e RNF-59 (issue 788): a ficha abre como tela na moldura, com trilha; a trilha volta à lista na mesma página e filtro.
test("@critical Coordenador abre a ficha do aluno", async ({ page, msw }) => {
  // Página 2 de um filtro com mais de 25 alunos: a linha é um aluno do MSW.
  await msw.override({ method: "get", path: "/students", status: 200, body: { items: [MENOR_ROW], page: 2, size: 25, total: 30 } });
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  await open(page, "/alunos?pagina=2&status=ACTIVE");
  await page.getByRole("link", { name: "Abrir a Ficha de Aluno Menor Fictício" }).click();

  await expect(page).toHaveURL(new RegExp(`/alunos/${MENOR}[?]pagina=2&status=ACTIVE$`));
  const main = page.getByRole("main");
  await expect(main.getByRole("heading", { name: "Aluno Menor Fictício", level: 1 })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const trail = page.getByRole("navigation", { name: "Você Está em" });
  await expect(trail).toContainText("Pessoas");
  await expect(trail.getByText("Aluno Menor Fictício")).toHaveAttribute("aria-current", "page");

  await main.getByRole("tab", { name: "Responsáveis" }).click();
  await expect(main.getByText("Responsável Um Fictício")).toBeVisible();
  await expect(main.getByRole("button", { name: "Vincular Responsável" })).toBeVisible();
  await expect(page).toHaveURL(/aba=responsaveis/);

  await trail.getByRole("link", { name: "Alunos" }).click();
  await expect(page).toHaveURL(/\/alunos[?]pagina=2&status=ACTIVE$/);
  await expect(page.getByRole("heading", { name: "Alunos", level: 1 })).toBeVisible();
  await expect(page.getByRole("link", { name: "Abrir a Ficha de Aluno Menor Fictício" })).toBeVisible();
});

// RF-ALU-04 e RNF-59 (issue 788): Editar dados pessoais é tela com trilha até a ficha e rodapé fixo; Cancelar volta à ficha.
test("Coordenador edita os dados pessoais em tela e cancela de volta à ficha", async ({ page }) => {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  await open(page, `/alunos/${MENOR}?q=menor`);
  await page.getByRole("button", { name: "Editar", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/alunos/${MENOR}/editar[?]q=menor$`));
  await expect(page.getByRole("heading", { name: "Editar Dados Pessoais", level: 1 })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const trail = page.getByRole("navigation", { name: "Você Está em" });
  await expect(trail.getByRole("link", { name: "Aluno Menor Fictício" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Salvar" })).toBeInViewport();
  await page.getByRole("button", { name: "Cancelar" }).click();
  await expect(page).toHaveURL(new RegExp(`/alunos/${MENOR}[?]q=menor$`));
  await expect(page.getByRole("heading", { name: "Aluno Menor Fictício", level: 1 })).toBeVisible();
});

// Issue 788 (CA10, CA12): a 360 px ficha e edição não rolam para os lados e a seta da barra volta ao trecho anterior da trilha.
test("Ficha e edição a 360 px: sem rolagem lateral e seta de voltar pela trilha", async ({ page }) => {
  await loginAna(page);
  await open(page, `/alunos/${MENOR}?pagina=2`);
  await expect(page.getByRole("heading", { name: "Aluno Menor Fictício", level: 1 })).toBeVisible();
  expect(await noOverflow(page)).toBe(true);
  await page.getByRole("button", { name: "Editar", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Editar Dados Pessoais", level: 1 })).toBeVisible();
  await expect(page.getByRole("button", { name: "Salvar" })).toBeInViewport();
  expect(await noOverflow(page)).toBe(true);
  const back = page.getByRole("banner").getByRole("link", { name: "Voltar", exact: true });
  await back.click();
  await expect(page).toHaveURL(new RegExp(`/alunos/${MENOR}[?]pagina=2$`));
  await expect(page.getByRole("heading", { name: "Aluno Menor Fictício", level: 1 })).toBeVisible();
  await back.click();
  await expect(page).toHaveURL(/\/alunos[?]pagina=2$/);
  await expect(page.getByRole("banner").getByRole("link", { name: "Voltar ao Início" })).toHaveAttribute("href", "/");
});

// #459 CA7: a 360 px a lista de alunos não tem rolagem lateral.
test("Alunos a 360 px sem rolagem lateral", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  await open(page, "/alunos");
  await expect(page.getByText("Aluno Adulto Fictício")).toBeVisible();
  expect(await page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")).toBe(true);
});

// RF-ALU-01 (issue 899): dentro da moldura a lista tem a coluna Modalidades e Faixa e não repete idade e unidade abaixo do nome; a 360 px não rola de lado.
test("Alunos mostram Modalidades e Faixa sem repetir idade e unidade abaixo do nome", async ({ page }) => {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  await open(page, "/alunos");
  await expect(page.getByRole("navigation", { name: "Menu Principal" })).toBeVisible();
  await expect(page.getByRole("columnheader", { name: "Modalidades e Faixa" })).toBeVisible();
  await expect(page.getByRole("columnheader", { name: "Graduação" })).toHaveCount(0);
  const row = page.getByRole("row", { name: /Aluno Adulto Fictício/ });
  await expect(row).toBeVisible();
  await expect(row.getByText(/anos · /)).toHaveCount(0);
  await page.setViewportSize({ width: 360, height: 800 });
  await expect(page.getByText("Aluno Adulto Fictício")).toBeVisible();
  expect(await page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")).toBe(true);
});

async function loginAna(page: Page) {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
}
const ADULTO = "00000000-0000-0000-0000-000000000701";
// cenário: matrícula concluída pela API simulada, que gera a mensalidade em aberto do aluno adulto
const matricular = async (page: Page) => {
  const body = await confirmed(page, ADULTO, {
    modalities: [{ unitId: "00000000-0000-0000-0000-000000000021", modalityId: "00000000-0000-0000-0000-000000000103", primaryClassId: "00000000-0000-0000-0000-000000000601", planId: "00000000-0000-0000-0000-000000000602" }],
    units: [],
  });
  await page.evaluate(async ([id, sent]) => {
    const r = await fetch(`/api/v1/students/${id as string}/enrollment/conclude`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(sent) });
    if (!r.ok) throw new Error(String(r.status));
  }, [ADULTO, body] as const);
};
const noOverflow = (page: Page) => page.evaluate("document.documentElement.scrollWidth <= window.innerWidth");

// #461 CA8: a 360 px as janelas Cancelar cobrança e Encerrar modalidade não têm rolagem lateral.
test("Cancelar cobrança a 360 px sem rolagem lateral", async ({ page }) => {
  await loginAna(page);
  await matricular(page);
  await open(page, "/cobrancas");
  await page.getByRole("button", { name: /^Abrir cobrança de Aluno Adulto/ }).first().click();
  await acaoDaGaveta(page, page.getByRole("dialog"), "Cancelar cobrança");
  const dialog = page.getByRole("dialog", { name: "Cancelar Cobrança" });
  await dialog.getByLabel("Motivo *", { exact: true }).selectOption("OTHER");
  await expect(dialog.getByLabel("Descreva o Motivo")).toBeVisible();
  expect(await noOverflow(page)).toBe(true);
  expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
});

test("Encerrar modalidade a 360 px sem rolagem lateral", async ({ page }) => {
  await loginAna(page);
  await matricular(page);
  await open(page, `/alunos/${ADULTO}`);
  await page.getByRole("tab", { name: "Matrícula" }).click();
  await page.getByRole("button", { name: "Ações de Jiu-Jitsu", exact: true }).click();
  await page.getByRole("menuitem", { name: "Encerrar" }).click();
  const dialog = page.getByRole("dialog", { name: /^Encerrar / });
  await dialog.getByLabel("Motivo *", { exact: true }).selectOption("SCHEDULE");
  await dialog.getByRole("combobox").nth(1).selectOption("cancel");
  await expect(dialog.getByLabel("Motivo do Cancelamento")).toBeVisible();
  expect(await noOverflow(page)).toBe(true);
  expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
});

// #464 CA6: o estado de erro da lista a 360 px, com o servidor em 500, não rola para os lados.
test("Erro ao carregar a lista a 360 px sem rolagem lateral", async ({ page, msw }) => {
  await msw.override({ method: "get", path: "/students", status: 500, body: { code: "INTERNAL", message: "Erro." } });
  await loginAna(page);
  await page.setViewportSize({ width: 360, height: 740 });
  await open(page, "/alunos");
  await expect(page.getByRole("button", { name: "Tentar de Novo" })).toBeVisible();
  expect(await noOverflow(page)).toBe(true);
});

// #830: espera a resposta de GET /api/v1/students, sem o prazo de 5 s do `expect`; registrar antes da ação.
const waitStudents = (page: Page, match: (ageRanges: string) => boolean = () => true) =>
  page.waitForResponse((response) => {
    const url = new URL(response.url());
    return url.pathname === "/api/v1/students" && match(url.searchParams.getAll("ageRangeId").join(","));
  });

// RNF-51: os filtros aceitam vários valores no endereço, o botão conta os ativos e Limpar zera tudo; a tabela fica em cartão dentro da moldura, com rodapé fixo.
test("@critical Coordenador combina faixas etárias no endereço e limpa os filtros", async ({ page }) => {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForURL((url) => url.pathname !== "/entrar");
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  const lista = waitStudents(page);
  await open(page, "/alunos");
  await lista;
  await expect(page.getByRole("navigation", { name: "Menu Principal" })).toBeVisible();
  await expect(page.getByText("Aluno Menor Fictício")).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Resultados" })).toBeVisible();
  await page.getByRole("button", { name: /^Filtros/ }).click();
  await openAllSections(page.getByRole("dialog", { name: "Filtros" }));
  const faixa = page.getByRole("group", { name: "Faixa Etária" });
  await faixa.getByRole("checkbox", { name: "Adulto" }).click();
  await expect(faixa.getByRole("checkbox", { name: "Adulto" })).toBeChecked(); // só depois de redesenhar: o clique seguinte usa o valor novo
  await expect(page).toHaveURL(/ageRangeId=[^&,%]+$/);
  const filtrada = waitStudents(page, (faixas) => faixas.includes(","));
  await faixa.getByRole("checkbox", { name: "Infantil" }).click();
  await expect(faixa.getByRole("checkbox", { name: "Infantil" })).toBeChecked();
  await expect(page).toHaveURL(/ageRangeId=[^&]+%2C[^&]+/);
  await expect(page.getByRole("button", { name: "Filtros 1" })).toBeVisible();
  await filtrada;
  await expect(page.getByText("Aluno Menor Fictício")).toBeVisible();
  await expect(page.getByText("Aluno Adulto Fictício")).toBeVisible();
  await page.getByRole("button", { name: "Limpar Filtros" }).click();
  await expect(page).not.toHaveURL(/ageRangeId/);
});

// RF-LGP-04 (issue 120): o Coordenador anonimiza o aluno pelo ⋯ da ficha, com a palavra e a senha; a ficha passa a mostrar o selo.
test("@critical Coordenador anonimiza um aluno", async ({ page }) => {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  await open(page, "/alunos/00000000-0000-0000-0000-000000000701");
  const main = page.getByRole("main");
  await expect(main.getByRole("heading", { name: "Aluno Adulto Fictício", level: 1 })).toBeVisible();
  await main.getByRole("button", { name: "Ações de Aluno Adulto Fictício" }).click();
  await page.getByRole("menuitem", { name: "Anonimizar Aluno" }).click();
  const dialog = page.getByRole("dialog", { name: "Anonimizar Aluno" });
  await dialog.getByLabel("Digite ANONIMIZAR para Confirmar").fill("ANONIMIZAR");
  await dialog.getByRole("button", { name: "Anonimizar aluno" }).click();
  const reauth = page.getByRole("dialog", { name: "Confirme que É Você" });
  await reauth.getByLabel("Senha").fill("segredo123");
  await reauth.getByRole("button", { name: "Confirmar" }).click();
  await expect(page.getByText("Aluno anonimizado.")).toBeVisible();
  await expect(main.getByRole("heading", { name: "Aluno anonimizado", level: 1 })).toBeVisible();
  await expect(main.getByText("Anonimizado", { exact: true })).toBeVisible();
  await expect(main.getByRole("button", { name: "Editar", exact: true })).toHaveCount(0);
});

// Issue 799 (CA1, CA3): a barra de seleção aparece dentro da moldura, na tabela e no cartão a 360 px, sem rolagem lateral e sem falha no axe nos dois temas.
for (const scheme of ["light", "dark"] as const) {
  test(`Alunos: barra de seleção dentro da moldura e a 360 px (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await page.goto("/entrar");
    await page.getByLabel("E-mail").fill("ana@exemplo.com");
    await page.getByLabel("Senha").fill("segredo123");
    await page.getByRole("button", { name: "Entrar" }).click();
    await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
    await open(page, "/alunos");
    await expect(page.getByRole("navigation", { name: "Menu Principal" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Limpar seleção" })).toHaveCount(0);
    await page.getByRole("checkbox", { name: "Selecionar Linha" }).first().check();
    await expect(page.getByText("1 selecionado")).toBeVisible();
    await expect(page.getByRole("button", { name: "Trocar de Turma" })).toBeVisible();
    await expect(page).toHaveURL(/\/alunos$/);
    await page.setViewportSize({ width: 360, height: 800 });
    await expect(page.getByRole("checkbox", { name: /^Selecionar Aluno/ }).first()).toBeChecked();
    expect(await noOverflow(page)).toBe(true);
    await page.addScriptTag({ path: axePath });
    expect(await page.evaluate(async () => (await (globalThis as unknown as { axe: { run: () => Promise<{ violations: unknown[] }> } }).axe.run()).violations)).toEqual([]);
    await page.getByRole("button", { name: "Limpar seleção" }).click();
    await expect(page.getByText("1 selecionado")).toHaveCount(0);
  });
}

// Issue 1200 (CA1): o CPF de outro aluno marca o campo, leva o foco a ele e o erro fica à vista, no computador e no celular.
for (const width of [1440, 390]) {
  test(`CPF repetido ao editar o aluno fica à vista (${width} px)`, async ({ page }) => {
    await loginAna(page);
    await page.setViewportSize({ width, height: 800 });
    await open(page, `/alunos/${MENOR}/editar`);
    const cpf = page.getByRole("textbox", { name: "CPF" });
    await cpf.fill("529.982.247-25");
    await page.getByRole("textbox", { name: "Nome do Contato" }).scrollIntoViewIfNeeded();
    await page.getByRole("button", { name: "Salvar" }).click();
    await expect(cpf).toHaveAttribute("aria-invalid", "true");
    await expect(cpf).toBeFocused();
    await expect(cpf).toBeInViewport({ ratio: 1 });
    await expect(page.getByText("Este CPF já está cadastrado para Aluno Adulto Fictício.").first()).toBeInViewport();
    await expect(page.getByRole("button", { name: "Abrir Ficha" })).toBeAttached();
  });
}
