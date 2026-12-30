import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useParams } from "react-router";
import { formatMoney } from "@/components/fields/masks";
import { useListTo } from "@/components/query/useListTo";
import { EmptyState, ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Drawer } from "@/components/ui/drawer";
import { reasonLabel } from "@/features/reasons/reasonLabel";
import { formatDate, formatDateTime } from "@/lib/format";
import { useApiQuery } from "@/lib/useApiQuery";
import { hrefOf } from "@/routes";
import { amountText, categoryName, TONE_STATUS } from "./payableFormat";
import type { PayableDetail, UndonePayment } from "./types";

const k = "payables.history.";
type Payment = Pick<UndonePayment, "paidOn" | "method" | "paidBy" | "paidAt" | "receiptUrl"> & { amountCents: number };

/** Um pagamento; o desfeito sai riscado, com selo e quem desfez (o riscado nunca é o único sinal; o link e essas linhas não são riscados). */
function PaymentEntry({ payment, undone }: { payment: Payment; undone?: UndonePayment }) {
  const { t } = useTranslation();
  const name = payment.paidBy ?? t("format.system");
  return (
    <li className="flex flex-col items-start gap-1 rounded-md border bg-card p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium">{t(`${k}payment`)}</span>
        {undone && <Badge tone="neutral">{t(`${k}undone`)}</Badge>}
      </div>
      <div className={undone ? "line-through" : undefined}>
        <p className="break-words">{t(`${k}paid`, { date: formatDate(payment.paidOn), method: t(`payables.methods.${payment.method}`), value: formatMoney(payment.amountCents) })}</p>
        <p className="break-words text-muted-foreground">
          {payment.paidAt ? t(`${k}registered`, { name, date: formatDateTime(payment.paidAt) }) : t(`${k}registeredNoDate`, { name })}
        </p>
      </div>
      {payment.receiptUrl && (
        <a className="inline-flex min-h-11 items-center underline" href={payment.receiptUrl} target="_blank" rel="noreferrer">
          {t(`${k}receipt`)}
        </a>
      )}
      {undone && (
        <p className="break-words">
          {t(`${k}undoneBy`, { name: undone.undoneBy ?? t("format.system"), date: formatDateTime(undone.undoneAt), reason: reasonLabel(t, undone.reason, undone.reasonText) })}
        </p>
      )}
    </li>
  );
}

function Body({ d }: { d: PayableDetail }) {
  const { t } = useTranslation();
  const paid = d.status === "PAID";
  return (
    <section className="flex flex-col gap-2 text-sm">
      <h3 className="text-base font-semibold">{t(`${k}heading`)}</h3>
      <p className="break-words">{t(`${k}created`, { name: d.createdBy ?? t("format.system"), date: formatDate(d.createdAt) })}</p>
      {!paid && d.undonePayments.length === 0 ? (
        <p className="text-muted-foreground">{t(`${k}noPayments`)}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {paid && <PaymentEntry payment={{ paidOn: d.paidOn!, method: d.method!, paidBy: d.paidBy, paidAt: d.paidAt, receiptUrl: d.receiptUrl, amountCents: d.amountCents! }} />}
          {d.undonePayments.map((u) => (
            <PaymentEntry key={u.id} payment={u} undone={u} />
          ))}
        </ul>
      )}
      {d.canceledAt && (
        <p className="break-words">
          {t(`${k}canceled`, { name: d.canceledBy ?? t("format.system"), date: formatDateTime(d.canceledAt), reason: reasonLabel(t, d.cancelReason, d.cancelReasonText) })}
        </p>
      )}
    </section>
  );
}

// RN-CPG-07 e RNF-59: o histórico da conta em gaveta sobre a lista (rota-filha de /contas-a-pagar), só de consulta; fechar volta à lista com os filtros.
export function PayablePanel() {
  const { id = "" } = useParams();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const list = useListTo(hrefOf("payables"));
  const q = useApiQuery<PayableDetail>(`/payables/${encodeURIComponent(id)}`);
  const d = q.data;

  let body: ReactNode;
  if (q.status === "forbidden") body = <ForbiddenState />;
  else if (q.status === "notFound") body = <EmptyState title={t(`${k}notFound`)} text={t(`${k}notFoundText`)} />;
  else if (q.status === "error") body = <ErrorState onRetry={q.reload} />;
  else body = d ? <Body d={d} /> : <LoadingState />;

  return (
    <Drawer
      open
      onOpenChange={(o) => !o && void navigate(list)}
      title={d?.description ?? t(`${k}title`)}
      eyebrow={d && t(`${k}eyebrow`)}
      badge={d && <StatusBadge status={TONE_STATUS[d.status]} label={t(`payables.statuses.${d.status}`)} />}
      subtitle={
        d && (
          <p className="break-words text-sm text-muted-foreground">{t(`${k}subtitle`, { category: categoryName(t, d), value: amountText(t, d), due: formatDate(d.dueOn) })}</p>
        )
      }
    >
      {body}
    </Drawer>
  );
}
