import { fireEvent, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import type { UnitAccount } from "./UnitPaymentAccountCard";
import { UnitPaymentsTab } from "./UnitPaymentsTab";
import type { TabProps } from "./unitDraft";
import { renderTab, unitFixture } from "./unitTabKit";

const stub = { name: null, at: null, by: null };
// Como Administrador (só leitura): a escolha da conta tem teste próprio em UnitPaymentAccountCard.
const tab = (connected: boolean, status: UnitAccount["status"] = connected ? "CONNECTED" : "NOT_CONNECTED") => (p: TabProps) => <UnitPaymentsTab {...p} coordinator={false} account={{ ...stub, status }} />;

describe("UnitPaymentsTab (R4)", () => {
  it("#748 CA2: vencimento e taxa de matrícula ficam no último cartão, depois da chave Pix; o valor só é editável com a taxa ligada", async () => {
    const user = userEvent.setup();
    const { draft } = renderTab(tab(true));
    const headings = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    expect(headings.at(-1)).toBe("Mensalidade e Matrícula");
    expect(headings).toHaveLength(4);
    expect(screen.getByLabelText("Dia de Vencimento")).toHaveValue("10");
    expect(screen.queryByRole("button", { name: "Dia 20" })).not.toBeInTheDocument(); // issue 651: um dia só, sem a grade
    fireEvent.change(screen.getByLabelText("Dia de Vencimento"), { target: { value: "20" } });
    expect(draft().dueDay).toBe(20);
    expect(screen.getByLabelText("Valor da Taxa")).toBeDisabled();
    await user.click(screen.getByRole("switch", { name: "Cobrar Taxa de Matrícula" }));
    fireEvent.change(screen.getByLabelText("Valor da Taxa"), { target: { value: "15000" } });
    expect(draft()).toMatchObject({ enrollmentFeeEnabled: true, enrollmentFeeCents: 15000 });
  });

  it("CA6: a taxa de matrícula não passa de R$ 1.000.000,00", async () => {
    const user = userEvent.setup();
    renderTab(tab(true));
    await user.click(screen.getByRole("switch", { name: "Cobrar Taxa de Matrícula" }));
    const taxa = screen.getByLabelText("Valor da Taxa");
    await user.clear(taxa);
    await user.type(taxa, "1000000001");
    expect(taxa).toHaveValue("R$ 1.000.000,00");
  });

  it("CA9: nunca conectado mostra Desconectado e as quatro consequências", () => {
    renderTab(tab(false));
    expect(screen.getByText("Desconectado")).toBeInTheDocument();
    const effects = screen.getByRole("heading", { name: "Enquanto Estiver Desconectado" }).closest("section")!;
    expect(effects.querySelectorAll("li")).toHaveLength(4);
    expect(effects).toHaveTextContent("Ninguém da academia é bloqueado por atraso.");
  });

  it("#1275: sem bloqueio por atraso, a conta desconectada não fala em bloqueio", () => {
    renderTab(tab(false), unitFixture(), {}, {}, false);
    const effects = screen.getByRole("heading", { name: "Enquanto Estiver Desconectado" }).closest("section")!;
    expect(effects.querySelectorAll("li")).toHaveLength(3);
    expect(document.body).not.toHaveTextContent(/bloque/i);
  });

  it("CA9: conectado mostra Conectado e nenhum cartão de consequências", () => {
    renderTab(tab(true));
    expect(screen.getByText("Conectado")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Enquanto Estiver Desconectado" })).not.toBeInTheDocument();
  });

  it("CA3, CA9: sem pagamento online não há meios, chave 17a nem consequências; a chave Pix continua", () => {
    renderTab(tab(false, "NOT_USED"));
    expect(screen.getByText("Sem pagamento online")).toBeInTheDocument();
    expect(screen.queryByRole("switch", { name: /online|Aceitar Pix na Chave/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /Pagamento Online|Enquanto Estiver/ })).not.toBeInTheDocument();
    expect(screen.getByLabelText("Chave")).toBeInTheDocument();
  });

  it("issue 919 CA6: o cartão Meios do Pagamento Online só tem Meio e o interruptor, sem taxa, exemplo, linha do portal nem Outros Meios", () => {
    renderTab(tab(true));
    const card = screen.getByRole("heading", { name: "Meios do Pagamento Online" }).closest("section")!;
    expect([...card.querySelectorAll("thead th")].map((h) => h.textContent)).toEqual(["Meio", "Aceitar"]);
    expect(card.querySelectorAll("input:not([type=checkbox])")).toHaveLength(0);
    expect(card).not.toHaveTextContent("R$");
    expect(screen.queryByText(/No portal, o aluno vê/)).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Outros Meios" })).not.toBeInTheDocument();
  });

  it("RN-PAG-04a: cada meio online tem o seu interruptor; o erro aparece sem nenhum ligado", async () => {
    const user = userEvent.setup();
    const { draft } = renderTab(tab(true), unitFixture(), {}, { onlineMethods: "Deixe ao menos um meio online ligado." });
    expect(screen.getByText("Deixe ao menos um meio online ligado.")).toBeInTheDocument();
    await user.click(screen.getByRole("switch", { name: "Aceitar Boleto online" }));
    expect(draft().onlineMethods.bankSlip).toBe(false);
    await user.click(screen.getByRole("switch", { name: "Aceitar Pix online" }));
    expect(draft().onlineMethods.pix).toBe(false);
  });

  it("RN-PAG-17a: o interruptor da chave Pix grava no rascunho", async () => {
    const user = userEvent.setup();
    const { draft } = renderTab(tab(false));
    await user.click(screen.getByRole("switch", { name: "Aceitar Pix na Chave Quando o Pagamento Online Estiver Fora" }));
    expect(draft().pixKeyFallbackEnabled).toBe(false);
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
