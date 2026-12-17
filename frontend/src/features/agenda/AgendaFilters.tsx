import { useTranslation } from "react-i18next";
import type { AgendaData } from "./useAgenda";
import { Select } from "@/components/ui/field";
import { FilterMenu } from "@/components/query/FilterMenu";
import { modalityColor } from "./LessonCard";

export interface FilterValues {
  unitId: string;
  teacherId: string;
  modalityId: string;
}

// RF-AGE-01 e RNF-51: professor e modalidade no botão "Filtros", cada um com vários valores; a unidade só aparece quando o alcance tem mais de uma. A legenda usa a mesma cor dos cartões (some no celular, R6).
export function AgendaFilters({ options, values, onChange, noLegend, hideUnit }: { hideUnit?: boolean; options?: AgendaData; values: FilterValues; onChange: (v: Partial<FilterValues>) => void; noLegend?: boolean }) {
  const { t } = useTranslation();
  return (
    <>
      {options && !hideUnit && options.units.length > 1 && (
        <label className="flex items-center gap-2 text-sm">
          {t("agenda.filters.unit")}
          <Select className="h-9 min-h-0 w-auto" value={values.unitId || options.unit?.id || ""} onChange={(e) => onChange({ unitId: e.target.value, teacherId: "", modalityId: "" })}>
            {options.units.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </Select>
        </label>
      )}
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
      {!noLegend && (
        <ul aria-label={t("agenda.legend")} className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {(options?.modalities ?? []).map((m) => (
            <li key={m.id} className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <span aria-hidden="true" className="size-2 shrink-0 rounded-full" style={{ backgroundColor: modalityColor(m.id) }} />
              {m.name}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
