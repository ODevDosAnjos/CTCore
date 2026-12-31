import { useTranslation } from "react-i18next";
import { LastChange } from "@/components/LastChange";
import { EmptyState, ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { Banner } from "@/components/ui/banner";
import { useApiQuery } from "@/lib/useApiQuery";
import { FunctionCard, type FunctionList } from "./FunctionCard";
import { OverdueBlockCard } from "./OverdueBlockCard";

export { FunctionCard, type FunctionList, type FunctionView, type PendingGroup, type PendingList } from "./FunctionCard";

// RF-ORG-11 (RN-ORG-18): um cartão por função. Muda na hora, sem "Salvar"; desligar pede confirmação com o que fica pendente.
export function FunctionsTab({ canEdit }: { canEdit: boolean }) {
  const { t } = useTranslation();
  const q = useApiQuery<FunctionList>("/organization/functions");
  if (q.status === "loading") return <LoadingState />;
  if (q.status === "forbidden") return <ForbiddenState />;
  if (!q.data) return <ErrorState onRetry={q.reload} />;
  return (
    <div className="flex flex-col gap-4">
      {!canEdit && <Banner tone="info">{t("academyFunctions.readOnly")}</Banner>}
      {q.data.functions.length === 0 ? (
        <EmptyState text={t("academyFunctions.emptyText")} />
      ) : (
        q.data.functions.map((fn) => (fn.key === "overdue-block" ? <OverdueBlockCard key={fn.key} fn={fn} canEdit={canEdit} /> : <FunctionCard key={fn.key} fn={fn} canEdit={canEdit} />))
      )}
      {/* R5: o texto de estado vem depois do conteúdo. */}
      <LastChange value={q.data.lastChange} />
    </div>
  );
}
