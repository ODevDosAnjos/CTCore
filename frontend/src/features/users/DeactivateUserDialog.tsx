import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Modal } from "@/components/Modal";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { deactivateUser, type StaffUser } from "./useUsers";
import { ActionError } from "@/components/errors/ActionError";

// RF-ACE-06: desativa o vínculo; vale também para o único Administrador (issue 1268, D7).
export function DeactivateUserDialog({ user, onClose, onDone }: { user: StaffUser | null; onClose: () => void; onDone: () => void }) {
  return user ? <Body key={user.linkId} user={user} onClose={onClose} onDone={onDone} /> : null;
}

function Body({ user, onClose, onDone }: { user: StaffUser; onClose: () => void; onDone: () => void }) {
  const { t } = useTranslation();
  const [error, setError] = useState<ReactNode>();
  const [busy, setBusy] = useState(false);

  async function run() {
    setBusy(true);
    setError(undefined);
    try {
      await deactivateUser(user.linkId);
    } catch (e) {
      setError(<ActionError plain error={e} />);
      setBusy(false);
      return;
    }
    setBusy(false);
    onClose();
    onDone();
  }

  return (
    <Modal open onOpenChange={(o) => !o && !busy && onClose()} title={t("administrators.deactivate.title", { name: user.name })}>
      <div className="flex flex-col gap-3">
        <p>{t(user.status === "PENDING" ? "administrators.deactivate.summaryPending" : "administrators.deactivate.summary")}</p>
        {error && (
          <Banner tone="danger">{error}</Banner>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="secondary" className="min-h-11" onClick={onClose} disabled={busy}>
            {t("common.cancel")}
          </Button>
          <Button writes type="button" className="min-h-11" onClick={() => void run()} loading={busy}>
            {t("administrators.deactivate.confirm")}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
