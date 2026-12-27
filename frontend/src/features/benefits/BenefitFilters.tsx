import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import type { FilterSection, QuickFilter } from "@/components/query/FilterMenu";
import { BENEFIT_VIEWS, useBenefitModalities } from "./useBenefits";

const COUNT_KEY = { ACTIVE: "active", CLOSED: "closed", ALL: undefined } as const;

// Filtros de Financeiro › Benefícios (RF-BEN-01, RNF-51): tipo e modalidade aceitam vários valores; a situação são as abas e a unidade vem da barra.
export function useBenefitSections(): FilterSection[] {
  const { t } = useTranslation();
  const modalities = useBenefitModalities();
  return [
    { key: "type", label: t("benefits.filters.type"), options: ["PERCENT", "AMOUNT"].map((s) => ({ id: s, name: t(`benefits.types.${s}`) })) },
    { key: "modalityId", label: t("benefits.filters.modality"), options: modalities },
  ];
}

export function benefitQuick(t: TFunction, { get, set, counts }: { get: (k: string) => string; set: (k: string, v: string) => void; counts?: Record<string, number> }): QuickFilter {
  return {
    label: t("benefits.tabsLabel"),
    value: get("view"),
    defaultId: "ACTIVE",
    allId: "ALL",
    options: BENEFIT_VIEWS.map((v) => ({ id: v, name: t(`benefits.views.${v}`), count: COUNT_KEY[v] ? counts?.[COUNT_KEY[v]] : undefined })),
    onChange: (id) => set("view", id),
    onClear: () => set("view", ""),
  };
}
