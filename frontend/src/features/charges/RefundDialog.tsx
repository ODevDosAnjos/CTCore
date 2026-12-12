import { useId, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { MoneyField } from "@/components/fields/fields";
import { Modal } from "@/components/Modal";
import { ReasonSelect } from "@/components/ReasonSelect";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { ChoiceCards } from "@/components/ui/choice-cards";
import { SummaryBox } from "@/components/ui/summary-box";
import { useToast } from "@/components/ui/toast";
import { receiptNumber } from "@/features/payments/usePayment";
import {
  EMPTY_REASON,
  reasonBody,
  reasonValid,
} from "@/features/reasons/reasons";
import { formatCurrency, formatDate } from "@/lib/format";
import { failureOf, NO_FAILURE, type Failure } from "./CancelChargeDialog";
import { useReference } from "./ChargeCards";
import type { ChargeDetail } from "./types";
import { refundCharge } from "./useChargeActions";

// Meios que passam pelo provedor: o estorno é devolvido por ele (RN-PAG-14); os demais só são registrados (RN-PAG-15).
const ONLINE = ["PIX_MP", "CREDIT_CARD", "DEBIT_CARD", "BOLETO"];

// RF-PAG-08: estorno total ou parcial do pagamento confirmado da cobrança paga, com motivo. O servidor confere o líquido sob trava.
export function RefundDialog({
  detail,
  onClose,
  onDone,
}: {
  detail: ChargeDetail;
  onClose: () => void;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const toast = useToast();
  const reference = useReference();
  const k = "charges.refund.";
  const formId = useId();
  // D4: a mesma chave em toda tentativa desta janela; o servidor não estorna duas vezes.
  const [key] = useState(() => crypto.randomUUID());
  const [kind, setKind] = useState<"TOTAL" | "PARTIAL">("TOTAL");
  const [partial, setPartial] = useState<number | null>(null);
  const [reason, setReason] = useState(EMPTY_REASON);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<Failure>(NO_FAILURE);
  const payment =
    detail.payments.find((p) => p.status === "CONFIRMED") ?? detail.payments[0];
  const net = payment.amountCents - payment.refundedCents;
  const amount = kind === "TOTAL" ? net : partial;
  const valid =
    !!amount &&
    amount >= 1 &&
    (kind === "TOTAL" || amount < net) &&
    reasonValid(reason);
  const current = payment.receipt
    ? receiptNumber(payment.receipt.number, payment.receipt.suffix)
    : "";
  const next = payment.receipt
    ? receiptNumber(
        payment.receipt.number,
        payment.receipt.suffix
          ? String.fromCharCode(payment.receipt.suffix.charCodeAt(0) + 1)
          : "A",
      )
    : "";

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy || !valid) return;
    setBusy(true);
    setErr(NO_FAILURE);
    try {
      await refundCharge(detail.charge.id, {
        key,
        kind,
        amountCents: amount!,
        ...reasonBody(reason),
      });
      toast.success(t(`${k}done`));
      onDone();
      onClose();
    } catch (x) {
      setErr(failureOf(x, t));
    } finally {
      setBusy(false);
    }
  }

  const effect =
    kind === "TOTAL"
      ? t(`${k}effectTotal`, { number: current })
      : t(`${k}effectPartial`, {
          number: current,
          next,
          amount: formatCurrency(net - (partial ?? 0)),
        });
  return (
    <Modal
      open
      size="sm"
      fullOnMobile
      onOpenChange={(o) => !o && !busy && onClose()}
      title={t(`${k}title`)}
      footer={
        <>
          <Button
            type="button"
            variant="ghost"
            className="min-h-11"
            onClick={onClose}
          >
            {t("common.back")}
          </Button>
          <Button
            type="submit"
            form={formId}
            variant="dangerSolid"
            className="min-h-11"
            loading={busy}
            disabled={!valid}
          >
            {t(`${k}submit`, { amount: formatCurrency(amount ?? 0) })}
          </Button>
        </>
      }
    >
      <form
        id={formId}
        onSubmit={submit}
        noValidate
        className="flex flex-col gap-4"
      >
        {err.form && <Banner tone="danger">{err.form}</Banner>}
        <SummaryBox
          label={t(`${k}block`)}
          items={[
            `${detail.charge.student.name} · ${reference(detail.charge)}`,
            t(`${k}paidLine`, {
              date: formatDate(payment.paidAt),
              method: t(`payments.method.${payment.method}`),
              amount: formatCurrency(net),
            }),
            ...(current ? [t(`${k}receipt`, { number: current })] : []),
          ]}
        />
        <ChoiceCards
          legend={t(`${k}kind`)}
          value={kind}
          onChange={(v) => setKind(v as "TOTAL" | "PARTIAL")}
          columns={2}
          options={[
            {
              value: "TOTAL",
              label: t(`${k}total`),
              description: t(`${k}totalText`, { amount: formatCurrency(net) }),
            },
            {
              value: "PARTIAL",
              label: t(`${k}partial`),
              description: t(`${k}partialText`),
            },
          ]}
        />
        {kind === "PARTIAL" && (
          <MoneyField
            label={t(`${k}amount`)}
            value={partial}
            onChange={setPartial}
            min={1}
            max={net - 1}
            required
            error={err.fields.amountCents}
          />
        )}
        {err.fields.kind && (
          <p className="text-xs text-danger-foreground">{err.fields.kind}</p>
        )}
        <Banner tone="info">
          {t(ONLINE.includes(payment.method) ? `${k}online` : `${k}manual`)}
        </Banner>
        <ReasonSelect
          context="REFUND"
          label={t("charges.actions.reason")}
          value={reason}
          onChange={setReason}
          error={err.fields.reason}
          textError={err.fields.reasonText}
        />
        <SummaryBox label={t(`${k}effect`)} items={[effect]} />
      </form>
    </Modal>
  );
}
