import { useTranslation } from "react-i18next";
import { Card } from "@/components/Card";
import { Field, Input } from "@/components/ui/field";
import { isWebLink, WEB_LINK_MAX } from "./publicData";

export const LINK_KEYS = ["website", "instagram", "facebook", "youtube"] as const;
export type LinkKey = (typeof LINK_KEYS)[number];
export type Links = Record<LinkKey, string>;

/** Campo com URL fora da regra (D2 da issue 627); vazio vale. */
export const badLinks = (links: Links) => LINK_KEYS.filter((key) => !isWebLink(links[key]));

// Issue 627 (RF-ORG-01): cartão "Site e redes sociais" da aba Geral. Os valores são do formulário da tela (Descartar/Salvar).
export function SocialLinksCard({ links, onChange, canEdit, errors }: { links: Links; onChange: (next: Links) => void; canEdit: boolean; errors: Record<string, string> }) {
  const { t } = useTranslation();
  const bad = badLinks(links);
  return (
    <Card heading="h2" title={t("organization.social.title")}>
      <div className="flex flex-col gap-3">
        <p className="text-sm text-muted-foreground">{t("organization.social.hint")}</p>
        <div className="grid gap-3 sm:grid-cols-2">
          {LINK_KEYS.map((key) => (
            <Field key={key} label={t(`organization.social.${key}`)} error={errors[key] ?? (bad.includes(key) ? t("organization.social.invalid") : undefined)}>
              {(c) => (
                <Input
                  {...c}
                  type="url"
                  inputMode="url"
                  autoComplete="url"
                  placeholder={t(`organization.social.${key}Placeholder`)}
                  maxLength={WEB_LINK_MAX}
                  value={links[key]}
                  disabled={!canEdit}
                  onChange={(e) => onChange({ ...links, [key]: e.target.value })}
                />
              )}
            </Field>
          ))}
        </div>
      </div>
    </Card>
  );
}
