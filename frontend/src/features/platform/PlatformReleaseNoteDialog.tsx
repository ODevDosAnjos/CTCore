import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Modal } from "@/components/Modal";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { DateField } from "@/components/ui/date-field";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { todayIso } from "@/lib/format";
import { WriteError } from "./platformWrite";
import { NOTE_AREAS, usePlatformReleaseNoteActions, type ReleaseNote } from "./usePlatformReleaseNotes";

const len = (s: string) => s.trim().length;

// RF-PNL-08: janelas "Nova nota de versão" e "Editar nota de versão" (sem número de versão: só data, área, título e texto).
export function PlatformReleaseNoteDialog({ note, onClose, onSaved }: { note: ReleaseNote | null; onClose: () => void; onSaved: () => void }) {
  const { t } = useTranslation();
  const toast = useToast();
  const actions = usePlatformReleaseNoteActions();
  const [publishedOn, setPublishedOn] = useState(note?.publishedOn ?? todayIso());
  const [area, setArea] = useState<string>(note?.area ?? "");
  const [title, setTitle] = useState(note?.title ?? "");
  const [text, setText] = useState(note?.text ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<ReactNode>("");
  const [busy, setBusy] = useState(false);
  const e = (key: string) => t(`platform.notices.note.errors.${key}`);

  async function submit(ev: React.FormEvent) {
    ev.preventDefault();
    const found: Record<string, string> = {};
    if (!publishedOn || publishedOn > todayIso()) found.publishedOn = e("publishedOn");
    if (!area) found.area = e("area");
    if (len(title) < 3 || len(title) > 120) found.title = e("headline");
    if (len(text) < 5 || len(text) > 1000) found.text = e("text");
    setErrors(found);
    setFailure("");
    if (Object.keys(found).length > 0) return;
    setBusy(true);
    const body = { publishedOn, area: area as (typeof NOTE_AREAS)[number], title: title.trim(), text: text.trim() };
    try {
      if (note) await actions.update(note.id, body);
      else await actions.create(body);
    } catch (err) {
      const w = err instanceof WriteError ? err : new WriteError(e("generic"));
      setErrors(w.fields);
      setFailure(Object.keys(w.fields).length > 0 ? "" : w.failure);
      setBusy(false);
      return;
    }
    toast.success(t(note ? "platform.notices.note.updated" : "platform.notices.note.created"));
    onSaved();
    onClose();
  }

  return (
    <Modal
      open
      onOpenChange={(o) => !o && onClose()}
      title={t(note ? "platform.notices.note.editTitle" : "platform.notices.note.newTitle")}
      footer={
        <>
          <Button type="button" variant="ghost" onClick={onClose}>
            {t("platform.notices.note.cancel")}
          </Button>
          <Button type="submit" form="platform-note-form" disabled={busy}>
            {t(note ? "platform.notices.note.save" : "platform.notices.note.submit")}
          </Button>
        </>
      }
    >
      <form id="platform-note-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
        {failure && <Banner tone="danger">{failure}</Banner>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("platform.notices.note.fields.publishedOn")} required error={errors.publishedOn}>
            {(c) => <DateField {...c} value={publishedOn} onChange={(ev) => setPublishedOn(ev.target.value)} />}
          </Field>
          <Field label={t("platform.notices.note.fields.area")} required error={errors.area}>
            {(c) => (
              <Select {...c} value={area} onChange={(ev) => setArea(ev.target.value)}>
                <option value="">{t("platform.notices.note.chooseArea")}</option>
                {NOTE_AREAS.map((a) => (
                  <option key={a} value={a}>
                    {t(`platform.notices.areas.${a}`)}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        </div>
        <Field label={t("platform.notices.note.fields.title")} required error={errors.title}>
          {(c) => <Input {...c} value={title} maxLength={120} onChange={(ev) => setTitle(ev.target.value)} />}
        </Field>
        <Field label={t("platform.notices.note.fields.text")} required error={errors.text}>
          {(c) => <Textarea {...c} value={text} maxLength={1000} onChange={(ev) => setText(ev.target.value)} />}
        </Field>
      </form>
    </Modal>
  );
}
