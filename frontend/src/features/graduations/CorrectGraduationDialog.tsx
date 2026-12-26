import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Banner } from "@/components/ui/banner";
import { DateField } from "@/components/ui/date-field";
import { DegreeCounter } from "@/components/ui/degree-counter";
import { Field } from "@/components/ui/field";
import { GraduationBelt } from "@/components/ui/graduation-belt";
import { useToast } from "@/components/ui/toast";
import { EMPTY_REASON, reasonBody, reasonValid } from "@/features/reasons/reasons";
import { combine, ModalityDialog, PickSelect } from "@/features/students/ModalityPickers";
import type { GraduationTimelineItem } from "@/features/students/types";
import { useResource } from "@/features/students/useStudentRecord";
import { api } from "@/lib/api";
import type { GraduationContext } from "./useGraduations";

// RN-GRA-12, RF-GRA-04: "Corrigir" um registro errado; o servidor cria o registro novo e marca o errado (nada é apagado nem avisado).
export function CorrectGraduationDialog({ studentId, modalityId, item, onClose, onDone }: { studentId: string; modalityId: string; item: GraduationTimelineItem; onClose: () => void; onDone: () => void }) {
  const { t } = useTranslation();
  const k = "graduationList.correct.";
  const toast = useToast();
  const context = useResource<GraduationContext>(`/graduations/context?studentId=${studentId}`);
  const modality = context.status === "ready" ? context.data?.modalities.find((m) => m.id === modalityId) : undefined;
  const [levelId, setLevel] = useState(item.level.id);
  const [degree, setDegree] = useState(item.degree);
  const [date, setDate] = useState(item.achievedOn ?? "");
  const [reason, setReason] = useState(EMPTY_REASON);
  const level = modality?.levels.find((l) => l.id === levelId);
  const dateError = date && modality && date > modality.today ? t("graduationList.register.futureDate") : undefined;
  const changed = levelId !== item.level.id || degree !== item.degree || date !== (item.achievedOn ?? "");
  const state = combine(context);
  const belt = (name: string, color: string, secondary: string | null | undefined, n: number) => (
    <GraduationBelt name={name} color={color} secondaryColor={secondary} degree={n} label={n ? t("graduationList.belt", { level: name, count: n }) : name} />
  );

  return (
    <ModalityDialog
      title={t(`${k}title`)}
      state={modality || state.state !== "ready" ? state.state : "error"}
      retry={state.retry}
      size="md"
      scrim="canvas"
      cancelLabel={t("common.cancel")}
      submitLabel={t(`${k}submit`)}
      canSubmit={!!level && !!date && !dateError && changed && reasonValid(reason)}
      errorPrefix={`${k}errors.`}
      reason={{ label: t(`${k}reason`), value: reason, onChange: setReason, context: "CORRECT_GRADUATION" }}
      work={() => api(`/graduations/${item.id}/correction`, { method: "POST", body: { levelId, degree, achievedOn: date, ...reasonBody(reason) } })}
      onClose={onClose}
      onDone={() => {
        toast.success(t(`${k}done`));
        onDone();
      }}
    >
      {(errors) => (
        <>
          <Banner tone="info">{t(`${k}info`)}</Banner>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <span className="block text-sm font-medium">{t(`${k}wrong`)}</span>
              <div className="mt-1 flex min-h-11 items-center rounded-md border border-input bg-surface-soft px-3 text-sm">
                {belt(item.level.name, item.level.color, item.level.secondaryColor, item.degree)}
              </div>
            </div>
            <div>
              <span className="block text-sm font-medium">{t(`${k}right`)}</span>
              <div className="mt-1 flex min-h-11 items-center rounded-md border border-input px-3 text-sm">
                {level ? belt(level.name, level.color, level.secondaryColor, degree) : "—"}
              </div>
            </div>
            <PickSelect
              label={t(`${k}level`)}
              required
              value={levelId}
              onChange={(id) => {
                setLevel(id);
                setDegree(0);
              }}
              options={modality?.levels ?? []}
              error={errors.levelId}
            />
            <div>
              <DegreeCounter label={t(`${k}degree`)} value={degree} max={level?.maxDegree ?? 0} onChange={setDegree} disabled={!level} />
              {errors.degree && <p className="text-xs text-danger-foreground">{errors.degree}</p>}
            </div>
            <Field label={t(`${k}achievedOn`)} required error={dateError ?? errors.achievedOn}>
              {(c) => <DateField {...c} value={date} max={modality?.today} onChange={(e) => setDate(e.target.value)} />}
            </Field>
          </div>
        </>
      )}
    </ModalityDialog>
  );
}
