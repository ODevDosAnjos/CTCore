import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { Modal } from "@/components/Modal";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { CardForm } from "@/features/portal/CardForm";
import { ApiError, api } from "@/lib/api";

// RF-ASS-01: troca do cartão guardado. O CardForm entrega só o código de uso único; o servidor guarda a referência e liga a renovação automática.
export function ChangeCardDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const toast = useToast();
  const formId = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function save(cardToken: string) {
    if (busy) return;
    setBusy(true);
    setError(undefined);
    try {
      await api("/subscription/card", { method: "PUT", body: { cardToken } });
      toast.success(t("subscription.card.saved"));
      onClose();
    } catch (err) {
      setError(t(err instanceof ApiError && err.status === 503 ? "subscription.card.unavailable" : "subscription.card.generic"));
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      onOpenChange={(o) => !o && !busy && onClose()}
      title={t("subscription.card.title")}
      size="md"
      fullOnMobile
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" form={formId} loading={busy}>
            {t("subscription.card.submit")}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <p className="text-sm text-muted-foreground">{t("subscription.card.intro")}</p>
        {error && <Banner tone="danger">{error}</Banner>}
        <CardForm id={formId} onToken={({ token }) => void save(token)} />
      </div>
    </Modal>
  );
}
