import { useTranslation } from "react-i18next";
import { useLocation } from "react-router";
import { EmptyState, ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { useQueryParams } from "@/components/query/useQueryParams";
import { useScreenTrail } from "@/components/layout/screenTrail";
import { Field, Select } from "@/components/ui/field";
import { PageHeader } from "@/components/ui/page-header";
import { Stat } from "@/components/ui/stat";
import type { Tone } from "@/components/ui/status-tone";
import { useSelectedUnit } from "@/features/units/UnitScopeProvider";
import { formatCurrency, signedMoney } from "@/lib/format";
import { hrefOf } from "@/routes";
import { isQuiet, monthLabel, monthOptions, validMonth } from "./summaryFormat";
import type { MonthTotals, PayableSummary } from "./types";
import { useSummary } from "./useSummary";

const DANGER: Tone = "danger";
const NEUTRAL: Tone = "neutral";

type Numbers = { key: "received" | "paid" | "result" | "toPay"; value: (m: MonthTotals) => number };

const NUMBERS: Numbers[] = [
  { key: "received", value: (m) => m.receivedCents },
  { key: "paid", value: (m) => m.paidCents },
  { key: "result", value: (m) => m.resultCents },
  { key: "toPay", value: (m) => m.toPayCents },
];

function Body({ data }: { data: PayableSummary }) {
  const { t } = useTranslation();
  const { current, previous } = data;
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {NUMBERS.map(({ key, value }) => {
          const cents = value(current);
          // Resultado negativo pede atenção: o tom é da nota do componente; o sinal e o texto dizem o mesmo.
          const tone: Tone = key === "result" && cents < 0 ? DANGER : NEUTRAL;
          const compare = previous ? t("payables.summary.previous", { value: signedMoney(value(previous)) }) : t("payables.summary.noPrevious");
          // O Recebido já vem sem o devolvido: a nota diz quanto saiu, quando saiu algo.
          // Cada parte não quebra por dentro (o valor não se solta do "R$"): a nota quebra no "·".
          const note =
            key === "received" && current.refundedCents > 0 ? (
              <>
                <span className="whitespace-nowrap">{t("payables.summary.refundedHint", { value: formatCurrency(current.refundedCents) })}</span>
                {" · "}
                <span className="whitespace-nowrap">{compare}</span>
              </>
            ) : (
              compare
            );
          return <Stat key={key} label={t(`payables.summary.${key}`)} value={signedMoney(cents)} tone={tone} note={note} />;
        })}
      </div>
      <section aria-labelledby="summary-by-category" className="flex flex-col gap-3 rounded-card border bg-card p-4">
        <h2 id="summary-by-category" className="font-heading text-2xl font-semibold uppercase">{t("payables.summary.byCategory")}</h2>
        {current.paidByCategory.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("payables.summary.noPaid")}</p>
        ) : (
          <ul className="flex flex-col divide-y text-sm">
            {current.paidByCategory.map((c) => (
              <li key={c.category} className="flex items-baseline justify-between gap-3 py-2">
                <span className="min-w-0 break-words">
                  {t(`payables.categories.${c.category}`)} <span className="text-muted-foreground">· {t("payables.summary.accounts", { count: c.count })}</span>
                </span>
                <span className="text-right tabular-nums">{formatCurrency(c.totalCents)}</span>
              </li>
            ))}
          </ul>
        )}
        {current.toConfirmCount > 0 && <p className="text-sm text-muted-foreground">{t("payables.summary.toConfirm", { count: current.toConfirmCount })}</p>}
      </section>
    </>
  );
}

// RF-CPG-03: Financeiro › Contas a pagar › Resumo do mês, irmã da lista e sem item de menu próprio (D1). O mês fica em `?mes=`; a barreira de dados é o servidor.
export function PayablesSummaryPage() {
  const { t } = useTranslation();
  const { unitId } = useSelectedUnit();
  const params = useQueryParams();
  const location = useLocation();
  const mes = validMonth(params.get("mes"));
  const { status, data, stale, reload } = useSummary(unitId, mes);
  // "Voltar" pela trilha leva à lista com os filtros que ela tinha (o botão da lista os traz no estado da navegação).
  const search = (location.state as { listSearch?: string } | null)?.listSearch ?? "";
  useScreenTrail({ list: { pathname: hrefOf("payables"), search }, parts: [{ label: t("payables.summary.trail") }] });

  let body;
  if (status === "loading") body = <LoadingState variant="card" />;
  else if (status === "forbidden") body = <ForbiddenState variant="card" />;
  else if (status === "error" || !data) body = <ErrorState variant="card" onRetry={reload} title={t("payables.summary.errorTitle")} text={t("payables.summary.errorText")} />;
  else if (isQuiet(data.current, data.previous)) body = <EmptyState variant="card" title={t("payables.summary.emptyTitle")} text={t("payables.summary.emptyText")} />;
  else body = <Body data={data} />;

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={t("payables.summary.title")}
        actions={
          data && (
            <Field id="summary-month" label={t("payables.summary.month")} hideLabel>
              {(c) => (
                <Select {...c} className="min-h-11 w-auto" value={stale ? mes || data.month : data.month} onChange={(e) => params.set({ mes: e.target.value })}>
                  {monthOptions(data.since, data.currentMonth).map((m) => (
                    <option key={m} value={m}>
                      {monthLabel(m)}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          )
        }
      />
      {body}
    </div>
  );
}
