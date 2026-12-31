import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { Field, Input } from "@/components/ui/field";
import { formatCurrency, formatDate } from "@/lib/format";
import { ModalityDialog } from "./ModalityPickers";
import { changeDueDay, useDueDayPreview } from "./useStudentRecord";

export const MAX_DUE_DAY = 28;
const short = (iso: string) => formatDate(iso).slice(0, 5);

// RN-MAT-03, RN-PLA-10: mudar o dia de vencimento do aluno. Antes de confirmar, o servidor mostra por modalidade a data nova, os dias e o valor;
// o total visto volta na gravação (409 se mudou).
export function ChangeDueDayDialog({ studentId, current, onClose, onDone }: { studentId: string; current: number; onClose: () => void; onDone: () => void }) {
  const { t } = useTranslation();
  const k = "students.record.enrollment.changeDay.";
  const [text, setText] = useState("");
  const day = Number(text);
  const valid = day >= 1 && day <= MAX_DUE_DAY;
  const wanted = valid && day !== current ? day : null;
  const preview = useDueDayPreview(studentId, wanted);
  const data = wanted !== null && preview.status === "ready" ? preview.data : undefined;
  const problem = !text ? undefined : !valid ? t(`${k}outOfRange`) : day === current ? t(`${k}sameDay`) : undefined;
  return (
    <ModalityDialog
      size="sm"
      title={t(`${k}title`)}
      effect={t(`${k}effect`, { day: current })}
      state="ready"
      cancelLabel={t("common.cancel")}
      submitLabel={t(`${k}submit`)}
      canSubmit={!!data}
      errorPrefix={`${k}errors.`}
      work={() => changeDueDay(studentId, day, data!.totalCents)}
      onError={(e) => e.status === 409 && preview.reload()}
      onClose={onClose}
      onDone={onDone}
    >
      {(errors) => (
        <>
          <Field label={t(`${k}day`)} required hint={t(`${k}dayHint`)} error={problem ?? errors.dueDay}>
            {(c) => <Input {...c} inputMode="numeric" maxLength={2} value={text} onChange={(e) => setText(e.target.value.replace(/\D/g, ""))} />}
          </Field>
          {wanted !== null && preview.status === "loading" && <LoadingState />}
          {wanted !== null && preview.status === "forbidden" && <ForbiddenState />}
          {wanted !== null && (preview.status === "error" || preview.status === "notFound") && <ErrorState onRetry={preview.reload} />}
          {data && data.lines.length === 0 && <p className="text-sm text-muted-foreground">{t(`${k}nothingMoves`)}</p>}
          {data && data.lines.length > 0 && (
            <ul className="flex flex-col gap-2" aria-label={t(`${k}changes`)}>
              {data.lines.map((l) => (
                <li key={l.modalityRowId} className="rounded-md border p-3 text-sm">
                  <span className="block font-medium">{`${l.modality} · ${l.plan}`}</span>
                  <span className="block">{t(`${k}moves`, { from: short(l.currentDueOn), to: short(l.newDueOn) })}</span>
                  {l.proratedDays > 0 && <span className="block text-muted-foreground">{t(`${k}days`, { count: l.proratedDays, value: formatCurrency(l.proratedCents) })}</span>}
                  <span className="block font-medium">{t(`${k}amount`, { value: formatCurrency(l.amountCents) })}</span>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </ModalityDialog>
  );
}
