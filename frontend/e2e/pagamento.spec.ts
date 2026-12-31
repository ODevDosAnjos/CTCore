import { readFileSync } from "node:fs";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { acaoDaGaveta } from "./support/gaveta";
import { confirmed } from "./support/concluding";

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

// Issue 652 (D4): o recibo baixa pelo fetch com a sessão como recibo-N.pdf; o conteúdo é o PDF da rota.
async function downloads(page: Page, target: Locator, name: string) {
  const [file] = await Promise.all([page.waitForEvent("download"), target.click()]);
  expect(file.suggestedFilename()).toBe(name);
  expect(readFileSync((await file.path())!, "latin1").startsWith("%PDF")).toBe(true);
}

// RF-COB-04, RN-COB-12, RN-COB-16 (#75): Administrador registra o pagamento pelo painel da cobrança; o recibo confere na página pública.
test("@critical Registrar pagamento no balcão", async ({ page }) => {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();

  await call(page, "PUT", `/modalities/${JIU_JITSU}/activation`, { active: true });
  await call(page, "PUT", `/units/${CENTRO}/modalities/${JIU_JITSU}`, { offered: true });
  const done = (await call(page, "POST", `/students/${ALUNO_ADULTO}/enrollment/conclude`, await confirmed(page, ALUNO_ADULTO, {
    modalities: [{ unitId: CENTRO, modalityId: JIU_JITSU, primaryClassId: TURMA_ADULTO, planId: PLANO_LIVRE, dueDay: 5 }],
    units: [{ unitId: CENTRO }],
  }))) as { charges: { id: string }[] };

  await page.setViewportSize({ width: 360, height: 740 });
  await open(page, `/cobrancas/${done.charges[0].id}`);
  const panel = page.getByRole("dialog").first();
  await panel.getByRole("button", { name: "Registrar Pagamento" }).click();
  const dialog = page.getByRole("dialog", { name: "Registrar Pagamento" });
  await expect(dialog.getByLabel("Valor")).toHaveValue("R$ 200,00");
  await dialog.getByRole("radio", { name: "Pix na Chave da Academia" }).check();
  await dialog.getByLabel("Observação (Opcional)").fill("Pago no balcão");
  await dialog.getByRole("button", { name: "Registrar Pagamento" }).click();
  await expect(dialog.getByText("Recibo Número 1")).toBeVisible();
  const code = (await dialog.getByText(/Código de conferência: [A-Z0-9]{16}/).innerText()).split(": ")[1];
  await downloads(page, dialog.getByRole("button", { name: "Baixar Recibo" }), "recibo-1.pdf");
  await dialog.getByRole("button", { name: "Fechar" }).first().click();

  await downloads(page, panel.getByRole("button", { name: "Nº 0001" }), "recibo-1.pdf");
  await expect(panel.getByRole("button", { name: "Registrar Pagamento" })).toHaveCount(0); // o servidor não libera mais: a ação some (RNF-57)
  await expect(panel.getByText("Pago no balcão")).toBeVisible();

  await open(page, `/recibo/${code}`);
  await expect(page.getByRole("heading", { name: "Recibo Número 1" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Baixar PDF" })).toBeVisible();
  await expect(await page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")).toBe(true);
  await open(page, "/recibo/INEXISTENTE000000");
  await expect(page.getByText("Recibo Não Encontrado")).toBeVisible();
});

// RF-PAG-08 (issue 104): estorno parcial (recibo 0001-A) e depois total (Estornada), pelo painel dentro da moldura; a janela a 360 px não rola de lado.
test("@critical Estornar parcial e depois o resto", async ({ page }) => {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  await call(page, "PUT", `/modalities/${JIU_JITSU}/activation`, { active: true });
  await call(page, "PUT", `/units/${CENTRO}/modalities/${JIU_JITSU}`, { offered: true });
  const done = (await call(page, "POST", `/students/${ALUNO_ADULTO}/enrollment/conclude`, await confirmed(page, ALUNO_ADULTO, {
    modalities: [{ unitId: CENTRO, modalityId: JIU_JITSU, primaryClassId: TURMA_ADULTO, planId: PLANO_LIVRE, dueDay: 5 }],
    units: [{ unitId: CENTRO }],
  }))) as { charges: { id: string }[] };
  const id = done.charges[0].id;
  await call(page, "POST", `/charges/${id}/payments`, { method: "CASH" });

  await page.setViewportSize({ width: 360, height: 740 });
  await open(page, `/cobrancas/${id}`);
  await expect(page.getByRole("navigation").first()).toBeAttached(); // dentro da moldura
  const panel = page.getByRole("dialog").first();
  await acaoDaGaveta(page, panel, "Estornar");
  let dialog = page.getByRole("dialog", { name: "Estornar" });
  await dialog.getByRole("radio", { name: /Parcial/ }).check({ force: true });
  await dialog.getByLabel(/Valor a Devolver/).fill("5000");
  await dialog.getByRole("combobox", { name: /Motivo/ }).selectOption("STUDENT_REQUEST");
  await expect(dialog.getByText("O recibo nº 0001 é cancelado e nasce o recibo nº 0001-A de R$ 150,00.")).toBeVisible();
  await expect(await page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")).toBe(true);
  await dialog.getByRole("button", { name: "Estornar R$ 50,00" }).click();
  await expect(panel.getByRole("button", { name: "Nº 0001-A" })).toBeVisible();
  await expect(panel.getByText(/Estorno parcial de R\$\s50,00/)).toBeVisible();

  await acaoDaGaveta(page, panel, "Estornar");
  dialog = page.getByRole("dialog", { name: "Estornar" });
  await dialog.getByRole("combobox", { name: /Motivo/ }).selectOption("AGREEMENT");
  await dialog.getByRole("button", { name: "Estornar R$ 150,00" }).click();
  await expect(panel.getByText("Estornada").first()).toBeVisible();
  await expect(panel.getByText("Cancelado")).toBeVisible();
  await expect(panel.getByRole("button", { name: "Estornar" })).toHaveCount(0);
});
