import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import type { FilterSection, QuickFilter } from "@/components/query/FilterMenu";
import { useClassFilterOptions } from "./useClasses";

// Filtros de Operação › Turmas (RF-TUR-01, RNF-51): modalidade, professor, faixa etária e dia da semana aceitam vários valores no endereço;
// a unidade vem da barra e a situação são as abas; o nome é a busca da própria tela.
export function useClassSections(): FilterSection[] {
  const { t } = useTranslation();
  const { modalities, teachers, ageRanges } = useClassFilterOptions();
  const weekdays = [1, 2, 3, 4, 5, 6, 7].map((d) => ({ id: String(d), name: t(`classes.weekdaysLong.${d}`) }));
  return [
    { key: "modalityId", label: t("classes.filters.modality"), options: modalities },
    { key: "teacherId", label: t("classes.filters.teacher"), options: teachers },
    { key: "ageRangeId", label: t("classes.filters.ageRange"), options: ageRanges },
    { key: "weekday", label: t("classes.filters.weekday"), options: weekdays },
    { key: "withoutActiveHead", label: t("classes.filters.head"), single: true, options: [{ id: "true", name: t("classes.withoutActiveHead") }] },
  ];
}

// Situação com contagem; o segundo clique na opção ligada a desliga.
export function classQuick(t: TFunction, { get, set, counts }: { get: (k: string) => string; set: (k: string, v: string) => void; counts?: Record<string, number> }): QuickFilter {
  return {
    label: t("classes.filters.status"),
    value: get("status"),
    options: [
      { id: "ACTIVE", name: t("classes.filters.statusActive"), count: counts?.active },
      { id: "INACTIVE", name: t("classes.filters.statusInactive"), count: counts?.inactive },
    ],
    onChange: (id) => set("status", id),
    onClear: () => set("status", ""),
  };
}
