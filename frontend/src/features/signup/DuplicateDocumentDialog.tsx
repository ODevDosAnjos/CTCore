import { useTranslation } from "react-i18next";
import { ConfirmDialog } from "@/components/ConfirmDialog";

/** RN-CAD-02: documento já cadastrado em uma organização; só segue com a confirmação do usuário. */
export function DuplicateDocumentDialog({ open, onOpenChange, onConfirm }: { open: boolean; onOpenChange: (open: boolean) => void; onConfirm: () => void | Promise<void> }) {
  const { t } = useTranslation();
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title={t("signup.duplicate.title")}
      summary={t("signup.duplicate.text")}
      confirmLabel={t("signup.duplicate.confirm")}
      cancelLabel={t("signup.duplicate.cancel")}
      onConfirm={onConfirm}
    />
  );
}
