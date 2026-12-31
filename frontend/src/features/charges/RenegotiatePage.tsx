import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { useBlockOn } from "@/features/permissions/usePermissions";
import { useLocation, useNavigate, useParams } from "react-router";
import { MoneyField } from "@/components/fields/fields";
import { FormBlock, FormCard, FormPage } from "@/components/forms/FormPage";
import { useScreenTrail } from "@/components/layout/screenTrail";
import { listSearch } from "@/components/query/useListTo";
import { ReasonSelect } from "@/components/ReasonSelect";
import { BackAction, EmptyState, ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { DateField } from "@/components/ui/date-field";
import { Field, Select } from "@/components/ui/field";
import { PageHeader } from "@/components/ui/page-header";
import { SummaryBox } from "@/components/ui/summary-box";
import { useToast } from "@/components/ui/toast";
import { EMPTY_REASON, reasonBody, reasonValid } from "@/features/reasons/reasons";
import { formatCurrency, formatDate, todayIso } from "@/lib/format";
import { LIMITS } from "@/lib/limits";
import { hrefOf } from "@/routes";
import { failureOf, NO_FAILURE, type Failure } from "./CancelChargeDialog";
import { useReference } from "./ChargeCards";
import type { ChargeRow } from "./types";
import { renegotiateCharges, useChargeDetail } from "./useChargeActions";

const TH = "px-3 py-2 text-left text-xs font-semibold text-muted-foreground";
const TD = "px-3 py-2.5";
const MAX = 6;
const k = "charges.renegotiate.";

// Parcelas mensais a partir de `first` (dia mantido, limitado ao último dia do mês); o resto dos centavos vai para a primeira (RN-COB-09).
export function previewInstallments(total: number, n: number, first: string) {
  const [y, m, d] = first.split("-").map(Number);
  const base = Math.floor(total / n);
  return Array.from({ length: n }, (_, i) => {
    const month = new Date(Date.UTC(y, m - 1 + i, 1));
    const last = new Date(Date.UTC(y, m + i, 0)).getUTCDate();
    const dueOn = `${month.getUTCFullYear()}-${String(month.getUTCMonth() + 1).padStart(2, "0")}-${String(Math.min(d, last)).padStart(2, "0")}`;
    return { amountCents: i === 0 ? total - base * (n - 1) : base, dueOn };
  });
}

/** Abre a tela Renegociar, levando o endereço atual para Cancelar e o envio voltarem a ele. */
export function useOpenRenegotiate() {
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  return (id: string) => void navigate(hrefOf("chargeRenegotiate", { id }), { state: { from: pathname + search } });
}

// RN-COB-09, RNF-59: renegociação como tela (modelo Formulário). O servidor diz se a cobrança pode (`actions.renegotiate`).
export function RenegotiatePage() {
  const { t } = useTranslation();
  const { id = "" } = useParams();
  const from = (useLocation().state as { from?: string } | null)?.from;
  const navigate = useNavigate();
  const reference = useReference();
  const { status, data, reload } = useChargeDetail(id);
  const query = listSearch(from?.split("?")[1] ?? "");
  const charge = data?.charge;
  useScreenTrail({
    list: { pathname: "/cobrancas", search: query },
    parts: [
      { label: charge ? `${charge.student.name} · ${reference(charge)}` : t("charges.panel.title"), to: hrefOf("chargePanel", { id }) + query },
      { label: t(`${k}title`) },
    ],
  });
  const back = () => void navigate(from ?? hrefOf("chargePanel", { id }), { replace: true });

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t(`${k}title`)} />
      {status === "loading" && <LoadingState />}
      {status === "forbidden" && <ForbiddenState />}
      {status === "notFound" && <EmptyState title={t("charges.panel.notFound")} text={t("charges.panel.notFoundText")} action={<BackAction to={{ pathname: "/cobrancas", search: query }} label={t("states.backToList")} />} />}
      {status === "error" && <ErrorState onRetry={reload} />}
      {status === "ready" &&
        data &&
        (data.actions.renegotiate ? <Form charge={data.charge} onClose={back} /> : <EmptyState title={t(`${k}notAllowed`)} text={t(`${k}notAllowedText`)} action={<BackAction to={from ?? hrefOf("chargePanel", { id })} label={t("common.back")} />} />)}
    </div>
  );
}

function Form({ charge, onClose }: { charge: ChargeRow; onClose: () => void }) {
  const { t } = useTranslation();
  const blockOn = useBlockOn();
  const toast = useToast();
  const reference = useReference();
  const original = charge.amountCents;
  const [total, setTotal] = useState<number | null>(original);
  const [firstDueOn, setFirstDueOn] = useState("");
  const [installments, setInstallments] = useState(1);
  const [reason, setReason] = useState(EMPTY_REASON);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<Failure>(NO_FAILURE);
  const amount = installments === 1 ? total : original;
  const past = !!firstDueOn && firstDueOn < todayIso();
  const noAmount = !amount || amount < installments;
  const parcelsOk = !!firstDueOn && !past && !noAmount;
  const valid = parcelsOk && reasonValid(reason);
  const rows = installments > 1 ? previewInstallments(original, installments, firstDueOn || todayIso()) : [];
  const first = charge.student.name.split(" ")[0];
  const modality = charge.modality?.name ?? t(`charges.types.${charge.type}`);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy || !valid) return;
    setBusy(true);
    setErr(NO_FAILURE);
    try {
      await renegotiateCharges({ chargeIds: [charge.id], ...(amount !== original ? { amountCents: amount! } : {}), firstDueOn, installments, reason: reason.code, ...reasonBody(reason) });
      toast.success(t(`${k}done`));
      onClose();
    } catch (x) {
      setErr(failureOf(x, t));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate aria-busy={busy}>
      <FormPage
        footer={
          <>
            <Button type="button" variant="outline" className="min-h-11" onClick={onClose} disabled={busy}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" className="min-h-11" loading={busy} disabled={!valid}>
              {t(`${k}submit`)}
            </Button>
          </>
        }
      >
        <FormCard title={t(`${k}chosen`)}>
          <div className="overflow-x-auto rounded-md border bg-card">
            <table className="w-full text-sm" aria-label={t(`${k}chosen`)}>
              <thead className="bg-surface-soft">
                <tr>
                  <th scope="col" className={TH}>
                    {t(`${k}chargeColumn`)}
                  </th>
                  <th scope="col" className={TH}>
                    {t(`${k}dueOn`)}
                  </th>
                  <th scope="col" className={`${TH} text-right`}>
                    {t(`${k}value`)}
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className={`${TD} break-words`}>{t(`${k}original`, { student: charge.student.name, reference: reference(charge) })}</td>
                  <td className={`${TD} whitespace-nowrap`}>{formatDate(charge.dueOn)}</td>
                  <td className={`${TD} whitespace-nowrap text-right tabular-nums`}>{formatCurrency(original)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </FormCard>

        <FormCard title={t(`${k}terms`)}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t(`${k}installments`)}>
              {(c) => (
                <Select {...c} value={String(installments)} onChange={(e) => setInstallments(Number(e.target.value))}>
                  {Array.from({ length: MAX }, (_, i) => i + 1).map((n) => (
                    <option key={n} value={n}>
                      {n === 1 ? t(`${k}single`) : t(`${k}parcels`, { n })}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label={t(`${k}firstDueOn`)} required error={past ? t(`${k}errors.past`) : err.fields.firstDueOn}>
              {(c) => <DateField {...c} iconLeft min={todayIso()} value={firstDueOn} onChange={(e) => setFirstDueOn(e.target.value)} />}
            </Field>
          </div>
          {installments === 1 && (
            <div>
              <MoneyField label={t(`${k}newValue`)} initial={total ?? original} max={LIMITS.chargeCents} onChange={setTotal} required />
              {noAmount && <p className="text-xs text-danger-foreground">{t(`${k}errors.amount`)}</p>}
            </div>
          )}
          {err.fields.amountCents && <p id="renegotiate-amount-erro" className="text-xs text-danger-foreground">{err.fields.amountCents}</p>}
          {err.fields.installments && <p id="renegotiate-installments-erro" className="text-xs text-danger-foreground">{err.fields.installments}</p>}
          {rows.length > 0 && (
            <div className="overflow-x-auto rounded-md border bg-card">
              <table className="w-full text-sm" aria-label={t(`${k}preview`)}>
                <thead className="bg-surface-soft">
                  <tr>
                    <th scope="col" className={TH}>
                      {t(`${k}parcel`)}
                    </th>
                    <th scope="col" className={TH}>
                      {t(`${k}dueOn`)}
                    </th>
                    <th scope="col" className={`${TH} text-right`}>
                      {t(`${k}value`)}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-divider">
                  {rows.map((r, i) => (
                    <tr key={i}>
                      <td className={TD}>{t(`${k}line`, { n: i + 1, total: installments })}</td>
                      <td className={TD}>{firstDueOn ? formatDate(r.dueOn) : t("format.empty")}</td>
                      <td className={`${TD} text-right tabular-nums`}>{formatCurrency(r.amountCents)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </FormCard>

        <FormBlock open={parcelsOk}>
          <FormCard title={t(`${k}why`)}>
            <ReasonSelect context="RENEGOTIATE" label={t("charges.actions.reason")} value={reason} onChange={setReason} textError={err.fields.reasonText} error={err.fields.reason || undefined} />
          </FormCard>
        </FormBlock>
        <SummaryBox label={t(`${k}summary`)} items={[t(`${k}summaryOriginal`), ...(blockOn ? [t(`${k}summaryBlock`, { modality })] : []), t(`${k}summaryPortal`, { name: first })]} />
        {err.form && <Banner tone="danger">{err.form}</Banner>}
      </FormPage>
    </form>
  );
}
