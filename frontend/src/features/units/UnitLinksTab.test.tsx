import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { UnitLinksTab } from "./UnitLinksTab";
import { renderTab } from "./unitTabKit";

const tab = (p: Parameters<typeof renderTab>[0] extends (x: infer P) => unknown ? P : never) => <UnitLinksTab d={p.d} set={p.set} />;

describe("UnitLinksTab (R7)", () => {
  it("CA16: o interruptor liga e desliga cada link, o selo Ligado acompanha e a nota do desligado aparece", async () => {
    const user = userEvent.setup();
    const { draft } = renderTab(tab);
    expect(screen.getAllByText("Ligado")).toHaveLength(2);
    expect(screen.getByText("Página com a marca da organização")).toBeInTheDocument();
    expect(screen.getByText(/Desligado, o link mostra "Esta unidade não está recebendo pedidos por aqui"/)).toBeInTheDocument();
    await user.click(screen.getByRole("switch", { name: "Pedido de aula experimental" }));
    expect(draft().trialLinkEnabled).toBe(false);
    expect(draft().selfRegistrationLinkEnabled).toBe(true);
    expect(screen.getAllByText("Ligado")).toHaveLength(1);
    await user.click(screen.getByRole("switch", { name: "Autocadastro de matrícula" }));
    expect(draft().selfRegistrationLinkEnabled).toBe(false);
    expect(screen.queryByText("Ligado")).not.toBeInTheDocument();
  });

  it("RN-MAT-16a: as três chaves dos pedidos pelo portal ligam e desligam no rascunho; o encerramento não tem chave", async () => {
    const user = userEvent.setup();
    const { draft } = renderTab(tab);
    expect(screen.getByRole("heading", { name: "Pedidos pelo portal" })).toBeInTheDocument();
    expect(screen.getByText(/O pedido de encerramento fica sempre disponível/)).toBeInTheDocument();
    expect(screen.queryByRole("switch", { name: /encerramento/i })).not.toBeInTheDocument();
    for (const [name, key] of [["Troca de turma", "classChange"], ["Nova modalidade", "newModality"], ["Troca de plano", "planChange"]] as const) {
      const toggle = screen.getByRole("switch", { name });
      expect(toggle).toBeChecked();
      await user.click(toggle);
      expect(draft().portalRequests[key]).toBe(false);
    }
    expect(draft().portalRequests).toEqual({ classChange: false, newModality: false, planChange: false });
  });

  it("RNF-57: sem Copiar link, QR code, PDF nem diretório (ainda não existem)", () => {
    renderTab(tab);
    expect(screen.queryByText(/Copiar link|QR code PNG|PDF para imprimir|Diretório de academias/)).not.toBeInTheDocument();
    expect(screen.queryByRole("switch", { name: /diretório/ })).not.toBeInTheDocument();
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("não tem violações no axe a 360 px no tema %s", async (_n, dark) => {
    setDevicePrefersDark(dark);
    window.innerWidth = 360;
    const { container } = renderTab(tab);
    expect(await axeViolations(container)).toEqual([]);
  });
});
