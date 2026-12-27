import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Modal } from "@/components/Modal";
import { Button } from "@/components/ui/button";
import { ApiError } from "@/lib/api";
import { deleteDay, type NoClassDayItem } from "./useRecess";
import { Banner } from "@/components/ui/banner";
import { Checkbox } from "@/components/ui/checkbox";
import { ActionError } from "@/components/errors/ActionError";

// RF-AGE-05: desfazer o Recesso futuro. "Avisar as turmas" vem ligado e manda o aviso de aulas de volta (RN-AGE-10); a unidade desfaz só o seu dia.
export function UndoRecessDialog({ item, onClose, onDone }: { item: NoClassDayItem; onClose: () => void; onDone: () => void }) {
  const { t } = useTranslation();
  const [notify, setNotify] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ReactNode>("");

  async function confirm() {
    setBusy(true);
    try {
      await deleteDay(item.id, notify);
      onClose();
      onDone();
    } catch (e) {
      setError(e instanceof ApiError && [403, 404, 409].includes(e.status) ? t(`noClassDays.undoDialog.errors.${e.status}`) : <ActionError plain error={e} />);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      size="sm"
      onOpenChange={(o) => !o && !busy && onClose()}
      title={t("noClassDays.undoDialog.title")}
      footer={
        <>
          <Button variant="secondary" className="min-h-11" onClick={onClose} disabled={busy}>
            {t("common.cancel")}
          </Button>
          <Button writes variant="dangerSolid" className="min-h-11" onClick={() => void confirm()} loading={busy}>
            {t("noClassDays.undoDialog.confirm")}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <p>{t("noClassDays.undoDialog.summary")}</p>
        <Checkbox label={t("noClassDays.undoDialog.notify")} checked={notify} onChange={(e) => setNotify(e.target.checked)} />
        {error && <Banner tone="danger">{error}</Banner>}
      </div>
    </Modal>
  );
}
