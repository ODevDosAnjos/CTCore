import { expect, test, type Page } from "@playwright/test";
import { acaoDaGaveta } from "./support/gaveta";

async function open(page: Page, path: string) {
  await page.evaluate(`history.pushState({}, "", ${JSON.stringify(path)}); dispatchEvent(new PopStateEvent("popstate"))`);
}

// RF-AGE-01: o Coordenador abre Operação › Agenda, vê a grade da semana com aula e "Sem Aula", troca de semana e volta por "Hoje".
// #688: o mock lê o relógio do navegador; segunda, terça e quarta provam que a agenda não depende do dia da semana.
for (const dia of ["2026-11-23", "2026-11-24", "2026-11-25"]) test(`@critical Coordenador abre a Agenda (${dia})`, async ({ page }) => {
  await page.clock.install({ time: new Date(`${dia}T12:00:00`) });
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  const nav = page.getByRole("navigation", { name: "Menu Principal" });
  await nav.getByText("Operação", { exact: true }).click();
  await expect(nav.getByRole("link", { name: "Agenda" })).toBeVisible();
  await open(page, "/agenda"); // o link recarrega a página e a sessão simulada se perderia
  await expect(page.getByRole("heading", { name: "Agenda", level: 1 })).toBeVisible();
  await expect(page.getByText("Sem Aula", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("Jiu-Jitsu Adulto").first()).toBeVisible();

  await page.getByRole("button", { name: "Próxima Semana" }).click();
  await expect(page.getByText("Sem Aula", { exact: true })).toHaveCount(0); // exato: o menu tem outros textos com "sem aula"
  await expect(page.getByText("Jiu-Jitsu Adulto").first()).toBeVisible();
  await page.getByRole("button", { name: "Hoje" }).click();
  await expect(page.getByText("Sem Aula", { exact: true }).first()).toBeVisible();

  // RF-AGE-02: clicar numa aula abre o painel dela em gaveta sobre a agenda.
  await page.getByRole("button", { name: "Próxima Semana" }).click();
  await expect(page).toHaveURL(/semana=/); // a semana nova na tela antes de clicar
  await expect(page.getByText("Sem Aula", { exact: true })).toHaveCount(0);
  await page.getByRole("link", { name: /Jiu-Jitsu Adulto/ }).first().click();
  await expect(page.getByRole("dialog").getByRole("heading", { name: "Jiu-Jitsu Adulto" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Avisar Turma" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Ações de / })).toBeVisible(); // as outras ações ficam no ⋯ (issue 895)

  // RF-AGE-03: edita o horário desta aula e, em seguida, cancela outra.
  await acaoDaGaveta(page, page.getByRole("dialog"), "Editar aula");
  const edit = page.getByRole("dialog", { name: "Editar Aula" });
  await expect(edit.getByRole("option", { name: "João Pereira" })).toBeAttached();
  // RNF-59 (issue 801): a janela abre sozinha; a gaveta da aula sai de cena (nem na árvore oculta).
  await expect(page.getByRole("button", { name: "Avisar Turma", includeHidden: true })).toHaveCount(0);
  await edit.getByLabel("Início").fill("06:15");
  await edit.getByLabel("Término").fill("07:15");
  await edit.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByText(/· 6h15–7h15 ·/)).toBeVisible(); // o painel; a agenda atrás também já mostra o horário novo (cache refeito pela escrita)
  await expect(page.getByTestId("toast-live")).toContainText("Aula salva."); // aviso no canto, fora do main
  await page.getByRole("button", { name: "Fechar", exact: true }).click(); // volta à agenda, na mesma semana
  await expect(page.getByRole("heading", { name: "Agenda", level: 1 })).toBeVisible();
  await page.getByRole("link", { name: /Jiu-Jitsu Adulto/ }).last().click();
  await acaoDaGaveta(page, page.getByRole("dialog"), "Cancelar aula");
  const cancel = page.getByRole("dialog", { name: "Cancelar Aula" });
  await cancel.getByLabel("Motivo *", { exact: true }).selectOption("HOLIDAY");
  await cancel.getByRole("button", { name: "Cancelar aula" }).click();
  await expect(page.getByText("Aviso Pronto")).toBeVisible();
  await expect(page.getByText("Cancelada").first()).toBeVisible();

  // RF-AGE-04: o Coordenador cria uma aula avulsa (tipo Aula de Novo evento) e a vê na agenda.
  await page.getByRole("button", { name: "Fechar", exact: true }).click();
  await page.getByRole("button", { name: "Novo evento" }).click();
  const adhoc = page.getByRole("dialog", { name: "Novo Evento" });
  await adhoc.getByLabel("Modalidade").selectOption({ label: "Jiu-Jitsu" });
  await adhoc.getByLabel("Início").fill("06:30");
  await adhoc.getByLabel("Término").fill("07:30");
  await adhoc.getByLabel("Professor").selectOption({ label: "Ana Souza" });
  await adhoc.getByRole("button", { name: "Criar aula" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("button", { name: "Hoje" }).click(); // a aula avulsa nasce com a data de hoje
  const card = page.getByRole("link", { name: /Jiu-Jitsu · \d\d\/\d\d/ }); // issue 655: título gerado, modalidade e data
  await expect(card).toBeVisible();
  await expect(card).toContainText("Avulsa");
});

// #460 CA3/CA7: a 360 px as janelas de aula avulsa e de cobrança avulsa cabem na tela, sem rolagem lateral.
test("Janelas avulsas a 360 px sem rolagem lateral", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  await open(page, "/agenda");
  await page.getByRole("button", { name: "Novo evento" }).click();
  const dlg = page.getByRole("dialog", { name: "Novo Evento" });
  await expect(dlg.getByRole("button", { name: "Criar aula" })).toBeVisible();
  expect((await dlg.boundingBox())!.width).toBeLessThanOrEqual(360);
  expect(await page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")).toBe(true);
  await dlg.getByRole("button", { name: "Cancelar" }).click();
  await open(page, "/cobrancas");
  await page.getByRole("button", { name: "Nova cobrança", exact: true }).click();
  const c = page.getByRole("dialog", { name: "Nova Cobrança Avulsa" });
  await expect(c.getByRole("button", { name: "Criar cobrança" })).toBeVisible();
  expect((await c.boundingBox())!.width).toBeLessThanOrEqual(360);
  expect(await page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")).toBe(true);
});

// Issue 908: a semana sem aula mostra o quadro com "Sem aulas" nas sete colunas, dentro da moldura.
test("@critical Agenda numa semana sem aula mostra o quadro com Sem aulas", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-11-24T12:00:00") });
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  await page.waitForFunction("window.__mswOverride");
  const vazia = { units: [], unit: null, teachers: [], modalities: [], lessons: [], noClassDays: [], events: [] };
  await page.evaluate(`window.__mswOverride({ method: "get", path: "/agenda", status: 200, body: ${JSON.stringify(vazia)} })`);
  await open(page, "/agenda");
  await expect(page.getByRole("navigation", { name: "Menu Principal" })).toBeVisible();
  await expect(page.getByRole("region", { name: /\d\d\/\d\d$/ })).toHaveCount(7);
  await expect(page.getByText("Sem aulas", { exact: true })).toHaveCount(7);
});
