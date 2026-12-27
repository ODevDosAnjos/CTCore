import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router";
import { MoneyField } from "@/components/fields/fields";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { RadioCard } from "@/components/ui/radio-card";
import { ApiError, api } from "@/lib/api";
import { formatCurrency, formatDate } from "@/lib/format";
import { ThemeToggle } from "@/theme/ThemeToggle";

type Method = "PIX" | "CREDIT_CARD" | "DEBIT_CARD" | "BOLETO" | "MP_BALANCE";
type Status = "PENDING" | "APPROVED" | "REFUSED" | "EXPIRED" | "REFUNDED" | "DISPUTED" | "CHARGED_BACK";
interface Payment {
  id: string;
  method: Method;
  status: Status;
  amountCents: number;
  refundedCents: number;
  boletoDueOn: string | null;
}
export interface SimulatedCheckout {
  amountCents: number;
  methods: Method[];
  open: boolean;
  returnUrl: string;
  payments: Payment[];
}
type Load = { status: "loading" } | { status: "error" } | { status: "notFound" } | { status: "ready"; data: SimulatedCheckout };
type Act = (body: { action: string; method?: Method; paymentId?: string; amountCents?: number }) => void;

/** O que a volta diz à tela de origem; só muda o texto exibido lá, nunca o estado. */
const RESULT: Partial<Record<Status, string>> = { APPROVED: "sucesso", REFUSED: "falha", PENDING: "pendente" };

// Issue 1005: faz o papel da página do provedor no modo simulado. Fora dele a API responde 404 e a tela mostra que o link não existe.
export function SimulatedCheckoutPage() {
  const { t } = useTranslation();
  const { checkoutId = "" } = useParams();
  const path = `/simulator/checkouts/${encodeURIComponent(checkoutId)}`;
  const [load, setLoad] = useState<Load>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [chosen, setChosen] = useState<Method>();
  const retry = useCallback(() => {
    setLoad({ status: "loading" });
    setAttempt((n) => n + 1);
  }, []);

  useEffect(() => {
    let alive = true;
    api<SimulatedCheckout>(path)
      .then((data) => alive && setLoad({ status: "ready", data }))
      .catch((e) => alive && setLoad({ status: e instanceof ApiError && e.status === 404 ? "notFound" : "error" }));
    return () => {
      alive = false;
    };
  }, [path, attempt]);

  const act: Act = (body) => {
    setBusy(true);
    setFailed(false);
    api<SimulatedCheckout>(`${path}/actions`, { method: "POST", body })
      .then((data) => setLoad({ status: "ready", data }))
      .catch(() => setFailed(true))
      .finally(() => setBusy(false));
  };

  function body() {
    if (load.status === "loading") return <LoadingState />;
    if (load.status === "error") return <ErrorState onRetry={retry} />;
    if (load.status === "notFound") return <EmptyState title={t("simulator.notFoundTitle")} text={t("simulator.notFoundText")} />;
    const c = load.data;
    const offered = c.methods.filter((m) => m !== "BOLETO");
    const method = chosen ?? offered[0];
    const last = c.payments.at(-1);
    return (
      <div className="flex flex-col gap-4">
        <h1 className="text-xl font-semibold">{t("simulator.title")}</h1>
        <Banner tone="info">{t("simulator.notice")}</Banner>
        <p className="text-lg font-medium">{formatCurrency(c.amountCents)}</p>
        {failed && <Banner tone="danger">{t("simulator.failed")}</Banner>}
        {!c.open && <Banner tone="warn">{t("simulator.closed")}</Banner>}
        {c.open && (
          <div className="flex flex-col gap-2">
            {method && (
              <fieldset className="flex flex-col gap-2">
                <legend className="mb-2 text-sm font-medium">{t("simulator.method")}</legend>
                {offered.map((m) => (
                  <RadioCard key={m} name="method" value={m} label={t(`simulator.methods.${m}`)} checked={m === method} onChange={() => setChosen(m)} />
                ))}
              </fieldset>
            )}
            {method && (
              <>
                <Button disabled={busy} onClick={() => act({ action: "APPROVE", method })}>{t("simulator.approve")}</Button>
                <Button variant="outline" disabled={busy} onClick={() => act({ action: "REFUSE", method })}>{t("simulator.refuse")}</Button>
              </>
            )}
            {c.methods.includes("BOLETO") && (
              <Button variant="outline" disabled={busy} onClick={() => act({ action: "BOLETO" })}>{t("simulator.boleto")}</Button>
            )}
          </div>
        )}
        {c.payments.length > 0 && (
          <ul className="flex flex-col gap-3">
            {c.payments.map((p) => (
              <PaymentRow key={p.id} payment={p} busy={busy} act={act} />
            ))}
          </ul>
        )}
        <Button asChild variant="ghost">
          <Link to={c.returnUrl + (last ? (RESULT[last.status] ?? "sucesso") : "abandono")}>{t(last ? "simulator.back" : "simulator.abandon")}</Link>
        </Button>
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

function PaymentRow({ payment: p, busy, act }: { payment: Payment; busy: boolean; act: Act }) {
  const { t } = useTranslation();
  const [part, setPart] = useState<number | null>(null);
  const on = (action: string, extra: { amountCents?: number } = {}) => act({ action, paymentId: p.id, ...extra });
  const left = p.amountCents - p.refundedCents;
  return (
    <li className="flex flex-col gap-2 border-t pt-3 text-sm">
      <span className="font-medium">
        {t(`simulator.methods.${p.method}`)} · {t(`simulator.status.${p.status}`)} · {formatCurrency(p.amountCents)}
      </span>
      {p.refundedCents > 0 && <span className="text-muted-foreground">{t("simulator.refunded", { value: formatCurrency(p.refundedCents) })}</span>}
      {p.status === "PENDING" && p.boletoDueOn && <span className="text-muted-foreground">{t("simulator.dueOn", { date: formatDate(p.boletoDueOn) })}</span>}
      {p.status === "PENDING" && <Button disabled={busy} onClick={() => on("APPROVE")}>{t("simulator.confirm")}</Button>}
      {p.status === "APPROVED" && (
        <>
          <MoneyField label={t("simulator.partAmount")} value={part} max={left} onChange={setPart} />
          <Button variant="outline" disabled={busy || !part} onClick={() => on("REFUND", { amountCents: part ?? 0 })}>{t("simulator.refundPart")}</Button>
          <Button variant="outline" disabled={busy} onClick={() => on("REFUND")}>{t("simulator.refundAll")}</Button>
          <Button variant="outline" disabled={busy} onClick={() => on("DISPUTE")}>{t("simulator.dispute")}</Button>
        </>
      )}
      {p.status === "DISPUTED" && (
        <>
          <Button variant="outline" disabled={busy} onClick={() => on("RESOLVE_PAYER")}>{t("simulator.payerWins")}</Button>
          <Button variant="outline" disabled={busy} onClick={() => on("RESOLVE_RECEIVER")}>{t("simulator.receiverWins")}</Button>
        </>
      )}
    </li>
  );
}
