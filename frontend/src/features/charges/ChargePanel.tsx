import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { EmptyState, ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { Avatar } from "@/components/ui/avatar";
import type { RowAction } from "@/components/query/RowMenu";
import { Drawer, type DrawerAction } from "@/components/ui/drawer";
import { formatCurrency, formatDate, formatDateTime, relativeDay } from "@/lib/format";
import { StatusBadge, useReference } from "./ChargeCards";
import { CancelChargeDialog } from "./CancelChargeDialog";
import { ChargePeriod } from "./chargePeriod";
import { RegisterPaymentDialog } from "@/features/payments/RegisterPaymentDialog";
import { receiptNumber, useReceiptDownload } from "@/features/payments/usePayment";
import { RefundDialog } from "./RefundDialog";
import { useOpenRenegotiate } from "./RenegotiatePage";
import { reasonLabel } from "@/features/reasons/reasonLabel";
import type { ChargeDetail, ChargeRef, ChargeReminder } from "./types";
import { useChargeDetail } from "./useChargeActions";

const TH = "px-3 py-2 text-left text-xs font-semibold text-muted-foreground";
const TD = "px-3 py-2.5 align-top";

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-base font-semibold">{title}</h3>
      {children}
    </section>
  );
}

function Table({ label, head, children }: { label: string; head: { text: string; right?: boolean }[]; children: ReactNode }) {
  return (
    // Recebe o foco para o teclado conseguir rolar a gaveta e a própria tabela no celular.
    <div role="group" aria-label={label} tabIndex={0} className="overflow-x-auto rounded-md border bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
      <table className="w-full text-sm" aria-label={label}>
        <thead className="bg-surface-soft">
          <tr>
            {head.map((h) => (
              <th key={h.text} scope="col" className={`${TH} ${h.right ? "text-right" : ""}`}>
                {h.text}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-divider">{children}</tbody>
      </table>
    </div>
  );
}

function Refs({ refs }: { refs: ChargeRef[] }) {
  const { t } = useTranslation();
  return (
    <ul className="text-sm">
      {refs.map((r) => (
        <li key={r.id}>{t("charges.panel.ref", { type: t(`charges.types.${r.type}`), amount: formatCurrency(r.amountCents), due: formatDate(r.dueOn), status: t(`charges.stored.${r.status}`) })}</li>
      ))}
    </ul>
  );
}

// Aviso: o de cobrança nova, o de bloqueio e o manual dizem o que são; o automático diz quantos dias antes ou depois do vencimento foi enviado; o aviso de bloqueio e o manual dizem o que são.
function reminderKind(t: (k: string, o?: Record<string, unknown>) => string, r: ChargeReminder, dueOn: string) {
  if (r.kind === "BLOCK_WARNING" || r.kind === "CHARGE_CREATED") return t(`charges.panel.reminderKind.${r.kind}`);
  if (r.kind === "MANUAL") return t("charges.panel.reminderKind.MANUAL", { name: r.sentBy?.name ?? t("format.empty") });
  const before = relativeDay(r.createdAt, dueOn) ?? 0;
  return before > 0 ? t("charges.panel.reminderKind.before", { count: before }) : before < 0 ? t("charges.panel.reminderKind.after", { count: -before }) : t("charges.panel.reminderKind.today");
}

function Body({ d }: { d: ChargeDetail }) {
  const { t } = useTranslation();
  const { charge, composition } = d;
  // RN-PLA-10: cobrança só de dias não tem a linha do mês inteiro, que não somaria o valor final.
  const onlyDays = composition.proratedDays > 0 && composition.proratedCents === composition.amountCents;
  const receipt = useReceiptDownload();
  const reason = d.reason || d.reasonText ? reasonLabel(t, d.reason, d.reasonText) : null;
  const who = (p: { name: string | null } | null) => p?.name ?? t("format.empty");
  return (
    <div className="flex flex-col gap-6">
      {charge.status === "IN_REVIEW" && (
        <p className="flex flex-col items-start text-sm">
          {t("charges.panel.disabled.inReview")}
          <Link to="/cobrancas/conferencia" className="inline-flex min-h-11 items-center underline">
            {t("charges.quick.openReview")}
          </Link>
        </p>
      )}

      <Block title={t("charges.panel.composition")}>
        <Table label={t("charges.panel.composition")} head={[{ text: t("charges.panel.item") }, { text: t("charges.panel.value"), right: true }]}>
          {/* Sem plano (avulsa, parcela, taxa), a linha é o próprio item cobrado (issue 913). */}
          {!onlyDays && (
            <tr>
              <td className={`${TD} break-words`}>{composition.plan?.name ?? (charge.description || t(`charges.types.${charge.type}`))}</td>
              <td className={`${TD} text-right tabular-nums`}>{formatCurrency(composition.plan ? composition.planCents : composition.amountCents)}</td>
            </tr>
          )}
          {!onlyDays && (composition.plan || composition.benefitCents > 0) && (
            <tr>
              <td className={TD}>{t("charges.panel.benefit")}</td>
              <td className={`${TD} text-right tabular-nums`}>{composition.benefitCents > 0 ? `− ${formatCurrency(composition.benefitCents)}` : t("format.empty")}</td>
            </tr>
          )}
          {composition.proratedDays > 0 && (
            <tr>
              <td className={`${TD} break-words`}>
                {t("charges.period.days", { count: composition.proratedDays })}
                {onlyDays && composition.plan && <span className="block text-muted-foreground">{composition.plan.name}</span>}
              </td>
              <td className={`${TD} text-right tabular-nums`}>{formatCurrency(composition.proratedCents)}</td>
            </tr>
          )}
          <tr className="font-semibold">
            <td className={TD}>{t("charges.panel.final")}</td>
            <td className={`${TD} text-right tabular-nums`}>{formatCurrency(composition.amountCents)}</td>
          </tr>
        </Table>
        {composition.periodStart && (
          <p className="text-sm">
            <ChargePeriod charge={composition} days={false} />
          </p>
        )}
        <p className="text-xs text-muted-foreground">{t("charges.panel.compositionNote", { due: formatDate(charge.dueOn), created: formatDate(d.createdOn) })}</p>
      </Block>

      <Block title={t("charges.panel.payments")}>
        {d.payments.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("charges.panel.noPayments")}</p>
        ) : (
          <Table
            label={t("charges.panel.payments")}
            head={[{ text: t("charges.panel.when") }, { text: t("charges.panel.method") }, { text: t("charges.panel.value"), right: true }, { text: t("charges.panel.receiptColumn") }]}
          >
            {d.payments.map((p) => (
              <tr key={p.id}>
                <td className={TD}>{formatDateTime(p.paidAt)}</td>
                <td className={`${TD} break-words`}>
                  {t(`payments.method.${p.method}`)}
                  {p.observation && <span className="text-muted-foreground"> · {p.observation}</span>}
                  <span className="block text-xs text-muted-foreground">{t("charges.createdBy", { name: p.registeredBy?.name ?? t("format.system") })}</span>
                  {p.status === "REFUNDED" && <span className="block text-xs">{t("charges.status.REFUNDED")}</span>}
                </td>
                <td className={`${TD} text-right tabular-nums`}>{formatCurrency(p.amountCents)}</td>
                <td className={TD}>
                  {p.receipt ? (
                    <>
                    <button
                      type="button"
                      className="min-h-6 whitespace-nowrap text-danger-foreground underline disabled:opacity-50"
                      disabled={receipt.busy === p.receipt.code}
                      onClick={() => receipt.download(p.receipt!.code, p.receipt!.suffix ? `${p.receipt!.number}-${p.receipt!.suffix}` : p.receipt!.number)}
                      title={t("charges.panel.receiptCode", { code: p.receipt.code })}
                    >
                      {t("charges.panel.receiptLink", { number: receiptNumber(p.receipt.number, p.receipt.suffix) })}
                    </button>
                    {p.receipt.canceled && <span className="block text-xs">{t("charges.panel.receiptCanceled")}</span>}
                    </>
                  ) : (
                    t("format.empty")
                  )}
                </td>
              </tr>
            ))}
          </Table>
        )}
      </Block>

      <Block title={t("charges.panel.reminders")}>
        {d.reminders.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("charges.panel.noReminders")}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-divider text-sm">
            {d.reminders.map((r, i) => (
              <li key={i} className="flex flex-col py-2.5">
                <span className="break-words">
                  {t("charges.panel.reminderLine", {
                    kind: reminderKind(t, r, charge.dueOn),
                    channel: t(`charges.reminder.channel.${r.channel}`),
                  })}
                  {r.status === "SKIPPED" && ` · ${t(`charges.reminder.status.${r.reason ?? r.status}`)}`}
                </span>
                <span className="text-muted-foreground">{formatDateTime(r.createdAt)}</span>
              </li>
            ))}
          </ul>
        )}
      </Block>

      {/* RF-COB-02 (issue 652): a seção existe sempre; quem criou e quando abre o histórico, e o motivo acompanha quem cancelou ou renegociou. */}
      <Block title={t("charges.panel.history")}>
        <div className="flex flex-col gap-2 rounded-md border bg-card p-3 text-sm">
          <p>{t("charges.panel.createdLine", { name: charge.createdBy?.name ?? t("format.system"), date: formatDate(d.createdOn) })}</p>
          {d.origin && (
            <>
              <p className="text-muted-foreground">{t("charges.panel.origin")}</p>
              <Refs refs={[d.origin]} />
            </>
          )}
          {d.replacedBy.length > 0 && (
            <>
              <p className="text-muted-foreground">{t("charges.panel.replacedBy")}</p>
              <Refs refs={d.replacedBy} />
            </>
          )}
          {d.renegotiatedAt && <p className="break-words">{t(reason ? "charges.panel.renegotiatedReason" : "charges.panel.renegotiated", { at: formatDateTime(d.renegotiatedAt), by: who(d.renegotiatedBy), reason })}</p>}
          {d.canceledAt && <p className="break-words">{t(reason ? "charges.panel.canceledReason" : "charges.panel.canceled", { at: formatDateTime(d.canceledAt), by: who(d.canceledBy), reason })}</p>}
          {reason && !d.renegotiatedAt && !d.canceledAt && <p className="break-words">{t("charges.panel.reason", { reason })}</p>}
          {/* RF-PAG-08: cada estorno, na ordem; o do banco (contestação) e o feito no provedor (RN-PAG-14) não têm pessoa nem motivo. */}
          {d.refunds.map((f, i) => (
            <p key={i} className="break-words">
              {f.origin === "CHARGEBACK"
                ? t("charges.panel.chargebackLine", { amount: formatCurrency(f.amountCents), at: formatDateTime(f.refundedAt) })
                : f.origin === "PROVIDER"
                ? t("charges.panel.providerRefundLine", { kind: t(`charges.panel.refundKind.${f.kind}`), amount: formatCurrency(f.amountCents), at: formatDateTime(f.refundedAt) })
                : t("charges.panel.refundLine", { kind: t(`charges.panel.refundKind.${f.kind}`), amount: formatCurrency(f.amountCents), by: who(f.refundedBy), at: formatDateTime(f.refundedAt), reason: reasonLabel(t, f.reason, f.reasonText) })}
            </p>
          ))}
        </div>
      </Block>
    </div>
  );
}

type Dialog = "cancel" | "pay" | "refund";
type Open = (dialog: Dialog) => void;

// RNF-57 e R7: só entram as ações que o servidor libera (`actions`). A visível é a primeira não destrutiva (D2 da issue 895);
// as demais vão para o "⋯" e as destrutivas (estornar, cancelar) ficam por último.
function chargeActions(d: ChargeDetail, open: Open, renegotiate: (id: string) => void, t: (k: string) => string) {
  const { actions } = d;
  const list: (DrawerAction & { key: string; danger?: boolean })[] = [];
  const add = (on: boolean, key: string, label: string, onClick: () => void, danger?: boolean) => on && list.push({ key, label, onClick, danger });
  add(actions.registerPayment, "pay", t("charges.panel.registerPayment"), () => open("pay"));
  add(actions.renegotiate, "renegotiate", t("charges.panel.renegotiate"), () => renegotiate(d.charge.id));
  add(actions.refund, "refund", t("charges.panel.refund"), () => open("refund"), true);
  add(actions.cancel, "cancel", t("charges.panel.cancelLabel"), () => open("cancel"), true);
  const first = list.find((a) => !a.danger);
  const toRow = (a: (typeof list)[number]): RowAction => ({ key: a.key, label: a.label, onSelect: a.onClick, danger: a.danger });
  return { action: first && { label: first.label, onClick: first.onClick }, moreActions: list.filter((a) => a !== first).map(toRow) };
}

// RF-COB-02: painel da cobrança em gaveta (tela cheia no celular). O servidor decide o que cada perfil vê e quais ações valem (`actions`).
export function ChargePanel({ id, onClose, onChanged, studentLink = true }: { id: string; onClose: () => void; onChanged?: () => void; studentLink?: boolean }) {
  const { t } = useTranslation();
  const reference = useReference();
  const { status, data, reload } = useChargeDetail(id);
  const [dialog, setDialog] = useState<Dialog>();
  const openRenegotiate = useOpenRenegotiate();
  const [paid, setPaid] = useState(false);
  const done = () => {
    reload();
    onChanged?.();
  };

  let body: ReactNode;
  if (status === "loading") body = <LoadingState />;
  else if (status === "forbidden") body = <ForbiddenState />;
  else if (status === "notFound") body = <EmptyState title={t("charges.panel.notFound")} text={t("charges.panel.notFoundText")} />;
  else if (status === "error" || !data) body = <ErrorState onRetry={reload} />;
  else
    body = <Body d={data} />;

  const charge = data?.charge;
  const payer = data && (data.payer.kind === "STUDENT" ? t("charges.panel.payerSelf") : data.payer.name);
  return (
    <>
      {/* RNF-59 (D3 da issue 788): a janela da cobrança não abre sobre a gaveta; a gaveta sai enquanto ela está aberta e volta ao fechá-la (sem onClose). */}
      <Drawer
        open={!dialog}
        onOpenChange={(open) => !open && onClose()}
        title={charge ? reference(charge) : t("charges.panel.title")}
        mobileTitle={t("charges.panel.title")}
        eyebrow={
          charge && (
            <span className="flex flex-wrap items-center gap-2">
              <span className="inline-flex h-[22px] items-center rounded-full bg-surface-soft px-2 text-xs font-medium text-foreground">{t(`charges.types.${charge.type}`)}</span>
              <StatusBadge status={charge.status} />
            </span>
          )
        }
        subtitle={
          charge &&
          data && (
            <div className="flex items-center gap-2">
              <Avatar name={charge.student.name} decorative size="sm" />
              <div className="flex flex-col">
                {studentLink ? (
                  <Link to={`/alunos/${charge.student.id}`} className="inline-flex min-h-11 items-center break-words text-sm font-medium underline">
                    {charge.student.name}
                  </Link>
                ) : (
                  <span className="break-words text-sm font-medium">{charge.student.name}</span>
                )}
                <span className="break-words text-xs text-muted-foreground">{t("charges.panel.subtitle", { payer })}</span>
              </div>
            </div>
          )
        }
        {...(data ? chargeActions(data, setDialog, openRenegotiate, t) : {})}
      >
        {body}
      </Drawer>
      {data && dialog === "cancel" && <CancelChargeDialog charge={data.charge} onClose={() => setDialog(undefined)} onDone={done} />}
      {data && dialog === "pay" && (
        <RegisterPaymentDialog
          chargeId={data.charge.id}
          charge={{ student: data.charge.student.name, label: reference(data.charge), dueOn: data.charge.dueOn, unitName: data.charge.unit.name }}
          amountCents={data.charge.amountCents}
          payerEmail={data.payer.email}
          onPaid={() => setPaid(true)}
          onClose={() => {
            setDialog(undefined);
            if (paid) done();
          }}
        />
      )}
      {data && dialog === "refund" && <RefundDialog detail={data} onClose={() => setDialog(undefined)} onDone={done} />}
    </>
  );
}
