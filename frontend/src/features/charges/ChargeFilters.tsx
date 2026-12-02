import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import type { FilterSection } from "@/components/query/FilterMenu";
import { useBelowSm } from "@/components/query/useBelowSm";
import { QuickFilters } from "@/components/ui/quick-filters";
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

// Abas exclusivas com contagem (Todas limpa o atalho; sem número até a primeira resposta). Abaixo de 640 px são uma linha de pílulas que rola na horizontal;
// a tela de atrasados fica para a tela larga.
export function ChargeTabs({ get, set, counts }: { get: (k: string) => string; set: (k: string, v: string) => void; counts?: Record<string, number> }) {
  const { t } = useTranslation();
  const narrow = useBelowSm();
  const quick = get("quick");
  const options = [
    { key: "ALL", label: t("charges.quick.ALL"), count: counts?.all },
    ...QUICK.map((q) => ({ key: q, label: t(`charges.quick.${q}`), count: counts?.[COUNT_KEY[q]] })),
  ];
  const tabs = <QuickFilters className={narrow ? "flex-nowrap" : undefined} value={quick || "ALL"} onChange={(k) => set("quick", k === "ALL" ? "" : k)} options={options} />;
  if (narrow) return <div className="order-first -mx-4 flex w-[calc(100%+2rem)] items-center gap-2 overflow-x-auto px-4 pb-1 [&_button]:shrink-0">{tabs}</div>;
  return (
    <div className="order-first flex w-full flex-wrap items-center gap-x-4 gap-y-2">
      {tabs}
      <Link to="/cobrancas/atrasados" className="inline-flex min-h-11 items-center text-sm underline">
        {t("charges.seeOverdue")}
      </Link>
      {quick === "IN_REVIEW" && (
        <Link to="/cobrancas/conferencia" className="inline-flex min-h-11 items-center text-sm underline">
          {t("charges.quick.openReview")}
        </Link>
      )}
    </div>
  );
}
