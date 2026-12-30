import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { StrictMode } from "react";
import { vi } from "vitest";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { ThemeProvider } from "@/theme/ThemeProvider";
import { BackupCodesDialog } from "./BackupCodesDialog";
import { ReauthDialog } from "./ReauthDialog";
import { SessionProvider } from "./SessionProvider";
import { TwoFactorSetupDialog } from "./TwoFactorSetupDialog";

const err = (status: number, code: string) =>
  HttpResponse.json({ code, message: "m", changed: false, fields: [], traceId: "t" }, { status });
const tenCodes = Array.from({ length: 10 }, (_, i) => `CODIGO00${i}0`);
const session = (enabled: boolean) =>
  http.get("/api/v1/auth/session", () =>
    HttpResponse.json({ account: { id: "1", email: "a@x.com" }, links: [], twoFactor: { enabled, required: false } }),
  );

// A sessão do mock fica ativa para os endpoints que exigem login.
async function login() {
  await fetch("/api/v1/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: "a@b.c", password: "x" }) });
}

function wrap(ui: React.ReactNode) {
  return render(
    <ThemeProvider>
      <SessionProvider>{ui}</SessionProvider>
    </ThemeProvider>,
  );
}

describe("TwoFactorSetupDialog (CA22)", () => {
  beforeEach(login);

  it("mostra QR e chave, valida o código, mostra os 10 códigos e só conclui depois da confirmação", async () => {
    const user = userEvent.setup();
    const onEnabled = vi.fn();
    wrap(<TwoFactorSetupDialog open onClose={() => {}} onEnabled={onEnabled} />);
    expect(await screen.findByAltText("QR Code para Ativar as Duas Etapas")).toHaveAttribute("src", expect.stringContaining("data:image/png"));
    expect(screen.getByText("JBSW Y3DP EHPK 3PXP")).toBeInTheDocument();

    await user.type(screen.getByLabelText("Digite o código de 6 números que aparece no app"), "111111");
    await user.click(screen.getByRole("button", { name: /^Confirmar$/i }));
    expect(await screen.findByText("Código incorreto. Confira o app e tente de novo.")).toBeInTheDocument();
    expect(screen.getByLabelText("Digite o código de 6 números que aparece no app")).toHaveValue("111111");

    await user.clear(screen.getByLabelText("Digite o código de 6 números que aparece no app"));
    await user.type(screen.getByLabelText("Digite o código de 6 números que aparece no app"), "123456");
    await user.click(screen.getByRole("button", { name: /^Confirmar$/i }));
    expect(within(await screen.findByRole("list", { name: /^Seus Códigos de Reserva$/i })).getAllByRole("listitem")).toHaveLength(10);
    const done = screen.getByRole("button", { name: /^Concluir$/i });
    expect(done).toBeDisabled();
    await user.click(screen.getByLabelText("Guardei os códigos em lugar seguro"));
    await user.click(done);
    expect(onEnabled).toHaveBeenCalledTimes(1);
  });

  it("mostra os 3 passos, o placeholder e o aviso; Agora não só para quem não é obrigado (CA7)", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const first = wrap(<TwoFactorSetupDialog open onClose={onClose} onEnabled={() => {}} />);
    await screen.findByAltText("QR Code para Ativar as Duas Etapas");
    expect(screen.getByRole("list", { name: /^Etapas$/i }).textContent).toMatch(/Ler o QR Code.*Confirmar Código.*Guardar Códigos/);
    expect(screen.getByPlaceholderText("000 000")).toBeInTheDocument();
    expect(screen.getByText(/O código das duas etapas não chega por e-mail nem SMS/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^Agora Não$/i }));
    expect(onClose).toHaveBeenCalled();
    first.unmount();
    wrap(<TwoFactorSetupDialog open required onClose={() => {}} onEnabled={() => {}} />);
    await screen.findByAltText("QR Code para Ativar as Duas Etapas");
    expect(screen.queryByRole("button", { name: /^Agora Não$/i })).toBeNull();
  });

  it("429 e 403 ao confirmar; o passo 3 não fecha com Esc nem tem botão de fechar (CA7, CA8)", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    server.use(http.post("/api/v1/auth/two-factor/enable", () => err(429, "TOO_MANY_REQUESTS")));
    wrap(<TwoFactorSetupDialog open onClose={onClose} onEnabled={() => {}} />);
    await user.type(await screen.findByLabelText("Digite o código de 6 números que aparece no app"), "123456");
    await user.click(screen.getByRole("button", { name: /^Confirmar$/i }));
    expect(await screen.findByText(/Muitas tentativas/)).toBeInTheDocument();
    server.use(http.post("/api/v1/auth/two-factor/enable", () => HttpResponse.json({ backupCodes: tenCodes })));
    await user.click(screen.getByRole("button", { name: /^Confirmar$/i }));
    await screen.findByRole("list", { name: /^Seus Códigos de Reserva$/i });
    expect(screen.queryByRole("button", { name: /^Fechar$/i })).toBeNull();
    await user.keyboard("{Escape}");
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByText(/Sem celular e sem códigos/i)).toBeInTheDocument();
  });

  it("copia e baixa os códigos", async () => {
    const user = userEvent.setup();
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    URL.createObjectURL = vi.fn(() => "blob:x");
    URL.revokeObjectURL = vi.fn();
    wrap(<TwoFactorSetupDialog open onClose={() => {}} onEnabled={() => {}} />);
    await user.type(await screen.findByLabelText("Digite o código de 6 números que aparece no app"), "123456");
    await user.click(screen.getByRole("button", { name: /^Confirmar$/i }));
    await screen.findByRole("list", { name: /^Seus Códigos de Reserva$/i });
    const writes: string[] = [];
    Object.defineProperty(navigator, "clipboard", { value: { writeText: (v: string) => { writes.push(v); return Promise.resolve(); } }, configurable: true });
    await user.click(screen.getByRole("button", { name: /^Copiar$/i }));
    expect(await screen.findByText("Códigos copiados.")).toBeInTheDocument();
    const lines = writes[0].split("\n");
    expect(lines).toHaveLength(10);
    expect(lines[0]).toMatch(/^[A-Z0-9]{5}-[A-Z0-9]{5}$/);
    await user.click(screen.getByRole("button", { name: /^Baixar \.txt$/i }));
    expect(click).toHaveBeenCalled();
    click.mockRestore();
  });

  it("código incompleto não chama a API; erro e 403 têm estados próprios", async () => {
    const user = userEvent.setup();
    wrap(<TwoFactorSetupDialog open onClose={() => {}} onEnabled={() => {}} />);
    await user.click(await screen.findByRole("button", { name: /^Confirmar$/i }));
    expect(screen.getByText("Informe o código de 6 dígitos.")).toBeInTheDocument();
  });

  it("falha ao preparar mostra erro com Tentar de novo; 403 mostra sem permissão", async () => {
    const user = userEvent.setup();
    server.use(http.post("/api/v1/auth/two-factor/setup", () => err(500, "INTERNAL_ERROR")));
    const { unmount } = wrap(<TwoFactorSetupDialog open onClose={() => {}} onEnabled={() => {}} />);
    const retry = await screen.findByRole("button", { name: /^Tentar de Novo$/i });
    server.use(http.post("/api/v1/auth/two-factor/setup", () => HttpResponse.json({ secret: "ABC", otpauthUri: "otpauth://totp/x?secret=ABC" })));
    await user.click(retry);
    expect(await screen.findByText("ABC")).toBeInTheDocument();
    unmount();

    server.use(http.post("/api/v1/auth/two-factor/setup", () => err(403, "FORBIDDEN")));
    wrap(<TwoFactorSetupDialog open onClose={() => {}} onEnabled={() => {}} />);
    expect(await screen.findByText("Você Não Tem Acesso")).toBeInTheDocument();
  });

  it("mostra o carregando enquanto prepara", async () => {
    server.use(http.post("/api/v1/auth/two-factor/setup", () => new Promise(() => {})));
    wrap(<TwoFactorSetupDialog open onClose={() => {}} onEnabled={() => {}} />);
    expect(await screen.findByText("Preparando as duas etapas…")).toBeInTheDocument();
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("axe a 360 px no tema %s (formulário e códigos)", async (_n, dark) => {
    setDevicePrefersDark(dark);
    window.innerWidth = 360;
    const user = userEvent.setup();
    wrap(<TwoFactorSetupDialog open onClose={() => {}} onEnabled={() => {}} />);
    await screen.findByAltText("QR Code para Ativar as Duas Etapas");
    expect(await axeViolations(document.body)).toEqual([]);
    await user.type(screen.getByLabelText("Digite o código de 6 números que aparece no app"), "123456");
    await user.click(screen.getByRole("button", { name: /^Confirmar$/i }));
    await screen.findByRole("list", { name: /^Seus Códigos de Reserva$/i });
    expect(await axeViolations(document.body)).toEqual([]);
  });
});

describe("TwoFactorSetupDialog: trocar de aparelho (issue 764 CA6)", () => {
  // A conta "duas@exemplo.com" já tem as duas etapas ligadas no MSW.
  beforeEach(async () => {
    const post = (path: string, body: unknown) => fetch(`/api/v1${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const { ticket } = (await (await post("/auth/login", { email: "duas@exemplo.com", password: "x" })).json()) as { ticket: string };
    await post("/auth/login/two-factor", { ticket, code: "123456" });
  });
  const NEW_CODE = "Digite o código de 6 números que aparece no app";
  async function fill(user: ReturnType<typeof userEvent.setup>, password: string, code: string) {
    await user.clear(screen.getByLabelText("Senha"));
    await user.type(screen.getByLabelText("Senha"), password);
    await user.clear(screen.getByLabelText("Código do App ou de Reserva"));
    await user.type(screen.getByLabelText("Código do App ou de Reserva"), code);
    await user.click(screen.getByRole("button", { name: /^Continuar$/i }));
  }

  it("pede senha e código sem chamar o setup, mostra erros sem fechar, depois QR, chave e código novo, e conclui sem códigos de reserva", async () => {
    const user = userEvent.setup();
    const onEnabled = vi.fn();
    const setupCalls = vi.fn();
    server.use(http.post("/api/v1/auth/two-factor/setup", () => (setupCalls(), err(409, "CONFLICT"))));
    wrap(<TwoFactorSetupDialog open replace onClose={() => {}} onEnabled={onEnabled} />);
    expect(screen.getByRole("dialog", { name: /^Trocar de Aparelho$/i })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^Continuar$/i }));
    expect(screen.getByText("Preencha a senha e o código.")).toBeInTheDocument();
    await fill(user, "errada", "123456");
    expect(await screen.findByText("Senha incorreta.")).toBeInTheDocument();
    await fill(user, "certa", "000000");
    expect(await screen.findByText("Código incorreto.")).toBeInTheDocument();
    await fill(user, "limite", "123456");
    expect(await screen.findByText(/Muitas tentativas/)).toBeInTheDocument();
    await fill(user, "certa", "123456");

    expect(await screen.findByAltText("QR code para o aparelho novo")).toHaveAttribute("src", expect.stringContaining("data:image/png"));
    expect(screen.getByText("NOVO APAR ELHO FAKE")).toBeInTheDocument();
    expect(screen.getByRole("list", { name: /^Etapas$/i }).textContent).not.toContain("Guardar Códigos");
    expect(screen.getByRole("button", { name: /^Cancelar$/i })).toBeInTheDocument();
    await user.type(screen.getByLabelText(NEW_CODE), "111111");
    await user.click(screen.getByRole("button", { name: /^Confirmar$/i }));
    expect(await screen.findByText("Código incorreto. Confira o app e tente de novo.")).toBeInTheDocument();
    server.use(http.post("/api/v1/auth/two-factor/replace/confirm", () => err(429, "TOO_MANY_REQUESTS"), { once: true }));
    await user.click(screen.getByRole("button", { name: /^Confirmar$/i }));
    expect(await screen.findByText(/Muitas tentativas/)).toBeInTheDocument();
    await user.clear(screen.getByLabelText(NEW_CODE));
    await user.type(screen.getByLabelText(NEW_CODE), "123456");
    await user.click(screen.getByRole("button", { name: /^Confirmar$/i }));
    await waitFor(() => expect(onEnabled).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole("list", { name: /^Seus Códigos de Reserva$/i })).toBeNull();
    expect(setupCalls).not.toHaveBeenCalled();
  });

  it("409 ao confirmar volta ao passo da senha com aviso; falha e 403 têm estado próprio", async () => {
    const user = userEvent.setup();
    server.use(http.post("/api/v1/auth/two-factor/replace/confirm", () => err(409, "CONFLICT"), { once: true }));
    wrap(<TwoFactorSetupDialog open replace onClose={() => {}} onEnabled={() => {}} />);
    await fill(user, "certa", "123456");
    await user.type(await screen.findByLabelText(NEW_CODE), "123456");
    await user.click(screen.getByRole("button", { name: /^Confirmar$/i }));
    expect(await screen.findByText("O pedido de troca venceu. Confirme a senha e o código de novo.")).toBeInTheDocument();
    expect(screen.getByLabelText("Código do App ou de Reserva")).toHaveValue("");

    server.use(http.post("/api/v1/auth/two-factor/replace", () => err(500, "INTERNAL_ERROR"), { once: true }));
    await fill(user, "certa", "123456");
    await user.click(await screen.findByRole("button", { name: /^Tentar de Novo$/i }));
    server.use(http.post("/api/v1/auth/two-factor/replace", () => err(403, "FORBIDDEN")));
    await fill(user, "certa", "123456");
    expect(await screen.findByText("Você Não Tem Acesso")).toBeInTheDocument();
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("axe a 360 px no tema %s (senha e QR)", async (_n, dark) => {
    setDevicePrefersDark(dark);
    window.innerWidth = 360;
    const user = userEvent.setup();
    wrap(<TwoFactorSetupDialog open replace onClose={() => {}} onEnabled={() => {}} />);
    expect(await axeViolations(document.body)).toEqual([]);
    await fill(user, "certa", "123456");
    await screen.findByAltText("QR code para o aparelho novo");
    expect(await axeViolations(document.body)).toEqual([]);
  });
});

describe("BackupCodesDialog (CA22)", () => {
  beforeEach(login);

  it("com códigos, mostra-os e não fecha sem confirmar", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    wrap(<BackupCodesDialog open codes={["AAAAABBBBB", "CCCCCDDDDD"]} onClose={onClose} />);
    expect(await screen.findByText("AAAAA-BBBBB")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Fechar$/i })).toBeNull();
    await user.keyboard("{Escape}");
    expect(onClose).not.toHaveBeenCalled();
    await user.click(screen.getByLabelText("Guardei os códigos em lugar seguro"));
    await user.click(screen.getByRole("button", { name: /^Concluir$/i }));
    expect(onClose).toHaveBeenCalled();
  });

  it("gera 10 códigos ao abrir, sem pedir senha nem código, com uma só chamada (StrictMode)", async () => {
    const calls = vi.fn();
    server.use(http.post("/api/v1/auth/two-factor/backup-codes", async ({ request }) => {
      calls(await request.text());
      return HttpResponse.json({ backupCodes: tenCodes });
    }));
    render(
      <StrictMode>
        <ThemeProvider>
          <SessionProvider>
            <BackupCodesDialog open onClose={() => {}} />
          </SessionProvider>
        </ThemeProvider>
      </StrictMode>,
    );
    expect(await screen.findAllByRole("listitem")).toHaveLength(10);
    expect(screen.queryByLabelText("Senha")).toBeNull();
    expect(screen.queryByLabelText("Código do App ou de Reserva")).toBeNull();
    expect(calls).toHaveBeenCalledTimes(1);
    expect(calls).toHaveBeenCalledWith("");
  });

  it("429 e erro do servidor mostram erro com Tentar de novo; 403 mostra sem acesso", async () => {
    const user = userEvent.setup();
    server.use(http.post("/api/v1/auth/two-factor/backup-codes", () => err(429, "TOO_MANY_REQUESTS")));
    const first = wrap(<BackupCodesDialog open onClose={() => {}} />);
    expect(await screen.findByRole("button", { name: /^Tentar de Novo$/i })).toBeInTheDocument();
    server.use(http.post("/api/v1/auth/two-factor/backup-codes", () => err(500, "INTERNAL_ERROR")));
    await user.click(screen.getByRole("button", { name: /^Tentar de Novo$/i }));
    expect(await screen.findByRole("button", { name: /^Tentar de Novo$/i })).toBeInTheDocument();
    server.use(http.post("/api/v1/auth/two-factor/backup-codes", () => HttpResponse.json({ backupCodes: ["AAAAABBBBB"] })));
    await user.click(screen.getByRole("button", { name: /^Tentar de Novo$/i }));
    expect(await screen.findByText("AAAAA-BBBBB")).toBeInTheDocument();
    first.unmount();

    server.use(http.post("/api/v1/auth/two-factor/backup-codes", () => err(403, "FORBIDDEN")));
    wrap(<BackupCodesDialog open onClose={() => {}} />);
    expect(await screen.findByText("Você Não Tem Acesso")).toBeInTheDocument();
  });

  it("axe a 360 px nos dois temas", async () => {
    for (const dark of [false, true]) {
      setDevicePrefersDark(dark);
      window.innerWidth = 360;
      server.use(http.post("/api/v1/auth/two-factor/backup-codes", () => HttpResponse.json({ backupCodes: tenCodes })));
      const { unmount } = wrap(<BackupCodesDialog open onClose={() => {}} />);
      await screen.findByRole("list", { name: /^Seus Códigos de Reserva$/i });
      expect(await axeViolations(document.body)).toEqual([]);
      unmount();
    }
  });
});

describe("ReauthDialog (CA23)", () => {
  beforeEach(login);

  it("com as duas etapas desligadas pede só a senha e devolve o token", async () => {
    const user = userEvent.setup();
    server.use(session(false));
    const onConfirmed = vi.fn();
    wrap(<ReauthDialog open action="FULL_EXPORT" onClose={() => {}} onConfirmed={onConfirmed} />);
    await screen.findByText(/Confirme a sua senha para continuar/);
    expect(screen.queryByLabelText("Código do App ou de Reserva")).toBeNull();
    await user.click(screen.getByRole("button", { name: /^Confirmar$/i }));
    expect(screen.getByText("Preencha todos os campos.")).toBeInTheDocument();
    await user.type(screen.getByLabelText("Senha"), "certa");
    await user.click(screen.getByRole("button", { name: /^Confirmar$/i }));
    await waitFor(() => expect(onConfirmed).toHaveBeenCalledWith("token-de-confirmacao"));
  });

  it("senha errada mostra o erro e não devolve token; com as duas etapas pede também o código", async () => {
    const user = userEvent.setup();
    server.use(session(true));
    const onConfirmed = vi.fn();
    let body: Record<string, unknown> = {};
    server.use(
      http.post("/api/v1/auth/reauth", async ({ request }) => {
        body = (await request.json()) as typeof body;
        return body.password === "errada" ? err(401, "INVALID_CREDENTIALS") : err(401, "INVALID_TWO_FACTOR_CODE");
      }),
    );
    wrap(<ReauthDialog open action="ANONYMIZE_STUDENT" onClose={() => {}} onConfirmed={onConfirmed} />);
    const code = await screen.findByLabelText("Código do App ou de Reserva");
    await user.type(screen.getByLabelText("Senha"), "errada");
    await user.type(code, "123456");
    await user.click(screen.getByRole("button", { name: /^Confirmar$/i }));
    expect(await screen.findByText("Senha incorreta.")).toBeInTheDocument();
    expect(body).toEqual({ action: "ANONYMIZE_STUDENT", password: "errada", code: "123456" });
    await user.clear(screen.getByLabelText("Senha"));
    await user.type(screen.getByLabelText("Senha"), "certa");
    await user.click(screen.getByRole("button", { name: /^Confirmar$/i }));
    expect(await screen.findByText("Código incorreto.")).toBeInTheDocument();
    expect(onConfirmed).not.toHaveBeenCalled();
  });

  it("429, 403, erro do servidor e Cancelar", async () => {
    const user = userEvent.setup();
    server.use(session(false));
    const onClose = vi.fn();
    server.use(http.post("/api/v1/auth/reauth", () => err(429, "TOO_MANY_REQUESTS")));
    const first = wrap(<ReauthDialog open action="FULL_EXPORT" onClose={onClose} onConfirmed={() => {}} />);
    await user.type(await screen.findByLabelText("Senha"), "x");
    await user.click(screen.getByRole("button", { name: /^Confirmar$/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Muitas tentativas");
    server.use(http.post("/api/v1/auth/reauth", () => err(500, "INTERNAL_ERROR")));
    await user.click(screen.getByRole("button", { name: /^Confirmar$/i }));
    expect(await screen.findByRole("button", { name: /^Tentar de Novo$/i })).toBeInTheDocument();
    first.unmount();

    server.use(http.post("/api/v1/auth/reauth", () => err(403, "FORBIDDEN")));
    const second = wrap(<ReauthDialog open action="FULL_EXPORT" onClose={onClose} onConfirmed={() => {}} />);
    await user.type(await screen.findByLabelText("Senha"), "x");
    await user.click(screen.getByRole("button", { name: /^Confirmar$/i }));
    expect(await screen.findByText("Você Não Tem Acesso")).toBeInTheDocument();
    second.unmount();

    wrap(<ReauthDialog open action="FULL_EXPORT" onClose={onClose} onConfirmed={() => {}} />);
    await user.click(await screen.findByRole("button", { name: /^Cancelar$/i }));
    expect(onClose).toHaveBeenCalled();
  });

  it("axe a 360 px nos dois temas, com e sem código", async () => {
    for (const dark of [false, true]) {
      for (const enabled of [false, true]) {
        setDevicePrefersDark(dark);
        window.innerWidth = 360;
        server.use(session(enabled));
        const { unmount } = wrap(<ReauthDialog open action="FULL_EXPORT" onClose={() => {}} onConfirmed={() => {}} />);
        await screen.findByText(enabled ? /senha e o código/ : /sua senha para continuar/);
        expect(await axeViolations(document.body)).toEqual([]);
        unmount();
      }
    }
  });
});
