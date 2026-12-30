import { useTranslation } from "react-i18next";
import type { AgendaData } from "./useAgenda";
import { FilterMenu } from "@/components/query/FilterMenu";

export interface FilterValues {
  teacherId: string;
  modalityId: string;
}

// RF-AGE-01 e RNF-51: professor e modalidade no botão "Filtros", cada um com vários valores.
export function AgendaFilters({ options, values, onChange }: { options?: AgendaData; values: FilterValues; onChange: (v: Partial<FilterValues>) => void }) {
  const { t } = useTranslation();
  return (
    <FilterMenu
      compact
      sections={[
        { key: "teacherId", label: t("agenda.filters.teacher"), options: options?.teachers ?? [] },
        { key: "modalityId", label: t("agenda.filters.modality"), options: options?.modalities ?? [] },
      ]}
      get={(k) => (k === "teacherId" ? values.teacherId : values.modalityId)}
      set={(k, v) => onChange({ [k]: v })}
      clear={() => onChange({ teacherId: "", modalityId: "" })}
    />
  );
}
