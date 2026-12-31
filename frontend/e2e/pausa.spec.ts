import { createRequire } from "node:module";
import { expect, test, type Page } from "@playwright/test";

const axePath = createRequire(import.meta.url).resolve("axe-core/axe.min.js");
const violations = async (page: Page) => {
  await page.addScriptTag({ path: axePath });
  return page.evaluate(async () => (await (globalThis as unknown as { axe: { run: () => Promise<{ violations: unknown[] }> } }).axe.run()).violations);
};
const noOverflow = (page: Page) => page.evaluate("document.documentElement.scrollWidth <= window.innerWidth");
// A sessão simulada vive na memória da página: a navegação é pelo roteador, sem recarregar.
const open = (page: Page, path: string) => page.evaluate(`history.pushState({}, "", ${JSON.stringify(path)}); dispatchEvent(new PopStateEvent("popstate"))`);

const ADULTO = "00000000-0000-0000-0000-000000000701";
const MENOR = "00000000-0000-0000-0000-000000000702";

async function login(page: Page, email: string) {
  await page.clock.install({ time: new Date("2026-12-16T12:00:00-03:00") });
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
}

// A matrícula é concluída pela API simulada, para os dois alunos terem uma modalidade ativa.
const enroll = (page: Page, ids: string[]) =>
  page.evaluate(async (students) => {
    for (const id of students) {
      const send = (step: string, body: unknown) =>
        fetch(`/api/v1/students/${id}/enrollment/${step}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const sent = {
        modalities: [{
          unitId: "00000000-0000-0000-0000-000000000021", modalityId: "00000000-0000-0000-0000-000000000103", primaryClassId: "00000000-0000-0000-0000-000000000601", planId: "00000000-0000-0000-0000-000000000602",
          // O menor está fora da faixa da turma adulta: a gestão confirma, como na tela.
          ageConfirmations: id.endsWith("702") ? [{ classId: "00000000-0000-0000-0000-000000000601", studentAge: 12, minAge: 18, maxAge: null }] : [],
        }],
        units: [],
      };
      // RN-MAT-26: a conclusão leva o total que a prévia mostrou
      const { forecast } = (await (await send("preview", sent)).json()) as { forecast: { count: number; totalCents: number } };
      const r = await send("conclude", { ...sent, confirmedCharges: { count: forecast.count, totalCents: forecast.totalCents } });
      if (!r.ok) throw new Error(`matrícula de ${id}: ${r.status} ${await r.text()}`);
    }
  }, ids);

// RN-INA-13 (#1277): pausar na ficha, mudar a data de volta e reativar antes.
test("@critical Coordenador pausa uma modalidade, muda a data de volta e reativa", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await login(page, "ana@exemplo.com");
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  await enroll(page, [ADULTO]);
  await open(page, `/alunos/${ADULTO}?aba=matricula`);
  await expect(page.getByRole("navigation", { name: "Menu Principal" })).toBeVisible(); // dentro da moldura

  await page.getByRole("button", { name: "Mais ações da situação" }).click();
  await page.getByRole("menuitem", { name: "Pausar" }).click();
  let dialog = page.getByRole("dialog", { name: /^Pausar / });
  await dialog.getByLabel(/^Data de Volta/).fill("2027-01-25");
  await dialog.getByLabel(/^Motivo/).first().selectOption("TRAVEL");
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    expect(await violations(page)).toEqual([]);
  }
  await dialog.getByRole("button", { name: "Pausar", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("cell", { name: /Pausada · Volta em 25\/01\/2027/ })).toBeVisible();

  await page.getByRole("button", { name: "Mais ações da situação" }).click();
  await page.getByRole("menuitem", { name: "Mudar Data de Volta" }).click();
  dialog = page.getByRole("dialog", { name: /^Mudar a Volta/ });
  await dialog.getByLabel(/^Nova Data de Volta/).fill("2027-02-10");
  await dialog.getByRole("button", { name: "Mudar Data" }).click(); // o primeiro clique vale, mesmo saindo do campo de data
  await expect(dialog).toBeHidden();
  await expect(page.getByText(/Volta em 10\/02\/2027/).first()).toBeVisible();

  await page.setViewportSize({ width: 360, height: 740 });
  await expect.poll(() => noOverflow(page)).toBe(true); // a tabela vira cartões um instante depois de encolher
  await page.getByRole("button", { name: "Reativar", exact: true }).click();
  dialog = page.getByRole("dialog", { name: /^Reativar / });
  await dialog.getByLabel(/^Motivo/).first().selectOption("AGREEMENT");
  await expect(dialog.getByText(/A volta (cria uma cobrança|não cria cobrança)/)).toBeVisible();
  expect(await noOverflow(page)).toBe(true);
  await dialog.getByRole("button", { name: "Reativar", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText(/Pausada · Volta em/)).toHaveCount(0);
});

// RNF-63, RN-INA-06: pausar e reativar vários marcados, pela barra de seleção.
test("@critical Coordenador pausa e reativa vários alunos pela lista", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await login(page, "ana@exemplo.com");
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  await enroll(page, [ADULTO, MENOR]);
  await open(page, "/alunos");
  const mark = async () => {
    // na tabela a caixa de cada linha é "Selecionar Linha": marca pela linha do aluno
    for (const name of ["Aluno Adulto Fictício", "Aluno Menor Fictício"]) await page.getByRole("row", { name: new RegExp(name) }).getByRole("checkbox").check();
  };
  await mark();
  await page.getByRole("button", { name: "Pausar", exact: true }).click();
  let dialog = page.getByRole("dialog", { name: "Pausar Alunos" });
  await dialog.getByLabel(/^Data de Volta/).fill("2027-01-25");
  await dialog.getByLabel(/^Motivo/).first().selectOption("TRAVEL");
  await dialog.getByRole("button", { name: "Pausar", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("2 alunos pausados.")).toBeVisible();

  await mark();
  await page.getByRole("button", { name: "Reativar", exact: true }).click();
  dialog = page.getByRole("dialog", { name: /^Reativar/ });
  await dialog.getByLabel(/^Motivo/).first().selectOption("AGREEMENT");
  await expect(dialog.getByRole("list", { name: "O que a volta cobra" })).toContainText("Aluno Menor Fictício");
  await dialog.getByRole("button", { name: "Reativar", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("2 alunos reativados.")).toBeVisible();
});

// RN-INA-08, RN-INA-13: quem está com tudo pausado vê o portal reduzido, com a data de volta e sem o motivo.
test("@critical Aluno pausado vê o portal reduzido com a data de volta", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await login(page, "pausado@exemplo.com");
  await expect(page.getByRole("heading", { name: /^Olá/ })).toBeVisible();
  await expect(page.getByText("Sua matrícula está pausada. Volta em 25/01/2027.")).toBeVisible();
  await open(page, "/portal/carteirinha");
  await expect(page.getByText("Matrícula Pausada")).toBeVisible();
  await open(page, "/portal/financeiro");
  await expect(page.getByRole("link", { name: "Pedir Encerramento" })).toBeVisible();
  await expect(page.getByText(/A carteirinha mostra o selo “Pausado”/)).toBeVisible(); // nota curta a 360 px
  expect(await noOverflow(page)).toBe(true);
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    expect(await violations(page)).toEqual([]);
  }
});
