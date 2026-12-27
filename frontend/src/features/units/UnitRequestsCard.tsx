import { useTranslation } from "react-i18next";
import { Card } from "@/components/Card";
import { SwitchRow } from "./SwitchRow";
import type { Draft, SetDraft } from "./unitDraft";
import { PORTAL_REQUEST_KEYS } from "./useUnitSettings";

// Seção Pedidos pelo Portal (aba Regras, RN-MAT-16a): ligados por unidade; o encerramento não se desliga.
export function UnitRequestsCard({ d, set }: { d: Draft; set: SetDraft }) {
  const { t } = useTranslation();
  return (
    <Card heading="h2" title={t("unitSettings.links.portalRequests.title")}>
      <div className="flex flex-col gap-3">
        <p className="text-sm text-muted-foreground">{t("unitSettings.links.portalRequests.text")}</p>
        {PORTAL_REQUEST_KEYS.map((key) => (
          <SwitchRow
            key={key}
            label={t(`unitSettings.links.portalRequests.${key}.label`)}
            description={t(`unitSettings.links.portalRequests.${key}.help`)}
            checked={d.portalRequests[key]}
            onChange={(v) => set("portalRequests")({ ...d.portalRequests, [key]: v })}
          />
        ))}
        <p className="text-sm text-muted-foreground">{t("unitSettings.links.portalRequests.closureNote")}</p>
      </div>
    </Card>
  );
}
