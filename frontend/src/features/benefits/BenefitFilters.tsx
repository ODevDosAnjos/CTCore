import { useTranslation } from "react-i18next";
import type { FilterSection } from "@/components/query/FilterMenu";
import { QuickFilters } from "@/components/ui/quick-filters";
import { BENEFIT_VIEWS, useBenefitModalities } from "./useBenefits";

const COUNT_KEY = { ACTIVE: "active", HIGH: "high", CLOSED: "closed" } as const;

// Filtros de Financeiro › Benefícios (RF-BEN-01, RNF-51): tipo e modalidade aceitam vários valores; a situação são as abas e a unidade vem da barra.
export function useBenefitSections(): FilterSection[] {
  const { t } = useTranslation();
  const modalities = useBenefitModalities();
  return [
    { key: "type", label: t("benefits.filters.type"), options: ["PERCENT", "AMOUNT"].map((s) => ({ id: s, name: t(`benefits.types.${s}`) })) },
    { key: "modalityId", label: t("benefits.filters.modality"), options: modalities },
  ];
}

export function BenefitTabs({ get, set, counts }: { get: (k: string) => string; set: (k: string, v: string) => void; counts?: Record<string, number> }) {
  const { t } = useTranslation();
  return (
    <nav aria-label={t("benefits.tabsLabel")} className="order-first w-full">
      <QuickFilters value={get("view")} onChange={(k) => set("view", k)} options={BENEFIT_VIEWS.map((v) => ({ key: v, label: t(`benefits.views.${v}`), count: counts?.[COUNT_KEY[v]] }))} />
    </nav>
  );
}
