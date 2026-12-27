import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ActionError } from "@/components/errors/ActionError";
import { PhoneField } from "@/components/fields/fields";
import { formatCep, onlyDigits } from "@/components/fields/masks";
import { ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { useToast } from "@/components/ui/toast";
import { BrandCard } from "@/features/organization/BrandCard";
import { useOrganization, type OrganizationView } from "@/features/organization/useOrganization";
import { Err, Text } from "@/features/units/Text";
import { toBody, toDraft } from "@/features/units/unitDraft";
import { useUnitDetail, type UnitDetail } from "@/features/units/useUnitSettings";
import { ApiError } from "@/lib/api";
import { FirstUnit } from "./FirstUnit";

type Props = { formId: string; onSaved: () => void };

// Etapa 1: nome e logo da organização e o endereço e contato da primeira unidade, pelos mesmos recursos das Configurações (RN-CAD-06).
export function OrganizationStep(props: Props) {
  const organization = useOrganization();
  if (organization.status === "loading") return <LoadingState />;
  if (organization.status === "forbidden") return <ForbiddenState />;
  const view = organization.view;
  if (!view) return <ErrorState onRetry={organization.retry} />;
  return <FirstUnit>{(unit) => <Form view={view} organization={organization} unit={unit.detail} save={unit.save} {...props} />}</FirstUnit>;
}

function Form({ formId, onSaved, view, organization, unit, save }: Props & {
  view: OrganizationView;
  organization: ReturnType<typeof useOrganization>;
  unit: UnitDetail;
  save: ReturnType<typeof useUnitDetail>["save"];
}) {
  const { t } = useTranslation();
  const toast = useToast();
  const base = toDraft(unit);
  const [name, setName] = useState(view.name);
  const [draft, setDraft] = useState(base);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = (key: "address" | "postalCode" | "city" | "phone") => (value: string) => setDraft((d) => ({ ...d, [key]: value }));
  const nameError = name.trim() === "" ? t("organization.nameRequired") : name.trim().length > 120 ? t("organization.nameTooLong") : undefined;
  const cep = onlyDigits(draft.postalCode);
  const cepError = cep !== "" && cep.length !== 8 ? t("onboarding.organization.invalidPostalCode") : undefined;

  async function submit() {
    setErrors({});
    if (nameError || cepError) return;
    try {
      if (name.trim() !== view.name)
        await organization.save({ name: name.trim(), rules: view.rules, website: view.website, instagram: view.instagram, facebook: view.facebook, youtube: view.youtube });
      if ((["address", "postalCode", "city", "phone"] as const).some((k) => draft[k] !== base[k])) await save(toBody(draft, base));
      onSaved();
    } catch (e) {
      const fields = e instanceof ApiError ? e.fields : [];
      setErrors(Object.fromEntries(fields.map((f) => [f.field, f.message])));
      toast.error(fields.length ? t("organization.saveError") : <ActionError plain error={e} />);
    }
  }

  return (
    <form
      id={formId}
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <BrandCard view={view} canEdit name={name} onName={setName} nameError={errors.name ?? nameError} uploadLogo={organization.uploadLogo} removeLogo={organization.removeLogo} />
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Text label={t("unitSettings.address")} value={draft.address} onChange={set("address")} autoComplete="street-address" error={errors.address} />
        </div>
        <Text label={t("unitSettings.postalCode")} value={draft.postalCode} onChange={(v) => set("postalCode")(formatCep(v))} inputMode="numeric" autoComplete="postal-code" error={errors.postalCode ?? cepError} />
        <Text label={t("unitSettings.city")} value={draft.city} onChange={set("city")} autoComplete="address-level2" error={errors.city} />
        <div>
          <PhoneField label={t("onboarding.organization.phone")} initial={draft.phone} onChange={set("phone")} />
          <Err text={errors.phone} />
        </div>
      </div>
    </form>
  );
}
