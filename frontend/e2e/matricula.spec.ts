import { createRequire } from "node:module";
import { expect, test, type Locator, type Page } from "@playwright/test";

const axePath = createRequire(import.meta.url).resolve("axe-core/axe.min.js");

const CENTRO = "00000000-0000-0000-0000-000000000021";
const JIU_JITSU = "00000000-0000-0000-0000-000000000103";
const ANA = "00000000-0000-0000-0000-000000000501";
const ALUNO_ADULTO = "00000000-0000-0000-0000-000000000701"; // RN-MAT-23 (item 659): só o adulto cabe na turma Jiu-Jitsu Adulto
const CPF_ADULTO = "52998224725";
const TURMA_ADULTO = "00000000-0000-0000-0000-000000000601";
const PLANO_LIVRE = "00000000-0000-0000-0000-000000000602";

async function open(page: Page, path: string) {
  await page.evaluate(`history.pushState({}, "", ${JSON.stringify(path)}); dispatchEvent(new PopStateEvent("popstate"))`);
}

// API de teste: as mesmas rotas do contrato, no navegador (o simulado responde), para montar o cenário sem passar pelas telas que não são desta etapa.
async function call(page: Page, method: string, path: string, body?: unknown, ifMatch?: string) {
  const result = await page.evaluate(
    async ([m, p, b, v]) => {
      const response = await fetch(`/api/v1${p}`, { method: m as string, headers: { "Content-Type": "application/json", ...(v ? { "If-Match": v as string } : {}) }, body: b ? JSON.stringify(b) : undefined });
      return { status: response.status, body: await response.json().catch(() => null) };
    },
    [method, path, body, ifMatch] as const,
  );
  expect(result.status, `${method} ${path}`).toBeLessThan(300);
  return result.body;
}

// As opções trazem horário e ocupação depois do nome: escolhe pelo começo do texto.
async function pick(select: Locator, name: string) {
  const value = await select.locator("option", { hasText: name }).first().getAttribute("value");
  await select.selectOption(value!);
}

// Relógio fixo dos testes do item 659 (a idade do aluno decide a faixa etária da turma).
const AGORA = new Date("2026-12-04T15:00:00-03:00");

async function login(page: Page) {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
}

// Rascunho da matrícula no simulado, pelo CPF (RN-MAT-24): a etapa guardada, ou nulo sem rascunho.
const draftOf = (page: Page, cpf: string) =>
  page.evaluate(async (c) => {
    const r = await fetch(`/api/v1/enrollment-drafts?cpf=${c}`);
    return r.status === 200 ? ((await r.json()) as { step: string; data: { modalities?: { planId?: string }[] } }) : null;
  }, cpf);

// Segunda unidade só no mock: a tela não cria unidade (issue 1268).
const addUnit = (page: Page, name: string) => page.evaluate((n) => (globalThis as unknown as { __mswAddUnit: (name: string) => string }).__mswAddUnit(n), name);

const schedule = (weekday: number) => [{ weekday, startsAt: "19:00", endsAt: "20:00" }];
const classBody = (unitId: string, weekday: number) => ({ unitId, modalityId: JIU_JITSU, ageRangeId: null, schedule: schedule(weekday), headTeacherId: ANA, assistantIds: [] });

// RN-MAT-01, 15, 20 (#63): matrícula feita pela API, troca de turma e transferência pela ficha do aluno.
test("@critical Coordenador troca a turma e transfere a modalidade pela ficha", async ({ page }) => {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();

  const unit = { id: await addUnit(page, "Unidade Leste") };
  await call(page, "PUT", `/teachers/${ANA}`, {
    name: "Ana Souza",
    email: null,
    phone: null,
    bio: null,
    directoryConsent: false,
    consentDeclaredByManagement: false,
    unitIds: [CENTRO, unit.id],
    modalities: [{ modalityId: JIU_JITSU, levelId: null, degree: 0 }],
  });
  await call(page, "POST", "/classes", classBody(CENTRO, 2));
  await call(page, "POST", "/classes", classBody(unit.id, 4));
  await call(page, "POST", "/plans", { unitId: unit.id, modalityId: JIU_JITSU, valueCents: 10000, weeklyFrequency: null, validOtherUnits: false });
  await call(page, "POST", `/students/${ALUNO_ADULTO}/modalities`, {
    modalities: [{ unitId: CENTRO, modalityId: JIU_JITSU, primaryClassId: TURMA_ADULTO, otherClassIds: [], planId: PLANO_LIVRE }],
  });

  await open(page, `/alunos/${ALUNO_ADULTO}`);
  // RNF-59 (issue 788): a ficha é tela na moldura; as janelas abrem sobre ela.
  const panel = page.getByRole("main");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(panel.getByText("Ativo", { exact: true })).toBeVisible();
  await expect(panel.getByText("Jiu-Jitsu Adulto · Unidade Centro")).toBeVisible();

  await panel.getByRole("tab", { name: "Matrícula" }).click();
  await panel.getByRole("button", { name: /^Ações de Jiu-Jitsu, / }).click();
  await page.getByRole("menuitem", { name: "Trocar Turma" }).click();
  const classDialog = page.getByRole("dialog", { name: "Trocar Turma" });
  await expect(classDialog.getByText(/A troca vale agora/)).toBeVisible();
  await pick(classDialog.getByLabel("Nova Turma Principal"), "Jiu-Jitsu · Ter 19h");
  await classDialog.getByRole("button", { name: "Trocar Turma" }).click();
  await expect(classDialog).toHaveCount(0);
  await expect(panel.getByText("Jiu-Jitsu · Ter 19h")).toBeVisible();

  await panel.getByRole("button", { name: /^Ações de Jiu-Jitsu, / }).click();
  await page.getByRole("menuitem", { name: "Transferir" }).click();
  const transfer = page.getByRole("dialog", { name: "Transferir Modalidade" });
  await transfer.getByLabel("Para").selectOption({ label: "Unidade Leste" });
  await pick(transfer.getByLabel(/^Turma principal na/), "Jiu-Jitsu · Qui 19h");
  await pick(transfer.getByLabel(/^Plano na/), "Jiu-Jitsu · Livre");
  // RN-COB-01 (issue 651): sem escolha de dia; a janela mostra o dia da unidade nova.
  await expect(transfer.getByText("O vencimento passa a ser o dia 10, o dia de vencimento da Unidade Leste.")).toBeVisible();
  await transfer.getByLabel(/^Motivo/).selectOption("MOVED");
  await transfer.getByRole("button", { name: "Transferir" }).click();
  await expect(transfer).toHaveCount(0);
  await expect(panel.getByText("Unidade Leste")).toBeVisible();
  await expect(panel.getByText("Dia 10")).toBeVisible();
});

// RF-MAT-01 (#67, item 659): nova matrícula em quatro etapas, do aluno já cadastrado ao aluno ativo.
test("@critical Coordenador conclui a nova matrícula em quatro etapas", async ({ page }) => {
  await page.clock.install({ time: AGORA });
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();

  await call(page, "PUT", `/modalities/${JIU_JITSU}/activation`, { active: true });
  await call(page, "PUT", `/units/${CENTRO}/modalities/${JIU_JITSU}`, { offered: true });

  // RF-MAT-02 (#68): turma de faixa Infantil (aluno adulto fora dela).
  const { items: faixas } = (await call(page, "GET", "/age-ranges")) as { items: { id: string; name: string }[] };
  await call(page, "POST", "/classes", { ...classBody(CENTRO, 5), ageRangeId: faixas.find((f) => f.name === "Infantil")!.id });

  // CA24: a 360 px nenhuma etapa estoura na horizontal.
  await page.setViewportSize({ width: 360, height: 740 });
  const noOverflow = async () => expect(await page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")).toBe(true);

  // #362: a barra superior também cabe logo na carga (unidades carregando) e depois de carregadas.
  await noOverflow();
  await open(page, "/alunos/nova-matricula");
  await noOverflow();
  await expect(page.getByText(/Etapa 1 de 4/)).toBeVisible();
  // Issue 788 (CA10): no celular, onde a trilha não aparece, a seta leva a Alunos.
  await expect(page.getByRole("banner").getByRole("link", { name: "Voltar", exact: true })).toHaveAttribute("href", "/alunos");
  await noOverflow();
  await expect(page.getByRole("status").filter({ hasText: "Carregando unidades…" })).toHaveCount(0);
  await noOverflow();
  // R1 (item 659): sem "Buscar"; o CPF completo é conferido sozinho.
  await expect(page.locator("#conteudo").getByRole("button", { name: "Buscar", exact: true })).toHaveCount(0);
  await page.getByLabel("CPF do Aluno").fill(CPF_ADULTO);
  await expect(page.getByText("Já Tem Cadastro na Academia")).toBeVisible();
  await page.getByRole("button", { name: "É Este Aluno, Continuar" }).click();

  await expect(page.getByText(/Etapa 2 de 4/)).toBeVisible();
  await noOverflow();
  await page.getByLabel("Modalidade", { exact: true }).selectOption({ label: "Jiu-Jitsu" });
  // CA7 (item 659, RN-MAT-23, #1281): o adulto escolhe a turma infantil, vê o aviso e só adiciona com a confirmação; sem estourar a 360 px.
  await expect(page.getByLabel("Turma Principal").locator("option", { hasText: "Infantil" })).toContainText("fora da faixa etária");
  await pick(page.getByLabel("Turma Principal"), "Infantil");
  await page.getByLabel("Plano", { exact: true }).selectOption({ label: "Jiu-Jitsu Livre" });
  await expect(page.getByText(/^Fora da faixa etária da turma: \d+ anos, faixa 4 a 12$/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Adicionar", exact: true })).toBeDisabled();
  await noOverflow();
  await page.getByLabel("Confirmo a entrada fora da faixa etária").check();
  await expect(page.getByRole("button", { name: "Adicionar", exact: true })).toBeEnabled();
  await pick(page.getByLabel("Turma Principal"), "Jiu-Jitsu Adulto");
  await expect(page.getByLabel("Confirmo a entrada fora da faixa etária")).toHaveCount(0);
  await page.getByLabel("Plano", { exact: true }).selectOption({ label: "Jiu-Jitsu Livre" });
  // Issue 647: o benefício respeita os limites (percentual até 100, desconto até o valor do plano) e sai sem deixar rastro.
  await page.getByLabel("Benefício (Opcional)").selectOption({ label: "Bolsa em Porcentagem" });
  await page.getByLabel(/Porcentagem/).fill("999");
  await expect(page.getByLabel(/Porcentagem/)).toHaveValue("99");
  await page.getByLabel("Benefício (Opcional)").selectOption({ label: "Desconto em Valor" });
  await page.getByLabel("Valor do Desconto").pressSequentially("20001");
  await expect(page.getByLabel("Valor do Desconto")).toHaveValue("R$ 20,00");
  await page.getByLabel("Benefício (Opcional)").selectOption({ label: "Nenhum" });
  await page.getByRole("button", { name: "Adicionar", exact: true }).click();
  await page.getByRole("button", { name: "Continuar" }).click();

  // CA14 (item 659): sem a etapa Vencimento, Continuar leva direto ao Resumo.
  await expect(page.getByText(/Etapa 3 de 4 · Resumo/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Termo de Matrícula" })).toBeVisible();
  await expect(page.getByRole("table").getByText("R$ 200,00").first()).toBeVisible();
  await noOverflow();
  await page.getByRole("button", { name: "Concluir Matrícula" }).click();

  await expect(page.getByRole("heading", { name: /está matriculado/ })).toBeVisible();
  await noOverflow();
  await expect(page.getByRole("button", { name: "Registrar Pagamento", exact: true })).toBeEnabled();
  await page.getByRole("button", { name: "Abrir Ficha" }).click();
  await expect(page).toHaveURL(/\/alunos\/[0-9a-f-]+/);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("tab", { name: "Resumo" })).toBeVisible();
});

// RN-MAT-23 (#1281): o aviso de faixa etária e a confirmação, a 360 px e sem violações no axe nos dois temas.
for (const scheme of ["light", "dark"] as const) test(`@critical Turma fora da faixa etária avisa e pede a confirmação (${scheme})`, async ({ page }) => {
  await page.emulateMedia({ colorScheme: scheme }); // o tema inicial segue o do sistema
  await page.clock.install({ time: AGORA });
  await page.setViewportSize({ width: 360, height: 740 });
  await login(page);
  await call(page, "PUT", `/modalities/${JIU_JITSU}/activation`, { active: true });
  await call(page, "PUT", `/units/${CENTRO}/modalities/${JIU_JITSU}`, { offered: true });
  const { items: faixas } = (await call(page, "GET", "/age-ranges")) as { items: { id: string; name: string }[] };
  await call(page, "POST", "/classes", { ...classBody(CENTRO, 5), ageRangeId: faixas.find((f) => f.name === "Infantil")!.id });

  await open(page, `/alunos/nova-matricula?aluno=${ALUNO_ADULTO}`);
  await expect(page.getByRole("banner")).toBeVisible();
  await expect(page.getByText(/Etapa 2 de 4/)).toBeVisible();
  await page.getByLabel("Modalidade", { exact: true }).selectOption({ label: "Jiu-Jitsu" });
  await pick(page.getByLabel("Turma Principal"), "Infantil");
  await page.getByLabel("Plano", { exact: true }).selectOption({ label: "Jiu-Jitsu Livre" });
  await expect(page.getByText(/^Fora da faixa etária da turma: \d+ anos, faixa 4 a 12$/)).toBeVisible();
  await page.getByLabel("Confirmo a entrada fora da faixa etária").check();
  await expect(page.getByRole("button", { name: "Adicionar", exact: true })).toBeEnabled();
  expect(await page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")).toBe(true);
  await page.mouse.move(0, 0); // o axe mede os botões em repouso
  await page.addScriptTag({ path: axePath });
  expect(await page.evaluate(async () => (await (globalThis as unknown as { axe: { run: () => Promise<{ violations: unknown[] }> } }).axe.run()).violations)).toEqual([]);
});

// RN-MAT-05, RN-MAT-06, RN-COB-16 (#71): a matrícula cria a mensalidade e a taxa; a etapa 5 registra o pagamento da primeira e mostra o recibo.
test("@critical Matrícula com primeira cobrança", async ({ page }) => {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();

  await call(page, "PUT", `/modalities/${JIU_JITSU}/activation`, { active: true });
  await call(page, "PUT", `/units/${CENTRO}/modalities/${JIU_JITSU}`, { offered: true });
  const unit = (await call(page, "GET", `/units/${CENTRO}`)) as { version: number; name: string; settings: Record<string, unknown> };
  await call(page, "PUT", `/units/${CENTRO}`, { name: unit.name, settings: { ...unit.settings, enrollmentFeeEnabled: true, enrollmentFeeCents: 5000 } }, String(unit.version));

  await page.setViewportSize({ width: 360, height: 740 });
  await open(page, `/alunos/nova-matricula?aluno=${ALUNO_ADULTO}`);
  await expect(page.getByText(/Etapa 2 de 4/)).toBeVisible();
  await page.getByLabel("Modalidade", { exact: true }).selectOption({ label: "Jiu-Jitsu" });
  await pick(page.getByLabel("Turma Principal"), "Jiu-Jitsu Adulto");
  await page.getByLabel("Plano", { exact: true }).selectOption({ label: "Jiu-Jitsu Livre" });
  await page.getByRole("button", { name: "Adicionar", exact: true }).click();
  await page.getByRole("button", { name: "Continuar" }).click();
  await expect(page.getByText(/Etapa 3 de 4/)).toBeVisible();
  await expect(page.getByRole("table").getByText("Taxa de Matrícula")).toBeVisible();
  await page.getByRole("button", { name: "Concluir Matrícula" }).click();

  const charges = page.getByRole("region", { name: "Registrar Pagamento Agora" });
  await expect(charges.getByText("Mensalidade: R$ 200,00")).toBeVisible();
  await expect(await page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")).toBe(true);
  await charges.getByRole("button", { name: "Registrar Pagamento" }).click();
  const dialog = page.getByRole("dialog", { name: "Registrar Pagamento" });
  await dialog.getByRole("radio", { name: "Dinheiro" }).check();
  await dialog.getByRole("button", { name: "Registrar Pagamento" }).click();
  await expect(dialog.getByText("Recibo Número 1")).toBeVisible();
  await expect(dialog.getByText(/Código de conferência: [A-Z0-9]{16}/)).toBeVisible();
  await dialog.getByRole("button", { name: "Fechar" }).first().click();
  await expect(charges.getByText(/Recibo nº 1/)).toBeVisible();
  await expect(charges.getByText("Taxa de matrícula: R$ 50,00")).toBeVisible();
});

// RN-MAT-24 (item 900, CA2, CA5, CA16, CA17): a pessoa nova sai em Modalidades, retoma pelo CPF e conclui; o aluno só existe ao concluir, e o duplo
// clique em "Continuar Matrícula" e "Concluir Matrícula" faz uma operação só. A tela abre dentro da moldura (RNF-56), a 360 px, sem violações no axe.
const CPF_NOVO = "24681357928";

for (const scheme of ["light", "dark"] as const) test(`@critical Pessoa nova sai em Modalidades, retoma pelo CPF e conclui (${scheme})`, async ({ page }) => {
  await page.emulateMedia({ colorScheme: scheme }); // o tema inicial segue o do sistema: axe nos dois temas
  await page.clock.install({ time: AGORA });
  await page.setViewportSize({ width: 360, height: 740 });
  await login(page);
  await call(page, "PUT", `/modalities/${JIU_JITSU}/activation`, { active: true });
  await call(page, "PUT", `/units/${CENTRO}/modalities/${JIU_JITSU}`, { offered: true });
  const exists = () => page.evaluate(async (c) => (await fetch(`/api/v1/students/lookup?cpf=${c}`)).status, CPF_NOVO);
  const noOverflow = async () => expect(await page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")).toBe(true);
  const violations = async () => {
    await page.addScriptTag({ path: axePath });
    return page.evaluate(async () => (await (globalThis as unknown as { axe: { run: () => Promise<{ violations: unknown[] }> } }).axe.run()).violations);
  };

  await open(page, "/alunos/nova-matricula");
  await expect(page.getByRole("banner")).toBeVisible();
  await page.getByLabel("CPF do Aluno").fill(CPF_NOVO);
  await expect(page.getByRole("status").filter({ hasText: "CPF Novo" })).toBeAttached();
  await page.getByLabel(/^Nome Completo/).fill("Aluna Nova Fictícia");
  await page.getByLabel(/^Data de Nascimento/).fill("1995-04-20");
  await page.getByLabel(/^E-mail/).fill("aluna.nova@ficticia.example");
  await page.getByLabel(/^Celular/).fill("21987654321");
  await page.getByRole("button", { name: "Adicionar Endereço" }).click();
  await page.getByLabel(/^CEP/).fill("01001000");
  await expect(page.getByLabel(/^Rua/)).not.toHaveValue("");
  await page.getByLabel(/^Número/).fill("10");
  await noOverflow();
  expect(await violations()).toEqual([]);
  await page.getByRole("button", { name: "Continuar", exact: true }).click();

  await expect(page.getByText(/Etapa 2 de 4/)).toBeVisible();
  await page.getByLabel("Modalidade", { exact: true }).selectOption({ label: "Jiu-Jitsu" });
  await pick(page.getByLabel("Turma Principal"), "Jiu-Jitsu Adulto");
  await page.getByLabel("Plano", { exact: true }).selectOption({ label: "Jiu-Jitsu Livre" });
  await noOverflow();
  expect(await violations()).toEqual([]);
  await expect.poll(async () => (await draftOf(page, CPF_NOVO))?.data.modalities?.[0]?.planId).toBe(PLANO_LIVRE);
  expect(await exists()).toBe(404);

  await open(page, "/alunos");
  await expect(page.getByRole("heading", { name: "Alunos", level: 1 })).toBeVisible();
  await open(page, "/alunos/nova-matricula");
  await page.getByLabel("CPF do Aluno").fill(CPF_NOVO);
  await page.getByRole("button", { name: "Continuar Matrícula" }).dblclick();
  await expect(page.getByText(/Etapa 2 de 4/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Alterar" })).toHaveCount(1);
  await page.getByRole("button", { name: "Continuar", exact: true }).click();
  await expect(page.getByText(/Etapa 3 de 4 · Resumo/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Termo de Matrícula" })).toBeVisible();
  await noOverflow();
  await page.mouse.move(0, 0); // o ponteiro fica sobre "Concluir Matrícula" depois do clique anterior; o axe mede o botão em repouso
  expect(await violations()).toEqual([]);
  await page.getByRole("button", { name: "Concluir Matrícula" }).dblclick();

  await expect(page.getByRole("heading", { name: /está matriculad/ })).toBeVisible();
  await noOverflow();
  expect(await violations()).toEqual([]);
  await expect.poll(() => draftOf(page, CPF_NOVO)).toBeNull();
  expect(await exists()).toBe(200);
  await page.getByRole("button", { name: "Abrir Ficha" }).click();
  await expect(page).toHaveURL(/\/alunos\/[0-9a-f-]+/);
});

// Issue 1292 (RN-ALU-01): o endereço é opcional. A 360 px, nos dois temas, o bloco aberto e limpo não trava, a matrícula conclui e não há selo.
for (const scheme of ["light", "dark"] as const) test(`@critical Matrícula sem endereço vai até o fim, sem cadastro incompleto (${scheme})`, async ({ page }) => {
  await page.emulateMedia({ colorScheme: scheme });
  await page.clock.install({ time: AGORA });
  await page.setViewportSize({ width: 360, height: 740 });
  await login(page);
  await call(page, "PUT", `/modalities/${JIU_JITSU}/activation`, { active: true });
  await call(page, "PUT", `/units/${CENTRO}/modalities/${JIU_JITSU}`, { offered: true });
  const noOverflow = async () => expect(await page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")).toBe(true);
  const violations = async () => {
    await page.addScriptTag({ path: axePath });
    return page.evaluate(async () => (await (globalThis as unknown as { axe: { run: () => Promise<{ violations: unknown[] }> } }).axe.run()).violations);
  };

  await open(page, "/alunos/nova-matricula");
  await expect(page.getByRole("banner")).toBeVisible();
  await page.getByLabel("CPF do Aluno").fill(CPF_NOVO);
  await expect(page.getByRole("status").filter({ hasText: "CPF Novo" })).toBeAttached();
  await page.getByLabel(/^Nome Completo/).fill("Aluna Sem Endereço Fictícia");
  await page.getByLabel(/^Data de Nascimento/).fill("1995-04-20");
  await page.getByLabel(/^E-mail/).fill("sem.endereco@ficticia.example");
  await page.getByLabel(/^Celular/).fill("21987654321");
  await expect(page.getByLabel(/^CEP/)).toHaveCount(0);
  await page.getByRole("button", { name: "Adicionar Endereço" }).click();
  await page.getByLabel(/^CEP/).fill("01001000");
  await expect(page.getByLabel(/^Rua/)).not.toHaveValue("");
  await noOverflow();
  expect(await violations()).toEqual([]);
  await page.getByRole("button", { name: "Limpar Endereço" }).click();
  await expect(page.getByLabel(/^CEP/)).toHaveValue("");
  await page.getByRole("button", { name: "Continuar", exact: true }).click();

  await expect(page.getByText(/Etapa 2 de 4/)).toBeVisible();
  await page.getByLabel("Modalidade", { exact: true }).selectOption({ label: "Jiu-Jitsu" });
  await pick(page.getByLabel("Turma Principal"), "Jiu-Jitsu Adulto");
  await page.getByLabel("Plano", { exact: true }).selectOption({ label: "Jiu-Jitsu Livre" });
  await page.getByRole("button", { name: "Adicionar", exact: true }).click();
  await page.getByRole("button", { name: "Continuar", exact: true }).click();
  await expect(page.getByText(/Etapa 3 de 4 · Resumo/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Termo de Matrícula" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Endereço" })).toHaveCount(0);
  await noOverflow();
  await page.mouse.move(0, 0);
  expect(await violations()).toEqual([]);
  await page.getByRole("button", { name: "Concluir Matrícula" }).click();

  await expect(page.getByRole("heading", { name: /está matriculad/ })).toBeVisible();
  await noOverflow();
  await page.getByRole("button", { name: "Abrir Ficha" }).click();
  await expect(page).toHaveURL(/\/alunos\/[0-9a-f-]+/);
  await expect(page.getByRole("heading", { name: "Aluna Sem Endereço Fictícia", level: 1 })).toBeVisible();
  await expect(page.getByText("Cadastro Incompleto")).toHaveCount(0);
  await noOverflow();
});

// CA16: o duplo clique em "Começar de Novo" apaga o rascunho uma vez e não cria nada.
test("@critical Começar de Novo apaga o rascunho uma vez só", async ({ page }) => {
  await login(page);
  const cpf = "11144477735";
  await call(page, "PUT", "/enrollment-drafts", { cpf, step: "MODALITIES", data: {} });
  let deletes = 0;
  page.on("request", (r) => (deletes += r.method() === "DELETE" && r.url().includes("/enrollment-drafts") ? 1 : 0));
  await open(page, "/alunos/nova-matricula");
  await page.getByLabel("CPF do Aluno").fill(cpf);
  await page.getByRole("button", { name: "Começar de Novo" }).dblclick();
  await expect(page.getByRole("button", { name: "Começar de Novo" })).toHaveCount(0);
  await expect(page.getByLabel(/^Nome Completo/)).toHaveValue("");
  expect(deletes).toBe(1);
  expect(await draftOf(page, cpf)).toBeNull();
});

// #1179 (RN-ALU-06): o Administrador do Centro matricula quem é de outra unidade; a ficha dele só abre depois de concluir.
for (const scheme of ["light", "dark"] as const) test(`@critical Administrador matricula aluno de outra unidade (${scheme})`, async ({ page }) => {
  await page.emulateMedia({ colorScheme: scheme });
  await page.clock.install({ time: AGORA });
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("varios@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.getByRole("button", { name: /Academia Alfa Gestão · Administrador/ }).click();
  await expect(page.getByRole("heading", { name: /Bem-vindo ao ctcore|^Olá/ })).toBeVisible();
  // Outra unidade e o aluno dela são do Coordenador; a conta volta a ser a do login da tela.
  await call(page, "POST", "/auth/login", { email: "ana@exemplo.com", password: "segredo123" });
  await call(page, "PUT", `/modalities/${JIU_JITSU}/activation`, { active: true });
  await call(page, "PUT", `/units/${CENTRO}/modalities/${JIU_JITSU}`, { offered: true });
  const unit = { id: await addUnit(page, "Unidade Oeste Fictícia") };
  const { id } = (await call(page, "POST", "/students", { registeredUnitId: unit.id, name: "Aluno do Oeste Fictício", birthDate: "1990-05-10", postalCode: "01001000", street: "Rua Fictícia", number: "1", district: "Centro", city: "Cidade", state: "SP", cpf: CPF_NOVO, email: "oeste@ficticia.example", phone: "11987654321" })) as { id: string };
  await call(page, "POST", "/auth/login", { email: "varios@exemplo.com", password: "segredo123" });
  await call(page, "PUT", "/auth/session/link", { linkId: "00000000-0000-0000-0000-000000000011" });
  const record = () => page.evaluate(async (s) => (await fetch(`/api/v1/students/${s}/record`)).status, id);
  const check = async () => {
    expect(await page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")).toBe(true);
    await page.mouse.move(0, 0); // o axe mede os botões em repouso
    await page.addScriptTag({ path: axePath });
    expect(await page.evaluate(async () => (await (globalThis as unknown as { axe: { run: () => Promise<{ violations: unknown[] }> } }).axe.run()).violations)).toEqual([]);
  };
  expect(await record()).toBe(404);

  await open(page, "/alunos/nova-matricula");
  await expect(page.getByRole("banner")).toBeVisible();
  await page.getByLabel("CPF do Aluno").fill(CPF_NOVO);
  await page.getByRole("button", { name: "É Este Aluno, Continuar" }).click();
  await expect(page.getByText(/Etapa 2 de 4/)).toBeVisible();
  await page.getByLabel("Modalidade", { exact: true }).selectOption({ label: "Jiu-Jitsu" });
  await pick(page.getByLabel("Turma Principal"), "Jiu-Jitsu Adulto");
  await page.getByLabel("Plano", { exact: true }).selectOption({ label: "Jiu-Jitsu Livre" });
  await check();
  await page.getByRole("button", { name: "Adicionar", exact: true }).click();
  await page.getByRole("button", { name: "Continuar", exact: true }).click();
  await expect(page.getByText(/Etapa 3 de 4 · Resumo/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Segunda Cobrança" })).toBeVisible();
  await expect(page.getByText("Rascunho não salvo")).toHaveCount(0);
  await check();
  expect(await record()).toBe(404);
  await page.getByRole("button", { name: "Concluir Matrícula" }).click();
  await expect(page.getByRole("heading", { name: /Aluno do Oeste Fictício está matriculado/i })).toBeVisible();
  await page.getByRole("button", { name: "Abrir Ficha" }).click();
  await expect(page).toHaveURL(new RegExp(`/alunos/${id}`));
  await expect(page.getByRole("tab", { name: "Resumo" })).toBeVisible();
});
