import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ToastProvider } from "@/components/ui/toast";
import { axeViolations } from "@/test/axe";
import { PaymentConnectionCard, type PaymentConnection } from "./PaymentConnectionCard";

// A confirmação de senha tem teste próprio; aqui ela só devolve o token.
vi.mock("@/features/auth/ReauthDialog", () => ({
  ReauthDialog: ({ onConfirmed }: { onConfirmed: (t: string) => void }) => <button onClick={() => onConfirmed("tok")}>Confirmar senha</button>,
}));

const make = (over: Partial<PaymentConnection> = {}): PaymentConnection => ({ status: "NOT_CONNECTED", at: null, by: null, connect: vi.fn(async () => {}), disconnect: vi.fn(async () => {}), ...over });
const show = (c: PaymentConnection) =>
  render(
    <ToastProvider>
      <PaymentConnectionCard connection={c} />
    </ToastProvider>,
  );

describe("PaymentConnectionCard (RF-PAG-01)", () => {
  it("nunca conectada: só Conectar, que chama a conexão", async () => {
    const c = make();
    show(c);
    expect(screen.queryByRole("button", { name: "Desconectar" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Conectar" }));
    expect(c.connect).toHaveBeenCalledTimes(1);
  });

  it("conectada: mostra a data e quem conectou; Desconectar pede a senha e manda o token", async () => {
    const c = make({ status: "CONNECTED", at: "2026-12-01T15:00:00Z", by: "Ana Souza" });
    show(c);
    expect(screen.getByText("Conectado em 01/12/2026 por Ana Souza.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reconectar" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Desconectar" }));
    await userEvent.click(screen.getByRole("button", { name: "Confirmar senha" }));
    await waitFor(() => expect(c.disconnect).toHaveBeenCalledWith("tok"));
  });

  it("desconectada e expirada: mostram o motivo e Reconectar, sem Desconectar", () => {
    const first = show(make({ status: "DISCONNECTED", at: "2026-12-02T15:00:00Z" }));
    expect(screen.getByText("A conta foi desconectada em 02/12/2026.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reconectar" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Desconectar" })).not.toBeInTheDocument();
    first.unmount();
    show(make({ status: "TOKEN_EXPIRED", at: "2026-12-03T15:00:00Z" }));
    expect(screen.getByText("Acesso expirado")).toBeInTheDocument();
    expect(screen.getByText(/O acesso à conta expirou em 03\/12\/2026/)).toBeInTheDocument();
  });

  it("falha ao conectar avisa e o botão volta a funcionar", async () => {
    const c = make({ connect: vi.fn().mockRejectedValue(new Error("x")) });
    show(c);
    await userEvent.click(screen.getByRole("button", { name: "Conectar" }));
    expect(await screen.findByText("Não foi possível conectar a conta agora. Tente de novo.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Conectar" })).toBeEnabled();
  });

  it("não tem violações no axe em nenhum estado", async () => {
    for (const status of ["NOT_CONNECTED", "CONNECTED", "DISCONNECTED", "TOKEN_EXPIRED"] as const) {
      const v = show(make({ status, at: "2026-12-01T15:00:00Z", by: "Ana Souza" }));
      expect(await axeViolations(v.container)).toEqual([]);
      v.unmount();
    }
  });
});
