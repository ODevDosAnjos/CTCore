import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { App } from "@/App";
import { SessionProvider, type SessionView } from "@/features/auth/SessionProvider";
import { mockPermissions } from "@/mocks/permissions";
import { server } from "@/mocks/server";
import { expectTeacherAtHome, portalShellOk } from "@/test/portalShell";
import { axeViolations } from "@/test/axe";
import { LocationProbe, currentLocation } from "@/test/location";
import { setDevicePrefersDark } from "@/test/device";
import { ThemeProvider } from "@/theme/ThemeProvider";
import type { TermsVersion, TermsView } from "./useTerms";

const session = (role: string): SessionView => ({
  account: { id: "a", email: "x@x.com", name: "X" },
  links: [{ id: "l1", organizationId: "o", organizationName: "Alfa", role, unitIds: [] }],
  activeLinkId: "l1",
  twoFactor: { enabled: false, required: false },
});
const MODEL: TermsVersion = { version: 0, body: "Texto padrão da plataforma para o termo.", reaccept: false, publishedAt: null, publishedBy: null, acceptances: 0 };
const v1: TermsVersion = { version: 1, body: "Primeira versão publicada do termo.", reaccept: false, publishedAt: "2026-03-01T12:00:00Z", publishedBy: "Ana", acceptances: 96 };

let versions: TermsVersion[];
let posts: { kind: string; body: { body: string; reaccept: boolean } }[];

const unitPreview = (id: string, name: string, legalName: string | null) => ({
  id,
  name,
  values: { unidade: name, razao_social: legalName ?? "não informado", cnpj: "11.222.333/0001-81", endereco: "Rua Fictícia, 1" },
  missing: legalName ? [] : ["razao_social"],
});
const UNITS = [unitPreview("u1", "Centro", "Centro Ltda"), unitPreview("u2", "Norte", null)];

const view = (role: string, kind = "ENROLLMENT"): TermsView => ({
  canManage: role === "COORDINATOR",
  current: versions[0] ?? MODEL,
  versions,
  units: kind === "ENROLLMENT" ? UNITS : [],
});

function setup(role: string, over: { get?: () => Response | Promise<Response>; post?: (n: number) => Response | undefined; initial?: TermsVersion[]; at?: string } = {}) {
  versions = over.initial ?? [];
  posts = [];
  server.use(
    http.get("/api/v1/auth/session", () => HttpResponse.json(session(role))),
    portalShellOk, // o Professor usa a moldura do portal (issue 789)
    http.get("/api/v1/permissions", () => HttpResponse.json({ permissions: mockPermissions(role) })),
    http.get("/api/v1/units/reachable", () => HttpResponse.json({ allUnits: false, units: [] })),
    http.get("/api/v1/organization/terms/:kind", over.get ?? (({ params }) => HttpResponse.json(view(role, params.kind as string)))),
    http.post("/api/v1/organization/terms/:kind/versions", async ({ request, params }) => {
      const body = (await request.json()) as { body: string; reaccept: boolean };
      posts.push({ kind: params.kind as string, body });
      const failure = over.post?.(posts.length);
      if (failure) return failure;
      const created = { version: (versions[0]?.version ?? 0) + 1, body: body.body, reaccept: body.reaccept, publishedAt: "2026-04-01T12:00:00Z", publishedBy: "X", acceptances: 0 };
      versions = [created, ...versions];
      return HttpResponse.json(created, { status: 201 });
    }),
  );
  return render(
    <ThemeProvider>
      <MemoryRouter initialEntries={[over.at ?? "/configuracoes/organizacao?aba=termos"]}>
        <LocationProbe />
        <SessionProvider>
          <App />
        </SessionProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
}

const ready = async () => {
  await screen.findByRole("heading", { name: /^Organização$/i, level: 1 });
  // O título é o mesmo em todas as abas: espera o conteúdo da aba.
  await waitFor(() => expect(screen.queryByText("Carregando…")).toBeNull());
};
const editor = () => screen.findByLabelText("Texto do Termo");
const publishButton = () => screen.getByRole("button", { name: /^Publicar versão [0-9]+$/i });

describe("TermsTab", () => {
  it("CA9: sem versão publicada mostra o histórico vazio e o texto padrão no editor; publicar começa desabilitado", async () => {
    setup("COORDINATOR");
    await ready();
    expect(await editor()).toHaveValue(MODEL.body);
    expect(screen.getByRole("heading", { name: /^Nenhuma versão publicada ainda$/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/Só para novos alunos/i)).not.toBeChecked();
    expect(screen.getByLabelText(/Todos aceitam de novo/i)).not.toBeChecked();
    expect(publishButton()).toBeDisabled();
  });

  it("CA9: publica com a escolha de reaceite; a atual e o histórico se atualizam sem recarregar; o botão volta a desabilitar", async () => {
    const user = userEvent.setup();
    setup("COORDINATOR", { initial: [v1] });
    const box = await editor();
    expect(box).toHaveValue(v1.body);
    expect(publishButton()).toBeDisabled();
    await user.clear(box);
    await user.type(box, "Segunda versão do termo, com mais texto.");
    expect(publishButton()).toBeDisabled();
    await user.click(screen.getByLabelText(/Todos aceitam de novo/i));
    expect(publishButton()).toBeEnabled();
    await user.click(publishButton());
    expect(await screen.findByText("Nova versão publicada.")).toBeInTheDocument();
    expect(posts).toEqual([{ kind: "ENROLLMENT", body: { body: "Segunda versão do termo, com mais texto.", reaccept: true } }]);
    expect(screen.getByText(/Versão 2 publicada em/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Publicar Versão 3$/i })).toBeDisabled();
    expect(screen.getByRole("cell", { name: /^2$/i })).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: /^96$/i })).toBeInTheDocument();
    expect(publishButton()).toBeDisabled();
  });

  it("CA9: a aba do termo de uso de imagem lê e publica o outro tipo", async () => {
    const user = userEvent.setup();
    setup("COORDINATOR");
    await ready();
    await user.click(screen.getByRole("tab", { name: /^Uso de Imagem$/i }));
    const box = await editor();
    await user.clear(box);
    await user.type(box, "Texto novo do termo de imagem.");
    await user.click(screen.getByLabelText(/Só para novos alunos/i));
    await user.click(screen.getByRole("button", { name: /^Publicar Versão 1$/i }));
    await screen.findByText("Nova versão publicada.");
    expect(posts[0].kind).toBe("IMAGE_USE");
  });

  it("CA9: erro 400 e 409 do servidor aparecem na tela", async () => {
    const user = userEvent.setup();
    setup("COORDINATOR", {
      post: (n) => HttpResponse.json({ code: n === 1 ? "VALIDATION_ERROR" : "TERMS_VERSION_CONFLICT", fields: [] }, { status: n === 1 ? 400 : 409 }),
    });
    const box = await editor();
    await user.clear(box);
    await user.type(box, "Texto novo com mais de vinte letras.");
    await user.click(screen.getByLabelText(/Só para novos alunos/i));
    await user.click(publishButton());
    expect(await screen.findByRole("alert")).toHaveTextContent("de 20 a 20.000 caracteres");
    await user.click(publishButton());
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Outra pessoa publicou"));
    expect(versions).toEqual([]);
  });

  it("769 CA6: o campo entra no cursor ou no lugar da seleção, e a prévia segue o texto em edição e a unidade escolhida", async () => {
    const user = userEvent.setup();
    setup("COORDINATOR", { initial: [{ ...v1, body: "Contratante: XXX. Fim do termo." }] });
    const box = (await editor()) as HTMLTextAreaElement;
    box.setSelectionRange(13, 16);
    await user.click(screen.getByRole("button", { name: /^Inserir o campo Razão social$/i }));
    expect(box).toHaveValue("Contratante: {razao_social}. Fim do termo.");
    await waitFor(() => expect(box.selectionStart).toBe(27));
    box.setSelectionRange(0, 0);
    await user.click(screen.getByRole("button", { name: /^Inserir o campo Nome da unidade$/i }));
    expect(box).toHaveValue("{unidade}Contratante: {razao_social}. Fim do termo.");
    expect(screen.getByTestId("terms-preview")).toHaveTextContent("CentroContratante: Centro Ltda. Fim do termo.");
    expect(screen.queryByText(/sai como “não informado”/)).toBeNull();
    await user.selectOptions(screen.getByLabelText("Unidade da Prévia"), "Norte");
    expect(screen.getByTestId("terms-preview")).toHaveTextContent("NorteContratante: não informado. Fim do termo.");
    expect(screen.getByText("Nesta unidade sai como “não informado”: Razão Social.")).toBeInTheDocument();
  });

  it("769 CA4: campo recusado pelo servidor avisa sobre o campo; uso de imagem não tem campos nem prévia", async () => {
    const user = userEvent.setup();
    setup("COORDINATOR", { post: () => HttpResponse.json({ code: "VALIDATION_ERROR", fields: [{ field: "body", message: "campo automático desconhecido: {telefone}" }] }, { status: 400 }) });
    const box = await editor();
    await user.clear(box);
    await user.type(box, "Texto com campo que o servidor recusa.");
    await user.click(screen.getByLabelText(/Só para novos alunos/i));
    await user.click(publishButton());
    expect(await screen.findByRole("alert")).toHaveTextContent("campo automático que não existe");
    await user.click(screen.getByRole("tab", { name: /^Uso de Imagem$/i }));
    await screen.findByRole("tab", { name: /^Uso de Imagem$/i, selected: true });
    await editor();
    expect(screen.queryByRole("heading", { name: /^Prévia por Unidade$/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Inserir o campo/ })).toBeNull();
  });

  it("769 CA6: o Administrador tem a prévia da versão atual, sem botões de campo; sem unidade ao alcance, o cartão diz", async () => {
    const first = setup("ADMINISTRATOR", { initial: [{ ...v1, body: "Unidade contratante: {unidade}." }] });
    expect(await screen.findByTestId("terms-preview")).toHaveTextContent("Unidade contratante: Centro.");
    expect(screen.queryByRole("button", { name: /^Inserir o campo/ })).toBeNull();
    first.unmount();
    setup("ADMINISTRATOR", { get: () => HttpResponse.json({ ...view("ADMINISTRATOR"), units: [] }) });
    expect(await screen.findByText("Nenhuma unidade ativa ao seu alcance para a prévia.")).toBeInTheDocument();
  });

  it("CA9: o Administrador vê o texto e o histórico, sem editor, rascunho, botão nem escolha", async () => {
    setup("ADMINISTRATOR", { initial: [v1] });
    await ready();
    expect(await screen.findByRole("cell", { name: /^96$/i })).toBeInTheDocument();
    expect(screen.queryByLabelText("Texto do Termo")).toBeNull();
    expect(screen.queryByRole("button", { name: /^Publicar versão/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Salvar rascunho/ })).toBeNull();
    expect(screen.queryByRole("radio")).toBeNull();
    expect(screen.getAllByText(v1.body)).toHaveLength(2); // texto atual e prévia
    expect(screen.queryByText(/O uso de imagem é uma caixa separada/)).not.toBeInTheDocument();
  });

  it("CA1, CA2, CA3, CA6: sem subtítulo, abas com sublinhado, sem barra de formatação nem rascunho (RNF-57), linha da versão e rodapé lado a lado; sem nota nas duas abas", async () => {
    const user = userEvent.setup();
    setup("COORDINATOR", { initial: [v1] });
    await ready();
    expect(screen.queryByText(/cada alteração vira uma nova versão/)).not.toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /^Termo de Matrícula$/i })).toHaveAttribute("aria-selected", "true");
    expect(screen.queryByRole("toolbar", { name: /^Formatação do Texto$/i })).toBeNull();
    expect(screen.getByText(/Versão 1 publicada em .+ por Ana/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Salvar rascunho$/i })).toBeNull();
    expect(screen.getByRole("button", { name: /^Publicar Versão 2$/i })).toBeInTheDocument();
    expect(screen.queryByText(/O uso de imagem é uma caixa separada/)).not.toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: /^Uso de Imagem$/i }));
    expect(await screen.findByRole("tab", { name: /^Uso de Imagem$/i, selected: true })).toBeInTheDocument();
    expect(screen.queryByText(/O uso de imagem é uma caixa separada/)).not.toBeInTheDocument();
  });

  it("CA3: sem versão publicada, a linha traz a mensagem do texto padrão e o botão é Publicar versão 1", async () => {
    setup("COORDINATOR");
    await ready();
    expect(await screen.findByText(/Ainda não há versão publicada/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Publicar Versão 1$/i })).toBeDisabled();
    expect(screen.getByText("Ao Publicar a Versão 1")).toBeInTheDocument();
  });

  it("CA5, CA13: a tabela mostra versão, data e aceites; as opções são botões de opção do componente base", async () => {
    const mk = (version: number, acceptances: number): TermsVersion => ({ ...v1, version, acceptances });
    setup("COORDINATOR", { initial: [mk(3, 187), mk(2, 142), mk(1, 96)] });
    await editor();
    const rows = screen.getAllByRole("row").slice(1).map((r) => r.textContent);
    expect(rows).toEqual(["301/03/2026187", "201/03/2026142", "101/03/202696"]);
    expect(screen.getAllByRole("radio")).toHaveLength(2);
    expect(screen.getByText("Quem já aceitou continua na versão 3")).toBeInTheDocument();
  });

  it("CA9: carregando, erro com nova tentativa e sem permissão", async () => {
    const user = userEvent.setup();
    let calls = 0;
    setup("COORDINATOR", { get: () => (++calls === 1 ? HttpResponse.json({ code: "INTERNAL_ERROR" }, { status: 500 }) : HttpResponse.json(view("COORDINATOR"))) });
    expect(screen.getByRole("status")).toHaveTextContent("Carregando");
    const retry = await screen.findByRole("button", { name: /^Tentar de Novo$/i });
    expect(screen.getByRole("tablist", { name: /^Seções da Organização$/i })).toBeInTheDocument();
    await user.click(retry);
    expect(await editor()).toBeInTheDocument();
  });

  it("CA9: o 403 do servidor mostra o estado sem permissão", async () => {
    setup("COORDINATOR", { get: () => HttpResponse.json({ code: "FORBIDDEN" }, { status: 403 }) });
    expect(await screen.findByRole("heading", { name: /^Você Não Tem Acesso$/i })).toBeInTheDocument();
    expect(screen.getByRole("tablist", { name: /^Seções da Organização$/i })).toBeInTheDocument();
  });

  it("#747 CA4: o tipo de termo fica em ?termo= sem sair da aba, vale depois de recarregar e o inválido é o de matrícula", async () => {
    const user = userEvent.setup();
    const first = setup("COORDINATOR");
    await ready();
    await user.click(screen.getByRole("tab", { name: /^Uso de Imagem$/i }));
    expect(currentLocation().search).toBe("?aba=termos&termo=IMAGE_USE");
    expect(screen.getByRole("tab", { name: /^Termos$/i })).toHaveAttribute("aria-selected", "true");
    first.unmount();
    for (const [at, kind] of [
      ["/configuracoes/organizacao?aba=termos&termo=IMAGE_USE", "Uso de Imagem"],
      ["/configuracoes/organizacao?aba=termos&termo=nada", "Termo de Matrícula"],
      ["/configuracoes/termos?aba=IMAGE_USE", "Termo de Matrícula"], // D4: a busca do endereço antigo é descartada
    ]) {
      const view = setup("COORDINATOR", { at });
      await ready();
      expect(screen.getByRole("tab", { name: kind })).toHaveAttribute("aria-selected", "true");
      expect(screen.getByRole("tab", { name: /^Termos$/i })).toHaveAttribute("aria-selected", "true");
      view.unmount();
    }
  });

  it("#747 CA5, CA6: o endereço antigo leva à aba Termos, com Organização marcada no menu; Professor não entra", async () => {
    for (const role of ["COORDINATOR", "ADMINISTRATOR"]) {
      const view = setup(role, { at: "/configuracoes/termos" });
      await ready();
      expect(currentLocation().pathname + currentLocation().search).toBe("/configuracoes/organizacao?aba=termos");
      expect(screen.getByRole("tab", { name: /^Termos$/i })).toHaveAttribute("aria-selected", "true");
      expect(screen.getAllByRole("link", { name: /^Organização$/i })[0]).toHaveAttribute("aria-current", "page");
      expect(screen.queryByRole("link", { name: /^Termos$/i })).toBeNull();
      view.unmount();
    }
    for (const at of ["/configuracoes/termos", "/configuracoes/organizacao?aba=termos"]) {
      const view = setup("TEACHER", { at });
      await expectTeacherAtHome();
      expect(screen.queryByRole("tablist")).toBeNull();
      view.unmount();
    }
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("CA9: a 360 px não tem violações no axe no tema %s, para quem edita e para quem consulta", async (_n, dark) => {
    setDevicePrefersDark(dark);
    window.innerWidth = 360;
    const first = setup("COORDINATOR", { initial: [v1] });
    await editor();
    expect(await axeViolations(first.container)).toEqual([]);
    first.unmount();
    const second = setup("ADMINISTRATOR", { initial: [v1] });
    await screen.findByRole("cell", { name: /^96$/i });
    expect(await axeViolations(second.container)).toEqual([]);
  });
});
