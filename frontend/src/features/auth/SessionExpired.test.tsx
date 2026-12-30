import { useState } from "react";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { ActionError } from "@/components/errors/ActionError";
import { Modal } from "@/components/Modal";
import { Field, Input } from "@/components/ui/field";
import { api, getConnection } from "@/lib/api";
import { useApiQuery } from "@/lib/useApiQuery";
import { queryClient } from "@/lib/queryClient";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { ThemeProvider } from "@/theme/ThemeProvider";
import { LoginPage } from "./LoginPage";
import { RequireSession } from "./RequireSession";
import { SessionProvider, type SessionView } from "./SessionProvider";

// Issue 1192 (RN-ACE-19): a sessão vence com a tela aberta e o login aparece por cima dela.
const link = (id: string, organizationName: string, role = "ADMINISTRATOR") => ({ id, organizationId: `o-${id}`, organizationName, role, unitIds: [], unitNames: ["Centro"] });
const person = (id: string, links: SessionView["links"], over: Partial<SessionView> = {}): SessionView => ({
  account: { id, email: `${id}@exemplo.test`, name: id }, links, activeLinkId: links.length === 1 ? links[0].id : null, twoFactor: { enabled: false, required: false }, platform: null, ...over,
});
const ana = person("ana", [link("a1", "Academia Alfa")]);
const bia = person("bia", [link("b1", "Academia Beta")]);
const vera = person("vera", [link("v1", "Academia Alfa"), link("v2", "Academia Beta")]);
const dono = person("dono", [], { platform: { role: "OWNER" } });
const suporte = person("suporte", [], { platform: { role: "SUPPORT" } });
const people = [ana, bia, vera, dono, suporte];

const err = (code: string, status = 401) => HttpResponse.json({ code, message: "m", changed: false, fields: [], traceId: "t" }, { status });

let current: SessionView | null;
let posts: { by: string; body: unknown }[];
let reads: string[];
let twoFactor: boolean;
let ticketValid: boolean;
let codes: string[];

beforeEach(() => {
  codes = [];
  posts = [];
  reads = [];
  twoFactor = false;
  ticketValid = true;
  let ticket: SessionView | undefined;
  server.use(
    http.get("/api/v1/auth/session", () => (current ? HttpResponse.json(current) : err("UNAUTHENTICATED"))),
    http.post("/api/v1/auth/login", async ({ request }) => {
      const { email, password } = (await request.json()) as { email: string; password: string };
      if (password === "errada") return err("INVALID_CREDENTIALS");
      ticket = people.find((p) => p.account.email === email);
      if (twoFactor) return HttpResponse.json({ twoFactorRequired: true, ticket: "bilhete", backupCodesRemaining: 8 });
      return HttpResponse.json((current = ticket!));
    }),
    http.post("/api/v1/auth/login/two-factor", async ({ request }) => {
      if (!ticketValid) return err("TWO_FACTOR_TICKET_INVALID");
      if (((await request.json()) as { code: string }).code !== "123456") return err("INVALID_TWO_FACTOR_CODE");
      return HttpResponse.json((current = ticket!));
    }),
    http.post("/api/v1/auth/login/code/request", () => HttpResponse.json({ message: "ok" })),
    http.post("/api/v1/auth/login/code", async ({ request }) => {
      const { email, code } = (await request.json()) as { email: string; code: string };
      codes.push(code);
      if (code !== "123456") return err("INVALID_LOGIN_CODE");
      ticket = people.find((p) => p.account.email === email);
      if (twoFactor) return HttpResponse.json({ twoFactorRequired: true, ticket: "bilhete", backupCodesRemaining: 8 });
      return HttpResponse.json((current = ticket!));
    }),
    http.put("/api/v1/auth/session/link", async ({ request }) => {
      const { linkId } = (await request.json()) as { linkId: string };
      return HttpResponse.json((current = { ...current!, activeLinkId: linkId }));
    }),
    http.get("/api/v1/coisas", ({ request }) => {
      if (!current) return err("UNAUTHENTICATED");
      reads.push(`${current.account.id}/${current.activeLinkId}${new URL(request.url).search}`);
      return current.links.length > 1 && !current.activeLinkId ? err("FORBIDDEN", 403) : HttpResponse.json({ text: `Dados de ${current.account.id} em ${current.activeLinkId}` });
    }),
    http.post("/api/v1/coisas", async ({ request }) => {
      const body = await request.json();
      posts.push({ by: current?.account.id ?? "ninguém", body });
      return current ? new HttpResponse(null, { status: 204 }) : err("UNAUTHENTICATED");
    }),
  );
});

function Form() {
  const [name, setName] = useState("");
  const [failure, setFailure] = useState<unknown>(null);
  const [saved, setSaved] = useState(false);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        setFailure(null);
        api("/coisas", { method: "POST", body: { name } }).then(() => setSaved(true), setFailure);
      }}
    >
      <Field label="Nome">{(c) => <Input {...c} value={name} onChange={(e) => setName(e.target.value)} />}</Field>
      {failure != null && <ActionError error={failure} />}
      {saved && <p>Gravado</p>}
      <button type="submit">Salvar</button>
    </form>
  );
}

function Screen() {
  const { search } = useLocation();
  const q = useApiQuery<{ text: string }>(`/coisas${search}`);
  const [open, setOpen] = useState(false);
  return (
    <main>
      <h1>Tela</h1>
      <p>{q.data?.text ?? q.status}</p>
      <button onClick={q.reload}>Reler</button>
      <button onClick={() => setOpen(true)}>Abrir janela</button>
      {open ? (
        <Modal open onOpenChange={setOpen} title="Janela">
          <Form />
        </Modal>
      ) : (
        <Form />
      )}
    </main>
  );
}

function Where() {
  const l = useLocation();
  return <p data-testid="where">{l.pathname + l.search}</p>;
}

const HERE = "/tela?busca=jo&aba=dois";

async function open(session: SessionView, path = HERE) {
  current = session;
  const view = render(
    <ThemeProvider>
      <MemoryRouter initialEntries={[path]}>
        <SessionProvider>
          <Routes>
            <Route path="/entrar" element={<LoginPage />} />
            <Route element={<RequireSession />}>
              <Route path="/" element={<h1>Início</h1>} />
              <Route path="/tela" element={<Screen />} />
            </Route>
          </Routes>
          <Where />
        </SessionProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
  await screen.findByText(new RegExp(`Dados de ${session.account.id}`));
  return { ...view, user: userEvent.setup() };
}
type User = ReturnType<typeof userEvent.setup>;

const overlay = () => screen.findByRole("dialog", { name: "Sua Sessão Venceu" });
const closed = () => waitFor(() => expect(screen.queryByText("Entre de novo para continuar de onde parou.")).toBeNull());
async function enter(user: User, password = "segredo") {
  const box = within(await overlay());
  await user.type(box.getByLabelText("Senha"), password);
  await user.click(box.getByRole("button", { name: "Entrar" }));
}
async function comeBack() {
  await act(async () => void window.dispatchEvent(new Event("focus")));
}

describe("sessão vencida ao ler", () => {
  it("CA1: login com aviso e o e-mail; depois, a mesma tela no mesmo endereço, já carregada", async () => {
    const { user } = await open(ana);
    current = null;
    await user.click(screen.getByRole("button", { name: "Reler" }));
    const box = within(await overlay());
    expect(box.getByRole("heading", { level: 1, name: "Sua Sessão Venceu" })).toBeInTheDocument();
    expect(box.getByLabelText("E-mail")).toHaveValue("ana@exemplo.test");
    expect(box.getByLabelText("E-mail")).toHaveAttribute("readonly");
    await enter(user);
    await closed();
    expect(screen.getByTestId("where")).toHaveTextContent(HERE);
    expect(screen.getByText("Dados de ana em a1")).toBeInTheDocument();
    expect(new Set(reads)).toEqual(new Set(["ana/a1?busca=jo&aba=dois"]));
  });

  it("CA8: senha errada fica no login, sem fechar nem repetir o aviso", async () => {
    const { user } = await open(ana);
    current = null;
    await user.click(screen.getByRole("button", { name: "Reler" }));
    await enter(user, "errada");
    expect(await screen.findByText("E-mail ou senha incorretos.")).toBeInTheDocument();
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
  });

  it("CA8: sessão substituída por outro aparelho segue como antes, mesmo com o login por cima", async () => {
    const { user } = await open(ana);
    current = null;
    await user.click(screen.getByRole("button", { name: "Reler" }));
    await overlay();
    server.use(http.get("/api/v1/auth/session", () => err("SESSION_REPLACED")));
    await comeBack();
    expect(await screen.findByText("Sua sessão foi encerrada porque esta conta entrou em outro aparelho.")).toBeInTheDocument();
    expect(screen.getByTestId("where")).toHaveTextContent(/^\/entrar$/);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("sessão vencida, entrando com um código (issue 1286)", () => {
  async function toCode(session: SessionView = ana) {
    const view = await open(session);
    current = null;
    await view.user.click(screen.getByRole("button", { name: "Reler" }));
    const box = within(await overlay());
    await view.user.click(box.getByRole("button", { name: "Entrar com um Código" }));
    return view;
  }
  const askCode = async (user: User) => {
    await user.click(await screen.findByRole("button", { name: "Enviar Código" }));
    return screen.findByLabelText("Código do E-mail");
  };

  it("o e-mail é o da conta, e o código devolve à mesma tela", async () => {
    const { user } = await toCode();
    const email = await screen.findByLabelText("E-mail");
    expect(email).toHaveValue("ana@exemplo.test");
    expect(email).toHaveAttribute("readonly");
    await waitFor(() => expect(email).toHaveFocus());
    expect(screen.getByRole("heading", { level: 1, name: "Sua Sessão Venceu" })).toBeInTheDocument();
    const code = await askCode(user);
    await waitFor(() => expect(code).toHaveFocus());
    await user.type(code, "123456");
    await closed();
    expect(screen.getByTestId("where")).toHaveTextContent(HERE);
    expect(screen.getByText("Dados de ana em a1")).toBeInTheDocument();
  });

  it("Entrar com a Senha volta à senha, com o foco nela", async () => {
    const { user } = await toCode();
    await user.click(await screen.findByRole("button", { name: "Entrar com a Senha" }));
    await waitFor(() => expect(screen.getByLabelText("Senha")).toHaveFocus());
    expect(screen.getByRole("button", { name: "Entrar" })).toBeInTheDocument();
  });

  it("com as duas etapas, pede o autenticador sem sair da tela de trás", async () => {
    twoFactor = true;
    ticketValid = false;
    const { user } = await toCode();
    await user.type(await askCode(user), "123456");
    expect(await screen.findByText("Código do e-mail confirmado. Para entrar, digite o código de 6 números do seu app autenticador.")).toBeInTheDocument();
    await user.type(screen.getByLabelText("Código"), "123456");
    expect(await screen.findByText("A verificação venceu. Entre de novo.")).toBeInTheDocument();
    expect(screen.getByTestId("where")).toHaveTextContent(HERE);
    expect(screen.getByRole("dialog", { name: "Sua Sessão Venceu" })).toBeInTheDocument();
  });

  it("se a volta à tela falha, tentar de novo não repete o código, que só vale uma vez", async () => {
    const { user } = await open({ ...vera, activeLinkId: "v1" });
    // a conta de dois vínculos volta sem nenhum ativo, e a escolha do de antes falha uma vez
    server.use(http.put("/api/v1/auth/session/link", () => err("INTERNAL_ERROR", 500), { once: true }));
    current = null;
    await user.click(screen.getByRole("button", { name: "Reler" }));
    await user.click(within(await overlay()).getByRole("button", { name: "Entrar com um Código" }));
    await user.type(await askCode(user), "123456");
    await user.click(await screen.findByRole("button", { name: "Tentar de Novo" }));
    await closed();
    expect(codes).toEqual(["123456"]);
    expect(screen.getByText("Dados de vera em v1")).toBeInTheDocument();
  });
});

describe("sessão vencida ao salvar", () => {
  it.each([["na página", false], ["numa janela", true]])("CA2 e CA3: %s, o formulário fica e a gravação não é repetida sozinha", async (_n, modal) => {
    const { user } = await open(ana);
    if (modal) await user.click(screen.getByRole("button", { name: "Abrir janela" }));
    await user.type(screen.getByLabelText("Nome"), "Fulano");
    current = null;
    await user.click(screen.getByRole("button", { name: "Salvar" }));
    await enter(user);
    await closed();
    expect(screen.getByLabelText("Nome")).toHaveValue("Fulano");
    expect(screen.getByText(/Sua sessão venceu e nada foi salvo/)).toBeInTheDocument();
    expect(posts).toEqual([{ by: "ninguém", body: { name: "Fulano" } }]);
    await user.click(screen.getByRole("button", { name: "Salvar" }));
    expect(await screen.findByText("Gravado")).toBeInTheDocument();
    expect(posts).toHaveLength(2);
    expect(posts[1]).toEqual({ by: "ana", body: { name: "Fulano" } });
  });

  it("CA3: com as duas etapas, bilhete vencido volta à senha e o código certo volta ao formulário", async () => {
    twoFactor = true;
    ticketValid = false;
    const { user } = await open(ana);
    await user.type(screen.getByLabelText("Nome"), "Fulano");
    current = null;
    await user.click(screen.getByRole("button", { name: "Salvar" }));
    await enter(user);
    await user.type(await screen.findByLabelText("Código"), "123456");
    await screen.findByLabelText("Senha");
    ticketValid = true;
    await enter(user);
    await user.type(await screen.findByLabelText("Código"), "123456");
    await closed();
    expect(screen.getByLabelText("Nome")).toHaveValue("Fulano");
    expect(posts).toHaveLength(1);
  });

  it("CA4: com vários vínculos volta ao de antes, sem a página de escolha e sem leitura no meio", async () => {
    const { user } = await open({ ...vera, activeLinkId: "v2" });
    await user.type(screen.getByLabelText("Nome"), "Fulano");
    current = null;
    await user.click(screen.getByRole("button", { name: "Salvar" }));
    await enter(user);
    await closed();
    expect(screen.getByLabelText("Nome")).toHaveValue("Fulano");
    expect(screen.queryByText("Onde você quer entrar?")).toBeNull();
    await waitFor(() => expect(screen.getByText("Dados de vera em v2")).toBeInTheDocument());
    expect(reads.filter((r) => r.startsWith("vera/null"))).toEqual([]);
  });

  it("CA4: falha ao voltar ao vínculo aparece no login, que deixa tentar de novo", async () => {
    const { user } = await open({ ...vera, activeLinkId: "v2" });
    await user.type(screen.getByLabelText("Nome"), "Fulano");
    current = null;
    server.use(http.put("/api/v1/auth/session/link", () => err("INTERNAL_ERROR", 500), { once: true }));
    await user.click(screen.getByRole("button", { name: "Salvar" }));
    await enter(user);
    await user.click(await screen.findByRole("button", { name: "Tentar de Novo" }));
    await closed();
    expect(screen.getByLabelText("Nome")).toHaveValue("Fulano");
  });
});

describe("os dados de uma pessoa não ficam para outra", () => {
  /** Preenche, deixa a sessão vencer e abre o login por cima. */
  async function filledAndExpired(session: SessionView) {
    const view = await open(session);
    await view.user.type(screen.getByLabelText("Nome"), "Segredo");
    current = null;
    await view.user.click(screen.getByRole("button", { name: "Salvar" }));
    await overlay();
    expect(posts).toHaveLength(1);
    return view;
  }
  /** A tela da pessoa anterior sumiu: formulário, dado guardado e nenhum envio novo. */
  async function nothingLeft(user: User, owner: string) {
    expect(await screen.findByRole("heading", { name: "Início" })).toBeInTheDocument();
    expect(screen.getByTestId("where")).toHaveTextContent(/^\/$/);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByDisplayValue("Segredo")).toBeNull();
    expect(JSON.stringify(queryClient.getQueryCache().getAll().map((q) => q.state.data))).not.toContain(`Dados de ${owner}`);
    await user.click(document.body);
    expect(posts).toHaveLength(1);
  }

  it.each([
    ["outra conta", ana, bia],
    ["a mesma conta em outro vínculo", { ...vera, activeLinkId: "v1" }, { ...vera, activeLinkId: "v2" }],
    ["outra conta do painel, também sem vínculo", dono, suporte],
  ])("CA6: em outra aba entrou %s", async (_n, before, after) => {
    const { user } = await filledAndExpired(before);
    current = after;
    await comeBack();
    await nothingLeft(user, `${before.account.id} em ${before.activeLinkId}`);
  });

  it.each([
    ["outra conta", ana, bia],
    ["a mesma conta em outro vínculo", { ...vera, activeLinkId: "v1" }, { ...vera, activeLinkId: "v2" }],
    ["outra conta do painel, também sem vínculo", dono, suporte],
  ])("CA6: sem ter vencido nesta aba, voltar a ela com %s também descarta a tela", async (_n, before, after) => {
    const { user } = await open(before);
    await user.type(screen.getByLabelText("Nome"), "Segredo");
    current = after;
    await comeBack();
    expect(await screen.findByRole("heading", { name: "Início" })).toBeInTheDocument();
    expect(screen.queryByDisplayValue("Segredo")).toBeNull();
    expect(JSON.stringify(queryClient.getQueryCache().getAll().map((q) => q.state.data))).not.toContain(`Dados de ${before.account.id} em ${before.activeLinkId}`);
    expect(posts).toEqual([]);
  });

  it.each([
    ["outra conta", ana, bia],
    ["outra conta do painel, também sem vínculo", dono, suporte],
  ])("CA5: Entrar com Outra Conta leva ao login limpo e %s não vê nada da anterior", async (_n, before, after) => {
    const { user } = await filledAndExpired(before);
    await user.click(screen.getByRole("button", { name: "Entrar com Outra Conta" }));
    expect(screen.getByTestId("where")).toHaveTextContent(/^\/entrar$/);
    expect(screen.getByLabelText("E-mail")).toHaveValue("");
    await user.type(screen.getByLabelText("E-mail"), after.account.email);
    await user.type(screen.getByLabelText("Senha"), "segredo");
    await user.click(screen.getByRole("button", { name: "Entrar" }));
    await nothingLeft(user, before.account.id);
  });

  it("CA6: a mesma conta no mesmo vínculo em outra aba fecha o login sozinha e mantém o formulário", async () => {
    await filledAndExpired(ana);
    current = ana;
    await comeBack();
    await closed();
    expect(screen.getByLabelText("Nome")).toHaveValue("Segredo");
    expect(posts).toHaveLength(1);
  });

  it("a volta à aba com a sessão igual não mexe na tela", async () => {
    const { user } = await open(ana);
    await user.type(screen.getByLabelText("Nome"), "Fulano");
    await comeBack();
    expect(screen.getByLabelText("Nome")).toHaveValue("Fulano");
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("a pessoa volta à tela parada", () => {
  it.each(["focus", "visibilitychange"])("CA9: %s mostra o login sem clique", async (event) => {
    await open(ana);
    current = null;
    await act(async () => void (event === "focus" ? window : document).dispatchEvent(new Event(event)));
    expect(await overlay()).toBeInTheDocument();
  });

  it("CA9: falha de rede na conferência não mostra nada", async () => {
    await open(ana);
    const asked = vi.fn();
    server.use(http.get("/api/v1/auth/session", () => (asked(), HttpResponse.error())));
    await comeBack();
    await waitFor(() => expect(asked).toHaveBeenCalledOnce());
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(getConnection()).toBe("ok");
  });
});

describe("acessibilidade do login por cima (CA13)", () => {
  it.each([["a página", false], ["uma janela aberta", true]])("com %s atrás, teclado e leitor de tela só alcançam o login", async (_n, modal) => {
    const { user } = await open(ana);
    if (modal) await user.click(screen.getByRole("button", { name: "Abrir janela" }));
    const field = screen.getByLabelText("Nome");
    await user.type(field, "Fulano");
    current = null;
    await user.keyboard("{Enter}");
    const box = await overlay();
    expect(within(box).getByLabelText("Senha")).toHaveFocus();
    // leitor de tela: nada atrás está na árvore de acessibilidade
    expect(field.closest('[aria-hidden="true"]')).not.toBeNull();
    expect(screen.queryByRole("textbox", { name: "Nome" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Tela" })).toBeNull();
    expect(screen.getAllByRole("dialog")).toEqual([box]);
    // teclado: Tab e Shift+Tab dão a volta dentro do login, e Esc não fecha nada
    for (const shift of [false, true])
      for (let i = 0; i < 12; i++) {
        await user.tab({ shift });
        expect(box).toContainElement(document.activeElement as HTMLElement);
      }
    await user.keyboard("{Escape}");
    expect(screen.getAllByRole("dialog")).toEqual([box]);
    act(() => field.focus());
    expect(box).toContainElement(document.activeElement as HTMLElement);
    await enter(user);
    await closed();
    // de volta: o que estava atrás responde de novo e o foco volta ao campo
    await waitFor(() => expect(screen.getByRole("textbox", { name: "Nome" })).toHaveFocus());
    expect(field).toHaveValue("Fulano");
    expect(!!screen.queryByRole("dialog", { name: "Janela" })).toBe(modal);
  });

  it.each([false, true])("sem violações no axe a 360 px (escuro: %s)", async (dark) => {
    setDevicePrefersDark(dark);
    window.innerWidth = 360;
    const { user, baseElement } = await open(ana);
    current = null;
    await user.click(screen.getByRole("button", { name: "Reler" }));
    await overlay();
    expect(await axeViolations(baseElement)).toEqual([]);
  });

  it("Esqueci Minha Senha abre em outra aba, para não perder a tela", async () => {
    const { user } = await open(ana);
    current = null;
    await user.click(screen.getByRole("button", { name: "Reler" }));
    const forgot = within(await overlay()).getByRole("link", { name: "Esqueci Minha Senha" });
    expect(forgot).toHaveAttribute("target", "_blank");
    expect(forgot).toHaveAttribute("rel", "noopener");
  });
});
