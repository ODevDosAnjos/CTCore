import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { PermissionsContext } from "@/features/permissions/usePermissions";
import * as session from "@/features/auth/SessionProvider";
import { ApiError } from "@/lib/api";
import { ActionError } from "./ActionError";

const TRACE = "a1b2c3d4-e5f6-7890";
const error = (code: string, status = 409) => new ApiError(status, code, [], TRACE);

function asCoordinator() {
  vi.spyOn(session, "useOptionalSession").mockReturnValue({
    state: { status: "ready", session: { activeLinkId: "l", links: [{ id: "l", role: "COORDINATOR" }] } },
  } as never);
}

describe("ActionError", () => {
  afterEach(() => vi.restoreAllMocks());

  it("CA2: inesperado diz que nada foi salvo, mostra os 8 caracteres e copia só eles", async () => {
    const user = userEvent.setup();
    render(<ActionError error={error("INTERNAL_ERROR", 500)} message="Texto da tela" />);
    expect(screen.getByRole("alert")).toHaveTextContent("nada foi salvo");
    expect(screen.getByText("a1b2c3d4")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Copiar Código" }));
    expect(await navigator.clipboard.readText()).toBe("a1b2c3d4");
  });

  it.each(["NETWORK", "TIMEOUT", "SERVER_DOWN"])("CA3: %s não afirma que nada foi salvo nem mostra código", (code) => {
    render(<ActionError error={error(code, 0)} />);
    expect(screen.getByRole("alert")).toHaveTextContent("não dá para saber se foi salvo");
    expect(screen.queryByText("a1b2c3d4")).not.toBeInTheDocument();
  });

  it("CA12: previsto traz a mensagem e o Como resolver, sem código; Esc fecha e devolve o foco (CA13)", async () => {
    const user = userEvent.setup();
    render(<ActionError error={error("TOO_MANY_REQUESTS", 429)} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Muitas tentativas");
    expect(screen.queryByText("a1b2c3d4")).not.toBeInTheDocument();
    const trigger = screen.getByRole("button", { name: "Como Resolver" });
    await user.click(trigger);
    expect(within(screen.getByRole("dialog")).getAllByRole("listitem")).toHaveLength(2);
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it("CA13: abaixo de 1024 px o painel de baixo fecha pelo botão", async () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener: () => {}, removeEventListener: () => {} }));
    const user = userEvent.setup();
    render(<ActionError error={error("TOO_MANY_REQUESTS", 429)} />);
    await user.click(screen.getByRole("button", { name: "Como Resolver" }));
    expect(screen.getByRole("dialog").className).toContain("bottom-0");
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Fechar" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  it("usa a mensagem e a ação da tela quando ela as dá", async () => {
    const onClick = vi.fn();
    render(<ActionError error={error("CHARGE_NOT_PAYABLE")} message="Texto da tela" action={{ label: "Atualizar", onClick }} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Texto da tela");
    await userEvent.setup().click(screen.getByRole("button", { name: "Atualizar" }));
    expect(onClick).toHaveBeenCalledOnce();
  });

  it("CA12: o atalho para outra tela só aparece para quem pode abri-la", () => {
    const view = () =>
      render(
        <MemoryRouter>
          <PermissionsContext.Provider value={{ permissions: { ORGANIZATION_SETTINGS: "FULL" } } as never}>
            <ActionError error={error("MODALITY_NOT_ACTIVE")} />
          </PermissionsContext.Provider>
        </MemoryRouter>,
      );
    const without = view();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Como Resolver" })).toBeInTheDocument();
    without.unmount();
    asCoordinator();
    view();
    expect(screen.getByRole("link", { name: "Ativar a Modalidade" })).toHaveAttribute("href", "/configuracoes/organizacao?aba=modalidades");
  });
});
