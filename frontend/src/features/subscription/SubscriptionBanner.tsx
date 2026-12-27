import { Link } from "react-router";
import { useTranslation } from "react-i18next";
import { Banner } from "@/components/ui/banner";
import { hrefOf } from "@/routes";
import { isFull, useSubscription, type SubscriptionStatus } from "./useSubscription";

// RF-ASS-04: faixa em toda tela da gestão enquanto a assinatura está em atraso, somente leitura ou suspensa.
// Só o Coordenador vê "Pagar fatura" (RN-ASS-09). Carregando, com erro ou sem permissão não mostra nada: o aviso é ajuda, não barreira.
const TONE = { OVERDUE: "warn", READ_ONLY: "danger", SUSPENDED: "danger" } as const;
const KEY = { OVERDUE: "overdue", READ_ONLY: "readOnly", SUSPENDED: "suspended" } as const;
const isShown = (s: SubscriptionStatus): s is keyof typeof TONE => s in TONE;

export function SubscriptionBanner() {
  const { t } = useTranslation();
  const { data } = useSubscription();
  if (!data || !isShown(data.status)) return null;
  const key = KEY[data.status];
  const full = isFull(data);
  return (
    <div role="region" aria-label={t("layout.subscriptionBanner.label")} className="px-4 pt-4">
      <Banner tone={TONE[data.status]}>
        <span className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <span>
            <strong>{t(`layout.subscriptionBanner.${key}.title`)}.</strong> {t(`layout.subscriptionBanner.${key}.text`)}
            {!full && ` ${t("layout.subscriptionBanner.tellCoordinator")}`}
          </span>
          {full && (
            <Link to={`${hrefOf("subscription")}?aba=faturas`} className="font-medium underline">
              {t("layout.subscriptionBanner.action")}
            </Link>
          )}
        </span>
      </Banner>
    </div>
  );
}
