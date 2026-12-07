import { useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { Modal } from "@/components/Modal";
import { ErrorState, LoadingState } from "@/components/states";
import { TeacherForm } from "./TeacherForm";
import { useTeacherOptions, type TeacherDetail } from "./useTeachers";

// RF-PRO-03: cadastro do professor em janela. A edição é a tela /professores/:id/editar (TeacherEditPage); o formulário é o mesmo.
export function TeacherFormDialog({ open, onClose, onSaved }: { open: boolean; onClose: () => void; onSaved: (saved: TeacherDetail) => void }) {
  const { t } = useTranslation();
  const loaded = useTeacherOptions(open);
  // O rodapé fixo da janela é preenchido pelo formulário (portal), que é quem sabe o estado dos botões.
  const [footer, setFooter] = useState<HTMLElement | null>(null);
  if (!open) return null;
  return (
    <Modal
      open
      onOpenChange={(o) => !o && onClose()}
      size="lg"
      scrim="canvas"
      title={t("teachers.form.newTitle")}
      footer={loaded.options ? <div ref={setFooter} className="flex flex-1 flex-wrap justify-end gap-2" /> : undefined}
    >
      {loaded.status === "loading" && <LoadingState />}
      {loaded.status === "error" && <ErrorState onRetry={loaded.retry} />}
      {loaded.options && (
        <TeacherForm
          key="new"
          options={loaded.options}
          heading="h3"
          renderFooter={(buttons) => footer && createPortal(buttons, footer)}
          onClose={onClose}
          onSaved={onSaved}
        />
      )}
    </Modal>
  );
}
