import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { useToast } from "@/components/ui/toast";
import { EMPTY_REASON, reasonBody, reasonValid } from "@/features/reasons/reasons";
import { ApiError } from "@/lib/api";
import { formatCurrency } from "@/lib/format";
import { useScopedQuery } from "@/lib/useApiQuery";
import { ModalityDialog } from "./ModalityPickers";
import { cancelAccumulated, previewAccumulated } from "./useStudentRecord";

const k = "students.accumulated.";

// RF-INA-02, RN-INA-06: cancela as vencidas em aberto dos marcados, com um motivo, tudo ou nada.
export function BatchAccumulatedDialog({ students, onClose, onDone }: { students: { id: string }[]; onClose: () => void; onDone: () => void }) {
  const { t } = useTranslation();
  const toast = useToast();
  const [reason, setReason] = useState(EMPTY_REASON);
  const ids = students.map((s) => s.id);
  const preview = useScopedQuery(["accumulatedPreview", ids], () => previewAccumulated(ids));
  const data = preview.data;
  const forbidden = preview.error instanceof ApiError && preview.error.status === 403;
  return (
    <ModalityDialog
      size="sm"
      fullOnMobile
      submitVariant="dangerSolid"
      cancelLabel={t("common.back")}
      title={t(`${k}title`)}
      state="ready"
      errorPrefix={`${k}errors.`}
      onError={(e) => e.status === 409 && void preview.refetch()}
      submitLabel={t(`${k}submit`)}
      canSubmit={!!data && data.count > 0 && reasonValid(reason)}
      summary={data && data.count > 0 ? [t(`${k}summary`, { count: data.count, total: formatCurrency(data.totalCents) }), t("charges.cancel.note")] : undefined}
      reason={{ label: t("charges.actions.reason"), value: reason, onChange: setReason, context: "CANCEL_CHARGE" }}
      work={async () => {
        const { canceled } = await cancelAccumulated({ studentIds: ids, totalCents: data!.totalCents, reason: reason.code, ...reasonBody(reason) });
        toast.success(t(`${k}done`, { count: canceled }));
      }}
      onClose={onClose}
      onDone={onDone}
    >
      {() => (
        <>
          {!data && (forbidden ? <ForbiddenState /> : preview.isError ? <ErrorState onRetry={() => void preview.refetch()} /> : <LoadingState />)}
          {data?.count === 0 && <p className="text-sm text-muted-foreground">{t(`${k}none`)}</p>}
          {data && data.count > 0 && (
            <ul className="flex max-h-48 flex-col gap-1 overflow-y-auto text-sm" tabIndex={0} aria-label={t(`${k}list`)}>
              {data.students.map((s) => (
                <li key={s.studentId}>{t(`${k}line`, { name: s.name, count: s.count, total: formatCurrency(s.totalCents) })}</li>
              ))}
            </ul>
          )}
        </>
      )}
    </ModalityDialog>
  );
}
