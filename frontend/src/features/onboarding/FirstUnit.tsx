import type { ReactNode } from "react";
import { ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { useUnitDetail, type UnitDetail } from "@/features/units/useUnitSettings";
import { useApiQuery } from "@/lib/useApiQuery";

type Unit = Omit<ReturnType<typeof useUnitDetail>, "detail"> & { detail: UnitDetail };

/** A unidade da academia (a que o cadastro criou), com os estados de carregamento e erro. */
export function FirstUnit({ children }: { children: (unit: Unit) => ReactNode }) {
  const unit = useApiQuery<{ id: string }>("/units/current");
  if (unit.status === "loading" || unit.status === "idle") return <LoadingState />;
  if (unit.status === "forbidden") return <ForbiddenState />;
  if (!unit.data) return <ErrorState onRetry={unit.reload} />;
  return <Detail id={unit.data.id}>{children}</Detail>;
}

function Detail({ id, children }: { id: string; children: (unit: Unit) => ReactNode }) {
  const unit = useUnitDetail(id);
  if (unit.status === "loading") return <LoadingState />;
  if (unit.status === "forbidden") return <ForbiddenState />;
  if (!unit.detail) return <ErrorState onRetry={unit.retry} />;
  return <>{children({ ...unit, detail: unit.detail })}</>;
}
