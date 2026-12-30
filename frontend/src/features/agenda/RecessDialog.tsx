import { useFormErrors } from "@/components/fields/useFormErrors";
import { useId, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Modal } from "@/components/Modal";
import { Button } from "@/components/ui/button";
import { brShort, todayIso } from "./agendaDates";
import { useActiveClasses } from "./useLessonActions";
import { ApiError } from "@/lib/api";
import { createDay, updateDay, usePreview, type Choice, type NoClassDayItem } from "./useRecess";
import { Banner } from "@/components/ui/banner";
import { Checkbox } from "@/components/ui/checkbox";
import { ChoiceCards } from "@/components/ui/choice-cards";
import { DateField } from "@/components/ui/date-field";
import { Field } from "@/components/ui/field";
import { ReasonSelect } from "@/components/ReasonSelect";
import { OTHER, reasonBody, reasonValid, type ReasonValue } from "@/features/reasons/reasons";
import { ActionError } from "@/components/errors/ActionError";

const FIELDS = ["startsOn", "endsOn", "reason", "reasonText", "classIds"];

// RF-AGE-05: o Evento do tipo Recesso (novo e edição), da academia inteira ou só de algumas turmas. O servidor reconfere tudo.
// O aviso não é escolha: sai um na hora e outro na véspera (RN-AGE-10, issue 909). `header` traz a escolha do tipo do Novo evento.
export function RecessDialog({
  unit,
  item,
  header,
  onClose,
  onSaved,
}: {
  unit: Choice;
  item?: NoClassDayItem;
  header?: ReactNode;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useTranslation();
  const [startsOn, setStartsOn] = useState(item?.startsOn ?? todayIso());
  const [endsOn, setEndsOn] = useState(item && item.endsOn !== item.startsOn ? item.endsOn : "");
  const [reason, setReason] = useState<ReasonValue>(item ? { code: item.reason ?? OTHER, text: item.reasonText ?? "" } : { code: "", text: "" });
  const [onlySome, setOnlySome] = useState(!!item && !item.allClasses);
  const [classIds, setClassIds] = useState<string[]>(item?.classes.map((c) => c.id) ?? []);
  const [failure, setFailure] = useState<unknown>(null);
  const [serverErrors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const formId = useId();
  const endDate = endsOn || startsOn;
  const classes = useActiveClasses(item?.unit.id ?? unit.id);
  const chosenClasses = onlySome ? classIds : [];
  const preview = usePreview(startsOn, endDate, chosenClasses);

  function validate(): Record<string, string> {
    const found: Record<string, string> = {};
    if (!startsOn) found.startsOn = t("noClassDays.dialog.dateRequired");
    if (endsOn && endsOn < startsOn) found.endsOn = t("noClassDays.dialog.endRequired");
    if (!reason.code) found.reason = t("noClassDays.dialog.reasonRequired");
    else if (!reasonValid(reason)) found.reasonText = t("reasons.textError");
    if (onlySome && classIds.length === 0) found.classIds = t("noClassDays.dialog.classesRequired");
    return found;
  }

  // Erro de campo só depois de tentar enviar, e some quando o valor fica válido (RNF-50); o do servidor vale até o próximo envio.
  const form = useFormErrors(validate);
  const errors: Record<string, string> = { ...serverErrors, ...form.visible };

  async function submit() {
    setErrors({});
    const invalid = form.touchAll();
    if (invalid) return;
    const body = {
      startsOn,
      endsOn: endDate,
      reason: reason.code,
      ...reasonBody(reason),
      classIds: chosenClasses,
    };
    setBusy(true);
    setFailure(null);
    try {
      if (item) await updateDay(item.id, body);
      else await createDay(body);
      onClose();
      onSaved();
    } catch (e) {
      const next: Record<string, string> = {};
      if (e instanceof ApiError) for (const f of e.fields) next[f.field] = f.message;
      if (!Object.keys(next).some((k) => FIELDS.includes(k))) {
        if (e instanceof ApiError && [400, 403, 404, 409, 422].includes(e.status)) next.form = t(`noClassDays.dialog.errors.${e.status}`);
        else setFailure(e);
      }
      setErrors(next);
    } finally {
      setBusy(false);
    }
  }

  const submitLabel = busy ? t("noClassDays.dialog.saving") : t(item ? "noClassDays.dialog.saveEdit" : "noClassDays.dialog.save");
  const lessonCount = preview.data?.units.reduce((n, u) => n + u.lessons.length, 0) ?? 0;

  return (
    <Modal
      open
      size="md"
      scrim="canvas"
      fullOnMobile
      onOpenChange={(o) => !o && !busy && onClose()}
      title={t(item ? "noClassDays.dialog.titleEdit" : "noClassDays.dialog.titleNew")}
      footer={
        <>
          <Button type="button" variant="secondary" className="min-h-11" onClick={onClose} disabled={busy}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" form={formId} className="min-h-11" loading={busy}>
            {submitLabel}
          </Button>
        </>
      }
    >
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
        {header}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label={t("noClassDays.dialog.startsOn")} required error={errors.startsOn}>
            {(c) => <DateField {...c} className="min-h-11" value={startsOn} onChange={(e) => setStartsOn(e.target.value)} />}
          </Field>
          <Field label={t("noClassDays.dialog.endsOn")} error={errors.endsOn}>
            {(c) => <DateField {...c} className="min-h-11" value={endsOn} min={startsOn || undefined} onChange={(e) => setEndsOn(e.target.value)} />}
          </Field>
        </div>
        <ReasonSelect context="NO_CLASS_DAY" label={t("noClassDays.dialog.reason")} value={reason} onChange={setReason} error={errors.reason} textError={errors.reasonText} />
        <div className="flex flex-col gap-2">
          <ChoiceCards
            legend={t("noClassDays.dialog.classes")}
            columns={2}
            value={onlySome ? "SOME" : "ALL"}
            onChange={(v) => setOnlySome(v === "SOME")}
            options={[
              { value: "ALL", label: t("noClassDays.dialog.classesAll") },
              ...(classes.classes.length > 0 ? [{ value: "SOME", label: t("noClassDays.dialog.classesSome") }] : []),
            ]}
          />
          {onlySome && classes.classes.length > 0 && (
            <div className="ml-2 flex flex-col gap-2">
              {classes.classes.map((c) => (
                <Checkbox
                  key={c.id}
                  label={c.name}
                  checked={classIds.includes(c.id)}
                  onChange={(e) => setClassIds(e.target.checked ? [...classIds, c.id] : classIds.filter((x) => x !== c.id))}
                />
              ))}
            </div>
          )}
          <Err text={errors.classIds} />
        </div>
        <section aria-live="polite" aria-labelledby={`${formId}-previa`} className="flex flex-col gap-1 rounded-md bg-surface-soft p-3 text-sm">
          <h3 id={`${formId}-previa`} className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {t("noClassDays.dialog.preview")}
          </h3>
          {preview.status === "loading" && <p className="text-muted-foreground">{t("noClassDays.dialog.previewLoading")}</p>}
          {preview.status === "error" && (
            <Banner tone="danger">
              {t("noClassDays.dialog.previewError")}{" "}
              <button type="button" className="min-h-11 underline" onClick={preview.retry}>
                {t("noClassDays.dialog.previewRetry")}
              </button>
            </Banner>
          )}
          {preview.status === "ready" && (
            <>
              <p>{t("noClassDays.dialog.previewCount", { count: lessonCount, from: brShort(startsOn), to: brShort(endDate) })}</p>
              <p>{t("noClassDays.dialog.previewTrials")}</p>
            </>
          )}
        </section>
        <p className="text-sm text-muted-foreground">{t("noClassDays.dialog.noticeInfo")}</p>
        {failure != null && <ActionError error={failure} />}
        <Err text={errors.form} />
      </form>
    </Modal>
  );
}

function Err({ text }: { text?: string }) {
  return text ? (
    <Banner tone="danger">
      {text}
    </Banner>
  ) : null;
}
