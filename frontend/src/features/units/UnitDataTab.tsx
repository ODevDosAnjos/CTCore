import { useTranslation } from "react-i18next";
import { Card } from "@/components/Card";
import { PhoneField } from "@/components/fields/fields";
import { formatCep, formatCpfCnpj } from "@/components/fields/masks";
import { Field, Textarea } from "@/components/ui/field";
import { ABOUT_MAX, WEB_LINK_MAX } from "@/features/organization/publicData";
import { Err, Text } from "./Text";
import { OpeningHoursCard } from "./OpeningHoursCard";
import { UnitPhotosCard } from "./UnitPhotosCard";
import type { TabProps } from "./unitDraft";
import type { PhotoApi, UnitDetail } from "./useUnitSettings";

// Aba Dados: os campos da unidade. O fuso sai do CEP, no servidor (issue 921).
export function UnitDataTab({ d, set, problems, errors, detail, photos }: TabProps & { detail: UnitDetail; photos: PhotoApi }) {
  const { t } = useTranslation();
  const shown = (field: string, problem?: string) => errors[field] ?? problem;
  const hourProblems = Object.fromEntries(d.hours.map((_, i) => [i, shown(`openingHours[${i}]`, problems[`openingHours[${i}]`])]));
  return (
    <div className="flex flex-col gap-4">
      <Card heading="h2" title={t("unitSettings.sections.data")}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Text label={t("unitSettings.name")} value={d.name} onChange={set("name")} maxLength={120} autoComplete="off" error={shown("name", problems.name)} />
          <Text label={t("unitSettings.cnpj")} value={d.cnpj} onChange={(v) => set("cnpj")(formatCpfCnpj(v))} inputMode="numeric" autoComplete="off" help={t("unitSettings.cnpjHelp")} error={shown("cnpj", problems.cnpj)} />
          <div className="sm:col-span-2">
            <Text label={t("unitSettings.legalName")} value={d.legalName} onChange={set("legalName")} maxLength={160} autoComplete="off" error={errors.legalName} />
          </div>
          <div className="sm:col-span-2">
            <Text label={t("unitSettings.address")} value={d.address} onChange={set("address")} autoComplete="street-address" error={errors.address} />
          </div>
          <Text label={t("unitSettings.postalCode")} value={d.postalCode} onChange={(v) => set("postalCode")(formatCep(v))} inputMode="numeric" autoComplete="postal-code" error={shown("postalCode", problems.postalCode)} />
          <Text label={t("unitSettings.city")} value={d.city} onChange={set("city")} autoComplete="address-level2" error={errors.city} />
          <div>
            <PhoneField label={t("unitSettings.phone")} initial={d.phone} onChange={set("phone")} />
            <Err text={errors.phone} />
          </div>
          <div className="sm:col-span-2">
            <Text label={t("unitSettings.email")} value={d.email} onChange={set("email")} type="email" autoComplete="off" error={shown("email", problems.email)} />
          </div>
          <details className="sm:col-span-2">
            <summary className="min-h-11 cursor-pointer py-2 text-sm font-medium">{t("unitSettings.coordinatesToggle")}</summary>
            <div className="flex flex-col gap-3">
              <p className="text-sm text-muted-foreground">{t("unitSettings.coordinatesHelp")}</p>
              <Text label={t("unitSettings.latitude")} value={d.latitude} onChange={set("latitude")} inputMode="decimal" error={errors.latitude} />
              <Text label={t("unitSettings.longitude")} value={d.longitude} onChange={set("longitude")} inputMode="decimal" error={shown("longitude", problems.coordinates)} />
            </div>
          </details>
        </div>
      </Card>
      <UnitPhotosCard detail={detail} photos={photos} />
      <OpeningHoursCard hours={d.hours} onChange={set("hours")} problems={hourProblems} />
      <Card heading="h2" title={t("unitSettings.aboutTitle")}>
        <div className="flex flex-col gap-3">
          <Field label={t("unitSettings.about")} hint={shown("about", problems.about) ? undefined : t("unitSettings.aboutHelp")} error={shown("about", problems.about)}>
            {(c) => <Textarea {...c} value={d.about} maxLength={ABOUT_MAX} onChange={(e) => set("about")(e.target.value)} />}
          </Field>
          <Text
            label={t("unitSettings.instagram")}
            value={d.instagram}
            onChange={set("instagram")}
            type="url"
            inputMode="url"
            autoComplete="off"
            maxLength={WEB_LINK_MAX}
            placeholder={t("organization.social.instagramPlaceholder")}
            help={t("unitSettings.instagramHelp")}
            error={shown("instagram", problems.instagram)}
          />
        </div>
      </Card>
    </div>
  );
}
