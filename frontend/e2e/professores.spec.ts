import { expect, test, type Page } from "@playwright/test";

async function open(page: Page, path: string) {
  await page.evaluate(`history.pushState({}, "", ${JSON.stringify(path)}); dispatchEvent(new PopStateEvent("popstate"))`);
}

// Issue 893: "Editar" é a única ação visível da ficha; o resto fica no "⋯" ("Ações de <nome>").
async function pick(page: Page, name: string) {
  const item = page.getByRole("menuitem", { name });
  // issue 856: o menu "⋯" fecha com rolagem atrasada; reabre e clica de novo
  await expect(async () => {
    if (!(await item.isVisible())) await page.getByRole("button", { name: /^Ações de / }).click({ timeout: 2000 });
    await item.click({ timeout: 2000 });
  }).toPass({ timeout: 20_000 });
}

// RF-PRO-01: o Coordenador abre Pessoas › Professores, vê a lista e filtra pelo nome.
test("@critical Coordenador filtra a lista de professores", async ({ page }) => {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  const nav = page.getByRole("navigation", { name: "Menu Principal" });
  await nav.getByText("Pessoas", { exact: true }).click();
  await expect(nav.getByRole("link", { name: "Professores" })).toBeVisible();
  await open(page, "/professores"); // o link recarrega a página e a sessão simulada se perderia
  await expect(page.getByRole("heading", { name: "Professores", level: 1 })).toBeVisible();
  await expect(page.getByText("Ana Souza")).toBeVisible();
  await expect(page.getByText("João Pereira")).toBeVisible();

  await page.getByRole("searchbox", { name: "Buscar" }).fill("joao");
  await expect(page.getByText("João Pereira")).toBeVisible();
  await expect(page.getByText("Ana Souza")).toHaveCount(0);
});

// RF-PRO-02 / RN-PRO-02: o Coordenador abre o painel de um professor com e-mail e sem acesso, dá acesso e vê o convite enviado.
test("@critical Coordenador dá acesso a um professor", async ({ page }) => {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  await open(page, "/professores");
  await page.getByRole("link", { name: "João Pereira" }).click(); // pelo roteador, sem recarregar
  await expect(page.getByRole("heading", { name: "João Pereira", level: 1 })).toBeVisible();
  await expect(page.getByRole("button", { name: "Editar" })).toBeVisible();
  await page.getByRole("button", { name: "Dar Acesso" }).click(); // issue 954: o acesso fica no cartão Acessos, fora do "⋯"
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Enviar Convite" }).click();
  await expect(page.getByRole("button", { name: "Reenviar Convite" })).toBeVisible();
  await expect(page.getByTestId("toast-live").getByText("Convite enviado.")).toBeVisible(); // o aviso fica no canto, dentro da moldura
});

// RF-PRO-03: o Coordenador abre Pessoas › Professores, cadastra um professor com unidade e modalidade e vê o painel do professor novo.
test("@critical Coordenador cadastra um professor", async ({ page }) => {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  const nav = page.getByRole("navigation", { name: "Menu Principal" });
  await nav.getByText("Pessoas", { exact: true }).click();
  await expect(nav.getByRole("link", { name: "Professores" })).toBeVisible();
  await open(page, "/professores");
  await expect(page.getByRole("heading", { name: "Professores", level: 1 })).toBeVisible();

  await page.getByRole("link", { name: "Novo professor" }).click(); // RNF-59: tela na moldura, não janela
  await expect(page.getByRole("heading", { name: "Novo Professor", level: 1 })).toBeVisible();
  await expect(page).toHaveURL(/\/professores\/novo$/);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("navigation", { name: "Menu Principal", includeHidden: true })).toBeAttached();
  const dialog = page.locator("#teacher-form"); // a tela inteira tem outros textos iguais (seletor de unidade do topo)
  await dialog.getByLabel("Nome Completo *").fill("Paula Nogueira");
  await dialog.getByLabel("E-mail *").fill("paula@exemplo.test");
  await dialog.getByLabel("Celular *").fill("11999990000");
  await dialog.getByText("Unidade Centro", { exact: true }).click(); // chip: a caixa fica oculta
  await dialog.getByText("Judô", { exact: true }).click();
  await page.getByRole("button", { name: "Salvar e Enviar Convite" }).click();

  await expect(page.getByRole("heading", { name: "Paula Nogueira", level: 1 })).toBeVisible();
  await expect(page.getByText("Judô", { exact: true }).first()).toBeVisible();
});

// RNF-59, RNF-27 (issue 801): a ficha do professor é tela com a consulta da lista no endereço; a aba fica em ?aba=; a trilha volta à lista com a consulta.
test("@critical Ficha do professor em tela, com aba no endereço e trilha de volta à lista", async ({ page }) => {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  await open(page, "/professores?status=ACTIVE");
  await page.getByRole("link", { name: "Ana Souza" }).click();
  await expect(page.getByRole("heading", { name: "Ana Souza", level: 1 })).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/professores/${ANA_SOUZA}\\?status=ACTIVE$`));
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("tab", { name: "Resumo", selected: true })).toBeVisible();
  await page.getByRole("tab", { name: "Turmas e Aulas" }).click();
  await expect(page).toHaveURL(/aba=turmas/);
  await page.reload();
  await expect(page.getByRole("tab", { name: "Turmas e Aulas", selected: true })).toBeVisible();
  await page.getByRole("navigation", { name: "Você Está em" }).getByRole("link", { name: "Professores" }).click();
  await expect(page.getByRole("heading", { name: "Professores", level: 1 })).toBeVisible();
  await expect(page).toHaveURL(/\/professores\?status=ACTIVE$/);
});

// RF-PRO-04 / RN-PRO-05: o Coordenador abre o painel de um professor ativo, inativa e vê a situação "Inativo".
test("@critical Coordenador inativa um professor", async ({ page }) => {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  await open(page, "/professores");
  await page.getByRole("link", { name: "João Pereira" }).click();
  await expect(page.getByRole("heading", { name: "João Pereira", level: 1 })).toBeVisible();

  await pick(page, "Inativar");
  const dialog = page.getByRole("dialog", { name: "Inativar João Pereira" });
  await dialog.getByLabel("Motivo *").selectOption("RESIGNED");
  await dialog.getByRole("button", { name: "Inativar professor" }).click();
  await expect(page.getByRole("button", { name: /^Ações de / })).toHaveCount(0); // inativo: sem Inativar nem acesso, e sem ⋯ (nada desabilitado)
  await expect(page.getByRole("dialog", { name: "Inativar João Pereira" })).toHaveCount(0);
  await expect(page.getByTestId("toast-live").getByText("Professor inativado.")).toBeVisible();
});

async function signIn(page: Page) {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
}

// Issue 1184 (RN-PRO-05): inativar quem também faz gestão avisa o que acaba e tira a pessoa de Pessoas › Administradores.
test("@critical Coordenador inativa um professor que também faz gestão", async ({ page }) => {
  await signIn(page);
  await open(page, `/professores/${ANA_SOUZA}`);
  await page.getByRole("switch", { name: "Unidade Centro: também faz gestão nesta unidade" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Ligar" }).click();
  await expect(page.getByTestId("toast-live").getByText("Gestão atualizada.")).toBeVisible();
  await pick(page, "Inativar");
  const dialog = page.getByRole("dialog", { name: "Inativar Ana Souza" });
  await expect(dialog.getByText(/também deixa de administrar: Unidade Centro/)).toBeVisible();
  await dialog.getByLabel("Motivo *").selectOption("RESIGNED");
  await dialog.getByRole("button", { name: "Inativar professor" }).click();
  await expect(page.getByTestId("toast-live").getByText("Professor inativado.")).toBeVisible();
  await open(page, "/administradores");
  await expect(page.getByText("Bruno").first()).toBeVisible();
  await expect(page.getByText("ana.souza@alfa.test")).toHaveCount(0);
});

// Issue 1184 (RN-PRO-01): e-mail que já é de outro professor aparece no campo; corrigido, o cadastro segue.
test("@critical E-mail repetido no cadastro do professor é corrigido no campo", async ({ page }) => {
  await signIn(page);
  await open(page, "/professores/novo");
  const form = page.locator("#teacher-form");
  await form.getByLabel("Nome Completo *").fill("Paula Nogueira");
  await form.getByLabel("E-mail *").fill("ana.souza@alfa.test");
  await form.getByLabel("Celular *").fill("11999990000");
  await form.getByText("Unidade Centro", { exact: true }).click();
  await page.getByRole("button", { name: "Salvar e Enviar Convite" }).click();
  await expect(form.getByText("Este e-mail já é de Ana Souza. Edite o cadastro que já existe.")).toBeVisible();
  await form.getByLabel("E-mail *").fill("paula@exemplo.test");
  await page.getByRole("button", { name: "Salvar e Enviar Convite" }).click();
  await expect(page.getByRole("heading", { name: "Paula Nogueira", level: 1 })).toBeVisible();
});

// #458 CA6: a 360 px a lista vira cartões e não há rolagem lateral.
test("Professores em cartões a 360 px sem rolagem lateral", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  await open(page, "/professores");
  await expect(page.getByText("Ana Souza")).toBeVisible();
  await expect(page.getByRole("table")).toHaveCount(0);
  expect(await page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")).toBe(true);
});

// #451 CA7: a 360 px a janela de inativar cabe na tela, com a ação no rodapé e sem rolagem lateral.
test("Inativar professor a 360 px sem rolagem lateral", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  await open(page, "/professores");
  await page.getByRole("link", { name: "João Pereira" }).click();
  await pick(page, "Inativar");
  const dialog = page.getByRole("dialog", { name: "Inativar João Pereira" });
  await expect(page.getByRole("dialog")).toHaveCount(1);
  await expect(dialog.getByRole("button", { name: "Inativar professor" })).toBeVisible();
  expect((await dialog.boundingBox())!.width).toBeLessThanOrEqual(360);
  expect(await page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")).toBe(true);
});

// RN-PRO-02: o Coordenador abre o painel de um professor com acesso ativo, remove o acesso e o painel volta a oferecer "Dar Acesso"; o cadastro segue ativo.
test("@critical Coordenador remove o acesso de um professor", async ({ page }) => {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  await open(page, "/professores");
  await page.getByRole("link", { name: "Ana Souza" }).click(); // pelo roteador, dentro da moldura
  await expect(page.getByRole("heading", { name: "Ana Souza", level: 1 })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Menu Principal", includeHidden: true })).toBeAttached(); // a gaveta abre dentro da moldura

  await page.getByRole("button", { name: "Remover Acesso" }).click();
  const dialog = page.getByRole("dialog", { name: "Remover o Acesso de Ana Souza" });
  await expect(dialog.getByText(/Perde o acesso em:/)).toBeVisible();
  await dialog.getByRole("button", { name: "Sim, remover o acesso" }).click();
  await expect(page.getByTestId("toast-live").getByText("Acesso removido. O cadastro continua ativo.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Dar Acesso" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Remover Acesso" })).toHaveCount(0);
});

const JIU_JITSU = "00000000-0000-0000-0000-000000000103";
const ANA_SOUZA = "00000000-0000-0000-0000-000000000501";

// RF-PRO-03, RN-PRO-03, RNF-59 (issue 660): o Coordenador edita o professor numa tela dentro da moldura, com trilha; a graduação some e volta
// ao desmarcar e marcar de novo a modalidade; CPF e endereço opcionais; salvar volta ao painel.
test("@critical Coordenador edita um professor", async ({ page }) => {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  // O Jiu-Jitsu da organização de exemplo começa sem graduação: liga pela API simulada para a tela mostrar nível e grau.
  await page.evaluate(async (id) => {
    const put = (path: string, body: unknown) => fetch(`/api/v1/modalities/${id}/${path}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    await put("activation", { active: true });
    await put("graduation", { enabled: true, requireOriginProof: false, levels: [{ name: "Branca", color: "#FFFFFF", maxDegree: 4 }, { name: "Roxa", color: "#800080", maxDegree: 4 }] });
  }, JIU_JITSU);
  await open(page, "/professores");
  await page.getByRole("link", { name: "Ana Souza" }).click();
  await expect(page.getByRole("heading", { name: "Ana Souza", level: 1 })).toBeVisible();

  await page.getByRole("button", { name: "Editar" }).click();
  await expect(page).toHaveURL(new RegExp(`/professores/${ANA_SOUZA}/editar$`));
  await expect(page.getByRole("heading", { name: "Editar Professor", level: 1 })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("navigation", { name: "Menu Principal", includeHidden: true })).toBeAttached(); // dentro da moldura
  const trail = page.getByRole("navigation", { name: "Você Está em" });
  await expect(trail.getByRole("link", { name: "Ana Souza" })).toBeVisible();
  await expect(trail.getByText("Editar Professor")).toHaveAttribute("aria-current", "page");
  for (const name of ["Dados", "Modalidades e Graduação", "Unidades", "Acesso"]) await expect(page.getByRole("region", { name })).toBeVisible();

  const modalities = page.getByRole("region", { name: "Modalidades e Graduação" });
  await page.getByLabel("Nível em Jiu-Jitsu").selectOption({ label: "Roxa" });
  const degree = page.getByRole("group", { name: "Grau em Jiu-Jitsu" });
  await degree.getByRole("button", { name: "Aumentar grau" }).click();
  await degree.getByRole("button", { name: "Aumentar grau" }).click();
  await modalities.getByText("Jiu-Jitsu", { exact: true }).click(); // desmarca
  await expect(page.getByLabel("Nível em Jiu-Jitsu")).toHaveCount(0);
  await modalities.getByText("Jiu-Jitsu", { exact: true }).click(); // marca de novo
  await expect(page.getByLabel("Nível em Jiu-Jitsu")).toHaveValue(/.+/);
  await expect(page.getByLabel("Nível em Jiu-Jitsu").locator("option:checked")).toHaveText("Roxa");
  await expect(page.getByRole("group", { name: "Grau em Jiu-Jitsu" }).getByText("2º grau")).toBeVisible();

  await page.getByLabel("CPF (Opcional)").fill("52998224725");
  await page.getByRole("button", { name: "Adicionar Endereço" }).click(); // R3 (issue 894): o endereço começa recolhido
  await page.getByLabel("CEP").fill("01310100");
  await page.getByLabel("Rua").fill("Rua Fictícia");
  await page.getByLabel("Número").fill("12");
  await page.getByLabel("Bairro").fill("Centro");
  await page.getByLabel("Cidade").fill("São Paulo");
  await page.getByLabel("UF").selectOption("SP");
  await page.getByRole("button", { name: "Salvar" }).click();

  await expect(page.getByRole("heading", { name: "Ana Souza", level: 1 })).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/professores/${ANA_SOUZA}$`));
  await expect(page.getByTestId("toast-live").getByText("Dados salvos.")).toBeVisible();
});

// Issue 660 CA11: a 360 px a tela de edição não tem rolagem lateral e o rodapé fica à vista.
test("Editar professor a 360 px sem rolagem lateral", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  await open(page, `/professores/${ANA_SOUZA}/editar`);
  await expect(page.getByRole("heading", { name: "Editar Professor", level: 1 })).toBeVisible();
  await expect(page.getByRole("button", { name: "Salvar" })).toBeVisible();
  expect(await page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")).toBe(true);
});

// Issue 801 CA13: a 360 px a ficha e o cadastro do professor, agora telas, não rolam para o lado e o rodapé do cadastro fica à vista.
test("Ficha e Novo professor a 360 px sem rolagem lateral", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  await open(page, `/professores/${ANA_SOUZA}`);
  await expect(page.getByRole("heading", { name: "Ana Souza", level: 1 })).toBeVisible();
  expect(await page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")).toBe(true);
  await page.getByRole("tab", { name: "Turmas e Aulas" }).click();
  expect(await page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")).toBe(true);
  await open(page, "/professores/novo");
  await expect(page.getByRole("heading", { name: "Novo Professor", level: 1 })).toBeVisible();
  await expect(page.getByRole("button", { name: "Cancelar" })).toBeVisible();
  expect(await page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")).toBe(true);
});

// RN-PRO-10 (issue 926): o cartão Remuneração no cadastro, dentro da moldura e sem rolagem lateral a 360 px.
test("@critical Coordenador informa a remuneração do professor", async ({ page }) => {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  await open(page, "/professores/00000000-0000-0000-0000-000000000501/editar");
  await expect(page.getByRole("navigation", { name: "Menu Principal" })).toBeVisible();
  await page.getByRole("radio", { name: "Valor Fixo Mensal" }).check();
  await page.getByLabel("Unidade que Paga *").selectOption({ label: "Unidade Centro" });
  await page.getByLabel("Dia do Vencimento *").fill("15");
  await page.getByLabel("Valor Mensal *").fill("180000");
  await page.setViewportSize({ width: 360, height: 800 });
  expect(await page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")).toBe(true);
  await page.getByRole("button", { name: "Salvar", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Ana Souza", level: 1 })).toBeVisible();
});

// Issue 1200 (CA2): sem unidade escolhida, salvar leva à primeira opção de Unidades, à vista acima do rodapé fixo.
for (const width of [1440, 390]) {
  test(`Novo professor sem unidade mostra o erro à vista (${width} px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/entrar");
    await page.getByLabel("E-mail").fill("ana@exemplo.com");
    await page.getByLabel("Senha").fill("segredo123");
    await page.getByRole("button", { name: "Entrar" }).click();
    await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
    await open(page, "/professores/novo");
    await page.getByLabel("Nome Completo").fill("Pessoa Fictícia");
    await page.getByLabel("E-mail").fill("pessoa.ficticia@alfa.test");
    await page.getByLabel("Celular").fill("11900000000");
    await page.getByRole("button", { name: "Salvar e Enviar Convite" }).click();
    await expect(page.getByText("Escolha ao menos uma unidade.")).toBeInViewport();
    await expect(page.getByRole("group", { name: "Unidades" }).getByRole("checkbox").first()).toBeFocused();
  });
}
