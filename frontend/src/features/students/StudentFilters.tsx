import { useTranslation } from "react-i18next";
import type { FilterSection } from "@/components/query/FilterMenu";
import { csv } from "@/components/query/FilterMenu";
import { QuickFilters } from "@/components/ui/quick-filters";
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

// As abas mostram a contagem do servidor, são exclusivas e o segundo clique na ativa a desliga (D2).
export function StudentTabs({ get, set, counts }: { get: (k: string) => string; set: (k: string, v: string) => void; counts?: Record<string, number> }) {
  const { t } = useTranslation();
  const tab = get("status") === "FORMER" ? "FORMER" : get("status") === "ACTIVE" ? "ACTIVE" : get("financial") === "OVERDUE" ? "OVERDUE" : "";
  const withCount = (key: string, n?: number) => ({ key, label: t(`students.quick.${key}`), count: n });
  const pick = (key: string) => {
    const next = key === tab ? "" : key;
    set("status", next === "ACTIVE" || next === "FORMER" ? next : "");
    set("financial", next === "OVERDUE" ? "OVERDUE" : "");
  };
  return (
    <QuickFilters
      className="order-first w-full"
      value={tab}
      onChange={pick}
      options={[withCount("ACTIVE", counts?.active), withCount("OVERDUE", counts?.overdue), { ...withCount("BLOCKED"), soon: true }, withCount("FORMER", counts?.former)]}
    />
  );
}
