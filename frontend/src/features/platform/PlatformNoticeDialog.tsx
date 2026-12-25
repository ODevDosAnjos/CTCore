import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Modal } from "@/components/Modal";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DateField } from "@/components/ui/date-field";
import { Field, Input, Textarea } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { todayIso } from "@/lib/format";
import { WriteError } from "./platformWrite";
import { usePlatformNoticeActions, type NoticeAudience, type PlatformNotice } from "./usePlatformNotices";

const AUDIENCES: NoticeAudience[] = ["COORDINATOR", "ADMINISTRATOR", "TEACHER"];
const len = (s: string) => s.trim().length;

// RF-PNL-08: janelas "Novo aviso" e "Editar aviso". Confere o que dá no próprio formulário (o servidor confere de novo) e mostra o erro dele sem fechar.
export function PlatformNoticeDialog({ notice, onClose, onSaved }: { notice: PlatformNotice | null; onClose: () => void; onSaved: () => void }) {
  const { t } = useTranslation();
  const toast = useToast();
  const actions = usePlatformNoticeActions();
  const [title, setTitle] = useState(notice?.title ?? "");
  const [text, setText] = useState(notice?.text ?? "");
  const [audience, setAudience] = useState<NoticeAudience[]>(notice?.audience ?? ["COORDINATOR", "ADMINISTRATOR"]);
  const [important, setImportant] = useState(notice?.important ?? false);
  const [startsOn, setStartsOn] = useState(notice?.startsOn ?? todayIso());
  const [endsOn, setEndsOn] = useState(notice?.endsOn ?? todayIso());
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<ReactNode>("");
  const [busy, setBusy] = useState(false);
  const e = (key: string) => t(`platform.notices.notice.errors.${key}`);

  function check() {
    const found: Record<string, string> = {};
    if (len(title) < 3 || len(title) > 120) found.title = e("headline");
    if (len(text) < 5 || len(text) > 500) found.text = e("text");
    if (audience.length === 0) found.audience = e("audience");
    if (!startsOn || (!notice && startsOn < todayIso())) found.startsOn = e("startsOn");
    if (!endsOn || endsOn < startsOn) found.endsOn = e("endsOn");
    return found;
  }

  async function submit(ev: React.FormEvent) {
    ev.preventDefault();
    const found = check();
    setErrors(found);
    setFailure("");
    if (Object.keys(found).length > 0) return;
    setBusy(true);
    const body = { title: title.trim(), text: text.trim(), audience, important, startsOn, endsOn };
    try {
      if (notice) await actions.update(notice.id, body);
      else await actions.create(body);
    } catch (err) {
      const w = err instanceof WriteError ? err : new WriteError(e("generic"));
      setErrors(w.fields);
      setFailure(Object.keys(w.fields).length > 0 ? "" : w.failure);
      setBusy(false);
      return;
    }
    toast.success(t(notice ? "platform.notices.notice.updated" : "platform.notices.notice.created"));
    onSaved();
    onClose();
  }

  const toggle = (a: NoticeAudience) => setAudience((cur) => (cur.includes(a) ? cur.filter((x) => x !== a) : [...cur, a]));
  return (
    <Modal
      open
      onOpenChange={(o) => !o && onClose()}
      title={t(notice ? "platform.notices.notice.editTitle" : "platform.notices.notice.newTitle")}
      footer={
        <>
          <Button type="button" variant="ghost" onClick={onClose}>
            {t("platform.notices.notice.cancel")}
          </Button>
          <Button type="submit" form="platform-notice-form" disabled={busy}>
            {t(notice ? "platform.notices.notice.save" : "platform.notices.notice.submit")}
          </Button>
        </>
      }
    >
      <form id="platform-notice-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
        {failure && <Banner tone="danger">{failure}</Banner>}
        <Field label={t("platform.notices.notice.fields.title")} required error={errors.title}>
          {(c) => <Input {...c} value={title} maxLength={120} onChange={(ev) => setTitle(ev.target.value)} />}
        </Field>
        <Field label={t("platform.notices.notice.fields.text")} required error={errors.text}>
          {(c) => <Textarea {...c} value={text} maxLength={500} onChange={(ev) => setText(ev.target.value)} />}
        </Field>
        <fieldset aria-describedby="platform-notice-audience-hint" className="flex flex-col gap-1">
          <legend className="text-sm font-medium">{t("platform.notices.notice.fields.audience")}</legend>
          <div className="flex flex-wrap gap-x-4">
            {AUDIENCES.map((a) => (
              <Checkbox key={a} label={t(`platform.notices.audience.${a}`)} checked={audience.includes(a)} onChange={() => toggle(a)} />
            ))}
          </div>
          <p id="platform-notice-audience-hint" className="text-xs text-muted-foreground">
            {t("platform.notices.notice.audienceHint")}
          </p>
          {errors.audience && (
            <p role="alert" className="text-xs text-danger-foreground">
              {errors.audience}
            </p>
          )}
        </fieldset>
        <Checkbox label={t("platform.notices.notice.fields.important")} checked={important} onChange={(ev) => setImportant(ev.target.checked)} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("platform.notices.notice.fields.startsOn")} required error={errors.startsOn}>
            {(c) => <DateField {...c} value={startsOn} onChange={(ev) => setStartsOn(ev.target.value)} />}
          </Field>
          <Field label={t("platform.notices.notice.fields.endsOn")} required error={errors.endsOn}>
            {(c) => <DateField {...c} value={endsOn} onChange={(ev) => setEndsOn(ev.target.value)} />}
          </Field>
        </div>
      </form>
    </Modal>
  );
}
