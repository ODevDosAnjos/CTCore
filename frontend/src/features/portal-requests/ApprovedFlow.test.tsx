import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { ToastProvider } from "@/components/ui/toast";
import { SessionProvider } from "@/features/auth/SessionProvider";
import { choiceRoutes, enrollmentOf, modalityRow } from "@/features/students/enrollmentFixtures";
import type { Enrollment } from "@/features/students/types";
import { server } from "@/mocks/server";
import { ThemeProvider } from "@/theme/ThemeProvider";
import type { EmbeddedWizard } from "@/features/students/enrollment-wizard/EnrollmentWizardPage";
import { ApprovedFlow } from "./ApprovedFlow";
import type { PortalRequest } from "./types";

// O assistente tem teste próprio (EnrollmentWizardPage.test): aqui só conta o que a janela entrega a ele e o que faz com a saída.
vi.mock("@/features/students/enrollment-wizard/EnrollmentWizardPage", () => ({
  EnrollmentWizardPage: ({ embedded }: { embedded: EmbeddedWizard }) => (
    <div>
      <p>{[embedded.studentId, embedded.unitId, embedded.modalityId].join("/")}</p>
      <p>{embedded.requestId}</p>
      <p>{embedded.studentName}</p>
      <button onClick={() => embedded.onExit()}>sair</button>
      <button onClick={() => embedded.onExit({} as never)}>concluir</button>
    </div>
  ),
}));

const base = { id: "r1", status: "OPEN", studentId: "s1", studentName: "Aluno Teste", modalityRowId: "m1", createdAt: "2026-10-07T15:00:00Z", targetClassId: null, targetPlanId: null, targetModalityId: null, targetUnitId: null } as PortalRequest;
const onClose = vi.fn();
const onDone = vi.fn();

function show(request: Partial<PortalRequest>, enrollment: Enrollment | number = enrollmentOf([modalityRow()])) {
  server.use(
    ...choiceRoutes(),
    http.get("/api/v1/students/s1/enrollment", () => (typeof enrollment === "number" ? HttpResponse.json({}, { status: enrollment }) : HttpResponse.json(enrollment))),
  );
  return render(
    <ThemeProvider>
      <SessionProvider>
        <MemoryRouter>
          <ToastProvider>
            <ApprovedFlow request={{ ...base, ...request }} onClose={onClose} onDone={onDone} />
          </ToastProvider>
        </MemoryRouter>
      </SessionProvider>
    </ThemeProvider>,
  );
}

describe("ApprovedFlow (RF-MAT-04, RNF-52)", () => {
  beforeEach(() => {
    onClose.mockClear();
    onDone.mockClear();
  });

  it("CA1: troca de turma abre a janela com a turma pedida escolhida; Não só fecha", async () => {
    show({ kind: "CLASS_CHANGE", targetClassId: "k3" });
    const dialog = await screen.findByRole("dialog", { name: "Trocar Aluno Teste de Turma?" });
    expect(await within(dialog).findByLabelText("Nova Turma Principal")).toHaveValue("k3");
    expect(within(dialog).getByText(/· pedido do portal de 07\/10$/)).toBeInTheDocument();
    await userEvent.setup().click(within(dialog).getByRole("button", { name: "Não" }));
    expect(onClose).toHaveBeenCalled();
    expect(onDone).not.toHaveBeenCalled();
  });

  it("CA4: confirmar a troca de turma mostra o aviso, recarrega a lista e fecha", async () => {
    server.use(http.put("/api/v1/students/s1/modalities/m1/class", () => HttpResponse.json(enrollmentOf([modalityRow()]))));
    show({ kind: "CLASS_CHANGE", targetClassId: "k3" });
    const dialog = await screen.findByRole("dialog", { name: "Trocar Aluno Teste de Turma?" });
    await within(dialog).findByLabelText("Nova Turma Principal");
    await waitFor(() => expect(within(dialog).getByRole("button", { name: "Sim, trocar de turma" })).toBeEnabled());
    await userEvent.setup().click(within(dialog).getByRole("button", { name: "Sim, trocar de turma" }));
    expect(await screen.findByText("Turma trocada.")).toBeInTheDocument();
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(onClose).toHaveBeenCalled();
  });

  it("#1281: a turma pedida que ficou fora da faixa etária pede a marca antes de aprovar", async () => {
    const sent: unknown[] = [];
    server.use(
      http.put("/api/v1/students/s1/modalities/m1/class", async ({ request }) => {
        sent.push(await request.json());
        return HttpResponse.json(enrollmentOf([modalityRow()]));
      }),
    );
    show({ kind: "CLASS_CHANGE", targetClassId: "k3" });
    server.use(http.get("/api/v1/classes", () => HttpResponse.json({ items: [{ id: "k3", name: "Turma Tarde", ageRange: { name: "Juvenil", minAge: 13, maxAge: 17 } }], page: 0, size: 100, total: 1 })));
    const user = userEvent.setup();
    const dialog = await screen.findByRole("dialog", { name: "Trocar Aluno Teste de Turma?" });
    expect(await within(dialog).findByText("Fora da faixa etária da turma: 30 anos, faixa 13 a 17")).toBeInTheDocument();
    const yes = within(dialog).getByRole("button", { name: "Sim, trocar de turma" });
    expect(yes).toBeDisabled();
    expect(sent).toEqual([]);
    await user.click(within(dialog).getByRole("checkbox", { name: "Confirmo a entrada fora da faixa etária" }));
    await user.click(yes);
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(sent).toEqual([{ primaryClassId: "k3", otherClassIds: ["k2"], portalRequestId: "r1", ageConfirmations: [{ classId: "k3", studentAge: 30, minAge: 13, maxAge: 17 }] }]);
  });

  it("CA2: troca de plano abre a janela com o plano pedido escolhido", async () => {
    show({ kind: "PLAN_CHANGE", targetPlanId: "p2" });
    const dialog = await screen.findByRole("dialog", { name: "Trocar Aluno Teste de Plano?" });
    expect(await within(dialog).findByRole("radio", { name: /Plano Trimestral/ })).toBeChecked();
  });

  it("CA8: modalidade que já não está ativa mostra o erro com Tentar de novo, sem fechar", async () => {
    show({ kind: "PLAN_CHANGE", targetPlanId: "p2" }, enrollmentOf([modalityRow({ status: "ENDED", endedAt: "2026-10-09T12:00:00Z" })]));
    const dialog = await screen.findByRole("dialog");
    expect(await within(dialog).findByRole("button", { name: "Tentar de Novo" })).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("matrícula que não carrega mostra o erro; sem permissão mostra o estado próprio", async () => {
    const first = show({ kind: "PLAN_CHANGE", targetPlanId: "p2" }, 500);
    expect(await screen.findByRole("button", { name: "Tentar de Novo" })).toBeInTheDocument();
    first.unmount();
    show({ kind: "PLAN_CHANGE", targetPlanId: "p2" }, 403);
    expect(await screen.findByText("Você Não Tem Acesso")).toBeInTheDocument();
  });

  it("CA3, CA5: nova modalidade abre o assistente embutido no aluno e na unidade e modalidade pedidas; concluir avisa e fecha, sair sem concluir só fecha", async () => {
    const user = userEvent.setup();
    const first = show({ kind: "NEW_MODALITY", modalityRowId: null, targetUnitId: "u1", targetModalityId: "mod1" });
    const dialog = await screen.findByRole("dialog", { name: "Nova Matrícula" });
    expect(within(dialog).getByText("s1/u1/mod1")).toBeInTheDocument();
    expect(within(dialog).getByText("r1")).toBeInTheDocument(); // o pedido segue com o assistente e só é aprovado ao concluir
    expect(within(dialog).getByText("Aluno Teste")).toBeInTheDocument(); // #1179: o nome vem do pedido, sem ler a ficha
    await user.click(within(dialog).getByRole("button", { name: "sair" }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onDone).not.toHaveBeenCalled();
    first.unmount();
    show({ kind: "NEW_MODALITY", modalityRowId: null, targetUnitId: "u1", targetModalityId: "mod1" });
    await user.click(await screen.findByRole("button", { name: "concluir" }));
    expect(await screen.findByText("Matrícula concluída.")).toBeInTheDocument();
    expect(onDone).toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});
