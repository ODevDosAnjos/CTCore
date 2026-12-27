import { useId, useState, type FormEvent, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { DocumentTextDialog } from "@/components/DocumentTextDialog";
import { AuthShell } from "@/components/layout/AuthShell";
import { ErrorState, LinkExpiredState, LoadingState } from "@/components/states";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { BoletoNotice } from "@/features/portal/BoletoNotice";
import { useReturnPhase } from "@/features/portal/usePaymentReturn";
import { Line } from "@/features/subscription/SummaryTab";
import { ApiError } from "@/lib/api";
import { goToCheckout } from "@/lib/checkout";
import { formatCurrency } from "@/lib/format";
import { useApiQuery } from "@/lib/useApiQuery";
import { DuplicateDocumentDialog } from "./DuplicateDocumentDialog";
import { payFirstInvoice, useFirstInvoice, type FirstInvoice } from "./useSignup";
import { ActionError } from "@/components/errors/ActionError";

type Kind = FirstInvoice["documents"][number]["kind"];

/** RF-CAD-03: etapa "Aceite e pagamento" do cadastro (RN-CAD-04): a organização só nasce depois do pagamento. Pública, sem sessão e sem a moldura da gestão. */
export function AcceptPaymentPage() {
  const { t } = useTranslation();
  const { signupId = "" } = useParams();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const { status, data, refresh, retry } = useFirstInvoice(signupId);
  const [paid, setPaid] = useState(false);
  // Issue 1005: `retorno` marca a volta da página do provedor; só muda o texto.
  const back = params.get("retorno");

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
          <Button onClick={() => navigate(`/cadastro/email/${signupId}`)}>{t("signup.payment.back")}</Button>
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
  return back !== null ? (
    <ReturnStep data={data} back={back} onBack={() => setParams({}, { replace: true })} />
  ) : (
    <PayStep signupId={signupId} data={data} onPaid={() => setPaid(true)} onRefresh={refresh} />
  );
}

function ReturnStep({ data, back, onBack }: { data: FirstInvoice; back: string; onBack: () => void }) {
  const { t } = useTranslation();
  const phase = useReturnPhase(data.result, !!data.boleto, back);
  const name = phase === "failed" ? "failed" : phase === "waiting" ? "waiting" : "confirming";
  return (
    <AuthShell title={t(`signup.payment.${name}Title`)} focusTitle>
      <div className="space-y-4" role="status">
        <p className="text-sm text-muted-foreground">{t("signup.payment.step", { current: 3, total: 3 })}</p>
        <Banner tone={name === "failed" ? "danger" : "info"}>{t(`signup.payment.${name}Text`)}</Banner>
        {data.boleto && <BoletoNotice boleto={data.boleto} />}
        {name !== "confirming" && (
          <Button variant={name === "failed" ? "primary" : "outline"} onClick={onBack}>
            {t(name === "failed" ? "signup.payment.tryAgain" : "signup.payment.payAgain")}
          </Button>
        )}
      </div>
    </AuthShell>
  );
}

const KINDS: Kind[] = ["TERMS", "DPA", "PRIVACY"];

function PayStep({ signupId, data, onPaid, onRefresh }: { signupId: string; data: FirstInvoice; onPaid: () => void; onRefresh: () => Promise<void> }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const formId = useId();
  const free = data.totalCents === 0;
  const [accepted, setAccepted] = useState<Record<Kind, boolean>>({ TERMS: false, DPA: false, PRIVACY: false });
  const allAccepted = KINDS.every((k) => accepted[k]);
  const [key, setKey] = useState(() => crypto.randomUUID());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ReactNode>();
  const value = formatCurrency(data.totalCents);
  const [reading, setReading] = useState<Kind | null>(null);
  const [duplicate, setDuplicate] = useState(false);

  async function pay(confirmDuplicate = false) {
    if (busy) return;
    setBusy(true);
    setError(undefined);
    try {
      const versions = Object.fromEntries(data.documents.map((d) => [d.kind, d.version])) as Record<Kind, number>;
      const res = await payFirstInvoice(signupId, { accepted, versions, ...(confirmDuplicate ? { confirmDuplicate: true } : {}) }, key);
      if (res.status === "PAID") onPaid();
      else if (res.status === "PENDING" && res.checkoutUrl) goToCheckout(res.checkoutUrl, navigate);
      else {
        // REFUSED: a chave era de uma tentativa encerrada.
        setKey(crypto.randomUUID());
        setError(t("signup.payment.generic"));
        await onRefresh();
      }
    } catch (err) {
      setKey(crypto.randomUUID());
      // RF-PNL-07: saiu versão nova depois de a tela abrir; recarrega os documentos e pede o aceite de novo.
      if (err instanceof ApiError && err.code === "TERMS_VERSION_CONFLICT") {
        setError(t("signup.payment.documentsChanged"));
        setAccepted({ TERMS: false, DPA: false, PRIVACY: false });
        await onRefresh();
        return;
      }
      // RN-CAD-02: outra academia com o mesmo CPF ou CNPJ nasceu depois do formulário.
      if (err instanceof ApiError && err.code === "SIGNUP_DOCUMENT_EXISTS") {
        setDuplicate(true);
        return;
      }
      // RN-CAD-08: a consulta passa a trazer o motivo e o total sem o desconto; os documentos aceitos são os mesmos.
      if (err instanceof ApiError && err.code === "COUPON_INVALID") {
        setError(t("signup.payment.couponChanged"));
        await onRefresh();
        return;
      }
      setError(err instanceof ApiError && err.code === "PAYMENT_UNAVAILABLE" ? t("signup.payment.unavailable") : <ActionError plain error={err} />);
    } finally {
      setBusy(false);
    }
  }

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    void pay();
  };

  const discount = data.discount;
  const off = discount?.kind === "PERCENT" ? `${discount.value}%` : formatCurrency(discount?.value ?? 0);
  return (
    <AuthShell title={t("signup.payment.title")} focusTitle>
      <div className="space-y-4">
        <p className="text-sm text-muted-foreground">{t("signup.payment.step", { current: 3, total: 3 })}</p>
        {data.couponReason && <Banner tone="warn">{t("signup.payment.couponLost", { reason: t(`signup.couponReasons.${data.couponReason}`) })}</Banner>}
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
        {data.boleto && <BoletoNotice boleto={data.boleto} text="boleto.payAgain" />}
        <fieldset className="flex flex-col gap-1">
          <legend className="mb-1 text-sm font-medium">{t("signup.payment.accept")}</legend>
          {KINDS.map((k) => (
            <div key={k} className="flex items-center justify-between gap-2">
              <Checkbox label={t(`signup.payment.documents.${k}`)} checked={accepted[k]} onChange={(e) => setAccepted((a) => ({ ...a, [k]: e.target.checked }))} />
              <Button type="button" variant="ghost" size="sm" aria-label={t(`documentText.readName.${k}`)} onClick={() => setReading(k)}>
                {t("documentText.read")}
              </Button>
            </div>
          ))}
        </fieldset>
        {error && <Banner tone="danger">{error}</Banner>}
        <form id={formId} onSubmit={onSubmit} noValidate>
          {free ? <Banner tone="info">{t("signup.payment.freeText")}</Banner> : <p className="text-sm text-muted-foreground">{t("signup.payment.processor")}</p>}
        </form>
        {!allAccepted && <p className="text-xs text-muted-foreground">{t("signup.payment.acceptMissing")}</p>}
        <Button type="submit" form={formId} loading={busy} disabled={!allAccepted}>
          {free ? t("signup.payment.activate") : t("signup.payment.pay", { value })}
        </Button>
      </div>
      <DuplicateDocumentDialog open={duplicate} onOpenChange={setDuplicate} onConfirm={() => pay(true)} text={t("signup.payment.duplicateText")} />
      {reading && <PublicDocumentDialog kind={reading} version={data.documents.find((d) => d.kind === reading)!.version} onClose={() => setReading(null)} />}
    </AuthShell>
  );
}

// A versão entra na chave da consulta: depois de um 409 o texto novo é buscado de novo.
function PublicDocumentDialog({ kind, version, onClose }: { kind: Kind; version: number; onClose: () => void }) {
  const { t } = useTranslation();
  const q = useApiQuery<{ body: string }>(`/public/documents/${kind}?version=${version}`);
  return <DocumentTextDialog title={t(`documentText.names.${kind}`)} body={q.data?.body} failed={q.status === "error" || q.status === "notFound"} onRetry={q.reload} onClose={onClose} />;
}
