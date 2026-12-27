import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { vi } from "vitest";
import { SessionProvider } from "@/features/auth/SessionProvider";
import { endExpired, setSessionExpiredHandler } from "@/lib/api";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { ToastProvider } from "@/components/ui/toast";
import { ThemeProvider } from "@/theme/ThemeProvider";
import { PrivacyTab } from "./PrivacyTab";

const URL_EXPORT = "/api/v1/auth/data-export";

async function setup(portal = false, email = "a@b.c") {
  await fetch("/api/v1/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password: "x" }) });
  return render(
    <ThemeProvider>
      <MemoryRouter>
        <SessionProvider>
          <ToastProvider><PrivacyTab portal={portal} /></ToastProvider>
        </SessionProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
}
const button = () => screen.getByRole("button", { name: "Baixar Meus Dados" });

// issue 764, CA10 e CA11
describe("PrivacyTab: Baixar meus dados", () => {
  const saved: { name: string; blob: Blob }[] = [];
  let blob: Blob;
  beforeEach(() => {
    saved.length = 0;
    URL.createObjectURL = vi.fn((b: Blob | MediaSource) => ((blob = b as Blob), "blob:x"));
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      saved.push({ name: this.download, blob });
    });
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("fica desabilitado enquanto prepara e salva o arquivo com o conteúdo da resposta", async () => {
    let release = () => {};
    const gate = new Promise<void>((r) => (release = r));
    server.use(http.get(URL_EXPORT, async () => {
      await gate;
      return HttpResponse.json({ account: { email: "ana@exemplo.com" } });
    }));
    await setup();
    await userEvent.setup().click(button());
    expect(screen.getByRole("button", { name: /Preparando o arquivo/ })).toHaveAttribute("aria-busy", "true");
    release();
    await waitFor(() => expect(saved).toHaveLength(1));
    expect(saved[0].name).toBe("meus-dados-ctcore.json");
    expect(saved[0].blob.type).toBe("application/json");
    expect(JSON.parse(await saved[0].blob.text())).toEqual({ account: { email: "ana@exemplo.com" } });
    await waitFor(() => expect(button()).toBeEnabled());
  });

  it("falha mostra o aviso de erro e dá para baixar de novo", async () => {
    const user = userEvent.setup();
    server.use(http.get(URL_EXPORT, () => new HttpResponse(null, { status: 500 }), { once: true }));
    await setup();
    await user.click(button());
    expect(await screen.findByRole("alert")).toHaveTextContent("Não foi possível concluir e nada foi salvo");
    await user.click(button());
    await waitFor(() => expect(saved).toHaveLength(1));
    expect(screen.getByTestId("toast-live")).toHaveTextContent("Arquivo com os seus dados baixado.");
  });

  it("403 mostra sem permissão", async () => {
    server.use(http.get(URL_EXPORT, () => new HttpResponse(null, { status: 403 })));
    await setup();
    await userEvent.setup().click(button());
    expect(await screen.findByText("Você Não Tem Acesso")).toBeInTheDocument();
    expect(saved).toEqual([]);
  });

  it("401 não mostra erro da tela: a leitura espera o login (issue 1192)", async () => {
    setSessionExpiredHandler(() => true);
    let live = false;
    server.use(http.get(URL_EXPORT, () => (live ? HttpResponse.json({}) : HttpResponse.json({ code: "UNAUTHENTICATED" }, { status: 401 }))));
    await setup();
    await userEvent.setup().click(button());
    expect(await screen.findByRole("button", { name: /Preparando o arquivo/ })).toBeInTheDocument();
    live = true;
    endExpired(true);
    await waitFor(() => expect(saved).toHaveLength(1));
    setSessionExpiredHandler(undefined);
  });

  it.each([false, true])("sem violações no axe a 360 px, com o botão e com o erro (escuro: %s)", async (dark) => {
    setDevicePrefersDark(dark);
    window.innerWidth = 360;
    server.use(http.get(URL_EXPORT, () => new HttpResponse(null, { status: 500 })));
    const { container } = await setup();
    expect(await axeViolations(container)).toEqual([]);
    await userEvent.setup().click(button());
    await screen.findByRole("alert");
    expect(await axeViolations(container)).toEqual([]);
  });
});

// issue 117, CA10
describe("PrivacyTab no portal: Baixar meus dados", () => {
  const URL_PORTAL = "/api/v1/portal/data-export";
  const names: string[] = [];
  const aluno = () => setup(true, "aluno@exemplo.com");
  beforeEach(() => {
    names.length = 0;
    URL.createObjectURL = vi.fn(() => "blob:x");
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      names.push(this.download);
    });
    server.use(
      http.get("/api/v1/portal/students", () => HttpResponse.json([{ id: "s1", name: "Aluno", self: true }])),
      http.get("/api/v1/portal/account-deletion", () => HttpResponse.json({ organizations: [] })),
    );
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("mostra o cartão ao lado de Excluir minha conta e salva o arquivo do portal", async () => {
    await aluno();
    expect(screen.getByRole("heading", { name: "Baixar Meus Dados", level: 2 })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Excluir Minha Conta", level: 2 })).toBeInTheDocument();
    await userEvent.setup().click(button());
    await waitFor(() => expect(names).toEqual(["meus-dados-ctcore.json"]));
    expect(screen.getByTestId("toast-live")).toHaveTextContent("Arquivo com os seus dados baixado.");
  });

  it("500 mostra o erro com nova tentativa, que baixa o arquivo", async () => {
    const user = userEvent.setup();
    server.use(http.get(URL_PORTAL, () => new HttpResponse(null, { status: 500 }), { once: true }));
    await aluno();
    await user.click(button());
    await user.click(await screen.findByRole("button", { name: /Tentar de novo/i }));
    await waitFor(() => expect(names).toHaveLength(1));
  });

  it("403 mostra sem permissão", async () => {
    server.use(http.get(URL_PORTAL, () => new HttpResponse(null, { status: 403 })));
    await aluno();
    await userEvent.setup().click(button());
    expect(await screen.findByText("Você Não Tem Acesso")).toBeInTheDocument();
    expect(names).toEqual([]);
  });

  it("sem aluno ligado diz que não há dados e não tem botão", async () => {
    server.use(http.get("/api/v1/portal/students", () => HttpResponse.json([])));
    await aluno();
    expect(await screen.findByText("Não há dados de aluno ligados à sua conta nesta academia.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Baixar Meus Dados" })).not.toBeInTheDocument();
  });
});
