import { useTranslation } from "react-i18next";
import { Card } from "@/components/Card";
import { Badge } from "@/components/ui/badge";
import { Field, Select } from "@/components/ui/field";
import { Switch } from "@/components/ui/switch";
import { SwitchRow } from "./SwitchRow";
import type { Draft, SetDraft } from "./unitDraft";
import { PORTAL_REQUEST_KEYS } from "./useUnitSettings";

type LinkKey = "trialLinkEnabled" | "selfRegistrationLinkEnabled";
const LINKS: { key: LinkKey; id: "trial" | "selfRegistration" }[] = [
  { key: "trialLinkEnabled", id: "trial" },
  { key: "selfRegistrationLinkEnabled", id: "selfRegistration" },
];

// Aba Divulgação (R7): o interruptor liga e desliga o link público (endereço, QR e PDF chegam com a tela de links, issue 162).
export function UnitLinksTab({ d, set, errors = {} }: { d: Draft; set: SetDraft; errors?: Record<string, string> }) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-4">
      {LINKS.map(({ key, id }) => (
        <Card key={id}>
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-semibold">{t(`unitSettings.links.${id}.title`)}</h2>
                {d[key] && <Badge tone="ok">{t("unitSettings.links.on")}</Badge>}
              </div>
              <p className="text-sm text-muted-foreground">{t(`unitSettings.links.${id}.text`)}</p>
            </div>
            <Switch label={t(`unitSettings.links.${id}.title`)} checked={d[key]} onCheckedChange={set(key)} />
          </div>
        </Card>
      ))}
      <Card>
        {/* RN-AEX-02: limite por unidade. */}
        <Field label={t("unitSettings.links.trialLimit")} hint={errors["settings.trialLimit"] ? undefined : t("unitSettings.links.trialLimitHint")} error={errors["settings.trialLimit"]}>
          {(c) => (
            <Select {...c} value={d.trialLimit} onChange={(e) => set("trialLimit")(Number(e.target.value))}>
              {[1, 2, 3].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </Select>
          )}
        </Field>
      </Card>
      <p className="text-sm text-muted-foreground">{t("unitSettings.links.offNote")}</p>
      {/* RN-MAT-16a (issue 639): pedidos pelo portal ligados por unidade; o encerramento não se desliga. */}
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
    </div>
  );
}
