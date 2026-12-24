import { useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import { Section } from "@/components/Card";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { RowMenu } from "@/components/query/RowMenu";
import { ErrorState, LoadingState } from "@/components/states";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { RadioCard } from "@/components/ui/radio-card";
import { useResource } from "@/features/students/useStudentRecord";
import { useSelectedUnit, useUnitScope } from "@/features/units/UnitScopeProvider";
import { api, ApiError } from "@/lib/api";
import { formatCurrency, formatDate } from "@/lib/format";
import { hrefOf } from "@/routes";

// Espelha PaymentCase do OpenAPI (RN-PAG-19); valores em centavos.
export interface PaymentCase {
  id: string;
  kind: "DUPLICATE" | "UNMATCHED";
  student: { id: string; name: string };
  chargeId: string;
  reference: string;
  unit: { id: string; name: string };
  amountCents: number;
  method: string;
  detectedAt: string;
  providerId: string;
  canResolve: boolean;
}

type Resolution = "REFUNDED" | "CREDITED" | "SETTLED";

// "Precisa de Atenção" dos Inícios: dinheiro recebido que não virou baixa e, em `children`, os demais itens do Início, no mesmo cartão.
// Sem caso (ou sem permissão) e sem `children`, o cartão não aparece.
export function PaymentCases({ showUnit = false, onResolved, children }: { showUnit?: boolean; onResolved?: () => void; children?: ReactNode }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { unitId } = useSelectedUnit();
  const scope = useUnitScope();
  const { status, data, reload } = useResource<{ items: PaymentCase[] }>(scope.status === "ready" ? `/billing/payment-cases${unitId ? `?unitId=${unitId}` : ""}` : null);
  const [target, setTarget] = useState<PaymentCase | null>(null);
  const [resolution, setResolution] = useState<Resolution | null>(null);
  const [failed, setFailed] = useState(false);

  const hidden = status === "forbidden" || status === "idle";
  const items = status === "ready" && data ? data.items : [];
  const loading = status === "loading";
  const broken = !hidden && !loading && !(status === "ready" && data);
  if (!children) {
    if (hidden) return null;
    if (loading) return <LoadingState variant="card" />;
    if (!broken && items.length === 0) return null;
  }

  const open = (c: PaymentCase | null) => {
    setTarget(c);
    setResolution(null);
    setFailed(false);
  };
  async function resolve() {
    setFailed(false);
    try {
      await api(`/billing/payment-cases/${target!.id}/resolve`, { method: "POST", body: { resolution } });
    } catch (e) {
      // 409: outra pessoa (ou o provedor) já fechou o caso; a lista nova o tira.
      if (!(e instanceof ApiError && e.status === 409)) {
        setFailed(true);
        throw e;
      }
    }
    reload();
    onResolved?.();
  }
  const summary = (c: PaymentCase) => [c.student.name, c.reference, formatCurrency(c.amountCents)].filter(Boolean).join(" · ");
  const options: Resolution[] = target?.kind === "UNMATCHED" ? ["REFUNDED", "CREDITED", "SETTLED"] : ["REFUNDED", "CREDITED"];

  return (
    <Section title={t("paymentCases.title")} heading="h2">
      {broken && <ErrorState variant="card" onRetry={reload} />}
      {items.length > 0 && (
      <ul className="flex flex-col divide-y divide-border">
        {items.map((c) => (
          <li key={c.id} className="flex flex-col gap-3 py-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex min-w-0 flex-col gap-1">
              <strong>{t(`paymentCases.kind.${c.kind}`)}</strong>
              <span>{summary(c)}</span>
              <span className="text-sm text-muted-foreground">
                {[showUnit ? c.unit.name : null, t("paymentCases.detected", { date: formatDate(c.detectedAt) }), t("paymentCases.providerId", { id: c.providerId })].filter(Boolean).join(" · ")}
              </span>
              <span className="text-sm">{t(`paymentCases.guidance.${c.kind}`)}</span>
            </div>
            {/* R7: uma ação visível; com duas, abrir a cobrança vai para o "⋯". */}
            {c.canResolve ? (
              <div className="flex items-center gap-2">
                <Button writes className="h-11" onClick={() => open(c)} aria-label={t("paymentCases.resolveOf", { name: c.student.name })}>
                  {t("paymentCases.resolve")}
                </Button>
                <RowMenu
                  always
                  label={t("paymentCases.actionsOf", { name: c.student.name })}
                  actions={[{ key: "open", label: t("paymentCases.open"), onSelect: () => navigate(hrefOf("chargePanel", { id: c.chargeId })) }]}
                />
              </div>
            ) : (
              <Button asChild variant="secondary" className="h-11">
                <Link to={hrefOf("chargePanel", { id: c.chargeId })} aria-label={t("paymentCases.openOf", { name: c.student.name })}>
                  {t("paymentCases.open")}
                </Link>
              </Button>
            )}
          </li>
        ))}
      </ul>
      )}
      {children}
      <ConfirmDialog
        open={target !== null}
        onOpenChange={(o) => !o && open(null)}
        title={t("paymentCases.resolve")}
        summary={target ? summary(target) : ""}
        confirmLabel={t("paymentCases.confirm")}
        confirmDisabled={resolution === null}
        onConfirm={resolve}
      >
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-sm font-medium">{t("paymentCases.done")}</legend>
          {options.map((o) => (
            <RadioCard key={o} name="resolution" label={t(`paymentCases.resolution.${o}`)} checked={resolution === o} onChange={() => setResolution(o)} />
          ))}
        </fieldset>
        {target?.kind === "UNMATCHED" && <p className="text-sm text-muted-foreground">{t("paymentCases.overdueAgain")}</p>}
        {failed && <Banner tone="danger">{t("paymentCases.error")}</Banner>}
      </ConfirmDialog>
    </Section>
  );
}
