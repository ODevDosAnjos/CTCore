import { useTranslation } from "react-i18next";
import { Section } from "@/components/Card";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/components/ui/toast";
import { api, ApiError } from "@/lib/api";
import type { PlatformOrganizationDetail } from "./usePlatformOrganization";
import { ActionError } from "@/components/errors/ActionError";

// RF-PNL-04: recursos ligados da organização. O Owner liga e desliga cada recurso do catálogo; o Support só lê.
export function PlatformOrganizationFeatures({ id, role, detail, reload }: { id: string; role: "OWNER" | "SUPPORT"; detail: PlatformOrganizationDetail; reload: () => void }) {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const name = (key: string) => (i18n.exists(`platform.organization.features.keys.${key}`) ? t(`platform.organization.features.keys.${key}`) : key);
  async function toggle(key: string, enabled: boolean) {
    try {
      await api(`/platform/organizations/${id}/features/${key}`, { method: "PUT", body: { enabled } });
      toast.success(t(`platform.organization.features.toast.${enabled ? "on" : "off"}`));
      reload();
    } catch (e) {
      toast.error(e instanceof ApiError && e.status === 404 ? t("platform.organization.actions.errors.notFound") : <ActionError plain error={e} />);
    }
  }
  const features = detail.features;
  return (
    <Section title={t("platform.organization.features.title")} heading="h2">
      {role === "OWNER" && detail.featureCatalog.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {detail.featureCatalog.map((key) => (
            <li key={key} className="flex items-center gap-3 text-sm">
              <Switch label={name(key)} checked={features.includes(key)} onCheckedChange={(v) => void toggle(key, v)} />
              <span aria-hidden>{name(key)}</span>
            </li>
          ))}
        </ul>
      ) : features.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("platform.organization.features.empty")}</p>
      ) : (
        <ul className="flex flex-wrap gap-2">
          {features.map((key) => (
            <li key={key}>
              <Badge tone="neutral">{name(key)}</Badge>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
