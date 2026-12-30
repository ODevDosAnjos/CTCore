import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { Banner } from "@/components/ui/banner";
import { ApiError } from "@/lib/api";
import { setTeacherManagement, type TeacherDetail } from "./useTeachers";
import { ActionError } from "@/components/errors/ActionError";

const KNOWN = ["FORBIDDEN", "CONFLICT", "STAFF_LIMIT_REACHED", "NOT_FOUND"];

export type ManagementTarget = { enabled: boolean };

// RN-ACE-27: janela antes de ligar ou desligar "Também faz gestão". Nenhum dos dois muda o preço da assinatura (RN-ASS-20).
export function ManagementSwitchDialog({ teacher, target, onClose, onDone }: { teacher: TeacherDetail; target: ManagementTarget | null; onClose: () => void; onDone: () => void }) {
  if (!target) return null;
  return <Body key={teacher.id} teacher={teacher} target={target} onClose={onClose} onDone={onDone} />;
}

function Body({ teacher, target, onClose, onDone }: { teacher: TeacherDetail; target: ManagementTarget; onClose: () => void; onDone: () => void }) {
  const { t } = useTranslation();
  const turningOn = !target.enabled;
  const [form, setForm] = useState<ReactNode>();

  async function confirm() {
    setForm(undefined);
    try {
      await setTeacherManagement(teacher.id, turningOn);
    } catch (e) {
      setForm(e instanceof ApiError && KNOWN.includes(e.code) ? t(`teachers.panel.management.errors.${e.code}`) : <ActionError plain error={e} />);
      throw e; // a janela segue aberta
    }
    onDone();
  }

  const k = turningOn ? "teachers.panel.management.enable" : "teachers.panel.management.disable";

  return (
    <ConfirmDialog
      open
      onOpenChange={(o) => !o && onClose()}
      tone={turningOn ? undefined : "danger"}
      scrim="canvas"
      size="md"
      title={t(`${k}.title`)}
      summary={t(`${k}.summary`, { name: teacher.name })}
      summaryItems={turningOn ? [t("teachers.panel.management.enable.twoStep"), t("teachers.panel.management.enable.noKeys")] : undefined}
      confirmLabel={t(`${k}.confirmYes`)}
      onConfirm={confirm}
    >
      {form && <Banner tone="danger">{form}</Banner>}
    </ConfirmDialog>
  );
}
