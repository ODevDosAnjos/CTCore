import { useTranslation } from "react-i18next";
import type { FilterSection } from "@/components/query/FilterMenu";
import { useStudentFilterOptions } from "@/features/students/useStudents";
import { ANNOUNCEMENT_TYPES } from "./types";

// Filtros de Comunicação › Comunicados (RF-COM-01, RNF-51): turma e tipo aceitam vários valores; o período (envio ou agendamento, D9) é o filtro único
// de período do modelo, e sem datas vale "Últimos 30 dias". A unidade vem do alcance do perfil.
export function useAnnouncementSections(): FilterSection[] {
  const { t } = useTranslation();
  const { classes } = useStudentFilterOptions();
  return [
    { key: "classId", label: t("announcements.filters.class"), options: classes },
    { key: "type", label: t("announcements.filters.type"), options: ANNOUNCEMENT_TYPES.map((id) => ({ id, name: t(`announcements.types.${id}`) })) },
  ];
}
