import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import type { FilterSection } from "@/components/query/FilterMenu";
import { useStudentFilterOptions } from "@/features/students/useStudents";
import { ANNOUNCEMENT_TYPES } from "./types";
import { fetchAuthors } from "./useAnnouncements";

// Filtros de Comunicação › Comunicados (RF-COM-01, RNF-51): autor, modalidade, turma e tipo aceitam vários valores; o período (envio ou
// agendamento, D9) é o filtro único de período do modelo, e sem datas vale "Últimos 30 dias". Os autores
// vêm do alcance da lista (issue 658, D5); cada opção que falha fica vazia e a lista segue.
export function useAnnouncementSections(): FilterSection[] {
  const { t } = useTranslation();
  const { modalities, classes } = useStudentFilterOptions();
  const [authors, setAuthors] = useState<{ id: string; name: string }[]>([]);
  useEffect(() => {
    let alive = true;
    fetchAuthors().then(
      (items) => alive && setAuthors(items),
      () => undefined,
    );
    return () => {
      alive = false;
    };
  }, []);
  return [
    { key: "authorId", label: t("announcements.filters.author"), options: authors },
    { key: "modalityId", label: t("announcements.filters.modality"), options: modalities },
    { key: "classId", label: t("announcements.filters.class"), options: classes },
    { key: "type", label: t("announcements.filters.type"), options: ANNOUNCEMENT_TYPES.map((id) => ({ id, name: t(`announcements.types.${id}`) })) },
  ];
}
