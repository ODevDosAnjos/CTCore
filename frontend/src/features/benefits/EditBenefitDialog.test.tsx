import { pickReason } from "@/test/reason";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { ToastProvider } from "@/components/ui/toast";
import { ThemeProvider } from "@/theme/ThemeProvider";
import { EditBenefitDialog } from "./EditBenefitDialog";
import type { BenefitRow } from "./useBenefits";

const benefit: BenefitRow = {
  id: "b1",
  student: { id: "s1", name: "Marina Teixeira" },
  unit: { id: "u1", name: "Tijuca" },
  modality: { id: "m1", name: "Jiu-Jitsu" },
  plan: { id: "p1", name: "Kids 2x" },
  modalityRowId: "r1",
  type: "PERCENT",
  value: 30,
  reason: "FAMILY",
  reasonText: null,
  grantedBy: "Gestora",
  validUntil: "2099-11-30",
  status: "ACTIVE",
  monthlyValueCents: 10500,
  planValueCents: 15000,
  nextChargeMonth: "2026-11",
};
const onDone = vi.fn();
const onClose = vi.fn();
let sent: unknown[];

function setup(put: () => Response = () => HttpResponse.json(benefit), newMonthly = 10500) {
  sent = [];
  onDone.mockClear();
  onClose.mockClear();
  server.use(
    http.post("/api/v1/benefits/preview", () => HttpResponse.json({ plan: { id: "p1", name: "Kids 2x", valueCents: 15000 }, current: benefit, newMonthlyValueCents: newMonthly, effectiveFrom: "2026-11" })),
    http.put("/api/v1/benefits/b1", async ({ request }) => {
      sent.push(await request.json());
      return put();
    }),
  );
  return render(
    <ThemeProvider>
      <ToastProvider>
        <EditBenefitDialog benefit={benefit} onClose={onClose} onDone={onDone} />
      </ToastProvider>
    </ThemeProvider>,
  );
}
const save = () => screen.getByRole("button", { name: "Salvar" });

describe("janela Editar benefício (RF-BEN-03, RN-BEN-03)", () => {
  it("#654 CA13: vem preenchida, com aluno, unidade, modalidade e plano só para leitura; salvar chama PUT, avisa e recarrega", async () => {
    const user = userEvent.setup();
    setup();
    const dialog = screen.getByRole("dialog", { name: "Editar Benefício" });
    expect(within(dialog).getByText("Marina Teixeira")).toBeInTheDocument();
    expect(within(dialog).getByText("Tijuca")).toBeInTheDocument();
    expect(within(dialog).getByText("Kids 2x · R$ 150,00")).toBeInTheDocument();
    expect(within(dialog).getByLabelText("Percentual")).toHaveValue("30");
    expect(within(dialog).getByRole("combobox", { name: /Motivo/ })).toHaveValue("FAMILY");
    await user.click(screen.getByRole("radio", { name: /Desconto em reais/i }));
    await user.type(screen.getByLabelText("Valor"), "5000");
    await pickReason(user, screen, "PROMOTION");
    expect(await screen.findByText("Benefício: desconto de R$ 50,00")).toBeInTheDocument();
    await user.click(save());
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(sent).toEqual([{ type: "AMOUNT", value: 5000, reason: "PROMOTION", validUntil: "2099-11-30" }]);
    expect(screen.getByTestId("toast-live")).toHaveTextContent("Benefício alterado.");
    expect(onClose).toHaveBeenCalled();
  });

  it("#654 CA10: Integral desabilita o valor e envia PERCENT/100", async () => {
    const user = userEvent.setup();
    setup(undefined, 0);
    await user.click(screen.getByRole("checkbox", { name: "Integral" }));
    expect(screen.getByLabelText("Percentual")).toBeDisabled();
    expect(await screen.findByText("Benefício: bolsa de 100%")).toBeInTheDocument();
    expect(screen.getByText("Nova mensalidade: R$ 0,00")).toBeInTheDocument();
    await user.click(save());
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toMatchObject({ type: "PERCENT", value: 100 });
  });

  it("#654 CA13: 409 diz que o benefício foi encerrado por outra pessoa; 400 mostra o erro no campo", async () => {
    const user = userEvent.setup();
    const view = setup(() => HttpResponse.json({ code: "CONFLICT" }, { status: 409 }));
    await screen.findByText("Nova mensalidade: R$ 105,00");
    await user.click(save());
    expect(await screen.findByText("Outra pessoa encerrou este benefício. Nada foi salvo.")).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    view.unmount();
    setup(() => HttpResponse.json({ code: "VALIDATION_ERROR", fields: [{ field: "validUntil", message: "validade no passado" }] }, { status: 400 }));
    await screen.findByText("Nova mensalidade: R$ 105,00");
    await user.click(save());
    expect(await screen.findByText("Validade no passado.")).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("#654 CA12: Encerrar benefício troca pela janela de encerrar (sem janela sobre janela) e Voltar reabre a edição", async () => {
    const user = userEvent.setup();
    setup();
    await user.click(screen.getByRole("button", { name: "Encerrar benefício" }));
    const end = await screen.findByRole("dialog", { name: "Encerrar Benefício" });
    expect(screen.queryByRole("dialog", { name: "Editar Benefício" })).toBeNull();
    expect(within(end).getByRole("combobox", { name: /Motivo/ })).toBeInTheDocument();
    expect(within(end).getByText(/A próxima cobrança gerada \(nov\/2026\) volta a R\$ 150,00/)).toBeInTheDocument();
    await user.click(within(end).getByRole("button", { name: "Voltar" }));
    expect(await screen.findByRole("dialog", { name: "Editar Benefício" })).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "Encerrar Benefício" })).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("#918 CA1/CA4/CA5/CA6: resumo sem sumir ao trocar o tipo, motivo Desconto Familiar na grade e botões com contorno", async () => {
    const user = userEvent.setup();
    setup();
    const summary = () => screen.getByText("Resumo").parentElement!;
    await screen.findByText("Nova mensalidade: R$ 105,00");
    const reason = screen.getByRole("combobox", { name: /Motivo/ });
    expect(within(reason).getByRole("option", { name: "Desconto Familiar" })).toBeInTheDocument();
    expect(within(reason).queryByRole("option", { name: "Família" })).toBeNull();
    expect(reason.closest(".grid")).toContainElement(screen.getByLabelText("Validade"));
    await user.click(screen.getByRole("radio", { name: /Desconto em reais/i }));
    expect(summary()).toHaveTextContent("Escolha a modalidade e informe o valor para ver a nova mensalidade.");
    expect(summary()).not.toHaveTextContent("Nova mensalidade:");
    expect(screen.getByRole("button", { name: "Cancelar" })).toHaveClass("border");
    const end = screen.getByRole("button", { name: "Encerrar benefício" });
    expect(end).toHaveClass("border", "text-danger-foreground");
    expect(end).toHaveTextContent(/^Encerrar$/);
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("a 360 px não tem violações no axe no tema %s", async (_n, dark) => {
    setDevicePrefersDark(dark);
    window.innerWidth = 360;
    setup();
    await screen.findByText("Nova mensalidade: R$ 105,00");
    expect(await axeViolations(document.body)).toEqual([]);
  });
});
