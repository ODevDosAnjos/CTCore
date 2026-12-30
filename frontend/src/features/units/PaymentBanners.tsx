import { useEffect } from "react";
import { Link } from "react-router";
import { useTranslation } from "react-i18next";
import { Banner } from "@/components/ui/banner";
import { useApiQuery } from "@/lib/useApiQuery";
import { hrefOf } from "@/routes";
import { onPaymentConnectionChange } from "./paymentConnectionEvents";
import type { CurrentUnit } from "./useUnitSettings";

// RF-PAG-01: faixa vermelha quando a conta está desconectada ou com o acesso expirado, em toda tela da gestão; só some ao reconectar.
// Lê `/units/current`; sem permissão, sem unidade ou com erro, não mostra nada: o aviso é ajuda, não barreira.
export function PaymentBanners({ coordinator }: { coordinator: boolean }) {
  const { t } = useTranslation();
  const { data: unit, reload } = useApiQuery<CurrentUnit>("/units/current");
  useEffect(() => onPaymentConnectionChange(reload), [reload]);
  if (unit?.paymentAccount !== "DISCONNECTED" && unit?.paymentAccount !== "TOKEN_EXPIRED") return null;
  return (
    <div role="region" aria-label={t("layout.paymentBanner.label")} className="flex flex-col gap-2 px-4 pt-4">
      <Banner tone="danger">
        <span className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <span>
            <strong>{t(unit.paymentAccount === "TOKEN_EXPIRED" ? "layout.paymentBanner.tokenExpired" : "layout.paymentBanner.disconnected")}.</strong> {t("layout.paymentBanner.text", { unit: unit.name })}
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
    </div>
  );
}
