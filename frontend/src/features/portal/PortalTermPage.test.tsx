import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { App } from "@/App";
import { SessionProvider, type SessionView } from "@/features/auth/SessionProvider";
import { queryClient } from "@/lib/queryClient";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { portalShellOk } from "@/test/portalShell";
import { setDevicePrefersDark } from "@/test/device";
import { ThemeProvider } from "@/theme/ThemeProvider";
import type { PortalTermPending } from "./usePortalTerm";

// O Início do portal (#89) lê /portal/home; estes testes só olham a moldura e o termo.
const emptyHome = { reduced: false, students: [], familyOpenCents: 0, selectedStudentId: null, charges: { items: [], nextDueOn: null }, lessons: [], announcements: { unreadCount: 0, items: [] }, belts: [] };

const session = (role: string, name = "X"): SessionView => ({
  account: { id: "a", email: "x@x.com", name },
  links: [{ id: "l1", organizationId: "o", organizationName: "Alfa", role, unitIds: [] }],
  activeLinkId: "l1",
  twoFactor: { enabled: false, required: false },
});
const pending: PortalTermPending = {
  id: "s1",
  name: "Aluno Fictício",
  term: { version: 1, body: "Texto do termo.\nSegunda linha.", hash: "h1" },
  imageUse: { version: 1, body: "Texto do uso de imagem.", granted: false },
};

let list: PortalTermPending[];
let posts: { id: string; body: { version: number; hash?: string; imageUse: boolean } }[];

function setup(over: { role?: string; name?: string; initial?: PortalTermPending[]; get?: () => Response; post?: () => Response | undefined; path?: string } = {}) {
  queryClient.clear(); // cada abertura nova começa sem dado guardado
  list = over.initial ?? [pending];
  posts = [];
  server.use(
    portalShellOk, // só a tela inicial, depois do aceite, lê a moldura
    http.get("/api/v1/auth/session", () => HttpResponse.json(session(over.role ?? "STUDENT", over.name))),
    http.get("/api/v1/portal/term", over.get ?? (() => HttpResponse.json(list))),
    http.get("/api/v1/portal/modality-confirmations", () => HttpResponse.json([])),
    http.get("/api/v1/portal/home", () => HttpResponse.json(emptyHome)),
    http.post("/api/v1/portal/students/:id/term-acceptance", async ({ request, params }) => {
      const failure = over.post?.();
      if (failure) return failure;
      posts.push({ id: params.id as string, body: (await request.json()) as { version: number; hash?: string; imageUse: boolean } });
      list = list.filter((p) => p.id !== params.id);
      return HttpResponse.json({ studentId: params.id, version: 1, imageUse: false }, { status: 201 });
    }),
  );
  return render(
    <ThemeProvider>
      <MemoryRouter initialEntries={[over.path ?? "/portal/termo"]}>
        <SessionProvider>
          <App />
        </SessionProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
}
const heading = () => screen.findByRole("heading", { name: "Termo de Matrícula", level: 1 });

describe("PortalTermPage (RN-MAT-11, RN-POR-03)", () => {
  it("mostra o termo, aceita com a caixa de imagem separada e segue para o início", async () => {
    setup();
    await heading();
    expect(await screen.findByText(/Texto do termo\./)).toBeInTheDocument();
    const read = screen.getByLabelText("Li e aceito o termo de matrícula");
    const image = screen.getByLabelText(/Autorizo o uso de imagem/);
    expect(image).not.toBeChecked();
    const submit = screen.getByRole("button", { name: "Aceitar e Continuar" });
    expect(submit).toBeDisabled();
    await userEvent.click(read);
    await userEvent.click(image);
    await userEvent.click(submit);
    await screen.findByRole("heading", { name: /^Olá/, level: 1 });
    expect(posts).toEqual([{ id: "s1", body: { version: 1, hash: "h1", imageUse: true } }]);
  });

  it("um aluno: marca, abertura, as duas caixas em rolagem, Aceitar Todos, sem versão nem Baixar PDF (RNF-57)", async () => {
    setup();
    await heading();
    expect(screen.getByText("Antes de Começar")).toBeInTheDocument();
    expect(screen.getByTestId("term-bar")).toHaveClass("md:hidden"); // barra só no celular (R1)
    expect(screen.getByText("Leia e aceite o termo de matrícula da Alfa para liberar o portal.")).toBeInTheDocument();
    for (const name of ["Matrícula", "Uso de Imagem"]) expect(await screen.findByRole("region", { name })).toHaveAttribute("tabindex", "0");
    expect(screen.getByRole("region", { name: "Uso de Imagem" })).toHaveTextContent("Texto do uso de imagem.");
    expect(screen.getAllByRole("checkbox")).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Aceitar Todos" })).toBeInTheDocument();
    expect(screen.queryByText(/Versão \d|versão \d/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Baixar PDF" })).not.toBeInTheDocument();
    expect(screen.getByLabelText("Li e aceito o termo de matrícula")).toHaveAccessibleDescription("Fica registrado com data, hora e versão");
    expect(screen.getByLabelText("Autorizo o uso de imagem de Aluno Fictício (opcional)")).toHaveAccessibleDescription("Você pode revogar depois em Minha conta › Meus dados.");
    await userEvent.click(screen.getByLabelText(/Autorizo o uso de imagem/));
    expect(screen.getByRole("button", { name: "Aceitar e Continuar" })).toBeDisabled();
  });

  it("uso de imagem já concedido não aparece, nem o Aceitar Todos", async () => {
    setup({ initial: [{ ...pending, imageUse: { ...pending.imageUse, granted: true } }] });
    expect(await screen.findByRole("region", { name: "Matrícula" })).toBeInTheDocument();
    expect(screen.getAllByRole("checkbox")).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "Aceitar Todos" })).not.toBeInTheDocument();
  });

  it("responsável com um aluno recebe a abertura personalizada", async () => {
    setup({ role: "GUARDIAN", name: "Juliana Souza", initial: [{ ...pending, name: "Theo" }] });
    expect(await screen.findByText("Olá, Juliana! Para liberar o portal de Theo, leia e aceite o termo de matrícula da Alfa.")).toBeInTheDocument();
  });

  it("Sair encerra a sessão e leva ao login", async () => {
    server.use(http.post("/api/v1/auth/logout", () => new HttpResponse(null, { status: 204 })));
    setup();
    await heading();
    await userEvent.click(await screen.findByRole("button", { name: "Sair" }));
    await screen.findByRole("button", { name: "Entrar" });
  });

  const lia = { ...pending, id: "s2", name: "Lia Nogueira" };
  const davi = { ...pending, id: "s1", name: "Davi Nogueira" };
  const family = { role: "GUARDIAN", name: "Juliana Souza", initial: [davi, lia] };
  const acceptAll = async () => userEvent.click(await screen.findByRole("button", { name: "Aceitar Todos" }));
  const submitButton = () => screen.getByRole("button", { name: "Aceitar e Continuar" });

  it("dois filhos: quatro termos, Aceitar Todos só marca e um envio grava um aceite por aluno (CA1 a CA3, CA7)", async () => {
    setup(family);
    expect(await screen.findByText("Aceite o termo por cada um dos 2 alunos para liberar o portal.")).toBeInTheDocument();
    for (const name of ["Matrícula · Davi Nogueira", "Uso de imagem · Davi Nogueira", "Matrícula · Lia Nogueira", "Uso de imagem · Lia Nogueira"])
      expect(screen.getByRole("region", { name })).toHaveAttribute("tabindex", "0");
    const boxes = screen.getAllByRole("checkbox");
    expect(boxes).toHaveLength(4);
    for (const box of boxes) expect(box).not.toBeChecked();
    expect(screen.queryByText(/Falta Aceitar|Aceito Agora|[Vv]ersão \d/)).not.toBeInTheDocument();
    await acceptAll();
    for (const box of boxes) expect(box).toBeChecked();
    expect(posts).toEqual([]);
    await userEvent.click(submitButton());
    await screen.findByRole("heading", { name: /^Olá/, level: 1 });
    expect(posts).toEqual(["s1", "s2"].map((id) => ({ id, body: { version: 1, hash: "h1", imageUse: true } })));
  });

  it("o envio exige todas as caixas de matrícula e nenhuma de imagem (CA4)", async () => {
    setup(family);
    await userEvent.click(await screen.findByLabelText("Li e aceito o termo de matrícula de Davi Nogueira"));
    expect(submitButton()).toBeDisabled();
    await userEvent.click(screen.getByLabelText("Li e aceito o termo de matrícula de Lia Nogueira"));
    await userEvent.click(submitButton());
    await screen.findByRole("heading", { name: /^Olá/, level: 1 });
    expect(posts.map((p) => p.body.imageUse)).toEqual([false, false]);
  });

  it("409 no segundo aluno: o primeiro fica gravado, só o segundo volta, desmarcado na matrícula (CA6)", async () => {
    let attempts = 0;
    setup({
      ...family,
      post: () => {
        if (++attempts !== 2) return undefined;
        list = [{ ...lia, term: { version: 1, body: "Texto do termo atualizado.", hash: "h2" } }];
        return HttpResponse.json({ code: "TERMS_VERSION_CONFLICT" }, { status: 409 });
      },
    });
    await acceptAll();
    await userEvent.click(submitButton());
    expect(await screen.findByText("Texto do termo atualizado.")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("O termo mudou");
    expect(screen.queryByRole("region", { name: /Davi/ })).not.toBeInTheDocument();
    const read = screen.getByLabelText("Li e aceito o termo de matrícula");
    expect(read).not.toBeChecked();
    expect(screen.getByLabelText(/Autorizo o uso de imagem de Lia/)).toBeChecked();
    expect(submitButton()).toBeDisabled();
    await userEvent.click(read);
    await userEvent.click(submitButton());
    await screen.findByRole("heading", { name: /^Olá/, level: 1 });
    expect(posts).toEqual([
      { id: "s1", body: { version: 1, hash: "h1", imageUse: true } },
      { id: "s2", body: { version: 1, hash: "h2", imageUse: true } },
    ]);
  });

  it("sem aceite do uso de imagem, imageUse segue falso", async () => {
    setup();
    await heading();
    await userEvent.click(await screen.findByLabelText("Li e aceito o termo de matrícula"));
    await userEvent.click(screen.getByRole("button", { name: "Aceitar e Continuar" }));
    await screen.findByRole("heading", { name: /^Olá/, level: 1 });
    expect(posts[0].body.imageUse).toBe(false);
  });

  it("portal com termo pendente leva de qualquer tela ao aceite", async () => {
    setup({ path: "/" });
    await heading();
  });

  it("sem pendência a tela inicial abre; a tela de aceite mostra o vazio", async () => {
    setup({ initial: [], path: "/" });
    await screen.findByRole("heading", { name: /^Olá/, level: 1 });
  });

  it("vazio, erro com nova tentativa e sem permissão", async () => {
    const empty = setup({ initial: [] });
    expect(await screen.findByRole("heading", { name: "Nenhum Termo para Aceitar" })).toBeInTheDocument();
    empty.unmount();

    let calls = 0;
    const failing = setup({ get: () => (++calls === 1 ? new HttpResponse(null, { status: 500 }) : HttpResponse.json([pending])) });
    await userEvent.click(await screen.findByRole("button", { name: "Tentar de Novo" }));
    await screen.findByText(/Texto do termo\./);
    failing.unmount();

    setup({ role: "GUARDIAN", get: () => HttpResponse.json({ code: "FORBIDDEN" }, { status: 403 }) });
    expect(await screen.findByRole("heading", { name: "Você Não Tem Acesso" })).toBeInTheDocument();
  });

  it("falha no aceite mostra o erro e mantém a tela", async () => {
    setup({ post: () => new HttpResponse(null, { status: 500 }) });
    await heading();
    await userEvent.click(await screen.findByLabelText("Li e aceito o termo de matrícula"));
    await userEvent.click(screen.getByRole("button", { name: "Aceitar e Continuar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Não foi possível concluir e nada foi salvo");
    await waitFor(() => expect(screen.getByRole("button", { name: "Aceitar e Continuar" })).toBeEnabled());
  });

  it.each([false, true])("passa no axe (escuro: %s)", async (dark) => {
    setDevicePrefersDark(dark);
    const { container } = setup();
    await screen.findByText(/Texto do termo\./);
    expect(await axeViolations(container)).toEqual([]);
  });
});
