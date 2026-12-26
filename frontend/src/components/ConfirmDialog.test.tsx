import { useState } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi } from "vitest";
import { ConfirmDialog } from "./ConfirmDialog";

// Janela controlada pela tela, que continua montada entre uma abertura e outra.
function Demo() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)}>Abrir</button>
      <ConfirmDialog open={open} onOpenChange={setOpen} title="Desativar" summary="Vai desativar a unidade." reason="required" typedText="DESATIVAR" confirmLabel="Sim, cancelar" onConfirm={vi.fn()} />
    </>
  );
}

function setup(props: Partial<React.ComponentProps<typeof ConfirmDialog>> = {}) {
  const onConfirm = props.onConfirm ?? vi.fn();
  const onOpenChange = vi.fn();
  render(
    <ConfirmDialog open onOpenChange={onOpenChange} title="Cancelar" summary="Vai cancelar a cobrança." confirmLabel="Sim, cancelar" {...props} onConfirm={onConfirm} />,
  );
  return { onConfirm, onOpenChange };
}

describe("ConfirmDialog", () => {
  it("CA11: motivo obrigatório vazio ou só com espaços desabilita e diz o que falta", async () => {
    setup({ reason: "required" });
    const ok = screen.getByRole("button", { name: "Sim, cancelar" });
    expect(ok).toBeDisabled();
    expect(screen.getByText("Informe o motivo para continuar.")).toBeInTheDocument();
    await userEvent.click(screen.getByLabelText("Motivo")); await userEvent.paste("   ");
    expect(ok).toBeDisabled();
    await userEvent.paste("erro de lançamento");
    expect(ok).toBeEnabled();
  });

  it("CA11: cliques repetidos confirmam uma única vez", async () => {
    let done!: () => void;
    const onConfirm = vi.fn(() => new Promise<void>((r) => (done = r)));
    setup({ onConfirm });
    const ok = screen.getByRole("button", { name: "Sim, cancelar" });
    await userEvent.dblClick(ok);
    await userEvent.click(ok);
    expect(onConfirm).toHaveBeenCalledTimes(1);
    done();
  });

  it("CA10: mostra o resumo e Não fecha sem chamar a ação", async () => {
    const { onConfirm, onOpenChange } = setup();
    expect(screen.getByText("Vai cancelar a cobrança.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Não" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it.each([
    ["Não", () => userEvent.click(screen.getByRole("button", { name: "Não" }))],
    ["Esc", () => userEvent.keyboard("{Escape}")],
  ])("CA12 RNF-26: depois de %s, a janela reabre limpa e com Sim desabilitado", async (_n, fechar) => {
    render(<Demo />);
    await userEvent.click(screen.getByRole("button", { name: "Abrir" }));
    await userEvent.type(screen.getByLabelText("Motivo"), "erro de lançamento");
    await userEvent.type(screen.getByLabelText("Digite DESATIVAR para confirmar"), "DESATIVAR");
    expect(screen.getByRole("button", { name: "Sim, cancelar" })).toBeEnabled();

    await fechar();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Abrir" }));
    expect(screen.getByLabelText("Motivo")).toHaveValue("");
    expect(screen.getByLabelText("Digite DESATIVAR para confirmar")).toHaveValue("");
    expect(screen.getByRole("button", { name: "Sim, cancelar" })).toBeDisabled();
  });

  it("CA13: texto digitado exato, diferenciando maiúsculas", async () => {
    const { onConfirm } = setup({ typedText: "DESATIVAR" });
    const ok = screen.getByRole("button", { name: "Sim, cancelar" });
    const campo = screen.getByLabelText("Digite DESATIVAR para confirmar");
    await userEvent.type(campo, "desativar");
    expect(ok).toBeDisabled();
    await userEvent.clear(campo);
    await userEvent.type(campo, "DESATIV");
    expect(ok).toBeDisabled();
    await userEvent.type(campo, "AR");
    expect(ok).toBeEnabled();
    await userEvent.click(ok);
    expect(onConfirm).toHaveBeenCalledWith("");
  });

  it("falha na ação mantém a janela aberta", async () => {
    const { onOpenChange } = setup({ onConfirm: vi.fn().mockRejectedValue(new Error("x")) });
    await userEvent.click(screen.getByRole("button", { name: "Sim, cancelar" }));
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("CA10 (#895): o resumo vem antes do rodapé; a ação só roda no Sim e Não, Esc e fora fecham sem rodar", async () => {
    const { onConfirm } = setup({ summaryItems: ["Cancela a cobrança"] });
    const dialog = screen.getByRole("dialog");
    const item = screen.getByText("Cancela a cobrança");
    const no = screen.getByRole("button", { name: "Não" });
    expect(item.compareDocumentPosition(no) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(no.compareDocumentPosition(screen.getByRole("button", { name: "Sim, cancelar" })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Confirmar" })).toBeNull();
    await userEvent.click(no);
    await userEvent.keyboard("{Escape}");
    expect(onConfirm).not.toHaveBeenCalled();
    expect(dialog).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Sim, cancelar" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("CA16: mostra o SummaryBox com itens", () => {
    setup({ summaryItems: ["Cancela a cobrança", "Avisa o aluno"] });
    expect(screen.getAllByRole("listitem").map((l) => l.textContent)).toEqual(["Cancela a cobrança", "Avisa o aluno"]);
  });

  it("R1/R2: tone danger usa título em caixa alta, subtítulo, filhos e ação vermelha", () => {
    setup({ tone: "danger", size: "sm", subtitle: "Apoio", cancelLabel: "Voltar", confirmLabel: "Apagar", children: <p>Extra</p> });
    expect(screen.getByRole("heading", { name: "Cancelar" })).toHaveClass("uppercase");
    expect(screen.getByText("Apoio")).toBeInTheDocument();
    expect(screen.getByText("Extra")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Voltar" })).toHaveClass("hover:bg-accent");
    expect(screen.getByRole("button", { name: "Apagar" })).toHaveClass("text-danger-foreground");
  });

  it("R3: texto digitado vale também em danger", async () => {
    const { onConfirm } = setup({ tone: "danger", size: "sm", typedText: "SIM" });
    const ok = screen.getByRole("button", { name: "Sim, cancelar" });
    expect(ok).toBeDisabled();
    await userEvent.type(screen.getByLabelText("Digite SIM para confirmar"), "SIM");
    expect(ok).toBeEnabled();
    await userEvent.click(ok);
    expect(onConfirm).toHaveBeenCalled();
  });

  it("R1: confirmDisabled desabilita a ação", () => {
    setup({ confirmDisabled: true });
    expect(screen.getByRole("button", { name: "Sim, cancelar" })).toBeDisabled();
  });
});
