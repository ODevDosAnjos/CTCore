import { useTranslation } from "react-i18next";
import { Modal } from "@/components/Modal";
import { ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { useToast } from "@/components/ui/toast";
import { ChangeClassDialog } from "@/features/students/ChangeClassDialog";
import { ChangePlanDialog } from "@/features/students/ChangePlanDialog";
import { EnrollmentWizardPage } from "@/features/students/enrollment-wizard/EnrollmentWizardPage";
import { useEnrollment } from "@/features/students/useStudentRecord";
import type { PortalRequest } from "./types";

// RF-MAT-04, RN-MAT-16, RNF-52: o Aprovar abre o fluxo do tipo do pedido, já preenchido, numa janela sobre a lista; nada é aprovado antes.
// O pedido só fica Aprovado quando a troca ou a matrícula é concluída (o servidor aprova na mesma transação). `onDone` recarrega a lista; `onClose` roda ao fechar por qualquer caminho.
// Desistir só fecha: o pedido segue Aberto.
export function ApprovedFlow({ request, onClose, onDone }: { request: PortalRequest; onClose: () => void; onDone: () => void }) {
  const { t } = useTranslation();
  const toast = useToast();
  const isNew = request.kind === "NEW_MODALITY";
  const enrollment = useEnrollment(request.studentId, !isNew);
  // Outra pessoa já decidiu o pedido: aviso e a lista recarrega.
  const stale = () => {
    toast.error(t("portalRequests.errors.409"));
    onDone();
  };

  if (isNew) {
    return (
      <Modal open onOpenChange={(o) => !o && onClose()} title={t("enrollmentWizard.title")} size="lg" fullOnMobile>
        <EnrollmentWizardPage
          embedded={{
            studentId: request.studentId,
            studentName: request.studentName,
            unitId: request.targetUnitId ?? "",
            modalityId: request.targetModalityId ?? "",
            requestId: request.id,
            onStale: () => {
              stale();
              onClose();
            },
            onExit: (result) => {
              if (result) {
                toast.success(t("portalRequests.enrolled"));
                onDone();
              }
              onClose();
            },
          }}
        />
      </Modal>
    );
  }

  // R6: sem a linha ativa e editável (encerrada depois do pedido), a janela mostra o erro e o pedido segue Aberto.
  const row = enrollment.data?.modalities.find((m) => m.id === request.modalityRowId && m.status === "ACTIVE" && m.canEdit);
  const done = () => {
    toast.success(t(`students.record.enrollment.toast.${request.kind === "CLASS_CHANGE" ? "class" : "plan"}`));
    onDone();
  };
  const initial = request.kind === "CLASS_CHANGE" ? request.targetClassId : request.targetPlanId;
  if (enrollment.status === "ready" && row && initial) {
    const props = { studentId: request.studentId, row, initial, onClose, onDone: done, request: { id: request.id, student: request.studentName, createdAt: request.createdAt, onStale: stale } };
    return request.kind === "CLASS_CHANGE" ? <ChangeClassDialog {...props} /> : <ChangePlanDialog {...props} />;
  }
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title={t(`portalRequests.kinds.${request.kind}`)} size="sm">
      {enrollment.status === "forbidden" ? <ForbiddenState /> : enrollment.status === "ready" || enrollment.status === "error" || enrollment.status === "notFound" ? <ErrorState onRetry={enrollment.reload} /> : <LoadingState />}
    </Modal>
  );
}
