import { expect, test, type Locator, type Page } from "@playwright/test";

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
  await expect(page.getByRole("heading", { name: "Bem-vindo ao ctcore" })).toBeVisible();
}

// Rascunho da matrícula do aluno no simulado (RN-MAT-24): a etapa guardada, ou nulo sem rascunho.
const draftOf = (page: Page, id: string) =>
  page.evaluate(async (s) => {
    const r = await fetch(`/api/v1/students/${s}/enrollment/draft`);
    return r.status === 200 ? ((await r.json()) as { step: string; data: { modalities?: { planId?: string }[] } }) : null;
  }, id);

const schedule = (weekday: number) => [{ weekday, startsAt: "19:00", endsAt: "20:00" }];
const classBody = (unitId: string, weekday: number) => ({ unitId, modalityId: JIU_JITSU, ageRangeId: null, schedule: schedule(weekday), capacity: 10, headTeacherId: ANA, assistantIds: [], groupLink: null });

// RN-MAT-01, 15, 20 (#63): matrícula feita pela API, troca de turma e transferência pela ficha do aluno.
test("@critical Coordenador troca a turma e transfere a modalidade pela ficha", async ({ page }) => {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Bem-vindo ao ctcore" })).toBeVisible();

  const { unit } = (await call(page, "POST", "/units", { name: "Unidade Leste" })) as { unit: { id: string } };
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
  await panel.getByRole("button", { name: "Trocar turma" }).click();
  const classDialog = page.getByRole("dialog", { name: "Trocar turma" });
  await expect(classDialog.getByText(/A troca vale agora/)).toBeVisible();
  await pick(classDialog.getByLabel("Nova turma principal"), "Jiu-Jitsu · Ter 19h");
  await classDialog.getByRole("button", { name: "Trocar turma" }).click();
  await expect(classDialog).toHaveCount(0);
  await expect(panel.getByText("Jiu-Jitsu · Ter 19h")).toBeVisible();

  await panel.getByRole("button", { name: "Transferir" }).click();
  const transfer = page.getByRole("dialog", { name: "Transferir modalidade" });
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
  await expect(page.getByRole("heading", { name: "Bem-vindo ao ctcore" })).toBeVisible();

  await call(page, "PUT", `/modalities/${JIU_JITSU}/activation`, { active: true });
  await call(page, "PUT", `/units/${CENTRO}/modalities/${JIU_JITSU}`, { offered: true });

  // RF-MAT-02 (#68): turma de faixa Infantil (aluno adulto fora dela) e capacidade 1.
  const { items: faixas } = (await call(page, "GET", "/age-ranges")) as { items: { id: string; name: string }[] };
  await call(page, "POST", "/classes", { ...classBody(CENTRO, 5), ageRangeId: faixas.find((f) => f.name === "Infantil")!.id, capacity: 1 });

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
  await expect(page.getByRole("status").filter({ hasText: "Carregando unidades..." })).toHaveCount(0);
  await noOverflow();
  // R1 (item 659): sem "Buscar"; o CPF completo é conferido sozinho.
  await expect(page.locator("#conteudo").getByRole("button", { name: "Buscar", exact: true })).toHaveCount(0);
  await page.getByLabel("CPF do aluno").fill(CPF_ADULTO);
  await expect(page.getByText("Matrícula nova")).toBeVisible();
  await page.getByRole("button", { name: "É este aluno, continuar" }).click();

  await expect(page.getByText(/Etapa 2 de 4/)).toBeVisible();
  await noOverflow();
  await page.getByLabel("Unidade", { exact: true }).selectOption({ label: "Unidade Centro" });
  await page.getByLabel("Modalidade", { exact: true }).selectOption({ label: "Jiu-Jitsu" });
  // CA7 (item 659, RN-MAT-23): o adulto vê a turma infantil desabilitada, com o motivo, e não pode escolhê-la; sem estourar a 360 px.
  const infantil = page.getByLabel("Turma principal").locator("option", { hasText: "Infantil" });
  await expect(infantil).toBeDisabled();
  await expect(infantil).toContainText("fora da faixa etária");
  await noOverflow();
  await pick(page.getByLabel("Turma principal"), "Jiu-Jitsu Adulto");
  await page.getByLabel("Plano", { exact: true }).selectOption({ label: "Jiu-Jitsu Livre" });
  // Issue 647: o benefício respeita os limites (percentual até 100, desconto até o valor do plano) e sai sem deixar rastro.
  await page.getByLabel("Benefício (opcional)").selectOption({ label: "Bolsa em porcentagem" });
  await page.getByLabel(/Porcentagem/).fill("999");
  await expect(page.getByLabel(/Porcentagem/)).toHaveValue("99");
  await page.getByLabel("Benefício (opcional)").selectOption({ label: "Desconto em valor" });
  await page.getByLabel("Valor do desconto").pressSequentially("20001");
  await expect(page.getByLabel("Valor do desconto")).toHaveValue("R$ 20,00");
  await page.getByLabel("Benefício (opcional)").selectOption({ label: "Nenhum" });
  await page.getByRole("button", { name: "Continuar" }).click();

  // CA14 (item 659): sem a etapa Vencimento, Continuar leva direto ao Resumo.
  await expect(page.getByText(/Etapa 3 de 4 · Resumo/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Termo de matrícula" })).toBeVisible();
  await expect(page.getByRole("table").getByText("R$ 200,00").first()).toBeVisible();
  await noOverflow();
  await page.getByRole("button", { name: "Concluir matrícula" }).click();

  await expect(page.getByRole("heading", { name: /está matriculado/ })).toBeVisible();
  await noOverflow();
  await expect(page.getByRole("button", { name: "Registrar pagamento", exact: true })).toBeEnabled();
  await page.getByRole("button", { name: "Abrir ficha de" }).click();
  await expect(page).toHaveURL(/\/alunos\/[0-9a-f-]+/);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("tab", { name: "Resumo" })).toBeVisible();
});

// RN-MAT-05, RN-MAT-06, RN-COB-16 (#71): a matrícula cria a mensalidade e a taxa; a etapa 5 registra o pagamento da primeira e mostra o recibo.
test("@critical Matrícula com primeira cobrança", async ({ page }) => {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Bem-vindo ao ctcore" })).toBeVisible();

  await call(page, "PUT", `/modalities/${JIU_JITSU}/activation`, { active: true });
  await call(page, "PUT", `/units/${CENTRO}/modalities/${JIU_JITSU}`, { offered: true });
  const unit = (await call(page, "GET", `/units/${CENTRO}`)) as { version: number; name: string; settings: Record<string, unknown> };
  await call(page, "PUT", `/units/${CENTRO}`, { name: unit.name, settings: { ...unit.settings, enrollmentFeeEnabled: true, enrollmentFeeCents: 5000 } }, String(unit.version));

  await page.setViewportSize({ width: 360, height: 740 });
  await open(page, `/alunos/nova-matricula?aluno=${ALUNO_ADULTO}`);
  await expect(page.getByText(/Etapa 2 de 4/)).toBeVisible();
  await page.getByLabel("Unidade", { exact: true }).selectOption({ label: "Unidade Centro" });
  await page.getByLabel("Modalidade", { exact: true }).selectOption({ label: "Jiu-Jitsu" });
  await pick(page.getByLabel("Turma principal"), "Jiu-Jitsu Adulto");
  await page.getByLabel("Plano", { exact: true }).selectOption({ label: "Jiu-Jitsu Livre" });
  await page.getByRole("button", { name: "Continuar" }).click();
  await expect(page.getByText(/Etapa 3 de 4/)).toBeVisible();
  await expect(page.getByRole("table").getByText("Taxa de matrícula")).toBeVisible();
  await page.getByRole("button", { name: "Concluir matrícula" }).click();

  const charges = page.getByRole("region", { name: "Registrar pagamento agora" });
  await expect(charges.getByText("Mensalidade: R$ 200,00")).toBeVisible();
  await expect(await page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")).toBe(true);
  await charges.getByRole("button", { name: "Registrar pagamento" }).click();
  const dialog = page.getByRole("dialog", { name: "Registrar pagamento" });
  await dialog.getByRole("radio", { name: "Dinheiro" }).check();
  await dialog.getByRole("button", { name: "Registrar pagamento" }).click();
  await expect(dialog.getByText("Recibo número 1")).toBeVisible();
  await expect(dialog.getByText(/Código de conferência: [A-Z0-9]{16}/)).toBeVisible();
  await dialog.getByRole("button", { name: "Fechar" }).first().click();
  await expect(charges.getByText(/Recibo nº 1/)).toBeVisible();
  await expect(charges.getByText("Taxa de matrícula: R$ 50,00")).toBeVisible();
});

// RN-MAT-24 (item 659, CA16): a matrícula interrompida em Modalidades, no Resumo e na etapa Aluno (aluno já cadastrado) volta na mesma etapa,
// com os mesmos dados, pela ficha (?aluno=) ou pela busca do CPF; concluir apaga o rascunho.
test("@critical Matrícula interrompida volta na mesma etapa, com os mesmos dados", async ({ page }) => {
  await page.clock.install({ time: AGORA });
  await page.setViewportSize({ width: 360, height: 740 });
  await login(page);
  await call(page, "PUT", `/modalities/${JIU_JITSU}/activation`, { active: true });
  await call(page, "PUT", `/units/${CENTRO}/modalities/${JIU_JITSU}`, { offered: true });
  const reopen = async () => {
    await open(page, "/alunos");
    await expect(page.getByRole("heading", { name: "Alunos", level: 1 })).toBeVisible();
    await open(page, `/alunos/nova-matricula?aluno=${ALUNO_ADULTO}`);
  };

  // Modalidades: a escolha é gravada 1 s depois da última mudança.
  await open(page, `/alunos/nova-matricula?aluno=${ALUNO_ADULTO}`);
  await expect(page.getByText(/Etapa 2 de 4/)).toBeVisible();
  await page.getByLabel("Unidade", { exact: true }).selectOption({ label: "Unidade Centro" });
  await page.getByLabel("Modalidade", { exact: true }).selectOption({ label: "Jiu-Jitsu" });
  await pick(page.getByLabel("Turma principal"), "Jiu-Jitsu Adulto");
  await page.getByLabel("Plano", { exact: true }).selectOption({ label: "Jiu-Jitsu Livre" });
  await expect.poll(async () => (await draftOf(page, ALUNO_ADULTO))?.data.modalities?.[0]?.planId).toBe(PLANO_LIVRE);
  await reopen();
  await expect(page.getByText(/Etapa 2 de 4/)).toBeVisible();
  await expect(page.getByLabel("Turma principal")).toHaveValue(TURMA_ADULTO);
  await expect(page.getByLabel("Plano", { exact: true })).toHaveValue(PLANO_LIVRE);

  // Resumo: retomado pela busca do CPF, com "Continuar matrícula".
  await page.getByRole("button", { name: "Continuar" }).click();
  await expect(page.getByText(/Etapa 3 de 4 · Resumo/)).toBeVisible();
  await expect.poll(async () => (await draftOf(page, ALUNO_ADULTO))?.step).toBe("SUMMARY");
  await open(page, "/alunos");
  await expect(page.getByRole("heading", { name: "Alunos", level: 1 })).toBeVisible();
  await open(page, "/alunos/nova-matricula");
  await page.getByLabel("CPF do aluno").fill(CPF_ADULTO);
  await page.getByRole("button", { name: "Continuar matrícula" }).click();
  await expect(page.getByText(/Etapa 3 de 4 · Resumo/)).toBeVisible();
  await expect(page.getByText(/Jiu-Jitsu Adulto/).first()).toBeVisible();

  // Aluno: voltou à etapa 1 com o aluno já cadastrado; reabre na etapa 1 com o cartão dele e segue com os mesmos dados.
  await page.getByRole("button", { name: "Voltar" }).click();
  await page.getByRole("button", { name: "Voltar" }).click();
  await expect(page.getByText(/Etapa 1 de 4/)).toBeVisible();
  await expect.poll(async () => (await draftOf(page, ALUNO_ADULTO))?.step).toBe("STUDENT");
  await reopen();
  await expect(page.getByText(/Etapa 1 de 4/)).toBeVisible();
  await expect(page.getByText("Aluno Adulto Fictício")).toBeVisible();
  await page.getByRole("button", { name: "É este aluno, continuar" }).click();
  await expect(page.getByText(/Etapa 2 de 4/)).toBeVisible();
  await expect(page.getByLabel("Turma principal")).toHaveValue(TURMA_ADULTO);
  await page.getByRole("button", { name: "Continuar" }).click();
  await page.getByRole("button", { name: "Concluir matrícula" }).click();
  await expect(page.getByRole("heading", { name: /está matriculado/ })).toBeVisible();
  await expect.poll(() => draftOf(page, ALUNO_ADULTO)).toBeNull();
});

// RF-MAT-01 (item 659, CA5): a foto escolhida no cadastro do aluno novo, cortada só com ampliação e arrastar, chega à ficha, sem o aviso de falha.
test("@critical Foto do aluno novo chega à ficha", async ({ page }) => {
  await page.clock.install({ time: AGORA });
  await page.setViewportSize({ width: 360, height: 740 });
  await login(page);
  await call(page, "PUT", `/modalities/${JIU_JITSU}/activation`, { active: true });
  await call(page, "PUT", `/units/${CENTRO}/modalities/${JIU_JITSU}`, { offered: true });
  await open(page, "/alunos/nova-matricula");
  await expect(page.getByText(/Etapa 1 de 4/)).toBeVisible();
  await page.getByLabel("CPF do aluno").fill("24681357928");
  await expect(page.getByRole("status").filter({ hasText: "CPF novo" })).toBeAttached();
  await page.getByLabel("Unidade de cadastro").selectOption({ label: "Unidade Centro" });
  await page.getByLabel("Nome completo").fill("Aluna Nova Fictícia");
  await page.getByLabel("Data de nascimento").fill("1995-04-20");
  await page.getByLabel("E-mail").fill("aluna.nova@ficticia.example");
  await page.getByLabel("Celular").fill("21987654321");
  await page.getByLabel("CEP").fill("01001000");
  await page.getByLabel("Rua").fill("Rua Fictícia");
  await page.getByLabel("Número").fill("10");
  await page.getByLabel("Bairro").fill("Centro");
  await page.getByLabel("Cidade").fill("Cidade Fictícia");
  await page.getByLabel("Estado").selectOption("SP");
  // PNG de 1 x 1 pixel, só para o corte.
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
  await page.getByLabel("Arquivo da foto").setInputFiles({ name: "foto.png", mimeType: "image/png", buffer: png });
  const crop = page.getByRole("dialog", { name: "Cortar a foto" });
  await expect(crop.getByLabel("Ampliação")).toBeVisible();
  await expect(crop.getByLabel("Posição horizontal")).toHaveCount(0);
  await expect(crop.getByLabel("Posição vertical")).toHaveCount(0);
  await crop.getByRole("button", { name: "Usar este corte" }).click();
  await expect(crop).toHaveCount(0);
  await page.getByRole("button", { name: "Continuar" }).click();
  await expect(page.getByText(/Etapa 2 de 4/)).toBeVisible();
  await expect(page.getByText(/a foto não foi enviada/)).toHaveCount(0);
  await page.getByLabel("Unidade", { exact: true }).selectOption({ label: "Unidade Centro" });
  await page.getByLabel("Modalidade", { exact: true }).selectOption({ label: "Jiu-Jitsu" });
  await pick(page.getByLabel("Turma principal"), "Jiu-Jitsu Adulto");
  await page.getByLabel("Plano", { exact: true }).selectOption({ label: "Jiu-Jitsu Livre" });
  await page.getByRole("button", { name: "Continuar" }).click();
  await page.getByRole("button", { name: "Concluir matrícula" }).click();
  await expect(page.getByRole("heading", { name: /está matriculad/ })).toBeVisible();
  await page.getByRole("button", { name: "Abrir ficha de" }).click();
  await expect(page).toHaveURL(/\/alunos\/[0-9a-f-]+/);
  await expect(page.getByRole("main").locator("img[src]").first()).toBeVisible();
});
