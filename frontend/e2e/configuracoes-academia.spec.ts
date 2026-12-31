import { expect, test, type Page } from "@playwright/test";

async function loginAs(page: Page, email: string) {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
}

// A sessão simulada vive na memória da página: recarregar de verdade a perderia. A navegação é feita pelo roteador
// (history + popstate), como um clique em link interno, e voltar à tela refaz a consulta ao "servidor".
async function open(page: Page, path: string) {
  await page.evaluate(`history.pushState({}, "", ${JSON.stringify(path)}); dispatchEvent(new PopStateEvent("popstate"))`);
}

// RF-ORG-01 (issue 1268): o Coordenador altera o nome e vê o valor novo ao voltar à tela; o Administrador só vê o que era da organização.
test("@critical configurações da academia: Coordenador edita e Administrador só lê", async ({ page }) => {
  await loginAs(page, "ana@exemplo.com");
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  await open(page, "/configuracoes/academia");
  await expect(page.getByRole("heading", { name: "Academia", level: 1 })).toBeVisible();

  await page.getByLabel(/^Nome da academia/i).fill("Dojo Novo");
  await expect(page.getByLabel("Cor principal")).toHaveCount(0); // #754: a marca é só nome e logo
  // RNF-56: a tela abre dentro da moldura. O titular não é mais daqui (issue 128): fica em Assinatura › Pagamento.
  await expect(page.getByRole("navigation", { name: "Menu Principal" })).toBeVisible();
  await expect(page.getByLabel("Titular (Razão Social ou Nome)")).toHaveCount(0);
  // Issue 627: site e redes no mesmo formulário; URL sem https mostra o erro e recusa o Salvar.
  await page.getByLabel("Instagram", { exact: true }).fill("instagram.com/dojo");
  await expect(page.getByText("Use um endereço completo, começando com https://")).toBeVisible();
  await expect(page.getByRole("button", { name: "Salvar Marca e Redes" })).toBeDisabled();
  await page.getByLabel("Instagram", { exact: true }).fill("https://instagram.com/dojo");
  await page.getByLabel("Site", { exact: true }).fill("https://dojo.example");
  await page.getByRole("button", { name: "Salvar Marca e Redes" }).click();
  await expect(page.getByText("Dados salvos.")).toBeVisible();

  await open(page, "/");
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  await open(page, "/configuracoes/academia");
  await expect(page.getByLabel(/^Nome da academia/i)).toHaveValue("Dojo Novo");
  await expect(page.getByLabel("Instagram", { exact: true })).toHaveValue("https://instagram.com/dojo");
  await expect(page.getByLabel("Site", { exact: true })).toHaveValue("https://dojo.example");
  await page.setViewportSize({ width: 360, height: 740 });
  expect(await page.evaluate("document.documentElement.scrollWidth")).toBeLessThanOrEqual(360);
  await page.setViewportSize({ width: 1280, height: 720 });

  await page.evaluate('fetch("/api/v1/auth/logout", { method: "POST" })');
  await page.goto("/entrar");
  await loginAs(page, "varios@exemplo.com");
  await page.getByRole("button", { name: /Academia Alfa Gestão · Auxiliar/ }).click();
  await expect(page.getByRole("heading", { name: /Bem-vindo ao ctcore|^Olá/ })).toBeVisible();
  await open(page, "/configuracoes/academia");
  await expect(page.getByRole("heading", { name: "Academia", level: 1 })).toBeVisible();
  await expect(page.getByLabel(/^Nome da academia/i)).toBeDisabled();
  await expect(page.getByLabel("Site", { exact: true })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Salvar Marca e Redes" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Enviar Logo" })).toHaveCount(0);
  // #747: o Administrador percorre as outras abas só em leitura.
  await page.getByRole("tab", { name: "Modalidades" }).click();
  await expect(page.getByRole("table", { name: "Modalidades da Academia" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Ativar|Desativar|Não achei/ })).toHaveCount(0);
  await page.getByRole("tab", { name: "Faixas Etárias" }).click();
  await expect(page.getByRole("cell", { name: "Adulto", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: /Nova faixa|Editar/ })).toHaveCount(0);
  await page.getByRole("tab", { name: "Termos" }).click();
  await expect(page.getByRole("tab", { name: "Termo de Matrícula", selected: true })).toBeVisible();
  await expect(page.getByTestId("terms-header")).toBeVisible();
  await expect(page.getByRole("button", { name: /Publicar/ })).toHaveCount(0);
});

// #747 e issue 1268: Academia reúne as configurações em abas, dentro da moldura, com a aba e o tipo de termo no endereço.
test("@critical academia em abas: moldura, troca de aba, tipo de termo após recarregar e endereço antigo", async ({ page }) => {
  await loginAs(page, "ana@exemplo.com");
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  await open(page, "/configuracoes/academia");
  const nav = page.getByRole("navigation", { name: "Menu Principal" });
  await expect(page.getByRole("heading", { name: "Academia", level: 1 })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Academia", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("tablist", { name: "Seções da Academia" }).getByRole("tab")).toHaveText(["Dados", "Modalidades", "Faixas Etárias", "Recebimento", "Regras", "Termos", "Funções"]);

  await page.getByRole("tab", { name: "Termos" }).click();
  await expect(page).toHaveURL(/\/configuracoes\/academia\?aba=termos$/);
  await page.getByRole("tab", { name: "Uso de Imagem" }).click();
  await expect(page).toHaveURL(/\?aba=termos&termo=IMAGE_USE$/);
  await page.reload(); // F5: a mesma aba e o mesmo tipo, dentro da moldura
  await expect(page.getByRole("tab", { name: "Termos", selected: true })).toBeVisible();
  await expect(page.getByRole("tab", { name: "Uso de Imagem", selected: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Academia", level: 1 })).toBeVisible();
  await expect(nav).toBeVisible();

  await open(page, "/configuracoes/academia?aba=textos"); // a aba não existe mais: abre Dados
  await expect(page.getByRole("tab", { name: "Dados", selected: true })).toBeVisible();
});

// RF-ORG-01 (issues 798 e 1268): a aba Regras abre dentro da moldura pelo endereço, o Coordenador edita e salva, o valor fica ao voltar à tela
// e o Administrador vê a mesma aba só em leitura.
test("@critical academia, aba Regras: abrir pelo endereço, editar, salvar, voltar à tela e leitura do Administrador", async ({ page }) => {
  await loginAs(page, "ana@exemplo.com");
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  await open(page, "/configuracoes/academia?aba=regras");
  await expect(page.getByRole("heading", { name: "Academia", level: 1 })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Menu Principal" })).toBeVisible();
  await expect(page.getByRole("tab", { name: "Regras", selected: true })).toBeVisible();
  for (const group of ["Cobrança", "Alunos", "Aulas Experimentais"]) await expect(page.getByRole("heading", { name: group, level: 2 })).toBeVisible();
  await page.getByRole("radio", { name: "Outro" }).check();
  await page.getByLabel("Quantidade de Dias").fill("20");
  await page.getByRole("button", { name: "Salvar Regras da Academia" }).click();
  await expect(page.getByText("Dados salvos.")).toBeVisible();
  // Sair e voltar à tela refaz a consulta ao "servidor" simulado (recarregar a página o reiniciaria).
  await open(page, "/");
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  await open(page, "/configuracoes/academia?aba=regras");
  await expect(page.getByRole("tab", { name: "Regras", selected: true })).toBeVisible();
  await expect(page.getByLabel("Quantidade de Dias")).toHaveValue("20");
  await page.setViewportSize({ width: 360, height: 740 });
  expect(await page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")).toBe(true);
  await page.setViewportSize({ width: 1280, height: 720 });

  await page.evaluate('fetch("/api/v1/auth/logout", { method: "POST" })');
  await page.goto("/entrar");
  await loginAs(page, "varios@exemplo.com");
  await page.getByRole("button", { name: /Academia Alfa Gestão · Auxiliar/ }).click();
  await expect(page.getByRole("heading", { name: /Bem-vindo ao ctcore|^Olá/ })).toBeVisible();
  await open(page, "/configuracoes/academia?aba=regras");
  await expect(page.getByRole("radio", { name: "30 dias" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Salvar Regras da Academia" })).toHaveCount(0);
});

// RN-MAT-21: dentro da moldura, o cabeçalho é o da academia e o corpo é publicado, sem rolagem a 360 px.
test("@critical termos: cabeçalho sem seletor de unidade e publicar o corpo", async ({ page }) => {
  await loginAs(page, "ana@exemplo.com");
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  await open(page, "/configuracoes/academia?aba=termos");
  await expect(page.getByRole("navigation", { name: "Menu Principal" })).toBeVisible();

  const header = page.getByTestId("terms-header");
  await expect(header).toContainText("Academia: Academia Alfa");
  await expect(page.getByLabel("Academia", { exact: true })).toHaveCount(0);

  await page.getByLabel("Texto do Termo").fill("Contratante deste termo de matrícula.");
  await page.getByLabel(/Só para Novos Alunos/).check();
  await page.getByRole("button", { name: "Salvar e Publicar" }).click();
  await expect(page.getByText("Termo publicado.")).toBeVisible();

  await page.setViewportSize({ width: 360, height: 740 });
  await expect(header).toBeVisible();
  expect(await page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")).toBe(true);
});

// RF-ORG-06 / RN-ORG-06 (issue 1268, D8): a janela abre dentro da moldura, com uma caixa só, desmarcada; marcada, quem sai continua como
// Administrador, a transferência conclui e a tela segue na sessão, sem falar em valor.
test("@critical transferir coordenação: caixa desmarcada, continuar como Administrador e sucesso na moldura", async ({ page }) => {
  await loginAs(page, "ana@exemplo.com");
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  await open(page, "/configuracoes/academia");
  await page.getByRole("button", { name: "Transferir para Outro Dono" }).click();
  const dialog = page.getByRole("dialog", { name: "Transferir para outro Dono" });
  await dialog.getByLabel("Novo Dono").selectOption({ label: "Bruno · Auxiliar" });
  await expect(dialog.getByRole("checkbox")).toHaveCount(1);
  const keep = dialog.getByRole("checkbox", { name: "Continuar como Auxiliar" });
  await expect(keep).not.toBeChecked();
  await expect(dialog.getByText(/R\$|custo/i)).toHaveCount(0);
  await keep.check();
  await dialog.getByLabel("Digite TRANSFERIR").fill("TRANSFERIR");
  await dialog.getByLabel("Sua Senha").fill("segredo123");
  await dialog.getByRole("button", { name: "Transferir para Outro Dono" }).click();
  await expect(page.getByText("Academia transferida para outro Dono.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Academia", level: 1 })).toBeVisible();
  await expect(page.getByRole("navigation").first()).toBeVisible();
});
