import { useTranslation } from "react-i18next";
import type { FilterSection } from "@/components/query/FilterMenu";
import { usePlanModalities } from "./usePlans";

// Filtros de Financeiro › Planos (RF-PLA-02, RNF-51): modalidade, com vários valores.
export function usePlanSections(): FilterSection[] {
  const { t } = useTranslation();
  const modalities = usePlanModalities();
  return [{ key: "modalityId", label: t("plans.table.filters.modality"), options: modalities }];
}
