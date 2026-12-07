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

// RF-ORG-01: o Coordenador altera o nome e vê o valor novo ao voltar à tela; o Administrador só vê.
test("@critical configurações da organização: Coordenador edita e Administrador só lê", async ({ page }) => {
  await loginAs(page, "ana@exemplo.com");
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  await open(page, "/configuracoes/organizacao");
  await expect(page.getByRole("heading", { name: "Organização", level: 1 })).toBeVisible();

  await page.getByLabel(/^Nome da organização/).fill("Dojo Novo");
  await expect(page.getByLabel("Cor principal")).toHaveCount(0); // #754: a marca é só nome e logo
  // RN-MAT-21 e RNF-56: nome e documento do titular, na tela dentro da moldura.
  await expect(page.getByRole("navigation", { name: "Menu principal" })).toBeVisible();
  await page.getByLabel("Titular (razão social ou nome)").fill("Dojo Novo Ltda.");
  await page.getByLabel("CNPJ ou CPF do titular").fill("11222333000181");
  // Issue 627: site e redes no mesmo formulário; URL sem https mostra o erro e recusa o Salvar.
  await page.getByLabel("Instagram", { exact: true }).fill("instagram.com/dojo");
  await expect(page.getByText("Use um endereço completo, começando com https://")).toBeVisible();
  await expect(page.getByRole("button", { name: "Salvar alterações" })).toBeDisabled();
  await page.getByLabel("Instagram", { exact: true }).fill("https://instagram.com/dojo");
  await page.getByLabel("Site", { exact: true }).fill("https://dojo.example");
  await page.getByRole("button", { name: "Salvar alterações" }).click();
  await expect(page.getByText("Dados salvos.")).toBeVisible();

  await open(page, "/");
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  await open(page, "/configuracoes/organizacao");
  await expect(page.getByLabel(/^Nome da organização/)).toHaveValue("Dojo Novo");
  await expect(page.getByLabel("Titular (razão social ou nome)")).toHaveValue("Dojo Novo Ltda.");
  await expect(page.getByLabel("CNPJ ou CPF do titular")).toHaveValue("11.222.333/0001-81");
  await expect(page.getByLabel("Instagram", { exact: true })).toHaveValue("https://instagram.com/dojo");
  await expect(page.getByLabel("Site", { exact: true })).toHaveValue("https://dojo.example");
  await page.setViewportSize({ width: 360, height: 740 });
  expect(await page.evaluate("document.documentElement.scrollWidth")).toBeLessThanOrEqual(360);
  await page.setViewportSize({ width: 1280, height: 720 });

  await page.evaluate('fetch("/api/v1/auth/logout", { method: "POST" })');
  await page.goto("/entrar");
  await loginAs(page, "varios@exemplo.com");
  await page.getByRole("button", { name: /Academia Alfa Gestão · Administrador/ }).click();
  await expect(page.getByRole("heading", { name: /Bem-vindo ao ctcore|^Olá/ })).toBeVisible();
  await open(page, "/configuracoes/organizacao");
  await expect(page.getByRole("heading", { name: "Organização", level: 1 })).toBeVisible();
  await expect(page.getByLabel(/^Nome da organização/)).toBeDisabled();
  await expect(page.getByLabel("Titular (razão social ou nome)")).toBeDisabled();
  await expect(page.getByLabel("CNPJ ou CPF do titular")).toBeDisabled();
  await expect(page.getByLabel("Site", { exact: true })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Salvar alterações" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Enviar logo" })).toHaveCount(0);
  // #747: o Administrador percorre as outras abas só em leitura.
  await page.getByRole("tab", { name: "Modalidades" }).click();
  await expect(page.getByRole("table", { name: "Modalidades da organização" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Ativar|Desativar|Não achei/ })).toHaveCount(0);
  await page.getByRole("tab", { name: "Faixas etárias" }).click();
  await expect(page.getByRole("cell", { name: "Adulto", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: /Nova faixa|Editar/ })).toHaveCount(0);
  await page.getByRole("tab", { name: "Termos" }).click();
  await expect(page.getByRole("tab", { name: "Termo de matrícula", selected: true })).toBeVisible();
  await expect(page.getByRole("button", { name: /Publicar versão/ })).toHaveCount(0);
  await page.getByRole("tab", { name: "Textos" }).click();
  await expect(page.getByRole("button", { name: "Salvar texto" })).toBeDisabled();
});

// #747: Organização reúne o que vale para a organização inteira em abas, dentro da moldura, com a aba e o tipo de termo no endereço.
test("@critical organização em abas: moldura, troca de aba, tipo de termo após recarregar e endereço antigo", async ({ page }) => {
  await loginAs(page, "ana@exemplo.com");
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  await open(page, "/configuracoes/organizacao");
  const nav = page.getByRole("navigation", { name: "Menu principal" });
  await expect(page.getByRole("heading", { name: "Organização", level: 1 })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Organização" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("tablist", { name: "Seções da organização" }).getByRole("tab")).toHaveText(["Geral", "Regras", "Modalidades", "Faixas etárias", "Termos", "Textos"]);

  await page.getByRole("tab", { name: "Termos" }).click();
  await expect(page).toHaveURL(/\/configuracoes\/organizacao\?aba=termos$/);
  await page.getByRole("tab", { name: "Uso de imagem" }).click();
  await expect(page).toHaveURL(/\?aba=termos&termo=IMAGE_USE$/);
  await page.reload(); // F5: a mesma aba e o mesmo tipo, dentro da moldura
  await expect(page.getByRole("tab", { name: "Termos", selected: true })).toBeVisible();
  await expect(page.getByRole("tab", { name: "Uso de imagem", selected: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Organização", level: 1 })).toBeVisible();
  await expect(nav).toBeVisible();

  await open(page, "/configuracoes/textos");
  await expect(page).toHaveURL(/\/configuracoes\/organizacao\?aba=textos$/);
  await expect(page.getByRole("tab", { name: "Textos", selected: true })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Modelos de texto" })).toBeVisible();
});

// RF-ORG-01 (issue 798): a aba Regras abre dentro da moldura pelo endereço, o Coordenador edita e salva, o valor fica ao voltar à tela
// e o Administrador vê a mesma aba só em leitura.
test("@critical organização, aba Regras: abrir pelo endereço, editar, salvar, voltar à tela e leitura do Administrador", async ({ page }) => {
  await loginAs(page, "ana@exemplo.com");
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  await open(page, "/configuracoes/organizacao?aba=regras");
  await expect(page.getByRole("heading", { name: "Organização", level: 1 })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Menu principal" })).toBeVisible();
  await expect(page.getByRole("tab", { name: "Regras", selected: true })).toBeVisible();
  for (const group of ["Cobrança", "Alunos", "Aulas experimentais"]) await expect(page.getByRole("heading", { name: group, level: 2 })).toBeVisible();
  await page.getByLabel("Prazo para bloquear por atraso").fill("45");
  await page.getByRole("button", { name: "Salvar alterações" }).click();
  await expect(page.getByText("Dados salvos.")).toBeVisible();
  // Sair e voltar à tela refaz a consulta ao "servidor" simulado (recarregar a página o reiniciaria).
  await open(page, "/");
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  await open(page, "/configuracoes/organizacao?aba=regras");
  await expect(page.getByRole("tab", { name: "Regras", selected: true })).toBeVisible();
  await expect(page.getByLabel("Prazo para bloquear por atraso")).toHaveValue("45");
  await page.setViewportSize({ width: 360, height: 740 });
  expect(await page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")).toBe(true);
  await page.setViewportSize({ width: 1280, height: 720 });

  await page.evaluate('fetch("/api/v1/auth/logout", { method: "POST" })');
  await page.goto("/entrar");
  await loginAs(page, "varios@exemplo.com");
  await page.getByRole("button", { name: /Academia Alfa Gestão · Administrador/ }).click();
  await expect(page.getByRole("heading", { name: /Bem-vindo ao ctcore|^Olá/ })).toBeVisible();
  await open(page, "/configuracoes/organizacao?aba=regras");
  await expect(page.getByLabel("Prazo para bloquear por atraso")).toBeDisabled();
  await expect(page.getByRole("button", { name: "Salvar alterações" })).toHaveCount(0);
});

// RN-MAT-21 (issue 769): no editor, dentro da moldura, o campo entra no texto e a prévia acompanha a unidade escolhida, sem rolagem a 360 px.
test("@critical termos: inserir campo automático e trocar a unidade da prévia", async ({ page }) => {
  await loginAs(page, "ana@exemplo.com");
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  // Segunda unidade ativa, para a prévia ter o que trocar.
  await page.evaluate('fetch("/api/v1/units", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: "Unidade Sul" }) })');
  await open(page, "/configuracoes/organizacao?aba=termos");
  await expect(page.getByRole("navigation", { name: "Menu principal" })).toBeVisible();

  const editor = page.getByLabel("Texto do termo");
  await editor.fill("Contratante deste termo de matrícula: ");
  await page.getByRole("button", { name: "Inserir o campo Nome da unidade" }).click();
  await expect(editor).toHaveValue("Contratante deste termo de matrícula: {unidade}");
  const preview = page.getByTestId("terms-preview");
  await expect(preview).toHaveText("Contratante deste termo de matrícula: Unidade Centro");
  await page.getByLabel("Unidade da prévia").selectOption({ label: "Unidade Sul" });
  await expect(preview).toHaveText("Contratante deste termo de matrícula: Unidade Sul");

  await page.setViewportSize({ width: 360, height: 740 });
  await expect(preview).toBeVisible();
  expect(await page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")).toBe(true);
});

// RF-ORG-06 / RN-ORG-06: a janela abre dentro da moldura; o escolhido que administra uma unidade sozinho exige marcá-la (aviso e 409),
// cada unidade marcada soma a vaga e, com a unidade marcada, a transferência conclui e a tela segue na sessão.
test("@critical transferir coordenação: unidade marcada com custo, aviso do Administrador único e sucesso na moldura", async ({ page }) => {
  await loginAs(page, "ana@exemplo.com");
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  await open(page, "/configuracoes/organizacao");
  await page.getByRole("button", { name: "Transferir coordenação" }).click();
  const dialog = page.getByRole("dialog", { name: "Transferir coordenação" });
  await dialog.getByLabel("Novo Coordenador").selectOption({ label: "Bruno · Administrador · Unidade Centro" });
  await expect(dialog.getByText(/administra esta unidade sozinho/)).toBeVisible();
  await expect(dialog.getByText("Nenhuma unidade marcada: sem custo adicional.")).toBeVisible();
  await dialog.getByLabel("Digite TRANSFERIR").fill("TRANSFERIR");
  await dialog.getByLabel("Sua senha").fill("segredo123");
  await dialog.getByRole("button", { name: "Transferir coordenação" }).click();
  await expect(dialog.getByText(/Estas unidades ficariam sem Administrador: Unidade Centro/)).toBeVisible();

  await dialog.getByRole("checkbox", { name: "Unidade Centro" }).check();
  await expect(dialog.getByText(/Custo adicional: R\$\s50,00\/mês/)).toBeVisible();
  await dialog.getByRole("button", { name: "Transferir coordenação" }).click();
  await expect(page.getByText("Coordenação transferida.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Organização", level: 1 })).toBeVisible();
  await expect(page.getByRole("navigation").first()).toBeVisible();
});
