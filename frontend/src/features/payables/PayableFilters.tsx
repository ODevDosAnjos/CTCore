import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import type { FilterSection, QuickFilter } from "@/components/query/FilterMenu";
import { PAYABLE_CATEGORIES, PAYABLE_VIEWS, type PayableView } from "./types";

const COUNT_KEY: Record<PayableView, string> = { PAYABLE: "payable", OVERDUE: "overdue", PAID: "paidThisMonth", ALL: "all" };

// Filtros de Financeiro › Contas a pagar (RF-CPG-02, RNF-51): categoria aceita vários valores no endereço; o período é o do vencimento; a situação são as abas; a unidade vem da barra.
export function usePayableSections(): FilterSection[] {
  const { t } = useTranslation();
  return [{ key: "category", label: t("payables.filters.category"), options: PAYABLE_CATEGORIES.map((c) => ({ id: c, name: t(`payables.categories.${c}`) })) }];
}

export function payableQuick(t: TFunction, { get, set, counts }: { get: (k: string) => string; set: (k: string, v: string) => void; counts?: Record<string, number> }): QuickFilter {
  return {
    label: t("payables.tabsLabel"),
    value: get("view"),
    defaultId: "PAYABLE",
    allId: "ALL",
    options: PAYABLE_VIEWS.map((v) => ({ id: v, name: t(`payables.views.${v}`), count: counts?.[COUNT_KEY[v]] })),
    onChange: (id) => set("view", id),
    onClear: () => set("view", ""),
  };
}
