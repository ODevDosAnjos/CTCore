import { expect, test, type Page } from "@playwright/test";
import { confirmed } from "./support/concluding";

const UNIT = "/configuracoes/academia";

const CENTRO = "00000000-0000-0000-0000-000000000021";
const JIU_JITSU = "00000000-0000-0000-0000-000000000103";
const ALUNO_ADULTO = "00000000-0000-0000-0000-000000000701"; // RN-MAT-23 (item 659): só o adulto cabe na turma Jiu-Jitsu Adulto
const TURMA_ADULTO = "00000000-0000-0000-0000-000000000601";
const PLANO_LIVRE = "00000000-0000-0000-0000-000000000602";

async function open(page: Page, path: string) {
  await page.evaluate(`history.pushState({}, "", ${JSON.stringify(path)}); dispatchEvent(new PopStateEvent("popstate"))`);
}

async function call(page: Page, method: string, path: string, body?: unknown) {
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

async function login(page: Page) {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
}

// Conta as chamadas de listagem (GET na coleção, sem id) para provar que abrir e fechar o painel não refaz a lista.
function countListings(page: Page, collection: string) {
  const counter = { n: 0 };
  page.on("request", (r) => new RegExp(`/api/v1/${collection}(\\?|$)`).test(r.url()) && r.method() === "GET" && counter.n++);
  return counter;
}

// RNF-27, RNF-43 (#676): o endereço é a fonte do estado. O F5 recarrega a página; o login simulado sobrevive ao reload (sessionStorage).
test("@critical Alunos: filtro, ficha, aba, voltar e F5 ficam no endereço", async ({ page }) => {
  await login(page);
  await open(page, "/alunos?q=menor");
  await expect(page.getByText("Aluno Menor Fictício")).toBeVisible();
  await expect(page.getByText("Aluno Adulto Fictício")).toHaveCount(0);

  // RNF-59 (issue 788): a ficha é tela na moldura, com trilha; não há painel sobre a lista.
  await page.getByRole("link", { name: "Abrir a Ficha de Aluno Menor Fictício" }).click();
  const record = page.getByRole("main");
  const trail = page.getByRole("navigation", { name: "Você Está em" });
  await expect(page).toHaveURL(/\/alunos\/00000000-0000-0000-0000-000000000702\?q=menor$/);
  await record.getByRole("tab", { name: "Responsáveis" }).click();
  await expect(page).toHaveURL(/\?q=menor&aba=responsaveis$/);

  await page.reload(); // F5: o mesmo aluno, na mesma aba
  await expect(record.getByRole("tab", { name: "Responsáveis" })).toHaveAttribute("aria-selected", "true");
  await expect(page).toHaveURL(/\/alunos\/00000000-0000-0000-0000-000000000702\?q=menor&aba=responsaveis$/);
  await expect(trail.getByRole("link", { name: "Alunos" })).toHaveAttribute("href", "/alunos?q=menor");

  // D2 da issue 788: voltar pela trilha remonta a lista (que busca de novo) com o mesmo filtro.
  await trail.getByRole("link", { name: "Alunos" }).click();
  await expect(page).toHaveURL(/\/alunos\?q=menor$/);
  await expect(page.getByRole("link", { name: "Abrir a Ficha de Aluno Menor Fictício" })).toBeVisible();
  await expect(page.getByText("Aluno Adulto Fictício")).toHaveCount(0);

  await page.goBack(); // a ficha reabre, na aba que estava (a troca de aba não entrou no histórico)
  await expect(record.getByRole("tab", { name: "Responsáveis" })).toHaveAttribute("aria-selected", "true");
  await page.goBack();
  await expect(page).toHaveURL(/\/alunos\?q=menor$/);
  await expect(page.getByRole("heading", { name: "Alunos", level: 1 })).toBeVisible();
});

test("@critical Turmas: filtro, ficha em tela, trilha de volta, voltar, F5 e link para a lista de alunos", async ({ page }) => {
  await login(page);
  await open(page, "/turmas?q=Jiu");
  await expect(page.getByRole("heading", { name: "Turmas", level: 1 })).toBeVisible();
  await page.getByRole("link", { name: "Jiu-Jitsu Adulto" }).first().click();
  const ficha = page.getByRole("heading", { name: "Jiu-Jitsu Adulto", level: 1 });
  await expect(ficha).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0); // RNF-59: tela, não gaveta
  await expect(page).toHaveURL(/\/turmas\/[^/?]+\?q=Jiu$/);

  await page.reload(); // F5: o mesmo registro reabre
  await expect(ficha).toBeVisible();
  await expect(page).toHaveURL(/\/turmas\/[^/?]+\?q=Jiu$/);

  await page.getByRole("navigation", { name: "Você Está em" }).getByRole("link", { name: "Turmas" }).click();
  await expect(page).toHaveURL(/\/turmas\?q=Jiu$/);
  await expect(page.getByRole("heading", { name: "Turmas", level: 1 })).toBeVisible();

  await page.goBack(); // reabre a ficha
  await expect(ficha).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/turmas\?q=Jiu$/);
  await expect(ficha).toHaveCount(0);

  // Link para outra lista com filtro: "Ver Todos os Alunos" da ficha da turma, na aba Alunos.
  await page.getByRole("link", { name: "Jiu-Jitsu Adulto" }).first().click();
  await page.getByRole("tab", { name: "Alunos" }).click();
  await page.getByRole("link", { name: "Ver Todos os Alunos" }).click();
  await expect(page).toHaveURL(/\/alunos\?classId=[^&]+$/);
  await expect(page.getByRole("heading", { name: "Alunos", level: 1 })).toBeVisible();
});

test("@critical Professores: filtro, ficha em tela, trilha de volta, voltar e F5", async ({ page }) => {
  await login(page);
  await open(page, "/professores?q=Jo");
  const link = page.getByRole("link", { name: "João Pereira" });
  await expect(link).toBeVisible();
  await link.click();
  await expect(page).toHaveURL(/\/professores\/[^/?]+\?q=Jo$/);
  const ficha = page.getByRole("heading", { name: "João Pereira", level: 1 });
  await expect(ficha).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0); // RNF-59: tela, não gaveta

  await page.reload(); // F5: o mesmo professor reabre
  await expect(ficha).toBeVisible();
  await expect(page).toHaveURL(/\/professores\/[^/?]+\?q=Jo$/);

  await page.getByRole("navigation", { name: "Você Está em" }).getByRole("link", { name: "Professores" }).click();
  await expect(page).toHaveURL(/\/professores\?q=Jo$/);
  await expect(link).toBeVisible();

  await page.goBack();
  await expect(ficha).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/professores\?q=Jo$/);
  await expect(link).toBeVisible();
});

test("@critical Cobranças: abrir e fechar mantém o filtro; o endereço antigo chega a /cobrancas/<id>", async ({ page }) => {
  await login(page);
  await call(page, "PUT", `/modalities/${JIU_JITSU}/activation`, { active: true });
  await call(page, "PUT", `/units/${CENTRO}/modalities/${JIU_JITSU}`, { offered: true });
  const done = (await call(page, "POST", `/students/${ALUNO_ADULTO}/enrollment/conclude`, await confirmed(page, ALUNO_ADULTO, {
    modalities: [{ unitId: CENTRO, modalityId: JIU_JITSU, primaryClassId: TURMA_ADULTO, planId: PLANO_LIVRE, dueDay: 5 }],
    units: [{ unitId: CENTRO }],
  }))) as { charges: { id: string }[] };
  const id = done.charges[0].id;

  await open(page, `/cobrancas?studentId=${ALUNO_ADULTO}`);
  await expect(page.getByRole("heading", { name: "Cobranças", level: 1 })).toBeVisible();
  const listings = countListings(page, "charges");
  await page.getByText("Aluno Adulto Fictício").first().click();
  await expect(page).toHaveURL(new RegExp(`/cobrancas/${id}\\?studentId=${ALUNO_ADULTO}$`));
  const panel = page.getByRole("dialog").first();
  await expect(panel).toBeVisible();

  listings.n = 0;
  await panel.getByRole("button", { name: "Fechar" }).click();
  await expect(page).toHaveURL(new RegExp(`/cobrancas\\?studentId=${ALUNO_ADULTO}$`));
  expect(listings.n, "fechar o painel não refaz a listagem").toBe(0);

  await page.goBack(); // reabre
  await expect(page).toHaveURL(new RegExp(`/cobrancas/${id}\\?studentId=${ALUNO_ADULTO}$`));
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`/cobrancas\\?studentId=${ALUNO_ADULTO}$`));

  await open(page, `/cobrancas?cobranca=${id}&status=OVERDUE`);
  await expect(page).toHaveURL(new RegExp(`/cobrancas/${id}\\?status=OVERDUE$`));
});

test("Abas: Minha conta e Academia guardam a aba no endereço, sem histórico e com F5", async ({ page }) => {
  await login(page);
  await open(page, "/conta");
  await page.getByRole("tab", { name: "Segurança" }).click();
  await expect(page).toHaveURL(/\/conta\?aba=seguranca$/);
  await page.reload(); // F5 mantém a aba
  await expect(page.getByRole("tab", { name: "Segurança" })).toHaveAttribute("aria-selected", "true");

  await open(page, UNIT);
  await page.getByRole("tab", { name: /^Recebimento/ }).click();
  await expect(page).toHaveURL(/\/configuracoes\/academia\?aba=recebimento$/);
  await page.reload();
  await expect(page.getByRole("tab", { name: /^Recebimento/ })).toHaveAttribute("aria-selected", "true");
  await page.goBack(); // a troca de aba usou replace: o voltar sai da tela
  await expect(page).toHaveURL(/\/conta\?aba=seguranca$/);
});
