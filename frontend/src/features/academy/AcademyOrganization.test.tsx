import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { vi } from "vitest";
import { App } from "@/App";
import { SessionProvider, type SessionView } from "@/features/auth/SessionProvider";
import { mockPermissions } from "@/mocks/permissions";
import { queryClient } from "@/lib/queryClient";
import { server } from "@/mocks/server";
import { expectTeacherAtHome, portalShellOk } from "@/test/portalShell";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { LocationProbe, currentLocation, history } from "@/test/location";
import { ThemeProvider } from "@/theme/ThemeProvider";
import type { OrganizationView } from "@/features/organization/useOrganization";

const session = (role: string): SessionView => ({
  account: { id: "a", email: "x@x.com", name: "X" },
  links: [{ id: "l1", organizationId: "o", organizationName: "Alfa", role, unitIds: [] }],
  activeLinkId: "l1",
  twoFactor: { enabled: false, required: false },
});
const rules: OrganizationView["rules"] = { deactivationDays: 30, formerStudentRetentionMonths: 12, trialRetentionMonths: 6, notifyGraduation: true };
const coordinator = { name: "Marcos Leão", email: "marcos@academialeao.example", twoFactorEnabled: true };
const empty: OrganizationView = {
  name: "Academia Alfa",
  logoUrl: null,
  website: null,
  instagram: null,
  facebook: null,
  youtube: null,
  version: 0,
  lastChange: null,
  rules,
  coordinator,
};
// Issue 627: o formulário manda sempre as quatro redes (vazias, nulas).
const noLinks = { website: null, instagram: null, facebook: null, youtube: null };
const full: OrganizationView = { ...empty, logoUrl: "data:image/png;base64,AAAA" };

let writes: { method: string; body?: unknown }[];
let stored: OrganizationView;

function setup(role: string, initial: OrganizationView = empty, read?: () => Response | Promise<Response>, at = "/configuracoes/academia") {
  queryClient.clear(); // cada abertura nova começa sem dado guardado
  stored = initial;
  writes = [];
  server.use(
    http.get("/api/v1/auth/session", () => HttpResponse.json(session(role))),
    portalShellOk, // o Professor usa a moldura do portal (issue 789)
    http.get("/api/v1/permissions", () => HttpResponse.json({ permissions: mockPermissions(role) })),
    // Sem unidade no alcance: os dados da organização funcionam sozinhos (a parte da unidade tem teste próprio em AcademyUnit).
    http.get("/api/v1/units/reachable", () => HttpResponse.json({ allUnits: false, units: [] })),
    http.get("/api/v1/organization", read ?? (() => HttpResponse.json(stored))),
    http.patch("/api/v1/organization", async ({ request }) => {
      const body = (await request.json()) as Partial<OrganizationView>;
      writes.push({ method: "PATCH", body });
      if (body.name === "Recusado") {
        return HttpResponse.json({ code: "VALIDATION_ERROR", fields: [{ field: "name", message: "nome recusado pelo servidor" }] }, { status: 400 });
      }
      stored = { ...stored, ...body } as OrganizationView;
      return HttpResponse.json(stored);
    }),
    http.delete("/api/v1/organization/logo", () => {
      writes.push({ method: "DELETE" });
      stored = { ...stored, logoUrl: null, version: 0, lastChange: null };
      return HttpResponse.json(stored);
    }),
    http.put("/api/v1/organization/logo", () => {
      writes.push({ method: "PUT" });
      stored = { ...stored, logoUrl: "data:image/png;base64,BBBB" };
      return HttpResponse.json(stored);
    }),
  );
  return render(
    <ThemeProvider>
      <MemoryRouter initialEntries={["/antes", at]} initialIndex={1}>
        <LocationProbe />
        <SessionProvider>
          <App />
        </SessionProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
}

const ready = async () => {
  await screen.findByRole("heading", { name: /^Academia$/i, level: 1 });
  // O título aparece antes dos dados: espera o conteúdo da aba.
  await waitFor(() => expect(screen.queryByText("Carregando…")).toBeNull());
};
const tab = (name: string) => screen.getByRole("tab", { name });

describe("Academia: dados da organização (RF-ORG-01)", () => {
  it("CA15: o Coordenador altera o nome, salva e vê a confirmação com os valores novos", async () => {
    const user = userEvent.setup();
    setup("COORDINATOR", full);
    await ready();
    expect(screen.getByLabelText(/^Nome da academia/i)).toHaveValue("Academia Alfa");
    expect(screen.queryByLabelText("Cor principal")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Usar a cor/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/Prévia no portal|Contraste/)).not.toBeInTheDocument();
    expect(screen.queryByLabelText("CNPJ ou CPF do Titular")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Titular (Razão Social ou Nome)")).not.toBeInTheDocument();
    await user.clear(screen.getByLabelText(/^Nome da academia/i));
    await user.type(screen.getByLabelText(/^Nome da academia/i), "Dojo Novo");
    await user.click(screen.getByRole("button", { name: /^Salvar Marca e Redes$/i }));
    expect(await screen.findByText("Dados salvos.")).toBeInTheDocument();
    expect(writes).toEqual([{ method: "PATCH", body: { name: "Dojo Novo", rules, ...noLinks } }]);
    expect(screen.getByLabelText(/^Nome da academia/i)).toHaveValue("Dojo Novo");
  });

  it("CA15: erro do servidor aparece junto do campo", async () => {
    const user = userEvent.setup();
    setup("COORDINATOR");
    await ready();
    await user.clear(screen.getByLabelText(/^Nome da academia/i));
    await user.type(screen.getByLabelText(/^Nome da academia/i), "Recusado");
    await user.click(screen.getByRole("button", { name: /^Salvar Marca e Redes$/i }));
    expect(await screen.findByText("Nome recusado pelo servidor.")).toBeInTheDocument();
    expect(screen.getByLabelText(/^Nome da academia/i)).toHaveAttribute("aria-invalid", "true");
  });

  it("nome em branco bloqueia o salvar", async () => {
    const user = userEvent.setup();
    setup("COORDINATOR");
    await ready();
    await user.clear(screen.getByLabelText(/^Nome da academia/i));
    expect(screen.getByText("Informe o nome da academia.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Salvar Marca e Redes$/i })).toBeDisabled();
    await user.type(screen.getByLabelText(/^Nome da academia/i), "Dojo");
    expect(screen.getByRole("button", { name: /^Salvar Marca e Redes$/i })).toBeEnabled();
  });

  it("CA16: tipo não aceito e arquivo acima de 5 MB são recusados no navegador, sem abrir o corte", async () => {
    const user = userEvent.setup({ applyAccept: false });
    setup("COORDINATOR");
    await ready();
    await user.upload(screen.getByLabelText("Arquivo da Logo"), new File(["x"], "logo.gif", { type: "image/gif" }));
    expect(await screen.findByText("Use uma imagem PNG, JPG ou WebP.")).toBeInTheDocument();
    const big = new File(["x"], "grande.png", { type: "image/png" });
    Object.defineProperty(big, "size", { value: 5 * 1024 * 1024 + 1 });
    await user.upload(screen.getByLabelText("Arquivo da Logo"), big);
    expect(await screen.findByText("A imagem tem mais de 5 MB. Escolha uma menor.")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(writes).toEqual([]);
  });

  it("CA16: arquivo aceito abre o corte; ao confirmar o navegador gera a imagem e envia", async () => {
    const user = userEvent.setup();
    class FakeImage {
      width = 512;
      height = 512;
      onload: (() => void) | null = null;
      set src(_: string) {
        queueMicrotask(() => this.onload?.());
      }
    }
    vi.stubGlobal("Image", FakeImage);
    URL.createObjectURL = vi.fn(() => "blob:logo");
    URL.revokeObjectURL = vi.fn();
    HTMLCanvasElement.prototype.getContext = vi.fn(() => ({ drawImage: vi.fn() })) as never;
    HTMLCanvasElement.prototype.toBlob = ((cb: BlobCallback) => cb(new Blob(["png"], { type: "image/png" }))) as never;
    try {
      setup("COORDINATOR");
      await ready();
      expect(screen.queryByRole("img", { name: /^Logo da Organização$/i })).not.toBeInTheDocument();
      await user.upload(screen.getByLabelText("Arquivo da Logo"), new File(["x"], "logo.png", { type: "image/png" }));
      const confirm = await screen.findByRole("button", { name: /^Usar Este Corte$/i });
      await waitFor(() => expect(confirm).toBeEnabled());
      await user.click(confirm);
      expect(await screen.findByText("Logo atualizada.")).toBeInTheDocument();
      expect(writes).toEqual([{ method: "PUT" }]);
      expect(screen.getByRole("img", { name: /^Logo da Organização$/i })).toBeInTheDocument();
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("CA16: Remover logo pede confirmação antes de apagar", async () => {
    const user = userEvent.setup();
    setup("COORDINATOR", full);
    await ready();
    await user.click(screen.getByRole("button", { name: /^Remover Logo$/i }));
    await screen.findByRole("dialog", { name: /^Remover Logo$/i });
    expect(writes).toEqual([]);
    await user.click(screen.getByRole("button", { name: /^Não$/i }));
    expect(writes).toEqual([]);
    await user.click(screen.getByRole("button", { name: /^Remover Logo$/i }));
    const again = await screen.findByRole("dialog", { name: /^Remover Logo$/i });
    await user.click(within(again).getByRole("button", { name: /^Sim, remover a logo$/i }));
    expect(await screen.findByText("Logo removida.")).toBeInTheDocument();
    expect(writes).toEqual([{ method: "DELETE" }]);
    expect(screen.queryByRole("img", { name: /^Logo da Organização$/i })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Enviar Logo$/i })).toBeInTheDocument();
  });

  it("CA17: o Administrador vê os dados com campos desabilitados e sem salvar, enviar nem remover", async () => {
    setup("ADMINISTRATOR", full);
    await ready();
    expect(screen.getByText("Só o Coordenador altera o nome, a marca, as redes e a Coordenação.")).toBeInTheDocument();
    for (const label of [/^Nome da academia/i]) {
      expect(screen.getByLabelText(label)).toBeDisabled();
    }
    for (const name of ["Salvar Marca e Redes", "Descartar", "Enviar Logo", "Trocar Logo", "Remover Logo", "Transferir Coordenação"]) {
      expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
    }
    expect(screen.queryByLabelText("Arquivo da Logo")).not.toBeInTheDocument();
    expect(screen.queryByText(/\bcor\b/i)).not.toBeInTheDocument();
  });

  it("CA18: carregando, erro com Tentar de novo e Professor veem os estados certos", async () => {
    const user = userEvent.setup();
    const first = setup("COORDINATOR", empty, () => new Promise<Response>(() => {}));
    // #519: o aviso de carregando da sessão e o da tela têm o mesmo texto; findBy sozinho devolvia um nó que já tinha sido trocado.
    await waitFor(() => expect(screen.getByText("Carregando…")).toBeInTheDocument());
    first.unmount();

    let fail = true;
    setup("COORDINATOR", empty, () => (fail ? HttpResponse.json({ code: "INTERNAL_ERROR" }, { status: 500 }) : HttpResponse.json(empty)));
    const retry = await screen.findByRole("button", { name: /^Tentar de Novo$/i });
    expect(screen.getByRole("tablist", { name: /^Seções da Academia$/i })).toBeInTheDocument();
    fail = false;
    await user.click(retry);
    await ready();
  });

  it("CA18: Professor vê a tela de área indisponível e o servidor negando (403) mostra o estado sem permissão", async () => {
    const first = setup("TEACHER");
    await expectTeacherAtHome();
    first.unmount();
    setup("ADMINISTRATOR", empty, () => HttpResponse.json({ code: "FORBIDDEN" }, { status: 403 }));
    // Os dados da organização e, sem unidade no alcance, a parte da unidade avisam a falta de acesso.
    expect((await screen.findAllByRole("heading", { name: /^Você Não Tem Acesso$/i })).length).toBeGreaterThan(0);
    expect(screen.getByRole("tab", { name: /^Modalidades$/i })).toBeEnabled();
  });

  it("CA18: organização sem logo mostra o envio", async () => {
    setup("COORDINATOR");
    await ready();
    expect(screen.queryByRole("img", { name: /^Logo da Organização$/i })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Enviar Logo$/i })).toBeInTheDocument();
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("CA18: a 360 px não tem violações no axe no tema %s, com o erro do campo à vista", async (_n, dark) => {
    const user = userEvent.setup();
    setDevicePrefersDark(dark);
    window.innerWidth = 360;
    const { container } = setup("COORDINATOR", full);
    await ready();
    expect(await axeViolations(container)).toEqual([]);
    await user.clear(screen.getByLabelText(/^Nome da academia/i));
    expect(screen.getByText("Informe o nome da academia.")).toBeInTheDocument();
    expect(await axeViolations(container)).toEqual([]);
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("CA18: o Administrador também passa no axe a 360 px no tema %s", async (_n, dark) => {
    setDevicePrefersDark(dark);
    window.innerWidth = 360;
    const { container } = setup("ADMINISTRATOR", full);
    await ready();
    expect(await axeViolations(container)).toEqual([]);
  });
});

const BIA = { at: "2026-05-20T15:30:00Z", by: "Bia" };
const DIALOG = "Estes dados foram alterados por outra pessoa";
const saveButton = () => screen.getByRole("button", { name: /^Salvar Marca e Redes$/i });

// A outra pessoa já salvou: o servidor está na versão 3 com outro nome; o primeiro PATCH responde 409.
function conflicting(patchStatuses: number[] = [409]) {
  const sent: { version: string | null; body: Partial<OrganizationView> }[] = [];
  const reads = { count: 0 };
  setup("COORDINATOR", { ...full, name: "Nome da outra pessoa", version: 3, lastChange: BIA }, () => {
    reads.count += 1;
    return HttpResponse.json(stored);
  });
  server.use(
    http.patch("/api/v1/organization", async ({ request }) => {
      const body = (await request.json()) as Partial<OrganizationView>;
      sent.push({ version: request.headers.get("If-Match"), body });
      const status = patchStatuses[Math.min(sent.length - 1, patchStatuses.length - 1)];
      if (status === 409) return HttpResponse.json({ code: "EDIT_CONFLICT", message: "x", changed: false, fields: [], traceId: "t" }, { status });
      stored = { ...stored, ...body, version: stored.version + 1 } as OrganizationView;
      return HttpResponse.json(stored);
    }),
  );
  return { sent, reads };
}

describe("Academia: última alteração e edição simultânea (RF-ORG-08, RNF-15)", () => {
  it("CA9: mostra quem alterou por último e quando, ou 'Ainda sem alterações'; o Administrador também vê", async () => {
    setup("ADMINISTRATOR", { ...full, lastChange: BIA });
    await ready();
    expect(screen.getByText("Última alteração em 20/05/2026 12h30 por Bia")).toBeInTheDocument();
  });

  it("CA9: sem registro mostra 'Ainda sem alterações'", async () => {
    setup("COORDINATOR", empty);
    await ready();
    // 920 CA6: abaixo do formulário
    expect(screen.getByRole("button", { name: /^Salvar Marca e Redes$/i }).compareDocumentPosition(screen.getByText("Ainda sem alterações"))).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it("RNF-15: a gravação envia a versão lida no If-Match", async () => {
    const user = userEvent.setup();
    const { sent } = conflicting([200]);
    await ready();
    await user.type(screen.getByLabelText(/^Nome da academia/i), "!");
    await user.click(saveButton());
    expect(await screen.findByText("Dados salvos.")).toBeInTheDocument();
    expect(sent[0]?.version).toBe("3");
  });

  it("CA10: o 409 abre a janela com quem alterou, o campo diferente com os dois valores e os dois botões", async () => {
    const user = userEvent.setup();
    conflicting();
    await ready();
    await user.clear(screen.getByLabelText(/^Nome da academia/i));
    await user.type(screen.getByLabelText(/^Nome da academia/i), "Meu nome");
    await user.click(saveButton());
    const dialog = await screen.findByRole("dialog", { name: DIALOG });
    expect(await within(dialog).findByText("Última alteração em 20/05/2026 12h30 por Bia")).toBeInTheDocument();
    const item = within(dialog).getByText("Nome da Academia").closest("li")!;
    expect(item).toHaveTextContent("Seu Valor: Meu nome");
    expect(item).toHaveTextContent("Valor Atual: Nome da outra pessoa");
    expect(within(dialog).queryByText("Cor principal")).not.toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: /^Recarregar$/i })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: /^Sobrescrever$/i })).toBeInTheDocument();
  });

  it("CA10: Recarregar descarta a edição, mostra o atual e devolve o foco ao primeiro campo", async () => {
    const user = userEvent.setup();
    conflicting();
    await ready();
    await user.clear(screen.getByLabelText(/^Nome da academia/i));
    await user.type(screen.getByLabelText(/^Nome da academia/i), "Meu nome");
    await user.click(saveButton());
    const dialog = await screen.findByRole("dialog", { name: DIALOG });
    await user.click(await within(dialog).findByRole("button", { name: /^Recarregar$/i }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getByLabelText(/^Nome da academia/i)).toHaveValue("Nome da outra pessoa");
    expect(screen.getByText("Última alteração em 20/05/2026 12h30 por Bia")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText(/^Nome da academia/i)).toHaveFocus());
  });

  it("CA10: Sobrescrever regrava com a versão atual, mantém a edição e mostra 'Dados salvos.'", async () => {
    const user = userEvent.setup();
    const { sent } = conflicting([409, 200]);
    await ready();
    await user.clear(screen.getByLabelText(/^Nome da academia/i));
    await user.type(screen.getByLabelText(/^Nome da academia/i), "Meu nome");
    await user.click(saveButton());
    const dialog = await screen.findByRole("dialog", { name: DIALOG });
    await user.click(await within(dialog).findByRole("button", { name: /^Sobrescrever$/i }));
    expect(await screen.findByText("Dados salvos.")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(sent.map((s) => s.version)).toEqual(["3", "3"]);
    expect(sent[1]?.body.name).toBe("Meu nome");
    expect(screen.getByLabelText(/^Nome da academia/i)).toHaveValue("Meu nome");
    await waitFor(() => expect(screen.getByLabelText(/^Nome da academia/i)).toHaveFocus());
  });

  it("CA10: novo 409 durante o Sobrescrever consulta de novo e mantém o aviso aberto", async () => {
    const user = userEvent.setup();
    const { sent, reads } = conflicting([409, 409]);
    await ready();
    await user.type(screen.getByLabelText(/^Nome da academia/i), "!");
    await user.click(saveButton());
    const dialog = await screen.findByRole("dialog", { name: DIALOG });
    await user.click(await within(dialog).findByRole("button", { name: /^Sobrescrever$/i }));
    await waitFor(() => expect(sent).toHaveLength(2));
    expect(await screen.findByRole("dialog", { name: DIALOG })).toBeInTheDocument();
    await waitFor(() => expect(reads.count).toBe(3));
    expect(await within(screen.getByRole("dialog")).findByRole("button", { name: /^Sobrescrever$/i })).toBeEnabled();
    expect(screen.queryByText("Dados salvos.")).not.toBeInTheDocument();
  });

  it("CA10: erro do servidor na consulta do estado atual mostra o erro com 'Tentar de novo'", async () => {
    const user = userEvent.setup();
    conflicting();
    await ready();
    await user.type(screen.getByLabelText(/^Nome da academia/i), "!");
    server.use(http.get("/api/v1/organization", () => new HttpResponse(null, { status: 500 }), { once: true }));
    await user.click(saveButton());
    const dialog = await screen.findByRole("dialog", { name: DIALOG });
    expect(await within(dialog).findByText("Não foi possível consultar o estado atual. Nada foi salvo.")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: /^Tentar de Novo$/i }));
    expect(await within(dialog).findByRole("button", { name: /^Sobrescrever$/i })).toBeInTheDocument();
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("CA11: a janela de conflito a 360 px não tem violações no axe no tema %s", async (_n, dark) => {
    const user = userEvent.setup();
    setDevicePrefersDark(dark);
    window.innerWidth = 360;
    conflicting();
    await ready();
    await user.type(screen.getByLabelText(/^Nome da academia/i), "!");
    await user.click(saveButton());
    const dialog = await screen.findByRole("dialog", { name: DIALOG });
    await within(dialog).findByRole("button", { name: /^Sobrescrever$/i });
    expect(await axeViolations(document.body)).toEqual([]);
  });
});

describe("Academia: canvas, regras e Coordenação (R1, R5 a R8)", () => {
  it("CA1: mostra título, sem subtítulo, e os cartões Marca e Coordenação, sem regras nem os cartões antigos", async () => {
    setup("COORDINATOR", full);
    await ready();
    expect(screen.queryByText("Marca e regras que valem para todas as unidades · só o Coordenador altera")).not.toBeInTheDocument();
    for (const name of ["Marca", "Coordenação"]) expect(screen.getByRole("heading", { name, level: 2 })).toBeInTheDocument();
    for (const gone of ["Dados da organização", "Logo", "Regras da organização", "Cobrança", "Alunos", "Aulas Experimentais"]) expect(screen.queryByRole("heading", { name: gone })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("E-mail do novo Coordenador")).not.toBeInTheDocument();
  });

  it("CA7: o cartão mostra o Coordenador com as duas etapas e o botão só para o Coordenador", async () => {
    setup("COORDINATOR", full);
    await ready();
    expect(screen.getByText("Marcos Leão")).toBeInTheDocument();
    expect(screen.getByText("Coordenador · marcos@academialeao.example · duas etapas ativa")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Transferir Coordenação$/i })).toBeInTheDocument();
  });

  it("CA7: duas etapas inativa e sem Coordenador ativo; o Administrador vê o cartão sem o botão", async () => {
    const first = setup("ADMINISTRATOR", { ...full, coordinator: { ...coordinator, twoFactorEnabled: false } });
    await ready();
    expect(screen.getByText("Coordenador · marcos@academialeao.example · duas etapas inativa")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Transferir Coordenação$/i })).not.toBeInTheDocument();
    first.unmount();
    setup("ADMINISTRATOR", { ...full, coordinator: null });
    expect(await screen.findByText("Esta organização não tem Coordenador ativo.")).toBeInTheDocument();
  });

  it("CA4 (issue 798): a Geral não tem as regras e o PATCH leva as regras atuais da organização", async () => {
    const user = userEvent.setup();
    const custom = { ...rules, deactivationDays: 45 } as const;
    setup("COORDINATOR", { ...full, rules: custom });
    await ready();
    for (const label of ["Prazo para Bloquear por Atraso", "Acesso de Ex-aluno ao Histórico", "Guardar Aulas Experimentais sem Matrícula"]) expect(screen.queryByLabelText(label)).not.toBeInTheDocument();
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
    await user.type(screen.getByLabelText(/^Nome da academia/i), "!");
    await user.click(screen.getByRole("button", { name: /^Salvar Marca e Redes$/i }));
    expect(await screen.findByText("Dados salvos.")).toBeInTheDocument();
    expect(writes).toEqual([{ method: "PATCH", body: { name: "Academia Alfa!", rules: custom, ...noLinks } }]);
  });

  it("CA8: Salvar e Descartar só ficam ativos com alteração; Descartar restaura o valor", async () => {
    const user = userEvent.setup();
    setup("COORDINATOR", full);
    await ready();
    expect(screen.getByRole("button", { name: /^Salvar Marca e Redes$/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /^Descartar$/i })).toBeDisabled();
    await user.type(screen.getByLabelText(/^Nome da academia/i), "!");
    expect(screen.getByRole("button", { name: /^Salvar Marca e Redes$/i })).toBeEnabled();
    await user.click(screen.getByRole("button", { name: /^Descartar$/i }));
    expect(screen.getByLabelText(/^Nome da academia/i)).toHaveValue("Academia Alfa");
    expect(screen.getByRole("button", { name: /^Salvar Marca e Redes$/i })).toBeDisabled();
    expect(writes).toEqual([]);
  });
});

describe("Academia: abas (#747)", () => {
  it("CA7: o Administrador abre a aba Recebimento sem os controles da conta", async () => {
    setup("ADMINISTRATOR", full, undefined, "/configuracoes/academia?aba=recebimento");
    await ready();
    expect(tab("Recebimento")).toHaveAttribute("aria-selected", "true");
    expect(screen.queryByRole("switch", { name: "Usar pagamento online" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Conectar|Trocar de Conta|Desconectar/ })).not.toBeInTheDocument();
  });

  it.each(["/configuracoes/academia", "/configuracoes/academia?aba=nada"])("CA2: %s mostra a aba Dados, com as abas na ordem e o h1 Academia", async (at) => {
    setup("COORDINATOR", full, undefined, at);
    await ready();
    const list = screen.getByRole("tablist", { name: /^Seções da Academia$/i });
    expect(within(list).getAllByRole("tab").map((t) => t.textContent)).toEqual(["Dados", "Modalidades", "Faixas Etárias", "Recebimento", "Regras", "Termos"]);
    expect(tab("Dados")).toHaveAttribute("aria-selected", "true");
    expect(screen.getByLabelText(/^Nome da academia/i)).toHaveValue("Academia Alfa");
  });

  it("issue 627 CA14: Instagram sem https mostra o erro e recusa o Salvar; corrigido salva, o PATCH leva as redes e o valor fica depois de recarregar", async () => {
    const user = userEvent.setup();
    const first = setup("COORDINATOR", empty);
    await ready();
    expect(screen.getByRole("heading", { name: /^Site e Redes Sociais$/i, level: 2 })).toBeInTheDocument();
    const instagram = screen.getByLabelText("Instagram");
    await user.type(instagram, "instagram.com/x");
    expect(instagram).toHaveAccessibleDescription("Use um endereço completo, começando com https://");
    expect(screen.getByRole("button", { name: /^Salvar Marca e Redes$/i })).toBeDisabled();
    await user.clear(instagram);
    await user.type(instagram, "https://instagram.com/x");
    expect(instagram).not.toHaveAttribute("aria-invalid");
    await user.click(screen.getByRole("button", { name: /^Salvar Marca e Redes$/i }));
    await screen.findByText("Dados salvos.");
    expect(writes.at(-1)!.body).toMatchObject({ website: null, instagram: "https://instagram.com/x", facebook: null, youtube: null });
    first.unmount();
    setup("COORDINATOR", stored);
    await ready();
    expect(screen.getByLabelText("Instagram")).toHaveValue("https://instagram.com/x");
    expect(await axeViolations(document.body)).toEqual([]);
  });

  it("issue 627 CA14: o 400 do servidor em website aparece no campo; Descartar volta as redes; o Administrador vê as redes desabilitadas", async () => {
    const user = userEvent.setup();
    const first = setup("COORDINATOR", { ...empty, facebook: "https://facebook.com/alfa" });
    server.use(
      http.patch("/api/v1/organization", () =>
        HttpResponse.json({ code: "VALIDATION_ERROR", fields: [{ field: "website", message: "URL recusada pelo servidor" }] }, { status: 400 }),
      ),
    );
    await ready();
    await user.type(screen.getByLabelText("Site"), "https://alfa.example");
    await user.click(screen.getByRole("button", { name: /^Salvar Marca e Redes$/i }));
    expect(await screen.findByText("URL recusada pelo servidor")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^Descartar$/i }));
    expect(screen.getByLabelText("Site")).toHaveValue("");
    expect(screen.getByLabelText("Facebook")).toHaveValue("https://facebook.com/alfa");
    first.unmount();
    setup("ADMINISTRATOR", { ...empty, youtube: "https://youtube.com/@alfa" });
    await ready();
    for (const label of ["Site", "Instagram", "Facebook", "YouTube"]) expect(screen.getByLabelText(label)).toBeDisabled();
    expect(screen.getByLabelText("YouTube")).toHaveValue("https://youtube.com/@alfa");
  });

  it("CA2: trocar de aba grava ?aba= sem nova entrada no histórico, mantém o h1 e vale depois de recarregar", async () => {
    const user = userEvent.setup();
    const first = setup("COORDINATOR", full);
    await ready();
    for (const [name, id] of [["Regras", "regras"], ["Modalidades", "modalidades"], ["Faixas Etárias", "faixas-etarias"], ["Termos", "termos"], ["Dados", "dados"], ["Faixas Etárias", "faixas-etarias"]]) {
      await user.click(tab(name));
      await ready();
      expect(currentLocation().search).toBe(`?aba=${id}`);
      expect(tab(name)).toHaveAttribute("aria-selected", "true");
      expect(screen.getAllByRole("heading", { level: 1 }).map((h) => h.textContent)).toEqual(["Academia"]);
    }
    act(() => history(-1));
    await waitFor(() => expect(currentLocation().pathname).toBe("/antes"));
    first.unmount();
    setup("COORDINATOR", full, undefined, "/configuracoes/academia?aba=faixas-etarias");
    await ready();
    expect(tab("Faixas Etárias")).toHaveAttribute("aria-selected", "true");
  });
});
