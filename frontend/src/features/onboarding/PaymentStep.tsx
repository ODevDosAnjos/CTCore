import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ActionError } from "@/components/errors/ActionError";
import { Card } from "@/components/Card";
import { Banner } from "@/components/ui/banner";
import { useToast } from "@/components/ui/toast";
import { PaymentAccountsTab } from "@/features/organization/PaymentAccountsTab";
import { Text } from "@/features/units/Text";
import { toBody, toDraft } from "@/features/units/unitDraft";
import { useUnitDetail, type UnitDetail } from "@/features/units/useUnitSettings";
import { ApiError } from "@/lib/api";
import { FirstUnit } from "./FirstUnit";

type Props = { formId: string; draft: string | undefined; onDraft: (pixKey: string) => void; onSaved: () => void };

// Etapa 7: conta do Mercado Pago e chave Pix da primeira unidade. Os formulários são irmãos: o envio da janela de conectar não sobe para o da chave.
export function PaymentStep({ skipped, ...props }: Props & { skipped: string[] }) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-4">
      {skipped.length > 0 && <Banner tone="warn">{t("onboarding.payment.skipped", { steps: skipped.join(", ") })}</Banner>}
      <PaymentAccountsTab />
      <FirstUnit>{(unit) => <PixForm unit={unit.detail} save={unit.save} {...props} />}</FirstUnit>
    </div>
  );
}

function PixForm({ formId, draft, onDraft, onSaved, unit, save }: Props & { unit: UnitDetail; save: ReturnType<typeof useUnitDetail>["save"] }) {
  const { t } = useTranslation();
  const toast = useToast();
  const base = toDraft(unit);
  const pixKey = draft ?? base.pixKey;
  const [error, setError] = useState<string>();

  async function submit() {
    setError(undefined);
    try {
      if (pixKey !== base.pixKey) await save(toBody({ ...base, pixKey }, base));
      onSaved();
    } catch (e) {
      const field = e instanceof ApiError ? e.fields.find((f) => f.field.endsWith("pixKey")) : undefined;
      if (field) setError(field.message);
      else toast.error(<ActionError plain error={e} />);
    }
  }

  return (
    <Card heading="h3" title={t("onboarding.payment.pixTitle")}>
      <form
        id={formId}
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <Text label={t("onboarding.payment.pixKey")} value={pixKey} onChange={onDraft} autoComplete="off" error={error} />
      </form>
    </Card>
  );
}
