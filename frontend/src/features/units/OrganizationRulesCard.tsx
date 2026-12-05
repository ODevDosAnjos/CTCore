import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { Section } from "@/components/Card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { OrganizationRules } from "@/features/organization/useOrganization";
import { hrefOf } from "@/routes";

export type RulesTab = "data" | "payments" | "reminders" | "links" | "teacher";
export type RulesState = { status: string; view?: { rules: OrganizationRules }; retry: () => void };

// D2: aba da Organização onde a regra de cada aba se altera; a issue 798 (aba Regras) troca "geral" aqui.
const ORG_TAB: Partial<Record<RulesTab, string>> = { data: "modalidades", payments: "geral", reminders: "textos", links: "geral" };
const LINK = "w-fit text-sm font-medium underline underline-offset-2";

// RF-ORG-04 (issue 635): no fim de cada aba da unidade, só leitura, as regras da organização que valem para ela (lidas de GET /organization).
export function OrganizationRulesCard({ tab, unitId, state, coordinator }: { tab: RulesTab; unitId: string; state: RulesState; coordinator: boolean }) {
  const { t } = useTranslation();
  if (state.status === "forbidden") return null; // D4: sem leitura, sem cartão
  const rules = state.view?.rules;
  const row = (label: string, value: string) => (
    <div key={label} className="flex flex-wrap justify-between gap-x-4 gap-y-1 py-2">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="text-sm font-medium">{value}</dd>
    </div>
  );
  const body = () => {
    if (tab === "data") return <p className="text-sm">{t("unitSettings.orgRules.modalities")}</p>;
    if (tab === "reminders") return <p className="text-sm">{t("unitSettings.orgRules.reminderTexts")}</p>;
    if (tab === "teacher") return <p className="text-sm">{t("unitSettings.orgRules.permissionsFixed")}</p>;
    if (state.status === "loading" || !rules)
      return (
        <div className="flex flex-col gap-2">
          <span className="sr-only">{t("states.loadingCard")}</span>
          <Skeleton className="h-5 w-full" />
          <Skeleton className="h-5 w-2/3" />
        </div>
      );
    return (
      <dl className="flex flex-col divide-y">
        {tab === "payments"
          ? row(t("organization.rules.deactivationDays"), t("unitSettings.orgRules.days", { count: rules.deactivationDays }))
          : [
              row(t("organization.rules.trialRetentionMonths"), t("unitSettings.orgRules.months", { count: rules.trialRetentionMonths })),
              row(t("organization.rules.crossUnitTraining"), t(`organization.rules.crossUnit.${rules.crossUnitTraining}`)),
            ]}
      </dl>
    );
  };
  // Só Cobrança e Divulgação mostram valores lidos; nas outras o texto é fixo e a falha da leitura não aparece.
  const error = state.status === "error" && (tab === "payments" || tab === "links");
  const orgTab = ORG_TAB[tab];
  return (
    <Section heading="h2" title={t("unitSettings.orgRules.title")}>
      <div className="flex flex-col gap-3">
        {error ? (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm">{t("unitSettings.orgRules.error")}</p>
            <Button type="button" variant="secondary" onClick={state.retry}>
              {t("states.retry")}
            </Button>
          </div>
        ) : (
          body()
        )}
        {tab === "teacher" && (
          <Link className={LINK} to={hrefOf("permissionsTable", { id: unitId })}>
            {t("unitSettings.permissionsLink")}
          </Link>
        )}
        {coordinator && orgTab && (
          <Link className={LINK} to={`${hrefOf("organizationSettings")}?aba=${orgTab}`}>
            {t("unitSettings.orgRules.change")}
          </Link>
        )}
      </div>
    </Section>
  );
}
