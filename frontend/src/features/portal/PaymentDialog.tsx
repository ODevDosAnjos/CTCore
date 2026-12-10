import { useId, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Modal } from "@/components/Modal";
import { EmptyState, ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { ChoiceCards } from "@/components/ui/choice-cards";
import { ApiError } from "@/lib/api";
import { formatCurrency, formatDate } from "@/lib/format";
import { PixPayment } from "./PixPayment";
import { PixProofDialog } from "./PixProofDialog";
import { startPayment, usePaymentOptions, type PaymentMethod, type PaymentOptions, type PaymentStarted } from "./usePortalPayment";

type Props = {
  chargeIds: string[];
  onClose: () => void;
  /** Depois de pagar, enviar comprovante ou descobrir que a cobrança deixou de estar aberta: o Financeiro recarrega. */
  onChanged?: () => void;
  /** Visão da família: cada linha leva o nome do filho (D8). */
  showStudent?: boolean;
  /** Nome das cobranças ("A e B"), para a janela do Pix na chave no celular. */
  description?: string;
};

// RF-PAG-02 (issue 98): janela "Pagar" das cobranças escolhidas, da mesma unidade. Total único do servidor, sem taxa (RN-PAG-05); só os meios da 1.0 ligados
// (RN-PAG-04a). Com o pagamento online fora, é a janela do Pix na chave de hoje (RN-PAG-17, D5). Abaixo de 640 px é página cheia.
export function PaymentDialog(props: Props) {
  const { state, reload } = usePaymentOptions(props.chargeIds);
  if (state.status === "ready" && !state.data.online) return <PixProofDialog chargeIds={props.chargeIds} onClose={props.onClose} onSent={props.onChanged} description={props.description} />;
  return <OnlineDialog {...props} state={state} reload={reload} />;
}

function OnlineDialog({ chargeIds, onClose, onChanged, showStudent, state, reload }: Props & ReturnType<typeof usePaymentOptions>) {
  const { t } = useTranslation();
  const formId = useId();
  // D2: a chave de idempotência nasce com a janela; tentar de novo na mesma janela devolve a mesma tentativa. "Gerar novo" e "Pagar de outro jeito"
  // trocam a chave (issue 99, D3 e D8): a tentativa Pix nunca é reaproveitada para outro meio.
  const [key, setKey] = useState(() => crypto.randomUUID());
  const [picked, setPicked] = useState<PaymentMethod>();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string>();
  const [gone, setGone] = useState(false);
  const [started, setStarted] = useState<PaymentStarted>();
  const data: PaymentOptions | undefined = state.status === "ready" && !gone ? state.data : undefined;
  const method = picked ?? (data?.methods.includes("PIX") ? "PIX" : data?.methods[0]);
  const value = formatCurrency(data?.totalCents ?? 0);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (method) await pay(key, method);
  }

  async function pay(id: string, method: PaymentMethod) {
    if (busy) return;
    setBusy(true);
    setFailure(undefined);
    try {
      setStarted(await startPayment(id, chargeIds, method));
      onChanged?.();
    } catch (err) {
      const error = err instanceof ApiError ? err : null;
      if (error?.status === 409) {
        setGone(true);
        onChanged?.();
      } else {
        const code = error?.status === 403 ? "403" : (error?.code ?? "generic");
        setFailure(t(`portalPayment.errors.${code}`, { defaultValue: t("portalPayment.errors.generic") }));
      }
    } finally {
      setBusy(false);
    }
  }

  function renew() {
    const next = crypto.randomUUID();
    setKey(next);
    void pay(next, "PIX");
  }

  function otherWay() {
    setKey(crypto.randomUUID());
    setStarted(undefined);
    setFailure(undefined);
  }

  // Issue 99: o Pix iniciado vira o passo "Pagar com Pix"; o cartão segue em "Pagamento iniciado" até a issue 100.
  if (started?.method === "PIX" && !gone) {
    return (
      <PixPayment
        key={started.id}
        started={started}
        renewing={busy}
        failure={failure}
        onRenew={renew}
        onOtherWay={otherWay}
        onClose={onClose}
        onConfirmed={onChanged}
      />
    );
  }

  const footer = started ? (
    <Button type="button" className="min-h-11" onClick={onClose}>
      {t("portalPayment.close")}
    </Button>
  ) : data && method ? (
    <>
      <Button type="button" variant="outline" className="min-h-11" onClick={onClose}>
        {t("common.cancel")}
      </Button>
      <Button type="submit" form={formId} className="min-h-11" loading={busy}>
        {t(`portalPayment.submit.${method}`, { value })}
      </Button>
    </>
  ) : undefined;

  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title={t("portalPayment.title")} size="md" fullOnMobile footer={footer}>
      {state.status === "loading" && <LoadingState text={t("portalPayment.loading")} />}
      {state.status === "forbidden" && <ForbiddenState />}
      {state.status === "error" && <ErrorState onRetry={reload} />}
      {state.status === "notFound" && <EmptyState title={t("portalPayment.notFound")} />}
      {state.status === "badSelection" && <EmptyState title={t("portalPayment.badSelectionTitle")} text={t("portalPayment.badSelectionText")} />}
      {(state.status === "notPayable" || gone) && <EmptyState title={t("portalPayment.notPayableTitle")} text={t("portalPayment.notPayableText")} />}
      {started && (
        <div role="status" className="flex flex-col gap-2">
          <p className="font-heading text-2xl font-semibold">{t("portalPayment.startedTitle")}</p>
          <p>{t("portalPayment.startedText", { method: t(`portalPayment.methods.${started.method}`), value: formatCurrency(started.amountCents) })}</p>
        </div>
      )}
      {data && !started && (
        <form id={formId} onSubmit={submit} noValidate className="flex flex-col gap-4">
          <ul aria-label={t("portalPayment.charges")} className="flex flex-col gap-1 text-sm">
            {data.charges.map((c) => (
              <li key={c.chargeId} className="flex flex-wrap justify-between gap-x-3">
                <span className="break-words">{[c.referenceLabel, showStudent ? c.studentName : null, formatDate(c.dueOn)].filter(Boolean).join(" · ")}</span>
                <span>{formatCurrency(c.amountCents)}</span>
              </li>
            ))}
          </ul>
          <p className="text-sm text-muted-foreground">{t("portalPayment.unit", { unit: data.unit.name })}</p>
          <div className="flex flex-col gap-1">
            <span className="text-sm text-muted-foreground">{t("portalPayment.total")}</span>
            <span className="font-heading text-4xl font-semibold">{value}</span>
          </div>
          {failure && (
            <p role="alert" className="text-sm text-danger-foreground">
              {failure}
            </p>
          )}
          <ChoiceCards
            legend={t("portalPayment.method")}
            options={data.methods.map((m) => ({ value: m, label: t(`portalPayment.methods.${m}`) }))}
            value={method ?? ""}
            onChange={(v) => setPicked(v as PaymentMethod)}
          />
          <p className="text-sm text-muted-foreground">{t("portalPayment.processor")}</p>
        </form>
      )}
    </Modal>
  );
}
