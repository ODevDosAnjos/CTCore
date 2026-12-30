import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { EmptyState, ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { Select } from "@/components/ui/field";
import { PageHeader } from "@/components/ui/page-header";
import { PeriodFilter, todayInUnit } from "@/components/query/PeriodFilter";
import { TotalsCards } from "@/components/query/TotalsCards";
import { useBelowSm } from "@/components/query/useBelowSm";
import { useQueryParams } from "@/components/query/useQueryParams";
import { SupportLink } from "@/features/auth/SupportContact";
import { useOptionalPermissions } from "@/features/permissions/usePermissions";
import { ALL, useUnitScope } from "@/features/units/UnitScopeProvider";
import { formatCurrency, formatDate, signedMoney } from "@/lib/format";
import { keyOf, longDate, methodRows, onlyMethod, registrarRows, type MethodRow, type RegistrarRow } from "./receiptRows";
import type { DailyReceipts } from "./types";
import { useDailyReceipts } from "./useDailyReceipts";

const cell = "px-3 py-3 text-left align-middle";
const num = `${cell} text-right tabular-nums`;

const TOTAL_KEY = "total";
const EXTRA_KEY = "refunded";

type Col = { label: string; numeric?: boolean };

// Tabela no desktop; no celular, um cartão por linha com as mesmas informações (D10).
function Block<R>({ title, cols, rows, extra, total, narrow, cells, name }: { title: string; cols: Col[]; rows: R[]; extra?: ReactNode[]; total?: ReactNode[]; narrow: boolean; cells: (r: R) => ReactNode[]; name: (r: R) => string }) {
  // A linha do devolvido vem depois das linhas e antes do total.
  const lines = [...rows.map((r) => ({ key: name(r), values: cells(r) })), ...(extra ? [{ key: EXTRA_KEY, values: extra }] : [])];
  const card = (values: ReactNode[], key: string, strong?: boolean) => (
    <li key={key} className={strong ? "rounded-md bg-surface-soft p-3 text-sm font-semibold" : "rounded-md border p-3 text-sm"}>
      <p className="font-medium">{values[0]}</p>
      <dl className="mt-1 flex flex-col gap-0.5">
        {cols.slice(1).map((c, i) => (
          <div key={c.label} className="flex justify-between gap-3">
            <dt className="font-normal text-muted-foreground">{c.label}</dt>
            <dd className="tabular-nums">{values[i + 1]}</dd>
          </div>
        ))}
      </dl>
    </li>
  );
  return (
    <section className="flex flex-col gap-3">
      <h2 className="font-heading text-2xl font-semibold uppercase">{title}</h2>
      {narrow ? (
        <ul className="flex flex-col gap-2">
          {lines.map((l) => card(l.values, l.key))}
          {total && card(total, TOTAL_KEY, true)}
        </ul>
      ) : (
        <table className="w-full overflow-hidden rounded-card border bg-card text-sm">
          <thead className="bg-surface-soft text-xs text-muted-foreground">
            <tr>
              {cols.map((c) => (
                <th key={c.label} scope="col" className={`${c.numeric ? "text-right" : "text-left"} px-3 py-3 font-semibold`}>
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y">
            {lines.map((l) => (
              <tr key={l.key}>
                {l.values.map((v, i) => (
                  <td key={cols[i].label} className={cols[i].numeric ? num : cell}>
                    {v}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
          {total && (
            <tfoot>
              <tr className="border-t bg-surface-soft font-semibold">
                {total.map((v, i) => (
                  <td key={cols[i].label} className={cols[i].numeric ? num : cell}>
                    {v}
                  </td>
                ))}
              </tr>
            </tfoot>
          )}
        </table>
      )}
    </section>
  );
}

function Summary({ data }: { data: DailyReceipts }) {
  const { t } = useTranslation();
  const narrow = useBelowSm();
  const { rows, total } = methodRows(data.byMethod);
  // Sem devolução as duas tabelas ficam como sempre; com ela, ganham a linha "Devolvido" e o total líquido.
  const refunded = data.refundedCents > 0 ? [t("charges.daily.refunded"), "—", signedMoney(-data.refundedCents)] : undefined;
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Block<MethodRow>
        title={t("charges.daily.byMethod")}
        cols={[{ label: t("charges.daily.columns.method") }, { label: t("charges.daily.columns.count"), numeric: true }, { label: t("charges.daily.columns.amount"), numeric: true }]}
        rows={rows.filter((r) => r.count > 0)}
        extra={refunded}
        narrow={narrow}
        name={(r) => r.key}
        cells={(r) => [t(`charges.daily.method.${r.key}`), r.count, formatCurrency(r.totalCents)]}
        total={[t("charges.daily.totalRow"), total.count, signedMoney(data.netCents)]}
      />
      <Block<RegistrarRow>
        title={t("charges.daily.byRegistrar")}
        cols={[{ label: t("charges.daily.columns.registrar") }, { label: t("charges.daily.columns.count"), numeric: true }, { label: t("charges.daily.columns.amount"), numeric: true }]}
        rows={registrarRows(data.byRegistrar)}
        narrow={narrow}
        name={(r) => r.id ?? "portal"}
        cells={(r) => [r.name ?? t("format.system"), r.count, r.count === 0 ? "—" : formatCurrency(r.totalCents)]}
        extra={refunded}
        total={refunded && [t("charges.daily.totalRow"), data.count, signedMoney(data.netCents)]}
      />
    </div>
  );
}

type Bounds = { since: string; today: string };
const MAX_DAYS = 366;
// Cores da barra de composição por meio; a legenda diz o nome, a cor só separa.
const TONES = ["info", "ok", "warn", "muted"] as const;
const daysBetween = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 86_400_000;

// RNF-27: o que no endereço não é uma data de verdade (AAAA-MM-DD) vale como ausente.
const dayOrNone = (s: string) => (/^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().startsWith(s) ? s : "");

// R8: período fora do que o servidor aceita não vira pedido; a tela mostra o aviso.
const outside = (from: string, to: string, b?: Bounds) => !!b && (from > b.today || to > b.today || from < b.since || daysBetween(from, to) >= MAX_DAYS);

function Cards({ data, meio, onPick }: { data: DailyReceipts; meio: string; onPick: (key: string) => void }) {
  const { t } = useTranslation();
  const { rows } = methodRows(data.byMethod);
  const count = (n: number) => t("charges.daily.cards.count", { count: n });
  return (
    <TotalsCards
      cards={[
        {
          id: "total",
          label: t("charges.daily.cards.total"),
          value: signedMoney(data.netCents),
          hint: count(data.count),
          composition: [
            ...rows.filter((r) => r.count > 0).map((r, i) => ({ label: t(`charges.daily.method.${r.key}`), valueText: formatCurrency(r.totalCents), cents: r.totalCents, tone: TONES[i % TONES.length] })),
            // Sem largura na barra: a devolução é saída, não parte do que entrou.
            ...(data.refundedCents > 0 ? [{ label: t("charges.daily.refunded"), valueText: signedMoney(-data.refundedCents), cents: 0, tone: "danger" as const }] : []),
          ],
        },
        ...rows.map((r) => ({
          id: r.key,
          label: t(`charges.daily.method.${r.key}`),
          value: formatCurrency(r.totalCents),
          hint: r.refundedCents > 0 ? `${count(r.count)} · ${t("charges.daily.refundedHint", { value: formatCurrency(r.refundedCents) })}` : count(r.count),
          active: meio === r.key,
          onClick: () => onPick(r.key),
        })),
      ]}
    />
  );
}

function Content() {
  const { t } = useTranslation();
  const scope = useUnitScope();
  const { get, set } = useQueryParams();
  const [picked, setPicked] = useState("");
  const [bounds, setBounds] = useState<Bounds>();
  // RN-ACE-32 (D1): sem a liberação de faturamento, só o dia de hoje: não há filtro de período e as datas do endereço não valem.
  const todayOnly = useOptionalPermissions()?.permissions?.REVENUE === "NONE";
  // Com "todas as unidades" a rota não tem o que consultar; a pessoa escolhe uma da lista ao alcance.
  const all = scope.selected === ALL;
  const unitId = all ? picked || null : scope.selected;
  // R8: sem datas no endereço vale Hoje; o servidor responde com o hoje da unidade e os limites do calendário.
  const today = bounds?.today ?? todayInUnit();
  const asked = todayOnly ? { from: "", to: "" } : { from: dayOrNone(get("from")), to: dayOrNone(get("to")) };
  const from = asked.from || asked.to || today;
  const to = asked.to || from;
  const meio = get("meio");
  const refused = to < from || outside(from, to, bounds);
  const { status, data, reload } = useDailyReceipts(unitId, asked.from, asked.to, !refused);
  // Os limites ficam os da última resposta, para o filtro não perder o calendário enquanto o próximo período carrega.
  if (data && (data.since !== bounds?.since || data.today !== bounds?.today)) setBounds({ since: data.since, today: data.today });

  const shown = data && meio && data.byMethod.some((m) => keyOf(m.method) === meio) ? onlyMethod(data, meio) : data;
  let body;
  // Sem as unidades ao alcance não há o que escolher (issue 1096).
  if (scope.status === "loading") body = <LoadingState variant="card" />;
  else if (scope.status === "forbidden") body = <ForbiddenState variant="card" />;
  else if (scope.status === "error") body = <ErrorState variant="card" onRetry={scope.retry} secondary={<SupportLink />} />;
  else if (!unitId) body = <EmptyState variant="card" title={t("charges.daily.pickUnit")} text={t("charges.daily.pickUnitText")} />;
  else if (refused) body = null;
  else if (status === "loading" || status === "idle") body = <LoadingState variant="card" />;
  else if (status === "forbidden") body = <ForbiddenState variant="card" />;
  else if (status === "error" || status === "notFound" || !data || !shown) body = <ErrorState variant="card" onRetry={reload} secondary={<SupportLink />} />;
  else if (data.count === 0 && data.refundedCents === 0) body = <EmptyState variant="card" title={t("charges.daily.empty")} text={t("charges.daily.emptyText")} />;
  else
    body = (
      <>
        <Cards data={data} meio={meio} onPick={(key) => set({ meio: meio === key ? "" : key })} />
        <Summary data={shown} />
      </>
    );

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t("charges.daily.title")} subtitle={from === to ? t("charges.daily.subtitle", { date: longDate(from) }) : t("charges.daily.subtitleRange", { from: formatDate(from), to: formatDate(to) })} />
      {all && (
        <label className="flex flex-col gap-1 text-sm font-medium">
          {t("charges.daily.unit")}
          <Select
            className="w-auto"
            value={picked}
            onChange={(e) => {
              setPicked(e.target.value);
              setBounds(undefined);
              set({ from: "", to: "", meio: "" });
            }}
          >
            <option value="">{t("charges.daily.chooseUnit")}</option>
            {scope.units.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </Select>
        </label>
      )}
      {unitId && (
        <>
          {!todayOnly && <PeriodFilter from={from} to={to} onChange={(f, e) => set({ from: f, to: e, meio: "" })} />}
          {outside(from, to, bounds) && to >= from && (
            <p role="alert" className="text-sm text-danger-foreground">
              {t("charges.daily.outOfRange", { since: formatDate(bounds!.since) })}
            </p>
          )}
        </>
      )}
      {body}
    </div>
  );
}

// RF-COB-08: recebimentos da unidade no período, sem caixa (RN-COB-12); a barreira de dados é o servidor.
export function DailyReceiptsPage() {
  // Trocar de unidade na barra recomeça do hoje dela, com os limites dela.
  return <Content key={useUnitScope().selected} />;
}
