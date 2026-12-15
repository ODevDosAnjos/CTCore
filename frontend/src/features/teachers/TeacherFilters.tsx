import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import type { FilterSection, QuickFilter } from "@/components/query/FilterMenu";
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

export function teacherQuick(t: TFunction, { get, set, counts }: { get: (k: string) => string; set: (k: string, v: string) => void; counts?: Record<string, number> }): QuickFilter {
  return {
    label: t("teachers.filters.status"),
    value: get("status"),
    defaultId: "ACTIVE",
    allId: ALL_STATUS,
    options: [
      { id: "ACTIVE", name: t("teachers.filters.statusActive"), count: counts?.active },
      { id: "INACTIVE", name: t("teachers.filters.statusInactive") },
      { id: ALL_STATUS, name: t("teachers.filters.statusAll") },
    ],
    onChange: (id) => set("status", id),
    onClear: () => set("status", "ACTIVE"),
  };
}
