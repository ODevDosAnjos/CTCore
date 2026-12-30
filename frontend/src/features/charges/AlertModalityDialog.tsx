import { useTranslation } from "react-i18next";
import { Modal } from "@/components/Modal";
import { ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { EndModalityDialog } from "@/features/students/EndModalityDialog";
import { InactivateDialog } from "@/features/students/InactivateDialog";
import { useEnrollment } from "@/features/students/useStudentRecord";
import type { OverdueCharge } from "./types";

export type AlertAction = "inactivate" | "end";

// RN-INA-12 (#1275): inativar ou encerrar direto da linha em atraso, com as mesmas janelas da ficha; a matrícula é lida só ao abrir.
export function AlertModalityDialog({ row, action, onClose, onDone }: { row: OverdueCharge; action: AlertAction; onClose: () => void; onDone: () => void }) {
  const { t } = useTranslation();
  const q = useEnrollment(row.student.id, true);
  const modality = q.data?.modalities.find((m) => m.id === row.modalityRowId);
  // Só a ativa que a pessoa pode mudar: outra pessoa pode ter mexido nela depois que a lista chegou.
  if (q.data && modality && modality.status === "ACTIVE" && modality.canEdit) {
    const others = q.data.modalities.filter((m) => m.status !== "ENDED" && m.id !== modality.id);
    return action === "inactivate" ? (
      <InactivateDialog student={{ ...row.student, rows: [modality], keepsActive: others.some((m) => m.status === "ACTIVE") }} onClose={onClose} onDone={onDone} />
    ) : (
      <EndModalityDialog studentId={row.student.id} studentName={row.student.name} row={modality} others={others.map((m) => m.modality.name)} onClose={onClose} onDone={onDone} />
    );
  }
  return (
    <Modal open onOpenChange={(open) => !open && onClose()} title={t(`charges.overdue.actions.${action}`)}>
      {q.status === "loading" ? <LoadingState /> : q.status === "forbidden" || q.data ? <ForbiddenState /> : <ErrorState onRetry={q.reload} />}
    </Modal>
  );
}
