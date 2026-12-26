import { Link } from "react-router";
import { useTranslation } from "react-i18next";
import { Section } from "@/components/Card";
import { ErrorState, LoadingState } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useResource } from "@/features/students/useStudentRecord";
import { useSelectedUnit, useUnitScope } from "@/features/units/UnitScopeProvider";
import { hrefOf } from "@/routes";

// Espelha GettingStarted do OpenAPI (RF-CAD-05).
export type GettingStartedStepId =
  | "UNIT_DATA" | "LOGO" | "MODALITIES" | "PLANS" | "TEACHERS" | "CLASSES" | "STUDENTS" | "PAYMENT_ACCOUNT" | "PIX_KEY" | "ADMINISTRATORS";
export interface GettingStartedStep {
  id: GettingStartedStepId;
  done: boolean;
  unitId?: string | null;
}

const organizationTab = (tab: string) => `${hrefOf("organizationSettings")}?aba=${tab}`;
const unitTab = (unitId: string, tab: string) => `${hrefOf("unitSettings", { id: unitId })}?aba=${tab}`;

const TARGET: Record<GettingStartedStepId, (unitId: string) => string> = {
  UNIT_DATA: (unitId) => unitTab(unitId, "data"),
  LOGO: () => organizationTab("geral"),
  MODALITIES: () => organizationTab("modalidades"),
  PLANS: () => hrefOf("plans"),
  TEACHERS: () => hrefOf("teachers"),
  CLASSES: () => hrefOf("classes"),
  STUDENTS: () => hrefOf("enrollment"),
  PAYMENT_ACCOUNT: () => organizationTab("recebimento"),
  PIX_KEY: (unitId) => unitTab(unitId, "payments"),
  ADMINISTRATORS: () => hrefOf("administrators"),
};

/** A lista com a contagem; sem `links`, é só consulta (ficha do painel). */
export function GettingStartedList({ title, steps, links = false }: { title: string; steps: GettingStartedStep[]; links?: boolean }) {
  const { t } = useTranslation();
  return (
    <Section title={title} heading="h2">
      <p className="text-sm text-muted-foreground">{t("home.gettingStarted.progress", { done: steps.filter((s) => s.done).length, total: steps.length })}</p>
      <ul className="flex flex-col divide-y divide-border">
        {steps.map((s) => (
          <li key={s.id} className="flex min-h-11 flex-wrap items-center justify-between gap-2 py-2">
            <span>{t(`home.gettingStarted.steps.${s.id}.title`)}</span>
            {s.done ? (
              <Badge tone="ok">{t("home.gettingStarted.done")}</Badge>
            ) : links ? (
              <Button asChild variant="secondary" className="h-11">
                <Link to={TARGET[s.id](s.unitId ?? "")}>{t(`home.gettingStarted.steps.${s.id}.action`)}</Link>
              </Button>
            ) : (
              <Badge tone="neutral">{t("home.gettingStarted.pending")}</Badge>
            )}
          </li>
        ))}
      </ul>
    </Section>
  );
}

// RF-CAD-05: o que falta para cobrar o primeiro aluno; com tudo feito (ou sem permissão), não aparece.
export function GettingStartedCard() {
  const { t } = useTranslation();
  const { unitId } = useSelectedUnit();
  const scope = useUnitScope();
  const { status, data, reload } = useResource<{ steps: GettingStartedStep[] }>(
    scope.status === "ready" ? `/home/getting-started${unitId ? `?unitId=${unitId}` : ""}` : null,
  );
  if (status === "idle" || status === "forbidden") return null;
  if (status === "loading") return <LoadingState variant="card" />;
  if (status !== "ready" || !data) return <ErrorState variant="card" onRetry={reload} />;
  if (data.steps.every((s) => s.done)) return null;
  return <GettingStartedList title={t("home.gettingStarted.title")} steps={data.steps} links />;
}
