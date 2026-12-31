import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useBlockOn } from "@/features/permissions/usePermissions";
import { Banner } from "@/components/ui/banner";
import { useToast } from "@/components/ui/toast";
import type { ChargeRow } from "@/features/charges/types";
import { EMPTY_REASON, reasonBody, reasonValid } from "@/features/reasons/reasons";
import { formatCurrency, todayIso } from "@/lib/format";
import { ModalityChecks } from "./InactivateDialog";
import { ModalityDialog } from "./ModalityPickers";
import type { EnrollmentModality } from "./types";
import { reactivateModalities } from "./useStudentRecord";

const k = "students.situation.";

// RN-INA-06 e 07: reativa mesmo com débito; a bloqueada pela gestão ainda na carência aparece desabilitada, com a data.
export function ReactivateDialog({ student, overdue, onClose, onDone }: { student: { id: string; name: string; rows: EnrollmentModality[] }; overdue: ChargeRow[]; onClose: () => void; onDone: () => void }) {
  const { t } = useTranslation();
  const blockOn = useBlockOn();
  const toast = useToast();
  const today = todayIso();
  const waiting = (row: EnrollmentModality) =>
    row.reactivableOn && row.reactivableOn > today ? t(`${k}reactivate.from`, { date: `${row.reactivableOn.slice(8, 10)}/${row.reactivableOn.slice(5, 7)}` }) : undefined;
  const free = student.rows.filter((r) => !waiting(r));
  const [picked, setPicked] = useState(free.length === 1 ? [free[0].id] : []);
  const [reason, setReason] = useState(EMPTY_REASON);
  const first = student.name.split(" ")[0];
  return (
    <ModalityDialog
      size="sm"
      fullOnMobile
      cancelLabel={t("common.cancel")}
      title={t(`${k}reactivate.title`, { student: first })}
      state="ready"
      submitLabel={t(`${k}reactivate.submit`)}
      canSubmit={picked.length > 0 && reasonValid(reason)}
      summary={[t(`${k}reactivate.active`), ...(blockOn ? [t(`${k}reactivate.deadline`)] : []), t(`${k}reactivate.email`)]}
      reason={{ label: t(`${k}reason`), value: reason, onChange: setReason, context: "REACTIVATE" }}
      work={async () => {
        await reactivateModalities(student.id, { modalityRowIds: picked, reason: reason.code, ...reasonBody(reason) });
        toast.success(t(`${k}reactivate.done`));
      }}
      onClose={onClose}
      onDone={onDone}
    >
      {(errors) => (
        <>
          {overdue.length > 0 && <Banner tone="warn">{t(`${k}reactivate.overdue`, { count: overdue.length, total: formatCurrency(overdue.reduce((s, c) => s + c.amountCents, 0)) })}</Banner>}
          <ModalityChecks rows={student.rows} value={picked} onChange={setPicked} error={errors.modalityRowIds} disabledHint={waiting} />
        </>
      )}
    </ModalityDialog>
  );
}
