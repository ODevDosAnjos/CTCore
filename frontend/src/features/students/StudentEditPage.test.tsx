import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { vi } from "vitest";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { App } from "@/App";
import { SessionProvider, type SessionView } from "@/features/auth/SessionProvider";
import { mockPermissions } from "@/mocks/permissions";
import { server } from "@/mocks/server";
import { portalShellOk } from "@/test/portalShell";
import { PermissionsFrame } from "@/test/PermissionsFrame";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { ThemeProvider } from "@/theme/ThemeProvider";
import { StudentRecordPage } from "./StudentRecordPanel";
import type { StudentDetail, StudentRecord, StudentRow } from "./types";

const session = (role: string): SessionView => ({
  account: { id: "a", email: "x@x.com", name: "X" },
  links: [{ id: "l1", organizationId: "o", organizationName: "Alfa", role, unitIds: [] }],
  activeLinkId: "l1",
  twoFactor: { enabled: false, required: false },
});
const row: StudentRow = {
  id: "s1", name: "Ana Souza", photoUrl: null, birthDate: "2014-05-02", age: 12, minor: true, ageRange: null,
  registeredUnit: { id: "u1", name: "Centro" }, createdAt: "2026-01-10T12:00:00Z", seals: [], status: "NONE", financialStatus: "CURRENT", modalities: [],
};
const detail = (over: Partial<StudentDetail> = {}): StudentDetail => ({
  id: "s1", registeredUnitId: "u1", name: "Ana Souza", birthDate: "2014-05-02", minor: true, postalCode: "01001000", street: "Rua Um", number: "1", complement: null, district: "Centro", city: "Rio", state: "RJ",
  cpf: null, email: null, phone: null, gender: null, referral: null, emergencyName: null, emergencyRelationship: null, emergencyPhone: null, photoUrl: null, emailProblem: false,
  guardians: [{ guardianId: "g1", name: "Marta Souza", email: "marta@alfa.test", phone: "21987654321", financial: true, access: "PENDING", emailProblem: false }], ...over,
});
const recordOf = (d: StudentDetail): StudentRecord => ({
  id: d.id, name: d.name, photoUrl: d.photoUrl, birthDate: d.birthDate, age: 12, minor: d.minor, ageRange: null, registeredUnit: { id: "u1", name: "Centro" }, seals: [],
  contact: { phone: d.phone, email: d.email, emailProblem: false }, cpf: d.cpf,
  address: { postalCode: d.postalCode, street: d.street, number: d.number, complement: d.complement, district: d.district, city: d.city, state: d.state },
  emergency: { name: d.emergencyName, relationship: d.emergencyRelationship, phone: d.emergencyPhone }, guardians: d.guardians,
});

// jsdom não decodifica imagem nem desenha em canvas: Image, URL e canvas são trocados por simulações (como no teste do corte).
class FakeImage {
  width = 800;
  height = 600;
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  set src(_: string) {
    queueMicrotask(() => this.onload?.());
  }
}
beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal("Image", FakeImage);
  URL.createObjectURL = vi.fn(() => "blob:foto");
  URL.revokeObjectURL = vi.fn();
  HTMLCanvasElement.prototype.getContext = vi.fn(() => ({ drawImage: vi.fn() })) as never;
  HTMLCanvasElement.prototype.toBlob = vi.fn((cb: BlobCallback) => cb(new Blob(["png"], { type: "image/png" }))) as never;
});
afterEach(() => vi.unstubAllGlobals());

function Where() {
  const { pathname, search } = useLocation();
  return <p hidden data-testid="where">{pathname + search}</p>;
}

let current: StudentDetail;
let puts: { name?: string; confirmDuplicate?: boolean; [key: string]: unknown }[];
let listCalls: number;

function setup(opts: { path?: string; role?: string; detail?: () => Response | Promise<Response>; put?: (body: Record<string, unknown>) => Response | undefined } = {}) {
  const role = opts.role ?? "COORDINATOR";
  current = detail();
  puts = [];
  listCalls = 0;
  server.use(
    http.get("/api/v1/auth/session", () => HttpResponse.json(session(role))),
    // Professor usa a moldura do portal (issue 789).
    portalShellOk,
    http.get("/api/v1/permissions", () => HttpResponse.json({ permissions: mockPermissions(role) })),
    http.get("/api/v1/units/reachable", () => HttpResponse.json({ allUnits: true, units: [] })),
    http.get("/api/v1/age-ranges", () => HttpResponse.json({ canManage: false, items: [] })),
    http.get("/api/v1/students", () => {
      listCalls += 1;
      return HttpResponse.json({ items: [{ ...row, name: current.name }], page: 1, size: 25, total: 1 });
    }),
    http.get("/api/v1/students/s1/record", () => HttpResponse.json(recordOf(current))),
    http.get("/api/v1/students/s1/history", () => HttpResponse.json({ items: [], page: 1, size: 25, total: 0 })),
    http.get("/api/v1/students/other/record", () => HttpResponse.json({ ...recordOf(current), id: "other", name: "Bia Lima" })),
    http.get("/api/v1/students/s1", () => (opts.detail ? opts.detail() : HttpResponse.json(current))),
    http.put("/api/v1/students/s1", async ({ request }) => {
      const body = (await request.json()) as Record<string, unknown>;
      puts.push(body);
      const refused = opts.put?.(body);
      if (refused) return refused;
      current = { ...current, name: body.name as string, street: body.street as string };
      return HttpResponse.json(current);
    }),
  );
  return render(
    <ThemeProvider>
      <MemoryRouter initialEntries={[opts.path ?? "/alunos/s1"]}>
        <Where />
        <SessionProvider>
          <App />
        </SessionProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
}

// RNF-59 (issue 788): a edição é tela, não janela; a ficha também.
const clickEdit = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(await screen.findByRole("button", { name: "Editar" }));
  await waitFor(() => expect(screen.getByTestId("where").textContent).toMatch(/^\/alunos\/s1\/editar/));
  return document.body;
};
const openEdit = async (user: ReturnType<typeof userEvent.setup>) => {
  const page = await clickEdit(user);
  await within(page).findByLabelText(/^Nome completo/i);
  expect(screen.queryByRole("dialog")).toBeNull();
  return page;
};
const trilha = () => screen.getByRole("navigation", { name: "Você Está em" });
const problem = (status: number, code: string, fields: { field: string; message: string }[] = []) =>
  HttpResponse.json({ code, message: "x", changed: false, fields }, { status });

describe("StudentEditPage (RF-ALU-04, CA14, CA15)", () => {
  it("466 CA8: obrigatórios com asterisco, Opcionais, nota de saúde e Salvar no rodapé", async () => {
    const user = userEvent.setup();
    setup();
    const dialog = await openEdit(user);
    expect(within(dialog).getByLabelText(/^Nome completo/i)).toHaveAttribute("aria-required", "true");
    expect(within(dialog).getByLabelText("CEP")).not.toHaveAttribute("aria-required");
    expect(within(dialog).getByText("Opcionais")).toBeInTheDocument();
    expect(within(dialog).getByText("Não guardamos dados de saúde. Atestados ficam fora do sistema.")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Cancelar" })).toBeInTheDocument();
  });
  it("abre preenchida pela ficha, salva, fecha e a ficha e a lista mostram os dados novos", async () => {
    const user = userEvent.setup();
    setup();
    const dialog = await openEdit(user);
    expect(within(dialog).getByLabelText(/^Nome completo/i)).toHaveValue("Ana Souza");
    expect(within(dialog).getByLabelText("CEP")).toHaveValue("01001-000");
    expect(within(dialog).getByLabelText("UF")).toHaveValue("RJ");
    const before = listCalls;
    await user.clear(within(dialog).getByLabelText(/^Nome completo/i));
    await user.type(within(dialog).getByLabelText(/^Nome completo/i), "  Ana Souza Lima ");
    await user.clear(within(dialog).getByLabelText("Endereço"));
    await user.type(within(dialog).getByLabelText("Endereço"), "Rua Nova");
    await user.click(within(dialog).getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(screen.getByTestId("where").textContent).toBe("/alunos/s1"));
    expect(puts).toHaveLength(1);
    expect(puts[0]).toMatchObject({ name: "Ana Souza Lima", street: "Rua Nova", postalCode: "01001000", state: "RJ", cpf: null, email: null, phone: null, complement: null });
    expect(puts[0]).not.toHaveProperty("registeredUnitId");
    expect(puts[0]).not.toHaveProperty("guardians");
    expect(puts[0]).not.toHaveProperty("confirmDuplicate");
    expect(await screen.findByRole("heading", { name: "Ana Souza Lima", level: 1 })).toBeInTheDocument();
    expect(screen.getByTestId("toast-live")).toHaveTextContent("Dados do aluno salvos.");
    // D2 da issue 788: voltar pela trilha remonta a lista, que busca de novo.
    await waitFor(() => expect(within(trilha()).getByRole("link", { name: "Alunos" })).toBeInTheDocument());
    await user.click(within(trilha()).getByRole("link", { name: "Alunos" }));
    expect(await screen.findByRole("link", { name: "Abrir a ficha de Ana Souza Lima" })).toBeInTheDocument();
    expect(listCalls).toBeGreaterThan(before);
  });

  it("valida no cliente: adulto exige CPF, e-mail e celular; o menor pode salvar sem eles; emergência é tudo ou nada", async () => {
    const user = userEvent.setup();
    setup();
    const dialog = await openEdit(user);
    fireEvent.change(within(dialog).getByLabelText(/^Data de nascimento/i), { target: { value: "1990-01-01" } });
    await user.click(within(dialog).getByRole("button", { name: "Salvar" }));
    expect(within(dialog).getAllByText("Preencha este campo.")).toHaveLength(3);
    // issue 1200 CA4: CPF e celular vazios marcam o próprio campo, e o CPF, o primeiro, recebe o foco.
    expect(within(dialog).getByLabelText(/^CPF/)).toHaveFocus();
    expect(within(dialog).getByLabelText(/^Celular/)).toHaveAttribute("aria-invalid", "true");
    expect(puts).toEqual([]);
    fireEvent.change(within(dialog).getByLabelText(/^Data de nascimento/i), { target: { value: "2014-05-02" } });
    const names = [within(dialog).getByLabelText(/^Nome completo/i), within(dialog).getByLabelText("Nome do Contato")];
    await user.type(names[1], "Contato");
    await user.click(within(dialog).getByRole("button", { name: "Salvar" }));
    expect(within(dialog).getByText("Informe nome, parentesco e telefone do contato, ou deixe os três em branco.")).toBeInTheDocument();
    expect(puts).toEqual([]);
    await user.clear(names[1]);
    await user.click(within(dialog).getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(puts).toHaveLength(1));
  });

  it("erro do servidor por campo aparece no campo e a janela continua aberta com os dados", async () => {
    const user = userEvent.setup();
    setup({ put: () => problem(400, "VALIDATION_ERROR", [{ field: "street", message: "logradouro recusado" }]) });
    const dialog = await openEdit(user);
    await user.click(within(dialog).getByRole("button", { name: "Salvar" }));
    expect(await within(dialog).findByText("Logradouro recusado.")).toBeInTheDocument();
    expect(within(dialog).getByLabelText(/^Nome completo/i)).toHaveValue("Ana Souza");
  });

  it("CA15: CPF repetido mostra o existente, mantém os dados e Abrir ficha leva à ficha dele", async () => {
    const user = userEvent.setup();
    setup({ put: () => problem(409, "STUDENT_CPF_EXISTS", [{ field: "id", message: "other" }, { field: "name", message: "Bia Lima" }, { field: "photoUrl", message: "" }]) });
    const dialog = await openEdit(user);
    await user.clear(within(dialog).getByLabelText(/^Nome completo/i));
    await user.type(within(dialog).getByLabelText(/^Nome completo/i), "Nome Digitado");
    await user.click(within(dialog).getByRole("button", { name: "Salvar" }));
    // issue 1200 CA1: o texto sai no cartão e no próprio campo, que recebe o foco.
    expect(await within(dialog).findAllByText("Este CPF já está cadastrado para Bia Lima.")).toHaveLength(2);
    expect(within(dialog).getByLabelText(/^CPF/)).toHaveAttribute("aria-invalid", "true");
    expect(within(dialog).getByLabelText(/^CPF/)).toHaveAccessibleDescription("Este CPF já está cadastrado para Bia Lima.");
    expect(within(dialog).getByLabelText(/^CPF/)).toHaveFocus();
    expect(within(dialog).queryByRole("button", { name: "É Outra Pessoa, Salvar Mesmo Assim" })).toBeNull();
    expect(within(dialog).getByLabelText(/^Nome completo/i)).toHaveValue("Nome Digitado");
    await user.click(within(dialog).getByRole("button", { name: "Abrir Ficha" }));
    expect(await screen.findByRole("heading", { name: "Bia Lima", level: 1 })).toBeInTheDocument();
    expect(screen.getByTestId("where").textContent).toBe("/alunos/other");
  });

  it("CA15: aviso de nome e nascimento mostra o parecido e o botão reenvia com confirmDuplicate", async () => {
    const user = userEvent.setup();
    setup({ put: (body) => (body.confirmDuplicate ? undefined : problem(409, "STUDENT_POSSIBLE_DUPLICATE", [{ field: "id", message: "other" }, { field: "name", message: "Bia Lima" }, { field: "photoUrl", message: "" }])) });
    const dialog = await openEdit(user);
    await user.click(within(dialog).getByRole("button", { name: "Salvar" }));
    expect(await within(dialog).findByText("Parece ser Bia Lima, já cadastrado.")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "É Outra Pessoa, Salvar Mesmo Assim" }));
    await waitFor(() => expect(screen.getByTestId("where").textContent).toBe("/alunos/s1"));
    expect(puts).toHaveLength(2);
    expect(puts[0]).not.toHaveProperty("confirmDuplicate");
    expect(puts[1].confirmDuplicate).toBe(true);
  });

  it("falha de carga mostra o erro com Tentar de novo; 403 mostra o estado sem permissão", async () => {
    const user = userEvent.setup();
    let calls = 0;
    setup({ detail: () => (++calls === 1 ? problem(500, "INTERNAL_ERROR") : HttpResponse.json(current)) });
    const dialog = await clickEdit(user);
    await user.click(await within(dialog).findByRole("button", { name: "Tentar de Novo" }));
    expect(await within(dialog).findByLabelText(/^Nome completo/i)).toHaveValue("Ana Souza");
  });

  it("403 ao carregar mostra o estado sem permissão", async () => {
    const user = userEvent.setup();
    setup({ detail: () => problem(403, "FORBIDDEN") });
    const dialog = await clickEdit(user);
    expect(await within(dialog).findByText("Você Não Tem Acesso")).toBeInTheDocument();
  });

  it("quem não tem STUDENT_MANAGE não vê o botão", async () => {
    server.use(
      http.get("/api/v1/auth/session", () => HttpResponse.json(session("TEACHER"))),
      // Professor usa a moldura do portal (issue 789).
      portalShellOk,
      http.get("/api/v1/permissions", () => HttpResponse.json({ permissions: mockPermissions("TEACHER") })),
      http.get("/api/v1/students/s1/record", () => HttpResponse.json(recordOf(detail()))),
    );
    render(
      <ThemeProvider>
        <MemoryRouter initialEntries={["/alunos/s1"]}>
          <SessionProvider>
            <Routes><Route path="/alunos/:id" element={<PermissionsFrame><StudentRecordPage /></PermissionsFrame>} /></Routes>
          </SessionProvider>
        </MemoryRouter>
      </ThemeProvider>,
    );
    await screen.findByText("Marta Souza");
    expect(screen.queryByRole("button", { name: "Editar" })).toBeNull();
  });

  it("CA6 (issue 788): o Professor em /alunos/:id/editar não vê o formulário (guarda do mapa)", async () => {
    setup({ role: "TEACHER", path: "/alunos/s1/editar" });
    // issue 789: o Professor que abre endereço de gestão vai ao Início dele.
    await waitFor(() => expect(screen.getByTestId("where").textContent).toBe("/"));
    expect(screen.queryByLabelText(/^Nome completo/i)).toBeNull();
  });

  it("CA4, CA5 (issue 788): tela com trilha até a ficha, rodapé fixo; Cancelar volta à ficha com a consulta, sem PUT", async () => {
    const user = userEvent.setup();
    setup({ path: "/alunos/s1?pagina=2&status=ACTIVE&aba=matricula" });
    await user.click(await screen.findByRole("tab", { name: "Resumo" }));
    await openEdit(user);
    expect(screen.getByTestId("where").textContent).toBe("/alunos/s1/editar?pagina=2&status=ACTIVE");
    expect(screen.getByRole("heading", { name: "Editar Dados Pessoais", level: 1 })).toBeInTheDocument();
    await waitFor(() => expect(within(trilha()).getByRole("link", { name: "Ana Souza" })).toHaveAttribute("href", "/alunos/s1?pagina=2&status=ACTIVE"));
    expect(within(trilha()).getByRole("link", { name: "Alunos" })).toHaveAttribute("href", "/alunos?pagina=2&status=ACTIVE");
    expect(within(trilha()).getByText("Editar Dados Pessoais")).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("button", { name: "Salvar" }).parentElement!.className).toContain("sticky");
    await user.click(screen.getByRole("button", { name: "Cancelar" }));
    await waitFor(() => expect(screen.getByTestId("where").textContent).toBe("/alunos/s1?pagina=2&status=ACTIVE"));
    expect(puts).toEqual([]);
  });

  it("CA9 (issue 788): a janela do corte da foto é a única janela na tela", async () => {
    const user = userEvent.setup();
    setup();
    await openEdit(user);
    fireEvent.change(screen.getByLabelText("Arquivo da Foto", { selector: "input" }), { target: { files: [new File(["x"], "f.png", { type: "image/png" })] } });
    await screen.findByRole("dialog", { name: "Cortar a Foto" });
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
  });

  it("foto: o corte é enviado depois de salvar; se falhar, os dados ficam salvos e dá para tentar de novo", async () => {
    const user = userEvent.setup();
    setup();
    let photoCalls = 0;
    server.use(
      http.put("/api/v1/students/s1/photo", () => {
        photoCalls += 1;
        return photoCalls === 1 ? problem(500, "INTERNAL_ERROR") : HttpResponse.json(current);
      }),
    );
    const dialog = await openEdit(user);
    fireEvent.change(within(dialog).getByLabelText("Arquivo da Foto", { selector: "input" }), { target: { files: [new File(["x"], "f.png", { type: "image/png" })] } });
    const crop = await screen.findByRole("dialog", { name: "Cortar a Foto" });
    const confirm = await within(crop).findByRole("button", { name: "Usar Este Corte" });
    await waitFor(() => expect(confirm).toBeEnabled());
    await user.click(confirm);
    expect(await within(dialog).findByText("Foto escolhida. Ela é enviada ao salvar.")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Salvar" }));
    expect(await within(dialog).findByText("Os dados foram salvos, mas a foto não foi enviada.")).toBeInTheDocument();
    expect(puts).toHaveLength(1);
    await user.click(within(dialog).getByRole("button", { name: "Tentar Enviar a Foto de Novo" }));
    await waitFor(() => expect(screen.getByTestId("where").textContent).toBe("/alunos/s1"));
    expect(puts).toHaveLength(1);
    expect(photoCalls).toBe(2);
  });

  it("foto: tipo inválido é recusado antes do corte; remover envia DELETE", async () => {
    const user = userEvent.setup();
    setup();
    let removed = 0;
    current = detail({ photoUrl: "https://files.test/a.png" });
    server.use(
      http.delete("/api/v1/students/s1/photo", () => {
        removed += 1;
        current = detail();
        return HttpResponse.json(current);
      }),
    );
    const dialog = await openEdit(user);
    fireEvent.change(within(dialog).getByLabelText("Arquivo da Foto", { selector: "input" }), { target: { files: [new File(["x"], "f.gif", { type: "image/gif" })] } });
    expect(await within(dialog).findByText("Use uma imagem PNG, JPG ou WebP.")).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "Cortar a Foto" })).toBeNull();
    await user.click(within(dialog).getByRole("button", { name: "Remover Foto" }));
    await user.click(within(dialog).getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(removed).toBe(1));
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("a 360 px não tem violações no axe no tema %s", async (_n, dark) => {
    const user = userEvent.setup();
    setDevicePrefersDark(dark);
    window.innerWidth = 360;
    setup();
    await openEdit(user);
    expect(await axeViolations(document.body)).toEqual([]);
  });
});

describe("StudentEditPage, erro na hora e CEP (issue 894)", () => {
  it("CA2: data de nascimento futura reprova na hora, sem sair do campo; CPF completo inválido também; e-mail ao sair do campo", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-13T12:00:00Z"));
    try {
      const user = userEvent.setup();
      setup();
      const page = await openEdit(user);
      fireEvent.change(within(page).getByLabelText(/^Data de nascimento/i), { target: { value: "2030-01-01" } });
      expect(await within(page).findByText("A data não pode ser futura.")).toBeInTheDocument();
      fireEvent.change(within(page).getByLabelText(/^Data de nascimento/i), { target: { value: "2014-05-02" } });
      expect(within(page).queryByText("A data não pode ser futura.")).toBeNull();
      await user.type(within(page).getByLabelText(/^CPF/i), "52998224726");
      expect(within(page).getByText("CPF inválido.")).toBeInTheDocument();
      await user.type(within(page).getByLabelText(/^E-mail/i), "abc");
      expect(within(page).queryByText("E-mail inválido.")).toBeNull();
      await user.tab();
      expect(within(page).getByText("E-mail inválido.")).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("CA9: o CEP completo preenche rua, bairro, cidade e UF", async () => {
    const user = userEvent.setup();
    setup();
    server.use(http.get("/api/v1/postal-codes/20040020", () => HttpResponse.json({ street: "Rua da Assembleia", district: "Centro", city: "Rio de Janeiro", state: "RJ" })));
    const page = await openEdit(user);
    await user.clear(within(page).getByLabelText("CEP"));
    await user.type(within(page).getByLabelText("CEP"), "20040020");
    await waitFor(() => expect(within(page).getByLabelText("Endereço")).toHaveValue("Rua da Assembleia"));
    expect(within(page).getByLabelText("Número")).toHaveFocus();
  });
});

describe("StudentEditPage, endereço opcional (issue 1292)", () => {
  const KEYS = ["postalCode", "street", "number", "complement", "district", "city", "state"];
  const sent = () => Object.fromEntries(KEYS.map((k) => [k, puts[0][k]]));
  const nulls = Object.fromEntries(KEYS.map((k) => [k, null]));
  // O serviço de CEP não acha nada: o que está na tela é só o que veio da ficha.
  const noLookup = () => server.use(http.get("/api/v1/postal-codes/:cep", () => HttpResponse.json({}, { status: 404 })));
  const save = (page: HTMLElement, user: ReturnType<typeof userEvent.setup>) => user.click(within(page).getByRole("button", { name: "Salvar" }));

  it("abrir e salvar sem tocar no endereço envia o que está gravado, sem consultar o CEP", async () => {
    const user = userEvent.setup();
    setup();
    let lookups = 0;
    server.use(http.get("/api/v1/postal-codes/:cep", () => (lookups++, HttpResponse.json({ street: "Praça da Sé", district: "Sé", city: "São Paulo", state: "SP" }))));
    const page = await openEdit(user);
    expect(within(page).getByRole("heading", { name: "Endereço do aluno (Opcional)" })).toBeInTheDocument();
    await new Promise((r) => setTimeout(r, 200));
    expect(lookups).toBe(0);
    await save(page, user);
    await waitFor(() => expect(puts).toHaveLength(1));
    expect(sent()).toEqual({ postalCode: "01001000", street: "Rua Um", number: "1", complement: null, district: "Centro", city: "Rio", state: "RJ" });
  });

  it("Limpar Endereço e salvar envia os sete campos nulos", async () => {
    const user = userEvent.setup();
    setup();
    noLookup();
    const page = await openEdit(user);
    await user.click(within(page).getByRole("button", { name: "Limpar Endereço" }));
    expect(within(page).getByLabelText("CEP")).toHaveValue("");
    expect(within(page).queryByRole("button", { name: "Limpar Endereço" })).toBeNull();
    await save(page, user);
    await waitFor(() => expect(puts).toHaveLength(1));
    expect(sent()).toEqual(nulls);
  });

  it("endereço parcial não é enviado e os campos que faltam acusam", async () => {
    const user = userEvent.setup();
    setup();
    noLookup();
    const page = await openEdit(user);
    await user.click(within(page).getByRole("button", { name: "Limpar Endereço" }));
    await user.type(within(page).getByLabelText("CEP"), "22222222");
    await save(page, user);
    expect(within(page).getAllByText("Preencha este campo.")).toHaveLength(5);
    expect(puts).toEqual([]);
  });

  it("aluno sem endereço abre em branco, sem botão de limpar, e salva", async () => {
    const user = userEvent.setup();
    setup({ detail: () => HttpResponse.json(detail({ postalCode: null, street: null, number: null, district: null, city: null, state: null })) });
    const page = await openEdit(user);
    expect(within(page).getByLabelText("CEP")).toHaveValue("");
    expect(within(page).queryByRole("button", { name: "Limpar Endereço" })).toBeNull();
    await save(page, user);
    await waitFor(() => expect(puts).toHaveLength(1));
    expect(sent()).toEqual(nulls);
  });
});
