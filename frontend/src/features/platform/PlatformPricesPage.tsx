import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Card } from "@/components/Card";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { useToast } from "@/components/ui/toast";
import { formatCurrency, formatDate } from "@/lib/format";
import { PlatformPriceDialog } from "./PlatformPriceDialog";
import type { WriteError } from "./platformWrite";
import { usePlatformPriceActions, usePlatformPrices, type PriceValues, type ScheduledPrice } from "./usePlatformPrices";

function Values({ price, since }: { price: PriceValues; since: string }) {
  const { t } = useTranslation();
  const rows = [
    ["base", formatCurrency(price.baseCents)],
    ["seat", formatCurrency(price.seatCents)],
    ["effectiveFrom", since],
  ] as const;
  return (
    <dl className="grid gap-3 sm:grid-cols-3">
      {rows.map(([key, value]) => (
        <div key={key}>
          <dt className="text-sm text-muted-foreground">{t(`platform.prices.${key}`)}</dt>
          <dd className="font-semibold">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

// RF-PNL-06: Plataforma › Preços, só o Dono (o servidor é a barreira; o Suporte nem vê o item do menu). A moldura é da rota-pai (PlatformShell).
export function PlatformPricesPage() {
  const { t } = useTranslation();
  const toast = useToast();
  const q = usePlatformPrices();
  const actions = usePlatformPriceActions();
  const [creating, setCreating] = useState(false);
  const [canceling, setCanceling] = useState<ScheduledPrice | null>(null);
  const data = q.status === "ready" ? q.data : undefined;

  let body: React.ReactNode;
  if (q.status === "forbidden") body = <ForbiddenState variant="card" />;
  else if (q.status === "loading") body = <LoadingState variant="card" />;
  else if (!data) body = <ErrorState variant="card" onRetry={q.reload} />;
  else {
    const next = data.scheduled;
    body = (
      <>
        <Card title={t("platform.prices.current")} heading="h2">
          <Values price={data.current} since={data.current.effectiveFrom ? formatDate(data.current.effectiveFrom) : t("platform.prices.launch")} />
        </Card>
        <Card title={t("platform.prices.scheduled")} heading="h2">
          {next ? (
            <div className="flex flex-col items-start gap-3">
              <div className="self-stretch">
                <Values price={next} since={formatDate(next.effectiveFrom)} />
              </div>
              <p className="text-sm text-muted-foreground">{t("platform.prices.announced", { date: formatDate(next.announcedAt) })}</p>
              <Button variant="secondary" onClick={() => setCanceling(next)}>
                {t("platform.prices.cancel.action")}
              </Button>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">{t("platform.prices.none")}</p>
          )}
        </Card>
      </>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t("platform.prices.title")} actions={data && !data.scheduled ? <Button onClick={() => setCreating(true)}>{t("platform.prices.new")}</Button> : undefined} />
      {body}
      {creating && <PlatformPriceDialog onClose={() => setCreating(false)} onSaved={q.reload} />}
      {canceling && (
        <ConfirmDialog
          open
          onOpenChange={(o) => !o && setCanceling(null)}
          title={t("platform.prices.cancel.title")}
          summary={t("platform.prices.cancel.summary", { date: formatDate(canceling.effectiveFrom) })}
          cancelLabel={t("platform.prices.cancel.no")}
          confirmLabel={t("platform.prices.cancel.confirm")}
          tone="danger"
          onConfirm={async () => {
            try {
              await actions.cancel(canceling.id);
            } catch (e) {
              toast.error((e as WriteError).failure);
              q.reload();
              throw e;
            }
            toast.success(t("platform.prices.cancel.done"));
            q.reload();
            setCanceling(null);
          }}
        />
      )}
    </div>
  );
}
