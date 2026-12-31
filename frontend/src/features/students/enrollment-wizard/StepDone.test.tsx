import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { SessionProvider } from "@/features/auth/SessionProvider";
import { ToastProvider } from "@/components/ui/toast";
import { ThemeProvider } from "@/theme/ThemeProvider";
import { StepDone } from "./StepDone";
import type { EnrollmentConcluded } from "./types";

const perms = vi.hoisted(() => ({ value: "FULL" }));
vi.mock("@/features/permissions/usePermissions", () => ({
  usePermissions: () => ({ status: "ready", permissions: { COLLECTIONS: perms.value }, retry: () => undefined }),
}));

const charge = (id: string, type: "MONTHLY" | "ENROLLMENT_FEE", amountCents: number) => ({ id, type, unitId: "u", referenceMonth: null, dueOn: "2026-10-21", toleranceDays: 5, amountCents });
const result = (inviteStatus: EnrollmentConcluded["inviteStatus"], charges = [charge("c1", "MONTHLY", 15000), charge("c2", "ENROLLMENT_FEE", 8000)]): EnrollmentConcluded => ({
  studentId: "s1",
  enrollment: { id: "e", status: "ACTIVE", enrolledAt: null, reopenedAt: null, modalities: [{ primaryClass: { id: "t", name: "Jiu-Jitsu Adulto" } } as never] },
  summary: { modalities: [], units: [], openDebt: { count: 0, totalCents: 0 }, ageWarnings: [], forecast: { count: 0, totalCents: 0, charges: [] } },
  termPending: false,
  inviteStatus,
  charges,
});

function setup(r: EnrollmentConcluded, payNow = false, collections = "FULL", guardians: { financial: boolean }[] = []) {
  perms.value = collections;
  const onBack = vi.fn();
  const onRecord = vi.fn();
  render(
    <ThemeProvider>
<ToastProvider>
      <SessionProvider>
        <StepDone name="Ana Souza" detail={{ email: "ana@aluno.example", guardians } as never} result={r} payNow={payNow} onBack={onBack} onRecord={onRecord} />
      </SessionProvider>
    </ToastProvider>
</ThemeProvider>,
  );
  return { onBack, onRecord };
}

describe("StepDone (CA19, CA20)", () => {
  it("mostra título, turma, convite com validade e os dois cartões", async () => {
    const { onBack, onRecord } = setup(result("SENT"));
    expect(screen.getByRole("heading", { name: /^Ana Souza está matriculado$/i })).toBeInTheDocument();
    expect(screen.getByText(/Ativo desde hoje na turma Jiu-Jitsu Adulto\. O convite do portal foi enviado para ana@aluno\.example \(vale 7 dias\)\./)).toBeInTheDocument();
    expect(screen.getByText("A cobrança de R$ 230,00 já está no portal.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /^Voltar aos Alunos$/i }));
    await userEvent.click(screen.getByRole("button", { name: /^Abrir Ficha$/i }));
    expect(onBack).toHaveBeenCalled();
    expect(onRecord).toHaveBeenCalled();
  });

  it("CA15: sem a palavra boleto na conclusão", () => {
    setup(result("SENT"));
    expect(document.body.textContent).not.toMatch(/boleto/i);
  });

  it("só SENT traz a validade", () => {
    setup(result("NO_EMAIL"));
    expect(screen.getByText(/Sem convite: o aluno não tem e-mail/)).toBeInTheDocument();
    expect(screen.queryByText(/vale 7 dias/)).toBeNull();
  });

  it("CA14 (#1172): e-mail de outra pessoa diz por que o convite não saiu e o que fazer", () => {
    setup(result("EMAIL_IN_USE"));
    expect(screen.getByRole("status")).toHaveTextContent(
      "Sem convite: este e-mail já é de outra pessoa da academia no portal. Troque o e-mail na ficha do aluno.",
    );
  });

  it("payNow abre a janela da primeira cobrança sozinho", async () => {
    setup(result("MINOR"), true);
    expect(await screen.findByRole("dialog", { name: /^Registrar Pagamento$/i })).toBeInTheDocument();
  });

  it("sem COLLECTIONS completo não oferece o botão", async () => {
    setup(result("MINOR"), true, "NONE");
    expect(await screen.findByText(/Sem permissão para registrar pagamentos/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Registrar Pagamento$/i })).toBeNull();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("#1200 CA10: com responsável financeiro, quem paga pelo portal é o responsável; sem ele, o aluno", async () => {
    setup(result("SENT"), false, "NONE", [{ financial: false }, { financial: true }]);
    expect(screen.getByRole("region", { name: "Responsável Paga pelo Portal" })).toBeInTheDocument();
    expect(await screen.findByText("Sem permissão para registrar pagamentos. O responsável paga pelo portal.")).toBeInTheDocument();
    expect(screen.queryByText(/Aluno Paga|O aluno paga/)).toBeNull();
    cleanup();
    setup(result("SENT"), false, "NONE", [{ financial: false }]);
    expect(screen.getByRole("region", { name: "Aluno Paga pelo Portal" })).toBeInTheDocument();
    expect(await screen.findByText("Sem permissão para registrar pagamentos. O aluno paga pelo portal.")).toBeInTheDocument();
  });

  it("RN-MAT-26: quem já treina não paga nada agora; diz o valor e o dia da primeira mensalidade, sem Registrar Pagamento", async () => {
    const later = (dueOn: string, bornOn: string, amountCents: number) => ({ type: "MONTHLY" as const, unitId: "u", modalityId: dueOn + amountCents, dueOn, bornOn, proratedDays: 0, amountCents });
    const marked = result("SENT", []);
    marked.summary.forecast = { count: 2, totalCents: 28000, charges: [later("2027-01-20", "2027-01-10", 16000), later("2027-01-20", "2027-01-10", 12000)] };
    setup(marked, true);
    expect(screen.getByText("Nada a pagar agora. A primeira mensalidade, de R$ 280,00, vence em 20/01/2027.", { normalizer: (s) => s.replace(/\s/g, " ") })).toBeInTheDocument();
    expect(screen.getByText("A cobrança aparece no portal em 10/01/2027.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Registrar Pagamento$/i })).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByText(/valor final é zero/)).toBeNull();
  });

  it("sem cobranças diz que nenhuma foi criada", () => {
    setup(result("MINOR", []));
    expect(screen.getAllByText("Nenhuma cobrança foi criada: o valor final é zero.").length).toBeGreaterThan(0);
  });
});
