import { useState } from "react";
import { useTranslation } from "react-i18next";
import { formatDate } from "@/lib/format";
import { changeClass } from "./useStudentRecord";
import { useClassAge } from "./useClassAge";
import { classLabel } from "./modalityDialogSummary";
import { EMPTY_REASON, reasonBody, reasonValid } from "@/features/reasons/reasons";
import { combine, type DecisionRequest, ModalityDialog, OtherClasses, PickSelect, ReadOnlyField, useClassChoices } from "./ModalityPickers";
import type { EnrollmentModality } from "./types";

// R9 (RN-MAT-15): troca a turma principal e os outros horários; vale na hora. O servidor reconfere as regras e o erro aparece no campo.
// `initial` é a turma pedida pelo aluno (RN-MAT-16): a janela abre com ela escolhida, e a gestão confere e confirma.
export function ChangeClassDialog({ studentId, row, initial, request, onClose, onDone }: { studentId: string; row: EnrollmentModality; initial?: string; request?: DecisionRequest; onClose: () => void; onDone: () => void }) {
  const { t } = useTranslation();
  const k = "students.record.enrollment.";
  const classes = useClassChoices(row.unit.id, row.modality.id);
  const [primary, setPrimary] = useState(initial ?? "");
  const [others, setOthers] = useState(row.otherClasses.map((c) => c.id).filter((id) => id !== initial));
  const [reason, setReason] = useState(EMPTY_REASON);
  const { state, retry } = combine(classes);
  const options = classes.data?.items ?? [];
  // RN-MAT-23: a turma que o aluno já tem, principal ou outro horário, não pede confirmação de novo.
  const age = useClassAge({ studentId, primary, others, classes: options, already: [row.primaryClass.id, ...row.otherClasses.map((c) => c.id)] });
  return (
    <ModalityDialog
      size="sm"
      title={request ? t(`${k}request.classTitle`, { student: request.student }) : t(`${k}class.title`)}
      effect={request ? t(`${k}class.fromRequest`, { student: request.student, date: formatDate(request.createdAt).slice(0, 5) }) : undefined}
      state={state}
      retry={retry}
      cancelLabel={t(request ? "common.no" : "common.cancel")}
      submitLabel={t(request ? `${k}class.confirmYes` : `${k}class.submit`)}
      submitAriaLabel={request ? undefined : t(`${k}class.submitLabel`)}
      canSubmit={!!primary && primary !== row.primaryClass.id && !age.pending && reasonValid(reason, true)}
      summary={request ? [t(`${k}request.classChange`, { from: row.primaryClass.name, to: options.find((c) => c.id === primary)?.name ?? "" }), t(`${k}request.whenClass`), t(`${k}request.notified`)] : [t(`${k}class.summary.now`), t(`${k}class.summary.same`)]}
      reason={{ label: t(`${k}reasonOptional`), value: reason, onChange: setReason, optional: true }}
      work={() => changeClass(studentId, row.id, { primaryClassId: primary, otherClassIds: others.filter((id) => id !== primary), ...reasonBody(reason), ...(request ? { portalRequestId: request.id } : {}), ...age.body })}
      onError={(e) => {
        if (e.code === "REQUEST_NOT_OPEN") request?.onStale();
        if (e.code === "AGE_RANGE_NOT_CONFIRMED") {
          classes.reload();
          age.reload();
        }
      }}
      onClose={onClose}
      onDone={onDone}
    >
      {(errors) => (
        <>
          <ReadOnlyField label={t(`${k}readOnlyModality`)} value={row.modality.name} />
          <ReadOnlyField label={t(`${k}class.current`)} value={row.primaryClass.name} />
          <PickSelect label={t(`${k}class.primary`)} value={primary} onChange={setPrimary} options={options.filter((c) => c.id !== row.primaryClass.id).map((c) => ({ id: c.id, name: classLabel(t, c) }))} error={errors.primaryClassId} />
          <OtherClasses options={options} primary={primary} value={others} onChange={setOthers} error={errors.otherClassIds} />
          {age.notice}
        </>
      )}
    </ModalityDialog>
  );
}
