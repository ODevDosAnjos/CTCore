import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { api, ApiError } from "@/lib/api";
import { setMockSubscriptionStatus, setScenarios } from "@/mocks/handlers";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { setup, view } from "./testSetup";
import type { SubscriptionStatus, SubscriptionView } from "./useSubscription";

// RF-ASS-05 / RN-ASS-09: o botão que escreve avisa antes do clique; a barreira segue sendo o servidor.
const reason = "Assinatura em somente leitura: pague a fatura para voltar a cadastrar e alterar.";
const as = (status: SubscriptionStatus): SubscriptionView => ({ ...view, status, notice: status });
const admin = (status: SubscriptionStatus): SubscriptionView => ({ ...as(status), billing: null, seatList: null });
const newCharge = () => screen.findByRole("button", { name: "Nova cobrança" });

describe("Somente leitura (RF-ASS-05)", () => {
  it("CA1/CA3: Nova cobrança fica desabilitada, focável, com o motivo; consulta e navegação seguem ativas", async () => {
    setup("COORDINATOR", "/cobrancas", { view: as("READ_ONLY") });
    const button = await newCharge();
    await waitFor(() => expect(button).toHaveAttribute("aria-disabled", "true"));
    expect(button).toHaveAccessibleDescription(reason);
    button.focus();
    expect(button).toHaveFocus();
    await userEvent.click(button);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    for (const link of screen.getAllByRole("link")) expect(link).not.toHaveAttribute("aria-disabled");
  });

  it("RN-ASS-28: em Cobranças, Nova cobrança segue travada e o pagamento pelo menu da linha conclui", async () => {
    const user = userEvent.setup();
    setScenarios(true);
    await fetch("/api/v1/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: "ana@exemplo.com", password: "segredo123" }) });
    // O servidor simulado recusa toda escrita que não seja uma das três, como o de verdade.
    setMockSubscriptionStatus("READ_ONLY");
    try {
      setup("COORDINATOR", "/cobrancas", { view: as("READ_ONLY") });
      const button = await newCharge();
      await waitFor(() => expect(button).toHaveAttribute("aria-disabled", "true"));
      await user.click((await screen.findAllByRole("button", { name: /^Ações da cobrança de / }))[0]!);
      await user.click(screen.getByRole("menuitem", { name: "Registrar Pagamento" }));
      const dialog = await screen.findByRole("dialog", { name: "Registrar Pagamento" });
      await user.click(within(dialog).getByRole("button", { name: "Registrar pagamento" }));
      expect(await within(dialog).findByText(/^Recibo Número \d+$/)).toBeInTheDocument();
      expect(button).toHaveAttribute("aria-disabled", "true");
    } finally {
      setMockSubscriptionStatus("ACTIVE");
    }
  });

  it.each(["ACTIVE", "OVERDUE"] as const)("CA4: %s não desabilita nada", async (status) => {
    setup("COORDINATOR", "/cobrancas", { view: as(status) });
    const button = await newCharge();
    await new Promise((r) => setTimeout(r, 50));
    expect(button).not.toHaveAttribute("aria-disabled");
  });

  it("CA5: o servidor recusa com a tela aberta; aviso, situação recarregada e botões desabilitados", async () => {
    let current = as("ACTIVE");
    setup("COORDINATOR", "/cobrancas");
    server.use(
      http.get("/api/v1/subscription", () => HttpResponse.json(current)),
      http.post("/api/v1/x", () => {
        current = as("READ_ONLY");
        return HttpResponse.json({ code: "SUBSCRIPTION_READ_ONLY", message: "x" }, { status: 403 });
      }),
    );
    const button = await newCharge();
    expect(button).not.toHaveAttribute("aria-disabled");
    await act(async () => {
      await expect(api("/x", { method: "POST" })).rejects.toBeInstanceOf(ApiError);
    });
    expect(await screen.findByText(/esta ação não foi feita/)).toBeInTheDocument();
    await waitFor(() => expect(button).toHaveAttribute("aria-disabled", "true"));
    expect(await screen.findByRole("region", { name: "Aviso da assinatura" })).toBeInTheDocument();
  });

  it("CA6: depois de pagar (escrita com sucesso) a situação volta a ACTIVE e o botão fica ativo, sem recarregar", async () => {
    let current = as("READ_ONLY");
    setup("COORDINATOR", "/cobrancas");
    server.use(
      http.get("/api/v1/subscription", () => HttpResponse.json(current)),
      http.post("/api/v1/subscription/invoices/i3/payments", () => {
        current = as("ACTIVE");
        return HttpResponse.json({ status: "PAID" });
      }),
    );
    const button = await newCharge();
    await waitFor(() => expect(button).toHaveAttribute("aria-disabled", "true"));
    await act(async () => void (await api("/subscription/invoices/i3/payments", { method: "POST", body: {} })));
    await waitFor(() => expect(button).not.toHaveAttribute("aria-disabled"));
    expect(screen.queryByRole("region", { name: "Aviso da assinatura" })).not.toBeInTheDocument();
  });

  it("CA8/R6: o Administrador vê o aviso sem Pagar fatura e o botão segue desabilitado", async () => {
    setup("ADMINISTRATOR", "/cobrancas", { view: admin("READ_ONLY") });
    const region = await screen.findByRole("region", { name: "Aviso da assinatura" });
    expect(region).toHaveTextContent("Avise o Coordenador da organização.");
    expect(screen.queryByRole("link", { name: "Pagar fatura" })).not.toBeInTheDocument();
    expect(await newCharge()).toHaveAttribute("aria-disabled", "true");
  });

  it("R2/CA3: a tela Assinatura não é barrada (os dados de cobrança e o cancelamento seguem ativos)", async () => {
    setup("COORDINATOR", "/configuracoes/assinatura?aba=pagamento", { view: as("READ_ONLY") });
    const change = await screen.findByRole("button", { name: "Cancelar Assinatura" });
    await new Promise((r) => setTimeout(r, 50));
    expect(change).not.toHaveAttribute("aria-disabled");
  });

  it.each([false, true])("CA9: Cobranças em somente leitura passa no axe (tema escuro: %s)", async (dark) => {
    setDevicePrefersDark(dark);
    const { container } = setup("COORDINATOR", "/cobrancas", { view: as("READ_ONLY") });
    const button = await newCharge();
    await waitFor(() => expect(button).toHaveAttribute("aria-disabled", "true"));
    expect(await axeViolations(container)).toEqual([]);
  });
});
