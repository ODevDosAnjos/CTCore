import { useEffect, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { BackAction, EmptyState, ErrorState, LoadingState } from "@/components/states";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { PAYMENT_POLL_MS, useReturnPhase } from "@/features/portal/usePaymentReturn";
import { ApiError, api } from "@/lib/api";
import { goToCheckout } from "@/lib/checkout";
import { DEFAULT_TZ, formatCurrency, formatDate, formatDateTime } from "@/lib/format";
import { ThemeToggle } from "@/theme/ThemeToggle";
import { receiptPdfUrl } from "./usePayment";

export interface PublicCharge {
  status: "OPEN" | "IN_REVIEW" | "PAID" | "CLOSED" | "UNAVAILABLE";
  academyName: string | null;
  studentFirstName: string | null;
  reference: string | null;
  dueOn: string | null;
  amountCents: number | null;
  online: boolean;
  paymentUnderReview: boolean;
  pendingBoleto: { dueOn: string } | null;
  paidAt: string | null;
  timezone: string | null;
  receipt: { number: number; suffix: string; code: string } | null;
}
type Load = { data?: PublicCharge; error?: "notFound" | "tooMany" | "error" };
type Failure = "tooMany" | "offline" | "startError";

const errorKind = (e: unknown) => (e instanceof ApiError && e.status === 404 ? "notFound" : e instanceof ApiError && e.status === 429 ? "tooMany" : "error");

// RN-COB-21 (issue 1290): pagamento de uma cobrança pelo link do e-mail, sem sessão e sem moldura. Na volta do provedor (`resultado`) acompanha a própria
// consulta; o parâmetro só muda o texto, nunca a situação.
export function PayByLinkPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { codigo: code = "" } = useParams();
  const [params, setParams] = useSearchParams();
  const resultado = params.get("resultado");
  const path = `/public/charges/${encodeURIComponent(code)}`;
  const [load, setLoad] = useState<Load>({});
  const [tick, setTick] = useState(0);
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<Failure>();
  const data = load.data;

  useEffect(() => {
    let alive = true;
    api<PublicCharge>(path).then(
      (next) => alive && setLoad({ data: next }),
      // Uma consulta que falha no meio do acompanhamento não apaga o que já se sabe; o link que deixou de valer apaga.
      (e) => alive && setLoad((old) => (old.data && errorKind(e) !== "notFound" ? old : { error: errorKind(e) })),
    );
    return () => {
      alive = false;
    };
  }, [path, tick]);

  const returning = resultado !== null && data?.status === "OPEN" && !data.paymentUnderReview;
  useEffect(() => {
    if (!returning) return;
    const timer = setInterval(() => setTick((n) => n + 1), PAYMENT_POLL_MS);
    return () => clearInterval(timer);
  }, [returning]);
  const phase = useReturnPhase(returning ? "WAITING" : null, !!data?.pendingBoleto, resultado);

  useEffect(() => {
    document.title = t("payByLink.documentTitle");
  }, [t]);

  function retry() {
    setLoad({});
    setTick((n) => n + 1);
  }

  async function pay() {
    setSending(true);
    setFailure(undefined);
    try {
      const started = await api<{ checkoutUrl: string }>(`${path}/payments`, { method: "POST" });
      goToCheckout(started.checkoutUrl, navigate);
    } catch (e) {
      const reason = e instanceof ApiError ? e.code : "";
      // A cobrança mudou desde a leitura: a consulta nova mostra a situação.
      if (reason === "NOT_FOUND" || reason === "CHARGE_NOT_PAYABLE") setTick((n) => n + 1);
      else setFailure(reason === "TOO_MANY_REQUESTS" ? "tooMany" : reason.startsWith("PAYMENT_") ? "offline" : "startError");
      setSending(false);
    }
  }

  const rows = (list: [string, ReactNode][]) => (
    <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-sm">
      {list.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="break-words">{value}</dd>
        </div>
      ))}
    </dl>
  );
  // Sem cobrança na tela, o título da página fica só para o leitor de tela.
  const bare = (content: ReactNode) => (
    <>
      <h1 className="sr-only">{t("payByLink.documentTitle")}</h1>
      {content}
    </>
  );
  const notice = (title: string, text: string, action?: ReactNode) => bare(<EmptyState title={t(title)} text={t(text)} action={action} />);

  function body() {
    if (load.error === "notFound") return notice("payByLink.notFoundTitle", "payByLink.notFoundText", <BackAction />);
    if (load.error === "tooMany") return notice("payByLink.tooManyTitle", "payByLink.tooMany");
    if (load.error) return bare(<ErrorState onRetry={retry} />);
    if (!data) return bare(<LoadingState />);
    if (data.status === "CLOSED") return notice("payByLink.closedTitle", "payByLink.closedText");
    if (data.status === "UNAVAILABLE") return notice("payByLink.unavailableTitle", "payByLink.unavailableText");

    const title = <h1 className="text-xl font-semibold">{t("payByLink.title", { name: data.studentFirstName })}</h1>;
    const academy = <p className="text-sm text-muted-foreground">{data.academyName}</p>;
    const summary: [string, ReactNode][] = [
      [t("payByLink.reference"), data.reference],
      [t("payByLink.amount"), formatCurrency(data.amountCents ?? 0)],
    ];

    if (data.status === "PAID")
      return (
        <div className="flex flex-col gap-4">
          {academy}
          {title}
          <Banner tone="ok">{t("payByLink.paid")}</Banner>
          {rows(data.paidAt ? [...summary, [t("payByLink.paidAt"), formatDateTime(data.paidAt, data.timezone ?? DEFAULT_TZ)]] : summary)}
          {data.receipt && (
            <Button asChild className="min-h-11 self-start">
              <a href={receiptPdfUrl(data.receipt.code)} rel="noreferrer">
                {t("payByLink.receipt", { number: data.receipt.suffix ? `${data.receipt.number}-${data.receipt.suffix}` : data.receipt.number })}
              </a>
            </Button>
          )}
        </div>
      );

    if (returning)
      return (
        <div role="status" className="flex flex-col items-start gap-3">
          <h1 className="font-heading text-2xl font-semibold">
            {t(`paymentReturn.${phase === "failed" ? "failedTitle" : phase === "waiting" ? "waitingTitle" : "confirming"}`)}
          </h1>
          <p className="text-sm text-muted-foreground">
            {t(`paymentReturn.${phase === "failed" ? "failedText" : phase === "waiting" ? "waitingText" : "confirmingText"}`)}
          </p>
          {phase === "waiting" && data.pendingBoleto && <Banner tone="info">{t("payByLink.boleto", { date: formatDate(data.pendingBoleto.dueOn) })}</Banner>}
          {phase !== "confirming" && (
            <Button type="button" variant="secondary" className="min-h-11" onClick={() => setParams({}, { replace: true })}>
              {t("payByLink.backToCharge")}
            </Button>
          )}
        </div>
      );

    return (
      <div className="flex flex-col gap-4">
        {academy}
        {title}
        {rows([...summary, [t("payByLink.dueOn"), formatDate(data.dueOn ?? "")]])}
        {data.status === "IN_REVIEW" && <Banner tone="info">{t("payByLink.inReview")}</Banner>}
        {data.paymentUnderReview && <Banner tone="warn">{t("portalPayment.underReview")}</Banner>}
        {data.pendingBoleto && <Banner tone="info">{t("payByLink.boleto", { date: formatDate(data.pendingBoleto.dueOn) })}</Banner>}
        {failure && <Banner tone="danger">{t(`payByLink.${failure}`)}</Banner>}
        {data.status === "OPEN" &&
          (data.online && failure !== "offline" ? (
            <>
              <p className="text-sm text-muted-foreground">{t("portalPayment.processor")}</p>
              <Button type="button" className="min-h-11" disabled={sending} onClick={() => void pay()}>
                {t("payByLink.pay", { value: formatCurrency(data.amountCents ?? 0) })}
              </Button>
            </>
          ) : (
            <>
              {!failure && <Banner tone="info">{t("payByLink.offline")}</Banner>}
              <Button asChild variant="secondary" className="min-h-11 self-start">
                <Link to="/portal/financeiro">{t("payByLink.portal")}</Link>
              </Button>
            </>
          ))}
      </div>
    );
  }

  return (
    <div className="min-h-screen">
      <header className="flex items-center justify-between gap-2 border-b px-4 py-2">
        <span className="text-lg font-semibold">{t("app.name")}</span>
        <ThemeToggle />
      </header>
      <main className="mx-auto w-full max-w-md px-4 py-6">
        <div className="rounded-lg border bg-card p-4 text-card-foreground">{body()}</div>
      </main>
    </div>
  );
}
