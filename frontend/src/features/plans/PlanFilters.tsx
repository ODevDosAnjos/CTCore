import { useTranslation } from "react-i18next";
import type { FilterSection } from "@/components/query/FilterMenu";
import { usePlanModalities } from "./usePlans";

// Filtro de Financeiro › Planos e benefícios (RF-PLA-02, RNF-51): modalidade, com vários valores; a unidade vem da barra.
export function usePlanSections(): FilterSection[] {
  const { t } = useTranslation();
  return [{ key: "modalityId", label: t("plans.table.filters.modality"), options: usePlanModalities() }];
}
