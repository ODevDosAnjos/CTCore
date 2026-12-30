import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Card } from "@/components/Card";
import { ErrorState } from "@/components/states";
import { Modal } from "@/components/Modal";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { Checkbox } from "@/components/ui/checkbox";
import { api } from "@/lib/api";
import { useApiQuery } from "@/lib/useApiQuery";
import { formatCurrency } from "@/lib/format";
import { ActionError } from "@/components/errors/ActionError";

// Espelha ModalityConfirmationItem do OpenAPI.
interface Item {
  modalityRowId: string;
  studentId: string;
  studentName: string;
  modality: string;
  unit: string;
  plan: string;
  planValueCents: number;
}

const NO_ITEMS: Item[] = [];

// RN-MAT-13: confirmação curta (plano e valor) da modalidade nova. Não bloqueia nada: janela que abre sozinha, "Depois" fecha até recarregar; sem pendência, não aparece.
export function ModalityConfirmations() {
  const { t } = useTranslation();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const q = useApiQuery<Item[]>("/portal/modality-confirmations");
  const items = q.data ?? NO_ITEMS;
  const loadFailed = q.status === "error" || q.status === "forbidden" || q.status === "notFound";
  const confirm = async (item: Item) => {
    setBusy(true);
    try {
      await api(`/portal/modality-confirmations/${item.modalityRowId}`, { method: "POST" });
      setAgreed(false);
      q.setData((all) => all?.filter((i) => i.modalityRowId !== item.modalityRowId));
      toast.success(t("portalConfirm.done"));
    } catch (e) {
      toast.error(<ActionError plain error={e} />);
    } finally {
      setBusy(false);
    }
  };
  if (loadFailed)
    return (
      <div className="mt-6">
        <Card heading="h2" title={t("portalConfirm.title")}>
          <ErrorState onRetry={q.reload} />
        </Card>
      </div>
    );
  const item = items[0];
  if (!item || dismissed) return null;
  return (
    <Modal
      open
      onOpenChange={(o) => !o && setDismissed(true)}
      title={t("portalConfirm.title")}
      size="sm"
      scrim="canvas"
      className="max-sm:bottom-0 max-sm:left-0 max-sm:top-auto max-sm:w-full max-sm:max-w-none max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-b-none"
      footer={
        <>
          <Button variant="outline" className="min-h-11" onClick={() => setDismissed(true)}>
            {t("portalConfirm.later")}
          </Button>
          <Button className="min-h-11" loading={busy} disabled={!agreed} onClick={() => confirm(item)}>
            {t("portalConfirm.confirm")}
          </Button>
        </>
      }
    >
      <p className="mb-3 break-words text-sm">{t("portalConfirm.student", { student: item.studentName })}</p>
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-muted-foreground">
            <th scope="col" className="py-1 font-medium">{t("portalConfirm.modality")}</th>
            <th scope="col" className="py-1 font-medium">{t("portalConfirm.plan")}</th>
            <th scope="col" className="py-1 text-right font-medium">{t("portalConfirm.value")}</th>
          </tr>
        </thead>
        <tbody>
          <tr className="border-t">
            <td className="py-2 break-words">{item.modality} · {item.unit}</td>
            <td className="py-2 break-words">{item.plan}</td>
            <td className="py-2 text-right">{formatCurrency(item.planValueCents)}</td>
          </tr>
        </tbody>
      </table>
      <div className="mt-3 flex">
        <Checkbox label={t("portalConfirm.agree")} checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
      </div>
    </Modal>
  );
}
