import { useTranslation } from "react-i18next";

export type SummaryItem = { label: string; value: string; hint?: string };

/** Totais da lista (R5), acima da tabela: cada um com o nome claro; vêm do filtro inteiro, nunca da página. */
export function ListSummary({ items }: { items: SummaryItem[] }) {
  const { t } = useTranslation();
  return (
    <dl aria-label={t("query.summaryLabel")} className="flex flex-wrap gap-2">
      {items.map((i) => (
        <div key={i.label} className="flex min-w-32 flex-1 flex-col rounded-md border bg-card px-3 py-2 sm:flex-none">
          <dt className="text-xs text-muted-foreground">{i.label}</dt>
          <dd className="text-sm font-semibold tabular-nums">{i.value}</dd>
          {i.hint && <dd className="text-xs text-muted-foreground">{i.hint}</dd>}
        </div>
      ))}
    </dl>
  );
}
