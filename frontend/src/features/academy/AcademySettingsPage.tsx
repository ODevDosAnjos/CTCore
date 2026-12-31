import { useEffect, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { EmptyState, ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { PageHeader } from "@/components/ui/page-header";
import { Tabs } from "@/components/ui/tabs";
import { useTabParam } from "@/components/ui/useTabParam";
import { AgeRangesTab } from "@/features/age-ranges/AgeRangesTab";
import { useSession } from "@/features/auth/SessionProvider";
import { ModalitiesTab } from "@/features/modalities/ModalitiesTab";
import { FunctionsTab } from "@/features/organization/FunctionsTab";
import { GeneralSection } from "@/features/organization/GeneralSection";
import { PaymentAccountsTab } from "@/features/organization/PaymentAccountsTab";
import { RulesTab } from "@/features/organization/RulesTab";
import { TermsTab } from "@/features/terms/TermsTab";
import { onPaymentConnectionChange } from "@/features/units/paymentConnectionEvents";
import { useUnitScope } from "@/features/units/UnitScopeProvider";
import { UnitSettingsForm, type UnitSections } from "@/features/units/UnitSettingsForm";
import { useUnitDetail } from "@/features/units/useUnitSettings";

const TABS = ["dados", "modalidades", "faixas-etarias", "recebimento", "regras", "termos", "funcoes"] as const;

// RF-ORG-01 e RF-ORG-04 (issue 1268): a área única da academia. Por baixo continuam dois recursos, a organização e a unidade, cada um com
// a sua versão e o seu Salvar. O Dono edita tudo; o Auxiliar só vê o que era da organização. A barreira é o servidor.
export function AcademySettingsPage() {
  const { t } = useTranslation();
  const { state } = useSession();
  const session = state.status === "ready" ? state.session : undefined;
  const coordinator = session?.links.find((l) => l.id === session.activeLinkId)?.role === "COORDINATOR";
  const scope = useUnitScope();
  const unit = useUnitDetail(scope.unit?.id);
  const [tab, setTab] = useTabParam(TABS);
  // Conta trocada, desconectada ou a chave mudada: a situação mostrada junto dos meios e do Pix é lida de novo.
  const { refresh } = unit;
  useEffect(() => onPaymentConnectionChange(() => void refresh()), [refresh]);

  // O que mostrar no lugar das partes da unidade quando ela não vem; as da organização continuam funcionando.
  function missing() {
    if (scope.status === "forbidden" || (scope.status === "ready" && !scope.unit)) return <ForbiddenState />;
    if (scope.status === "error") return <ErrorState onRetry={scope.retry} />;
    if (unit.status === "forbidden") return <ForbiddenState />;
    if (unit.status === "notFound") return <EmptyState title={t("unitSettings.notFoundTitle")} text={t("unitSettings.notFoundText")} />;
    if (unit.status === "error") return <ErrorState onRetry={unit.retry} />;
    return undefined;
  }

  function tabs({ flag, section }: UnitSections) {
    const [unitData, unitReceiving, unitRules] = (["dados", "recebimento", "regras"] as const).map(section);
    const content: Record<(typeof TABS)[number], () => ReactNode> = {
      dados: () => (
        <div className="flex flex-col gap-4">
          <GeneralSection canEdit={coordinator} />
          {unitData}
        </div>
      ),
      modalidades: () => <ModalitiesTab />,
      "faixas-etarias": () => <AgeRangesTab />,
      recebimento: () => (
        <div className="flex flex-col gap-4">
          {coordinator && <PaymentAccountsTab />}
          {unitReceiving}
        </div>
      ),
      regras: () => (
        <div className="flex flex-col gap-4">
          <RulesTab canEdit={coordinator} />
          {unitRules}
        </div>
      ),
      termos: () => <TermsTab />,
      funcoes: () => <FunctionsTab canEdit={coordinator} />,
    };
    return (
      <Tabs
        label={t("academy.tabsLabel")}
        value={tab}
        onValueChange={setTab}
        tabs={TABS.map((id) => ({ id, label: t(`academy.tabs.${id}`), badge: flag(id), content: content[id]() }))}
      />
    );
  }

  const gone = missing();
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t("academy.title")} />
      {!gone && !unit.detail ? (
        <LoadingState />
      ) : unit.detail && !gone ? (
        <UnitSettingsForm key={unit.detail.id} detail={unit.detail} api={unit} coordinator={coordinator} tab={tab} setTab={setTab}>
          {tabs}
        </UnitSettingsForm>
      ) : (
        tabs({ flag: () => undefined, section: () => gone })
      )}
    </div>
  );
}
