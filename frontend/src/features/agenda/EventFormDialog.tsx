import { useId, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useFormErrors } from "@/components/fields/useFormErrors";
import { Modal } from "@/components/Modal";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { DateField } from "@/components/ui/date-field";
import { Field, Input, Textarea } from "@/components/ui/field";
import { Switch } from "@/components/ui/switch";
import { ApiError } from "@/lib/api";
import { todayIso } from "./agendaDates";
import { createEvent, updateEvent, type AgendaEvent, type EventKind } from "./useAgendaEvents";
import { ActionError } from "@/components/errors/ActionError";

const FIELDS = ["title", "date", "startsAt", "endsAt", "notes"];

// RF-AGE-04: Evento do tipo Seminário, Reunião ou Outro (um dia só). Novo (com a escolha do tipo em `header`) e edição pelo painel.
// "Avisar os alunos" abre o comunicado "Evento" e não existe na Reunião, que é só da equipe (RN-AGE-14, issue 909). O servidor reconfere tudo.
export function EventFormDialog({
  unit,
  kind,
  item,
  header,
  onClose,
  onSaved,
}: {
  unit: { id: string; name: string };
  kind: EventKind;
  item?: AgendaEvent;
  header?: ReactNode;
  onClose: () => void;
  onSaved: (saved: AgendaEvent, notify: boolean) => void;
}) {
  const { t } = useTranslation();
  const [title, setTitle] = useState(item?.title ?? "");
  const [date, setDate] = useState(item?.date ?? todayIso());
  const [from, setFrom] = useState(item?.startsAt ?? "");
  const [to, setTo] = useState(item?.endsAt ?? "");
  const [notes, setNotes] = useState(item?.notes ?? "");
  const [notify, setNotify] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const [serverErrors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const formId = useId();

  function validate(): Record<string, string> {
    const found: Record<string, string> = {};
    if (!title.trim()) found.title = t("agenda.event.titleRequired");
    if (!date) found.date = t("agenda.edit.dateRequired");
    if (!from || !to || to <= from) found.endsAt = t("agenda.edit.timeOrder");
    return found;
  }

  // Erro de campo só depois de tentar enviar, e some quando o valor fica válido (RNF-50); o do servidor vale até o próximo envio.
  const form = useFormErrors(validate);
  const errors: Record<string, string> = { ...serverErrors, ...form.visible };

  async function submit() {
    setErrors({});
    if (form.touchAll()) return;
    setBusy(true);
    setFailure(null);
    try {
      const body = { unitId: item?.unit.id ?? unit.id, kind, title: title.trim(), date, startsAt: from, endsAt: to, ...(notes.trim() ? { notes: notes.trim() } : {}) };
      const saved = item ? await updateEvent(item.id, body) : await createEvent(body);
      onClose();
      onSaved(saved, notify && kind !== "MEETING");
    } catch (e) {
      const next: Record<string, string> = {};
      if (e instanceof ApiError) for (const f of e.fields) next[f.field] = f.message;
      if (!Object.keys(next).some((k) => FIELDS.includes(k))) {
        if (e instanceof ApiError && [403, 404].includes(e.status)) next.form = t(`agenda.event.errors.${e.status}`);
        else setFailure(e);
      }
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
      title={t(item ? "agenda.event.titleEdit" : "agenda.new.title")}
      footer={
        <>
          <Button type="button" variant="outline" className="min-h-11" onClick={onClose} disabled={busy}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" form={formId} className="min-h-11" loading={busy}>
            {busy ? t("agenda.new.saving") : t(item ? "agenda.edit.save" : "agenda.new.save")}
          </Button>
        </>
      }
    >
      {header && <div className="mb-4">{header}</div>}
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
        <p className="text-sm text-muted-foreground">{item?.unit.name ?? unit.name}</p>
        <Field label={t("agenda.event.name")} error={errors.title} required>
          {(c) => <Input {...c} className="min-h-11" maxLength={80} value={title} onChange={(e) => setTitle(e.target.value)} />}
        </Field>
        <div className="grid grid-cols-3 gap-3">
          <Field label={t("agenda.edit.date")} error={errors.date}>
            {(c) => <DateField {...c} value={date} onChange={(e) => setDate(e.target.value)} className="min-h-11" />}
          </Field>
          <Field label={t("agenda.edit.startsAt")} error={errors.startsAt}>
            {(c) => <Input {...c} type="time" value={from} onChange={(e) => setFrom(e.target.value)} className="min-h-11" />}
          </Field>
          <Field label={t("agenda.edit.endsAt")} error={errors.endsAt}>
            {(c) => <Input {...c} type="time" value={to} onChange={(e) => setTo(e.target.value)} className="min-h-11" />}
          </Field>
        </div>
        <Field label={t("agenda.event.notes")} error={errors.notes}>
          {(c) => <Textarea {...c} maxLength={500} rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} />}
        </Field>
        {!item && kind !== "MEETING" && <Switch checked={notify} onCheckedChange={setNotify} label={t("agenda.new.notify")} description={t("agenda.event.notifyHelp")} />}
        {kind === "MEETING" && <p className="text-sm text-muted-foreground">{t("agenda.event.meetingHelp")}</p>}
        {failure != null && <ActionError error={failure} />}
        {errors.form && <Banner tone="danger">{errors.form}</Banner>}
      </form>
    </Modal>
  );
}
