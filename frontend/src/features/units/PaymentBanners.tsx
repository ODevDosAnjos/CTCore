import { useEffect, useMemo } from "react";
import { Link } from "react-router";
import { useTranslation } from "react-i18next";
import { Banner } from "@/components/ui/banner";
import { useApiQuery } from "@/lib/useApiQuery";
import { hrefOf } from "@/routes";
import { onPaymentConnectionChange } from "./paymentConnectionEvents";
import type { UnitChoice } from "./useUnitSettings";

// RF-PAG-01: faixa vermelha, uma por unidade desconectada ou com o acesso expirado, em toda tela da gestão; só some ao reconectar.
// Lê `/units/mine` (as unidades que a pessoa gere); sem permissão ou com erro, não mostra nada: o aviso é ajuda, não barreira.
export function PaymentBanners({ coordinator }: { coordinator: boolean }) {
  const { t } = useTranslation();
  const { data, reload } = useApiQuery<UnitChoice[]>("/units/mine");
  const units = useMemo(() => (Array.isArray(data) ? data : []), [data]);
  useEffect(() => onPaymentConnectionChange(reload), [reload]);
  const lost = units.filter((u) => u.active && (u.paymentAccount === "DISCONNECTED" || u.paymentAccount === "TOKEN_EXPIRED"));
  if (lost.length === 0) return null;
  return (
    <div role="region" aria-label={t("layout.paymentBanner.label")} className="flex flex-col gap-2 px-4 pt-4">
      {lost.map((u) => (
        <Banner key={u.id} tone="danger">
          <span className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
            <span>
              <strong>{t(u.paymentAccount === "TOKEN_EXPIRED" ? "layout.paymentBanner.tokenExpired" : "layout.paymentBanner.disconnected")}.</strong> {t("layout.paymentBanner.text", { unit: u.name })}
            </span>
            {coordinator ? (
              <Link to={`${hrefOf("organizationSettings")}?aba=recebimento`} className="font-medium underline">
                {t("layout.paymentBanner.action")}
              </Link>
            ) : (
              <span className="font-medium">{t("layout.paymentBanner.askCoordinator")}</span>
            )}
          </span>
        </Banner>
      ))}
    </div>
  );
}
