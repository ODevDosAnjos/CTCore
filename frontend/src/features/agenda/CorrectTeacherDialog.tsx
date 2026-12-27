import { useFormErrors } from "@/components/fields/useFormErrors";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { Modal } from "@/components/Modal";
import { ReasonSelect } from "@/components/ReasonSelect";
import { EMPTY_REASON, reasonBody, reasonValid } from "@/features/reasons/reasons";
import { ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Field, Select } from "@/components/ui/field";
import { SummaryBox } from "@/components/ui/summary-box";
import { ApiError } from "@/lib/api";
import { br, weekday } from "./agendaDates";
import { lessonName } from "./lessonText";
import type { LessonDetail } from "./useLesson";
import { editLesson, useUnitTeachers } from "./useLessonActions";
import { ActionError } from "@/components/errors/ActionError";

// RF-AGE-03, RN-AGE-08: corrigir o professor de aula concluída (até 30 dias), com motivo. Data e horário não mudam. O servidor reconfere.
export function CorrectTeacherDialog({ lesson, onClose, onSaved }: { lesson: LessonDetail | null; onClose: () => void; onSaved: () => void }) {
  if (!lesson) return null;
  return <Body key={lesson.id} lesson={lesson} onClose={onClose} onSaved={onSaved} />;
}

function Body({ lesson, onClose, onSaved }: { lesson: LessonDetail; onClose: () => void; onSaved: () => void }) {
  const { t } = useTranslation();
  const formId = useId();
  const options = useUnitTeachers(lesson.unit.id, lesson.date);
  const [teacherId, setTeacherId] = useState(lesson.teacher?.id ?? "");
  const [reason, setReason] = useState(EMPTY_REASON);
  const [failure, setFailure] = useState<unknown>(null);
  const [serverErrors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const current = lesson.teacher;
  const teachers = !current || options.teachers.some((x) => x.id === current.id) ? options.teachers : [current, ...options.teachers];
  const day = t(`agenda.weekdaysLong.${weekday(lesson.date)}`).split("-")[0];

  function validate(): Record<string, string> {
    const found: Record<string, string> = {};
    if (!teacherId) found.teacherId = t("agenda.edit.teacherRequired");
    if (!reason.code) found.reason = t("agenda.correct.reasonRequired");
    else if (!reasonValid(reason)) found.reasonText = t("reasons.textError");
    return found;
  }

  // Erro de campo só depois de tentar enviar, e some quando o valor fica válido (RNF-50); o do servidor vale até o próximo envio.
  const form = useFormErrors(validate);
  const errors: Record<string, string> = { ...serverErrors, ...form.visible };

  async function submit() {
    setErrors({});
    const invalid = form.touchAll();
    if (invalid) return;
    setBusy(true);
    setFailure(null);
    try {
      await editLesson(lesson.id, { scope: "THIS", date: lesson.date, startsAt: lesson.startsAt, endsAt: lesson.endsAt, teacherId, ...reasonBody(reason) });
      onClose();
      onSaved();
    } catch (e) {
      const next: Record<string, string> = {};
      if (e instanceof ApiError && e.fields.length) for (const f of e.fields) next[f.field] = f.message;
      else if (e instanceof ApiError && [403, 404, 409, 422].includes(e.status)) next.form = t(`agenda.correct.errors.${e.status}`);
      else setFailure(e);
      setErrors(next);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      size="md"
      fullOnMobile
      onOpenChange={(o) => !o && !busy && onClose()}
      title={t("agenda.correct.title")}
      footer={
        options.status === "ready" && (
          <>
            <Button type="button" variant="outline" className="min-h-11" onClick={onClose} disabled={busy}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" form={formId} className="min-h-11" loading={busy}>
              {busy ? t("agenda.correct.saving") : t("agenda.correct.save")}
            </Button>
          </>
        )
      }
    >
      {options.status === "loading" && <LoadingState />}
      {options.status === "forbidden" && <ForbiddenState />}
      {options.status === "error" && <ErrorState onRetry={options.retry} />}
      {options.status === "ready" && (
        <form
          id={formId}
          noValidate
          className="flex flex-col gap-4"
          aria-busy={busy}
          onSubmit={(e) => {
            e.preventDefault();
            if (!busy) void submit();
          }}
        >
          <p className="text-sm text-muted-foreground">{t("agenda.correct.subtitle", { name: lessonName(lesson), day, date: br(lesson.date) })}</p>
          <Field label={t("agenda.correct.teacher")} error={errors.teacherId}>
            {(c) => (
              <Select {...c} className="min-h-11" value={teacherId} onChange={(e) => setTeacherId(e.target.value)}>
                {!current && <option value="">{t("agenda.teacherPending")}</option>}
                {teachers.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <ReasonSelect context="CORRECT_TEACHER" label={t("agenda.correct.reason")} value={reason} onChange={setReason} error={errors.reason} textError={errors.reasonText} />
          <SummaryBox label={t("agenda.correct.summaryLabel")} items={[t("agenda.correct.summaryDate"), t("agenda.correct.summarySubstitution"), t("agenda.correct.summaryAudit")]} />
          <p className="text-xs text-muted-foreground">{t("agenda.correct.note")}</p>
          {failure != null && <ActionError error={failure} />}
          {errors.form && <Banner tone="danger">{errors.form}</Banner>}
        </form>
      )}
    </Modal>
  );
}
