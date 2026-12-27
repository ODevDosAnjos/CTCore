import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { DataTable, type Column } from "@/components/query/DataTable";

export type ReportCategory = { key: string; label: string; inProgress?: boolean };
export type ReportSeries = { name: string; values: number[] };

// A série se distingue pelo desenho, não pela cor (RN-REL-04): cheio, diagonal, horizontal, pontos, vertical, contradiagonal.
// ponytail: depois de 6 séries o desenho se repete; a tabela continua separando. Mais desenhos se uma organização passar disso.
const PATTERNS = [
  "bg-primary",
  "bg-[repeating-linear-gradient(45deg,var(--primary)_0_3px,transparent_3px_6px)]",
  "bg-[repeating-linear-gradient(0deg,var(--primary)_0_2px,transparent_2px_6px)]",
  "bg-[radial-gradient(var(--primary)_40%,transparent_45%)] bg-[length:6px_6px]",
  "bg-[repeating-linear-gradient(90deg,var(--primary)_0_2px,transparent_2px_6px)]",
  "bg-[repeating-linear-gradient(-45deg,var(--primary)_0_1px,transparent_1px_4px)]",
];
const bar = (i: number) => `border border-primary ${PATTERNS[i % PATTERNS.length]}`;

const SCROLL = "overflow-x-auto rounded-card border bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/**
 * Gráfico de barras e tabela dos mesmos dados (RN-REL-03, RN-REL-04; issue 163). Cada série tem um valor por categoria.
 * `total` acrescenta à tabela a soma exata das séries (várias unidades). Valores em inteiros (centavos ou contagem).
 */
export function ReportChart({ title, categories, series, format, total }: { title: string; categories: ReportCategory[]; series: ReportSeries[]; format: (value: number) => ReactNode; total?: boolean }) {
  const { t } = useTranslation();
  // ponytail: barra só para valor positivo; negativo aparece na tabela. Eixo com zero no meio quando um relatório precisar.
  const max = Math.max(1, ...series.flatMap((s) => s.values));
  const label = (c: ReportCategory) => (c.inProgress ? `${c.label}*` : c.label);
  const columns: Column<ReportCategory & { index: number }>[] = [
    { key: "category", label: t("report.month"), render: label },
    ...series.map((s, i) => ({ key: `s${i}`, label: s.name, numeric: true, render: (c: { index: number }) => format(s.values[c.index]) })),
    ...(total && series.length > 1
      ? [{ key: "total", label: t("report.total"), numeric: true, render: (c: { index: number }) => format(series.reduce((sum, s) => sum + s.values[c.index], 0)) }]
      : []),
  ];
  return (
    <figure className="flex min-w-0 flex-col gap-3">
      <figcaption className="text-sm font-medium">{title}</figcaption>
      <ul className="flex flex-wrap gap-3 text-xs">
        {series.map((s, i) => (
          <li key={s.name} className="flex items-center gap-1">
            <span aria-hidden="true" className={`size-4 ${bar(i)}`} />
            {s.name}
          </li>
        ))}
      </ul>
      <div role="group" aria-label={t("report.chart", { title })} tabIndex={0} className={SCROLL}>
        <div aria-hidden="true" className="flex w-max min-w-full items-end justify-around gap-4 p-3">
          {categories.map((c, i) => (
            <div key={c.key} data-category={c.key} className="flex flex-col items-center gap-1">
              <div className="flex h-40 items-end gap-1">
                {series.map((s, j) => (
                  <div key={s.name} data-bar={j} className={`w-5 ${bar(j)}`} style={{ height: `${(Math.max(0, s.values[i]) / max) * 100}%` }} />
                ))}
              </div>
              <span className="whitespace-nowrap text-xs text-muted-foreground">{label(c)}</span>
            </div>
          ))}
        </div>
      </div>
      <div role="group" aria-label={t("report.table", { title })} tabIndex={0} className={SCROLL}>
        <DataTable list columns={columns} rows={categories.map((c, index) => ({ ...c, index }))} rowKey={(c) => c.key} order="" onOrder={() => {}} />
      </div>
      {categories.some((c) => c.inProgress) && <p className="text-xs text-muted-foreground">{t("report.inProgress")}</p>}
    </figure>
  );
}
