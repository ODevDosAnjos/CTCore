import { pickReason } from "@/test/reason";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { App } from "@/App";
import { ToastProvider } from "@/components/ui/toast";
import { PermissionsContext } from "@/features/permissions/usePermissions";
import { UnitScopeProvider } from "@/features/units/UnitScopeProvider";
import { EnrollmentWizardPage } from "./EnrollmentWizardPage";
import { SessionProvider } from "@/features/auth/SessionProvider";
import { mockPermissions } from "@/mocks/permissions";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { ThemeProvider } from "@/theme/ThemeProvider";

// FormData do jsdom não passa pelo fetch do Node (D8): o envio do comprovante é trocado por um duplo.
const upload = vi.hoisted(() => vi.fn());
vi.mock("./api", async (original) => ({ ...(await original<typeof import("./api")>()), uploadOriginProof: upload }));

const ADULT_CPF = "52998224725";
const NEW_CPF = "11144477735";
const ADULT_ID = "00000000-0000-0000-0000-000000000701";

// O simulado guarda a sessão do último login (os pedidos da tela passam pelos mesmos handlers do navegador).
const login = (email: string, linkId?: string) =>
  fetch("/api/v1/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password: "segredo123" }) }).then(() =>
    linkId ? fetch("/api/v1/auth/session/link", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ linkId }) }) : undefined,
  );

async function setup(role = "COORDINATOR", path = "/alunos/nova-matricula") {
  window.history.replaceState(null, "", path);
  if (role === "TEACHER") await login("varios@exemplo.com", "00000000-0000-0000-0000-000000000013");
  else await login("ana@exemplo.com");
  return render(
    <ThemeProvider>
      <MemoryRouter initialEntries={[path]}>
        <SessionProvider>
          <App />
        </SessionProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
}

const choose = async (user: ReturnType<typeof userEvent.setup>, label: RegExp | string, option: RegExp | string) =>
  user.selectOptions(await screen.findByLabelText(label), await screen.findByRole("option", { name: option }));

const offerJiuJitsu = () =>
  server.use(http.get("/api/v1/units/:id/modalities", () => HttpResponse.json({ canManage: true, items: [{ id: "00000000-0000-0000-0000-000000000103", name: "Jiu-Jitsu", offered: true }, { id: "00000000-0000-0000-0000-000000000104", name: "Judô", offered: false }] })));

// Etapa 2 do aluno adulto do simulado: Jiu-Jitsu no Centro.
async function fillModality(user: ReturnType<typeof userEvent.setup>, { add = true } = {}) {
  // O simulado começa sem modalidade ligada nas unidades: aqui o Centro oferece Jiu-Jitsu.
  offerJiuJitsu();
  await choose(user, "Modalidade", "Jiu-Jitsu");
  await choose(user, "Turma Principal", /^Jiu-Jitsu Adulto/);
  await choose(user, "Plano", /Jiu-Jitsu Livre/);
  if (add) await user.click(screen.getByRole("button", { name: /^Adicionar$/ }));
}

// Texto longo de uma vez (paste): digitar tecla a tecla estoura o tempo do teste sob carga.
const paste = async (user: ReturnType<typeof userEvent.setup>, field: HTMLElement, text: string) => {
  await user.click(field);
  await user.paste(text);
};

// RN-COB-01 (issue 651): não há dia a escolher; a etapa fica pronta quando a prévia mostra a primeira cobrança.
const firstChargeShown = () => screen.findByText(/\(primeiro mês\)/);

// Item 659: sem a etapa Vencimento, "Continuar" em Modalidades leva direto ao Resumo, com a primeira cobrança.
async function toSummary(user: ReturnType<typeof userEvent.setup>) {
  await setup("COORDINATOR", `/alunos/nova-matricula?aluno=${ADULT_ID}`);
  await fillModality(user);
  await user.click(screen.getByRole("button", { name: /^Continuar$/i }));
  await firstChargeShown();
}

describe("assistente Nova matrícula (RF-MAT-01, #67)", () => {
  beforeEach(() => upload.mockReset());

  it("CA18: a gestão vê o assistente na etapa 1; o Professor não", async () => {
    const first = await setup();
    expect(await screen.findByRole("heading", { name: /^Nova Matrícula$/i, level: 1 })).toBeInTheDocument();
    expect(screen.getByText(/Etapa 1 de 4/)).toBeInTheDocument();
    first.unmount();
    await setup("TEACHER");
    await waitFor(() => expect(screen.queryByRole("heading", { name: /^Nova Matrícula$/i, level: 1 })).toBeNull());
  });

  it("CA18: aberto pela ficha, o assistente já está no aluno, a partir da etapa 2", async () => {
    await setup("COORDINATOR", `/alunos/nova-matricula?aluno=${ADULT_ID}`);
    expect(await screen.findByText(/Etapa 2 de 4/)).toBeInTheDocument();
    expect(await screen.findByText(/não tem modalidade para este aluno/i)).toBeInTheDocument();
  });

  it("CA1 a CA3: migalha, sem subtítulo, passos e botões da moldura", async () => {
    const user = userEvent.setup();
    await setup();
    expect(await screen.findByRole("heading", { name: /^Nova Matrícula$/i })).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: /^Cancelar$/i })).toBeInTheDocument();
    expect(screen.queryByText(/o aluno fica Ativo ao concluir/i)).toBeNull();
    expect(within(screen.getByRole("navigation", { name: /^Você Está em$/i })).getByText("Nova Matrícula")).toHaveAttribute("aria-current", "page");
    // CA8 (issue 788): Pessoas › Alunos › Nova matrícula, com Alunos levando à lista.
    expect(within(screen.getByRole("navigation", { name: /^Você Está em$/i })).getByText("Pessoas")).toBeInTheDocument();
    expect(within(screen.getByRole("navigation", { name: /^Você Está em$/i })).getByRole("link", { name: /^Alunos$/i })).toHaveAttribute("href", "/alunos");
    expect(screen.getByRole("list", { name: /^Etapas$/i }).querySelectorAll("li")).toHaveLength(4);
    expect(screen.getByRole("list", { name: /^Etapas$/i })).not.toHaveTextContent("Vencimento");
    expect(screen.getByText("Etapa 1 de 4 · Aluno")).toBeInTheDocument();
    expect(screen.queryByText("Até Aqui")).toBeNull();
    expect(screen.getByRole("button", { name: /^Cancelar$/i })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^Cancelar$/i }));
    expect(await screen.findByRole("heading", { name: /^Alunos$/i, level: 1 })).toBeInTheDocument();
  });

  it("CA2 e CA13: não há Até aqui; Continuar leva direto ao Resumo (etapa 3 de 4)", async () => {
    const user = userEvent.setup();
    await setup("COORDINATOR", `/alunos/nova-matricula?aluno=${ADULT_ID}`);
    await fillModality(user);
    expect(screen.queryByText("Até Aqui")).toBeNull();
    await user.click(screen.getByRole("button", { name: /^Continuar$/i }));
    expect(await screen.findByText(/Etapa 3 de 4 · Resumo/)).toBeInTheDocument();
    await firstChargeShown();
    expect(screen.queryByText("Até Aqui")).toBeNull();
    expect(screen.getByRole("button", { name: /^Voltar$/i })).toBeEnabled();
    expect(await screen.findByRole("button", { name: /^Concluir Matrícula$/i })).toBeInTheDocument();
  });

  it("R18: o pedido de nova modalidade abre o assistente com unidade e modalidade preenchidas", async () => {
    server.use(http.get("/api/v1/units/:id/modalities", () => HttpResponse.json({ canManage: true, items: [{ id: "00000000-0000-0000-0000-000000000103", name: "Jiu-Jitsu", offered: true }] })));
    await setup("COORDINATOR", `/alunos/nova-matricula?aluno=${ADULT_ID}&unidade=00000000-0000-0000-0000-000000000021&modalidade=00000000-0000-0000-0000-000000000103`);
    expect(await screen.findByText(/Etapa 2 de 4/)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText("Modalidade")).toHaveValue("00000000-0000-0000-0000-000000000103"));
  });

  // #1179 (RN-ALU-06): para o Administrador, a ficha do aluno que treina em outra unidade é 404 até concluir.
  const outOfReach = () => server.use(...["", "/record", "/enrollment"].map((path) => http.get(`/api/v1/students/${ADULT_ID}${path}`, () => HttpResponse.json({}, { status: 404 }))));

  it.each([
    ["", false],
    [" (#1179 CA17: aluno de outra unidade, ficha em 404)", true],
  ])("#661 CA3 e CA5: embutido na janela, já no aluno e na etapa Modalidades, sem cabeçalho nem Voltar, e sai pelo onExit com o resultado%s", async (_n, hidden) => {
    const user = userEvent.setup();
    if (hidden) outOfReach();
    const exit = vi.fn();
    server.use(http.get("/api/v1/units/:id/modalities", () => HttpResponse.json({ canManage: true, items: [{ id: "00000000-0000-0000-0000-000000000103", name: "Jiu-Jitsu", offered: true }] })));
    await login("ana@exemplo.com");
    window.history.replaceState(null, "", "/operacao/pedidos");
    render(
      <ThemeProvider>
        <MemoryRouter initialEntries={["/operacao/pedidos"]}>
          <SessionProvider>
            <UnitScopeProvider>
              <ToastProvider>
                <PermissionsContext.Provider value={{ status: "ready", permissions: mockPermissions("COORDINATOR"), retry: () => undefined }}>
                  <EnrollmentWizardPage embedded={{ studentId: ADULT_ID, studentName: "Aluno Adulto Fictício", unitId: "00000000-0000-0000-0000-000000000021", modalityId: "00000000-0000-0000-0000-000000000103", onExit: exit }} />
                </PermissionsContext.Provider>
              </ToastProvider>
            </UnitScopeProvider>
          </SessionProvider>
        </MemoryRouter>
      </ThemeProvider>,
    );
    expect(await screen.findByText(/Etapa 2 de 4/)).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /^Nova Matrícula$/i, level: 1 })).toBeNull();
    await waitFor(() => expect(screen.getByLabelText("Modalidade")).toHaveValue("00000000-0000-0000-0000-000000000103"));
    expect(screen.getByRole("button", { name: /^Voltar$/i })).toBeDisabled();
    await choose(user, "Turma Principal", /^Jiu-Jitsu Adulto/);
    await choose(user, "Plano", /Jiu-Jitsu Livre/);
    await user.click(screen.getByRole("button", { name: /^Adicionar$/ }));
    await user.click(screen.getByRole("button", { name: /^Continuar$/i }));
    await firstChargeShown();
    await screen.findByRole("heading", { name: /^Termo de Matrícula$/i });
    await user.click(screen.getByRole("button", { name: /^Concluir Matrícula$/i }));
    await screen.findByRole("heading", { name: /está matriculado/ });
    await user.click(screen.getByRole("button", { name: /^Voltar aos Alunos$/i }));
    expect(exit).toHaveBeenCalledWith(expect.objectContaining({ charges: expect.any(Array) }));
    expect(window.location.pathname).toBe("/operacao/pedidos");
  });

  it("#1179 CA16: aluno de outra unidade achado pelo CPF chega ao Resumo e conclui, sem Rascunho não salvo", async () => {
    const user = userEvent.setup();
    outOfReach();
    offerJiuJitsu(); // antes de abrir: a etapa Modalidades aparece logo depois da confirmação
    await setup();
    await user.type(await screen.findByLabelText("CPF do Aluno"), ADULT_CPF);
    await user.click(await screen.findByRole("button", { name: /^É Este Aluno, Continuar$/i }));
    await fillModality(user);
    await new Promise((r) => setTimeout(r, 1200)); // a gravação do rascunho espera 1 s
    expect(screen.queryByText(/Rascunho não salvo/)).toBeNull();
    await user.click(screen.getByRole("button", { name: /^Continuar$/i }));
    await firstChargeShown();
    expect(screen.queryByText("529.982.247-25")).toBeNull();
    await user.click(screen.getByRole("button", { name: /^Concluir Matrícula$/i }));
    expect(await screen.findByRole("heading", { name: /Aluno Adulto Fictício está matriculado/i })).toBeInTheDocument();
  });

  it("#1179: modalidade que o aluno já tem só é recusada na conclusão, e volta a Modalidades com a mensagem", async () => {
    const user = userEvent.setup();
    outOfReach();
    offerJiuJitsu(); // antes de abrir: a etapa Modalidades aparece logo depois da confirmação
    await setup();
    await user.type(await screen.findByLabelText("CPF do Aluno"), ADULT_CPF);
    await user.click(await screen.findByRole("button", { name: /^É Este Aluno, Continuar$/i }));
    await fillModality(user);
    await user.click(screen.getByRole("button", { name: /^Continuar$/i }));
    await firstChargeShown();
    server.use(
      http.post("/api/v1/students/:id/enrollment/conclude", () =>
        HttpResponse.json({ code: "CONFLICT", message: "x", changed: false, fields: [{ field: "modalityId", message: "o aluno já tem esta modalidade ativa" }], traceId: "t" }, { status: 409 }),
      ),
    );
    await user.click(screen.getByRole("button", { name: /^Concluir Matrícula$/i }));
    expect(await screen.findByText("O aluno já tem esta modalidade ativa.")).toBeInTheDocument();
    expect(screen.getByText(/Etapa 2 de 4/)).toBeInTheDocument();
  });

  it("#1179 CA18: pela ficha (?aluno=), a ficha com 404 continua no estado de erro", async () => {
    outOfReach();
    await setup("COORDINATOR", `/alunos/nova-matricula?aluno=${ADULT_ID}`);
    expect(await screen.findByRole("button", { name: /^Tentar de Novo$/i })).toBeInTheDocument();
    expect(screen.queryByText(/Etapa 2 de 4/)).toBeNull();
  });

  it("CA19: CPF existente mostra só nome e foto, sem a situação, e pede confirmação; CPF novo mostra o cadastro", async () => {
    const user = userEvent.setup();
    await setup();
    await user.type(await screen.findByLabelText("CPF do Aluno"), ADULT_CPF);
    expect(screen.queryByRole("button", { name: /^Buscar$/i })).toBeNull();
    expect(await screen.findByText("Aluno Adulto Fictício")).toBeInTheDocument();
    expect(screen.getByText("Já Tem Cadastro na Academia")).toBeInTheDocument();
    expect(screen.queryByLabelText("Nome Completo")).toBeNull();
    await user.click(screen.getByRole("button", { name: /^É Este Aluno, Continuar$/i }));
    expect(await screen.findByText(/Etapa 2 de 4/)).toBeInTheDocument();
  });

  it("CA5 a CA7: aluno novo passa pelas quatro etapas e só é criado na conclusão; o CPF acha o rascunho", async () => {
    const user = userEvent.setup();
    const posted: string[] = [];
    server.events.on("request:start", ({ request }) => {
      if (request.method === "POST") posted.push(new URL(request.url).pathname);
    });
    const first = await setup();
    await user.type(await screen.findByLabelText("CPF do Aluno"), NEW_CPF);
    await screen.findByText("CPF Novo");
    await paste(user, screen.getByLabelText(/Nome completo/i), "Pessoa Nova");
    await user.type(screen.getByLabelText(/Data de nascimento/i), "1990-04-05");
    await paste(user, screen.getByLabelText(/^E-mail/), "nova@exemplo.example");
    await user.type(screen.getByLabelText(/Celular/), "21999990000");
    await user.click(await screen.findByRole("button", { name: "Adicionar Endereço" }));
    await user.type(screen.getByLabelText(/^CEP/), "01001000");
    const fill = async (label: RegExp, value: string) => {
      await user.clear(screen.getByLabelText(label));
      await paste(user, screen.getByLabelText(label), value);
    };
    await fill(/^Rua/, "Rua A");
    await fill(/^Número/, "10");
    await fill(/^Bairro/, "Centro");
    await fill(/^Cidade/, "Rio");
    await choose(user, /^Estado/, "RJ");
    await user.click(screen.getByRole("button", { name: /^Continuar$/i }));
    expect(await screen.findByText(/Etapa 2 de 4/)).toBeInTheDocument();
    await fillModality(user);
    const draft = () => fetch(`/api/v1/enrollment-drafts?cpf=${NEW_CPF}`).then((r) => (r.status === 200 ? r.json() : null));
    await waitFor(async () => expect((await draft())?.data.student.name).toBe("Pessoa Nova"), { timeout: 4000 });
    await waitFor(async () => expect((await draft())?.data.modalities[0].planId).toBeTruthy(), { timeout: 4000 });
    first.unmount();
    await setup();
    await user.type(await screen.findByLabelText("CPF do Aluno"), NEW_CPF);
    await user.click(await screen.findByRole("button", { name: /^Continuar matrícula$/i }));
    expect(await screen.findByText(/Etapa 2 de 4/)).toBeInTheDocument();
    await user.click(await screen.findByRole("button", { name: /^Continuar$/i }));
    await firstChargeShown();
    expect((await fetch(`/api/v1/students/lookup?cpf=${NEW_CPF}`)).status).toBe(404);
    await user.dblClick(screen.getByRole("button", { name: /^Concluir Matrícula$/i }));
    await screen.findByRole("heading", { name: /Pessoa Nova está matriculado/i });
    expect(posted.filter((p) => p.endsWith("/enrollments/conclude"))).toHaveLength(1);
    expect(posted).not.toContain("/api/v1/students");
    expect((await fetch(`/api/v1/students/lookup?cpf=${NEW_CPF}`)).status).toBe(200);
    expect(await draft()).toBeNull();
    server.events.removeAllListeners();
  });

  it("issue 1282: a turma não tem limite de alunos: nenhum aviso de lotação e Continuar segue", async () => {
    const user = userEvent.setup();
    await setup("COORDINATOR", `/alunos/nova-matricula?aluno=${ADULT_ID}`);
    await fillModality(user);
    expect(screen.queryByText(/a turma fica com|capacidade/i)).toBeNull();
    expect(screen.getByRole("button", { name: /^Continuar$/i })).toBeEnabled();
  });

  it("CA20: a 11ª modalidade não pode ser adicionada", async () => {
    await login("ana@exemplo.com");
    const draft = (i: number) => ({ key: `k${i}`, unitId: "00000000-0000-0000-0000-000000000021", modalityId: `m${i}`, primaryClassId: "c", otherClassIds: [], planId: "p", benefit: { on: false }, origin: { on: false } });
    await fetch("/api/v1/enrollment-drafts", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ cpf: ADULT_CPF, step: "MODALITIES", data: { modalities: Array.from({ length: 10 }, (_, i) => draft(i)), units: {} } }) });
    await setup("COORDINATOR", `/alunos/nova-matricula?aluno=${ADULT_ID}`);
    expect(await screen.findByRole("button", { name: /^Adicionar Modalidade$/i })).toBeDisabled();
    expect(screen.getByText("O aluno pode ter no máximo 10 modalidades ativas.")).toBeInTheDocument();
    await new Promise((r) => setTimeout(r, 200)); // a gravação do rascunho em voo termina antes do reset do simulado
  });

  it("CA20: sem unidade e modalidade escolhidas não avança; sem modalidade oferecida diz o que fazer", async () => {
    await setup("COORDINATOR", `/alunos/nova-matricula?aluno=${ADULT_ID}`);
    expect(await screen.findByRole("button", { name: /^Continuar$/i })).toBeDisabled();
    expect(await screen.findByText(/não tem modalidade para este aluno/i)).toBeInTheDocument();
  });

  it("CA20: com exigência de comprovante, a graduação de origem só avança com o arquivo enviado", async () => {
    const user = userEvent.setup();
    upload.mockResolvedValue({ proofKey: "origin-proof-x.pdf" });
    server.use(
      http.get("/api/v1/modalities/:id/graduation", () =>
        HttpResponse.json({ enabled: true, requireOriginProof: true, canManage: false, levels: [{ id: "lv1", name: "Azul", maxDegree: 4 }] }),
      ),
    );
    await setup("COORDINATOR", `/alunos/nova-matricula?aluno=${ADULT_ID}`);
    await fillModality(user, { add: false });
    const next = screen.getByRole("button", { name: /^Adicionar$/ });
    expect(next).toBeEnabled();
    await choose(user, "Graduação de Origem", "Azul");
    // CA13 (RNF-50): o comprovante pendente só é acusado ao tentar avançar
    expect(screen.queryByText("Envie o comprovante para continuar.")).toBeNull();
    expect(next).toBeEnabled();
    await user.click(next);
    expect(screen.getByText("Envie o comprovante para continuar.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Continuar$/i })).toBeDisabled();
    expect(screen.queryByText(/Etapa 3 de 4/)).toBeNull();
    const grupo = screen.getByRole("group", { name: /^Grau$/i });
    expect(within(grupo).getByText("Nenhum")).toBeInTheDocument();
    for (let i = 0; i < 5; i++) await user.click(within(grupo).getByRole("button", { name: /^Aumentar grau$/i }));
    expect(within(grupo).getByText("4º grau")).toBeInTheDocument();
    expect(within(grupo).getByRole("button", { name: /^Aumentar grau$/i })).toBeDisabled();
    await user.upload(screen.getByLabelText("Comprovante da Graduação (Obrigatório)"), new File(["x"], "faixa.pdf", { type: "application/pdf" }));
    expect(await screen.findByText("faixa.pdf")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Trocar$/i })).toBeInTheDocument();
    expect(screen.queryByText("Envie o comprovante para continuar.")).toBeNull();
    expect(next).toBeEnabled();
  });

  it("CA20: modalidade sem graduação não mostra o bloco de origem", async () => {
    const user = userEvent.setup();
    server.use(http.get("/api/v1/modalities/:id/graduation", () => HttpResponse.json({ enabled: false, requireOriginProof: false, canManage: false, levels: [] })));
    await setup("COORDINATOR", `/alunos/nova-matricula?aluno=${ADULT_ID}`);
    await fillModality(user, { add: false });
    expect(screen.queryByText("Graduação de Origem")).toBeNull();
  });

  it("#651 CA13 e CA15 (item 659): o Resumo mostra a segunda cobrança calculada, sem escolha de dia", async () => {
    const user = userEvent.setup();
    await toSummary(user);
    expect(screen.queryByRole("radiogroup", { name: /^Dia de vencimento$/i })).toBeNull();
    expect(await screen.findByText(/^Vence em \d{2}\/\d{2}\/\d{4}, no valor de/)).toBeInTheDocument();
    expect(screen.getByText(/^Vence todo dia \d{1,2}\.$/)).toBeInTheDocument();
    expect(screen.queryByLabelText("Data da segunda cobrança")).toBeNull();
  });

  it("CA21: unidade com taxa mostra o valor e a isenção exige o motivo; sem taxa não mostra nada", async () => {
    const user = userEvent.setup();
    server.use(
      http.get("/api/v1/units/:id", ({ params }) =>
        params.id === "current" ? undefined : HttpResponse.json({ id: params.id, name: "Centro", settings: { enrollmentFeeEnabled: true, enrollmentFeeCents: 5000 } }),
      ),
    );
    await toSummary(user);
    // a prévia do simulado usa a configuração dele (sem taxa) e recusaria a isenção: daqui em diante ela responde como a unidade que cobra
    server.use(http.post("/api/v1/students/:id/enrollment/preview", () => HttpResponse.json({ modalities: [], units: [], openDebt: { count: 0, totalCents: 0 }, ageWarnings: [], forecast: { count: 0, totalCents: 0, charges: [] } })));
    expect(await screen.findByText(/cobra R\$ 50,00\. Isenção pede motivo\./)).toBeInTheDocument();
    await user.click(screen.getByRole("switch", { name: /^Isentar a Taxa de Matrícula$/i }));
    await pickReason(user, screen, "OTHER", undefined, /Motivo da Isenção/);
    expect(screen.getByRole("button", { name: /^Concluir Matrícula$/i })).toBeDisabled(); // "Outro" sem texto não conclui (CA15)
    await pickReason(user, screen, "OTHER", "bolsa da turma", /Motivo da Isenção/);
    // RN-MAT-26: o botão volta quando chega a prévia do que está na tela
    await waitFor(() => expect(screen.getByRole("button", { name: /^Concluir Matrícula$/i })).toBeEnabled());
  });

  it("CA21: sem taxa na unidade, nada de taxa", async () => {
    const user = userEvent.setup();
    await toSummary(user);
    expect(screen.queryByText(/cobra R\$/)).toBeNull();
    expect(screen.queryByRole("switch", { name: /^Isentar a Taxa de Matrícula$/i })).toBeNull();
  });

  it("CA22 e CA23: resumo, conclusão com botão desabilitado durante o envio, etapa 5 e volta para a ficha", async () => {
    const user = userEvent.setup();
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    const real = await fetch("/api/v1/auth/session").catch(() => null);
    void real;
    await toSummary(user);
    expect(await screen.findByRole("heading", { name: /^Termo de Matrícula$/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /^Modalidade$/i })).toBeInTheDocument();
    server.use(
      http.post("/api/v1/students/:id/enrollment/conclude", async () => {
        await gate;
        return HttpResponse.json(
          {
            enrollment: { id: "e1", status: "ACTIVE", enrolledAt: "2026-10-21T12:00:00Z", reopenedAt: null, modalities: [] },
            summary: { modalities: [], units: [], openDebt: { count: 0, totalCents: 0 }, ageWarnings: [], forecast: { count: 0, totalCents: 0, charges: [] } },
            termPending: true,
            inviteStatus: "MINOR",
            charges: [],
          },
          { status: 201 },
        );
      }),
    );
    const conclude = screen.getByRole("button", { name: /^Concluir Matrícula$/i });
    await user.click(conclude);
    expect(conclude).toBeDisabled();
    release();
    expect(await screen.findByRole("heading", { name: /está matriculado/ })).toBeInTheDocument();
    expect(screen.getByText(/Sem convite: o aluno é menor/)).toBeInTheDocument();
    expect(screen.getAllByText("Nenhuma cobrança foi criada: o valor final é zero.").length).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: /^Registrar pagamento$/i })).toBeNull();
    await user.click(screen.getByRole("button", { name: /^Voltar aos Alunos$/i }));
    await waitFor(() => expect(screen.queryByRole("heading", { name: /está matriculado/ })).toBeNull());
  });

  it("CA28: a etapa 5 lista as cobranças, registra o pagamento no balcão e mostra número e código do recibo", async () => {
    const user = userEvent.setup();
    await login("ana@exemplo.com");
    const version = String((await (await fetch("/api/v1/units/00000000-0000-0000-0000-000000000021")).json()).version);
    const put = await fetch("/api/v1/units/00000000-0000-0000-0000-000000000021", {
      method: "PUT",
      headers: { "Content-Type": "application/json", "If-Match": version },
      body: JSON.stringify({
        name: "Unidade Centro",
        settings: {
          dueDay: 10,
          enrollmentFeeEnabled: true,
          enrollmentFeeCents: 5000,
          pixKey: null,
          reminders: {
            before: { enabled: true, days: 3 },
            due: { enabled: true },
            afterFirst: { enabled: true, days: 3 },
            afterSecond: { enabled: true, days: 10 },
          },
          remindersEnabled: true,
          remindersHour: 9,
          teacherPermissions: { announcements: true, agendaEdit: false, studentContacts: true, trialClasses: true, studentRecord: true },
          directoryEnabled: true,
          trialLinkEnabled: true,
          selfRegistrationLinkEnabled: true,
          trialLimit: 2,
          portalRequests: { classChange: true, newModality: true, planChange: true },
          onlineMethods: { pix: true, creditCard: true, debitCard: true, bankSlip: true },
          pixKeyFallbackEnabled: true,
        },
      }),
    });
    expect(put.status).toBe(200);
    await toSummary(user);
    await screen.findByRole("heading", { name: /^Termo de Matrícula$/i });
    await user.click(screen.getByRole("button", { name: /^Concluir Matrícula$/i }));
    expect(await screen.findByRole("heading", { name: /está matriculado/ })).toBeInTheDocument();
    const card = within(await screen.findByRole("region", { name: /^Registrar Pagamento Agora$/i }));
    expect(card.getByText(/Mensalidade: R\$ 200,00/)).toBeInTheDocument();
    expect(await axeViolations(document.body)).toEqual([]);
    await user.click(await card.findByRole("button", { name: /^Registrar Pagamento$/i }));
    const dialog = within(await screen.findByRole("dialog", { name: /^Registrar Pagamento$/i }));
    await user.click(dialog.getByRole("radio", { name: /^Pix na Chave da Academia$/i }));
    await user.click(dialog.getByRole("button", { name: /^Registrar pagamento$/i }));
    expect(await dialog.findByText("Recibo Número 1")).toBeInTheDocument();
    const code = dialog.getByText(/Código de conferência: /).textContent!.split(": ")[1];
    expect(code).toHaveLength(16);
    await user.click(dialog.getAllByRole("button", { name: /^Fechar$/i })[0]);
    expect(await screen.findByText(/Recibo nº 1/)).toBeInTheDocument();
    expect(screen.getByText(/Taxa de matrícula: R\$ 50,00/i)).toBeInTheDocument();
    expect((await fetch(`/api/v1/public/receipts/${code}`)).status).toBe(200);
  });

  it("CA28: erro 409 aparece na janela e mantém o botão; Professor sem COLLECTIONS não vê o botão", async () => {
    const user = userEvent.setup();
    await toSummary(user);
    await screen.findByRole("heading", { name: /^Termo de Matrícula$/i });
    await user.click(screen.getByRole("button", { name: /^Concluir Matrícula$/i }));
    await user.click(await screen.findByRole("button", { name: /^Registrar Pagamento$/i }));
    server.use(http.post("/api/v1/charges/:id/payments", () => HttpResponse.json({ code: "CHARGE_NOT_PAYABLE", message: "x", changed: false, fields: [], traceId: "t" }, { status: 409 })));
    const dlg = within(await screen.findByRole("dialog", { name: /^Registrar Pagamento$/i }));
    await user.click(dlg.getByRole("button", { name: /^Registrar pagamento$/i }));
    expect(await screen.findByText(/não pode receber pagamento/)).toBeInTheDocument();
    expect(dlg.getByRole("button", { name: /^Registrar pagamento$/i })).toBeEnabled();
    server.use(http.post("/api/v1/charges/:id/payments", () => HttpResponse.json({ code: "INTERNAL_ERROR", message: "x", changed: false, fields: [], traceId: "t" }, { status: 500 })));
    await user.click(dlg.getByRole("button", { name: /^Registrar pagamento$/i }));
    expect(await screen.findByText(/nada foi salvo/)).toBeInTheDocument();
  });

  it("CA28: sem COLLECTIONS completo a etapa 5 mostra a mensagem e nenhum botão de pagamento", async () => {
    const user = userEvent.setup();
    // As permissões são lidas uma vez pela moldura (RNF-43): a troca vale antes de abrir a tela.
    server.use(http.get("/api/v1/permissions", () => HttpResponse.json({ permissions: { ...mockPermissions("COORDINATOR"), COLLECTIONS: "NONE" } })));
    await toSummary(user);
    await screen.findByRole("heading", { name: /^Termo de Matrícula$/i });
    await user.click(screen.getByRole("button", { name: /^Concluir Matrícula$/i }));
    expect(await screen.findByText(/Sem permissão para registrar pagamentos/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Registrar pagamento$/i })).toBeNull();
  });

  it("CA29: o resumo mostra o débito anterior e a taxa que não será cobrada", async () => {
    const user = userEvent.setup();
    await setup("COORDINATOR", `/alunos/nova-matricula?aluno=${ADULT_ID}`);
    await fillModality(user);
    server.use(
      http.post("/api/v1/students/:id/enrollment/preview", () =>
        HttpResponse.json({
          modalities: [{ unitId: "u", modalityId: "m", planId: "p", planName: "Livre", planCents: 20000, discountCents: 0, monthlyCents: 20000, firstCents: 20000, proratedDays: 0, nextDueOn: "2026-11-10" }],
          units: [{ unitId: "u", unitName: "Centro", dueDay: 5, firstDueOn: "2026-10-21", toleranceDays: 5, feeCents: 0, feeExempt: false, feeExemptReason: null, firstChargeCents: 20000, secondDueOn: "2026-11-05", secondChargeCents: 20000 }],
          openDebt: { count: 2, totalCents: 25000 },
          ageWarnings: [],
          forecast: { count: 1, totalCents: 20000, charges: [] },
        }),
      ),
    );
    await user.click(screen.getByRole("button", { name: /^Continuar$/i }));
    expect(await screen.findByText("Débito anterior: 2 cobranças em aberto, R$ 250,00")).toBeInTheDocument();
    expect(screen.queryByText("Taxa de Matrícula")).toBeNull();
  });

  it("CA22: erro 422 volta à etapa do campo com a mensagem e preserva o que foi digitado", async () => {
    const user = userEvent.setup();
    await toSummary(user);
    await screen.findByRole("heading", { name: /^Termo de Matrícula$/i });
    server.use(
      http.post("/api/v1/students/:id/enrollment/conclude", () =>
        HttpResponse.json({ code: "UNPROCESSABLE", message: "x", changed: false, fields: [{ field: "units", message: "unidade recusada pelo servidor" }], traceId: "t" }, { status: 422 }),
      ),
    );
    await user.click(screen.getByRole("button", { name: /^Concluir Matrícula$/i }));
    expect(await screen.findByText("Unidade recusada pelo servidor.")).toBeInTheDocument();
    expect(screen.getByText(/Etapa 3 de 4/)).toBeInTheDocument();
    expect(await firstChargeShown()).toBeInTheDocument();
  });

  it.each([
    ["planId", "plano recusado pelo servidor", "Plano recusado pelo servidor."],
    ["origin.proofKey", "comprovante recusado pelo servidor", "Comprovante recusado pelo servidor."],
  ])("CA22: recusa em %s volta a Modalidades com a mensagem, mesmo com os cartões fechados", async (field, message, shown) => {
    const user = userEvent.setup();
    await toSummary(user);
    await screen.findByRole("heading", { name: /^Termo de Matrícula$/i });
    server.use(
      http.post("/api/v1/students/:id/enrollment/conclude", () =>
        HttpResponse.json({ code: "UNPROCESSABLE", message: "x", changed: false, fields: [{ field, message }], traceId: "t" }, { status: 422 }),
      ),
    );
    await user.click(screen.getByRole("button", { name: /^Concluir Matrícula$/i }));
    expect(await screen.findByText(shown)).toBeInTheDocument();
    expect(screen.getByText(/Etapa 2 de 4/)).toBeInTheDocument();
  });

  it("R2 (issue 900): Continuar matrícula de pessoa nova salva na etapa Aluno abre o formulário com os dados", async () => {
    const user = userEvent.setup();
    await setup();
    await fetch("/api/v1/enrollment-drafts", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ cpf: NEW_CPF, step: "STUDENT", data: { student: { name: "Pessoa Nova", email: "nova@exemplo.example" }, modalities: [], units: {} } }),
    });
    await user.type(await screen.findByLabelText("CPF do Aluno"), NEW_CPF);
    await user.click(await screen.findByRole("button", { name: /^Continuar matrícula$/i }));
    expect(await screen.findByLabelText(/Nome completo/i)).toHaveValue("Pessoa Nova");
    expect(screen.queryByRole("button", { name: /^Continuar matrícula$/i })).toBeNull();
    expect(screen.getByText(/Etapa 1 de 4/)).toBeInTheDocument();
  });

  it("CA22: erro de rede mostra o estado de erro com Tentar de novo", async () => {
    const user = userEvent.setup();
    await toSummary(user);
    await screen.findByRole("heading", { name: /^Termo de Matrícula$/i });
    server.use(http.post("/api/v1/students/:id/enrollment/conclude", () => HttpResponse.error()));
    await user.click(screen.getByRole("button", { name: /^Concluir Matrícula$/i }));
    expect(await screen.findByRole("button", { name: /^Tentar de Novo$/i })).toBeInTheDocument();
  });

  it("CA24: carregando e erro da etapa 2", async () => {
    server.use(http.get("/api/v1/students/:id/enrollment", () => HttpResponse.json({}, { status: 500 })));
    await setup("COORDINATOR", `/alunos/nova-matricula?aluno=${ADULT_ID}`);
    expect(await screen.findByRole("button", { name: /^Tentar de Novo$/i })).toBeInTheDocument();
  });

  it("CA24: sem permissão na etapa 2", async () => {
    server.use(http.get("/api/v1/students/:id/enrollment", () => HttpResponse.json({}, { status: 403 })));
    await setup("COORDINATOR", `/alunos/nova-matricula?aluno=${ADULT_ID}`);
    expect(await screen.findByText("Você Não Tem Acesso")).toBeInTheDocument();
  });

  it("item 659: aberto pela ficha (?aluno=), a ficha com 403 mostra sem permissão e com erro mostra Tentar de novo", async () => {
    server.use(http.get("/api/v1/students/:id/record", () => HttpResponse.json({}, { status: 403 })));
    const first = await setup("COORDINATOR", `/alunos/nova-matricula?aluno=${ADULT_ID}`);
    expect(await screen.findByText("Você Não Tem Acesso")).toBeInTheDocument();
    first.unmount();
    server.use(http.get("/api/v1/students/:id/record", () => HttpResponse.json({}, { status: 500 })));
    await setup("COORDINATOR", `/alunos/nova-matricula?aluno=${ADULT_ID}`);
    expect(await screen.findByRole("button", { name: /^Tentar de Novo$/i })).toBeInTheDocument();
  });

  // RN-MAT-24 (item 659, CA16): o rascunho fica no servidor (simulado); reabrir a matrícula do aluno volta na mesma etapa, com os mesmos dados.
  const savedDraft = () => fetch(`/api/v1/enrollment-drafts?cpf=${ADULT_CPF}`).then((r) => (r.status === 200 ? r.json() : null));

  it("CA16 (item 659): interrompida no Resumo, a matrícula reabre pela ficha no Resumo, com a modalidade guardada", async () => {
    const user = userEvent.setup();
    const first = await setup("COORDINATOR", `/alunos/nova-matricula?aluno=${ADULT_ID}`);
    await fillModality(user);
    await user.click(screen.getByRole("button", { name: /^Continuar$/i }));
    await firstChargeShown();
    await waitFor(async () => expect((await savedDraft())?.step).toBe("SUMMARY"));
    first.unmount();
    await setup("COORDINATOR", `/alunos/nova-matricula?aluno=${ADULT_ID}`);
    expect(await screen.findByText(/Etapa 3 de 4 · Resumo/)).toBeInTheDocument();
    expect(await screen.findByText(/Jiu-Jitsu Adulto/)).toBeInTheDocument();
    await firstChargeShown();
  });

  it("CA16 (item 659): interrompida em Modalidades, reabre em Modalidades com a turma escolhida (gravada 1 s depois da mudança)", async () => {
    const user = userEvent.setup();
    const first = await setup("COORDINATOR", `/alunos/nova-matricula?aluno=${ADULT_ID}`);
    await fillModality(user);
    await waitFor(async () => expect((await savedDraft())?.data.modalities[0].planId).toBeTruthy(), { timeout: 4000 });
    first.unmount();
    await setup("COORDINATOR", `/alunos/nova-matricula?aluno=${ADULT_ID}`);
    expect(await screen.findByText(/Etapa 2 de 4/)).toBeInTheDocument();
    expect(await screen.findByText(/Jiu-Jitsu Adulto/)).toBeInTheDocument();
  });

  it("#1281: o rascunho reaberto pede a confirmação da faixa etária de novo, mesmo guardado com a marca", async () => {
    const CLASS = "00000000-0000-0000-0000-000000000601";
    const kids = { id: CLASS, name: "Jiu-Jitsu Adulto", ageRange: { name: "Infantil", minAge: 4, maxAge: 12 } };
    server.use(http.get("/api/v1/classes", () => HttpResponse.json({ items: [kids], total: 1, page: 0, size: 100 })));
    offerJiuJitsu();
    await login("ana@exemplo.com");
    const modality = {
      key: "m1", unitId: "00000000-0000-0000-0000-000000000021", modalityId: "00000000-0000-0000-0000-000000000103", primaryClassId: CLASS, otherClassIds: [], planId: "00000000-0000-0000-0000-000000000602",
      benefit: { on: false, type: "PERCENT", percent: "", amount: null, reason: { code: "", text: "" }, validUntil: "" },
      origin: { on: false, levelId: "", degree: "0", achievedOn: "", proofKey: "", proofName: "", proofRequired: false },
      // idade qualquer: o que se prova é que a marca guardada é descartada ao reabrir
      ageConfirmations: [{ classId: CLASS, studentAge: 36, minAge: 4, maxAge: 12 }],
    };
    await fetch("/api/v1/enrollment-drafts", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ cpf: ADULT_CPF, step: "MODALITIES", data: { modalities: [modality], units: {} } }) });
    await setup("COORDINATOR", `/alunos/nova-matricula?aluno=${ADULT_ID}`);
    expect(await screen.findByText(/^Fora da faixa etária da turma: \d+ anos, faixa 4 a 12$/)).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Confirmo a entrada fora da faixa etária" })).not.toBeChecked();
    expect(screen.getByRole("button", { name: /^Continuar$/i })).toBeDisabled();
  });

  it("#1281: recusa da conclusão por faixa etária fica no Resumo e pede a prévia de novo, com a marca", async () => {
    const user = userEvent.setup();
    const CLASS = "00000000-0000-0000-0000-000000000601";
    await toSummary(user);
    const warning = { classId: CLASS, studentAge: 10, minAge: 13, maxAge: 17 };
    let previews = 0;
    server.use(
      http.post("/api/v1/students/:id/enrollment/preview", () => {
        previews++;
        return HttpResponse.json({
          modalities: [{ unitId: "00000000-0000-0000-0000-000000000021", modalityId: "00000000-0000-0000-0000-000000000103", planId: "00000000-0000-0000-0000-000000000602", planName: "Jiu-Jitsu Livre", planCents: 20000, discountCents: 0, monthlyCents: 20000, firstCents: 20000, proratedDays: 0, nextDueOn: "2026-11-10" }],
          units: [{ unitId: "00000000-0000-0000-0000-000000000021", unitName: "Unidade Centro", dueDay: 10, firstDueOn: "2026-10-08", toleranceDays: 5, feeCents: 0, feeExempt: false, feeExemptReason: null, feeExemptReasonText: null, firstChargeCents: 20000, secondDueOn: "2026-11-10", secondChargeCents: 20000 }],
          openDebt: { count: 0, totalCents: 0 },
          ageWarnings: [warning],
          forecast: { count: 1, totalCents: 20000, charges: [] },
        });
      }),
      http.post("/api/v1/students/:id/enrollment/conclude", () =>
        HttpResponse.json({ code: "AGE_RANGE_NOT_CONFIRMED", message: "x", changed: false, fields: [{ field: "primaryClassId", message: "Fora da faixa etária da turma: 10 anos, faixa 13 a 17" }], traceId: "t" }, { status: 409 }),
      ),
    );
    await user.click(screen.getByRole("button", { name: /^Concluir Matrícula$/i }));
    expect(await screen.findByText("Fora da faixa etária da turma: 10 anos, faixa 13 a 17")).toBeInTheDocument();
    expect(screen.getByText(/Etapa 3 de 4 · Resumo/)).toBeInTheDocument();
    expect(previews).toBe(1);
    // o assistente recebe o aviso do Resumo logo depois de ele aparecer
    await waitFor(() => expect(screen.getByRole("button", { name: /^Concluir Matrícula$/i })).toBeDisabled());
    await user.click(screen.getByRole("checkbox", { name: "Confirmo a entrada fora da faixa etária" }));
    await waitFor(() => expect(screen.getByRole("button", { name: /^Concluir Matrícula$/i })).toBeEnabled());
  });

  it("CA2 e CA16 (item 659): pela busca do CPF, Continuar matrícula volta no Resumo; Começar de novo apaga o rascunho e abre Modalidades vazia", async () => {
    const user = userEvent.setup();
    await setup();
    await fetch("/api/v1/enrollment-drafts", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ cpf: ADULT_CPF, step: "SUMMARY", data: { modalities: [], units: {} } }),
    });
    await user.type(await screen.findByLabelText("CPF do Aluno"), ADULT_CPF);
    await user.click(await screen.findByRole("button", { name: /^Continuar matrícula$/i }));
    expect(await screen.findByText(/Etapa 3 de 4 · Resumo/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^Voltar$/i }));
    await user.click(screen.getByRole("button", { name: /^Voltar$/i }));
    expect(await screen.findByText(/Etapa 1 de 4/)).toBeInTheDocument();
    await user.click(await screen.findByRole("button", { name: /^Começar de novo$/i }));
    expect(await screen.findByText(/Etapa 2 de 4/)).toBeInTheDocument();
    await waitFor(async () => expect((await savedDraft())?.step).toBe("MODALITIES"));
  });

  it("CA16 (item 659): aluno já ativo que ganha modalidade nova não guarda rascunho nem mostra Rascunho não salvo", async () => {
    await login("ana@exemplo.com");
    const done = await fetch(`/api/v1/students/${ADULT_ID}/modalities`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ modalities: [{ unitId: "00000000-0000-0000-0000-000000000021", modalityId: "00000000-0000-0000-0000-000000000103", primaryClassId: "00000000-0000-0000-0000-000000000601", planId: "00000000-0000-0000-0000-000000000602" }] }),
    });
    expect(done.status).toBe(201);
    await setup("COORDINATOR", `/alunos/nova-matricula?aluno=${ADULT_ID}`);
    expect(await screen.findByText(/Etapa 2 de 4/)).toBeInTheDocument();
    await screen.findByText(/não tem modalidade para este aluno/i);
    await new Promise((r) => setTimeout(r, 1200));
    expect(await savedDraft()).toBeNull();
    expect(screen.queryByText(/Rascunho não salvo/)).toBeNull();
  });

  it("CA18: a lista de alunos oferece Nova matrícula", async () => {
    await setup("COORDINATOR", "/alunos");
    expect(await screen.findByRole("link", { name: /^Nova Matrícula$/i })).toHaveAttribute("href", "/alunos/nova-matricula");
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("CA24: a 360 px não tem violações no axe nas quatro etapas no tema %s", async (_n, dark) => {
    const user = userEvent.setup();
    setDevicePrefersDark(dark);
    window.innerWidth = 360;
    const first = await setup();
    await screen.findByLabelText("CPF do Aluno");
    expect(await axeViolations(first.container)).toEqual([]);
    first.unmount();
    const second = await setup("COORDINATOR", `/alunos/nova-matricula?aluno=${ADULT_ID}`);
    await fillModality(user);
    expect(await axeViolations(second.container)).toEqual([]);
    await user.click(screen.getByRole("button", { name: /^Continuar$/i }));
    await firstChargeShown();
    await screen.findByRole("heading", { name: /^Termo de Matrícula$/i });
    expect(await axeViolations(second.container)).toEqual([]);
    await user.click(screen.getByRole("button", { name: /^Concluir Matrícula$/i }));
    await screen.findByRole("heading", { name: /está matriculado/ });
    expect(await axeViolations(second.container)).toEqual([]);
  });

  it("RN-MAT-26: \"Já treina aqui\" conclui sem cobrar nada agora, com o número confirmado; a recusa 409 pede a prévia de novo e avisa", async () => {
    const user = userEvent.setup();
    const sent: Record<string, unknown>[] = [];
    await toSummary(user);
    await user.click(screen.getByRole("switch", { name: "Já Treina Aqui" }));
    const conclude = screen.getByRole("button", { name: /^Concluir Matrícula$/ });
    expect(conclude).toBeDisabled();
    const date = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);
    fireEvent.change(screen.getByLabelText(/^Próximo Vencimento/), { target: { value: date } });
    await waitFor(() => expect(conclude).toBeEnabled());
    expect(screen.getByText(/^Vai nascer 1 cobrança, total/)).toBeInTheDocument();
    server.use(
      http.post("/api/v1/students/:id/enrollment/conclude", async ({ request }) => {
        sent.push((await request.json()) as Record<string, unknown>);
        return HttpResponse.json({ code: "CHARGES_NOT_CONFIRMED", message: "As cobranças mudaram.", fields: [{ field: "confirmedCharges", message: "confira de novo" }] }, { status: 409 });
      }),
    );
    await user.click(conclude);
    expect(await screen.findByText(/As cobranças que vão nascer mudaram/)).toBeInTheDocument();
    expect(screen.getByText(/Etapa 3 de 4 · Resumo/)).toBeInTheDocument();
    expect(sent[0]).toMatchObject({ alreadyTraining: true, nextDueOn: date, confirmedCharges: { count: 1, totalCents: expect.any(Number) } });
    expect(await screen.findByRole("switch", { name: "Já Treina Aqui" })).toBeChecked();
    expect(screen.getByLabelText(/^Próximo Vencimento/)).toHaveValue(date);

    server.resetHandlers();
    offerJiuJitsu();
    await waitFor(() => expect(screen.getByRole("button", { name: /^Concluir Matrícula$/ })).toBeEnabled());
    await user.click(screen.getByRole("button", { name: /^Concluir Matrícula$/ }));
    expect(await screen.findByRole("heading", { name: /está matriculado/ })).toBeInTheDocument();
    expect(screen.getByText(/^Nada a pagar agora\. A primeira mensalidade, de/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Registrar Pagamento$/i })).toBeNull();
    expect(await axeViolations(document.body)).toEqual([]);
  });
});
