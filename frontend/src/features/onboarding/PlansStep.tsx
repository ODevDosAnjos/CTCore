import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Plus } from "lucide-react";
import { Card } from "@/components/Card";
import { formatMoney } from "@/components/fields/masks";
import { ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { PlanFormDialog } from "@/features/plans/PlanFormDialog";
import type { PlanRow } from "@/features/plans/usePlans";
import { useApiQuery } from "@/lib/useApiQuery";

export function PlansStep() {
  const { t } = useTranslation();
  const plans = useApiQuery<{ items: PlanRow[] }>("/plans");
  const [creating, setCreating] = useState(false);
  if (plans.status === "forbidden") return <ForbiddenState />;
  if (!plans.data) return plans.status === "loading" ? <LoadingState /> : <ErrorState onRetry={plans.reload} />;
  return (
    <div className="flex flex-col items-start gap-3">
      {plans.data.items.length > 0 && (
        <Card>
          <ul className="flex flex-col gap-2">
            {plans.data.items.map((p) => (
              <li key={p.id} className="flex flex-wrap justify-between gap-2 text-sm">
                <span>{p.name}</span>
                <span className="tabular-nums">{formatMoney(p.valueCents)}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <Button writes variant="secondary" icon={<Plus aria-hidden="true" />} onClick={() => setCreating(true)}>
        {t("onboarding.plans.new")}
      </Button>
      <p className="text-sm text-muted-foreground">{t(plans.data.items.length ? "onboarding.plans.help" : "onboarding.plans.empty")}</p>
      <PlanFormDialog
        open={creating}
        onClose={() => setCreating(false)}
        onSaved={() => {
          setCreating(false);
          plans.reload();
        }}
      />
    </div>
  );
}
