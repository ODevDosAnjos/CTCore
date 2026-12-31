import { expect, test, type Page } from "@playwright/test";

const UNIT = "/configuracoes/academia";

async function loginAs(page: Page, email: string) {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
}

// A sessão simulada vive na memória da página: a navegação é feita pelo roteador, sem recarregar de verdade.
async function open(page: Page, path: string) {
  await page.evaluate(`history.pushState({}, "", ${JSON.stringify(path)}); dispatchEvent(new PopStateEvent("popstate"))`);
}

// RF-ORG-04: o Coordenador altera telefone e taxa de matrícula e vê os valores ao voltar à tela; o Professor não acessa.
test("@critical configurações da unidade: Coordenador edita e Professor vê a área indisponível", async ({ page }) => {
  await loginAs(page, "ana@exemplo.com");
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  await open(page, UNIT);
  await expect(page.getByRole("heading", { name: "Academia", level: 1 })).toBeVisible();

  await page.getByLabel("Telefone").fill("21999998888");
  await page.getByLabel("Razão Social (Opcional)").fill("Dojo Centro Ltda.");
  // RNF-56: a tela abre dentro da moldura.
  await expect(page.getByRole("navigation").first()).toBeVisible();
  await page.getByRole("tab", { name: "Recebimento" }).click();
  await page.getByRole("switch", { name: "Cobrar Taxa de Matrícula" }).click();
  await page.getByLabel("Valor da Taxa").fill("");
  await page.getByLabel("Valor da Taxa").pressSequentially("15000");
  await page.getByRole("button", { name: "Salvar Recebimento" }).click();
  await expect(page.getByText("Salvo", { exact: true })).toBeVisible();

  await open(page, "/");
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  await open(page, UNIT);
  await expect(page.getByLabel("Telefone")).toHaveValue("(21) 99999-8888");
  await expect(page.getByLabel("Razão Social (Opcional)")).toHaveValue("Dojo Centro Ltda.");
  await page.getByRole("tab", { name: "Recebimento" }).click();
  await expect(page.getByLabel("Valor da Taxa")).toHaveValue("R$ 150,00");

  // A 360 px nenhuma aba faz a página rolar na horizontal.
  await page.setViewportSize({ width: 360, height: 740 });
  for (const name of ["Dados", "Modalidades", "Faixas Etárias", "Recebimento", "Regras", "Termos", "Funções"]) {
    await page.getByRole("tab", { name }).click();
    await expect(page.getByRole("tab", { name })).toHaveAttribute("aria-selected", "true");
    expect(await page.evaluate("document.documentElement.scrollWidth"), name).toBeLessThanOrEqual(360);
  }
  await page.setViewportSize({ width: 1280, height: 720 });

  await page.evaluate('fetch("/api/v1/auth/logout", { method: "POST" })');
  await page.goto("/entrar");
  await loginAs(page, "varios@exemplo.com");
  await page.getByRole("button", { name: /Academia Beta Gestão · Professor/ }).click();
  await expect(page.getByRole("heading", { name: /Bem-vindo ao ctcore|^Olá/ })).toBeVisible();
  await open(page, UNIT);
  // Professor (issue 789): endereço de gestão leva ao Início dele, na moldura do portal.
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("navigation", { name: "Portal" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Esta área não está disponível para o seu perfil" })).toHaveCount(0);
});

// RN-COB-17 (issue 638): desligar mantém o dia, que volta como salvo; a 390 px o texto de cada linha tem largura e não se sobrepõe.
test("@critical lembretes da unidade: desligar, ajustar o dia, religar, salvar e reabrir; texto legível a 390 px", async ({ page }) => {
  await loginAs(page, "ana@exemplo.com");
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  await open(page, `${UNIT}?aba=regras`);
  await expect(page.getByRole("navigation").first()).toBeVisible();

  await page.getByRole("switch", { name: "3 dias depois" }).click();
  await expect(page.getByRole("switch", { name: "3 dias depois" })).not.toBeChecked();
  await page.getByLabel("Dias Depois no 1º Lembrete").fill("5");
  await page.getByRole("switch", { name: "5 dias depois" }).click();
  await page.getByRole("switch", { name: "No Dia do Vencimento" }).click();
  await page.getByRole("button", { name: "Salvar Regras", exact: true }).click();
  await expect(page.getByText("Salvo", { exact: true })).toBeVisible();

  await open(page, "/");
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  await open(page, `${UNIT}?aba=regras`);
  await expect(page.getByRole("switch", { name: "5 dias depois" })).toBeChecked();
  await expect(page.getByLabel("Dias Depois no 1º Lembrete")).toHaveValue("5");
  await expect(page.getByRole("switch", { name: "No Dia do Vencimento" })).not.toBeChecked();

  await page.setViewportSize({ width: 390, height: 844 });
  const rows = page.getByRole("listitem").filter({ has: page.getByRole("switch") });
  // Antes, no dia, depois e o aviso de bloqueio: com o bloqueio ligado não há segundo lembrete depois (RN-COB-17, issue 1289).
  await expect(rows).toHaveCount(4);
  for (const row of await rows.all()) {
    const text = row.locator(":scope > div").first();
    const box = (await text.boundingBox())!;
    const title = await text.locator("p").first().innerText();
    expect(box.width, title).toBeGreaterThanOrEqual(150);
    // A chave, o "E-mail" e o "Sempre Ligado": tudo o que não é o bloco de texto.
    for (const other of await row.locator(":scope > :not(:nth-child(2))").all()) {
      const o = (await other.boundingBox())!;
      const overlaps = o.x < box.x + box.width && box.x < o.x + o.width && o.y < box.y + box.height && box.y < o.y + o.height;
      expect(overlaps, title).toBe(false);
    }
  }
  expect(await page.evaluate("document.documentElement.scrollWidth")).toBeLessThanOrEqual(390);
});

// RN-MAT-16a (issue 639): na aba Regras, desligar a troca de turma, salvar e reabrir mostra o que foi salvo; dentro da moldura e sem rolar a 360 px.
test("@critical pedidos pelo portal da unidade: desligar a troca de turma, salvar e reabrir", async ({ page }) => {
  await loginAs(page, "ana@exemplo.com");
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  await open(page, `${UNIT}?aba=regras`);
  await expect(page.getByRole("navigation").first()).toBeVisible();
  await expect(page.getByRole("heading", { name: "Pedidos pelo Portal" })).toBeVisible();
  await page.getByRole("switch", { name: "Troca de Turma" }).click();
  await page.getByRole("button", { name: "Salvar Regras", exact: true }).click();
  await expect(page.getByText("Salvo", { exact: true })).toBeVisible();

  await open(page, "/");
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  await open(page, `${UNIT}?aba=regras`);
  await expect(page.getByRole("switch", { name: "Troca de Turma" })).not.toBeChecked();
  await expect(page.getByRole("switch", { name: "Nova Modalidade" })).toBeChecked();
  await expect(page.getByRole("switch", { name: "Troca de Plano" })).toBeChecked();
  await page.setViewportSize({ width: 360, height: 740 });
  expect(await page.evaluate("document.documentElement.scrollWidth")).toBeLessThanOrEqual(360);
});

// Issue 627 (RF-ORG-04): na aba Dados, horário com dois períodos, apresentação e envio da capa com o corte 4:3; tudo dentro da moldura e a 360 px.
test("@critical configurações da unidade: horário, apresentação e foto de capa na aba Dados", async ({ page }) => {
  await loginAs(page, "ana@exemplo.com");
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  await open(page, UNIT);
  await expect(page.getByRole("navigation").first()).toBeVisible();
  await expect(page.getByRole("heading", { name: "Horário de Funcionamento", level: 2 })).toBeVisible();

  await page.getByRole("button", { name: "Adicionar período em Segunda" }).click();
  await page.getByRole("button", { name: "Adicionar período em Segunda" }).click();
  await page.getByLabel("Início do período 2 de Segunda").fill("11:00");
  await expect(page.getByText("Este período se sobrepõe a outro do mesmo dia.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Salvar Dados" })).toBeDisabled();
  await page.getByLabel("Início do período 2 de Segunda").fill("16:00");
  await page.getByLabel("Fim do período 2 de Segunda").fill("22:00");
  await page.getByRole("textbox", { name: "Apresentação", exact: true }).fill("Dojo com tatame de 200 m².");
  await page.getByRole("button", { name: "Salvar Dados" }).click();
  await expect(page.getByText("Salvo", { exact: true })).toBeVisible();

  // PNG de 1 pixel: o navegador abre, o corte gera 1200 x 900 e o mock devolve a miniatura.
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAHnOcQAAAAABJRU5ErkJggg==", "base64");
  await page.getByLabel("Arquivo da Foto").first().setInputFiles({ name: "capa.png", mimeType: "image/png", buffer: png });
  const dialog = page.getByRole("dialog", { name: "Cortar a Foto" });
  await dialog.getByRole("button", { name: "Usar Este Corte" }).click();
  await expect(page.getByRole("img", { name: "Foto de capa da academia" })).toBeVisible();

  await open(page, "/");
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  await open(page, UNIT);
  await expect(page.getByLabel("Fim do período 2 de Segunda")).toHaveValue("22:00");
  await expect(page.getByRole("textbox", { name: "Apresentação", exact: true })).toHaveValue("Dojo com tatame de 200 m².");
  await expect(page.getByRole("img", { name: "Foto de capa da academia" })).toBeVisible();
  await expect(page.getByText("Fechado", { exact: true })).toHaveCount(6);

  await page.setViewportSize({ width: 360, height: 740 });
  expect(await page.evaluate("document.documentElement.scrollWidth")).toBeLessThanOrEqual(360);
});

// RF-ACE-09 (issue 634): a tabela abre pela seção Permissões do Professor da aba Regras, dentro da moldura, com selos e o estado das chaves da unidade.
test("@critical tabela de permissões: selos, estado das chaves e volta à aba Regras", async ({ page }) => {
  await loginAs(page, "ana@exemplo.com");
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  await open(page, `${UNIT}?aba=regras`);
  await page.getByRole("link", { name: "Ver Tabela de Permissões" }).click();
  await expect(page.getByRole("heading", { name: "Tabela de Permissões", level: 1 })).toBeVisible();
  await expect(page.getByRole("navigation").first()).toBeVisible();

  const ficha = page.getByRole("row", { name: /^Alunos: abrir a ficha/i });
  await expect(ficha.getByText("Tudo", { exact: true })).toBeVisible();
  await expect(ficha.getByRole("link", { name: "Desligada na Academia" })).toBeVisible();
  // issue 904: comunicados deixou de ser chave da unidade, então a linha não tem selo nem link de estado
  const comunicados = page.getByRole("row", { name: /^Comunicados/ });
  await expect(comunicados).toBeVisible();
  await expect(comunicados.getByRole("link")).toHaveCount(0);

  await page.setViewportSize({ width: 360, height: 740 });
  await expect(page.getByRole("heading", { name: "Alunos", level: 2 })).toBeVisible();
  expect(await page.evaluate("document.documentElement.scrollWidth")).toBeLessThanOrEqual(360);
  await page.setViewportSize({ width: 1280, height: 720 });

  await page.getByRole("link", { name: "Voltar à Academia" }).click();
  await expect(page.getByRole("tab", { name: "Regras" })).toHaveAttribute("aria-selected", "true");
});

// issues 921 e 1268: as seis abas dentro da moldura e a 360 px; sem fuso, sem "Vale para todas as unidades" e sem Divulgação.
test("@critical configurações da academia: seis abas, modalidades sem rodapé e endereço antigo em Dados", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await loginAs(page, "ana@exemplo.com");
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  await open(page, `${UNIT}?aba=links`);
  await expect(page.getByRole("tab")).toHaveText(["Dados", "Modalidades", "Faixas Etárias", "Recebimento", "Regras", "Termos", "Funções"]);
  await expect(page.getByRole("tab", { name: "Dados" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByLabel("Fuso Horário")).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Vale para todas as unidades" })).toHaveCount(0);

  await page.getByRole("tab", { name: "Modalidades" }).click();
  await expect(page.getByRole("heading", { name: "Suas Modalidades" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Salvar/ })).toHaveCount(0);

  await page.getByRole("tab", { name: "Recebimento" }).click();
  await expect(page.getByRole("switch", { name: /Débito Automático/ })).toHaveCount(0);

  await page.getByRole("tab", { name: "Regras" }).click();
  await expect(page.getByRole("heading", { level: 2 })).toHaveText(["Alunos", "Aulas Experimentais", "Lembretes", "Pedidos pelo Portal", "Permissões do Professor"]);
  expect(await page.evaluate("document.documentElement.scrollWidth")).toBeLessThanOrEqual(360);
});

// RNF-56 e issue 1268: o item "Academia" do menu leva direto às configurações, dentro da moldura e sem rolar a 360 px.
test("@critical o item Academia do menu abre as configurações dentro da moldura", async ({ page }) => {
  await loginAs(page, "ana@exemplo.com");
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  const nav = page.getByRole("navigation", { name: "Menu Principal" });
  await nav.getByText("Configurações", { exact: true }).click();
  await nav.getByRole("link", { name: "Academia", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`${UNIT}$`));
  await expect(page.getByRole("heading", { name: "Academia", level: 1 })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Academia", exact: true })).toHaveAttribute("aria-current", "page");
  await page.setViewportSize({ width: 360, height: 800 });
  expect(await page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")).toBe(true);
});
