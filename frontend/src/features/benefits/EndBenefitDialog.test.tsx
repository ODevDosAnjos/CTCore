import { pickReason } from "@/test/reason";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { ToastProvider } from "@/components/ui/toast";
import { ThemeProvider } from "@/theme/ThemeProvider";
import { EndBenefitDialog } from "./EndBenefitDialog";
import type { BenefitRow } from "./useBenefits";

const benefit: BenefitRow = {
  id: "b1",
  student: { id: "s1", name: "Marina Teixeira" },
  unit: { id: "u1", name: "Tijuca" },
  modality: { id: "m1", name: "Jiu-Jitsu" },
  type: "AMOUNT",
  value: 3000,
  reason: null,
  reasonText: "Indicou 2 alunos",
  grantedBy: "Gestora",
  validUntil: "2026-11-30",
  status: "ACTIVE",
  plan: { id: "p1", name: "Kids 2x" },
  modalityRowId: "r1",
  monthlyValueCents: 15000,
  planValueCents: 18000,
  nextDueOn: "2026-11-10",
};
const onDone = vi.fn();
const onClose = vi.fn();

function setup(end: () => Response) {
  onDone.mockClear();
  onClose.mockClear();
  server.use(http.post("/api/v1/benefits/b1/end", end));
  return render(
    <ThemeProvider>
      <ToastProvider>
        <EndBenefitDialog benefit={benefit} onClose={onClose} onDone={onDone} />
      </ToastProvider>
    </ThemeProvider>,
  );
}
const send = async (user: ReturnType<typeof userEvent.setup>) => {
  await pickReason(user, screen, "OTHER", "Mudou de cidade");
  await user.click(screen.getByRole("button", { name: "Encerrar benefício" }));
};

describe("janela Encerrar benefício (RF-BEN-03, CA10, CA11)", () => {
  it("CA13: mostra o resumo e a nota do valor da próxima cobrança, só habilita com motivo e fecha ao confirmar", async () => {
    const user = userEvent.setup();
    setup(() => HttpResponse.json({ ...benefit, status: "ENDED" }));
    expect(screen.getByRole("dialog", { name: "Encerrar Benefício" })).toBeInTheDocument();
    expect(screen.getByText("Marina Teixeira · Jiu-Jitsu · desconto de R$ 30,00 · até 11/2026")).toBeInTheDocument();
    expect(screen.getByText("A próxima cobrança gerada, a de 10/11, volta a R$ 180,00. As já geradas não mudam.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Voltar" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Encerrar benefício" })).toBeDisabled();
    await send(user);
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(onDone).toHaveBeenCalled();
    expect(screen.getByTestId("toast-live")).toHaveTextContent("Benefício encerrado.");
  });

  it("#654 D8: aberta pela edição, Voltar chama onBack e não fecha", async () => {
    const user = userEvent.setup();
    const onBack = vi.fn();
    onClose.mockClear();
    render(
      <ThemeProvider>
        <ToastProvider>
          <EndBenefitDialog benefit={benefit} onClose={onClose} onDone={onDone} onBack={onBack} />
        </ToastProvider>
      </ThemeProvider>,
    );
    await user.click(screen.getByRole("button", { name: "Voltar" }));
    expect(onBack).toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("mostra o erro do servidor no campo e não fecha", async () => {
    const user = userEvent.setup();
    setup(() => HttpResponse.json({ code: "VALIDATION_ERROR", fields: [{ field: "reason", message: "motivo inválido" }] }, { status: 400 }));
    await send(user);
    expect(await screen.findByText("Motivo inválido.")).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("409 mostra que já foi encerrado; 403 mostra sem permissão", async () => {
    const user = userEvent.setup();
    const view = setup(() => HttpResponse.json({ code: "CONFLICT" }, { status: 409 }));
    await send(user);
    expect(await screen.findByText("Benefício Já Encerrado")).toBeInTheDocument();
    view.unmount();
    setup(() => HttpResponse.json({ code: "FORBIDDEN" }, { status: 403 }));
    await send(user);
    expect(await screen.findByText("Você Não Tem Acesso")).toBeInTheDocument();
  });

  it("falha mostra Tentar de novo e volta ao formulário", async () => {
    const user = userEvent.setup();
    setup(() => HttpResponse.json({ code: "INTERNAL_ERROR" }, { status: 500 }));
    await send(user);
    await user.click(await screen.findByRole("button", { name: "Tentar de Novo" }));
    expect(screen.getByLabelText(/^Motivo/)).toBeInTheDocument();
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("a 360 px não tem violações no axe no tema %s", async (_n, dark) => {
    setDevicePrefersDark(dark);
    window.innerWidth = 360;
    setup(() => HttpResponse.json(benefit));
    expect(await axeViolations(document.body)).toEqual([]);
  });
});
