import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { vi } from "vitest";
import { App } from "@/App";
import { SessionProvider, type SessionView } from "@/features/auth/SessionProvider";
import { mockPermissions } from "@/mocks/permissions";
import { server } from "@/mocks/server";
import { expectTeacherAtHome, portalShellOk } from "@/test/portalShell";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { LocationProbe, currentLocation, history } from "@/test/location";
import { ThemeProvider } from "@/theme/ThemeProvider";
import type { OrganizationView } from "./useOrganization";

const session = (role: string): SessionView => ({
  account: { id: "a", email: "x@x.com", name: "X" },
  links: [{ id: "l1", organizationId: "o", organizationName: "Alfa", role, unitIds: [] }],
  activeLinkId: "l1",
  twoFactor: { enabled: false, required: false },
});
const rules: OrganizationView["rules"] = { deactivationDays: 30, formerStudentRetentionMonths: 12, trialRetentionMonths: 6, crossUnitTraining: "plan" };
const coordinator = { name: "Marcos Leão", email: "marcos@academialeao.example", twoFactorEnabled: true };
const empty: OrganizationView = {
  name: "Academia Alfa",
  holderDocument: null,
  holderName: null,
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
const full: OrganizationView = { ...empty, holderDocument: "11222333000181", logoUrl: "data:image/png;base64,AAAA" };

let writes: { method: string; body?: unknown }[];
let stored: OrganizationView;

function setup(role: string, initial: OrganizationView = empty, read?: () => Response | Promise<Response>, at = "/configuracoes/organizacao") {
  stored = initial;
  writes = [];
  server.use(
    http.get("/api/v1/auth/session", () => HttpResponse.json(session(role))),
    portalShellOk, // o Professor usa a moldura do portal (issue 789)
    http.get("/api/v1/permissions", () => HttpResponse.json({ permissions: mockPermissions(role) })),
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
  await screen.findByRole("heading", { name: "Organização", level: 1 });
  // O título aparece antes dos dados: espera o conteúdo da aba.
  await waitFor(() => expect(screen.queryByText("Carregando...")).toBeNull());
};
const tab = (name: string) => screen.getByRole("tab", { name });

describe("OrganizationSettingsPage", () => {
  it("CA15: o Coordenador altera nome e titular, salva e vê a confirmação com os valores novos", async () => {
    const user = userEvent.setup();
    setup("COORDINATOR", full);
    await ready();
    expect(screen.getByLabelText(/^Nome da organização/)).toHaveValue("Academia Alfa");
    expect(screen.queryByLabelText("Cor principal")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Usar a cor/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/Prévia no portal|Contraste/)).not.toBeInTheDocument();
    expect(screen.getByLabelText("CNPJ ou CPF do titular")).toHaveValue("11.222.333/0001-81");
    await user.type(screen.getByLabelText("Titular (razão social ou nome)"), " Leão Ltda. ");
    await user.clear(screen.getByLabelText(/^Nome da organização/));
    await user.type(screen.getByLabelText(/^Nome da organização/), "Dojo Novo");
    await user.clear(screen.getByLabelText("CNPJ ou CPF do titular"));
    await user.type(screen.getByLabelText("CNPJ ou CPF do titular"), "52998224725");
    expect(screen.getByLabelText("CNPJ ou CPF do titular")).toHaveValue("529.982.247-25");
    await user.click(screen.getByRole("button", { name: "Salvar alterações" }));
    expect(await screen.findByText("Dados salvos.")).toBeInTheDocument();
    expect(writes).toEqual([{ method: "PATCH", body: { name: "Dojo Novo", holderName: "Leão Ltda.", holderDocument: "52998224725", rules, ...noLinks } }]);
    expect(screen.getByLabelText(/^Nome da organização/)).toHaveValue("Dojo Novo");
  });

  it("CA15: erro do servidor aparece junto do campo", async () => {
    const user = userEvent.setup();
    setup("COORDINATOR");
    await ready();
    await user.clear(screen.getByLabelText(/^Nome da organização/));
    await user.type(screen.getByLabelText(/^Nome da organização/), "Recusado");
    await user.click(screen.getByRole("button", { name: "Salvar alterações" }));
    expect(await screen.findByText("nome recusado pelo servidor")).toBeInTheDocument();
    expect(screen.getByLabelText(/^Nome da organização/)).toHaveAttribute("aria-invalid", "true");
  });

  it("nome em branco e titular inválido bloqueiam o salvar", async () => {
    const user = userEvent.setup();
    setup("COORDINATOR");
    await ready();
    await user.clear(screen.getByLabelText(/^Nome da organização/));
    expect(screen.getByText("Informe o nome da organização.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Salvar alterações" })).toBeDisabled();
    await user.type(screen.getByLabelText(/^Nome da organização/), "Dojo");
    await user.type(screen.getByLabelText("CNPJ ou CPF do titular"), "52998224726");
    await user.tab();
    expect(screen.getByText(/o CPF ou CNPJ digitado não é válido/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Salvar alterações" })).toBeDisabled();
  });

  it("CA16: tipo não aceito e arquivo acima de 5 MB são recusados no navegador, sem abrir o corte", async () => {
    const user = userEvent.setup({ applyAccept: false });
    setup("COORDINATOR");
    await ready();
    await user.upload(screen.getByLabelText("Arquivo da logo"), new File(["x"], "logo.gif", { type: "image/gif" }));
    expect(await screen.findByText("Use uma imagem PNG, JPG ou WebP.")).toBeInTheDocument();
    const big = new File(["x"], "grande.png", { type: "image/png" });
    Object.defineProperty(big, "size", { value: 5 * 1024 * 1024 + 1 });
    await user.upload(screen.getByLabelText("Arquivo da logo"), big);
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
      expect(screen.queryByRole("img", { name: "Logo da organização" })).not.toBeInTheDocument();
      await user.upload(screen.getByLabelText("Arquivo da logo"), new File(["x"], "logo.png", { type: "image/png" }));
      const confirm = await screen.findByRole("button", { name: "Usar este corte" });
      await waitFor(() => expect(confirm).toBeEnabled());
      await user.click(confirm);
      expect(await screen.findByText("Logo atualizada.")).toBeInTheDocument();
      expect(writes).toEqual([{ method: "PUT" }]);
      expect(screen.getByRole("img", { name: "Logo da organização" })).toBeInTheDocument();
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("CA16: Remover logo pede confirmação antes de apagar", async () => {
    const user = userEvent.setup();
    setup("COORDINATOR", full);
    await ready();
    await user.click(screen.getByRole("button", { name: "Remover logo" }));
    await screen.findByRole("dialog", { name: "Remover logo" });
    expect(writes).toEqual([]);
    await user.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(writes).toEqual([]);
    await user.click(screen.getByRole("button", { name: "Remover logo" }));
    const again = await screen.findByRole("dialog", { name: "Remover logo" });
    await user.click(within(again).getByRole("button", { name: "Remover logo" }));
    expect(await screen.findByText("Logo removida.")).toBeInTheDocument();
    expect(writes).toEqual([{ method: "DELETE" }]);
    expect(screen.queryByRole("img", { name: "Logo da organização" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Enviar logo" })).toBeInTheDocument();
  });

  it("CA17: o Administrador vê os dados com campos desabilitados e sem salvar, enviar nem remover", async () => {
    setup("ADMINISTRATOR", full);
    await ready();
    expect(screen.getByText("Você pode ver estes dados, mas só o Coordenador altera.")).toBeInTheDocument();
    for (const label of [/^Nome da organização/, "Titular (razão social ou nome)", "CNPJ ou CPF do titular", "Prazo para bloquear por atraso"]) {
      expect(screen.getByLabelText(label)).toBeDisabled();
    }
    expect(screen.getByRole("radio", { name: "Sim" })).toBeDisabled();
    for (const name of ["Salvar alterações", "Descartar", "Enviar logo", "Trocar logo", "Remover logo", "Transferir coordenação"]) {
      expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
    }
    expect(screen.queryByLabelText("Arquivo da logo")).not.toBeInTheDocument();
    expect(screen.queryByText(/\bcor\b/i)).not.toBeInTheDocument();
  });

  it("issue 768, CA5: o 400 do servidor em holderName aparece no campo, e apagar o nome manda nulo", async () => {
    const user = userEvent.setup();
    setup("COORDINATOR", { ...full, holderName: "Leão Ltda." });
    await ready();
    await user.clear(screen.getByLabelText("Titular (razão social ou nome)"));
    await user.click(screen.getByRole("button", { name: "Salvar alterações" }));
    expect(await screen.findByText("Dados salvos.")).toBeInTheDocument();
    expect(writes[0]?.body).toMatchObject({ holderName: null, holderDocument: "11222333000181" });
    server.use(
      http.patch("/api/v1/organization", () => HttpResponse.json({ code: "VALIDATION_ERROR", fields: [{ field: "holderName", message: "no máximo 160 caracteres" }] }, { status: 400 })),
    );
    await user.type(screen.getByLabelText("Titular (razão social ou nome)"), "x");
    await user.click(screen.getByRole("button", { name: "Salvar alterações" }));
    expect(await screen.findByText("no máximo 160 caracteres")).toBeInTheDocument();
    expect(screen.getByLabelText("Titular (razão social ou nome)")).toHaveAttribute("aria-invalid", "true");
  });

  it("CA18: carregando, erro com Tentar de novo e Professor veem os estados certos", async () => {
    const user = userEvent.setup();
    const first = setup("COORDINATOR", empty, () => new Promise<Response>(() => {}));
    // #519: o aviso de carregando da sessão e o da tela têm o mesmo texto; findBy sozinho devolvia um nó que já tinha sido trocado.
    await waitFor(() => expect(screen.getByText("Carregando...")).toBeInTheDocument());
    first.unmount();

    let fail = true;
    setup("COORDINATOR", empty, () => (fail ? HttpResponse.json({ code: "INTERNAL_ERROR" }, { status: 500 }) : HttpResponse.json(empty)));
    const retry = await screen.findByRole("button", { name: "Tentar de novo" });
    expect(screen.getByRole("tablist", { name: "Seções da organização" })).toBeInTheDocument();
    fail = false;
    await user.click(retry);
    await ready();
  });

  it("CA18: Professor vê a tela de área indisponível e o servidor negando (403) mostra o estado sem permissão", async () => {
    const first = setup("TEACHER");
    await expectTeacherAtHome();
    first.unmount();
    setup("ADMINISTRATOR", empty, () => HttpResponse.json({ code: "FORBIDDEN" }, { status: 403 }));
    expect(await screen.findByRole("heading", { name: "Você não tem acesso" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Modalidades" })).toBeEnabled();
  });

  it("CA18: organização sem logo e titular mostra os campos vazios", async () => {
    setup("COORDINATOR");
    await ready();
    expect(screen.getByLabelText("Titular (razão social ou nome)")).toHaveValue("");
    expect(screen.queryByRole("img", { name: "Logo da organização" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Enviar logo" })).toBeInTheDocument();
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
    await user.clear(screen.getByLabelText(/^Nome da organização/));
    expect(screen.getByText("Informe o nome da organização.")).toBeInTheDocument();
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
const saveButton = () => screen.getByRole("button", { name: "Salvar alterações" });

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

describe("OrganizationSettingsPage: última alteração e edição simultânea (RF-ORG-08, RNF-15)", () => {
  it("CA9: mostra quem alterou por último e quando, ou 'Ainda sem alterações'; o Administrador também vê", async () => {
    setup("ADMINISTRATOR", { ...full, lastChange: BIA });
    await ready();
    expect(screen.getByText("Última alteração em 20/05/2026 12h30 por Bia")).toBeInTheDocument();
  });

  it("CA9: sem registro mostra 'Ainda sem alterações'", async () => {
    setup("COORDINATOR", empty);
    await ready();
    expect(screen.getByText("Ainda sem alterações")).toBeInTheDocument();
  });

  it("RNF-15: a gravação envia a versão lida no If-Match", async () => {
    const user = userEvent.setup();
    const { sent } = conflicting([200]);
    await ready();
    await user.type(screen.getByLabelText(/^Nome da organização/), "!");
    await user.click(saveButton());
    expect(await screen.findByText("Dados salvos.")).toBeInTheDocument();
    expect(sent[0]?.version).toBe("3");
  });

  it("CA10: o 409 abre a janela com quem alterou, o campo diferente com os dois valores e os dois botões", async () => {
    const user = userEvent.setup();
    conflicting();
    await ready();
    await user.clear(screen.getByLabelText(/^Nome da organização/));
    await user.type(screen.getByLabelText(/^Nome da organização/), "Meu nome");
    await user.type(screen.getByLabelText("Titular (razão social ou nome)"), "Minha Ltda.");
    await user.clear(screen.getByLabelText("CNPJ ou CPF do titular"));
    await user.click(saveButton());
    const dialog = await screen.findByRole("dialog", { name: DIALOG });
    expect(await within(dialog).findByText("Última alteração em 20/05/2026 12h30 por Bia")).toBeInTheDocument();
    const item = within(dialog).getByText("Nome da organização").closest("li")!;
    expect(item).toHaveTextContent("Seu valor: Meu nome");
    expect(item).toHaveTextContent("Valor atual: Nome da outra pessoa");
    expect(within(dialog).getByText("Titular (razão social ou nome)").closest("li")).toHaveTextContent("Seu valor: Minha Ltda.");
    expect(within(dialog).getByText("CNPJ ou CPF do titular").closest("li")).toHaveTextContent("Valor atual: 11.222.333/0001-81");
    expect(within(dialog).queryByText("Cor principal")).not.toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Recarregar" })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Sobrescrever" })).toBeInTheDocument();
  });

  it("CA10: Recarregar descarta a edição, mostra o atual e devolve o foco ao primeiro campo", async () => {
    const user = userEvent.setup();
    conflicting();
    await ready();
    await user.clear(screen.getByLabelText(/^Nome da organização/));
    await user.type(screen.getByLabelText(/^Nome da organização/), "Meu nome");
    await user.click(saveButton());
    const dialog = await screen.findByRole("dialog", { name: DIALOG });
    await user.click(await within(dialog).findByRole("button", { name: "Recarregar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getByLabelText(/^Nome da organização/)).toHaveValue("Nome da outra pessoa");
    expect(screen.getByText("Última alteração em 20/05/2026 12h30 por Bia")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText(/^Nome da organização/)).toHaveFocus());
  });

  it("CA10: Sobrescrever regrava com a versão atual, mantém a edição e mostra 'Dados salvos.'", async () => {
    const user = userEvent.setup();
    const { sent } = conflicting([409, 200]);
    await ready();
    await user.clear(screen.getByLabelText(/^Nome da organização/));
    await user.type(screen.getByLabelText(/^Nome da organização/), "Meu nome");
    await user.click(saveButton());
    const dialog = await screen.findByRole("dialog", { name: DIALOG });
    await user.click(await within(dialog).findByRole("button", { name: "Sobrescrever" }));
    expect(await screen.findByText("Dados salvos.")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(sent.map((s) => s.version)).toEqual(["3", "3"]);
    expect(sent[1]?.body.name).toBe("Meu nome");
    expect(screen.getByLabelText(/^Nome da organização/)).toHaveValue("Meu nome");
    await waitFor(() => expect(screen.getByLabelText(/^Nome da organização/)).toHaveFocus());
  });

  it("CA10: novo 409 durante o Sobrescrever consulta de novo e mantém o aviso aberto", async () => {
    const user = userEvent.setup();
    const { sent, reads } = conflicting([409, 409]);
    await ready();
    await user.type(screen.getByLabelText(/^Nome da organização/), "!");
    await user.click(saveButton());
    const dialog = await screen.findByRole("dialog", { name: DIALOG });
    await user.click(await within(dialog).findByRole("button", { name: "Sobrescrever" }));
    await waitFor(() => expect(sent).toHaveLength(2));
    expect(await screen.findByRole("dialog", { name: DIALOG })).toBeInTheDocument();
    await waitFor(() => expect(reads.count).toBe(3));
    expect(await within(screen.getByRole("dialog")).findByRole("button", { name: "Sobrescrever" })).toBeEnabled();
    expect(screen.queryByText("Dados salvos.")).not.toBeInTheDocument();
  });

  it("CA10: erro de rede na consulta do estado atual mostra o erro com 'Tentar de novo'", async () => {
    const user = userEvent.setup();
    conflicting();
    await ready();
    await user.type(screen.getByLabelText(/^Nome da organização/), "!");
    server.use(http.get("/api/v1/organization", () => HttpResponse.error(), { once: true }));
    await user.click(saveButton());
    const dialog = await screen.findByRole("dialog", { name: DIALOG });
    expect(await within(dialog).findByText("Não foi possível consultar o estado atual. Nada foi alterado.")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Tentar de novo" }));
    expect(await within(dialog).findByRole("button", { name: "Sobrescrever" })).toBeInTheDocument();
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
    await user.type(screen.getByLabelText(/^Nome da organização/), "!");
    await user.click(saveButton());
    const dialog = await screen.findByRole("dialog", { name: DIALOG });
    await within(dialog).findByRole("button", { name: "Sobrescrever" });
    expect(await axeViolations(document.body)).toEqual([]);
  });
});

describe("OrganizationSettingsPage: canvas, regras e Coordenação (R1, R5 a R8)", () => {
  it("CA1: mostra título, sem subtítulo, e os cartões Marca, Regras da organização e Coordenação, sem os cartões antigos", async () => {
    setup("COORDINATOR", full);
    await ready();
    expect(screen.queryByText("Marca e regras que valem para todas as unidades · só o Coordenador altera")).not.toBeInTheDocument();
    for (const name of ["Marca", "Regras da organização", "Coordenação"]) expect(screen.getByRole("heading", { name, level: 2 })).toBeInTheDocument();
    for (const gone of ["Dados da organização", "Logo"]) expect(screen.queryByRole("heading", { name: gone })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("E-mail do novo Coordenador")).not.toBeInTheDocument();
  });

  it("CA7: o cartão mostra o Coordenador com as duas etapas e o botão só para o Coordenador", async () => {
    setup("COORDINATOR", full);
    await ready();
    expect(screen.getByText("Marcos Leão")).toBeInTheDocument();
    expect(screen.getByText("Coordenador · marcos@academialeao.example · duas etapas ativa")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Transferir coordenação" })).toBeInTheDocument();
  });

  it("CA7: duas etapas inativa e sem Coordenador ativo; o Administrador vê o cartão sem o botão", async () => {
    const first = setup("ADMINISTRATOR", { ...full, coordinator: { ...coordinator, twoFactorEnabled: false } });
    await ready();
    expect(screen.getByText("Coordenador · marcos@academialeao.example · duas etapas inativa")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Transferir coordenação" })).not.toBeInTheDocument();
    first.unmount();
    setup("ADMINISTRATOR", { ...full, coordinator: null });
    expect(await screen.findByText("Esta organização não tem Coordenador ativo.")).toBeInTheDocument();
  });

  it("CA5: muda as cinco regras, salva e o PATCH leva rules com os cinco valores; a tela mostra os novos", async () => {
    const user = userEvent.setup();
    setup("COORDINATOR", full);
    await ready();
    expect(screen.getByLabelText("Prazo para bloquear por atraso")).toHaveValue("30");
    expect(screen.getByRole("radio", { name: "Depende do plano" })).toBeChecked();
    await user.clear(screen.getByLabelText("Prazo para bloquear por atraso"));
    await user.type(screen.getByLabelText("Prazo para bloquear por atraso"), "45");
    await user.clear(screen.getByLabelText("Acesso de ex-aluno ao histórico"));
    await user.type(screen.getByLabelText("Acesso de ex-aluno ao histórico"), "24");
    await user.clear(screen.getByLabelText("Guardar aulas experimentais sem matrícula"));
    await user.type(screen.getByLabelText("Guardar aulas experimentais sem matrícula"), "3");
    await user.click(screen.getByRole("radio", { name: "Não" }));
    await user.click(screen.getByRole("button", { name: "Salvar alterações" }));
    expect(await screen.findByText("Dados salvos.")).toBeInTheDocument();
    const next = { deactivationDays: 45, formerStudentRetentionMonths: 24, trialRetentionMonths: 3, crossUnitTraining: "denied" };
    expect(writes).toEqual([{ method: "PATCH", body: { name: "Academia Alfa", holderName: null, holderDocument: "11222333000181", rules: next, ...noLinks } }]);
    expect(screen.getByLabelText("Prazo para bloquear por atraso")).toHaveValue("45");
    expect(screen.getByRole("radio", { name: "Não" })).toBeChecked();
  });

  it("CA5: 14 e 91 dias, vazio, decimal e 0 meses são recusados na tela com o campo apontado e bloqueiam o salvar", async () => {
    const user = userEvent.setup();
    setup("COORDINATOR", full);
    await ready();
    const days = screen.getByLabelText("Prazo para bloquear por atraso");
    for (const bad of ["14", "91", ""]) {
      await user.clear(days);
      if (bad) await user.type(days, bad);
      expect(days).toHaveAttribute("aria-invalid", "true");
      expect(screen.getByText("Use um número inteiro de 15 a 90.")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Salvar alterações" })).toBeDisabled();
    }
    await user.clear(days);
    await user.type(days, "1,5"); // só dígitos: vira 15, que vale
    expect(days).toHaveValue("15");
    expect(days).not.toHaveAttribute("aria-invalid");
    await user.clear(days);
    await user.type(days, "30");
    const months = screen.getByLabelText("Acesso de ex-aluno ao histórico");
    await user.clear(months);
    await user.type(months, "0");
    expect(months).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByRole("button", { name: "Salvar alterações" })).toBeDisabled();
    expect(writes).toEqual([]);
  });

  it("CA5: o 400 do servidor com rules.<campo> aponta o campo", async () => {
    const user = userEvent.setup();
    setup("COORDINATOR", full);
    await ready();
    server.use(
      http.patch("/api/v1/organization", () =>
        HttpResponse.json({ code: "VALIDATION_ERROR", fields: [{ field: "rules.trialRetentionMonths", message: "limite recusado pelo servidor" }] }, { status: 400 }),
      ),
    );
    await user.clear(screen.getByLabelText("Guardar aulas experimentais sem matrícula"));
    await user.type(screen.getByLabelText("Guardar aulas experimentais sem matrícula"), "1");
    await user.click(screen.getByRole("button", { name: "Salvar alterações" }));
    expect(await screen.findByText("limite recusado pelo servidor")).toBeInTheDocument();
    expect(screen.getByLabelText("Guardar aulas experimentais sem matrícula")).toHaveAttribute("aria-invalid", "true");
  });

  it("RF-MOD-02: as regras gerais não têm comprovante da graduação de origem nem limite de experimentais (RN-AEX-02)", async () => {
    setup("COORDINATOR", full);
    await ready();
    expect(screen.queryByRole("switch", { name: /comprovante/ })).not.toBeInTheDocument();
    expect(screen.queryByText("Pode ser ligado por modalidade")).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Experimentais por telefone|Limite de aulas experimentais/)).not.toBeInTheDocument();
  });

  it("CA8: Salvar e Descartar só ficam ativos com alteração; Descartar restaura todos os valores", async () => {
    const user = userEvent.setup();
    setup("COORDINATOR", full);
    await ready();
    expect(screen.getByRole("button", { name: "Salvar alterações" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Descartar" })).toBeDisabled();
    await user.type(screen.getByLabelText(/^Nome da organização/), "!");
    await user.click(screen.getByRole("radio", { name: "Sim" }));
    expect(screen.getByRole("button", { name: "Salvar alterações" })).toBeEnabled();
    await user.click(screen.getByRole("button", { name: "Descartar" }));
    expect(screen.getByLabelText(/^Nome da organização/)).toHaveValue("Academia Alfa");
    expect(screen.getByRole("radio", { name: "Depende do plano" })).toBeChecked();
    expect(screen.getByRole("button", { name: "Salvar alterações" })).toBeDisabled();
    expect(writes).toEqual([]);
  });

  it("CA8: o 409 lista também as regras que diferem", async () => {
    const user = userEvent.setup();
    setup("COORDINATOR", { ...full, version: 3, lastChange: BIA, rules: { ...rules, deactivationDays: 60, crossUnitTraining: "denied" } });
    server.use(http.patch("/api/v1/organization", () => HttpResponse.json({ code: "EDIT_CONFLICT", message: "x", changed: false, fields: [], traceId: "t" }, { status: 409 })));
    await ready();
    await user.clear(screen.getByLabelText("Prazo para bloquear por atraso"));
    await user.type(screen.getByLabelText("Prazo para bloquear por atraso"), "45");
    await user.click(screen.getByRole("radio", { name: "Sim" }));
    await user.click(screen.getByRole("button", { name: "Salvar alterações" }));
    const dialog = await screen.findByRole("dialog", { name: DIALOG });
    const days = (await within(dialog).findByText("Prazo para bloquear por atraso")).closest("li")!;
    expect(days).toHaveTextContent("Seu valor: 45");
    expect(days).toHaveTextContent("Valor atual: 60");
    const cross = within(dialog).getByText("Treinar em outra unidade").closest("li")!;
    expect(cross).toHaveTextContent("Seu valor: Sim");
    expect(cross).toHaveTextContent("Valor atual: Não");
  });
});

describe("OrganizationSettingsPage: abas (#747)", () => {
  it.each(["/configuracoes/organizacao", "/configuracoes/organizacao?aba=nada"])("CA2: %s mostra a aba Geral, com as cinco abas na ordem e o h1 Organização", async (at) => {
    setup("COORDINATOR", full, undefined, at);
    await ready();
    const list = screen.getByRole("tablist", { name: "Seções da organização" });
    expect(within(list).getAllByRole("tab").map((t) => t.textContent)).toEqual(["Geral", "Modalidades", "Faixas etárias", "Termos", "Textos"]);
    expect(tab("Geral")).toHaveAttribute("aria-selected", "true");
    expect(screen.getByLabelText(/^Nome da organização/)).toHaveValue("Academia Alfa");
  });

  it("issue 627 CA14: Instagram sem https mostra o erro e recusa o Salvar; corrigido salva, o PATCH leva as redes e o valor fica depois de recarregar", async () => {
    const user = userEvent.setup();
    const first = setup("COORDINATOR", empty);
    await ready();
    expect(screen.getByRole("heading", { name: "Site e redes sociais", level: 2 })).toBeInTheDocument();
    const instagram = screen.getByLabelText("Instagram");
    await user.type(instagram, "instagram.com/x");
    expect(instagram).toHaveAccessibleDescription("Use um endereço completo, começando com https://");
    expect(screen.getByRole("button", { name: "Salvar alterações" })).toBeDisabled();
    await user.clear(instagram);
    await user.type(instagram, "https://instagram.com/x");
    expect(instagram).not.toHaveAttribute("aria-invalid");
    await user.click(screen.getByRole("button", { name: "Salvar alterações" }));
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
    await user.click(screen.getByRole("button", { name: "Salvar alterações" }));
    expect(await screen.findByText("URL recusada pelo servidor")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Descartar" }));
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
    for (const [name, id] of [["Modalidades", "modalidades"], ["Faixas etárias", "faixas-etarias"], ["Termos", "termos"], ["Textos", "textos"], ["Geral", "geral"], ["Faixas etárias", "faixas-etarias"]]) {
      await user.click(tab(name));
      await ready();
      expect(currentLocation().search).toBe(`?aba=${id}`);
      expect(tab(name)).toHaveAttribute("aria-selected", "true");
      expect(screen.getAllByRole("heading", { level: 1 }).map((h) => h.textContent)).toEqual(["Organização"]);
    }
    act(() => history(-1));
    await waitFor(() => expect(currentLocation().pathname).toBe("/antes"));
    first.unmount();
    setup("COORDINATOR", full, undefined, "/configuracoes/organizacao?aba=faixas-etarias");
    await ready();
    expect(tab("Faixas etárias")).toHaveAttribute("aria-selected", "true");
  });
});
