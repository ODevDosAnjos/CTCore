import { useTranslation } from "react-i18next";
import type { FilterSection } from "@/components/query/FilterMenu";
import { QuickFilters } from "@/components/ui/quick-filters";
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
  ];
}

// Abas de situação com contagem; o segundo clique na ativa a desliga.
export function ClassTabs({ get, set, counts }: { get: (k: string) => string; set: (k: string, v: string) => void; counts?: Record<string, number> }) {
  const { t } = useTranslation();
  const status = get("status");
  return (
    <QuickFilters
      className="order-first w-full"
      value={status}
      onChange={(k) => set("status", k === status ? "" : k)}
      options={[
        { key: "ACTIVE", label: t("classes.filters.statusActive"), count: counts?.active },
        { key: "INACTIVE", label: t("classes.filters.statusInactive"), count: counts?.inactive },
      ]}
    />
  );
}
