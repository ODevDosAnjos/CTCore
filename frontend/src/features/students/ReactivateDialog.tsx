import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useBlockOn } from "@/features/permissions/usePermissions";
import { Banner } from "@/components/ui/banner";
import { useToast } from "@/components/ui/toast";
import type { ChargeRow } from "@/features/charges/types";
import { EMPTY_REASON, reasonBody, reasonValid } from "@/features/reasons/reasons";
import { formatCurrency, todayIso } from "@/lib/format";
import { ModalityChecks } from "./InactivateDialog";
import { combine, ModalityDialog } from "./ModalityPickers";
import type { EnrollmentModality } from "./types";
import { reactivateModalities, useReactivationPreview } from "./useStudentRecord";
import { dayMonth, type ReturnLine } from "@/features/payments/ReturnNotice";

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
  const preview = useReactivationPreview(student.id);
  const line = (rowId: string) => preview.data?.lines.find((l) => l.modalityRowId === rowId);
  const total = picked.reduce((sum, id) => sum + (line(id)?.amountCents ?? 0), 0);
  const describe = (l: ReturnLine) =>
    l.outcome === "CHARGED"
      ? t(`${k}reactivate.${l.fullMonth ? "fullMonth" : "days"}`, { count: l.days, value: formatCurrency(l.amountCents), until: dayMonth(l.until) })
      : l.outcome === "COVERED"
        ? t(`${k}reactivate.covered`, { until: dayMonth(l.until) })
        : t(`${k}reactivate.noCharge`);
  const charge = picked.length === 0 || !preview.data ? [] : [total > 0 ? t(`${k}reactivate.charge`, { value: formatCurrency(total) }) : t(`${k}reactivate.nothing`)];
  return (
    <ModalityDialog
      size="sm"
      fullOnMobile
      cancelLabel={t("common.cancel")}
      title={t(`${k}reactivate.title`, { student: first })}
      {...combine(preview)}
      errorPrefix={`${k}reactivate.errors.`}
      onError={(e) => e.status === 409 && preview.reload()}
      submitLabel={t(`${k}reactivate.submit`)}
      canSubmit={picked.length > 0 && reasonValid(reason) && !!preview.data}
      summary={[...charge, t(`${k}reactivate.active`), ...(blockOn ? [t(`${k}reactivate.deadline`)] : []), t(`${k}reactivate.email`)]}
      reason={{ label: t(`${k}reason`), value: reason, onChange: setReason, context: "REACTIVATE" }}
      work={async () => {
        await reactivateModalities(student.id, { modalityRowIds: picked, totalCents: total, reason: reason.code, ...reasonBody(reason) });
        toast.success(t(`${k}reactivate.done`));
      }}
      onClose={onClose}
      onDone={onDone}
    >
      {(errors) => (
        <>
          {overdue.length > 0 && <Banner tone="warn">{t(`${k}reactivate.overdue`, { count: overdue.length, total: formatCurrency(overdue.reduce((s, c) => s + c.amountCents, 0)) })}</Banner>}
          <ModalityChecks rows={student.rows} value={picked} onChange={setPicked} error={errors.modalityRowIds} disabledHint={waiting} detail={(row) => { const l = line(row.id); return l && describe(l); }} />
        </>
      )}
    </ModalityDialog>
  );
}
