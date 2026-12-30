import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Modal } from "@/components/Modal";
import { Button } from "@/components/ui/button";
import { ApiError } from "@/lib/api";
import { grantAccess, type TeacherDetail } from "./useTeachers";
import { Banner } from "@/components/ui/banner";
import { ActionError } from "@/components/errors/ActionError";

const KNOWN = ["ALREADY_LINKED", "STAFF_LIMIT_REACHED", "FORBIDDEN", "CONFLICT"];

// RN-PRO-02: envia o convite do vínculo de Professor; a unidade é a da academia, escolhida pelo servidor, que reconfere tudo.
export function GrantAccessDialog({ teacher, onClose, onDone }: { teacher: TeacherDetail | null; onClose: () => void; onDone: () => void }) {
  return teacher ? <Body key={teacher.id} teacher={teacher} onClose={onClose} onDone={onDone} /> : null;
}

function Body({ teacher, onClose, onDone }: { teacher: TeacherDetail; onClose: () => void; onDone: () => void }) {
  const { t } = useTranslation();
  const [form, setForm] = useState<ReactNode>();
  const [busy, setBusy] = useState(false);

  async function submit() {
    setForm(undefined);
    setBusy(true);
    try {
      await grantAccess(teacher.id);
    } catch (e) {
      setForm(e instanceof ApiError && KNOWN.includes(e.code) ? t(`teachers.panel.grant.errors.${e.code}`) : <ActionError plain error={e} />);
      setBusy(false);
      return;
    }
    setBusy(false);
    onClose();
    onDone();
  }

  return (
    <Modal open onOpenChange={(o) => !o && !busy && onClose()} title={t("teachers.panel.grant.title", { name: teacher.name })}>
      <form
        noValidate
        className="flex flex-col gap-3"
        aria-busy={busy}
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy) void submit();
        }}
      >
        <p className="text-sm text-muted-foreground">{t("teachers.panel.grant.explain", { email: teacher.email })}</p>
        {form && (
          <Banner tone="danger">
            {form}
          </Banner>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" className="min-h-11" onClick={onClose} disabled={busy}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" className="min-h-11" loading={busy}>
            {t("teachers.panel.grant.send")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
