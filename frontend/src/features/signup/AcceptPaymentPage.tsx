import { useId, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate, useParams } from "react-router";
import { AuthShell } from "@/components/layout/AuthShell";
import { ErrorState, LinkExpiredState, LoadingState } from "@/components/states";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ChoiceCards } from "@/components/ui/choice-cards";
import { CardForm } from "@/features/portal/CardForm";
import { Line } from "@/features/subscription/SummaryTab";
import { ApiError } from "@/lib/api";
import { formatCurrency } from "@/lib/format";
import { payFirstInvoice, useFirstInvoice, type FirstInvoice, type PayMethod } from "./useSignup";

type Kind = FirstInvoice["documents"][number]["kind"];

/** RF-CAD-03: etapa "Aceite e pagamento" do cadastro (RN-CAD-04): a organização só nasce depois do pagamento. Pública, sem sessão e sem a moldura da gestão. */
export function AcceptPaymentPage() {
  const { t } = useTranslation();
  const { signupId = "" } = useParams();
  const navigate = useNavigate();
  const { status, data, refresh, retry } = useFirstInvoice(signupId);
  const [paid, setPaid] = useState(false);

  if (status === "loading") return <AuthShell title={t("signup.payment.title")}><LoadingState /></AuthShell>;
  if (status === "error") {
    return (
      <AuthShell title={t("signup.payment.title")}>
        <ErrorState title={t("signup.payment.loadError")} onRetry={retry} />
      </AuthShell>
    );
  }
  if (status === "gone") {
    return (
      <AuthShell title={t("signup.payment.title")}>
        <LinkExpiredState title={t("signup.payment.goneTitle")} text={t("signup.payment.goneText")} actions={<Button onClick={() => navigate("/cadastro")}>{t("signup.payment.restart")}</Button>} />
      </AuthShell>
    );
  }
  if (status === "emailPending") {
    return (
      <AuthShell title={t("signup.payment.emailTitle")} focusTitle>
        <p className="text-sm text-muted-foreground">{t("signup.payment.emailText")}</p>
        <div className="mt-4">
          <Button onClick={() => navigate("/cadastro")}>{t("signup.payment.back")}</Button>
        </div>
      </AuthShell>
    );
  }
  if (!data) return null;
  if (paid || data.state === "ACTIVE") {
    return (
      <AuthShell title={t("signup.payment.activeTitle")} focusTitle>
        <div className="space-y-4">
          <Banner tone="ok">{t("signup.payment.activeText")}</Banner>
          <Button asChild>
            <Link to="/entrar">{t("signup.payment.enter")}</Link>
          </Button>
        </div>
      </AuthShell>
    );
  }
  return data.state === "PENDING" ? <PendingStep data={data} onCheck={refresh} /> : <PayStep signupId={signupId} data={data} onPaid={() => setPaid(true)} onPending={refresh} />;
}

function PendingStep({ data, onCheck }: { data: FirstInvoice; onCheck: () => Promise<void> }) {
  const { t } = useTranslation();
  return (
    <AuthShell title={t("signup.payment.pendingTitle")} focusTitle>
      <div className="space-y-4">
        <p className="text-sm text-muted-foreground">{t("signup.payment.step", { current: 3, total: 3 })}</p>
        <Banner tone="info">{t("signup.payment.pendingText")}</Banner>
        {data.pixCode && (
          <div className="flex flex-col gap-1 text-sm">
            <span className="text-muted-foreground">{t("signup.payment.pixCode")}</span>
            <code className="break-all">{data.pixCode}</code>
          </div>
        )}
        <Button onClick={() => void onCheck()}>{t("signup.payment.alreadyPaid")}</Button>
      </div>
    </AuthShell>
  );
}

const KINDS: Kind[] = ["TERMS", "DPA", "PRIVACY"];

function PayStep({ signupId, data, onPaid, onPending }: { signupId: string; data: FirstInvoice; onPaid: () => void; onPending: () => Promise<void> }) {
  const { t } = useTranslation();
  const formId = useId();
  const free = data.totalCents === 0;
  const [accepted, setAccepted] = useState<Record<Kind, boolean>>({ TERMS: false, DPA: false, PRIVACY: false });
  const allAccepted = KINDS.every((k) => accepted[k]);
  const [method, setMethod] = useState<PayMethod>("CREDIT_CARD");
  const [renew, setRenew] = useState(true);
  const [key, setKey] = useState(() => crypto.randomUUID());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [refused, setRefused] = useState(false);
  const value = formatCurrency(data.totalCents);

  async function pay(cardToken?: string) {
    if (busy) return;
    setBusy(true);
    setError(undefined);
    setRefused(false);
    try {
      const body = free ? { accepted } : method === "CREDIT_CARD" ? { accepted, method, cardToken, renewAutomatically: renew } : { accepted, method };
      const res = await payFirstInvoice(signupId, body, key);
      if (res.status === "REFUSED") {
        setKey(crypto.randomUUID());
        setRefused(true);
      } else if (res.status === "PAID") onPaid();
      else await onPending();
    } catch (err) {
      setKey(crypto.randomUUID());
      if (err instanceof ApiError && err.code === "PAYMENT_PENDING") await onPending();
      else setError(t(err instanceof ApiError && err.status === 503 ? "signup.payment.unavailable" : "signup.payment.generic"));
    } finally {
      setBusy(false);
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    void pay();
  }

  const discount = data.discount;
  const off = discount?.kind === "PERCENT" ? `${discount.value}%` : formatCurrency(discount?.value ?? 0);
  return (
    <AuthShell title={t("signup.payment.title")} focusTitle>
      <div className="space-y-4">
        <p className="text-sm text-muted-foreground">{t("signup.payment.step", { current: 3, total: 3 })}</p>
        <dl className="flex flex-col gap-1 text-sm">
          <Line label={t("signup.payment.base")} value={formatCurrency(data.baseCents)} />
          {discount && (
            <Line
              label={discount.cyclesTotal === null ? t("signup.payment.discountForever", { value: off }) : t("signup.payment.discountCycles", { value: off, count: discount.cyclesTotal })}
              value={`− ${formatCurrency(discount.cents)}`}
            />
          )}
          <Line label={t("signup.payment.total")} value={value} strong />
        </dl>
        <p className="text-xs text-muted-foreground">{t("signup.payment.note")}</p>
        <fieldset className="flex flex-col gap-1">
          <legend className="mb-1 text-sm font-medium">{t("signup.payment.accept")}</legend>
          {KINDS.map((k) => (
            <Checkbox key={k} label={t(`signup.payment.documents.${k}`)} checked={accepted[k]} onChange={(e) => setAccepted((a) => ({ ...a, [k]: e.target.checked }))} />
          ))}
        </fieldset>
        {refused && <Banner tone="danger">{t("signup.payment.refused")}</Banner>}
        {error && <Banner tone="danger">{error}</Banner>}
        {free ? (
          <form id={formId} onSubmit={submit} noValidate>
            <Banner tone="info">{t("signup.payment.freeText")}</Banner>
          </form>
        ) : (
          <>
            <ChoiceCards legend={t("signup.payment.method")} columns={2} options={data.methods.map((m) => ({ value: m, label: t(`signup.payment.methods.${m}`) }))} value={method} onChange={(v) => setMethod(v as PayMethod)} />
            {method === "CREDIT_CARD" ? (
              <>
                <CardForm id={formId} onToken={({ token }) => void pay(token)} />
                <Checkbox label={t("signup.payment.keepCard")} checked={renew} onChange={(e) => setRenew(e.target.checked)} />
              </>
            ) : (
              <form id={formId} onSubmit={submit} noValidate />
            )}
          </>
        )}
        {!allAccepted && <p className="text-xs text-muted-foreground">{t("signup.payment.acceptMissing")}</p>}
        <Button type="submit" form={formId} loading={busy} disabled={!allAccepted}>
          {free ? t("signup.payment.activate") : method === "CREDIT_CARD" ? t("signup.payment.cardPay", { value }) : t("signup.payment.generate", { method: t(`signup.payment.methods.${method}`) })}
        </Button>
      </div>
    </AuthShell>
  );
}
