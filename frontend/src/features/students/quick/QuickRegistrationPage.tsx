import { useTranslation } from "react-i18next";
import { EmptyState, ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { PageHeader } from "@/components/ui/page-header";
import { useSelectedUnit, useUnitScope } from "@/features/units/UnitScopeProvider";
import { QuickGrid } from "./QuickGrid";

// RF-MAT-06: cadastro rápido em grade, na unidade escolhida no topo (RNF-58).
export function QuickRegistrationPage() {
  const { t } = useTranslation();
  const { status, retry } = useUnitScope();
  const { unitId } = useSelectedUnit();
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t("students.quickRegistration.title")} />
      {status === "loading" ? (
        <LoadingState />
      ) : status === "forbidden" ? (
        <ForbiddenState />
      ) : status === "error" ? (
        <ErrorState onRetry={retry} />
      ) : !unitId ? (
        <EmptyState text={t("students.quickRegistration.noUnit")} />
      ) : (
        <QuickGrid key={unitId} unitId={unitId} />
      )}
    </div>
  );
}
