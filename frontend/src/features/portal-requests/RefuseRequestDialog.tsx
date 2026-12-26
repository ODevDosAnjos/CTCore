import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useToast } from "@/components/ui/toast";
import { formatDate } from "@/lib/format";
import { EMPTY_REASON, reasonBody, reasonValid } from "@/features/reasons/reasons";
import { ModalityDialog } from "@/features/students/ModalityPickers";
import { refuseRequest } from "./usePortalRequests";
import { requestDetail } from "./RequestSummary";
import type { PortalRequest } from "./types";

type Props = { request: PortalRequest; onClose: () => void; onDone: (decided: PortalRequest) => void };

// RF-MAT-04: recusar exige a mensagem ao aluno (3 a 500 caracteres); o texto sugerido já vem preenchido e é editável.
export function RefuseRequestDialog({ request, onClose, onDone }: Props) {
  const { t } = useTranslation();
  const toast = useToast();
  const k = "portalRequests.refuse.";
  const closure = request.kind === "CLOSURE";
  const first = request.studentName.split(" ")[0];
  const [reason, setReason] = useState(EMPTY_REASON);
  const decided = useRef<PortalRequest>(null);
  const modality = request.modality ?? "";
  const summary = closure
    ? [t(`${k}closureActive`, { modality }), t(`${k}closureMessage`, { student: first }), t(`${k}refused`)]
    : [t(`${k}who`, { student: request.studentName, kind: t(`portalRequests.kinds.${request.kind}`) }), requestDetail(t, request), t(`${k}refused`)];
  return (
    <ModalityDialog
      size="sm"
      fullOnMobile
      submitVariant="dangerSolid"
      cancelLabel={closure ? t(`${k}back`) : t("common.cancel")}
      title={t(closure ? `${k}closureTitle` : `${k}title`)}
      effect={closure ? t(`${k}closureSubtitle`, { student: request.studentName, modality, date: formatDate(request.createdAt).slice(0, 5), expires: request.expiresAt.slice(8, 10) + "/" + request.expiresAt.slice(5, 7) }) : undefined}
      state="ready"
      submitLabel={t(closure ? `${k}closureSubmit` : `${k}submit`)}
      submitAriaLabel={closure ? undefined : t(`${k}submitLabel`)}
      canSubmit={reasonValid(reason)}
      summary={summary}
      reason={{ label: t(`${k}reason`), value: reason, onChange: setReason, context: "REFUSE_REQUEST" }}
      work={async () => {
        decided.current = await refuseRequest(request.id, reasonBody(reason));
      }}
      onClose={onClose}
      onDone={() => {
        toast.success(t(`${k}done`));
        onDone(decided.current!);
      }}
      errorPrefix="portalRequests.errors."
    >
      {() => null}
    </ModalityDialog>
  );
}
