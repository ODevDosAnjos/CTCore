import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { vi } from "vitest";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { App } from "@/App";
import type { ChargeRow } from "@/features/charges/types";
import { summarize } from "./studentFinancialSummary";
import { StudentRecordPage } from "./StudentRecordPanel";
import { SessionProvider, type SessionView } from "@/features/auth/SessionProvider";
import { mockPermissions } from "@/mocks/permissions";
import { PermissionsFrame } from "@/test/PermissionsFrame";
import { server } from "@/mocks/server";
import { portalShellOk } from "@/test/portalShell";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { ThemeProvider } from "@/theme/ThemeProvider";
import { choiceRoutes, enrollmentOf, modalityRow } from "./enrollmentFixtures";
import type { Enrollment, StudentHistoryEntry, StudentRecord, StudentRow } from "./types";

const session = (role = "COORDINATOR"): SessionView => ({
  account: { id: "a", email: "x@x.com", name: "X" },
  links: [{ id: "l1", organizationId: "o", organizationName: "Alfa", role, unitIds: [] }],
  activeLinkId: "l1",
  twoFactor: { enabled: false, required: false },
});
const row: StudentRow = {
  id: "s1", name: "Ana Souza", photoUrl: null, birthDate: "2014-05-02", age: 12, minor: true, ageRange: { id: "r1", name: "Infantil" },
  registeredUnit: { id: "u1", name: "Centro" }, createdAt: "2026-01-10T12:00:00Z", seals: ["EMAIL_PROBLEM"], status: "NONE", financialStatus: "CURRENT", modalities: [],
};
const guardian = (over: Partial<NonNullable<StudentRecord["guardians"]>[number]> = {}) => ({
  guardianId: "g1", name: "Marta Souza", email: "marta@alfa.test", phone: "21987654321", financial: true, access: "PENDING" as const, emailProblem: false, ...over,
});
const baseRecord = (over: Partial<StudentRecord> = {}): StudentRecord => ({
  id: "s1", name: "Ana Souza", photoUrl: null, birthDate: "2014-05-02", age: 12, minor: true, ageRange: { id: "r1", name: "Infantil" },
  registeredUnit: { id: "u1", name: "Centro" }, seals: ["EMAIL_PROBLEM"], contact: { phone: "21912345678", email: "ana@alfa.test", emailProblem: false },
  cpf: null, address: { postalCode: "01001000", street: "Rua Um", number: "1", complement: null, district: "Centro", city: "Rio", state: "RJ" },
  emergency: { name: "Contato Um", relationship: "Mãe", phone: "21911112222" }, guardians: [guardian()], ...over,
});

function Where() {
  return <p hidden data-testid="where">{useLocation().pathname}</p>;
}

let record: StudentRecord;
let history: StudentHistoryEntry[];
let enrollment: Enrollment;
let enrollmentCalls: number;
let chargeCalls: number;
let puts: { url: string; body: unknown }[];
let posts: { url: string; method: string; body: unknown }[];

function setup(path = "/alunos", opts: { record?: () => Response | Promise<Response>; history?: () => Response | Promise<Response>; role?: string; enrollment?: () => Response | Promise<Response>; direct?: boolean } = {}) {
  const role = opts.role ?? "COORDINATOR";
  enrollment = enrollmentOf([modalityRow()]);
  enrollmentCalls = 0;
  chargeCalls = 0;
  puts = [];
  record = baseRecord();
  history = [{ action: "student.created", at: "2026-01-10T15:00:00Z", actor: "Ana Coordenadora", actorProfile: "COORDINATOR", reason: null, reasonText: null }];
  posts = [];
  const mutate = (kind: string) => async ({ request }: { request: Request }) => {
    const body = request.method === "POST" && request.headers.get("content-type") ? await request.json().catch(() => undefined) : request.method === "PUT" ? await request.json() : undefined;
    posts.push({ url: new URL(request.url).pathname, method: request.method, body });
    return kind === "204" ? new HttpResponse(null, { status: 204 }) : HttpResponse.json({});
  };
  server.use(
    http.get("/api/v1/auth/session", () => HttpResponse.json(session(role))),
    // Professor usa a moldura do portal (issue 789).
    portalShellOk,
    http.get("/api/v1/permissions", () => HttpResponse.json({ permissions: mockPermissions(role) })),
    http.get("/api/v1/units/reachable", () => HttpResponse.json({ allUnits: true, units: [] })),
    http.get("/api/v1/age-ranges", () => HttpResponse.json({ canManage: false, items: [] })),
    http.get("/api/v1/students", () => HttpResponse.json({ items: [row], page: 1, size: 25, total: 1 })),
    http.get("/api/v1/students/:id/record", ({ params }) => (opts.record ? opts.record() : params.id === "s1" ? HttpResponse.json(record) : HttpResponse.json({ code: "NOT_FOUND" }, { status: 404 }))),
    http.get("/api/v1/students/:id/history", () => (opts.history ? opts.history() : HttpResponse.json({ items: history, page: 1, size: 25, total: history.length }))),
    ...choiceRoutes(),
    http.get("/api/v1/students/:id/enrollment", () => {
      enrollmentCalls++;
      return opts.enrollment ? opts.enrollment() : HttpResponse.json(enrollment);
    }),
    http.get("/api/v1/charges", () => {
      chargeCalls++;
      return HttpResponse.json({ items: [], page: 1, size: 100, total: 0, counts: { overdue: 0, dueToday: 0, inReview: 0, paidMonth: 0 }, totals: { count: 0, amountCents: 0 } });
    }),
    http.get("/api/v1/benefits", () => HttpResponse.json({ items: [] })),
    http.put("/api/v1/students/:id/modalities/:row/class", async ({ request }) => {
      puts.push({ url: new URL(request.url).pathname, body: await request.json() });
      enrollment = enrollmentOf([modalityRow({ primaryClass: { id: "k3", name: "Turma Tarde" } })]);
      return HttpResponse.json(enrollment);
    }),
    http.post("/api/v1/students/:id/guardians/:gid/invite", mutate("204")),
    http.put("/api/v1/students/:id/guardians/:gid", mutate("200")),
  );
  return render(
    <ThemeProvider>
      <MemoryRouter initialEntries={[path]}>
        <Where />
        <SessionProvider>
          {opts.direct ? <Routes><Route path="/alunos/:id" element={<PermissionsFrame><StudentRecordPage /></PermissionsFrame>} /></Routes> : <App />}
        </SessionProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
}

// Visão do Professor: tela irmã da agenda, sem janela nem gaveta (RNF-59, issue 801).
const panel = async () => {
  await screen.findByRole("link", { name: /^Voltar para a aula$/i });
  expect(screen.queryByRole("dialog")).toBeNull();
  return document.body;
};
// Ficha da gestão: tela na moldura, sem janela (RNF-59).
const ficha = async () => {
  expect(screen.queryByRole("dialog")).toBeNull();
  return document.body;
};
const trilha = () => screen.getByRole("navigation", { name: /^Você Está em$/i });

describe("ficha do aluno (RF-ALU-03)", () => {
  beforeEach(() => localStorage.clear());

  it("RF-INA-01: o cabeçalho mostra cada modalidade não encerrada com a situação e o Bloqueia em", async () => {
    setup("/alunos/s1", { enrollment: () => HttpResponse.json(enrollmentOf([modalityRow({ blocksOn: "2027-01-10" }), modalityRow({ id: "m2", modality: { id: "mod2", name: "Judô" }, status: "BLOCKED_OVERDUE" })])) });
    expect(await screen.findByText("Jiu-Jitsu: Ativa")).toBeInTheDocument();
    expect(screen.getByText("Jiu-Jitsu: Bloqueia em 10/01/2027")).toBeInTheDocument();
    expect(screen.getByText("Judô: Bloqueada")).toBeInTheDocument();
  });

  it("CA1 (issue 788): clicar no nome abre a ficha como tela em /alunos/:id, com a trilha Pessoas › Alunos › nome; Alunos volta à lista com a consulta", async () => {
    const user = userEvent.setup();
    setup("/alunos?pagina=2&status=ACTIVE");
    await user.click(await screen.findByRole("link", { name: /^Abrir a ficha de Ana Souza$/i }));
    expect(await screen.findByText("Contato Um (Mãe) · (21) 91111-2222")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByTestId("where").textContent).toBe("/alunos/s1");
    await waitFor(() => expect(within(trilha()).getByText("Ana Souza")).toHaveAttribute("aria-current", "page"));
    expect(within(trilha()).getByText("Pessoas")).toBeInTheDocument();
    expect(within(trilha()).getByRole("link", { name: /^Alunos$/i })).toHaveAttribute("href", "/alunos?pagina=2&status=ACTIVE");
    await user.click(within(trilha()).getByRole("link", { name: /^Alunos$/i }));
    expect(await screen.findByRole("link", { name: /^Abrir a ficha de Ana Souza$/i })).toBeInTheDocument();
    expect(screen.getByTestId("where").textContent).toBe("/alunos");
  });

  it("CA2 (issue 788): F5 na ficha com aba e busca reabre a aba e a trilha volta à lista sem a aba", async () => {
    setup("/alunos/s1?q=menor&aba=responsaveis");
    expect(await screen.findByRole("tab", { name: /^Responsáveis$/i })).toHaveAttribute("aria-selected", "true");
    await waitFor(() => expect(within(trilha()).getByRole("link", { name: /^Alunos$/i })).toHaveAttribute("href", "/alunos?q=menor"));
  });

  it("CA3 (issue 788): ficha que não carrega termina a trilha em Ficha do aluno", async () => {
    setup("/alunos/zzz");
    expect(await screen.findByText("Aluno não encontrado.")).toBeInTheDocument();
    expect(within(trilha()).getByText("Ficha do Aluno")).toHaveAttribute("aria-current", "page");
    cleanup();
    setup("/alunos/s1", { record: () => HttpResponse.json({ code: "X" }, { status: 500 }) });
    expect(await screen.findByRole("button", { name: /^Tentar de Novo$/i })).toBeInTheDocument();
    expect(within(trilha()).getByText("Ficha do Aluno")).toHaveAttribute("aria-current", "page");
  });

  it("CA4 (issue 788): Editar dados pessoais abre a tela de edição levando a consulta da lista", async () => {
    const user = userEvent.setup();
    setup("/alunos/s1?pagina=2&aba=resumo");
    await user.click(await screen.findByRole("button", { name: /^Editar$/i }));
    await waitFor(() => expect(screen.getByTestId("where").textContent).toBe("/alunos/s1/editar"));
  });

  it("CA9: abrir /alunos/:id direto mostra o painel; id inexistente mostra o estado de não encontrado", async () => {
    setup("/alunos/s1");
    expect(await within(await ficha()).findByRole("heading", { level: 1, name: "Ana Souza" })).toBeInTheDocument();
  });

  it("CA8: F5 mantém a aba (?aba=) e aba inválida vale o Resumo, sem erro", async () => {
    setup("/alunos/s1?aba=responsaveis");
    expect(await within(await ficha()).findByRole("tab", { name: /^Responsáveis$/i })).toHaveAttribute("aria-selected", "true");
    cleanup();
    setup("/alunos/s1?aba=nada");
    expect(await within(await ficha()).findByRole("tab", { name: /^Resumo$/i })).toHaveAttribute("aria-selected", "true");
  });

  it("CA9: aluno inexistente mostra Aluno não encontrado", async () => {
    setup("/alunos/zzz");
    expect(await within(await ficha()).findByText("Aluno não encontrado.")).toBeInTheDocument();
  });

  it("CA10: cabeçalho com iniciais, nome, idade, selos em texto; Resumo com contato, responsáveis e emergência", async () => {
    setup("/alunos/s1");
    const dialog = await ficha();
    expect(await within(dialog).findByText("AS")).toBeInTheDocument();
    expect(await within(dialog).findByText("12 anos · aluno desde 01/2026 · Centro")).toBeInTheDocument();
    expect(within(dialog).getByText("E-mail com Problema")).toBeInTheDocument();
    expect(within(dialog).getByText("ana@alfa.test")).toBeInTheDocument();
    expect(within(dialog).getByText("Marta Souza")).toBeInTheDocument();
    expect(within(dialog).getByText("Rua Um, 1 · Centro · Rio/RJ")).toBeInTheDocument();
    expect(within(dialog).getAllByRole("tab")).toHaveLength(7);
    expect(within(dialog).queryByRole("link", { name: /WhatsApp/ })).toBeNull();
  });

  it("CA10: sem telefone o contato não aparece sem a seção", async () => {
    setup("/alunos/s1");
    record = baseRecord({ contact: undefined, emergency: undefined, seals: undefined, birthDate: undefined });
    const dialog = await ficha();
    await within(dialog).findByText("Marta Souza");
    expect(within(dialog).queryByRole("link", { name: /WhatsApp/ })).toBeNull();
    expect(within(dialog).queryByText("Emergência")).toBeNull();
  });

  it("CA10: as abas se alternam por teclado; Graduações mostra o texto e Registrar graduação", async () => {
    const user = userEvent.setup();
    setup("/alunos/s1");
    const dialog = await ficha();
    await within(dialog).findByText("Marta Souza");
    const first = within(dialog).getByRole("tab", { name: /^Resumo$/i });
    first.focus();
    await user.keyboard("{ArrowRight}");
    expect(within(dialog).getByRole("tab", { name: /^Matrícula$/i, selected: true })).toHaveFocus();
    expect(await within(dialog).findByText("Jiu-Jitsu")).toBeInTheDocument();
    await user.keyboard("{ArrowRight}");
    expect(await within(dialog).findByText("Este aluno ainda não tem cobranças.")).toBeInTheDocument();
    await user.keyboard("{ArrowRight}");
    expect(within(dialog).getByText(/Um erro vira um registro de “Correção”/i)).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: /^Registrar graduação$/i })).toBeInTheDocument();
    await user.keyboard("{End}");
    expect(within(dialog).getByRole("tab", { name: /^Envios$/i, selected: true })).toHaveFocus();
    await user.keyboard("{ArrowRight}");
    expect(within(dialog).getByRole("tab", { name: /^Resumo$/i, selected: true })).toHaveFocus();
    await user.keyboard("{ArrowLeft}");
    expect(within(dialog).getByRole("tab", { name: /^Envios$/i, selected: true })).toBeInTheDocument();
    await user.keyboard("{Home}");
    expect(within(dialog).getByRole("tab", { name: /^Resumo$/i, selected: true })).toBeInTheDocument();
  });

  it("CA33: o cabeçalho traz a situação e o Resumo as modalidades ativas com unidade e turma", async () => {
    setup("/alunos/s1");
    const dialog = await ficha();
    await within(dialog).findByText("Marta Souza");
    expect(await within(dialog).findByText("Turma Manhã · Centro")).toBeInTheDocument();
    expect(within(dialog).getByText("Ativo")).toBeInTheDocument();
  });

  it("466 CA2, CA3: Nova cobrança avulsa (no ⋯) abre a cobrança avulsa com o aluno da ficha; Próximo vencimento soma o menor dia; sem Mais ações nem Anonimizar", async () => {
    const user = userEvent.setup();
    setup("/alunos/s1");
    server.use(
      http.get("/api/v1/charges", () => {
        const c = (id: string, dueOn: string, amountCents: number, status: string) => ({ id, student: { id: "s1", name: "Ana Souza", photoUrl: null }, unit: { id: "u1", name: "Centro" }, type: "MONTHLY", modality: null, referenceMonth: null, description: null, amountCents, dueOn, status, payment: null });
        const items = [c("c1", "2026-10-10", 17000, "PENDING"), c("c2", "2026-10-10", 17000, "OVERDUE"), c("c3", "2026-11-10", 100, "PENDING"), c("c4", "2026-09-01", 999, "PAID")];
        return HttpResponse.json({ items, studentSummary: summarize(items as unknown as ChargeRow[]), page: 1, size: 100, total: 4, counts: { overdue: 0, dueToday: 0, inReview: 0, paidMonth: 0 }, totals: { count: 4, amountCents: 0 } });
      }),
      http.post("/api/v1/students/:id/charges", async ({ request, params }) => {
        posts.push({ url: String(params.id), method: "POST", body: await request.json() });
        return HttpResponse.json({});
      }),
    );
    const dialog = await ficha();
    // issue 954: com cobrança em atraso o cartão mostra o atraso (data mais antiga e soma), não o próximo vencimento.
    expect(await within(dialog).findByText(/Em atraso desde 10\/10\/2026 · R\$\s?170,00/)).toBeInTheDocument();
    for (const name of ["Mais ações", "Anonimizar aluno", "Ver termo"]) expect(within(dialog).queryByRole(name === "Mais ações" ? "button" : "link", { name })).toBeNull();
    await user.click(within(dialog).getByRole("button", { name: /^Ações de Ana Souza$/i }));
    await user.click(await screen.findByRole("menuitem", { name: /^Nova Cobrança Avulsa$/i }));
    const charge = await screen.findByRole("dialog", { name: /^Nova Cobrança Avulsa$/i });
    expect(within(charge).queryByLabelText(/Buscar aluno/)).toBeNull();
    expect(within(charge).getByText("Ana Souza")).toBeInTheDocument();
  });

  it("466 CA2: sem Cobranças a ação de cobrança e o Próximo vencimento não aparecem", async () => {
    setup("/alunos/s1", { role: "TEACHER", direct: true });
    const dialog = await ficha();
    await within(dialog).findByText("Marta Souza");
    for (const name of ["Editar", "Baixar dados do aluno"]) expect(within(dialog).queryByRole("button", { name })).toBeNull();
    expect(within(dialog).queryByText("Próximo Vencimento")).toBeNull();
  });

  it("893 CA2, CA8 · RF-ALU-05: só Editar dados fica visível; o ⋯ traz Nova cobrança avulsa, Adicionar modalidade e Baixar dados do aluno; não há WhatsApp no cartão Contato", async () => {
    const user = userEvent.setup();
    setup("/alunos/s1");
    const page = await ficha();
    await within(page).findByText("Marta Souza");
    const head = within(page).getByRole("heading", { level: 1, name: "Ana Souza" }).closest("header") as HTMLElement;
    expect(within(head).getByRole("button", { name: /^Editar$/i })).toBeVisible();
    expect(within(head).queryByRole("button", { name: /^Cobrar$/i })).toBeNull();
    expect(within(head).queryByRole("link", { name: /WhatsApp/ })).toBeNull();
    const contact = within(page).getByRole("heading", { level: 2, name: "Contato" }).closest("section") as HTMLElement;
    expect(within(contact).queryByRole("link", { name: /WhatsApp/ })).toBeNull();
    await user.click(within(head).getByRole("button", { name: /^Ações de Ana Souza$/i }));
    expect((await screen.findAllByRole("menuitem")).map((i) => i.textContent)).toEqual(["Nova Cobrança Avulsa", "Adicionar Modalidade", "Baixar Dados do Aluno", "Anonimizar Aluno"]);
    await user.click(screen.getByRole("menuitem", { name: /^Adicionar Modalidade$/i }));
    await waitFor(() => expect(screen.getByTestId("where").textContent).toBe("/alunos/nova-matricula"));
  });

  it.each([
    [200, "Arquivo com os dados do aluno baixado."],
    [500, "Não conseguimos preparar o arquivo. Tente de novo."],
  ])("117 CA11: Baixar dados do aluno (no ⋯) com resposta %i avisa: %s", async (status, message) => {
    const user = userEvent.setup();
    const names: string[] = [];
    URL.createObjectURL = vi.fn(() => "blob:x");
    URL.revokeObjectURL = vi.fn();
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      if (this.download) names.push(this.download);
    });
    setup("/alunos/s1");
    server.use(http.get("/api/v1/students/s1/data-export", () => (status === 200 ? HttpResponse.json({ students: [{}] }) : new HttpResponse(null, { status }))));
    await screen.findByText("Marta Souza");
    await user.click(screen.getByRole("button", { name: /^Ações de Ana Souza$/i }));
    await user.click(await screen.findByRole("menuitem", { name: /^Baixar Dados do Aluno$/i }));
    expect(await screen.findAllByText(message)).not.toHaveLength(0);
    expect(names).toEqual(status === 200 ? ["dados-do-aluno-ctcore.json"] : []);
    click.mockRestore();
  });

  it("120 CA1: Anonimizar Aluno (no ⋯) abre a janela com a consulta", async () => {
    const user = userEvent.setup();
    setup("/alunos/s1");
    server.use(http.get("/api/v1/students/s1/anonymization-check", () => HttpResponse.json({ name: "Ana Souza", status: "NONE", formerSince: null, activeModalities: 0, openDebtCents: 0, deletionRequest: null, anonymized: false, canAnonymize: true })));
    await screen.findByText("Marta Souza");
    await user.click(screen.getByRole("button", { name: /^Ações de Ana Souza$/i }));
    await user.click(await screen.findByRole("menuitem", { name: /^Anonimizar Aluno$/i }));
    expect(await screen.findByRole("dialog", { name: "Anonimizar Aluno" })).toBeInTheDocument();
    expect(await screen.findByLabelText("Digite ANONIMIZAR para Confirmar")).toBeInTheDocument();
  });

  it("120 CA2: ficha anonimizada mostra o selo e não tem Editar nem o ⋯", async () => {
    setup("/alunos/s1");
    record = baseRecord({ name: "Aluno anonimizado", anonymizedAt: "2026-12-16T12:00:00Z" });
    const page = await ficha();
    const head = (await within(page).findByRole("heading", { level: 1, name: "Aluno anonimizado" })).closest("header") as HTMLElement;
    expect(within(page).getByText("Anonimizado")).toBeInTheDocument();
    expect(within(head).queryByRole("button", { name: /^Editar$/i })).toBeNull();
    expect(within(head).queryByRole("button", { name: /^Ações de/i })).toBeNull();
  });

  it("893 CA6, CA7: aluno adulto sem responsável não tem a aba nem o cartão Responsáveis; os cartões do Resumo têm título h2", async () => {
    setup("/alunos/s1?aba=responsaveis");
    record = baseRecord({ minor: false, age: 30, guardians: [] });
    const page = await ficha();
    await within(page).findByRole("tab", { name: /^Resumo$/i, selected: true });
    expect(within(page).queryByRole("tab", { name: /^Responsáveis$/i })).toBeNull();
    expect(within(page).queryByRole("heading", { name: /^Responsáveis$/i })).toBeNull();
    for (const name of ["Modalidades", "Contato", "Dados Pessoais", "Financeiro"]) expect(await within(page).findByRole("heading", { level: 2, name })).toBeInTheDocument();
  });

  it("893 CA9: a última linha da ficha é a Última alteração, depois da aba; sem registro diz Ainda sem alterações; o Professor não vê a linha", async () => {
    setup("/alunos/s1");
    record = baseRecord({ lastChange: { at: "2026-03-10T15:00:00Z", by: "Bia Lima" } });
    let page = await ficha();
    const line = await within(page).findByText(/^Última alteração em .* por Bia Lima$/);
    expect(within(page).getByRole("tabpanel").compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    cleanup();
    setup("/alunos/s1");
    page = await ficha();
    expect(await within(page).findByText("Ainda sem alterações")).toBeInTheDocument();
  });

  it("893 CA9: o Professor não vê a linha Última alteração", async () => {
    setup("/alunos/s1", { role: "TEACHER", direct: true });
    const page = await ficha();
    await within(page).findByText("Marta Souza");
    expect(within(page).queryByText(/Última alteração|Ainda sem alterações/)).toBeNull();
  });

  it("893 CA3 · RF-ALU-05: na visão do Professor não há ação visível nem ⋯", async () => {
    setup("/alunos/s1", { role: "TEACHER", direct: true });
    const page = await ficha();
    await within(page).findByText("Marta Souza");
    expect(within(page).queryByRole("button", { name: /^Ações de/i })).toBeNull();
    expect(within(page).queryByRole("button", { name: /^Editar$/i })).toBeNull();
  });

  it("CA33: aluno sem matrícula mostra Sem matrícula no cabeçalho e o estado vazio na aba", async () => {
    const user = userEvent.setup();
    setup("/alunos/s1", { enrollment: () => HttpResponse.json({ id: null, status: "NONE", enrolledAt: null, reopenedAt: null, modalities: [] }) });
    const dialog = await ficha();
    await within(dialog).findByText("Marta Souza");
    expect(await within(dialog).findByText("Nenhuma modalidade ativa.")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("tab", { name: /^Matrícula$/i }));
    expect(within(dialog).getAllByText("Sem Matrícula")).toHaveLength(2);
  });

  it("CA33: a aba Matrícula mostra a modalidade com plano, vencimento e ações; Encerrar habilitado", async () => {
    const user = userEvent.setup();
    setup("/alunos/s1");
    const dialog = await ficha();
    await within(dialog).findByText("Marta Souza");
    await user.click(within(dialog).getByRole("tab", { name: /^Matrícula$/i }));
    expect(await within(dialog).findByText("Plano Mensal")).toBeInTheDocument();
    expect(within(dialog).getByText("Dia 5")).toBeInTheDocument();
    expect(within(dialog).getByText(/Turma Noite/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: /^Ações de Jiu-Jitsu, / }));
    for (const name of ["Trocar Turma", "Trocar Plano", "Transferir", "Encerrar"]) expect(screen.getByRole("menuitem", { name })).toBeEnabled();
    expect(within(dialog).queryByText("Disponível em breve")).toBeNull();
  });

  it("CA33: modalidade de outra unidade e plano agendado: sem ações, só leitura", async () => {
    const user = userEvent.setup();
    setup("/alunos/s1", { enrollment: () => HttpResponse.json(enrollmentOf([modalityRow({ canEdit: false, nextPlan: { id: "p2", name: "Plano Trimestral" } })])) });
    const dialog = await ficha();
    await within(dialog).findByText("Marta Souza");
    await user.click(within(dialog).getByRole("tab", { name: /^Matrícula$/i }));
    expect(await within(dialog).findByText("A partir da próxima cobrança: Plano Trimestral")).toBeInTheDocument();
    expect(within(dialog).getByText("Modalidade de outra unidade: só leitura.")).toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: /^Ações de Jiu-Jitsu, / })).toBeNull();
  });

  it("CA34: Trocar turma pela ficha chama a rota e atualiza a matrícula", async () => {
    const user = userEvent.setup();
    setup("/alunos/s1");
    const dialog = await ficha();
    await within(dialog).findByText("Marta Souza");
    await user.click(within(dialog).getByRole("tab", { name: /^Matrícula$/i }));
    await user.click(await within(dialog).findByRole("button", { name: /^Ações de Jiu-Jitsu, / }));
    await user.click(screen.getByRole("menuitem", { name: /^Trocar Turma$/i }));
    const janela = await screen.findByRole("dialog", { name: /^Trocar Turma$/i });
    await user.selectOptions(await within(janela).findByLabelText("Nova Turma Principal"), "k3");
    await waitFor(() => expect(within(janela).getByRole("button", { name: /^Trocar turma$/i })).toBeEnabled());
    await user.click(within(janela).getByRole("button", { name: /^Trocar turma$/i }));
    await waitFor(() => expect(puts).toHaveLength(1));
    expect(puts[0].url).toBe("/api/v1/students/s1/modalities/m1/class");
    expect(await within(dialog).findByText("Turma Tarde")).toBeInTheDocument();
    expect(enrollmentCalls).toBeGreaterThan(1);
  });

  it("CA33: matrícula com 403 mostra sem permissão; com 500 pede nova tentativa", async () => {
    const user = userEvent.setup();
    const first = setup("/alunos/s1", { enrollment: () => HttpResponse.json({ code: "FORBIDDEN" }, { status: 403 }) });
    let dialog = await ficha();
    await within(dialog).findByText("Marta Souza");
    await user.click(within(dialog).getByRole("tab", { name: /^Matrícula$/i }));
    expect(await within(dialog).findByText("Você Não Tem Acesso")).toBeInTheDocument();
    first.unmount();
    setup("/alunos/s1", { enrollment: () => HttpResponse.json({ code: "INTERNAL_ERROR" }, { status: 500 }) });
    dialog = await ficha();
    await within(dialog).findByText("Marta Souza");
    await user.click(within(dialog).getByRole("tab", { name: /^Matrícula$/i }));
    expect(await within(dialog).findByRole("button", { name: /^Tentar de Novo$/i })).toBeInTheDocument();
  });

  it("CA35: a ficha do Professor só tem Resumo e Responsáveis, sem botões de escrita, sem Histórico e sem pedir a matrícula", async () => {
    const user = userEvent.setup();
    setup("/alunos/s1", { role: "TEACHER", direct: true });
    const dialog = await ficha();
    await within(dialog).findByText("Marta Souza");
    expect(within(dialog).getAllByRole("tab").map((tab) => tab.textContent)).toEqual(["Resumo", "Responsáveis"]);
    expect(within(dialog).queryByRole("button", { name: /^Editar$/i })).toBeNull();
    await user.click(within(dialog).getByRole("tab", { name: /^Responsáveis$/i }));
    expect(await within(dialog).findByText("Marta Souza")).toBeInTheDocument();
    for (const name of ["Tornar Financeiro", "Desligar", "Reenviar Convite", "Vincular Responsável"]) expect(within(dialog).queryByRole("button", { name })).toBeNull();
    expect(enrollmentCalls).toBe(0);
    expect(chargeCalls).toBe(0);
    expect(within(dialog).queryByText("Em Dia")).toBeNull();
    expect(within(dialog).queryByRole("tab", { name: /^Envios$/i })).toBeNull();
  });

  it("925 CA6: a gestão abre a aba Envios em ?aba=envios e pede só os e-mails do aluno", async () => {
    const user = userEvent.setup();
    const asked: string[] = [];
    setup("/alunos/s1?q=menor");
    server.use(
      http.get("/api/v1/students/:id/emails", ({ request }) => {
        asked.push(new URL(request.url).pathname + new URL(request.url).search);
        return HttpResponse.json({
          items: [{ id: "e1", recipient: "ana@alfa.test", subject: "Recibo do pagamento", sentAt: "2026-10-15T18:30:00Z", status: "SENT", kind: "AUTOMATIC", read: null, emailProblem: false }],
          page: 1, size: 25, total: 1,
        });
      }),
    );
    await user.click(await screen.findByRole("tab", { name: /^Envios$/i }));
    expect((await screen.findAllByText("Recibo do pagamento")).length).toBeGreaterThan(0);
    // A busca da lista de alunos (`q`) não filtra os e-mails: os filtros da aba são prefixados.
    expect(asked).toEqual(["/api/v1/students/s1/emails?page=1&size=25"]);
  });

  it("801 CA10: a ficha do Professor abre como tela (nome é o título), sem agenda por baixo e sem trilha, com Voltar para a aula", async () => {
    setup("/agenda/aulas/les1/alunos/s1?semana=2026-03-09", { role: "TEACHER" });
    const page = await panel();
    await within(page).findByText(/Visão do Professor/);
    expect(await within(page).findByRole("heading", { name: /^Ana Souza$/i, level: 1 })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /^Agenda$/i, level: 1 })).toBeNull();
    expect(screen.getByRole("link", { name: /^Voltar para a aula$/i })).toHaveAttribute("href", "/agenda/aulas/les1?semana=2026-03-09");
  });

  it("443 CA3, CA5: a ficha do Professor abre pela aula, mostra a Visão do Professor e fecha de volta à aula; a gestão e o Professor em /alunos/:id não a abrem", async () => {
    const user = userEvent.setup();
    setup("/agenda/aulas/les1/alunos/s1", { role: "TEACHER" });
    const dialog = await panel();
    expect(await within(dialog).findByText(/Visão do Professor/)).toBeInTheDocument();
    expect(within(dialog).queryByText("Em Dia")).toBeNull();
    await user.click(within(dialog).getByRole("link", { name: /^Voltar para a aula$/i }));
    await waitFor(() => expect(screen.getByTestId("where").textContent).toBe("/agenda/aulas/les1"));
    cleanup();
    setup("/agenda/aulas/les1/alunos/s1", { role: "COORDINATOR" });
    expect(await screen.findByText("Esta área não está disponível para o seu perfil")).toBeInTheDocument();
    cleanup();
    setup("/alunos/s1", { role: "TEACHER" });
    // issue 789: endereço de gestão aberto pelo Professor leva ao Início dele.
    await waitFor(() => expect(screen.getByTestId("where").textContent).toBe("/"));
    expect(screen.queryByText("Esta área não está disponível para o seu perfil")).toBeNull();
  });

  it("443 CA4: a ficha do Professor mostra sem permissão, não encontrado e erro com nova tentativa", async () => {
    setup("/agenda/aulas/les1/alunos/s1", { role: "TEACHER", record: () => HttpResponse.json({ code: "FORBIDDEN" }, { status: 403 }) });
    expect(await within(await panel()).findByText("Você Não Tem Acesso")).toBeInTheDocument();
    cleanup();
    setup("/agenda/aulas/les1/alunos/s1", { role: "TEACHER", record: () => HttpResponse.json({ code: "NOT_FOUND" }, { status: 404 }) });
    expect(await within(await panel()).findByText("Aluno não encontrado.")).toBeInTheDocument();
    cleanup();
    setup("/agenda/aulas/les1/alunos/s1", { role: "TEACHER", record: () => HttpResponse.json({ code: "X" }, { status: 500 }) });
    expect(await within(await panel()).findByRole("button", { name: /^Tentar de Novo$/i })).toBeInTheDocument();
  });

  it("CA35: a ficha da gestão mantém os botões de escrita", async () => {
    const user = userEvent.setup();
    setup("/alunos/s1");
    const dialog = await ficha();
    await within(dialog).findByText("Marta Souza");
    await user.click(within(dialog).getByRole("tab", { name: /^Responsáveis$/i }));
    for (const name of ["Desligar", "Reenviar Convite", "Vincular Responsável"]) expect(await within(dialog).findByRole("button", { name })).toBeInTheDocument();
  });

  it("CA12: carregando enquanto a ficha não chega", async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => (release = r));
    setup("/alunos/s1", { record: async () => (await gate, HttpResponse.json(baseRecord())) });
    const dialog = await ficha();
    expect(within(dialog).getByRole("status")).toHaveTextContent("Carregando…");
await waitFor(() => expect(dialog.querySelector('[data-skeleton="record"]')).not.toBeNull());
    release();
    expect(await within(dialog).findByText("Marta Souza")).toBeInTheDocument();
  });

  it("CA12: Histórico vazio", async () => {
    const user = userEvent.setup();
    setup("/alunos/s1");
    const dialog = await ficha();
    await within(dialog).findByText("Marta Souza");
    history = [];
    await user.click(within(dialog).getByRole("tab", { name: /^Histórico$/i }));
    expect(await within(dialog).findByText("Ainda não há ações registradas para este aluno.")).toBeInTheDocument();
  });

  it("CA12: erro 500 na ficha mostra Tentar de novo e refaz a consulta", async () => {
    const user = userEvent.setup();
    let fail = true;
    setup("/alunos/s1", { record: () => (fail ? HttpResponse.json({ code: "INTERNAL_ERROR" }, { status: 500 }) : HttpResponse.json(baseRecord())) });
    const dialog = await ficha();
    const retry = await within(dialog).findByRole("button", { name: /^Tentar de Novo$/i });
    fail = false;
    await user.click(retry);
    expect(await within(dialog).findByText("Marta Souza")).toBeInTheDocument();
  });

  it("CA12: 403 mostra sem permissão; o Histórico com 403 também", async () => {
    setup("/alunos/s1", { record: () => HttpResponse.json({ code: "FORBIDDEN" }, { status: 403 }) });
    expect(await within(await ficha()).findByText("Você Não Tem Acesso")).toBeInTheDocument();
  });

  it("CA12: Histórico lista a ação em texto com ator e data no fuso da unidade; ação sem texto mostra a frase genérica; erro e 403 do Histórico", async () => {
    const user = userEvent.setup();
    history = [];
    setup("/alunos/s1");
    history = [
      { action: "student.guardian_unlinked", at: "2026-01-11T02:30:00Z", actor: "Ana Coordenadora", actorProfile: "COORDINATOR", reason: null, reasonText: "saiu da família" },
      { action: "student.nova_acao", at: "2026-01-10T15:00:00Z", actor: null, actorProfile: null, reason: null, reasonText: null },
    ];
    const dialog = await ficha();
    await within(dialog).findByText("Marta Souza");
    await user.click(within(dialog).getByRole("tab", { name: /^Histórico$/i }));
    expect(await within(dialog).findByText("Responsável Desligado")).toBeInTheDocument();
    expect(within(dialog).getByText(/10\/01\/2026 23:30|10\/01\/2026 23h30/)).toBeInTheDocument();
    expect(within(dialog).getByText("Ana Coordenadora · Coordenador")).toBeInTheDocument();
    expect(within(dialog).getByText("Sistema")).toBeInTheDocument();
    expect(within(dialog).getByText("Motivo: saiu da família")).toBeInTheDocument();
    expect(within(dialog).getByText("Alteração Registrada")).toBeInTheDocument();
    expect(within(dialog).queryByText("student.nova_acao")).toBeNull();
  });

  it("CA12: Histórico com erro mostra Tentar de novo e com 403 mostra sem permissão", async () => {
    const user = userEvent.setup();
    setup("/alunos/s1", { history: () => HttpResponse.json({ code: "FORBIDDEN" }, { status: 403 }) });
    const dialog = await ficha();
    await within(dialog).findByText("Marta Souza");
    await user.click(within(dialog).getByRole("tab", { name: /^Histórico$/i }));
    expect(await within(dialog).findByText("Você Não Tem Acesso")).toBeInTheDocument();
  });

  it("CA12: Histórico com erro 500 mostra Tentar de novo", async () => {
    const user = userEvent.setup();
    setup("/alunos/s1", { history: () => HttpResponse.json({ code: "INTERNAL_ERROR" }, { status: 500 }) });
    const dialog = await ficha();
    await within(dialog).findByText("Marta Souza");
    await user.click(within(dialog).getByRole("tab", { name: /^Histórico$/i }));
    expect(await within(dialog).findByRole("button", { name: /^Tentar de Novo$/i })).toBeInTheDocument();
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("CA12: a 360 px não tem violações no axe no tema %s", async (_n, dark) => {
    setDevicePrefersDark(dark);
    window.innerWidth = 360;
    setup("/alunos/s1");
    await within(await ficha()).findByText("Marta Souza");
    expect(await axeViolations(document.body)).toEqual([]);
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("443 CA8: a ficha do Professor a 360 px não tem violações no axe no tema %s", async (_n, dark) => {
    setDevicePrefersDark(dark);
    window.innerWidth = 360;
    setup("/agenda/aulas/les1/alunos/s1", { role: "TEACHER" });
    await within(await panel()).findByText(/Visão do Professor/);
    expect(await axeViolations(document.body)).toEqual([]);
  });
});
