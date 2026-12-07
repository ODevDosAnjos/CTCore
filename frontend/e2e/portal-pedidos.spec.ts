import { createRequire } from "node:module";
import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

const axePath = createRequire(import.meta.url).resolve("axe-core/axe.min.js");
const CENTRO = "00000000-0000-0000-0000-000000000021";
const JIU_JITSU = "00000000-0000-0000-0000-000000000103";
const ANA = "00000000-0000-0000-0000-000000000501";
const ALUNO_ADULTO = "00000000-0000-0000-0000-000000000701";
const TURMA_ADULTO = "00000000-0000-0000-0000-000000000601";
const PLANO_LIVRE = "00000000-0000-0000-0000-000000000602";

const violations = async (page: Page) => {
  await page.addScriptTag({ path: axePath });
  return page.evaluate(async () => (await (globalThis as unknown as { axe: { run: () => Promise<{ violations: unknown[] }> } }).axe.run()).violations);
};
const noOverflow = (page: Page) => page.evaluate("document.documentElement.scrollWidth <= window.innerWidth");

// Select nativo não aceita trecho: escolhe a opção cujo texto contém o trecho.
async function pick(select: Locator, text: string) {
  await select.selectOption({ label: (await select.locator("option").filter({ hasText: text }).first().textContent())! });
}

async function open(page: Page, path: string) {
  await page.evaluate(`history.pushState({}, "", ${JSON.stringify(path)}); dispatchEvent(new PopStateEvent("popstate"))`);
}

// API de teste: as mesmas rotas do contrato, no navegador (o simulado responde), para montar o cenário.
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

// O simulado guarda o estado na página: a mesma conta tem vínculo de gestão e de portal e troca de um para o outro sem recarregar.
async function chooseLink(page: Page, name: RegExp) {
  const modal = page.getByRole("heading", { name: "Onde você quer entrar?" });
  const avatar = page.getByRole("button", { name: /Menu da conta/ });
  const menu = page.getByRole("button", { name: "Menu", exact: true });
  await modal.or(avatar).or(menu).first().waitFor(); // o estado que vier primeiro, sem esperar 3 s pelo diálogo que não vem
  if (!(await modal.isVisible())) {
    // "Trocar academia ou área" só existe no menu do avatar; a gestão a 360 px não tem avatar na barra e usa o menu em tela cheia.
    if (await avatar.isVisible()) {
      await avatar.click();
      await page.getByRole("menuitem", { name: "Trocar academia ou área" }).click();
    } else {
      await menu.click();
      await page.getByRole("dialog").getByRole("button", { name: "Trocar academia ou área" }).click();
    }
  }
  await page.getByRole("button", { name }).click();
  await expect(modal).toBeHidden();
}

// RN-MAT-16a (issue 639): com a troca de turma desligada na unidade, a janela mostra "Fale com a academia" com o contato e não envia; o encerramento continua.
test.describe("pedido desligado na unidade a 360 px", () => {
  test.use({ viewport: { width: 360, height: 740 } });

  test("@critical troca de turma desligada mostra o contato e o encerramento ainda envia", async ({ page }) => {
    await page.goto("/entrar");
    await page.getByLabel("E-mail").fill("varios@exemplo.com");
    await page.getByLabel("Senha").fill("segredo123");
    await page.getByRole("button", { name: "Entrar" }).click();
    await chooseLink(page, /Academia Alfa Gestão · Administrador/);
    await expect(page.getByRole("heading", { name: /Bem-vindo ao ctcore|^Olá/ })).toBeVisible();
    await call(page, "POST", "/classes", { unitId: CENTRO, modalityId: JIU_JITSU, ageRangeId: null, schedule: [{ weekday: 2, startsAt: "19:00", endsAt: "20:00" }], capacity: 10, headTeacherId: ANA, assistantIds: [], groupLink: null });
    await call(page, "POST", `/students/${ALUNO_ADULTO}/modalities`, { modalities: [{ unitId: CENTRO, modalityId: JIU_JITSU, primaryClassId: TURMA_ADULTO, otherClassIds: [], planId: PLANO_LIVRE, dueDay: 5 }] });
    // API de teste: a gestão desliga a troca de turma na unidade (PUT completo, com a versão lida).
    const saved = await page.evaluate(async (unitId) => {
      const unit = (await (await fetch(`/api/v1/units/${unitId}`)).json()) as { version: number; settings: { portalRequests: object } };
      const body = { ...unit, settings: { ...unit.settings, portalRequests: { ...unit.settings.portalRequests, classChange: false } } };
      return (await fetch(`/api/v1/units/${unitId}`, { method: "PUT", headers: { "Content-Type": "application/json", "If-Match": String(unit.version) }, body: JSON.stringify(body) })).status;
    }, CENTRO);
    expect(saved).toBe(200);

    await chooseLink(page, /Academia Alfa Portal · Aluno/);
    await expect(page).toHaveURL(/\/portal\/termo$/);
    await page.getByLabel("Li e aceito o termo de matrícula").check();
    await page.getByRole("button", { name: "Aceitar e continuar" }).click();
    await page.getByRole("dialog", { name: "Nova modalidade" }).getByRole("button", { name: "Depois" }).click({ timeout: 3000 }).catch(() => {});
    await open(page, "/portal/pedidos");
    await expect(page.getByRole("heading", { name: "Pedidos", level: 1 })).toBeVisible();

    await page.getByRole("button", { name: "Pedir: Trocar de turma" }).click();
    const dialog = page.getByRole("dialog", { name: "Pedir troca de turma" });
    await expect(dialog.getByText("Fale com a academia", { exact: true })).toBeVisible();
    await expect(dialog.getByRole("link", { name: "WhatsApp da unidade" })).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Enviar pedido" })).toHaveCount(0);
    await expect(dialog.getByLabel("Nova turma principal *", { exact: true })).toHaveCount(0);
    expect(await noOverflow(page)).toBe(true);
    expect(await violations(page)).toEqual([]);
    await dialog.getByRole("button", { name: "Entendi" }).click();
    await expect(dialog).toHaveCount(0);

    await page.getByRole("button", { name: "Pedir: Solicitar encerramento" }).click();
    const closure = page.getByRole("dialog", { name: "Solicitar encerramento" });
    await closure.getByLabel("Motivo *", { exact: true }).selectOption("FINANCIAL");
    await closure.getByRole("button", { name: "Enviar pedido" }).click();
    await expect(page.getByText("Encerramento", { exact: true })).toBeVisible();
  });
});

// RF-MAT-04 (#86): o aluno pede pelo portal; a gestão recusa um pedido e aprova outro, que abre a troca já preenchida.
test.describe("pedidos do portal a 360 px", () => {
  test.use({ viewport: { width: 360, height: 740 } });

  for (const scheme of ["light", "dark"] as const) {
    test(`@critical aluno pede, gestão recusa e aprova (${scheme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto("/entrar");
      await page.getByLabel("E-mail").fill("varios@exemplo.com");
      await page.getByLabel("Senha").fill("segredo123");
      await page.getByRole("button", { name: "Entrar" }).click();
      await chooseLink(page, /Academia Alfa Gestão · Administrador/);
      await expect(page.getByRole("heading", { name: /Bem-vindo ao ctcore|^Olá/ })).toBeVisible();
      await call(page, "POST", "/classes", { unitId: CENTRO, modalityId: JIU_JITSU, ageRangeId: null, schedule: [{ weekday: 2, startsAt: "19:00", endsAt: "20:00" }], capacity: 10, headTeacherId: ANA, assistantIds: [], groupLink: null });
      await call(page, "POST", `/students/${ALUNO_ADULTO}/modalities`, { modalities: [{ unitId: CENTRO, modalityId: JIU_JITSU, primaryClassId: TURMA_ADULTO, otherClassIds: [], planId: PLANO_LIVRE, dueDay: 5 }] });

      // Aluno: aceita o termo, abre os pedidos e faz dois.
      await chooseLink(page, /Academia Alfa Portal · Aluno/);
      await expect(page).toHaveURL(/\/portal\/termo$/);
      await page.getByLabel("Li e aceito o termo de matrícula").check();
      await page.getByRole("button", { name: "Aceitar e continuar" }).click();
      await page.getByRole("dialog", { name: "Nova modalidade" }).getByRole("button", { name: "Depois" }).click({ timeout: 3000 }).catch(() => {}); // janela da modalidade nova (#493) cobre a página
      await open(page, "/portal/pedidos"); // sem link no Início (canvas, #493); a entrada na aba Pedidos é de outra issue
      await expect(page.getByRole("heading", { name: "Pedidos", level: 1 })).toBeVisible();
      await expect(page.getByText("Nenhum pedido ainda")).toBeVisible();
      expect(await noOverflow(page)).toBe(true);
      expect(await violations(page)).toEqual([]);

      await page.getByRole("button", { name: "Pedir: Trocar de turma" }).click();
      const dialog = page.getByRole("dialog", { name: "Pedir troca de turma" });
      await pick(dialog.getByLabel("Nova turma principal *", { exact: true }), "Jiu-Jitsu · Ter 19h");
      await dialog.getByLabel("Mensagem para a academia (opcional)").fill("Troco por causa do trabalho");
      expect(await noOverflow(page)).toBe(true);
      expect(await violations(page)).toEqual([]);
      await dialog.getByRole("button", { name: "Enviar pedido" }).click();
      await expect(dialog).toHaveCount(0);

      await page.getByRole("button", { name: "Pedir: Solicitar encerramento" }).click();
      const closure = page.getByRole("dialog", { name: "Solicitar encerramento" });
      await closure.getByLabel("Motivo *", { exact: true }).selectOption("FINANCIAL");
      await closure.getByRole("button", { name: "Enviar pedido" }).click();
      await expect(page.getByText("Encerramento", { exact: true })).toBeVisible();
      await expect(page.getByText(/→ Jiu-Jitsu · Ter 19h/)).toBeVisible();

      // Gestão: recusa o encerramento com mensagem e aprova a troca de turma.
      await chooseLink(page, /Academia Alfa Gestão · Administrador/);
      await open(page, "/pedidos");
      await expect(page.getByRole("heading", { name: "Pedidos", level: 1 })).toBeVisible();
      await expect(page.getByText("Troca de turma").first()).toBeVisible();
      expect(await noOverflow(page)).toBe(true);
      expect(await violations(page)).toEqual([]);

      await page.getByRole("button", { name: /^Ações do pedido de/ }).last().click();
      await page.getByRole("menuitem", { name: "Recusar" }).click();
      const refuse = page.getByRole("dialog", { name: "Recusar encerramento" });
      await refuse.getByLabel("Motivo da recusa *", { exact: true }).selectOption("NO_VACANCY");
      expect(await violations(page)).toEqual([]);
      await refuse.getByRole("button", { name: "Recusar e enviar mensagem" }).click();
      await expect(refuse).toHaveCount(0);

      // Só pedido aberto tem menu: espera a lista reler sem o encerramento recusado antes de aprovar a troca.
      const actions = page.getByRole("button", { name: /^Ações do pedido de/ });
      await expect(actions).toHaveCount(1);
      await actions.click();
      await page.getByRole("menuitem", { name: "Aprovar" }).click();
      await page.getByRole("dialog", { name: "Pedido aprovado" }).getByRole("button", { name: "Abrir o fluxo" }).click();
      await expect(page).toHaveURL(new RegExp(`/alunos/${ALUNO_ADULTO}\\?pedido=`));
      const change = page.getByRole("dialog", { name: /Trocar turma/ });
      await expect(change.getByLabel("Nova turma principal")).toHaveValue(/.+/);
      await expect(change.getByLabel("Nova turma principal").locator("option:checked")).toHaveText(/^Jiu-Jitsu · Ter 19h/);
    });
  }
});
