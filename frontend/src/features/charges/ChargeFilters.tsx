import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import type { TFunction } from "i18next";
import type { FilterSection, QuickFilter } from "@/components/query/FilterMenu";
import { useStudentFilterOptions } from "@/features/students/useStudents";
import { QUICK, SITUATIONS, TYPES, type ChargeQuick } from "./types";

const COUNT_KEY: Record<ChargeQuick, string> = { OVERDUE: "overdue", DUE_TODAY: "dueToday", IN_REVIEW: "inReview", PAID_MONTH: "paidMonth" };

// Filtros de Financeiro › Cobranças (RF-COB-01, RNF-51): situação, tipo, modalidade e turma aceitam vários valores no endereço; o período (vencimento)
// é o filtro único de período; a unidade vem da barra (RNF-58).
export function useChargeSections(): FilterSection[] {
  const { t } = useTranslation();
  const { modalities, classes } = useStudentFilterOptions();
  return [
    { key: "status", label: t("charges.filters.status"), options: SITUATIONS.map((id) => ({ id, name: t(`charges.status.${id}`) })) },
    { key: "type", label: t("charges.filters.type"), options: TYPES.map((id) => ({ id, name: t(`charges.types.${id}`) })) },
    { key: "modalityId", label: t("charges.filters.modality"), options: modalities },
    { key: "classId", label: t("charges.filters.class"), options: classes },
  ];
}

// Atalhos exclusivos com contagem ("Todas" limpa o atalho; sem número até a primeira resposta). Em conferência leva o link para a tela de conferência.
export function chargeQuick(t: TFunction, { get, set, counts }: { get: (k: string) => string; set: (k: string, v: string) => void; counts?: Record<string, number> }): QuickFilter {
  const quick = get("quick");
  return {
    label: t("charges.quick.label"),
    value: quick || "ALL",
    defaultId: "ALL",
    options: [
      { id: "ALL", name: t("charges.quick.ALL"), count: counts?.all },
      ...QUICK.map((q) => ({ id: q, name: t(`charges.quick.${q}`), count: counts?.[COUNT_KEY[q]] })),
    ],
    onChange: (id) => set("quick", id === "ALL" ? "" : id),
    onClear: () => set("quick", ""),
    extra:
      quick === "IN_REVIEW" ? (
        <Link to="/cobrancas/conferencia" className="inline-flex min-h-11 items-center text-sm underline">
          {t("charges.quick.openReview")}
        </Link>
      ) : undefined,
  };
}
