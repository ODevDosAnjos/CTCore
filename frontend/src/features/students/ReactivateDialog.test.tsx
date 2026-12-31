import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { ToastProvider } from "@/components/ui/toast";
import type { ReturnLine } from "@/features/payments/ReturnNotice";
import { SessionProvider } from "@/features/auth/SessionProvider";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { pickReason } from "@/test/reason";
import { queryClient } from "@/lib/queryClient";
import { ReactivateDialog } from "./ReactivateDialog";
import type { EnrollmentModality } from "./types";

// RN-INA-05, RN-PLA-10 (#1276): a janela mostra o que a volta cobra antes de confirmar.
const row = (id: string, name: string) => ({ id, modality: { id: `mod-${id}`, name }, status: "BLOCKED_OVERDUE", reactivableOn: null }) as EnrollmentModality;
const line = (over: Partial<ReturnLine> = {}): ReturnLine => ({
  modalityRowId: "m1", studentName: "Aluno Teste", modality: "Jiu-Jitsu", outcome: "CHARGED", fullMonth: false, days: 22, until: "2027-05-12", amountCents: 11733, dueOn: "2027-04-20", nextDueOn: "2027-05-12", ...over,
});
const url = "/api/v1/students/s1/reactivation";
const serve = (...lines: ReturnLine[]) => server.use(http.get(url, () => HttpResponse.json({ lines, totalCents: lines.reduce((s, l) => s + l.amountCents, 0) })));
const show = (rows = [row("m1", "Jiu-Jitsu")]) =>
  render(
    <SessionProvider>
      <ToastProvider>
        <ReactivateDialog student={{ id: "s1", name: "Aluno Teste", rows }} overdue={[]} onClose={() => {}} onDone={() => {}} />
      </ToastProvider>
    </SessionProvider>,
  );

beforeEach(() => queryClient.clear());

describe("ReactivateDialog", () => {
  it("mostra por modalidade os dias e o valor, e soma só as marcadas", async () => {
    serve(line(), line({ modalityRowId: "m2", modality: "Judô", outcome: "COVERED", days: 0, amountCents: 0, dueOn: null }));
    const user = userEvent.setup();
    show([row("m1", "Jiu-Jitsu"), row("m2", "Judô")]);
    const dialog = within(await screen.findByRole("dialog", { name: "Reativar Aluno" }));
    expect(await dialog.findByRole("checkbox", { name: "Jiu-Jitsu" })).toHaveAccessibleDescription("22 dias, até 12/05: R$ 117,33, vence hoje.");
    expect(dialog.getByRole("checkbox", { name: "Judô" })).toHaveAccessibleDescription("Já cobrada até 12/05: nada a cobrar agora.");
    await user.click(dialog.getByRole("checkbox", { name: "Judô" }));
    expect(dialog.getByText("A volta não cria cobrança agora.")).toBeInTheDocument();
    await user.click(dialog.getByRole("checkbox", { name: "Jiu-Jitsu" }));
    expect(dialog.getByText("A volta cria uma cobrança de R$ 117,33, com vencimento hoje, que vai por e-mail.")).toBeInTheDocument();
    expect(await axeViolations(screen.getByRole("dialog"))).toEqual([]);
  });

  it("um dia e o mês inteiro têm texto próprio", async () => {
    serve(line({ days: 1, amountCents: 533 }), line({ modalityRowId: "m2", modality: "Judô", fullMonth: true, days: 0, amountCents: 16000 }));
    show([row("m1", "Jiu-Jitsu"), row("m2", "Judô")]);
    expect(await screen.findByRole("checkbox", { name: "Jiu-Jitsu" })).toHaveAccessibleDescription("1 dia, até 12/05: R$ 5,33, vence hoje.");
    expect(screen.getByRole("checkbox", { name: "Judô" })).toHaveAccessibleDescription("Mensalidade até 12/05: R$ 160,00, vence hoje.");
  });

  it("carregando, erro com tentar de novo e sem permissão", async () => {
    server.use(http.get(url, () => new HttpResponse(null, { status: 500 })));
    const user = userEvent.setup();
    const failed = show();
    expect(await screen.findByRole("button", { name: "Tentar de Novo" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reativar" })).toBeNull();
    serve(line());
    await user.click(screen.getByRole("button", { name: "Tentar de Novo" }));
    expect(await screen.findByRole("button", { name: "Reativar" })).toBeInTheDocument();
    failed.unmount();
    queryClient.clear();
    server.use(http.get(url, () => new HttpResponse(null, { status: 403 })));
    show();
    expect(await screen.findByText("Você Não Tem Acesso")).toBeInTheDocument();
  });

  it("409: avisa, recarrega a conta e envia o total novo", async () => {
    serve(line());
    const sent: unknown[] = [];
    server.use(
      http.post(url, async ({ request }) => {
        sent.push(await request.json());
        if (sent.length > 1) return HttpResponse.json({});
        serve(line({ days: 21, amountCents: 11200 }));
        return HttpResponse.json({ code: "CONFLICT", message: "Conflito." }, { status: 409 });
      }),
    );
    const user = userEvent.setup();
    show();
    const dialog = within(await screen.findByRole("dialog", { name: "Reativar Aluno" }));
    await pickReason(user, dialog, "AGREEMENT", undefined, /^Motivo/);
    await user.click(await dialog.findByRole("button", { name: "Reativar" }));
    expect(await dialog.findByText(/A cobrança da volta mudou/)).toBeInTheDocument();
    expect(await dialog.findByText("A volta cria uma cobrança de R$ 112,00, com vencimento hoje, que vai por e-mail.")).toBeInTheDocument();
    await user.click(dialog.getByRole("button", { name: "Reativar" }));
    await vi.waitFor(() => expect(sent).toHaveLength(2));
    expect(sent[1]).toEqual({ modalityRowIds: ["m1"], totalCents: 11200, reason: "AGREEMENT" });
  });
});
