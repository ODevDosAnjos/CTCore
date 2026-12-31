import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ErrorState, LoadingState } from "@/components/states";
import { DateField } from "@/components/ui/date-field";
import { Field } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { formatDate } from "@/lib/format";
import { ModalityChecks } from "./BlockDialog";
import { ModalityDialog } from "./ModalityPickers";
import { decisions, inRange, PauseChargeChoices, ReturnForecast, returnRange } from "./pauseParts";
import type { EnrollmentModality } from "./types";
import { changePauseDate, usePauseChangePreview } from "./useStudentRecord";

const k = "students.pause.";

// RN-INA-13: antecipa ou adia a volta de uma modalidade pausada; voltar hoje é "Reativar".
export function ChangePauseDialog({ student, rows, onClose, onDone }: { student: { id: string; name: string }; rows: EnrollmentModality[]; onClose: () => void; onDone: () => void }) {
  const { t } = useTranslation();
  const toast = useToast();
  const [picked, setPicked] = useState([rows[0].id]);
  const row = rows.find((r) => r.id === picked[0]) ?? rows[0];
  const [returnsOn, setReturnsOn] = useState("");
  const [kept, setKept] = useState<string[]>([]);
  const changed = inRange(returnsOn) && returnsOn !== row.returnsOn;
  const preview = usePauseChangePreview(student.id, row.id, changed ? returnsOn : null);
  const data = preview.data;
  const chosen = data ? decisions(data.charges, kept, data.canCancel) : [];
  const range = returnRange();
  return (
    <ModalityDialog
      size="sm"
      fullOnMobile
      cancelLabel={t("common.cancel")}
      title={t(`${k}changeTitle`, { student: student.name.split(" ")[0] })}
      state="ready"
      errorPrefix={`${k}errors.`}
      onError={(e) => e.status === 409 && preview.reload()}
      submitLabel={t(`${k}changeSubmit`)}
      canSubmit={changed && !!data}
      work={async () => {
        await changePauseDate(student.id, row.id, { returnsOn, charges: chosen });
        toast.success(t(`${k}changed`));
      }}
      onClose={onClose}
      onDone={onDone}
    >
      {(errors) => (
        <>
          {/* Uma data por vez: cada modalidade tem a própria volta. */}
          {rows.length > 1 && <ModalityChecks rows={rows} value={picked} onChange={(v) => setPicked([v.find((id) => id !== row.id) ?? row.id])} />}
          {row.returnsOn && <p className="text-sm text-muted-foreground">{t(`${k}current`, { modality: row.modality.name, date: formatDate(row.returnsOn) })}</p>}
          <Field label={t(`${k}newDate`)} required error={errors.returnsOn ?? (returnsOn && !inRange(returnsOn) ? t(`${k}range`) : undefined)}>
            {(c) => <DateField {...c} className="min-h-11" min={range.min} max={range.max} value={returnsOn} onChange={(e) => setReturnsOn(e.target.value)} />}
          </Field>
          {changed && !data && (preview.status === "loading" ? <LoadingState /> : <ErrorState onRetry={preview.reload} />)}
          {data && (
            <>
              {data.charges.length > 0 && <PauseChargeChoices charges={data.charges} kept={kept} onChange={setKept} canCancel={data.canCancel} />}
              {chosen.every((d) => d.action === "CANCEL") && <ReturnForecast lines={[data.back]} date={returnsOn} />}
            </>
          )}
          {errors.charges && <p className="text-sm text-danger-foreground">{errors.charges}</p>}
        </>
      )}
    </ModalityDialog>
  );
}
