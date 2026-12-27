import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { BatchErrors } from "@/components/query/BatchErrors";
import { useToast } from "@/components/ui/toast";
import { EMPTY_REASON, reasonBody, reasonValid } from "@/features/reasons/reasons";
import { ModalityDialog } from "@/features/students/ModalityPickers";
import type { PortalRequest } from "./types";
import { refuseRequests } from "./usePortalRequests";

// Issue 799 (RF-MAT-04): o mesmo motivo para todos os marcados; tudo ou nada.
export function BatchRefuseDialog({ requests, onClose, onDone }: { requests: PortalRequest[]; onClose: () => void; onDone: () => void }) {
  const { t } = useTranslation();
  const toast = useToast();
  const k = "portalRequests.batch.";
  const [reason, setReason] = useState(EMPTY_REASON);
  const refused = useRef(0);
  return (
    <ModalityDialog
      size="sm"
      fullOnMobile
      submitVariant="dangerSolid"
      cancelLabel={t("common.cancel")}
      title={t(`${k}title`)}
      state="ready"
      submitLabel={t("portalRequests.refuse.submit")}
      canSubmit={reasonValid(reason)}
      summary={[t(`${k}summary`, { count: requests.length })]}
      reason={{ label: t("portalRequests.refuse.reason"), value: reason, onChange: setReason, context: "REFUSE_REQUEST" }}
      work={async () => {
        refused.current = (await refuseRequests(requests.map((r) => r.id), reasonBody(reason))).refused;
      }}
      onClose={onClose}
      onDone={() => {
        toast.success(t(`${k}done`, { count: refused.current }));
        onDone();
      }}
      errorPrefix="portalRequests.errors."
    >
      {(errors) => <BatchErrors errors={errors} />}
    </ModalityDialog>
  );
}
