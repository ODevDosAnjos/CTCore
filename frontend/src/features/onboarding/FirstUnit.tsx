import type { ReactNode } from "react";
import { ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { useUnitDetail, type UnitDetail } from "@/features/units/useUnitSettings";
import { useUnits } from "@/features/units/useUnits";

type Unit = Omit<ReturnType<typeof useUnitDetail>, "detail"> & { detail: UnitDetail };

/** A primeira unidade ativa da organização (a que o cadastro criou), com os estados de carregamento e erro. */
export function FirstUnit({ children }: { children: (unit: Unit) => ReactNode }) {
  const units = useUnits();
  if (units.status === "loading") return <LoadingState />;
  if (units.status === "forbidden") return <ForbiddenState />;
  const first = units.units?.find((u) => u.active);
  if (!first) return <ErrorState onRetry={units.retry} />;
  return <Detail id={first.id}>{children}</Detail>;
}

function Detail({ id, children }: { id: string; children: (unit: Unit) => ReactNode }) {
  const unit = useUnitDetail(id);
  if (unit.status === "loading") return <LoadingState />;
  if (unit.status === "forbidden") return <ForbiddenState />;
  if (!unit.detail) return <ErrorState onRetry={unit.retry} />;
  return <>{children({ ...unit, detail: unit.detail })}</>;
}
