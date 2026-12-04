import { expect, test, type Locator, type Page } from "@playwright/test";

const CENTRO = "00000000-0000-0000-0000-000000000021";
const JIU_JITSU = "00000000-0000-0000-0000-000000000103";
const ANA = "00000000-0000-0000-0000-000000000501";
const ALUNO_MENOR = "00000000-0000-0000-0000-000000000702";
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

const schedule = (weekday: number) => [{ weekday, startsAt: "19:00", endsAt: "20:00" }];
const classBody = (unitId: string, name: string, weekday: number) => ({ unitId, name, modalityId: JIU_JITSU, ageRangeId: null, schedule: schedule(weekday), capacity: null, headTeacherId: ANA, assistantIds: [], groupLink: null });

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
  await call(page, "POST", "/classes", classBody(CENTRO, "Jiu-Jitsu Noite", 2));
  await call(page, "POST", "/classes", classBody(unit.id, "Jiu-Jitsu Leste", 4));
  await call(page, "POST", "/plans", { unitId: unit.id, modalityId: JIU_JITSU, name: "Jiu-Jitsu Leste Mensal", valueCents: 10000, weeklyFrequency: null, validOtherUnits: false });
  await call(page, "POST", `/students/${ALUNO_MENOR}/modalities`, {
    modalities: [{ unitId: CENTRO, modalityId: JIU_JITSU, primaryClassId: TURMA_ADULTO, otherClassIds: [], planId: PLANO_LIVRE }],
  });

  await open(page, `/alunos/${ALUNO_MENOR}`);
  // RNF-59 (issue 788): a ficha é tela na moldura; as janelas abrem sobre ela.
  const panel = page.getByRole("main");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(panel.getByText("Ativo", { exact: true })).toBeVisible();
  await expect(panel.getByText("Jiu-Jitsu Adulto · Unidade Centro")).toBeVisible();

  await panel.getByRole("tab", { name: "Matrícula" }).click();
  await panel.getByRole("button", { name: "Trocar turma" }).click();
  const classDialog = page.getByRole("dialog", { name: "Trocar turma" });
  await expect(classDialog.getByText(/A troca vale agora/)).toBeVisible();
  await pick(classDialog.getByLabel("Nova turma principal"), "Jiu-Jitsu Noite");
  await classDialog.getByRole("button", { name: "Trocar turma" }).click();
  await expect(classDialog).toHaveCount(0);
  await expect(panel.getByText("Jiu-Jitsu Noite")).toBeVisible();

  await panel.getByRole("button", { name: "Transferir" }).click();
  const transfer = page.getByRole("dialog", { name: "Transferir modalidade" });
  await transfer.getByLabel("Para").selectOption({ label: "Unidade Leste" });
  await pick(transfer.getByLabel(/^Turma principal na/), "Jiu-Jitsu Leste");
  await pick(transfer.getByLabel(/^Plano na/), "Jiu-Jitsu Leste Mensal");
  // RN-COB-01 (issue 651): sem escolha de dia; a janela mostra o dia da unidade nova.
  await expect(transfer.getByText("O vencimento passa a ser o dia 10, o dia de vencimento da Unidade Leste.")).toBeVisible();
  await transfer.getByLabel(/^Motivo/).selectOption("MOVED");
  await transfer.getByRole("button", { name: "Transferir" }).click();
  await expect(transfer).toHaveCount(0);
  await expect(panel.getByText("Unidade Leste")).toBeVisible();
  await expect(panel.getByText("Dia 10")).toBeVisible();
});

// RF-MAT-01 (#67): nova matrícula em cinco etapas, do aluno já cadastrado ao aluno ativo.
test("@critical Coordenador conclui a nova matrícula em cinco etapas", async ({ page }) => {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Bem-vindo ao ctcore" })).toBeVisible();

  await call(page, "PUT", `/modalities/${JIU_JITSU}/activation`, { active: true });
  await call(page, "PUT", `/units/${CENTRO}/modalities/${JIU_JITSU}`, { offered: true });

  // RF-MAT-02 (#68): turma de faixa Infantil (aluno adulto fora dela) e capacidade 1.
  const { items: faixas } = (await call(page, "GET", "/age-ranges")) as { items: { id: string; name: string }[] };
  await call(page, "POST", "/classes", { ...classBody(CENTRO, "Jiu-Jitsu Infantil", 5), ageRangeId: faixas.find((f) => f.name === "Infantil")!.id, capacity: 1 });

  // CA24: a 360 px nenhuma etapa estoura na horizontal.
  await page.setViewportSize({ width: 360, height: 740 });
  const noOverflow = async () => expect(await page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")).toBe(true);

  // #362: a barra superior também cabe logo na carga (unidades carregando) e depois de carregadas.
  await noOverflow();
  await open(page, "/alunos/nova-matricula");
  await noOverflow();
  await expect(page.getByText(/Etapa 1 de 5/)).toBeVisible();
  // Issue 788 (CA10): no celular, onde a trilha não aparece, a seta leva a Alunos.
  await expect(page.getByRole("banner").getByRole("link", { name: "Voltar", exact: true })).toHaveAttribute("href", "/alunos");
  await noOverflow();
  await expect(page.getByRole("status").filter({ hasText: "Carregando unidades..." })).toHaveCount(0);
  await noOverflow();
  await page.getByLabel("CPF do aluno").fill("52998224725");
  await page.locator("#conteudo").getByRole("button", { name: "Buscar", exact: true }).click();
  await expect(page.getByText("Matrícula nova")).toBeVisible();
  await page.getByRole("button", { name: "É este aluno, continuar" }).click();

  await expect(page.getByText(/Etapa 2 de 5/)).toBeVisible();
  await noOverflow();
  await page.getByLabel("Unidade", { exact: true }).selectOption({ label: "Unidade Centro" });
  await page.getByLabel("Modalidade", { exact: true }).selectOption({ label: "Jiu-Jitsu" });
  // CA5 e CA9 (#68): aviso de faixa etária sem bloquear e sem estourar a 360 px; trocar de turma remove o aviso.
  await page.getByLabel("Turma principal").selectOption({ label: "Jiu-Jitsu Infantil" });
  await expect(page.getByRole("alert").filter({ hasText: "fora da faixa" })).toBeVisible();
  await page.getByLabel("Plano", { exact: true }).selectOption({ label: "Jiu-Jitsu Livre" });
  await expect(page.getByRole("button", { name: "Continuar" })).toBeEnabled();
  await noOverflow();
  await page.getByLabel("Turma principal").selectOption({ label: "Jiu-Jitsu Adulto" });
  await expect(page.getByRole("alert").filter({ hasText: "fora da faixa" })).toHaveCount(0);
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

  await expect(page.getByText(/Etapa 3 de 5/)).toBeVisible();
  await noOverflow();
  await expect(page.getByText(/É o dia de vencimento da unidade/)).toBeVisible(); // RN-COB-01: sem escolha de dia
  await page.getByRole("button", { name: "Continuar" }).click();

  await expect(page.getByText(/Etapa 4 de 5/)).toBeVisible();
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
  await open(page, `/alunos/nova-matricula?aluno=${ALUNO_MENOR}`);
  await expect(page.getByText(/Etapa 2 de 5/)).toBeVisible();
  await page.getByLabel("Unidade", { exact: true }).selectOption({ label: "Unidade Centro" });
  await page.getByLabel("Modalidade", { exact: true }).selectOption({ label: "Jiu-Jitsu" });
  await page.getByLabel("Turma principal").selectOption({ label: "Jiu-Jitsu Adulto" });
  await page.getByLabel("Plano", { exact: true }).selectOption({ label: "Jiu-Jitsu Livre" });
  await page.getByRole("button", { name: "Continuar" }).click();
  await expect(page.getByText(/É o dia de vencimento da unidade/)).toBeVisible(); // RN-COB-01: sem escolha de dia
  await page.getByRole("button", { name: "Continuar" }).click();
  await expect(page.getByText(/Etapa 4 de 5/)).toBeVisible();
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
