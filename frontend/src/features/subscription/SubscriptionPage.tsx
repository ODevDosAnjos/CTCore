import { useTranslation } from "react-i18next";
import { PageHeader } from "@/components/ui/page-header";
import { Tabs } from "@/components/ui/tabs";
import { useTabParam } from "@/components/ui/useTabParam";
import { ReadOnlyFree } from "./ReadOnlyContext";
import { InvoicesTab } from "./InvoicesTab";
import { PaymentTab } from "./PaymentTab";
import { SummaryTab } from "./SummaryTab";

const TABS = ["resumo", "faturas", "pagamento"] as const;

// RF-ASS-01 (issue 128): Configurações › Assinatura, só do Coordenador. A barreira é o servidor; aqui se mostra o que ele deixa.
export function SubscriptionPage() {
  const { t } = useTranslation();
  const [tab, setTab] = useTabParam(TABS);
  const content = {
    resumo: <SummaryTab />,
    faturas: <InvoicesTab />,
    pagamento: <PaymentTab />,
  };
  return (
    <ReadOnlyFree>
    <div className="flex flex-col gap-4">
      <PageHeader title={t("subscription.title")} />
      <Tabs label={t("subscription.tabs.label")} value={tab} onValueChange={setTab} tabs={TABS.map((id) => ({ id, label: t(`subscription.tabs.${id}`), content: content[id] }))} />
    </div>
    </ReadOnlyFree>
  );
}
