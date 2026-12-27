import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import type { FilterSection, QuickFilter } from "@/components/query/FilterMenu";
import { csv } from "@/components/query/FilterMenu";
import { useGraduation } from "@/features/modalities/useGraduation";
import { useStudentFilterOptions } from "./useStudents";

const SEALS = ["INCOMPLETE_REGISTRATION", "EMAIL_PROBLEM", "BIRTHDAY_TODAY", "NEW", "SCHOLARSHIP", "TERM_PENDING"];

// Filtros de Pessoas › Alunos (RF-ALU-01, RNF-51): cada um aceita vários valores no endereço (`?ageRangeId=a,b`), salvo selo e nível, que a rota
// recebe um por vez. Unidade só em "Todas as unidades" (RNF-58). O nível depende de uma modalidade só.
export function useStudentSections(get: (k: string) => string, showUnit: boolean): FilterSection[] {
  const { t } = useTranslation();
  const { units, ageRanges, modalities, classes } = useStudentFilterOptions();
  const modalityIds = csv(get("modalityId"));
  const graduation = useGraduation(modalityIds.length === 1 ? modalityIds[0] : null);
  return [
    ...(showUnit ? [{ key: "unitId", label: t("students.filters.unit"), options: units }] : []),
    { key: "ageRangeId", label: t("students.filters.ageRange"), options: ageRanges },
    { key: "seal", label: t("students.filters.seal"), options: SEALS.map((id) => ({ id, name: t(`students.seals.${id}`) })), single: true },
    { key: "modalityId", label: t("students.filters.modality"), options: modalities, clears: ["levelId"] },
    { key: "classId", label: t("students.filters.class"), options: classes },
    { key: "levelId", label: t("students.filters.level"), options: graduation.data?.levels ?? [], single: true, disabled: modalityIds.length !== 1 },
  ];
}

// O filtro rápido (R2) mostra a contagem do servidor, é de escolha única e o segundo clique na opção ligada a desliga (D2).
export function studentQuick(t: TFunction, { get, set, counts }: { get: (k: string) => string; set: (k: string, v: string) => void; counts?: Record<string, number> }): QuickFilter {
  const status = ["ACTIVE", "BLOCKED", "FORMER"].includes(get("status")) ? get("status") : "";
  const value = status || (get("financial") === "OVERDUE" ? "OVERDUE" : "");
  const option = (id: string, count?: number) => ({ id, name: t(`students.quick.${id}`), count });
  return {
    label: t("students.quick.label"),
    value,
    options: [option("ACTIVE", counts?.active), option("OVERDUE", counts?.overdue), option("BLOCKED", counts?.blocked), option("FORMER", counts?.former)],
    onChange: (id) => {
      set("status", id === "OVERDUE" ? "" : id);
      set("financial", id === "OVERDUE" ? "OVERDUE" : "");
    },
    onClear: () => {
      set("status", "");
      set("financial", "");
    },
  };
}
