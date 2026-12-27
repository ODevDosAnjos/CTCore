import { useTranslation } from "react-i18next";
import type { FilterSection } from "@/components/query/FilterMenu";
import { usePlanModalities } from "./usePlans";

// Filtros de Financeiro › Planos (RF-PLA-02, RNF-51): modalidade, com vários valores, e "Outras unidades" (Sim ou Não) só quando a
// organização usa "Depende do plano" (D5 do item 653); a unidade vem da barra.
export function usePlanSections(crossUnit: boolean): FilterSection[] {
  const { t } = useTranslation();
  const modalities = usePlanModalities();
  const sections: FilterSection[] = [{ key: "modalityId", label: t("plans.table.filters.modality"), options: modalities }];
  if (crossUnit)
    sections.push({
      key: "validOtherUnits",
      label: t("plans.table.filters.otherUnits"),
      single: true,
      options: [
        { id: "true", name: t("plans.table.otherYes") },
        { id: "false", name: t("plans.table.otherNo") },
      ],
    });
  return sections;
}
