import { useState } from "react";
import { useTranslation } from "react-i18next";
import { BatchErrors } from "@/components/query/BatchErrors";
import { ErrorState, LoadingState } from "@/components/states";
import { useToast } from "@/components/ui/toast";
import { EMPTY_REASON, reasonBody, reasonValid } from "@/features/reasons/reasons";
import { formatCurrency } from "@/lib/format";
import { useScopedQuery } from "@/lib/useApiQuery";
import { ModalityDialog } from "./ModalityPickers";
import { previewReactivation, reactivateStudents } from "./useStudentRecord";

const k = "students.batchReactivate.";

// RN-INA-06, RNF-63: traz de volta as bloqueadas e pausadas dos marcados (tudo ou nada), com a conta dos dias antes de confirmar.
export function BatchReactivateDialog({ students, onClose, onDone }: { students: { id: string }[]; onClose: () => void; onDone: () => void }) {
  const { t } = useTranslation();
  const toast = useToast();
  const [reason, setReason] = useState(EMPTY_REASON);
  const ids = students.map((s) => s.id);
  const preview = useScopedQuery(["reactivationPreview", ids], () => previewReactivation(ids));
  const total = preview.data?.totalCents ?? 0;
  return (
    <ModalityDialog
      size="sm"
      fullOnMobile
      cancelLabel={t("common.cancel")}
      title={t(`${k}title`)}
      state="ready"
      errorPrefix={`${k}errors.`}
      onError={(e) => e.status === 409 && void preview.refetch()}
      submitLabel={t(`${k}submit`)}
      canSubmit={!!preview.data && preview.data.lines.length > 0 && reasonValid(reason)}
      summary={[...(preview.data ? [total > 0 ? t(`${k}charge`, { value: formatCurrency(total) }) : t(`${k}nothing`)] : []), t(`${k}active`)]}
      reason={{ label: t("students.situation.reason"), value: reason, onChange: setReason, context: "REACTIVATE" }}
      work={async () => {
        const { changed, unchanged } = await reactivateStudents({ studentIds: ids, reason: reason.code, ...reasonBody(reason), totalCents: total });
        const rest = unchanged ? ` ${t("students.situation.block.unchanged", { count: unchanged })}` : "";
        toast.success(t(`${k}done`, { count: changed }) + rest);
      }}
      onClose={onClose}
      onDone={onDone}
    >
      {(errors) => (
        <>
          {!preview.data && (preview.isError ? <ErrorState onRetry={() => void preview.refetch()} /> : <LoadingState />)}
          {preview.data && (
            <ul className="flex max-h-48 flex-col gap-1 overflow-y-auto text-sm" tabIndex={0} aria-label={t(`${k}list`)}>
              {preview.data.lines.map((l) => (
                <li key={l.modalityRowId}>
                  {l.studentName} · {l.modality}: {l.outcome === "CHARGED" ? formatCurrency(l.amountCents) : t(`${k}noCharge`)}
                </li>
              ))}
            </ul>
          )}
          <BatchErrors errors={errors} />
        </>
      )}
    </ModalityDialog>
  );
}
