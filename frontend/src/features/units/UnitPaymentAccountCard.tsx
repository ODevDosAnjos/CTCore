import { Link } from "react-router";
import { useTranslation } from "react-i18next";
import { Card } from "@/components/Card";
import { Badge } from "@/components/ui/badge";
import { formatDate } from "@/lib/format";
import { hrefOf } from "@/routes";
import type { PaymentAccountState } from "./useUnitSettings";

export type UnitAccount = {
  status: PaymentAccountState;
  name: string | null;
  at: string | null;
  by: string | null;
};

const LABEL: Record<PaymentAccountState, string> = {
  CONNECTED: "unitSettings.connected",
  DISCONNECTED: "unitSettings.disconnected",
  TOKEN_EXPIRED: "unitSettings.tokenExpired",
  NOT_CONNECTED: "unitSettings.disconnected",
  NOT_USED: "unitSettings.notUsed",
};

const organizationTab = () => `${hrefOf("organizationSettings")}?aba=recebimento`;

// RF-PAG-01: a conta que recebe pela unidade e a situação dela. A referência da conta nunca chega ao navegador (RN-PAG-02).
export function UnitPaymentAccountCard({ account, coordinator }: { account: UnitAccount; coordinator: boolean }) {
  const { t } = useTranslation();
  const { status, at, by, name } = account;
  const date = at ? formatDate(at) : "";
  const lost = status === "DISCONNECTED" || status === "TOKEN_EXPIRED";
  const text =
    status === "CONNECTED"
      ? by
        ? t("unitSettings.connectedBy", { date, name: by })
        : t("unitSettings.connectedOn", { date })
      : status === "DISCONNECTED"
        ? t("unitSettings.lostDisconnected", { date })
        : status === "TOKEN_EXPIRED"
          ? t("unitSettings.lostTokenExpired", { date })
          : t(status === "NOT_USED" ? "unitSettings.notUsedText" : "unitSettings.disconnectedText");

  return (
    <Card>
      <div className="flex flex-col gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-semibold">{t("unitSettings.accountTitle")}</h2>
            <Badge tone={status === "CONNECTED" ? "ok" : status === "NOT_USED" ? "neutral" : "danger"}>{t(LABEL[status])}</Badge>
          </div>
          {name && <p className="break-words text-sm font-medium">{name}</p>}
          <p className="text-sm text-muted-foreground">{text}</p>
          {lost &&
            (coordinator ? (
              <Link to={organizationTab()} className="text-sm font-medium underline">
                {t("unitSettings.reconnect")}
              </Link>
            ) : (
              <p className="text-sm font-medium">{t("unitSettings.askCoordinator")}</p>
            ))}
        </div>
        {coordinator ? (
          !lost && (
            <Link to={organizationTab()} className="text-sm font-medium underline">
              {t("unitSettings.accountManage")}
            </Link>
          )
        ) : (
          <p className="text-sm text-muted-foreground">{t("unitSettings.accountByCoordinator")}</p>
        )}
      </div>
    </Card>
  );
}
