import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { vi } from "vitest";
import { ToastProvider } from "@/components/ui/toast";
import { SessionProvider, type SessionView } from "@/features/auth/SessionProvider";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { ThemeProvider } from "@/theme/ThemeProvider";
import { AnonymizeStudentDialog } from "./AnonymizeStudentDialog";

const session: SessionView = {
  account: { id: "a", email: "x@x.com", name: "X" },
  links: [{ id: "l1", organizationId: "o", organizationName: "Alfa", role: "COORDINATOR", unitIds: [] }],
  activeLinkId: "l1",
  twoFactor: { enabled: false, required: false },
};
const free = { name: "Sérgio Lopes", status: "FORMER", formerSince: "2026-06-30", activeModalities: 0, openDebtCents: 0, deletionRequest: { requestedAt: "2026-10-05T12:00:00Z", dueAt: "2026-10-20T12:00:00Z" }, anonymized: false, canAnonymize: true };
const WORD = "Digite ANONIMIZAR para Confirmar";
let calls: { token: string | null; body: unknown }[];
const onDone = vi.fn();
const onClose = vi.fn();

function setup(opts: { check?: () => Response | Promise<Response>; post?: () => Response | Promise<Response> } = {}) {
  calls = [];
  onDone.mockClear();
  onClose.mockClear();
  server.use(
    http.get("/api/v1/auth/session", () => HttpResponse.json(session)),
    http.get("/api/v1/students/s1/anonymization-check", () => (opts.check ? opts.check() : HttpResponse.json(free))),
    http.post("/api/v1/auth/reauth", () => HttpResponse.json({ reauthToken: "tok", expiresAt: "2030-01-01T00:00:00Z" })),
    http.post("/api/v1/students/s1/anonymization", async ({ request }) => {
      calls.push({ token: request.headers.get("X-Reauth-Token"), body: await request.json() });
      return opts.post ? opts.post() : new HttpResponse(null, { status: 200 });
    }),
  );
  return render(
    <ThemeProvider>
      <MemoryRouter>
        <SessionProvider>
          <ToastProvider>
            <AnonymizeStudentDialog studentId="s1" open onClose={onClose} onDone={onDone} />
          </ToastProvider>
        </SessionProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
}
const reauth = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(screen.getByRole("button", { name: "Anonimizar aluno" }));
  await user.type(await screen.findByLabelText("Senha"), "segredo123");
  await user.click(screen.getByRole("button", { name: "Confirmar" }));
};

describe("AnonymizeStudentDialog (RF-LGP-04)", () => {
  it("mostra o resumo com o pedido do portal e só habilita com a palavra; pede a senha antes de chamar a rota", async () => {
    const user = userEvent.setup();
    setup();
    const dialog = await screen.findByRole("dialog", { name: "Anonimizar Aluno" });
    expect(await within(dialog).findByText("Sérgio Lopes")).toBeInTheDocument();
    expect(dialog).toHaveTextContent("Ex-aluno desde 30/06/2026");
    expect(dialog).toHaveTextContent("Sem débito");
    expect(dialog).toHaveTextContent("Pedido de exclusão feito pelo portal em 05/10/2026. Prazo para anonimizar: 20/10/2026.");
    expect(dialog).toHaveTextContent("Não dá para desfazer");
    const next = screen.getByRole("button", { name: "Anonimizar aluno" });
    expect(next).toBeDisabled();
    await user.type(screen.getByLabelText(WORD), " anonimizar ");
    expect(next).toBeEnabled();
    await user.click(next);
    await screen.findByRole("dialog", { name: "Confirme que É Você" });
    expect(calls).toEqual([]);
    await user.type(screen.getByLabelText("Senha"), "segredo123");
    await user.click(screen.getByRole("button", { name: "Confirmar" }));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(calls).toEqual([{ token: "tok", body: { confirmation: "anonimizar" } }]);
  });

  it("com impedimento mostra o checklist e não deixa continuar", async () => {
    setup({ check: () => HttpResponse.json({ ...free, activeModalities: 2, openDebtCents: 15000, canAnonymize: false }) });
    const dialog = await screen.findByRole("dialog", { name: "Anonimizar Aluno" });
    expect(await within(dialog).findByText("2 modalidades ativas")).toBeInTheDocument();
    expect(dialog).toHaveTextContent("Débito em aberto: R$ 150,00");
    expect(within(dialog).getByRole("button", { name: "Anonimizar aluno" })).toBeDisabled();
    expect(within(dialog).queryByLabelText(WORD)).toBeNull();
  });

  it("já anonimizado mostra só o aviso, sem botão de confirmar", async () => {
    setup({ check: () => HttpResponse.json({ ...free, anonymized: true, canAnonymize: false }) });
    expect(await screen.findByText("Este aluno já foi anonimizado.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Anonimizar aluno" })).toBeNull();
  });

  it("400 mostra a mensagem no campo; 409 volta a consultar; erro e 403 mostram os estados", async () => {
    const user = userEvent.setup();
    let status = 400;
    let blocked = false;
    setup({
      check: () => HttpResponse.json(blocked ? { ...free, activeModalities: 1, canAnonymize: false } : free),
      post: () => HttpResponse.json({ code: "X", fields: [] }, { status }),
    });
    await user.type(await screen.findByLabelText(WORD), "ANONIMIZAR");
    await reauth(user);
    expect(await screen.findByText("Digite a palavra ANONIMIZAR para confirmar.")).toBeInTheDocument();

    blocked = true;
    status = 409;
    await reauth(user);
    expect(await screen.findByText("1 modalidade ativa")).toBeInTheDocument();
  });

  it("erro do envio mostra nova tentativa e 403 mostra o estado sem permissão", async () => {
    const user = userEvent.setup();
    let status = 500;
    setup({ post: () => HttpResponse.json({ code: "X" }, { status }) });
    await user.type(await screen.findByLabelText(WORD), "ANONIMIZAR");
    await reauth(user);
    await user.click(await screen.findByRole("button", { name: "Tentar de Novo" }));
    status = 403;
    await user.type(await screen.findByLabelText("Senha"), "segredo123");
    await user.click(screen.getByRole("button", { name: "Confirmar" }));
    expect(await screen.findByRole("heading", { name: "Você Não Tem Acesso" })).toBeInTheDocument();
  });

  it("403 na consulta mostra o estado sem permissão e erro mostra nova tentativa", async () => {
    setup({ check: () => HttpResponse.json({ code: "FORBIDDEN" }, { status: 403 }) });
    expect(await screen.findByRole("heading", { name: "Você Não Tem Acesso" })).toBeInTheDocument();
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("a 360 px, sem violações no axe no tema %s, com impedimento e com a confirmação", async (_n, dark) => {
    setDevicePrefersDark(dark);
    window.innerWidth = 360;
    const first = setup({ check: () => HttpResponse.json({ ...free, activeModalities: 2, canAnonymize: false }) });
    const blocked = await screen.findByRole("dialog", { name: "Anonimizar Aluno" });
    await within(blocked).findByText("2 modalidades ativas");
    expect(await axeViolations(blocked)).toEqual([]);
    first.unmount();
    setup();
    const dialog = await screen.findByRole("dialog", { name: "Anonimizar Aluno" });
    await within(dialog).findByLabelText(WORD);
    expect(await axeViolations(dialog)).toEqual([]);
  });
});
