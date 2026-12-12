import { fireEvent, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { UnitPaymentsTab } from "./UnitPaymentsTab";
import type { TabProps } from "./unitDraft";
import { renderTab, unitFixture } from "./unitTabKit";

const stub = { at: null, by: null, connect: async () => {}, disconnect: async () => {} };
const tab = (connected: boolean) => (p: TabProps) => <UnitPaymentsTab {...p} connection={{ ...stub, status: connected ? "CONNECTED" : "NOT_CONNECTED" }} />;

describe("UnitPaymentsTab (R4)", () => {
  it("#748 CA2: vencimento e taxa de matrícula ficam no último cartão, depois da chave Pix; o valor só é editável com a taxa ligada", async () => {
    const user = userEvent.setup();
    const { draft } = renderTab(tab(true));
    const headings = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    expect(headings.at(-1)).toBe("Cobrança");
    expect(headings).toHaveLength(5);
    expect(screen.getByLabelText("Dia de Vencimento")).toHaveValue("10");
    expect(screen.queryByRole("button", { name: "Dia 20" })).not.toBeInTheDocument(); // issue 651: um dia só, sem a grade
    fireEvent.change(screen.getByLabelText("Dia de Vencimento"), { target: { value: "20" } });
    expect(draft().dueDay).toBe(20);
    expect(screen.getByLabelText("Valor da Taxa")).toBeDisabled();
    await user.click(screen.getByRole("switch", { name: "Cobrar Taxa de Matrícula" }));
    fireEvent.change(screen.getByLabelText("Valor da Taxa"), { target: { value: "15000" } });
    expect(draft()).toMatchObject({ enrollmentFeeEnabled: true, enrollmentFeeCents: 15000 });
  });

  it("CA6: a taxa por meio não passa de R$ 1.000,00 e a de matrícula de R$ 1.000.000,00", async () => {
    const user = userEvent.setup();
    renderTab(tab(true));
    const dinheiro = screen.getByLabelText("Dinheiro");
    await user.clear(dinheiro);
    await user.type(dinheiro, "1000001");
    expect(dinheiro).toHaveValue("R$ 1.000,00");
    await user.click(screen.getByRole("switch", { name: "Cobrar Taxa de Matrícula" }));
    const taxa = screen.getByLabelText("Valor da Taxa");
    await user.clear(taxa);
    await user.type(taxa, "1000000001");
    expect(taxa).toHaveValue("R$ 1.000.000,00");
  });

  it("CA9: nunca conectado mostra Desconectado, Conectar e as quatro consequências", () => {
    renderTab(tab(false));
    expect(screen.getByText("Desconectado")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Conectar" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Desconectar" })).not.toBeInTheDocument();
    const effects = screen.getByRole("heading", { name: "Enquanto Estiver Desconectado" }).closest("section")!;
    expect(effects.querySelectorAll("li")).toHaveLength(4);
    expect(effects).toHaveTextContent("Ninguém desta unidade é bloqueado por atraso.");
  });

  it("CA9: conectado mostra Conectado, Reconectar e Desconectar e nenhum cartão de consequências", () => {
    renderTab(tab(true));
    expect(screen.getByText("Conectado")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reconectar" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Desconectar" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Enquanto Estiver Desconectado" })).not.toBeInTheDocument();
  });

  it("CA10: a coluna de exemplo e a faixa do portal seguem as taxas", () => {
    const { draft } = renderTab(tab(true), unitFixture({ feesCents: { ...unitFixture().settings.feesCents, pix: 90, creditCard: 630 } }));
    const row = (name: string) => screen.getByRole("row", { name: new RegExp(`^${name}`) });
    expect(row("Pix")).toHaveTextContent("R$ 180,90");
    expect(row("Cartão de Crédito")).toHaveTextContent("R$ 186,30");
    expect(row("Débito Automático")).toHaveTextContent("R$ 180,00");
    expect(screen.getByText(/No portal, o aluno vê:/).parentElement).toHaveTextContent("Pix: R$ 180,90 · Cartão: R$ 186,30 · Boleto: R$ 180,00");
    fireEvent.change(screen.getAllByLabelText("Boleto")[0]!, { target: { value: "349" } });
    expect(draft().fees.bankSlip).toBe(349);
    expect(row("Boleto")).toHaveTextContent("R$ 183,49");
    expect(screen.getByText(/No portal, o aluno vê:/).parentElement).toHaveTextContent("Boleto: R$ 183,49");
  });

  it("RN-PAG-04a: cada meio online tem o seu interruptor; a faixa do portal lista só os ligados e o erro aparece sem nenhum ligado", async () => {
    const user = userEvent.setup();
    const { draft } = renderTab(tab(true), unitFixture(), {}, { onlineMethods: "Deixe ao menos um meio online ligado." });
    expect(screen.getByText("Deixe ao menos um meio online ligado.")).toBeInTheDocument();
    await user.click(screen.getByRole("switch", { name: "Aceitar Boleto online" }));
    expect(draft().onlineMethods.bankSlip).toBe(false);
    expect(screen.getByText(/No portal, o aluno vê:/).parentElement).not.toHaveTextContent("Boleto:");
    await user.click(screen.getByRole("switch", { name: "Aceitar Pix online" }));
    expect(draft().onlineMethods.pix).toBe(false);
  });

  it("RN-PAG-17a: o interruptor da chave Pix grava no rascunho", async () => {
    const user = userEvent.setup();
    const { draft } = renderTab(tab(false));
    await user.click(screen.getByRole("switch", { name: "Aceitar Pix na Chave Quando o Pagamento Online Estiver Fora" }));
    expect(draft().pixKeyFallbackEnabled).toBe(false);
  });

  it("CA10: os quatro meios de balcão continuam editáveis em Outros meios e o erro do servidor aparece no campo", () => {
    const { draft } = renderTab(tab(true), unitFixture(), { "settings.feesCents.pix": "entre 0 e R$ 1.000,00", "settings.feesCents.cash": "entre 0 e R$ 1.000,00" });
    expect(screen.getAllByText("entre 0 e R$ 1.000,00")).toHaveLength(2);
    for (const name of ["Dinheiro", "Pix na Chave", "Maquininha", "Transferência"]) expect(screen.getByLabelText(name)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Maquininha"), { target: { value: "250" } });
    expect(draft().fees.terminalCard).toBe(250);
  });

  it("CA11: o tipo inicial vem da chave salva, o tipo escolhido define o formato e o erro do servidor aparece no campo", async () => {
    const user = userEvent.setup();
    const first = renderTab(tab(true), unitFixture({ pixKey: "12345678000109" }), { "settings.pixKey": "chave Pix inválida" });
    expect(screen.getByLabelText("Tipo")).toHaveValue("CNPJ");
    expect(screen.getByLabelText("Chave")).toHaveValue("12.345.678/0001-09");
    expect(screen.getByLabelText("Chave")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByText("chave Pix inválida")).toBeInTheDocument();
    first.unmount();
    const second = renderTab(tab(true), unitFixture({ pixKey: "ana@exemplo.com" }));
    expect(screen.getByLabelText("Tipo")).toHaveValue("EMAIL");
    await user.selectOptions(screen.getByLabelText("Tipo"), "CPF");
    await user.clear(screen.getByLabelText("Chave"));
    await user.type(screen.getByLabelText("Chave"), "52998224725");
    expect(second.draft().pixKey).toBe("529.982.247-25");
    await user.selectOptions(screen.getByLabelText("Tipo"), "EMAIL");
    await user.clear(screen.getByLabelText("Chave"));
    await user.type(screen.getByLabelText("Chave"), "x@y.example");
    expect(second.draft().pixKey).toBe("x@y.example");
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("não tem violações no axe a 360 px no tema %s, conectado ou não", async (_n, dark) => {
    setDevicePrefersDark(dark);
    window.innerWidth = 360;
    const off = renderTab(tab(false));
    expect(await axeViolations(off.container)).toEqual([]);
    off.unmount();
    const on = renderTab(tab(true));
    expect(await axeViolations(on.container)).toEqual([]);
  });
});
