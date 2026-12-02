import { useTranslation } from "react-i18next";
import type { FilterSection } from "@/components/query/FilterMenu";
import { QuickFilters } from "@/components/ui/quick-filters";
import { ALL_STATUS, useTeacherFilterOptions } from "./useTeachers";

// Filtros de Pessoas › Professores (RF-PRO-01, RNF-51): modalidade e unidade aceitam vários valores; a situação são as abas (a tela abre em Ativos);
// o nome é a busca da própria tela. A unidade só aparece em "Todas as unidades" (RNF-58).
export function useTeacherSections(showUnit: boolean): FilterSection[] {
  const { t } = useTranslation();
  const { modalities, units } = useTeacherFilterOptions();
  return [
    { key: "modalityId", label: t("teachers.filters.modality"), options: modalities },
    ...(showUnit ? [{ key: "unitId", label: t("teachers.filters.unit"), options: units }] : []),
  ];
}

export function TeacherTabs({ get, set, counts }: { get: (k: string) => string; set: (k: string, v: string) => void; counts?: Record<string, number> }) {
  const { t } = useTranslation();
  return (
    <QuickFilters
      className="order-first w-full"
      value={get("status")}
      onChange={(k) => set("status", k)}
      options={[
        { key: "ACTIVE", label: t("teachers.filters.statusActive"), count: counts?.active },
        { key: "INACTIVE", label: t("teachers.filters.statusInactive") },
        { key: ALL_STATUS, label: t("teachers.filters.statusAll") },
      ]}
    />
  );
}
