import { useState } from "react";
import { useTranslation } from "react-i18next";
import { MoneyField } from "@/components/fields/fields";
import { BatchErrors } from "@/components/query/BatchErrors";
import { ErrorState, LoadingState } from "@/components/states";
import { Banner } from "@/components/ui/banner";
import { DateField } from "@/components/ui/date-field";
import { Field } from "@/components/ui/field";
import { RadioCard } from "@/components/ui/radio-card";
import { useToast } from "@/components/ui/toast";
import { EMPTY_REASON, reasonBody, reasonValid } from "@/features/reasons/reasons";
import { useScopedQuery } from "@/lib/useApiQuery";
import { ModalityChecks } from "./BlockDialog";
import { ModalityDialog } from "./ModalityPickers";
import { decisions, inRange, PauseChargeChoices, ReturnForecast, returnRange } from "./pauseParts";
import type { EnrollmentModality, PauseMode, PausePreview, PausePreviewInput } from "./types";
import { pauseStudents, previewPause } from "./useStudentRecord";

const k = "students.pause.";

type Props = { onClose: () => void; onDone: () => void } & (
  | { student: { id: string; name: string; rows: EnrollmentModality[] }; students?: never }
  | { students: { id: string }[]; student?: never }
);

// RN-INA-13: pausa modalidades de um aluno (escolhidas) ou todas as ativas dos marcados (tudo ou nada). A prévia mostra quem vence na pausa antes de gravar.
export function PauseDialog({ student, students, onClose, onDone }: Props) {
  const { t } = useTranslation();
  const toast = useToast();
  const [picked, setPicked] = useState(student?.rows.length === 1 ? [student.rows[0].id] : []);
  const [returnsOn, setReturnsOn] = useState("");
  const [mode, setMode] = useState<PauseMode>("NO_CHARGE");
  const [amount, setAmount] = useState<number | null>(null);
  const [kept, setKept] = useState<string[]>([]);
  const [reason, setReason] = useState(EMPTY_REASON);
  const reduced = mode === "REDUCED";
  const body: PausePreviewInput | null =
    inRange(returnsOn) && (!student || picked.length > 0) && (!reduced || (amount ?? 0) > 0)
      ? { studentIds: student ? [student.id] : students.map((s) => s.id), ...(student ? { modalityRowIds: picked } : {}), returnsOn, mode, ...(reduced ? { amountCents: amount! } : {}) }
      : null;
  // Uma prévia por combinação; a anterior fica na tela enquanto a nova chega, para o resto da janela não pular.
  const preview = useScopedQuery<PausePreview>(["pausePreview", body], () => previewPause(body!), body !== null, true);
  const data = body ? preview.data : undefined;
  const current = data && !preview.isPlaceholderData ? data : undefined;
  const found = data?.students ?? [];
  const charges = found.flatMap((s) => s.charges);
  const names = student ? undefined : Object.fromEntries(found.flatMap((s) => s.modalities.map((m) => [m.modalityRowId, s.name])));
  const refused = found.filter((s) => s.blocker && (student || s.blocker !== "NOT_ACTIVE"));
  const already = student ? 0 : found.filter((s) => s.blocker === "NOT_ACTIVE").length;
  const chosen = data ? decisions(charges, kept, data.canCancel) : [];
  const allCanceled = chosen.every((d) => d.action === "CANCEL");
  const range = returnRange();
  const first = student?.name.split(" ")[0];
  return (
    <ModalityDialog
      size="sm"
      fullOnMobile
      cancelLabel={t("common.cancel")}
      title={student ? t(`${k}title`, { student: first }) : t(`${k}batchTitle`)}
      state="ready"
      errorPrefix={`${k}errors.`}
      onError={(e) => e.status === 409 && void preview.refetch()}
      submitLabel={t(`${k}submit`)}
      canSubmit={!!current && refused.length === 0 && reasonValid(reason)}
      summary={[student ? t(`${k}paused`) : t(`${k}batch`, { count: students.length }), t(`${k}returns`), t(`${k}notice`)]}
      reason={{ label: t("students.situation.reason"), value: reason, onChange: setReason, context: "PAUSE" }}
      work={async () => {
        const { changed, unchanged } = await pauseStudents({ ...body!, reason: reason.code, ...reasonBody(reason), charges: chosen });
        const rest = !student && unchanged ? ` ${t("students.situation.block.unchanged", { count: unchanged })}` : "";
        toast.success((student ? t(`${k}done`) : t(`${k}doneBatch`, { count: changed })) + rest);
      }}
      onClose={onClose}
      onDone={onDone}
    >
      {(errors) => (
        <>
          {student && <ModalityChecks rows={student.rows} value={picked} onChange={setPicked} error={errors.modalityRowIds} />}
          <Field label={t(`${k}returnsOn`)} required error={errors.returnsOn ?? (returnsOn && !inRange(returnsOn) ? t(`${k}range`) : undefined)}>
            {(c) => <DateField {...c} className="min-h-11" min={range.min} max={range.max} value={returnsOn} onChange={(e) => setReturnsOn(e.target.value)} />}
          </Field>
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-sm font-medium">{t(`${k}during`)}</legend>
            <RadioCard name="pause-mode" label={t(`${k}noCharge`)} checked={!reduced} onChange={() => setMode("NO_CHARGE")} />
            <RadioCard name="pause-mode" label={t(`${k}reduced`)} checked={reduced} onChange={() => setMode("REDUCED")} />
          </fieldset>
          {reduced && <MoneyField label={t(`${k}amount`)} required initial={amount ?? undefined} error={errors.amountCents} onChange={setAmount} />}
          {body && !data && (preview.isError ? <ErrorState onRetry={() => void preview.refetch()} /> : <LoadingState />)}
          {refused.length > 0 && (
            <Banner tone="danger">
              {refused.map((s) => t(`${k}blocker.${s.blocker}`, { student: s.name })).join(" ")}
            </Banner>
          )}
          {already > 0 && <p className="text-sm text-muted-foreground">{t(`${k}already`, { count: already })}</p>}
          {data && refused.length === 0 && (
            <>
              <PauseChargeChoices charges={charges} kept={kept} onChange={setKept} canCancel={data.canCancel} names={names} />
              {allCanceled && <ReturnForecast lines={found.flatMap((s) => s.returns)} date={returnsOn} />}
            </>
          )}
          {errors.charges && <p className="text-sm text-danger-foreground">{errors.charges}</p>}
          <BatchErrors errors={errors} />
        </>
      )}
    </ModalityDialog>
  );
}
